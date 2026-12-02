<script setup>
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/Auth.js';

const router = useRouter();
const authStore = useAuthStore();

onMounted(() => {
  if (!authStore.token) {
    router.replace({ path: '/login', query: { redirect: '/importarComprobante' } });
  }
});

const volver = () => {
  router.push('/comprobanteContable');
};
</script>

<template>
  <div class="importar-page">
    <header class="importar-header">
      <div class="importar-title-group">
        <h1 class="importar-title">Importar Comprobante</h1>
        <p class="importar-subtitle">Carga e importación de comprobantes contables al sistema</p>
      </div>

      <div class="importar-actions">
        <button class="btn-nav-back" @click="volver">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          <span>Volver</span>
        </button>
      </div>
    </header>

    <main class="importar-main">
      <div class="importar-placeholder">
        <h2>Módulo de Importación de Comprobantes</h2>
        <p>Listo para configurar la carga e importación de archivos.</p>
      </div>
    </main>
  </div>
</template>

<style src="../styles/importarComprobante.css"></style>
