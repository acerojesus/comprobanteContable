import axios from 'axios';
import { useAuthStore } from '../stores/Auth.js';
import router from '../router/router.js';

// Configuración de URLs base según el entorno:
// Local: 'http://localhost:49256/api'
// Producción: 'https://api.contar.co/api'
const LOCAL_URL = 'http://localhost:49256/api';
const PROD_URL = 'https://api.contar.co/api';
const BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? PROD_URL : LOCAL_URL);

const decodeResponseBuffer = (data) => {
  if (!(data instanceof ArrayBuffer)) return data;
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    // Si el backend envía bytes en ISO-8859-1 / Windows-1252 (ej. Ñ, tildes)
    text = new TextDecoder('windows-1252').decode(data);
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const axiosInstance = axios.create({
  baseURL: BASE_URL,
  responseType: 'arraybuffer',
  transformResponse: [decodeResponseBuffer],
  headers: {
    'Content-Type': 'application/json'
  }
});

// Promesas compartidas para evitar múltiples renovaciones simultáneas
let refreshPromise = null;
let refreshTaxxaPromise = null;

const extraerStokenTaxxa = (obj) => {
  if (!obj || typeof obj !== 'object') return '';
  if (typeof obj.stoken === 'string' && obj.stoken.trim()) return obj.stoken.trim();
  if (typeof obj.sToken === 'string' && obj.sToken.trim()) return obj.sToken.trim();
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = extraerStokenTaxxa(val);
      if (found) return found;
    }
  }
  return '';
};

export const renewTaxxaToken = async () => {
  const authStore = useAuthStore();
  if (!authStore.canRenewTaxxa()) {
    return null;
  }

  if (refreshTaxxaPromise) {
    return refreshTaxxaPromise;
  }

  const headers = { 'Content-Type': 'application/json' };
  if (authStore.token) {
    headers['x-token'] = authStore.token;
    headers['Authorization'] = `Bearer ${authStore.token}`;
  }

  refreshTaxxaPromise = axios
    .post(
      `${BASE_URL}/AuthTaxxa`,
      {
        sEmail: authStore.taxxaCorreo,
        sPass: authStore.taxxaClave,
        dominio: authStore.taxxaDominio
      },
      { headers }
    )
    .then((res) => {
      const stoken = extraerStokenTaxxa(res.data);
      if (stoken) {
        authStore.updateTaxxaToken(stoken);
        return stoken;
      }
      return null;
    })
    .catch((err) => {
      console.error('Error al renovar el token de Taxxa automáticamente:', err);
      return null;
    })
    .finally(() => {
      refreshTaxxaPromise = null;
    });

  return refreshTaxxaPromise;
};

export const renewToken = async () => {
  const authStore = useAuthStore();
  if (!authStore.canRenew()) {
    return null;
  }

  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = axios
    .post(
      `${BASE_URL}/Auth/login`,
      {
        Empresa: authStore.empresa,
        userName: authStore.userName,
        clave: authStore.clave
      },
      { headers: { 'Content-Type': 'application/json' } }
    )
    .then((res) => {
      const data = res.data;
      if (data && data.result === 1 && data.data && data.data.token) {
        authStore.updateToken(data.data.token);
        return data.data.token;
      }
      return null;
    })
    .catch((err) => {
      console.error('Error al renovar el token automáticamente:', err);
      return null;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

// Interceptor de petición: renueva el token de ContarERP y/o Taxxa si está por expirar
axiosInstance.interceptors.request.use(
  async (config) => {
    const authStore = useAuthStore();
    const isLoginRequest = config.url && config.url.includes('/Auth/login');
    const isTaxxaDataRequest = config.url && config.url.includes('/AuthTaxxa/');

    if (!isLoginRequest && authStore.token && authStore.needsRenewal() && authStore.canRenew()) {
      await renewToken();
    }

    if (isTaxxaDataRequest && authStore.taxxaToken && authStore.needsTaxxaRenewal() && authStore.canRenewTaxxa()) {
      const newTaxxaToken = await renewTaxxaToken();
      if (newTaxxaToken) {
        config.headers['Authorization'] = `Bearer ${newTaxxaToken}`;
      }
    }

    const token = authStore.token;
    if (token) {
      if (!config.headers['x-token']) {
        config.headers['x-token'] = token;
      }
      if (!config.headers['Authorization']) {
        config.headers['Authorization'] = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Interceptor de respuesta: si el servidor responde 401, renueva y reintenta una vez
axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const isLoginRequest = originalRequest?.url && originalRequest.url.includes('/Auth/login');
    const isTaxxaDataRequest = originalRequest?.url && originalRequest.url.includes('/AuthTaxxa/');

    if (error.response && error.response.status === 401 && isTaxxaDataRequest && !originalRequest._taxxaRetry) {
      originalRequest._taxxaRetry = true;
      const authStore = useAuthStore();

      if (authStore.canRenewTaxxa()) {
        const newTaxxaToken = await renewTaxxaToken();
        if (newTaxxaToken) {
          originalRequest.headers['Authorization'] = `Bearer ${newTaxxaToken}`;
          return axiosInstance(originalRequest);
        }
      }

      authStore.clearTaxxaSession();
      return Promise.reject(error);
    }

    if (error.response && error.response.status === 401 && !isLoginRequest && !isTaxxaDataRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      const authStore = useAuthStore();

      if (authStore.canRenew()) {
        const newToken = await renewToken();
        if (newToken) {
          originalRequest.headers['x-token'] = newToken;
          originalRequest.headers['Authorization'] = `Bearer ${newToken}`;
          return axiosInstance(originalRequest);
        }
      }

      authStore.clearSession();
      router.replace('/login');
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;