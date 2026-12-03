<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/Auth.js';
import { postData, getData } from '../services/apiCliente.js';

const router = useRouter();
const authStore = useAuthStore();

// Login Taxxa
const formTaxxa = reactive({
  dominio: authStore.taxxaDominio || '',
  correo: '',
  clave: ''
});

const showPassword = ref(false);
const isLoading = ref(false);
const errorMensaje = ref('');

// Consulta de facturas Taxxa
const hoy = new Date();
const haceUnMes = new Date(hoy.getFullYear(), hoy.getMonth() - 1, hoy.getDate());
const formatoFechaInput = (d) => d.toISOString().slice(0, 10);

const filtroFechas = reactive({
  desde: formatoFechaInput(haceUnMes),
  hasta: formatoFechaInput(hoy)
});

const consultandoFacturas = ref(false);
const errorFacturas = ref('');
const facturas = ref([]);
const totalRegistros = ref(0);
const haConsultado = ref(false);
const cachePaginas = new Map();

// Copiado al portapapeles
const refCopiada = ref(null);
const jsonCopiado = ref(false);

// Modal de Detalle de Factura (/AuthTaxxa/facturaDetalle)
const mostrarModalDetalle = ref(false);
const cargandoDetalle = ref(false);
const errorDetalle = ref('');
const detalleRaw = ref(null); // Respuesta JSON completa para descargar/copiar
const detalleFactura = ref(null); // jret extraído
const facturaListaSeleccionada = ref(null);

const itemsFactura = computed(() => {
  const f = detalleFactura.value;
  if (!f) return [];
  const rawItems = f.adocumentitems ?? f.jdocumentitems;
  if (!rawItems) return [];
  const arr = Array.isArray(rawItems)
    ? rawItems
    : typeof rawItems === 'object'
      ? Object.values(rawItems)
      : [];

  return arr.map((it) => {
    const taxObj = it.jtax?.jiva || (it.jtax && Object.values(it.jtax)[0]) || null;
    const impuestoValor = Number(taxObj?.namount ?? it.ntaxamount ?? taxObj?.nvalue ?? 0) || 0;
    const baseValor = Number(taxObj?.nbaseamount ?? it.nusertotal ?? it.ntotal ?? 0) || 0;
    const totalConImpuesto =
      taxObj && taxObj.nbaseamount !== undefined
        ? baseValor + impuestoValor
        : baseValor + impuestoValor;

    return {
      descripcion: it.sdescription || it.scustomname || 'Sin descripción',
      itemId: it.sitemid || it.rproduct || it.scode || '—',
      itemIdType: it.sitemidtype || it.wproductcodetype || '—',
      marca: tieneTexto(it.sbrandname) ? it.sbrandname : '—',
      cantidad: it.nquantity ?? it.icount ?? '0',
      precioUnitario: it.nunitprice ?? it.nprice ?? 0,
      impuestoNombre: taxObj?.sname || it.staxname || '—',
      impuestoId: it.ntaxid || (taxObj?.nrate !== undefined ? `${taxObj.nrate}%` : '—'),
      impuestoValor,
      total: totalConImpuesto
    };
  });
});

const docCompradorDetalle = computed(() => {
  const b = detalleFactura.value?.jbuyer;
  const doc =
    b?.jpartylegalentity?.sdocno ||
    b?.sdocid ||
    b?.jlegalentity?.spartylegalentitycompanyid ||
    facturaListaSeleccionada.value?.scustomerdocid ||
    '';
  const tipo = b?.wdoctype || b?.jpartylegalentity?.wdoctype || '';
  if (!doc) return '—';
  return tipo ? `${tipo} ${doc}` : String(doc);
});

const docEmisorDetalle = computed(() => {
  const s = detalleFactura.value?.jseller;
  return (
    s?.jpartylegalentity?.sdocno ||
    s?.sdocid ||
    s?.jlegalentity?.spartylegalentitycompanyid ||
    '—'
  );
});

