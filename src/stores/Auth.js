import { defineStore } from "pinia";
import { ref } from "vue";

export const useAuthStore = defineStore(
  "auth",
  () => {
    const token = ref("");
    const userName = ref("");
    const nombre = ref("");
    const empresa = ref("");
    const clave = ref("");
    const tokenTimestamp = ref(0);
    const taxxaToken = ref("");
    const taxxaDominio = ref("");
    const taxxaCorreo = ref("");
    const taxxaClave = ref("");
    const taxxaTokenTimestamp = ref(0);
    const configuracion = ref(null);

    const ONE_HOUR_MS = 60 * 60 * 1000;

    const setSession = (data) => {
      token.value = data.token || "";
      userName.value = data.userName || "";
      nombre.value = data.nombre || "";
      empresa.value = data.empresa || "";
      if (data.clave !== undefined) {
        clave.value = data.clave || "";
      }
      tokenTimestamp.value = Date.now();
    };

    const updateToken = (newToken) => {
      token.value = newToken || "";
      tokenTimestamp.value = Date.now();
    };

    const setTaxxaSession = (stoken, dominio = "", correo = "", claveTaxxa = "") => {
      taxxaToken.value = stoken || "";
      taxxaTokenTimestamp.value = Date.now();
      if (dominio) {
        taxxaDominio.value = dominio;
      }
      if (correo) {
        taxxaCorreo.value = correo;
      }
      if (claveTaxxa) {
        taxxaClave.value = claveTaxxa;
      }
    };

    const updateTaxxaToken = (newToken) => {
      taxxaToken.value = newToken || "";
      taxxaTokenTimestamp.value = Date.now();
    };

    const clearTaxxaSession = () => {
      taxxaToken.value = "";
      taxxaDominio.value = "";
      taxxaCorreo.value = "";
      taxxaClave.value = "";
      taxxaTokenTimestamp.value = 0;
    };

    const canRenewTaxxa = () => {
      return Boolean(taxxaDominio.value && taxxaCorreo.value && taxxaClave.value);
    };

    const needsTaxxaRenewal = (maxAgeMs = 50 * 60 * 1000) => {
      if (!taxxaToken.value) return false;
      if (!taxxaTokenTimestamp.value) return true;
      if (Date.now() - taxxaTokenTimestamp.value >= maxAgeMs) return true;

      try {
        const parts = taxxaToken.value.split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
          if (payload.exp) {
            const expMs = payload.exp * 1000;
            if (Date.now() >= expMs - 5 * 60 * 1000) {
              return true;
            }
          }
        }
      } catch {
        // Si no es JWT decodificable, se confía en taxxaTokenTimestamp
      }

      return false;
    };

    const setConfiguracion = (data) => {
      configuracion.value = data || null;
    };

    const clearSession = () => {
      token.value = "";
      userName.value = "";
      nombre.value = "";
      empresa.value = "";
      clave.value = "";
      tokenTimestamp.value = 0;
      taxxaToken.value = "";
      taxxaDominio.value = "";
      taxxaCorreo.value = "";
      taxxaClave.value = "";
      taxxaTokenTimestamp.value = 0;
      configuracion.value = null;
    };

    const canRenew = () => {
      return Boolean(empresa.value && userName.value && clave.value);
    };

    const needsRenewal = (maxAgeMs = ONE_HOUR_MS) => {
      if (!token.value) return false;
      if (!tokenTimestamp.value) return true;
      if (Date.now() - tokenTimestamp.value >= maxAgeMs) return true;

      // También verificamos el claim 'exp' del JWT si es decodificable
      try {
        const parts = token.value.split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
          if (payload.exp) {
            const expMs = payload.exp * 1000;
            // Renovar si ya expiró o le quedan menos de 5 minutos
            if (Date.now() >= expMs - 5 * 60 * 1000) {
              return true;
            }
          }
        }
      } catch {
        // Si no se puede decodificar, se confía en tokenTimestamp
      }

      return false;
    };

    return {
      token,
      userName,
      nombre,
      empresa,
      clave,
      tokenTimestamp,
      taxxaToken,
      taxxaDominio,
      taxxaCorreo,
      taxxaClave,
      taxxaTokenTimestamp,
      configuracion,
      setSession,
      updateToken,
      setTaxxaSession,
      updateTaxxaToken,
      clearTaxxaSession,
      canRenewTaxxa,
      needsTaxxaRenewal,
      setConfiguracion,
      clearSession,
      canRenew,
      needsRenewal,
    };
  },
  { persist: true }
);