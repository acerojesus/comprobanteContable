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
const estadoRegistroPorRef = reactive({}); // { [sref]: 'verificando' | 'registrada' | 'no_registrada' }

const verificarEstadoFactura = async (item) => {
  const sref = String(item?.sref || item?.sdocumentreference || '').trim();
  if (!sref) return;
  if (estadoRegistroPorRef[sref] === 'registrada' || estadoRegistroPorRef[sref] === 'no_registrada') {
    return;
  }

  estadoRegistroPorRef[sref] = 'verificando';
  const params = { referencia: sref };
  const nitLimpio = String(item?.scustomerdocid || '').replace(/\D/g, '');
  if (nitLimpio) {
    params.nitTercero = nitLimpio;
  }

  try {
    const response = await getData('/Contabilidad/consultarMovimiento', params);
    const existe = Boolean(
      response &&
      response.result === 1 &&
      Array.isArray(response.data) &&
      response.data.length > 0
    );
    estadoRegistroPorRef[sref] = existe ? 'registrada' : 'no_registrada';
  } catch {
    estadoRegistroPorRef[sref] = 'no_registrada';
  }
};

const verificarEstadoFacturasPagina = async (lista = []) => {
  const pendientes = lista.filter((it) => {
    const sref = String(it?.sref || it?.sdocumentreference || '').trim();
    return sref && !estadoRegistroPorRef[sref];
  });

  const LOTE = 5;
  for (let i = 0; i < pendientes.length; i += LOTE) {
    const grupo = pendientes.slice(i, i + LOTE);
    await Promise.all(grupo.map((it) => verificarEstadoFactura(it)));
  }
};

const facturaActualRegistrada = computed(() => {
  const sref = String(
    detalleFactura.value?.sref ||
    detalleFactura.value?.sdocumentreference ||
    facturaListaSeleccionada.value?.sref ||
    ''
  ).trim();
  return Boolean(sref && estadoRegistroPorRef[sref] === 'registrada');
});

// Copiado al portapapeles
const refCopiada = ref(null);

// Modal de Detalle de Factura (/AuthTaxxa/facturaDetalle)
const mostrarModalDetalle = ref(false);
const cargandoDetalle = ref(false);
const errorDetalle = ref('');
const detalleRaw = ref(null); // Respuesta JSON completa para descargar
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

const cargarConfiguracionContable = async (forzar = false) => {
  if (!forzar && authStore.configuracion) {
    return authStore.configuracion;
  }
  try {
    const response = await getData('/Administracion/configuracion');
    if (response && response.result === 1 && response.data) {
      authStore.setConfiguracion(response.data);
      return response.data;
    }
    return null;
  } catch (err) {
    console.error('Error al cargar /Administracion/configuracion:', err?.response?.data || err);
    return null;
  }
};