const tipoPagoDetalle = computed(() => {
  const f = detalleFactura.value;
  return (
    f?.spaymenttype ||
    f?.wpaymentmeans ||
    facturaListaSeleccionada.value?.spaymentmeansid ||
    ''
  );
});

const totalPagarDetalle = computed(() => {
  const f = detalleFactura.value;
  if (f?.npayableamount !== undefined && f?.npayableamount !== null) return f.npayableamount;
  if (f?.ntotal !== undefined && f?.ntotal !== null) return f.ntotal;
  if (facturaListaSeleccionada.value?.ntotal !== undefined) return facturaListaSeleccionada.value.ntotal;
  return itemsFactura.value.reduce((acc, it) => acc + (Number(it.total) || 0), 0);
});

const subtotalDetalle = computed(() => {
  const f = detalleFactura.value;
  if (f?.nlineextensionamount !== undefined && f?.nlineextensionamount !== null) return f.nlineextensionamount;
  if (f?.nsubtotal !== undefined && f?.nsubtotal !== null) return f.nsubtotal;
  return totalPagarDetalle.value;
});

const labelTipoPago = (codigo) => {
  const str = String(codigo ?? '').trim();
  if (str === '1') return '1 - Contado';
  if (str === '2') return '2 - Crédito';
  return str || '—';
};

const copiarTexto = async (texto, tipo = 'ref') => {
  try {
    await navigator.clipboard.writeText(String(texto));
    if (tipo === 'ref') {
      refCopiada.value = String(texto);
      setTimeout(() => {
        if (refCopiada.value === String(texto)) refCopiada.value = null;
      }, 1600);
    } else if (tipo === 'json') {
      jsonCopiado.value = true;
      setTimeout(() => {
        jsonCopiado.value = false;
      }, 1800);
    }
  } catch (err) {
    console.error('No se pudo copiar al portapapeles:', err);
  }
};

const abrirDetalleFactura = async (item) => {
  const refCodigo = item.sref || item.sdocumentreference;
  if (!refCodigo) return;

  mostrarModalDetalle.value = true;
  cargandoDetalle.value = true;
  errorDetalle.value = '';
  detalleRaw.value = null;
  detalleFactura.value = null;
  facturaListaSeleccionada.value = item;
  jsonCopiado.value = false;

  try {
    const response = await getData(
      '/AuthTaxxa/facturaDetalle',
      {
        dominio: authStore.taxxaDominio,
        referencia: refCodigo
      },
      null,
      {
        Authorization: `Bearer ${authStore.taxxaToken}`
      }
    );

    detalleRaw.value = response;
    const jret = response?.jret ?? response?.data?.jret ?? response?.data ?? null;

    if (jret && typeof jret === 'object') {
      detalleFactura.value = jret;
    } else {
      errorDetalle.value = response?.smessage || response?.message || 'No se pudo obtener el detalle de la factura.';
    }
  } catch (error) {
    console.error('Error al consultar detalle de factura Taxxa:', error);
    if (error.response && error.response.data) {
      detalleRaw.value = error.response.data;
      const d = error.response.data;
      errorDetalle.value = typeof d === 'string' ? d : d.message || 'Error al consultar el detalle.';
    } else {
      errorDetalle.value = 'Error de conexión con el servidor.';
    }
  } finally {
    cargandoDetalle.value = false;
  }
};

const cerrarModalDetalle = () => {
  mostrarModalDetalle.value = false;
  detalleRaw.value = null;
  detalleFactura.value = null;
  errorDetalle.value = '';
};

