<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/Auth.js';
import { getData } from '../services/apiCliente.js';

const router = useRouter();
const authStore = useAuthStore();

// Modo de búsqueda: 'nit' o 'batch'
const modoBusqueda = ref('nit');
const valorBusqueda = ref('');
const anioSeleccionado = ref('todos');
const mesSeleccionado = ref('todos');
const tiposDocumento = ref([]);
const tipoSeleccionado = ref('');
const busquedaTipo = ref('');
const mostrarListaTipos = ref(false);
const isLoading = ref(false);
const movimientos = ref([]);
const mensaje = ref('');
const errorMensaje = ref('');
const haBuscado = ref(false);
const movimientoSeleccionado = ref(null);
const nitCopiado = ref(null);

const copiarNit = async (nit) => {
  try {
    await navigator.clipboard.writeText(String(nit));
    nitCopiado.value = String(nit);
    setTimeout(() => {
      if (nitCopiado.value === String(nit)) {
        nitCopiado.value = null;
      }
    }, 1600);
  } catch (err) {
    console.error('No se pudo copiar el NIT:', err);
  }
};

const abrirDetalle = (item) => {
  movimientoSeleccionado.value = item;
};

const cerrarDetalle = () => {
  movimientoSeleccionado.value = null;
};

const tieneTexto = (val) => {
  return val !== undefined && val !== null && String(val).trim() !== '';
};

// Lista de años desde 2012 hasta 2026 en orden descendente
const aniosDisponibles = Array.from({ length: 2026 - 2012 + 1 }, (_, i) => 2026 - i);

// Meses del año
const mesesDisponibles = [
  { valor: 1, nombre: 'Enero' },
  { valor: 2, nombre: 'Febrero' },
  { valor: 3, nombre: 'Marzo' },
  { valor: 4, nombre: 'Abril' },
  { valor: 5, nombre: 'Mayo' },
  { valor: 6, nombre: 'Junio' },
  { valor: 7, nombre: 'Julio' },
  { valor: 8, nombre: 'Agosto' },
  { valor: 9, nombre: 'Septiembre' },
  { valor: 10, nombre: 'Octubre' },
  { valor: 11, nombre: 'Noviembre' },
  { valor: 12, nombre: 'Diciembre' },
];

const formatearTipoDoc = (doc) => `${doc.subtipo} - ${doc.descripcion}`;

const sincronizarTextoTipo = () => {
  if (!tipoSeleccionado.value) {
    busquedaTipo.value = '';
    return;
  }
  const doc = tiposDocumento.value.find((d) => d.subtipo === tipoSeleccionado.value);
  busquedaTipo.value = doc ? formatearTipoDoc(doc) : tipoSeleccionado.value;
};

const tiposFiltrados = computed(() => {
  const q = busquedaTipo.value.trim().toLowerCase();
  if (!q) return tiposDocumento.value;

  // Si el texto coincide exactamente con el elemento actualmente seleccionado, mostrar toda la lista
  const seleccionado = tiposDocumento.value.find((d) => d.subtipo === tipoSeleccionado.value);
  if (seleccionado && formatearTipoDoc(seleccionado).toLowerCase() === q) {
    return tiposDocumento.value;
  }

  return tiposDocumento.value.filter(
    (d) =>
      String(d.subtipo || '').toLowerCase().includes(q) ||
      String(d.descripcion || '').toLowerCase().includes(q)
  );
});

const seleccionarTipo = (subtipo) => {
  tipoSeleccionado.value = subtipo;
  sincronizarTextoTipo();
  mostrarListaTipos.value = false;
};

const alEnfocarTipo = (event) => {
  mostrarListaTipos.value = true;
  event.target.select();
};

const alPerderFocoTipo = () => {
  mostrarListaTipos.value = false;
  const q = busquedaTipo.value.trim().toLowerCase();
  if (!q) {
    tipoSeleccionado.value = '';
    return;
  }
  const exacto = tiposDocumento.value.find(
    (d) =>
      String(d.subtipo || '').toLowerCase() === q ||
      formatearTipoDoc(d).toLowerCase() === q
  );
  if (exacto) {
    tipoSeleccionado.value = exacto.subtipo;
  }
  sincronizarTextoTipo();
};