onMounted(() => {
  if (!authStore.token) {
    router.replace('/login');
    return;
  }
  if (authStore.taxxaToken && !authStore.configuracion) {
    cargarConfiguracionContable();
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
      authStore.setTaxxaSession(stoken, url, formTaxxa.correo.trim(), formTaxxa.clave);
      formTaxxa.clave = '';
      await cargarConfiguracionContable(true);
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
    const listaCache = cachePaginas.get(numPagina);
    facturas.value = listaCache;
    paginaActual.value = numPagina;
    verificarEstadoFacturasPagina(listaCache);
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
    verificarEstadoFacturasPagina(lista);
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
  Object.keys(estadoRegistroPorRef).forEach((k) => delete estadoRegistroPorRef[k]);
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

// ==========================================
// REGISTRAR COMPROBANTE DESDE FACTURA TAXXA
// ==========================================
const mostrarModalComprobante = ref(false);
const enviandoComprobante = ref(false);
const errorComprobante = ref('');
const exitoComprobante = ref('');
const batchComprobante = ref(null);
const tipoContrapartida = ref('porCobrar'); // 'porCobrar' | 'caja'

const resumenComprobante = reactive({
  nitTercero: '',
  fecha: '',
  referencia: '',
  observaciones: ''
});

const parsearSqr = (sqrStr) => {
  const resultado = {};
  if (!sqrStr || typeof sqrStr !== 'string') return resultado;
  const lineas = sqrStr.split(/\r?\n/);
  for (const linea of lineas) {
    const idx = linea.indexOf(':');
    if (idx > 0) {
      const clave = linea.slice(0, idx).trim().toLowerCase();
      const valor = linea.slice(idx + 1).trim();
      if (clave && valor) {
        resultado[clave] = valor;
      }
    }
  }
  return resultado;
};

const obtenerCuentaIva = (rate, ivas = []) => {
  const lista = Array.isArray(ivas) ? ivas : [];
  const rateNum = Number(rate) || 0;

  if (rateNum === 0) {
    const exento = lista.find((i) => /exento/i.test(i.authority || ''));
    return exento?.acct ? String(exento.acct) : null;
  }

  const exacto = lista.find((i) => {
    const auth = String(i.authority || '').trim().toUpperCase();
    return auth === `IVA ${rateNum}` || auth === `IVA${rateNum}`;
  });
  if (exacto?.acct) return String(exacto.acct);

  const parcial = lista.find((i) => {
    const auth = String(i.authority || '').trim().toUpperCase();
    return auth.includes('IVA') && auth.includes(String(rateNum));
  });
  if (parcial?.acct) return String(parcial.acct);

  const porDefecto19 = lista.find((i) => /iva\s*19/i.test(i.authority || ''));
  return porDefecto19?.acct ? String(porDefecto19.acct) : (lista[0]?.acct ? String(lista[0].acct) : null);
};

const normalizarDescripcionMovimiento = (texto, fallback) => {
  const limpio = String(texto || '').trim();
  if (limpio && limpio.length <= 40) return limpio;
  return String(fallback || `Asiento referencia ${resumenComprobante.referencia || ''}`).trim().slice(0, 40);
};

const movimientosComprobante = computed(() => {
  const f = detalleFactura.value;
  const cfg = authStore.configuracion;
  if (!f || !cfg) return [];

  const cuentaVentas = cfg.cuentas?.creacionItems?.ventas ? String(cfg.cuentas.creacionItems.ventas) : '';
  const cuentaPorCobrar = cfg.cuentas?.creacionTerceros?.porCobrar ? String(cfg.cuentas.creacionTerceros.porCobrar) : '';
  const cuentaCaja = cfg.cuentas?.cuentasGenerales?.efectivoCajaGeneral ? String(cfg.cuentas.cuentasGenerales.efectivoCajaGeneral) : '';
  const cuentaContrapartida = tipoContrapartida.value === 'caja' && cuentaCaja ? cuentaCaja : cuentaPorCobrar;

  const rawItems = f.adocumentitems ?? f.jdocumentitems;
  const arr = Array.isArray(rawItems)
    ? rawItems
    : rawItems && typeof rawItems === 'object'
      ? Object.values(rawItems)
      : [];

  const lineas = [];
  let totalCreditos = 0;

  for (const it of arr) {
    const desc = (it.sdescription || it.scustomname || 'Ítem factura').trim();
    const taxObj = it.jtax?.jiva || (it.jtax && Object.values(it.jtax)[0]) || null;
    const impuestoValor = Math.round((Number(taxObj?.namount ?? it.ntaxamount ?? taxObj?.nvalue ?? 0) || 0) * 100) / 100;
    const cant = Number(it.nquantity ?? it.icount ?? 1) || 1;
    const precioUnit = Number(it.nunitprice ?? it.nprice ?? 0) || 0;
    const baseRaw =
      taxObj?.nbaseamount ??
      it.nlineextensionamount ??
      it.nusertotal ??
      it.ntotal ??
      (precioUnit * cant);
    const baseValor = Math.round((Number(baseRaw) || 0) * 100) / 100;
    const tasaIva = Number(taxObj?.nrate ?? it.ntaxrate ?? 0) || 0;

    const fallbackItem = `Asiento referencia ${resumenComprobante.referencia || 'factura'}`;

    if (baseValor > 0 && cuentaVentas) {
      lineas.push({
        cuentaPuc: cuentaVentas,
        descripcion: normalizarDescripcionMovimiento(desc, fallbackItem),
        debito: 0,
        credito: baseValor
      });
      totalCreditos += baseValor;
    }

    if (impuestoValor > 0) {
      const cuentaIva = obtenerCuentaIva(tasaIva, cfg.ivas);
      if (cuentaIva) {
        lineas.push({
          cuentaPuc: cuentaIva,
          descripcion: normalizarDescripcionMovimiento(
            `IVA ${tasaIva}% - ${desc}`,
            `IVA ${tasaIva}% ref ${resumenComprobante.referencia || 'factura'}`
          ),
          debito: 0,
          credito: impuestoValor
        });
        totalCreditos += impuestoValor;
      }
    }
  }

  // Respaldo si el documento no trajo valores en jdocumentitems/adocumentitems (usar totales de cabecera / sqr)
  if (totalCreditos === 0) {
    const sqr = parsearSqr(f.sqr);
    const valFac = Math.round((Number(sqr.valfac ?? subtotalDetalle.value ?? 0) || 0) * 100) / 100;
    const valIva = Math.round((Number(sqr.valiva ?? 0) || 0) * 100) / 100;
    const valTotal = Math.round((Number(sqr.valtol ?? totalPagarDetalle.value ?? 0) || 0) * 100) / 100;

    const baseFallback = valFac > 0 ? valFac : (valTotal > valIva ? Math.round((valTotal - valIva) * 100) / 100 : valTotal);
    const ivaFallback = valIva > 0 ? valIva : (valTotal > baseFallback ? Math.round((valTotal - baseFallback) * 100) / 100 : 0);

    if (baseFallback > 0 && cuentaVentas) {
      lineas.push({
        cuentaPuc: cuentaVentas,
        descripcion: `Venta - ${resumenComprobante.referencia || 'Factura'}`,
        debito: 0,
        credito: baseFallback
      });
      totalCreditos += baseFallback;
    }

    if (ivaFallback > 0) {
      const tasaEstimada = baseFallback > 0 ? Math.round((ivaFallback / baseFallback) * 100) : 19;
      const cuentaIva = obtenerCuentaIva(tasaEstimada, cfg.ivas);
      if (cuentaIva) {
        lineas.push({
          cuentaPuc: cuentaIva,
          descripcion: `IVA ${tasaEstimada}% - ${resumenComprobante.referencia || 'Factura'}`,
          debito: 0,
          credito: ivaFallback
        });
        totalCreditos += ivaFallback;
      }
    }
  }

  totalCreditos = Math.round(totalCreditos * 100) / 100;

  if (totalCreditos > 0 && cuentaContrapartida) {
    const descContrapartida = tipoContrapartida.value === 'caja'
      ? `Caja General - Factura ${resumenComprobante.referencia}`
      : `Cuenta por Cobrar - Factura ${resumenComprobante.referencia}`;
    lineas.unshift({
      cuentaPuc: cuentaContrapartida,
      descripcion: normalizarDescripcionMovimiento(
        descContrapartida,
        `Asiento referencia ${resumenComprobante.referencia || 'factura'}`
      ),
      debito: totalCreditos,
      credito: 0
    });
  }

  return lineas;
});

const totalDebitoComprobante = computed(() =>
  Math.round(movimientosComprobante.value.reduce((acc, m) => acc + (Number(m.debito) || 0), 0) * 100) / 100
);

const totalCreditoComprobante = computed(() =>
  Math.round(movimientosComprobante.value.reduce((acc, m) => acc + (Number(m.credito) || 0), 0) * 100) / 100
);

const abrirResumenComprobante = async () => {
  errorComprobante.value = '';
  exitoComprobante.value = '';
  batchComprobante.value = null;

  if (!authStore.configuracion) {
    await cargarConfiguracionContable(true);
  }

  const f = detalleFactura.value || {};
  const sqr = parsearSqr(f.sqr);

  // Referencia = sref (máx. 20 caracteres)
  const sref = String(
    f.sref ||
    f.sdocumentreference ||
    facturaListaSeleccionada.value?.sref ||
    sqr.numfac ||
    ''
  ).trim().slice(0, 20);

  // NIT Tercero (comprador) desde sqr con respaldo en jbuyer
  const nitRaw =
    sqr.docadq ||
    sqr.nitadq ||
    sqr.numadq ||
    f.jbuyer?.jpartylegalentity?.sdocno ||
    f.jbuyer?.sdocid ||
    f.jbuyer?.jlegalentity?.spartylegalentitycompanyid ||
    facturaListaSeleccionada.value?.scustomerdocid ||
    '';
  const nitSoloDigitos = String(nitRaw).replace(/\D/g, '');

  // Fecha desde sqr (FecFac) con respaldo en tissuedate
  const fechaRaw =
    sqr.fecfac ||
    f.tissuedate ||
    facturaListaSeleccionada.value?.tissuedate ||
    new Date().toISOString().slice(0, 10);
  const matchFecha = String(fechaRaw).match(/\d{4}-\d{2}-\d{2}/);
  const fechaIso = matchFecha ? matchFecha[0] : new Date().toISOString().slice(0, 10);

  resumenComprobante.nitTercero = nitSoloDigitos || nitRaw;
  resumenComprobante.fecha = fechaIso;
  resumenComprobante.referencia = sref;
  resumenComprobante.observaciones = `Factura electrónica ${sref}`.trim();

  // Por defecto: Caja si es contado/efectivo, de lo contrario Por Cobrar
  const pagoStr = String(tipoPagoDetalle.value || '').toLowerCase();
  tipoContrapartida.value = pagoStr.includes('contado') || pagoStr.includes('efectivo') || pagoStr === '1'
    ? 'caja'
    : 'porCobrar';

  mostrarModalComprobante.value = true;
};

const cerrarModalComprobante = () => {
  if (enviandoComprobante.value) return;
  mostrarModalComprobante.value = false;
  errorComprobante.value = '';
  exitoComprobante.value = '';
  batchComprobante.value = null;
};

const construirPayloadTercero = () => {
  const f = detalleFactura.value || {};
  const b = f.jbuyer || {};
  const c = b.jcontact || {};
  const addr = c.jregistrationaddress || b.jregistrationaddress || {};

  const nombre = String(
    b.sbuyername ||
    b.scustomername ||
    b.jpartylegalentity?.sregistrationname ||
    c.scontactperson ||
    facturaListaSeleccionada.value?.scustomername ||
    ''
  ).trim();

  return {
    nit: String(resumenComprobante.nitTercero || '').trim().slice(0, 15),
    nombre: nombre.slice(0, 30),
    telefono: String(c.stelephone || b.stelephone || '').trim().slice(0, 15),
    contacto: String(c.scontactperson || nombre).trim().slice(0, 30),
    email: String(c.selectronicmail || c.semail || b.semail || '').trim().slice(0, 50),
    direccion: String(addr.saddressline1 || '').trim().slice(0, 40),
    codigoPostal: String(addr.szip || '').trim().slice(0, 10)
  };
};

const esErrorTerceroNoExiste = (msg) => {
  const txt = String(msg || '').toLowerCase();
  return (
    txt.includes('tercero') &&
    (txt.includes('no existe') || txt.includes('no encontrad') || txt.includes('inexistente') || txt.includes('registra'))
  ) || (txt.includes('nit') && txt.includes('no existe'));
};

const extraerMensajeError = (error, fallback = 'Error al registrar el comprobante.') => {
  if (error?.response?.data) {
    const errData = error.response.data;
    if (typeof errData === 'string' && errData.trim()) return errData;
    if (errData.errors && typeof errData.errors === 'object') {
      const detalles = Object.entries(errData.errors)
        .map(([campo, msgs]) => `${campo}: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`)
        .join(' | ');
      if (detalles) return detalles;
    }
    if (errData.message) return errData.message;
    if (errData.title) return errData.title;
    try {
      return JSON.stringify(errData);
    } catch {
      return fallback;
    }
  }
  return error?.message || 'Error de conexión con el servidor.';
};

const registrarComprobanteDesdeTaxxa = async () => {
  errorComprobante.value = '';
  exitoComprobante.value = '';

  if (!resumenComprobante.nitTercero) {
    errorComprobante.value = 'No se pudo obtener el NIT del tercero de la factura.';
    return;
  }
  if (movimientosComprobante.value.length < 2) {
    errorComprobante.value = 'No se generaron suficientes movimientos para registrar el comprobante.';
    return;
  }

  enviandoComprobante.value = true;

  const payload = {
    nitTercero: Number(resumenComprobante.nitTercero) || resumenComprobante.nitTercero,
    fecha: `${resumenComprobante.fecha}T00:00:00`,
    observaciones: resumenComprobante.observaciones,
    referencia: resumenComprobante.referencia || '0',
    detalle: movimientosComprobante.value.map((m) => ({
      cuentaPuc: String(m.cuentaPuc),
      debito: Number(m.debito) || 0,
      credito: Number(m.credito) || 0,
      descripcion: m.descripcion
    }))
  };

  let terceroCreadoAuto = false;

  try {
    let response;
    try {
      response = await postData('/Contabilidad/ComprobanteContable', payload);
    } catch (errorInicial) {
      const msgInicial = extraerMensajeError(errorInicial);
      if (esErrorTerceroNoExiste(msgInicial)) {
        const terceroPayload = construirPayloadTercero();
        await postData('/Administracion/Terceros/General', terceroPayload);
        terceroCreadoAuto = true;
        response = await postData('/Contabilidad/ComprobanteContable', payload);
      } else {
        throw errorInicial;
      }
    }

    let batchEncontrado = null;
    if (response) {
      if (typeof response.data === 'number' || typeof response.data === 'string') {
        batchEncontrado = response.data;
      } else if (response.data && response.data.batch) {
        batchEncontrado = response.data.batch;
      } else if (response.message) {
        const matchBatch = String(response.message).match(/batch\s*[:#]?\s*(\d+)/i) || String(response.message).match(/(\d+)/);
        if (matchBatch) {
          batchEncontrado = matchBatch[1];
        }
      }
    }

    batchComprobante.value = batchEncontrado;
    if (resumenComprobante.referencia) {
      estadoRegistroPorRef[resumenComprobante.referencia] = 'registrada';
    }
    const msgExito = response?.message || 'Comprobante contable registrado con éxito.';
    exitoComprobante.value = terceroCreadoAuto
      ? `Tercero creado automáticamente. ${msgExito}`
      : msgExito;
  } catch (error) {
    console.error('Error al registrar comprobante desde Taxxa:', error);
    errorComprobante.value = extraerMensajeError(error);
  } finally {
    enviandoComprobante.value = false;
  }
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
                  <span
                    v-if="item.sref && estadoRegistroPorRef[item.sref]"
                    class="factura-estado-badge"
                    :class="estadoRegistroPorRef[item.sref]"
                  >
                    {{
                      estadoRegistroPorRef[item.sref] === 'registrada'
                        ? 'Registrada'
                        : estadoRegistroPorRef[item.sref] === 'verificando'
                          ? 'Verificando...'
                          : 'No registrada'
                    }}
                  </span>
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
              v-if="!facturaActualRegistrada"
              type="button"
              class="btn-taxxa-registrar"
              @click="abrirResumenComprobante"
            >
              Registrar comprobante
            </button>
            <span v-else class="factura-estado-badge registrada modal-estado-pill">
              ✓ Ya registrada
            </span>
          </div>
          <button type="button" class="taxxa-submit-btn taxxa-modal-salir" @click="cerrarModalDetalle">
            Salir
          </button>
        </div>
      </div>
    </div>

    <!-- MODAL DE RESUMEN Y REGISTRO DE COMPROBANTE -->
    <div
      v-if="mostrarModalComprobante"
      class="taxxa-modal-backdrop"
      @click.self="cerrarModalComprobante"
    >
      <div class="taxxa-modal taxxa-comprobante-modal" role="dialog" aria-modal="true">
        <div class="taxxa-modal-header">
          <div>
            <h3 class="taxxa-modal-title">Resumen del Comprobante</h3>
            <p class="taxxa-subtitle" style="margin: 0.2rem 0 0;">
              Verifica el asiento contable generado antes de registrarlo
            </p>
          </div>
          <span class="taxxa-json-badge">{{ resumenComprobante.referencia || 'Sin Ref' }}</span>
        </div>

        <div class="taxxa-modal-content">
          <div v-if="errorComprobante" class="taxxa-error-box">
            <span>⚠️ {{ errorComprobante }}</span>
          </div>

          <div v-if="exitoComprobante" class="taxxa-comprobante-exito">
            <p class="exito-titulo">✅ {{ exitoComprobante }}</p>
            <p v-if="batchComprobante" class="exito-batch">
              Número de Batch asignado: <strong>#{{ batchComprobante }}</strong>
            </p>
          </div>

          <div class="taxxa-detail-grid">
            <div class="taxxa-detail-item">
              <span class="factura-label">NIT Tercero</span>
              <span class="factura-value highlight">{{ resumenComprobante.nitTercero || '—' }}</span>
            </div>
            <div class="taxxa-detail-item">
              <span class="factura-label">Fecha Contable</span>
              <span class="factura-value">{{ resumenComprobante.fecha || '—' }}</span>
            </div>
            <div class="taxxa-detail-item">
              <span class="factura-label">Referencia (sref)</span>
              <span class="factura-value">{{ resumenComprobante.referencia || '0' }}</span>
            </div>
            <div class="taxxa-detail-item">
              <span class="factura-label">Observaciones</span>
              <span class="factura-value">{{ resumenComprobante.observaciones }}</span>
            </div>
          </div>

          <div class="taxxa-contrapartida-row" v-if="!exitoComprobante">
            <span class="factura-label">Cuenta contrapartida (Débito):</span>
            <div class="taxxa-contrapartida-pills">
              <button
                type="button"
                class="btn-contrapartida"
                :class="{ active: tipoContrapartida === 'porCobrar' }"
                @click="tipoContrapartida = 'porCobrar'"
              >
                Por Cobrar ({{ authStore.configuracion?.cuentas?.creacionTerceros?.porCobrar || '—' }})
              </button>
              <button
                type="button"
                class="btn-contrapartida"
                :class="{ active: tipoContrapartida === 'caja' }"
                @click="tipoContrapartida = 'caja'"
              >
                Caja General ({{ authStore.configuracion?.cuentas?.cuentasGenerales?.efectivoCajaGeneral || '—' }})
              </button>
            </div>
          </div>

          <div class="taxxa-asiento-section">
            <h4 class="taxxa-section-title">Asiento Contable ({{ movimientosComprobante.length }} movimientos)</h4>
            <div class="taxxa-asiento-table-wrap">
              <table class="taxxa-asiento-table">
                <thead>
                  <tr>
                    <th>Cuenta PUC</th>
                    <th>Descripción</th>
                    <th class="col-num">Débito</th>
                    <th class="col-num">Crédito</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(mov, idx) in movimientosComprobante" :key="idx">
                    <td class="col-cuenta">{{ mov.cuentaPuc }}</td>
                    <td>{{ mov.descripcion }}</td>
                    <td class="col-num col-debito">{{ formatearMoneda(mov.debito) }}</td>
                    <td class="col-num col-credito">{{ formatearMoneda(mov.credito) }}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <td colspan="2">TOTALES</td>
                    <td class="col-num col-debito">{{ formatearMoneda(totalDebitoComprobante) }}</td>
                    <td class="col-num col-credito">{{ formatearMoneda(totalCreditoComprobante) }}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        <div class="taxxa-modal-footer">
          <button
            type="button"
            class="btn-taxxa-outline"
            :disabled="enviandoComprobante"
            @click="cerrarModalComprobante"
          >
            {{ exitoComprobante ? 'Cerrar' : 'Cancelar' }}
          </button>
          <button
            v-if="!exitoComprobante"
            type="button"
            class="btn-taxxa-registrar"
            :disabled="enviandoComprobante || movimientosComprobante.length < 2"
            @click="registrarComprobanteDesdeTaxxa"
          >
            <span v-if="enviandoComprobante" class="btn-registrar-loading">
              <span class="btn-spinner"></span>
              <span>Registrando...</span>
            </span>
            <span v-else>OK, Registrar Comprobante</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style src="../styles/taxxa.css"></style>
