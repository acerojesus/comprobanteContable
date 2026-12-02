<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/Auth.js';
import { getData } from '../services/apiCliente.js';

const router = useRouter();
const authStore = useAuthStore();

// Estado del catálogo PUC
const listaCuentas = ref([]);
const listaTiposCodigo = ref([]); // [{ codigo: 'AF', titulo: 'Activo Fijo', detalle: '...', naturaleza: '...' }]
const estadoCarga = ref('cargando'); // 'cargando' | 'exito' | 'error'
const mensajeError = ref('');

// Filtros y búsqueda
const modoBusqueda = ref('codigo'); // 'codigo' | 'tipo'
const queryBusqueda = ref('');
const naturalezaSeleccionada = ref('todas');

// Combobox buscable de Tipo/Código (ej. AF - Activo Fijo)
const tipoCodigoSeleccionado = ref('');
const busquedaTipoCodigo = ref('');
const mostrarListaTipos = ref(false);

// Modal de detalle y copiado al portapapeles
const cuentaDetalle = ref(null);
const cuentaCopiada = ref(null);

// Paginación (9 cuentas por página)
const POR_PAGINA = 9;
const paginaActual = ref(1);

const isTrue = (val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return val.trim().toLowerCase() === 'true';
  return false;
};

const cargarCatalogoPUC = async () => {
  estadoCarga.value = 'cargando';
  mensajeError.value = '';
  try {
    const response = await getData('/Contabilidad/CuentasPuc');

    if (response && response.result === 1 && response.data) {
      const natData = response.data.naturaleza || {};
      const tempMap = {};
      const tempTipos = [];

      Object.entries(natData).forEach(([nombreNaturaleza, tiposObj]) => {
        if (tiposObj && typeof tiposObj === 'object') {
          Object.entries(tiposObj).forEach(([codTipo, info]) => {
            const titulo = info.titulo || codTipo;
            const detalle = info.detalle || '';
            tempMap[codTipo] = {
              naturaleza: nombreNaturaleza,
              titulo,
              detalle
            };
            tempTipos.push({
              codigo: codTipo,
              titulo,
              detalle,
              naturaleza: nombreNaturaleza
            });
          });
        }
      });

      listaTiposCodigo.value = tempTipos.sort((a, b) => a.codigo.localeCompare(b.codigo));

      const cuentasArray = response.data.cuentas || [];
      listaCuentas.value = cuentasArray.map((c) => {
        const infoTipo = tempMap[c.tipo] || {
          naturaleza: 'General',
          titulo: c.tipo || 'Sin Tipo',
          detalle: ''
        };

        return {
          cuenta: String(c.cuenta),
          descripcion: c.descripcion || '',
          tipo: c.tipo || '',
          tipoTitulo: infoTipo.titulo,
          tipoDetalle: infoTipo.detalle,
          naturaleza: infoTipo.naturaleza,
          basertncion: isTrue(c.basertncion),
          dprtmntocsto: isTrue(c.dprtmntocsto),
          jbno: isTrue(c.jbno),
          requiereBase: c.tipo === 'RF' && isTrue(c.basertncion)
        };
      });

      estadoCarga.value = 'exito';
    } else {
      estadoCarga.value = 'error';
      mensajeError.value = (response && response.message) || 'No se pudieron obtener las cuentas PUC.';
    }
  } catch (error) {
    console.error('Error al cargar Cuentas PUC:', error);
    estadoCarga.value = 'error';
    mensajeError.value = error.response?.data?.message || error.message || 'Error de conexión con el servidor.';
  }
};

onMounted(() => {
  if (!authStore.token) {
    router.replace({ path: '/login', query: { redirect: '/cuentasPuc' } });
    return;
  }
  cargarCatalogoPUC();
});

// Combobox de Código de Tipo (ej. AF - Activo Fijo)
const formatearTipoCodigo = (item) => `${item.codigo} - ${item.titulo}`;

const sincronizarTextoTipoCodigo = () => {
  if (!tipoCodigoSeleccionado.value) {
    busquedaTipoCodigo.value = '';
    return;
  }
  const found = listaTiposCodigo.value.find((t) => t.codigo === tipoCodigoSeleccionado.value);
  busquedaTipoCodigo.value = found ? formatearTipoCodigo(found) : tipoCodigoSeleccionado.value;
};

const tiposCodigoFiltrados = computed(() => {
  const q = busquedaTipoCodigo.value.trim().toLowerCase();
  if (!q) return listaTiposCodigo.value;

  const actual = listaTiposCodigo.value.find((t) => t.codigo === tipoCodigoSeleccionado.value);
  if (actual && formatearTipoCodigo(actual).toLowerCase() === q) {
    return listaTiposCodigo.value;
  }

  return listaTiposCodigo.value.filter(
    (t) =>
      t.codigo.toLowerCase().includes(q) ||
      t.titulo.toLowerCase().includes(q)
  );
});

