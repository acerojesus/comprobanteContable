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

    const setTaxxaSession = (stoken, dominio = "") => {
      taxxaToken.value = stoken || "";
      if (dominio) {
        taxxaDominio.value = dominio;
      }
    };

    const clearTaxxaSession = () => {
      taxxaToken.value = "";
      taxxaDominio.value = "";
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
      setSession,
      updateToken,
      setTaxxaSession,
      clearTaxxaSession,
      clearSession,
      canRenew,
      needsRenewal,
    };
  },
  { persist: true }
);