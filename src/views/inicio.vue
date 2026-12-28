<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/Auth.js';

const router = useRouter();
const authStore = useAuthStore();
const isMenuOpen = ref(false);

const irAComprobante = () => {
  isMenuOpen.value = false;
  // Si ya tiene sesión activa (token existente), entra directo a comprobanteContable
  if (authStore.token) {
    router.push('/comprobanteContable');
  } else {
    router.push({ path: '/login', query: { redirect: '/comprobanteContable' } });
  }
};

const irAConsultarMovimiento = () => {
  isMenuOpen.value = false;
  if (authStore.token) {
    router.push('/consultarMovimiento');
  } else {
    router.push({ path: '/login', query: { redirect: '/consultarMovimiento' } });
  }
};

const irACuentasPuc = () => {
  isMenuOpen.value = false;
  if (authStore.token) {
    router.push('/cuentasPuc');
  } else {
    router.push('/login');
  }
};

const irATaxxa = () => {
  isMenuOpen.value = false;
  if (authStore.token) {
    router.push('/taxxa');
  } else {
    router.push('/login');
  }
};

const toggleMenu = () => {
  isMenuOpen.value = !isMenuOpen.value;
};

const irALogin = () => {
  isMenuOpen.value = false;
  router.push('/login');
};

const cerrarSesion = () => {
  isMenuOpen.value = false;
  authStore.clearSession();
};
</script>

<template>
  <div class="inicio-container">
    <!-- Barra superior con estado de sesión y menú hamburguesa -->
    <nav class="inicio-nav">
      <div class="inicio-auth-bar">
        <template v-if="authStore.token">
          <div class="inicio-user-pill">
            <span class="session-dot active" title="Sesión activa"></span>
            <div class="inicio-user-meta">
              <span class="inicio-user-name">{{ authStore.nombre || authStore.userName || 'Usuario activo' }}</span>
              <span v-if="authStore.empresa" class="inicio-user-empresa">Empresa: {{ authStore.empresa }}</span>
            </div>
          </div>
          <button class="inicio-btn-logout" @click="cerrarSesion" title="Cerrar sesión">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
              <polyline points="16 17 21 12 16 7"></polyline>
              <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
            <span>Cerrar Sesión</span>
          </button>
        </template>
        <template v-else>
          <div class="inicio-guest-pill">
            <span class="session-dot inactive" title="Sin sesión activa"></span>
            <span>Sin iniciar sesión</span>
          </div>
          <button class="inicio-btn-login" @click="irALogin">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path>
              <polyline points="10 17 15 12 10 7"></polyline>
              <line x1="15" y1="12" x2="3" y2="12"></line>
            </svg>
            <span>Iniciar Sesión</span>
          </button>
        </template>
      </div>

      <button class="hamburger-btn" @click="toggleMenu" aria-label="Abrir menú de módulos">
        <svg class="hamburger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="3" y1="12" x2="21" y2="12"></line>
          <line x1="3" y1="6" x2="21" y2="6"></line>
          <line x1="3" y1="18" x2="21" y2="18"></line>
        </svg>
      </button>
    </nav>

    <!-- Menú lateral / Drawer -->
    <div v-if="isMenuOpen" class="drawer-backdrop" @click="isMenuOpen = false"></div>
    <aside v-if="isMenuOpen" class="drawer-menu">
      <div class="drawer-header">
        <h3 class="drawer-title">Módulos del Sistema</h3>
        <button class="drawer-close-btn" @click="isMenuOpen = false" aria-label="Cerrar menú">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
      <div class="drawer-options">
        <div class="drawer-item" @click="irAComprobante">
          <svg class="drawer-item-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
            <polyline points="10 9 9 9 8 9"></polyline>
          </svg>
          <span>Comprobante Contable</span>
        </div>

        <div class="drawer-item" @click="irAConsultarMovimiento">
          <svg class="drawer-item-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <span>Consultar Movimiento</span>
        </div>

        <div class="drawer-item" @click="irACuentasPuc">
          <svg class="drawer-item-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
          </svg>
          <span>Cuentas PUC</span>
        </div>

        <div class="drawer-item" @click="irATaxxa">
          <svg class="drawer-item-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7 10 12 15 17 10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
          <span>Taxxa</span>
        </div>
      </div>
    </aside>

    <header class="inicio-header">
      <div class="inicio-badge">
        <span class="badge-dot"></span>
        <span>Sistema de Gestión Contable</span>
      </div>
      <h1 class="inicio-title">
        Bienvenido a <span class="title-gradient">ContarERP</span>
      </h1>
      <p class="inicio-subtitle">
        Plataforma unificada para administración financiera y control de comprobantes contables.
      </p>
    </header>

    <main class="inicio-main">
      <div class="modules-grid">
        <article class="module-card" @click="irAComprobante" role="button" tabindex="0">
          <div class="card-glow"></div>
          <div class="card-top">
            <div class="card-icon-wrapper">
              <svg class="card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
              </svg>
            </div>
            <span class="card-tag">Disponible</span>
          </div>

          <div class="card-info">
            <h2 class="card-title">Comprobante Contable</h2>
            <p class="card-description">
              Crea, consulta y gestiona los comprobantes contables con validación en tiempo real.
            </p>
          </div>

          <div class="card-action">
            <span>Acceder al módulo</span>
            <svg class="action-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </div>
        </article>

        <article class="module-card" @click="irAConsultarMovimiento" role="button" tabindex="0">
          <div class="card-glow"></div>
          <div class="card-top">
            <div class="card-icon-wrapper">
              <svg class="card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
            </div>
            <span class="card-tag">Consultas</span>
          </div>

          <div class="card-info">
            <h2 class="card-title">Consultar Movimiento</h2>
            <p class="card-description">
              Filtra y consulta movimientos contables por NIT, batch, tipo de documento y periodo.
            </p>
          </div>

          <div class="card-action">
            <span>Consultar registros</span>
            <svg class="action-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </div>
        </article>

        <article class="module-card" @click="irACuentasPuc" role="button" tabindex="0">
          <div class="card-glow"></div>
          <div class="card-top">
            <div class="card-icon-wrapper">
              <svg class="card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
              </svg>
            </div>
            <span class="card-tag">Catálogo</span>
          </div>

          <div class="card-info">
            <h2 class="card-title">Cuentas PUC</h2>
            <p class="card-description">
              Explora y gestiona el Plan Único de Cuentas, naturalezas y parámetros contables.
            </p>
          </div>

          <div class="card-action">
            <span>Acceder al catálogo</span>
            <svg class="action-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </div>
        </article>

        <article class="module-card" @click="irATaxxa" role="button" tabindex="0">
          <div class="card-glow"></div>
          <div class="card-top">
            <div class="card-icon-wrapper">
              <svg class="card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
            </div>
            <span class="card-tag">Taxxa</span>
          </div>

          <div class="card-info">
            <h2 class="card-title">Taxxa</h2>
            <p class="card-description">
              Importar desde Taxxa
            </p>
          </div>

          <div class="card-action">
            <span>Importar desde Taxxa</span>
            <svg class="action-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </div>
        </article>
      </div>
    </main>
  </div>
</template>

<style src="../styles/inicio.css"></style>