const seleccionarTipoCodigo = (codigo) => {
  tipoCodigoSeleccionado.value = codigo;
  sincronizarTextoTipoCodigo();
  mostrarListaTipos.value = false;

  // Si se elige un código específico, sincronizamos su naturaleza (el select queda bloqueado)
  if (codigo) {
    const found = listaTiposCodigo.value.find((t) => t.codigo === codigo);
    if (found) {
      naturalezaSeleccionada.value = found.naturaleza;
    }
  } else {
    naturalezaSeleccionada.value = 'todas';
  }
};

const alEnfocarTipoCodigo = (event) => {
  mostrarListaTipos.value = true;
  event.target.select();
};

const alPerderFocoTipoCodigo = () => {
  mostrarListaTipos.value = false;
  const q = busquedaTipoCodigo.value.trim().toLowerCase();
  if (!q) {
    seleccionarTipoCodigo('');
    return;
  }
  const exacto = listaTiposCodigo.value.find(
    (t) => t.codigo.toLowerCase() === q || formatearTipoCodigo(t).toLowerCase() === q
  );
  if (exacto) {
    seleccionarTipoCodigo(exacto.codigo);
  } else {
    sincronizarTextoTipoCodigo();
  }
};

// Filtrado de cuentas PUC
const cuentasFiltradas = computed(() => {
  let base = listaCuentas.value;

  // Si hay código de tipo seleccionado, filtrar por ese código
  if (tipoCodigoSeleccionado.value) {
    base = base.filter((c) => c.tipo === tipoCodigoSeleccionado.value);
  } else if (naturalezaSeleccionada.value !== 'todas') {
    const sel = naturalezaSeleccionada.value.toLowerCase();
    base = base.filter((c) => {
      const nat = (c.naturaleza || '').toLowerCase();
      return nat.includes(sel) || sel.includes(nat);
    });
  }

  const q = queryBusqueda.value.trim().toLowerCase();
  if (!q) {
    return base;
  }

  if (modoBusqueda.value === 'codigo') {
    return base.filter(
      (c) => c.cuenta.includes(q) || c.descripcion.toLowerCase().includes(q)
    );
  } else {
    return base.filter(
      (c) =>
        c.tipoTitulo.toLowerCase().includes(q) ||
        c.descripcion.toLowerCase().includes(q) ||
        c.tipo.toLowerCase() === q
    );
  }
});

const totalPaginas = computed(() => {
  return Math.max(1, Math.ceil(cuentasFiltradas.value.length / POR_PAGINA));
});

const cuentasPaginadas = computed(() => {
  const inicio = (paginaActual.value - 1) * POR_PAGINA;
  return cuentasFiltradas.value.slice(inicio, inicio + POR_PAGINA);
});

watch([queryBusqueda, modoBusqueda, naturalezaSeleccionada, tipoCodigoSeleccionado], () => {
  paginaActual.value = 1;
});

const paginaAnterior = () => {
  if (paginaActual.value > 1) {
    paginaActual.value--;
  }
};

const paginaSiguiente = () => {
  if (paginaActual.value < totalPaginas.value) {
    paginaActual.value++;
  }
};

// Copiar número de cuenta al portapapeles
const copiarCuenta = async (numeroCuenta) => {
  try {
    await navigator.clipboard.writeText(String(numeroCuenta));
    cuentaCopiada.value = String(numeroCuenta);
    setTimeout(() => {
      if (cuentaCopiada.value === String(numeroCuenta)) {
        cuentaCopiada.value = null;
      }
    }, 1600);
  } catch (err) {
    console.error('No se pudo copiar al portapapeles:', err);
  }
};

const abrirDetalle = (cuenta) => {
  cuentaDetalle.value = cuenta;
};