const cargarTiposDocumento = async () => {
  try {
    const response = await getData('/Contabilidad/TiposDocumento');
    if (response && response.result === 1 && Array.isArray(response.data)) {
      tiposDocumento.value = response.data;
      sincronizarTextoTipo();
    } else if (response && Array.isArray(response.data)) {
      tiposDocumento.value = response.data;
      sincronizarTextoTipo();
    } else {
      console.error('Mensaje del servidor (TiposDocumento):', response?.message || response);
    }
  } catch (error) {
    const serverMsg = error.response?.data?.message || error.message || error;
    console.error('Error al cargar tipos de documento:', serverMsg);
  }
};

onMounted(() => {
  if (!authStore.token) {
    router.replace('/login');
    return;
  }
  cargarTiposDocumento();
});

// Si el año cambia a 'todos', reseteamos mes a 'todos'
watch(anioSeleccionado, (nuevoAnio) => {
  if (nuevoAnio === 'todos') {
    mesSeleccionado.value = 'todos';
  }
});

const seleccionarModo = (modo) => {
  modoBusqueda.value = modo;
  valorBusqueda.value = '';
  errorMensaje.value = '';
};

const formatearMoneda = (valor) => {
  if (valor === undefined || valor === null) return '$0.00';
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 2
  }).format(valor);
};

// Extrae año y mes exactos del movimiento según la fecha contable
const extraerFechaContable = (item) => {
  const fechaStr = item.fecha || item.fechaSistema || '';
  if (!fechaStr) return { anio: null, mes: null };

  // Formato habitual: DD/MM/YYYY o D/M/YYYY
  const match = String(fechaStr).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) {
    return {
      mes: parseInt(match[2], 10),
      anio: parseInt(match[3], 10)
    };
  }

  // Fallback ISO: YYYY-MM-DD
  const matchIso = String(fechaStr).match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (matchIso) {
    return {
      anio: parseInt(matchIso[1], 10),
      mes: parseInt(matchIso[2], 10)
    };
  }

  return { anio: null, mes: null };
};

// Filtrado de movimientos por año y mes exactos
const movimientosFiltrados = computed(() => {
  return movimientos.value.filter((item) => {
    const { anio, mes } = extraerFechaContable(item);

    // Filtro por año
    if (anioSeleccionado.value !== 'todos') {
      if (anio !== Number(anioSeleccionado.value)) {
        return false;
      }
    }

    // Filtro por mes (solo activo si hay año seleccionado)
    if (anioSeleccionado.value !== 'todos' && mesSeleccionado.value !== 'todos') {
      if (mes !== Number(mesSeleccionado.value)) {
        return false;
      }
    }

    return true;
  });
});

const nombreMesSeleccionado = computed(() => {
  if (mesSeleccionado.value === 'todos') return '';
  const m = mesesDisponibles.find((m) => m.valor === Number(mesSeleccionado.value));
  return m ? m.nombre : '';
});

const ejecutarBusqueda = async () => {
  if (!valorBusqueda.value || String(valorBusqueda.value).trim() === '') {
    errorMensaje.value = `Por favor, ingresa el ${modoBusqueda.value === 'nit' ? 'NIT del tercero' : 'número de batch'}.`;
    return;
  }

  isLoading.value = true;
  errorMensaje.value = '';
  mensaje.value = '';
  haBuscado.value = true;

  const valorNumerico = Number(valorBusqueda.value);
  const valorLimpio = !isNaN(valorNumerico) ? valorNumerico : valorBusqueda.value;

  const queryParams = {};
  if (tipoSeleccionado.value) {
    queryParams.tipo = tipoSeleccionado.value;
  }
  if (modoBusqueda.value === 'nit') {
    queryParams.nitTercero = valorLimpio;
  } else if (modoBusqueda.value === 'batch') {
    queryParams.batch = valorLimpio;
  }

  try {
    // Petición GET con query params: ?tipo=CT&nitTercero=... o ?tipo=CT&batch=...
    const response = await getData('/Contabilidad/consultarMovimiento', queryParams);

    console.log('--- RESPUESTA CONSULTA MOVIMIENTO ---');
    console.log(response);

    if (response && response.result === 1 && Array.isArray(response.data)) {
      movimientos.value = response.data;
      mensaje.value = response.message || 'Comprobantes consultados con éxito';
    } else if (response && Array.isArray(response.data)) {
      movimientos.value = response.data;
      mensaje.value = response.message || '';
    } else {
      movimientos.value = [];
      const serverMsg = (response && response.message) || 'No se encontraron comprobantes para la consulta.';
      console.error('Mensaje del servidor (fallo en respuesta):', serverMsg);
      errorMensaje.value = serverMsg;
    }
  } catch (error) {
    movimientos.value = [];
    if (error.response && error.response.data) {
      const serverData = error.response.data;
      const serverMsg = typeof serverData === 'string'
        ? serverData
        : serverData.message || 'Error al realizar la consulta.';
      console.error('Mensaje del servidor (error HTTP):', serverMsg, serverData);
      errorMensaje.value = serverMsg;
    } else {
      console.error('Error al consultar movimientos:', error.message || error);
      errorMensaje.value = 'Error de conexión con el servidor.';
    }
  } finally {
    isLoading.value = false;
  }
};