const descargarJsonDetalle = () => {
  if (!detalleRaw.value) return;
  const sref = detalleFactura.value?.sref || 'detalle';
  const contenido = typeof detalleRaw.value === 'string'
    ? detalleRaw.value
    : JSON.stringify(detalleRaw.value, null, 2);
  const blob = new Blob([contenido], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `factura_${sref}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

// Paginación (20 facturas por página para no saturar cuando llegan miles)
const POR_PAGINA = 20;
const paginaActual = ref(1);

const totalPaginas = computed(() => {
  return Math.max(1, Math.ceil(totalRegistros.value / POR_PAGINA));
});

onMounted(() => {
  if (!authStore.token) {
    router.replace('/login');
  }
});

const extraerStoken = (obj) => {
  if (!obj || typeof obj !== 'object') return '';
  if (typeof obj.stoken === 'string' && obj.stoken.trim()) return obj.stoken.trim();
  if (typeof obj.sToken === 'string' && obj.sToken.trim()) return obj.sToken.trim();
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = extraerStoken(val);
      if (found) return found;
    }
  }
  return '';
};

const conectarTaxxa = async () => {
  errorMensaje.value = '';

  const url = formTaxxa.dominio.trim();
  if (!url || !formTaxxa.correo.trim() || !formTaxxa.clave) {
    errorMensaje.value = 'Por favor, diligencia dominio, correo y contraseña.';
    return;
  }

  isLoading.value = true;

  const payload = {
    sEmail: formTaxxa.correo.trim(),
    sPass: formTaxxa.clave,
    dominio: url
  };

  try {
    const response = await postData('/AuthTaxxa', payload);
    const stoken = extraerStoken(response);

    if (stoken) {
      authStore.setTaxxaSession(stoken, url);
      formTaxxa.clave = '';
    } else {
      errorMensaje.value =
        (response && (response.message || response.smessage)) ||
        'No se recibió el token de Taxxa. Verifica tus credenciales.';
    }
  } catch (error) {
    console.error('Error al conectar con Taxxa:', error);
    if (error.response && error.response.data) {
      const d = error.response.data;
      errorMensaje.value = typeof d === 'string' ? d : d.message || `Error HTTP ${error.response.status}`;
    } else {
      errorMensaje.value = error.message || 'No se pudo conectar con el servidor de Taxxa.';
    }
  } finally {
    isLoading.value = false;
  }
};

const cargarPaginaFacturas = async (numPagina = 1) => {
  errorFacturas.value = '';

  if (cachePaginas.has(numPagina)) {
    facturas.value = cachePaginas.get(numPagina);
    paginaActual.value = numPagina;
    return;
  }

  consultandoFacturas.value = true;
  haConsultado.value = true;
  const iStart = (numPagina - 1) * POR_PAGINA;

  try {
    const response = await getData(
      '/AuthTaxxa/facturas',
      {
        dominio: authStore.taxxaDominio,
        desde: filtroFechas.desde,
        hasta: filtroFechas.hasta,
        iStart
      },
      null,
      {
        Authorization: `Bearer ${authStore.taxxaToken}`
      }
    );

    const rawJret = response?.jret ?? response?.data?.jret ?? response?.data ?? null;
    let lista = [];

    if (Array.isArray(rawJret)) {
      lista = rawJret;
    } else if (rawJret && typeof rawJret === 'object') {
      lista = Object.values(rawJret);
    } else if (response && response.rerror && response.rerror !== 0) {
      errorFacturas.value = response.smessage || response.message || 'Error al consultar facturas en Taxxa.';
    }

    const icount = response?.icount ?? response?.data?.icount;
    if (typeof icount === 'number' && !isNaN(icount)) {
      totalRegistros.value = icount;
    } else if (numPagina === 1) {
      totalRegistros.value = lista.length;
    }

    facturas.value = lista;
    paginaActual.value = numPagina;
    cachePaginas.set(numPagina, lista);
  } catch (error) {
    console.error('Error al consultar facturas Taxxa:', error);
    facturas.value = [];
    if (error.response && error.response.data) {
      const d = error.response.data;
      errorFacturas.value = typeof d === 'string' ? d : d.message || 'Error al consultar las facturas.';
    } else {
      errorFacturas.value = 'Error de conexión con el servidor.';
    }
  } finally {
    consultandoFacturas.value = false;
  }
};

const consultarFacturas = async () => {
  if (!filtroFechas.desde || !filtroFechas.hasta) {
    errorFacturas.value = 'Selecciona la fecha desde y hasta.';
    return;
  }
  cachePaginas.clear();
  totalRegistros.value = 0;
  await cargarPaginaFacturas(1);
};

const irAPagina = (numPagina) => {
  if (consultandoFacturas.value) return;
  if (numPagina < 1 || numPagina > totalPaginas.value) return;
  cargarPaginaFacturas(numPagina);
};

const desconectarTaxxa = () => {
  authStore.clearTaxxaSession();
  cachePaginas.clear();
  facturas.value = [];
  totalRegistros.value = 0;
  paginaActual.value = 1;
  haConsultado.value = false;
  errorFacturas.value = '';
};

const cerrarSesionTaxxa = () => {
  desconectarTaxxa();
  router.push('/');
};

const formatearMoneda = (valor) => {
  if (valor === undefined || valor === null || valor === '') return '$0,00';
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 2
  }).format(Number(valor) || 0);
};

const tieneTexto = (val) => val !== undefined && val !== null && String(val).trim() !== '';

const irAInicio = () => {
  router.push('/');
};

const cerrarSesion = () => {
  authStore.clearSession();
  router.push('/login');
};
</script>

<template>
  <div class="taxxa-page">
    <header class="taxxa-header">
      <div class="taxxa-title-group">
        <div class="taxxa-brand-row">
          <span class="taxxa-brand-pill">taxxa</span>
          <h1 class="taxxa-title">Importar desde Taxxa</h1>
        </div>
        <p class="taxxa-subtitle">
          {{ authStore.taxxaToken ? 'Consulta de facturas electrónicas emitidas en Taxxa' : 'Autenticación y conexión con la API de facturación electrónica' }}
        </p>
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

    <!-- PANTALLA 1: LOGIN TAXXA -->
    <main v-if="!authStore.taxxaToken" class="taxxa-main">
      <section class="taxxa-login-card">
        <div class="taxxa-card-header">
          <div class="taxxa-icon-badge">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
              <path d="M2 17l10 5 10-5"></path>
              <path d="M2 12l10 5 10-5"></path>
            </svg>
          </div>
          <div>
            <h2 class="taxxa-card-title">Iniciar sesión en Taxxa</h2>
            <p class="taxxa-card-subtitle">Ingresa el dominio y tus credenciales para generar el token</p>
          </div>
        </div>

        <div v-if="errorMensaje" class="taxxa-error-box">
          <span>⚠️ {{ errorMensaje }}</span>
        </div>

        <form class="taxxa-form" @submit.prevent="conectarTaxxa">
          <div class="taxxa-form-group">
            <label for="taxxa-dominio">Dominio</label>
            <input
              id="taxxa-dominio"
              v-model="formTaxxa.dominio"
              type="text"
              class="taxxa-input"
              placeholder="Ej. https://miempresa.taxxa.co/api2.djson"
              :disabled="isLoading"
              required
            />
          </div>

          <div class="taxxa-form-group">
            <label for="taxxa-correo">Correo</label>
            <input
              id="taxxa-correo"
              v-model="formTaxxa.correo"
              type="email"
              class="taxxa-input"
              placeholder="Ej. usuario@empresa.com"
              :disabled="isLoading"
              autocomplete="email"
              required
            />
          </div>

          <div class="taxxa-form-group">
            <label for="taxxa-clave">Contraseña</label>
            <div class="taxxa-password-wrapper">
              <input
                id="taxxa-clave"
                v-model="formTaxxa.clave"
                :type="showPassword ? 'text' : 'password'"
                class="taxxa-input taxxa-input-pass"
                placeholder="••••••••"
                :disabled="isLoading"
                autocomplete="current-password"
                required
              />
              <button
                type="button"
                class="taxxa-toggle-pass"
                @click="showPassword = !showPassword"
                :aria-label="showPassword ? 'Ocultar contraseña' : 'Ver contraseña'"
                tabindex="-1"
              >
                <svg v-if="!showPassword" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
                <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                  <line x1="1" y1="1" x2="23" y2="23"></line>
                </svg>
              </button>
            </div>
          </div>

          <button type="submit" class="taxxa-submit-btn" :disabled="isLoading">
            {{ isLoading ? 'Conectando...' : 'Iniciar Sesión en Taxxa' }}
          </button>
        </form>
      </section>
    </main>

    <!-- PANTALLA 2: CONSULTA DE FACTURAS TAXXA -->
    <main v-else class="taxxa-facturas-main">
      <section class="taxxa-filter-panel">
        <div class="taxxa-session-bar">
          <div class="taxxa-connected-badge">
            <span class="connected-dot"></span>
            <span>Sesión Taxxa activa</span>
          </div>
          <div class="taxxa-session-actions">
            <button type="button" class="btn-desconectar-taxxa" @click="desconectarTaxxa">
              Cambiar cuenta Taxxa
            </button>
            <button type="button" class="btn-cerrar-taxxa" @click="cerrarSesionTaxxa">
              Cerrar sesión Taxxa
            </button>
          </div>
        </div>

        <form class="taxxa-date-form" @submit.prevent="consultarFacturas">
          <div class="taxxa-form-group taxxa-date-field">
            <label for="taxxa-desde">Desde</label>
            <input
              id="taxxa-desde"
              v-model="filtroFechas.desde"
              type="date"
              class="taxxa-input"
              :disabled="consultandoFacturas"
              required
            />
          </div>

          <div class="taxxa-form-group taxxa-date-field">
            <label for="taxxa-hasta">Hasta</label>
            <input
              id="taxxa-hasta"
              v-model="filtroFechas.hasta"
              type="date"
              class="taxxa-input"
              :disabled="consultandoFacturas"
              required
            />
          </div>

          <button type="submit" class="taxxa-submit-btn taxxa-search-btn" :disabled="consultandoFacturas">
            {{ consultandoFacturas ? 'Consultando...' : 'Consultar Facturas' }}
          </button>
        </form>
      </section>

      <div v-if="errorFacturas" class="taxxa-error-box">
        <span>⚠️ {{ errorFacturas }}</span>
      </div>

      <!-- Listado de Facturas (Cards de 2 Filas estilo consultarMovimiento) -->
      <section v-if="facturas.length > 0" class="taxxa-results-container">
        <div class="taxxa-results-header">
          <h2 class="taxxa-results-count">
            Facturas Encontradas ({{ totalRegistros || facturas.length }})
          </h2>
          <span class="taxxa-page-badge">Página {{ paginaActual }} de {{ totalPaginas }}</span>
        </div>

        <article
          v-for="(item, idx) in facturas"
          :key="item.rtaxxadocument || item.sref || idx"
          class="factura-card"
        >
          <!-- Fila 1: Datos principales + Ojito -->
          <div class="factura-top-wrapper">
            <div class="factura-row-primary">
              <div class="factura-field">
                <span class="factura-label">Referencia</span>
                <div class="factura-ref-group">
                  <span class="factura-value highlight">{{ item.sref || '—' }}</span>
                  <button
                    v-if="item.sref"
                    type="button"
                    class="btn-copy-ref"
                    :class="{ copied: refCopiada === item.sref }"
                    @click="copiarTexto(item.sref, 'ref')"
                    :title="refCopiada === item.sref ? '¡Copiado!' : 'Copiar referencia'"
                  >
                    <svg v-if="refCopiada !== item.sref" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    <svg v-else viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <span>{{ refCopiada === item.sref ? 'Copiado' : 'Copiar' }}</span>
                  </button>
                </div>
              </div>

              <div class="factura-field factura-field-wide">
                <span class="factura-label">Cliente</span>
                <span class="factura-value">{{ item.scustomername || '—' }}</span>
              </div>

              <div class="factura-field">
                <span class="factura-label">Documento</span>
                <span class="factura-value">{{ item.scustomerdocid || '—' }}</span>
              </div>

              <div class="factura-field">
                <span class="factura-label">Fecha</span>
                <span class="factura-value">{{ item.tcreate || '—' }}</span>
              </div>

              <div class="factura-field">
                <span class="factura-label">Total</span>
                <span class="factura-value total">{{ formatearMoneda(item.ntotal) }}</span>
              </div>
            </div>

            <button
              type="button"
              class="btn-taxxa-eye"
              @click="abrirDetalleFactura(item)"
              title="Ver detalle completo de la factura"
              aria-label="Ver detalle de factura"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
            </button>
          </div>

          <!-- Fila 2: Correo enviado -->
          <div class="factura-row-secondary">
            <div class="factura-mail-field">
              <span class="factura-label">Enviado a:</span>
              <span class="factura-mail-value" :class="{ empty: !tieneTexto(item.ssentto) }">
                {{ tieneTexto(item.ssentto) ? item.ssentto : 'No se registró correo' }}
              </span>
            </div>
          </div>
        </article>

        <!-- Paginación servidor (20 en 20 con iStart) -->
        <div v-if="totalPaginas > 1" class="taxxa-pagination">
          <button
            type="button"
            class="btn-taxxa-page"
            :disabled="paginaActual <= 1 || consultandoFacturas"
            @click="irAPagina(paginaActual - 1)"
          >
            ← Anterior
          </button>
          <button
            type="button"
            class="btn-taxxa-page"
            :disabled="paginaActual <= 1 || consultandoFacturas"
            @click="irAPagina(1)"
            title="Ir a la primera página"
            aria-label="Ir a la primera página"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
          </button>
          <span class="taxxa-pagination-info">
            Página <strong>{{ paginaActual }}</strong> de <strong>{{ totalPaginas }}</strong>
          </span>
          <button
            type="button"
            class="btn-taxxa-page"
            :disabled="paginaActual >= totalPaginas || consultandoFacturas"
            @click="irAPagina(paginaActual + 1)"
          >
            {{ consultandoFacturas ? 'Cargando...' : 'Siguiente →' }}
          </button>
        </div>
      </section>

      <div v-else-if="haConsultado && !consultandoFacturas && !errorFacturas" class="taxxa-empty-state">
        <h3>Sin facturas en este rango</h3>
        <p>No se encontraron facturas entre {{ filtroFechas.desde }} y {{ filtroFechas.hasta }}.</p>
      </div>
    </main>

    <!-- MODAL DETALLE DE FACTURA TAXXA -->
    <div v-if="mostrarModalDetalle" class="taxxa-modal-backdrop" @click.self="cerrarModalDetalle">
      <div class="taxxa-modal" role="dialog" aria-modal="true" aria-labelledby="taxxa-modal-title">
        <div class="taxxa-modal-header">
          <div>
            <span class="factura-label">Referencia (sRef)</span>
            <h3 id="taxxa-modal-title" class="taxxa-modal-title">
              {{ detalleFactura?.sref || 'Consultando factura...' }}
            </h3>
          </div>
          <span v-if="detalleFactura?.sdoctype" class="taxxa-json-badge">
            {{ detalleFactura.sdoctype }}
          </span>
        </div>

        <!-- Estado de carga -->
        <div v-if="cargandoDetalle" class="taxxa-modal-loading">
          <div class="taxxa-spinner"></div>
          <span>Consultando detalle completo de la factura...</span>
        </div>

        <!-- Error -->
        <div v-else-if="errorDetalle" class="taxxa-error-box">
          <span>⚠️ {{ errorDetalle }}</span>
        </div>

        <!-- Contenido de generalidades e ítems -->
        <div v-else-if="detalleFactura" class="taxxa-modal-content">
          <!-- Generalidades -->
          <div class="taxxa-modal-section">
            <h4 class="taxxa-section-title">Generalidades de la Factura</h4>
            <div class="taxxa-detail-grid">
              <div class="taxxa-detail-item">
                <span class="factura-label">Referencia</span>
                <span class="factura-value highlight">{{ detalleFactura.sref || '—' }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">Tipo de Pago</span>
                <span class="factura-value">{{ labelTipoPago(tipoPagoDetalle) }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">Fecha de Emisión</span>
                <span class="factura-value">{{ detalleFactura.tissuedate || '—' }} {{ detalleFactura.tissuetime || '' }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">Fecha de Vencimiento</span>
                <span class="factura-value">{{ detalleFactura.tduedate || '—' }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">Subtotal</span>
                <span class="factura-value">{{ formatearMoneda(subtotalDetalle) }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">Total a Pagar</span>
                <span class="factura-value total">{{ formatearMoneda(totalPagarDetalle) }}</span>
              </div>
            </div>
          </div>

          <!-- Emisor y Comprador -->
          <div class="taxxa-modal-section">
            <h4 class="taxxa-section-title">Emisor y Comprador</h4>
            <div class="taxxa-detail-grid">
              <div class="taxxa-detail-item">
                <span class="factura-label">Emisor (Vendedor)</span>
                <span class="factura-value">{{ detalleFactura.jseller?.ssellername || '—' }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">NIT Emisor</span>
                <span class="factura-value">{{ docEmisorDetalle }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">Comprador (Cliente)</span>
                <span class="factura-value">{{ detalleFactura.jbuyer?.sbuyername || detalleFactura.jbuyer?.scustomername || facturaListaSeleccionada?.scustomername || '—' }}</span>
              </div>
              <div class="taxxa-detail-item">
                <span class="factura-label">Documento Comprador</span>
                <span class="factura-value">{{ docCompradorDetalle }}</span>
              </div>
              <div class="taxxa-detail-item" v-if="detalleFactura.jbuyer?.jcontact?.semail">
                <span class="factura-label">Correo Comprador</span>
                <span class="factura-value">{{ detalleFactura.jbuyer.jcontact.semail }}</span>
              </div>
              <div class="taxxa-detail-item" v-if="detalleFactura.jbuyer?.jcontact?.sphone">
                <span class="factura-label">Teléfono Comprador</span>
                <span class="factura-value">{{ detalleFactura.jbuyer.jcontact.sphone }}</span>
              </div>
            </div>
          </div>

          <!-- Ítems de la Factura (adocumentitems / jdocumentitems) -->
          <div class="taxxa-modal-section">
            <h4 class="taxxa-section-title">Ítems de la Factura ({{ itemsFactura.length }})</h4>
            <div v-if="itemsFactura.length > 0" class="taxxa-items-list">
              <div
                v-for="(prod, i) in itemsFactura"
                :key="i"
                class="taxxa-item-card"
              >
                <div class="taxxa-item-header">
                  <span class="taxxa-item-desc">{{ prod.descripcion }}</span>
                  <span class="factura-value total">{{ formatearMoneda(prod.total) }}</span>
                </div>
                <div class="taxxa-item-meta">
                  <span><strong>ID Ítem:</strong> {{ prod.itemId }}</span>
                  <span><strong>Tipo ID:</strong> {{ prod.itemIdType }}</span>
                  <span><strong>Marca:</strong> {{ prod.marca }}</span>
                  <span><strong>Cantidad:</strong> {{ prod.cantidad }}</span>
                  <span><strong>Precio Unit.:</strong> {{ formatearMoneda(prod.precioUnitario) }}</span>
                  <span><strong>Impuesto:</strong> {{ prod.impuestoNombre }} ({{ prod.impuestoId }})</span>
                  <span><strong>Valor Impuesto:</strong> {{ formatearMoneda(prod.impuestoValor) }}</span>
                </div>
              </div>
            </div>
            <p v-else class="taxxa-subtitle">No se registraron ítems en esta factura.</p>
          </div>
        </div>

        <div class="taxxa-modal-footer">
          <div class="taxxa-modal-left-actions" v-if="detalleRaw">
            <button
              type="button"
              class="btn-taxxa-outline"
              @click="descargarJsonDetalle"
            >
              Descargar JSON
            </button>
            <button
              type="button"
              class="btn-taxxa-outline"
              @click="copiarTexto(typeof detalleRaw === 'string' ? detalleRaw : JSON.stringify(detalleRaw, null, 2), 'json')"
            >
              {{ jsonCopiado ? '¡JSON Copiado!' : 'Copiar JSON' }}
            </button>
          </div>
          <button type="button" class="taxxa-submit-btn taxxa-modal-salir" @click="cerrarModalDetalle">
            Salir
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style src="../styles/taxxa.css"></style>