const cerrarDetalle = () => {
  cuentaDetalle.value = null;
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
  <div class="puc-page">
    <header class="puc-header">
      <div class="puc-title-group">
        <h1 class="puc-title">Cuentas PUC</h1>
        <p class="puc-subtitle">Consulta y exploración del Plan Único de Cuentas</p>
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

    <main class="puc-main">
      <!-- Panel de Controles y Filtros -->
      <section class="puc-control-panel">
        <div class="puc-filters-row">
          <div class="puc-mode-group">
            <span class="selector-label">Buscar cuenta por:</span>
            <div class="selector-buttons">
              <button
                type="button"
                class="mode-btn"
                :class="{ active: modoBusqueda === 'codigo' }"
                @click="modoBusqueda = 'codigo'"
              >
                Número / Código
              </button>
              <button
                type="button"
                class="mode-btn"
                :class="{ active: modoBusqueda === 'tipo' }"
                @click="modoBusqueda = 'tipo'"
              >
                Tipo / Título de Cuenta
              </button>
            </div>
          </div>

          <div class="puc-selects-group">
            <!-- Combobox buscable de Código / Tipo (ej. AF - Activo Fijo) -->
            <div class="puc-filter-item">
              <label for="puc-tipo-combobox" class="selector-label">Tipo:</label>
              <div class="tipo-combobox">
                <input
                  id="puc-tipo-combobox"
                  v-model="busquedaTipoCodigo"
                  type="text"
                  class="filter-select tipo-combobox-input"
                  placeholder="Ninguno (ej. AF)..."
                  autocomplete="off"
                  @focus="alEnfocarTipoCodigo"
                  @input="mostrarListaTipos = true"
                  @blur="alPerderFocoTipoCodigo"
                />
                <button
                  v-if="busquedaTipoCodigo"
                  type="button"
                  class="tipo-clear-btn"
                  @mousedown.prevent="seleccionarTipoCodigo('')"
                  title="Quitar tipo (Ninguno)"
                  aria-label="Quitar tipo"
                >
                  ×
                </button>
                <ul v-if="mostrarListaTipos" class="tipo-dropdown">
                  <li
                    class="tipo-option"
                    :class="{ active: tipoCodigoSeleccionado === '' }"
                    @mousedown.prevent="seleccionarTipoCodigo('')"
                  >
                    Ninguno
                  </li>
                  <li
                    v-for="t in tiposCodigoFiltrados"
                    :key="t.codigo"
                    class="tipo-option"
                    :class="{ active: tipoCodigoSeleccionado === t.codigo }"
                    @mousedown.prevent="seleccionarTipoCodigo(t.codigo)"
                  >
                    <strong>{{ t.codigo }}</strong> - {{ t.titulo }}
                  </li>
                  <li v-if="tiposCodigoFiltrados.length === 0" class="tipo-option-empty">
                    Sin coincidencias
                  </li>
                </ul>
              </div>
            </div>

            <!-- Select de Naturaleza (se bloquea si hay un Tipo seleccionado) -->
            <div class="puc-filter-item">
              <label for="puc-naturaleza-select" class="selector-label">Naturaleza:</label>
              <select
                id="puc-naturaleza-select"
                v-model="naturalezaSeleccionada"
                class="filter-select"
                :disabled="Boolean(tipoCodigoSeleccionado)"
                :title="tipoCodigoSeleccionado ? 'Bloqueado porque hay un tipo seleccionado' : 'Filtrar por naturaleza'"
              >
                <option value="todas">Todas las naturalezas</option>
                <option value="Naturaleza Débito">Naturaleza Débito</option>
                <option value="Naturaleza Crédito">Naturaleza Crédito</option>
                <option value="Naturaleza Especial">Naturaleza Especial</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Barra de búsqueda -->
        <div class="puc-search-wrapper">
          <svg class="puc-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            v-model="queryBusqueda"
            type="text"
            class="puc-search-input"
            :placeholder="modoBusqueda === 'codigo' ? 'Escribe el número o nombre de la cuenta (ej. 11051005, Caja)...' : 'Escribe el tipo o nombre de la cuenta (ej. Activo Fijo, Caja)...'"
          />
        </div>
      </section>

      <!-- Estado de carga o error -->
      <div v-if="estadoCarga === 'cargando'" class="puc-status-box">
        <div class="puc-spinner"></div>
        <span>Cargando catálogo de cuentas PUC...</span>
      </div>

      <div v-else-if="estadoCarga === 'error'" class="puc-error-box">
        <span>⚠️ {{ mensajeError }}</span>
      </div>

      <!-- Resultados -->
      <section v-else class="puc-results-section">
        <div class="puc-results-header">
          <h2 class="puc-results-count">
            {{ cuentasFiltradas.length }} cuentas encontradas
            <span v-if="tipoCodigoSeleccionado"> de tipo {{ tipoCodigoSeleccionado }}</span>
          </h2>
          <span class="puc-page-badge" v-if="cuentasFiltradas.length > 0">
            Página {{ paginaActual }} de {{ totalPaginas }}
          </span>
        </div>

        <div v-if="cuentasPaginadas.length > 0" class="puc-cards-grid">
          <article
            v-for="c in cuentasPaginadas"
            :key="c.cuenta"
            class="puc-card"
          >
            <div class="puc-card-main">
              <div class="puc-card-top">
                <div class="puc-code-group">
                  <span class="puc-code">{{ c.cuenta }}</span>
                  <button
                    type="button"
                    class="btn-copy-code"
                    :class="{ copied: cuentaCopiada === c.cuenta }"
                    @click="copiarCuenta(c.cuenta)"
                    :title="cuentaCopiada === c.cuenta ? '¡Copiado!' : 'Copiar número de cuenta'"
                    aria-label="Copiar número de cuenta"
                  >
                    <svg v-if="cuentaCopiada !== c.cuenta" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <span class="copy-label">{{ cuentaCopiada === c.cuenta ? 'Copiado' : 'Copiar' }}</span>
                  </button>
                </div>

                <button
                  type="button"
                  class="btn-ver-detalle"
                  @click="abrirDetalle(c)"
                  title="Ver información completa de la cuenta"
                  aria-label="Ver detalles de la cuenta"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                </button>
              </div>

              <h3 class="puc-card-title">{{ c.descripcion }}</h3>

              <div class="puc-card-type-row">
                <span class="puc-type-pill">{{ c.tipoTitulo }}</span>
              </div>
            </div>
          </article>
        </div>

        <div v-else class="puc-empty-state">
          <h3>Sin resultados</h3>
          <p>No se encontraron cuentas PUC que coincidan con los filtros seleccionados.</p>
        </div>

        <!-- Paginación (9 por página) -->
        <div v-if="totalPaginas > 1" class="puc-pagination">
          <button
            type="button"
            class="btn-page"
            :disabled="paginaActual <= 1"
            @click="paginaAnterior"
          >
            ← Anterior
          </button>
          <button
            type="button"
            class="btn-page btn-page-home"
            :disabled="paginaActual <= 1"
            @click="paginaActual = 1"
            title="Ir a la primera página"
            aria-label="Ir a la primera página"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
          </button>
          <span class="pagination-info">
            Página <strong>{{ paginaActual }}</strong> de <strong>{{ totalPaginas }}</strong>
          </span>
          <button
            type="button"
            class="btn-page"
            :disabled="paginaActual >= totalPaginas"
            @click="paginaSiguiente"
          >
            Siguiente →
          </button>
        </div>
      </section>
    </main>

    <!-- Modal Informativo de Cuenta PUC -->
    <div v-if="cuentaDetalle" class="detail-modal-backdrop" @click.self="cerrarDetalle">
      <div class="detail-modal" role="dialog" aria-modal="true" aria-labelledby="puc-modal-title">
        <div class="detail-modal-header">
          <div>
            <h3 id="puc-modal-title" class="detail-modal-title">{{ cuentaDetalle.cuenta }}</h3>
            <p class="detail-modal-subtitle">{{ cuentaDetalle.descripcion }}</p>
          </div>
          <span class="detail-modal-badge">{{ cuentaDetalle.naturaleza }}</span>
        </div>

        <div class="detail-modal-grid">
          <div class="detail-item">
            <span class="detail-label">Código de Tipo</span>
            <span class="detail-value highlight">{{ cuentaDetalle.tipo || '—' }}</span>
          </div>

          <div class="detail-item">
            <span class="detail-label">Título del Tipo</span>
            <span class="detail-value">{{ cuentaDetalle.tipoTitulo }}</span>
          </div>

          <div class="detail-item detail-item-full" v-if="cuentaDetalle.tipoDetalle">
            <span class="detail-label">Detalle del Tipo</span>
            <span class="detail-value detail-desc">{{ cuentaDetalle.tipoDetalle }}</span>
          </div>

          <div class="detail-item">
            <span class="detail-label">Base de Retención (RF)</span>
            <span class="detail-value">{{ cuentaDetalle.requiereBase ? 'Obligatoria' : 'No requerida' }}</span>
          </div>

          <div class="detail-item">
            <span class="detail-label">Depto y C. Costo</span>
            <span class="detail-value">{{ cuentaDetalle.dprtmntocsto ? 'Obligatorio' : 'No requerido' }}</span>
          </div>

          <div class="detail-item">
            <span class="detail-label">Proyecto y Actividad</span>
            <span class="detail-value">{{ cuentaDetalle.jbno ? 'Obligatorio' : 'No requerido' }}</span>
          </div>
        </div>

        <div class="detail-modal-footer">
          <button
            type="button"
            class="btn-modal-copy"
            @click="copiarCuenta(cuentaDetalle.cuenta)"
          >
            {{ cuentaCopiada === cuentaDetalle.cuenta ? '¡Número Copiado!' : 'Copiar número de cuenta' }}
          </button>
          <button type="button" class="btn-modal-salir" @click="cerrarDetalle">
            Salir
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style src="../styles/cuentasPuc.css"></style>