const irAInicio = () => {
  router.push('/');
};

const cerrarSesion = () => {
  authStore.clearSession();
  router.push('/login');
};
</script>

<template>
  <div class="buscar-page">
    <header class="buscar-header">
      <div class="buscar-title-group">
        <h1 class="buscar-title">Consultar Movimiento</h1>
        <p class="buscar-subtitle">Consulta de movimientos contables registrados por NIT o Batch</p>
      </div>

      <div class="user-info-bar">
        <div class="user-details" v-if="authStore.userName">
          <span class="user-name">{{ authStore.nombre || authStore.userName }}</span>
          <span class="user-empresa">Empresa: {{ authStore.empresa }}</span>
        </div>
        <div class="header-actions">
          <button class="btn-nav-inicio" @click="irAInicio" title="Ir al Inicio">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
            <span>Inicio</span>
          </button>
          <button class="btn-logout" @click="cerrarSesion">
            Cerrar Sesión
          </button>
        </div>
      </div>
    </header>

    <main class="buscar-main">
      <!-- Selector de Modo, Filtros de Fecha y Barra Buscadora -->
      <section class="search-control-panel">
        <div class="mode-selector">
          <span class="selector-label">Consultar por:</span>
          <div class="selector-buttons">
            <button
              type="button"
              class="mode-btn"
              :class="{ active: modoBusqueda === 'nit' }"
              @click="seleccionarModo('nit')"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              <span>NIT Tercero</span>
            </button>
            <button
              type="button"
              class="mode-btn"
              :class="{ active: modoBusqueda === 'batch' }"
              @click="seleccionarModo('batch')"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                <line x1="8" y1="21" x2="16" y2="21"></line>
                <line x1="12" y1="17" x2="12" y2="21"></line>
              </svg>
              <span>Número de Batch</span>
            </button>
          </div>

          <!-- Selector buscable de Tipo de Documento -->
          <div class="tipo-filter-item">
            <label for="tipo-combobox" class="selector-label">Tipo:</label>
            <div class="tipo-combobox">
              <input
                id="tipo-combobox"
                v-model="busquedaTipo"
                type="text"
                class="filter-select tipo-combobox-input"
                placeholder="Ninguno (escribe ej. CT)..."
                autocomplete="off"
                @focus="alEnfocarTipo"
                @input="mostrarListaTipos = true"
                @blur="alPerderFocoTipo"
              />
              <button
                v-if="busquedaTipo"
                type="button"
                class="tipo-clear-btn"
                @mousedown.prevent="seleccionarTipo('')"
                title="Quitar tipo (Ninguno)"
                aria-label="Quitar tipo"
              >
                ×
              </button>
              <ul v-if="mostrarListaTipos" class="tipo-dropdown">
                <li
                  class="tipo-option"
                  :class="{ active: tipoSeleccionado === '' }"
                  @mousedown.prevent="seleccionarTipo('')"
                >
                  Ninguno
                </li>
                <li
                  v-for="(doc, idx) in tiposFiltrados"
                  :key="`${doc.tipo}-${doc.subtipo}-${idx}`"
                  class="tipo-option"
                  :class="{ active: tipoSeleccionado === doc.subtipo }"
                  @mousedown.prevent="seleccionarTipo(doc.subtipo)"
                >
                  <strong>{{ doc.subtipo }}</strong> - {{ doc.descripcion }}
                </li>
                <li v-if="tiposFiltrados.length === 0" class="tipo-option-empty">
                  Sin coincidencias
                </li>
              </ul>
            </div>
          </div>

          <!-- Filtros de Año y Mes -->
          <div class="date-filters-group">
            <div class="filter-item">
              <label for="anio-select" class="selector-label">Año:</label>
              <select id="anio-select" v-model="anioSeleccionado" class="filter-select">
                <option value="todos">Todos los años</option>
                <option v-for="anio in aniosDisponibles" :key="anio" :value="anio">
                  {{ anio }}
                </option>
              </select>
            </div>

            <!-- El selector de Mes aparece cuando se selecciona un año específico -->
            <div class="filter-item" v-if="anioSeleccionado !== 'todos'">
              <label for="mes-select" class="selector-label">Mes:</label>
              <select id="mes-select" v-model="mesSeleccionado" class="filter-select">
                <option value="todos">Todos los meses</option>
                <option v-for="mes in mesesDisponibles" :key="mes.valor" :value="mes.valor">
                  {{ mes.nombre }}
                </option>
              </select>
            </div>
          </div>
        </div>

        <form class="search-form" @submit.prevent="ejecutarBusqueda">
          <div class="search-input-wrapper">
            <svg class="search-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              v-model="valorBusqueda"
              type="text"
              class="search-input"
              :placeholder="modoBusqueda === 'nit' ? 'Escribe el NIT del tercero (ej. 900123456)...' : 'Escribe el número de Batch (ej. 101)...'"
              :disabled="isLoading"
              autofocus
            />
          </div>
          <button type="submit" class="search-submit-btn" :disabled="isLoading">
            <span v-if="!isLoading">Buscar</span>
            <span v-else>Consultando...</span>
          </button>
        </form>
      </section>

      <!-- Mensajes de Error -->
      <div v-if="errorMensaje" class="message-box error">
        <span>⚠️ {{ errorMensaje }}</span>
      </div>

      <!-- Resultados: Cards de Movimiento (2 Filas) -->
      <section v-if="movimientosFiltrados.length > 0" class="results-container">
        <div class="results-header">
          <h2 class="results-count">
            Movimientos Encontrados ({{ movimientosFiltrados.length }}
            <span v-if="anioSeleccionado !== 'todos'">
              en
              <span v-if="mesSeleccionado !== 'todos'"> {{ nombreMesSeleccionado }} de </span>
              {{ anioSeleccionado }}
            </span>)
          </h2>
          <span class="results-badge" v-if="mensaje">{{ mensaje }}</span>
        </div>

        <article
          v-for="(item, index) in movimientosFiltrados"
          :key="index"
          class="movimiento-card"
        >
          <!-- Fila 1: Datos Principales + Botón Ojito a la derecha -->
          <div class="card-top-wrapper">
            <div class="card-row-primary">
              <div class="field-group">
                <span class="field-label">NIT</span>
                <div class="nit-copy-group">
                  <span class="field-value highlight">{{ item.nit }}</span>
                  <button
                    v-if="tieneTexto(item.nit)"
                    type="button"
                    class="btn-copy-nit"
                    :class="{ copied: nitCopiado === String(item.nit) }"
                    @click="copiarNit(item.nit)"
                    :title="nitCopiado === String(item.nit) ? '¡Copiado!' : 'Copiar NIT'"
                  >
                    <svg v-if="nitCopiado !== String(item.nit)" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    <svg v-else viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <span>{{ nitCopiado === String(item.nit) ? 'Copiado' : 'Copiar' }}</span>
                  </button>
                </div>
              </div>

              <div class="field-group">
                <span class="field-label">Cuenta Contable</span>
                <span class="field-value">{{ item.cuentaContable }}</span>
              </div>

              <div class="field-group">
                <span class="field-label">Batch</span>
                <span class="field-value highlight">#{{ item.batch }}</span>
              </div>

              <div class="field-group">
                <span class="field-label">Fecha</span>
                <span class="field-value">{{ item.fecha }}</span>
              </div>

              <div class="field-group">
                <span class="field-label">Débito</span>
                <span class="field-value debito">{{ formatearMoneda(item.debito) }}</span>
              </div>

              <div class="field-group">
                <span class="field-label">Crédito</span>
                <span class="field-value credito">{{ formatearMoneda(item.credito) }}</span>
              </div>
            </div>

            <button
              type="button"
              class="btn-ver-detalle"
              @click="abrirDetalle(item)"
              title="Ver todos los detalles del movimiento"
              aria-label="Ver detalles del movimiento"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
            </button>
          </div>

          <!-- Fila 2: Descripción y Observaciones -->
          <div class="card-row-secondary">
            <div class="note-field">
              <span class="note-label">Descripción</span>
              <span class="note-value" :class="{ empty: !tieneTexto(item.descripcion) }">
                {{ tieneTexto(item.descripcion) ? item.descripcion : 'No se registró descripción' }}
              </span>
            </div>

            <div class="note-field">
              <span class="note-label">Observaciones</span>
              <span class="note-value" :class="{ empty: !tieneTexto(item.observaciones) }">
                {{ tieneTexto(item.observaciones) ? item.observaciones : 'No se registraron observaciones' }}
              </span>
            </div>
          </div>
        </article>
      </section>

      <!-- Estado cuando la consulta trajo datos pero el filtro de fecha no coincide -->
      <div v-else-if="movimientos.length > 0 && movimientosFiltrados.length === 0" class="empty-state">
        <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <h3 class="empty-title">
          Sin movimientos para {{ mesSeleccionado !== 'todos' ? nombreMesSeleccionado + ' de ' : '' }}{{ anioSeleccionado }}
        </h3>
        <p class="empty-desc">
          Hay {{ movimientos.length }} movimientos en total para este comprobante, pero ninguno coincide con el periodo seleccionado.
        </p>
      </div>

      <!-- Estado vacío cuando no hay resultados en la consulta -->
      <div v-else-if="haBuscado && !isLoading && !errorMensaje" class="empty-state">
        <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <h3 class="empty-title">Sin resultados</h3>
        <p class="empty-desc">No se encontraron movimientos registrados con el criterio ingresado.</p>
      </div>
    </main>

    <!-- Modal Informativo con todos los campos del movimiento -->
    <div v-if="movimientoSeleccionado" class="detail-modal-backdrop" @click.self="cerrarDetalle">
      <div class="detail-modal" role="dialog" aria-modal="true" aria-labelledby="modal-detail-title">
        <div class="detail-modal-header">
          <h3 id="modal-detail-title" class="detail-modal-title">Detalle completo del movimiento</h3>
          <span class="detail-modal-badge" v-if="tieneTexto(movimientoSeleccionado.tipo)">
            Tipo: {{ movimientoSeleccionado.tipo }}
          </span>
        </div>

        <div class="detail-modal-grid">
          <div class="detail-item">
            <span class="detail-label">Tipo</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.tipo) ? movimientoSeleccionado.tipo : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">NIT</span>
            <span class="detail-value highlight">{{ movimientoSeleccionado.nit ?? '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Cuenta Contable</span>
            <span class="detail-value">{{ movimientoSeleccionado.cuentaContable ?? '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Batch</span>
            <span class="detail-value highlight">#{{ movimientoSeleccionado.batch ?? '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Fecha</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.fecha) ? movimientoSeleccionado.fecha : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Fecha Sistema</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.fechaSistema) ? movimientoSeleccionado.fechaSistema : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Débito</span>
            <span class="detail-value debito">{{ formatearMoneda(movimientoSeleccionado.debito) }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Crédito</span>
            <span class="detail-value credito">{{ formatearMoneda(movimientoSeleccionado.credito) }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Base</span>
            <span class="detail-value">{{ formatearMoneda(movimientoSeleccionado.base) }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Invc</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.invc) ? movimientoSeleccionado.invc : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Departamento</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.departamento) ? movimientoSeleccionado.departamento : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Centro de Costo</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.centroCosto) ? movimientoSeleccionado.centroCosto : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Proyecto</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.proyecto) ? movimientoSeleccionado.proyecto : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Actividad</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.actividad) ? movimientoSeleccionado.actividad : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Usuario</span>
            <span class="detail-value">{{ tieneTexto(movimientoSeleccionado.usuario) ? movimientoSeleccionado.usuario : '—' }}</span>
          </div>
          <div class="detail-item detail-item-full">
            <span class="detail-label">Descripción</span>
            <span class="detail-value" :class="{ empty: !tieneTexto(movimientoSeleccionado.descripcion) }">
              {{ tieneTexto(movimientoSeleccionado.descripcion) ? movimientoSeleccionado.descripcion : 'No se registró descripción' }}
            </span>
          </div>
          <div class="detail-item detail-item-full">
            <span class="detail-label">Observaciones</span>
            <span class="detail-value" :class="{ empty: !tieneTexto(movimientoSeleccionado.observaciones) }">
              {{ tieneTexto(movimientoSeleccionado.observaciones) ? movimientoSeleccionado.observaciones : 'No se registraron observaciones' }}
            </span>
          </div>
        </div>

        <div class="detail-modal-footer">
          <button type="button" class="btn-modal-salir" @click="cerrarDetalle">
            Salir
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style src="../styles/consultarMovimiento.css"></style>
