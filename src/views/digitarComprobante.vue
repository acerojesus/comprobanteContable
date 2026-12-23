<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/Auth.js';
import { getData, postData } from '../services/apiCliente.js';

const router = useRouter();
const authStore = useAuthStore();

// ==========================================
// ESTADO GENERAL Y CATÁLOGO PUC
// ==========================================
const pasoActual = ref(1); // 1: Datos Generales, 2: Movimientos / Asiento, 3: Resumen y Envío
const catalogoPucRaw = ref(null);
const listaCuentas = ref([]);
const mapNaturalezas = ref({}); // { [tipo]: { titulo, detalle, naturaleza } }
const estadoCargaPuc = ref('cargando');
const mensajeErrorPuc = ref('');

// ==========================================
// PASO 1: DATOS CABECERA
// ==========================================
const cabecera = reactive({
  nitTercero: '',
  observaciones: '',
  cruce: '',
  referencia: '',
  usarFechaManual: false,
  fecha: new Date().toISOString().slice(0, 10) // YYYY-MM-DD
});

// ==========================================
// PASO 2: MOVIMIENTOS Y ASIENTO CONTABLE
// ==========================================
const movimientos = ref([]);
const indexMovimientoEditando = ref(null); // null si es nuevo

const cuentaSeleccionada = ref(null); // Cuenta elegida antes de llenar campos
const mostrarModalMovimiento = ref(false);
const mostrarConfirmarCancelarMov = ref(false);
const mostrarConfirmarAgregarMov = ref(false);
const pasoModalMovimiento = ref(1); // 1: Tipo y Cuenta, 2: Monto/Base y condicionales, 3: Resumen y Agregar
const tipoMovimientoModal = ref('debito'); // 'debito' | 'credito'
const numeroCuentaModal = ref('');
const errorCuentaModal = ref('');
const cuentaModalEncontrada = ref(null);

// Campos del Paso 2 del modal (en string para evitar flechas, convertidos a número al validar)
const modalPaso2 = reactive({
  valorStr: '',
  descripcion: '',
  departamentoStr: '',
  cCostoStr: '',
  proyecto: '',
  actividad: ''
});
const erroresModalPaso2 = reactive({
  valor: '',
  departamento: '',
  cCosto: '',
  proyecto: '',
  actividad: ''
});

const limpiarErroresModalPaso2 = () => {
  erroresModalPaso2.valor = '';
  erroresModalPaso2.departamento = '';
  erroresModalPaso2.cCosto = '';
  erroresModalPaso2.proyecto = '';
  erroresModalPaso2.actividad = '';
};

const limpiarModalPaso2 = () => {
  modalPaso2.valorStr = '';
  modalPaso2.descripcion = '';
  modalPaso2.departamentoStr = '';
  modalPaso2.cCostoStr = '';
  modalPaso2.proyecto = '';
  modalPaso2.actividad = '';
  limpiarErroresModalPaso2();
};

const enfocarSiguienteCampo = (event) => {
  const container = event.target.closest('.modal-mov-body');
  if (!container) return;
  const inputs = Array.from(container.querySelectorAll('input:not([disabled])'));
  const idx = inputs.indexOf(event.target);
  if (idx !== -1 && idx + 1 < inputs.length) {
    inputs[idx + 1].focus();
  } else {
    validarYAvanzarModalPaso2();
  }
};

const valorNumericoModal = computed(() => {
  const limpio = String(modalPaso2.valorStr || '').replace(/,/g, '.').trim();
  const num = Number(limpio);
  return !isNaN(num) && num > 0 ? num : 0;
});

const montoFinalModal = computed(() => {
  if (!cuentaModalEncontrada.value) return 0;
  if (cuentaModalEncontrada.value.basertncion) {
    const porc = Number(cuentaModalEncontrada.value.porcenretencion) || 0;
    return Math.round(valorNumericoModal.value * (porc / 100) * 100) / 100;
  }
  return valorNumericoModal.value;
});

const abrirModalMovimiento = () => {
  indexMovimientoEditando.value = null;
  pasoModalMovimiento.value = 1;
  tipoMovimientoModal.value = 'debito';
  numeroCuentaModal.value = '';
  errorCuentaModal.value = '';
  cuentaModalEncontrada.value = null;
  limpiarModalPaso2();
  mostrarModalMovimiento.value = true;
};

const validarYAvanzarModalMovimiento = () => {
  errorCuentaModal.value = '';
  const codigo = String(numeroCuentaModal.value || '').trim();
  if (!codigo) {
    errorCuentaModal.value = 'Ingresa un número de cuenta.';
    return;
  }

  const encontrada = listaCuentas.value.find(
    (c) => String(c.cuenta).trim() === codigo
  );

  if (!encontrada) {
    errorCuentaModal.value = 'El número de cuenta no existe en el catálogo PUC.';
    return;
  }

  if (!cuentaModalEncontrada.value || cuentaModalEncontrada.value.cuenta !== encontrada.cuenta) {
    limpiarModalPaso2();
  }
  cuentaModalEncontrada.value = encontrada;
  pasoModalMovimiento.value = 2;
};

const validarYAvanzarModalPaso2 = () => {
  limpiarErroresModalPaso2();
  let valido = true;

  const valorNum = valorNumericoModal.value;
  if (valorNum <= 0) {
    erroresModalPaso2.valor = cuentaModalEncontrada.value?.basertncion
      ? 'Ingresa una base numérica válida mayor a 0.'
      : 'Ingresa un monto numérico válido mayor a 0.';
    valido = false;
  }

  if (cuentaModalEncontrada.value?.requiereDeptoCosto) {
    const depto = String(modalPaso2.departamentoStr || '').trim();
    const cCosto = String(modalPaso2.cCostoStr || '').trim();
    if (!depto) {
      erroresModalPaso2.departamento = 'El departamento es obligatorio.';
      valido = false;
    }
    if (!cCosto) {
      erroresModalPaso2.cCosto = 'El centro de costo es obligatorio.';
      valido = false;
    }
  }

  if (cuentaModalEncontrada.value?.requiereProyectoActividad) {
    if (!String(modalPaso2.proyecto || '').trim()) {
      erroresModalPaso2.proyecto = 'El proyecto es obligatorio.';
      valido = false;
    }
    if (!String(modalPaso2.actividad || '').trim()) {
      erroresModalPaso2.actividad = 'La actividad es obligatoria.';
      valido = false;
    }
  }

  if (!valido) return;
  pasoModalMovimiento.value = 3;
};

const confirmarCancelarMovimiento = () => {
  mostrarConfirmarCancelarMov.value = false;
  mostrarModalMovimiento.value = false;
  indexMovimientoEditando.value = null;
  pasoModalMovimiento.value = 1;
  numeroCuentaModal.value = '';
  errorCuentaModal.value = '';
  cuentaModalEncontrada.value = null;
  limpiarModalPaso2();
};

const confirmarAgregarMovimiento = () => {
  const cuenta = cuentaModalEncontrada.value;
  if (!cuenta) return;

  const nuevoMov = {
    cuentaPuc: cuenta.cuenta,
    descripcionCuenta: cuenta.descripcion,
    tipoTitulo: cuenta.tipoTitulo,
    tipo: cuenta.tipo,
    requiereBase: cuenta.requiereBase,
    requiereDeptoCosto: cuenta.requiereDeptoCosto,
    requiereProyectoActividad: cuenta.requiereProyectoActividad,
    debito: tipoMovimientoModal.value === 'debito' ? montoFinalModal.value : 0,
    credito: tipoMovimientoModal.value === 'credito' ? montoFinalModal.value : 0,
    descripcion: modalPaso2.descripcion.trim() || cuenta.descripcion || 'Movimiento contable',
    base: cuenta.basertncion ? valorNumericoModal.value : 0,
    departamento: cuenta.requiereDeptoCosto ? modalPaso2.departamentoStr.trim() : null,
    cCosto: cuenta.requiereDeptoCosto ? modalPaso2.cCostoStr.trim() : null,
    proyecto: cuenta.requiereProyectoActividad ? modalPaso2.proyecto.trim() : null,
    actividad: cuenta.requiereProyectoActividad ? modalPaso2.actividad.trim() : null
  };

  if (indexMovimientoEditando.value !== null) {
    movimientos.value[indexMovimientoEditando.value] = nuevoMov;
  } else {
    movimientos.value.push(nuevoMov);
  }

  mostrarConfirmarAgregarMov.value = false;
  mostrarModalMovimiento.value = false;
  indexMovimientoEditando.value = null;
  pasoModalMovimiento.value = 1;
  numeroCuentaModal.value = '';
  errorCuentaModal.value = '';
  cuentaModalEncontrada.value = null;
  limpiarModalPaso2();
};

// Formulario de edición/creación del movimiento actual
const formMovimiento = reactive({
  debito: 0,
  credito: 0,
  descripcion: '',
  base: 0,
  departamento: '',
  cCosto: '',
  proyecto: '',
  actividad: ''
});

// ==========================================
// PASO 3: CONFIRMACIÓN Y ENVÍO
// ==========================================
const mostrarModalConfirmacion = ref(false);
const mostrarModalExito = ref(false);
const batchRegistrado = ref(null);
const enviandoComprobante = ref(false);
const errorEnvio = ref('');
const exitoEnvio = ref('');

// ==========================================
// HELPERS PARA NORMALIZAR Y PARSEAR PUC
// ==========================================
const isTrue = (val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return val.trim().toLowerCase() === 'true';
  return false;
};

const cargarCatalogoPUC = async () => {
  estadoCargaPuc.value = 'cargando';
  try {
    const response = await getData('/Contabilidad/CuentasPuc');
    catalogoPucRaw.value = response;

    if (response && response.result === 1 && response.data) {
      // 1. Mapear Naturalezas y Tipos
      const natData = response.data.naturaleza || {};
      const tempMap = {};

      Object.entries(natData).forEach(([nombreNaturaleza, tiposObj]) => {
        if (tiposObj && typeof tiposObj === 'object') {
          Object.entries(tiposObj).forEach(([codTipo, info]) => {
            tempMap[codTipo] = {
              naturaleza: nombreNaturaleza,
              titulo: info.titulo || codTipo,
              detalle: info.detalle || ''
            };
          });
        }
      });
      mapNaturalezas.value = tempMap;

      // 2. Extraer y enriquecer lista de cuentas
      const cuentasArray = response.data.cuentas || [];
      listaCuentas.value = cuentasArray.map((c) => {
        const infoTipo = mapNaturalezas.value[c.tipo] || {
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
          porcenretencion: Number(c.porcenretencion) || 0,
          requiereBase: c.tipo === 'RF' && isTrue(c.basertncion),
          requiereDeptoCosto: isTrue(c.dprtmntocsto),
          requiereProyectoActividad: isTrue(c.jbno)
        };
      });

      estadoCargaPuc.value = 'exito';
    } else {
      estadoCargaPuc.value = 'error';
      mensajeErrorPuc.value = (response && response.message) || 'Error al obtener cuentas PUC.';
    }
  } catch (error) {
    console.error('Error al cargar PUC:', error);
    estadoCargaPuc.value = 'error';
    mensajeErrorPuc.value = error.message || 'Error de conexión.';
  }
};

onMounted(() => {
  if (!authStore.token) {
    router.replace('/login');
    return;
  }
  cargarCatalogoPUC();
});

const deseleccionarCuenta = () => {
  cuentaSeleccionada.value = null;
};

// ==========================================
// CÁLCULOS Y TOTALES DEL ASIENTO
// ==========================================
const totalDebito = computed(() => {
  return movimientos.value.reduce((acc, m) => acc + (Number(m.debito) || 0), 0);
});

const totalCredito = computed(() => {
  return movimientos.value.reduce((acc, m) => acc + (Number(m.credito) || 0), 0);
});

const diferenciaAsiento = computed(() => {
  return Math.abs(totalDebito.value - totalCredito.value);
});

const asientoBalanceado = computed(() => {
  return movimientos.value.length > 0 && diferenciaAsiento.value < 0.01;
});

// Validación de mínimo de movimientos:
// Mínimo 2 movimientos normalmente; pero si alguna cuenta es RF con base=true, mínimo 3
const hayCuentaRFConBase = computed(() => {
  return movimientos.value.some((m) => m.requiereBase);
});

const minimoMovimientosRequeridos = computed(() => {
  return hayCuentaRFConBase.value ? 3 : 2;
});

const cumpleMinimoMovimientos = computed(() => {
  return movimientos.value.length >= minimoMovimientosRequeridos.value;
});

const paso2Valido = computed(() => {
  return (
    cumpleMinimoMovimientos.value &&
    asientoBalanceado.value
  );
});

// ==========================================
// AGREGAR / EDITAR / ELIMINAR MOVIMIENTO
// ==========================================
const errorFormMovimiento = ref('');

const limpiarFormularioMovimiento = () => {
  cuentaSeleccionada.value = null;
  indexMovimientoEditando.value = null;
  formMovimiento.debito = 0;
  formMovimiento.credito = 0;
  formMovimiento.descripcion = '';
  formMovimiento.base = 0;
  formMovimiento.departamento = '';
  formMovimiento.cCosto = '';
  formMovimiento.proyecto = '';
  formMovimiento.actividad = '';
  errorFormMovimiento.value = '';
};

const guardarMovimiento = () => {
  errorFormMovimiento.value = '';

  if (!cuentaSeleccionada.value) {
    errorFormMovimiento.value = 'Debes seleccionar una cuenta contable.';
    return;
  }

  const deb = Number(formMovimiento.debito) || 0;
  const cred = Number(formMovimiento.credito) || 0;

  if (deb <= 0 && cred <= 0) {
    errorFormMovimiento.value = 'Debe ingresar un valor mayor a cero en Débito o Crédito.';
    return;
  }
  if (deb > 0 && cred > 0) {
    errorFormMovimiento.value = 'Un movimiento contable no puede tener Débito y Crédito al mismo tiempo.';
    return;
  }

  // Validaciones según reglas backend de la cuenta seleccionada:
  if (cuentaSeleccionada.value.requiereBase && (!formMovimiento.base || Number(formMovimiento.base) <= 0)) {
    errorFormMovimiento.value = 'La base es obligatoria para esta cuenta de retención (RF).';
    return;
  }

  if (cuentaSeleccionada.value.requiereDeptoCosto) {
    if (!formMovimiento.departamento || !formMovimiento.cCosto) {
      errorFormMovimiento.value = 'El Departamento y Centro de Costo son obligatorios para esta cuenta.';
      return;
    }
  }

  if (cuentaSeleccionada.value.requiereProyectoActividad) {
    if (!formMovimiento.proyecto || !formMovimiento.actividad) {
      errorFormMovimiento.value = 'El Proyecto y Actividad son obligatorios para esta cuenta.';
      return;
    }
  }

  const nuevoMov = {
    cuentaPuc: cuentaSeleccionada.value.cuenta,
    descripcionCuenta: cuentaSeleccionada.value.descripcion,
    tipoTitulo: cuentaSeleccionada.value.tipoTitulo,
    tipo: cuentaSeleccionada.value.tipo,
    requiereBase: cuentaSeleccionada.value.requiereBase,
    requiereDeptoCosto: cuentaSeleccionada.value.requiereDeptoCosto,
    requiereProyectoActividad: cuentaSeleccionada.value.requiereProyectoActividad,
    debito: deb,
    credito: cred,
    descripcion: formMovimiento.descripcion.trim() || 'Movimiento contable',
    base: cuentaSeleccionada.value.requiereBase ? Number(formMovimiento.base) || 0 : (Number(formMovimiento.base) || 0),
    departamento: cuentaSeleccionada.value.requiereDeptoCosto ? Number(formMovimiento.departamento) || formMovimiento.departamento : null,
    cCosto: cuentaSeleccionada.value.requiereDeptoCosto ? Number(formMovimiento.cCosto) || formMovimiento.cCosto : null,
    proyecto: cuentaSeleccionada.value.requiereProyectoActividad ? formMovimiento.proyecto : null,
    actividad: cuentaSeleccionada.value.requiereProyectoActividad ? formMovimiento.actividad : null
  };

  if (indexMovimientoEditando.value !== null) {
    movimientos.value[indexMovimientoEditando.value] = nuevoMov;
  } else {
    movimientos.value.push(nuevoMov);
  }

  limpiarFormularioMovimiento();
};

const editarMovimiento = (index) => {
  const mov = movimientos.value[index];
  indexMovimientoEditando.value = index;

  // Encontrar la cuenta en listaCuentas
  const cEncontrada = listaCuentas.value.find((c) => c.cuenta === String(mov.cuentaPuc));
  const cuentaObj = cEncontrada || {
    cuenta: String(mov.cuentaPuc),
    descripcion: mov.descripcionCuenta || '',
    tipoTitulo: mov.tipoTitulo || '',
    tipo: mov.tipo || '',
    basertncion: Boolean(mov.requiereBase),
    porcenretencion: 0,
    requiereBase: Boolean(mov.requiereBase),
    requiereDeptoCosto: Boolean(mov.requiereDeptoCosto),
    requiereProyectoActividad: Boolean(mov.requiereProyectoActividad)
  };

  cuentaModalEncontrada.value = cuentaObj;
  numeroCuentaModal.value = String(mov.cuentaPuc);
  tipoMovimientoModal.value = Number(mov.credito) > 0 ? 'credito' : 'debito';
  errorCuentaModal.value = '';
  limpiarErroresModalPaso2();

  modalPaso2.valorStr = cuentaObj.basertncion
    ? String(mov.base || '')
    : String(Number(mov.credito) > 0 ? mov.credito : mov.debito || '');
  modalPaso2.descripcion = mov.descripcion || '';
  modalPaso2.departamentoStr = mov.departamento !== null && mov.departamento !== undefined ? String(mov.departamento) : '';
  modalPaso2.cCostoStr = mov.cCosto !== null && mov.cCosto !== undefined ? String(mov.cCosto) : '';
  modalPaso2.proyecto = mov.proyecto || '';
  modalPaso2.actividad = mov.actividad || '';

  pasoModalMovimiento.value = 1;
  mostrarModalMovimiento.value = true;
};

const eliminarMovimiento = (index) => {
  movimientos.value.splice(index, 1);
  if (indexMovimientoEditando.value === index) {
    limpiarFormularioMovimiento();
  }
};

// ==========================================
// VALIDACIONES Y NAVEGACIÓN ENTRE PASOS
// ==========================================
const errorPaso1 = ref('');

const avanzarPaso1 = () => {
  errorPaso1.value = '';
  if (!cabecera.nitTercero || String(cabecera.nitTercero).trim() === '') {
    errorPaso1.value = 'El NIT del tercero es obligatorio.';
    return;
  }
  if (!cabecera.observaciones || cabecera.observaciones.trim() === '') {
    errorPaso1.value = 'Las observaciones son obligatorias.';
    return;
  }
  if (cabecera.cruce && cabecera.cruce.trim().length > 8) {
    errorPaso1.value = 'El cruce debe tener máximo 8 caracteres.';
    return;
  }
  if (cabecera.referencia && cabecera.referencia.trim().length > 20) {
    errorPaso1.value = 'La referencia debe tener máximo 20 caracteres.';
    return;
  }
  pasoActual.value = 2;
};

const avanzarPaso2 = () => {
  if (!paso2Valido.value) return;
  pasoActual.value = 3;
};

// ==========================================
// FORMATOS
// ==========================================
const formatearMoneda = (val) => {
  if (val === undefined || val === null) return '$0.00';
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 2
  }).format(val);
};

// ==========================================
// ENVÍO FINAL AL BACKEND (POST)
// ==========================================
const confirmarYRegistrar = async () => {
  mostrarModalConfirmacion.value = false;
  enviandoComprobante.value = true;
  errorEnvio.value = '';
  exitoEnvio.value = '';

  const detallePayload = movimientos.value.map((m) => {
    const item = {
      cuentaPuc: String(m.cuentaPuc),
      debito: Number(m.debito) || 0,
      credito: Number(m.credito) || 0,
      descripcion: m.descripcion || 'entrada'
    };

    if (m.base !== undefined && m.base !== null && Number(m.base) > 0) item.base = Number(m.base);
    if (m.departamento !== null && m.departamento !== '') item.departamento = Number(m.departamento) || m.departamento;
    if (m.cCosto !== null && m.cCosto !== '') item.cCosto = Number(m.cCosto) || m.cCosto;
    if (m.proyecto) item.proyecto = String(m.proyecto);
    if (m.actividad) item.actividad = String(m.actividad);

    return item;
  });

  const payload = {
    nitTercero: Number(cabecera.nitTercero) || cabecera.nitTercero,
    observaciones: cabecera.observaciones.trim(),
    detalle: detallePayload
  };

  const cruceLimpio = cabecera.cruce.trim();
  if (cruceLimpio) {
    payload.cruce = cruceLimpio;
  }

  const referenciaLimpia = cabecera.referencia.trim();
  if (referenciaLimpia) {
    payload.referencia = referenciaLimpia;
  }

  // Si el usuario especificó fecha manual, se envía en formato ISO; de lo contrario se omite
  if (cabecera.usarFechaManual && cabecera.fecha) {
    payload.fecha = `${cabecera.fecha}T00:00:00`;
  }

  try {
    const response = await postData('/Contabilidad/ComprobanteContable', payload);

    // Extraer batch de la respuesta si viene en data o message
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

    batchRegistrado.value = batchEncontrado;
    exitoEnvio.value = response?.message || 'Comprobante contable registrado con éxito.';
    mostrarModalExito.value = true;
  } catch (error) {
    console.error('Error al registrar comprobante:', error);
    if (error.response && error.response.data) {
      const errData = error.response.data;
      console.error('--- DETALLE ERROR SERVIDOR ---', errData);
      if (typeof errData === 'string') {
        errorEnvio.value = errData;
      } else if (errData.errors && typeof errData.errors === 'object') {
        const detalles = Object.entries(errData.errors)
          .map(([campo, msgs]) => `${campo}: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`)
          .join(' | ');
        errorEnvio.value = detalles || errData.title || 'Error de validación (400).';
      } else {
        errorEnvio.value = errData.message || errData.title || 'Error al procesar el comprobante.';
      }
    } else {
      errorEnvio.value = 'Error al comunicarse con el servidor.';
    }
  } finally {
    enviandoComprobante.value = false;
  }
};

const aceptarExitoEIrAInicio = () => {
  mostrarModalExito.value = false;
  reiniciarFormulario();
};

const reiniciarFormulario = () => {
  cabecera.nitTercero = '';
  cabecera.observaciones = '';
  cabecera.cruce = '';
  cabecera.referencia = '';
  cabecera.usarFechaManual = false;
  cabecera.fecha = new Date().toISOString().slice(0, 10);
  movimientos.value = [];
  limpiarFormularioMovimiento();
  pasoActual.value = 1;
  exitoEnvio.value = '';
  errorEnvio.value = '';
};

const volver = () => {
  router.push('/comprobanteContable');
};
</script>

<template>
  <div class="digitar-page">
    <header class="digitar-header">
      <div class="digitar-title-group">
        <h1 class="digitar-title">Digitar Comprobante</h1>
        <p class="digitar-subtitle">Asistente paso a paso para registro y cuadre de asientos contables</p>
      </div>

      <div class="digitar-actions">
        <button class="btn-nav-back" @click="volver">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          <span>Volver al menú</span>
        </button>
      </div>
    </header>

    <main class="digitar-main">
      <!-- Indicador de Pasos del Wizard -->
      <nav class="wizard-steps-bar" aria-label="Progreso del comprobante">
        <div class="wizard-step-item" :class="{ active: pasoActual === 1, completed: pasoActual > 1 }">
          <div class="step-number">1</div>
          <div class="step-info">
            <span class="step-label">Paso 1</span>
            <span class="step-name">Cabecera</span>
          </div>
        </div>

        <div class="step-separator"></div>

        <div class="wizard-step-item" :class="{ active: pasoActual === 2, completed: pasoActual > 2 }">
          <div class="step-number">2</div>
          <div class="step-info">
            <span class="step-label">Paso 2</span>
            <span class="step-name">Movimientos (Asiento)</span>
          </div>
        </div>

        <div class="step-separator"></div>

        <div class="wizard-step-item" :class="{ active: pasoActual === 3 }">
          <div class="step-number">3</div>
          <div class="step-info">
            <span class="step-label">Paso 3</span>
            <span class="step-name">Resumen y Registro</span>
          </div>
        </div>
      </nav>

      <!-- ========================================================
           PASO 1: CABECERA Y DATOS GENERALES
           ======================================================== -->
      <section v-if="pasoActual === 1" class="wizard-content-card">
        <div class="wizard-step-header">
          <h2 class="step-heading">Información del Comprobante</h2>
          <p class="step-subheading">Ingresa el NIT del tercero, las observaciones y la fecha contable.</p>
        </div>

        <div v-if="errorPaso1" class="balance-status-box unbalanced">
          <span>⚠️ {{ errorPaso1 }}</span>
        </div>

        <div class="form-grid-2">
          <div class="form-group">
            <label for="nit">NIT Tercero <span class="required-star">*</span></label>
            <input
              id="nit"
              v-model="cabecera.nitTercero"
              type="text"
              class="input-field"
              placeholder="Ej. 900123456"
              required
            />
          </div>

          <div class="form-group">
            <label for="obs">Observaciones <span class="required-star">*</span></label>
            <textarea
              id="obs"
              v-model="cabecera.observaciones"
              class="input-field"
              placeholder="Descripción general del comprobante contable..."
              rows="3"
              required
            ></textarea>
          </div>

          <div class="form-group">
            <label for="cruce">Cruce <span style="color: var(--text-muted); font-weight: 400;">(opcional, máx. 8 caracteres)</span></label>
            <input
              id="cruce"
              v-model="cabecera.cruce"
              type="text"
              maxlength="8"
              class="input-field"
              placeholder="Si se omite, se asigna el número de batch"
            />
          </div>

          <div class="form-group">
            <label for="referencia">Referencia <span style="color: var(--text-muted); font-weight: 400;">(opcional, máx. 20 caracteres)</span></label>
            <input
              id="referencia"
              v-model="cabecera.referencia"
              type="text"
              maxlength="20"
              class="input-field"
              placeholder="Si se omite, se asigna 0"
            />
          </div>
        </div>

        <!-- Pregunta interactiva de fecha -->
        <div class="date-toggle-box">
          <div class="date-question">
            <span class="date-question-text">
              📅 La fecha por defecto es la actual. ¿Deseas ingresar una fecha diferente?
            </span>
            <div class="radio-pills">
              <button
                type="button"
                class="radio-btn"
                :class="{ active: !cabecera.usarFechaManual }"
                @click="cabecera.usarFechaManual = false"
              >
                No (Fecha actual)
              </button>
              <button
                type="button"
                class="radio-btn"
                :class="{ active: cabecera.usarFechaManual }"
                @click="cabecera.usarFechaManual = true"
              >
                Sí (Elegir fecha)
              </button>
            </div>
          </div>

          <div v-if="cabecera.usarFechaManual" class="form-group" style="max-width: 280px;">
            <label for="fechaManual">Seleccionar Fecha Contable:</label>
            <input
              id="fechaManual"
              v-model="cabecera.fecha"
              type="date"
              class="input-field"
            />
          </div>
        </div>

        <div class="wizard-footer">
          <div></div>
          <button type="button" class="btn-wizard-next" @click="avanzarPaso1">
            <span>Siguiente: Movimientos</span>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </button>
        </div>
      </section>

      <!-- ========================================================
           PASO 2: GESTIÓN DE MOVIMIENTOS Y ASIENTO CONTABLE
           ======================================================== -->
      <section v-if="pasoActual === 2" class="wizard-content-card">
        <div class="wizard-step-header">
          <h2 class="step-heading">Asiento Contable y Movimientos</h2>
          <p class="step-subheading">
            Digita los movimientos. Mínimo {{ minimoMovimientosRequeridos }} registros requeridos
            <span v-if="hayCuentaRFConBase">(3 debido a cuentas de retención RF)</span>.
            El débito debe ser exactamente igual al crédito.
          </p>
        </div>

        <div class="movimientos-layout">
          <!-- TABLA DEL ASIENTO CONTABLE (Cuenta, Débito, Crédito + Totales) -->
          <div class="asiento-table-container">
            <div class="asiento-table-header">
              <h3 class="asiento-title">Movimientos Registrados ({{ movimientos.length }})</h3>
              <div v-if="indexMovimientoEditando !== null" style="font-size: 0.85rem; color: var(--primary); font-weight: 700;">
                ✏️ Editando fila #{{ indexMovimientoEditando + 1 }}
              </div>
            </div>

            <table class="asiento-table" v-if="movimientos.length > 0">
              <thead>
                <tr>
                  <th style="width: 45%;">Cuenta PUC</th>
                  <th class="col-num" style="width: 20%;">Débito</th>
                  <th class="col-num" style="width: 20%;">Crédito</th>
                  <th style="width: 15%; text-align: right;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(m, i) in movimientos"
                  :key="i"
                  :class="{ 'editing-row': indexMovimientoEditando === i }"
                  @click="editarMovimiento(i)"
                  title="Haz clic para editar esta fila"
                >
                  <td>
                    <div class="cuenta-row-detalle">
                      <span class="cuenta-row-code">{{ m.cuentaPuc }}</span>
                      <span class="cuenta-row-desc">{{ m.descripcionCuenta }} - {{ m.descripcion }}</span>
                    </div>
                  </td>
                  <td class="col-num" style="color: var(--income); font-weight: 700;">
                    {{ formatearMoneda(m.debito) }}
                  </td>
                  <td class="col-num" style="color: var(--expense); font-weight: 700;">
                    {{ formatearMoneda(m.credito) }}
                  </td>
                  <td @click.stop>
                    <div class="row-actions">
                      <button type="button" class="btn-row-action" @click="editarMovimiento(i)" title="Editar">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                        </svg>
                      </button>
                      <button type="button" class="btn-row-action delete" @click="eliminarMovimiento(i)" title="Eliminar">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>TOTALES</td>
                  <td class="col-num" style="color: var(--income);">
                    {{ formatearMoneda(totalDebito) }}
                  </td>
                  <td class="col-num" style="color: var(--expense);">
                    {{ formatearMoneda(totalCredito) }}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
            <div v-else style="text-align: center; color: var(--text-muted); padding: 2rem;">
              No hay movimientos en el asiento. Selecciona una cuenta arriba para comenzar a digitar.
            </div>

            <!-- Estado de Cuadre del Asiento -->
            <div
              class="balance-status-box"
              :class="asientoBalanceado ? 'balanced' : 'unbalanced'"
              v-if="movimientos.length > 0"
            >
              <div v-if="asientoBalanceado">
                ✅ Asiento Cuadrado (Partida Doble Correcta)
              </div>
              <div v-else>
                ❌ Asiento Descuadrado: Diferencia de {{ formatearMoneda(diferenciaAsiento) }}
              </div>

              <div style="font-size: 0.85rem;">
                <span v-if="!cumpleMinimoMovimientos">
                  ⚠️ Se requieren mínimo {{ minimoMovimientosRequeridos }} movimientos.
                </span>
              </div>
            </div>
          </div>

          <!-- Botón para abrir modal de registrar movimiento -->
          <div class="registrar-mov-action">
            <button
              type="button"
              class="btn-agregar-mov"
              @click="abrirModalMovimiento"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              <span>Registrar un movimiento</span>
            </button>
          </div>
        </div>

        <div class="wizard-footer">
          <button type="button" class="btn-wizard-prev" @click="pasoActual = 1">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span>Anterior: Cabecera</span>
          </button>

          <button
            type="button"
            class="btn-wizard-next"
            :disabled="!paso2Valido"
            @click="avanzarPaso2"
          >
            <span>Siguiente: Resumen</span>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </button>
        </div>
      </section>

      <!-- ========================================================
           PASO 3: RESUMEN Y REGISTRO FINAL
           ======================================================== -->
      <section v-if="pasoActual === 3" class="wizard-content-card">
        <div class="wizard-step-header">
          <h2 class="step-heading">Resumen del Comprobante</h2>
          <p class="step-subheading">Verifica toda la información antes de asentar el comprobante en el sistema.</p>
        </div>

        <div v-if="errorEnvio" class="balance-status-box unbalanced">
          <span>❌ {{ errorEnvio }}</span>
        </div>
        <div v-if="exitoEnvio" class="balance-status-box balanced">
          <span>🎉 {{ exitoEnvio }}</span>
        </div>

        <div class="resumen-card">
          <div class="resumen-section">
            <h3 class="resumen-section-title">Datos Generales</h3>
            <div class="resumen-grid-info">
              <div>
                <span class="field-label">NIT Tercero:</span>
                <p class="field-value highlight">{{ cabecera.nitTercero }}</p>
              </div>
              <div>
                <span class="field-label">Fecha Contable:</span>
                <p class="field-value">
                  {{ cabecera.usarFechaManual ? cabecera.fecha : 'Actual (Automática del servidor)' }}
                </p>
              </div>
              <div>
                <span class="field-label">Cruce:</span>
                <p class="field-value">{{ cabecera.cruce.trim() || 'Automático (Número de Batch)' }}</p>
              </div>
              <div>
                <span class="field-label">Referencia:</span>
                <p class="field-value">{{ cabecera.referencia.trim() || '0 (Por defecto)' }}</p>
              </div>
              <div style="grid-column: 1 / -1;">
                <span class="field-label">Observaciones:</span>
                <p class="field-value">{{ cabecera.observaciones }}</p>
              </div>
            </div>
          </div>

          <div class="resumen-section">
            <h3 class="resumen-section-title">Asiento Contable ({{ movimientos.length }} Movimientos)</h3>
            <table class="asiento-table">
              <thead>
                <tr>
                  <th>Cuenta PUC</th>
                  <th>Descripción</th>
                  <th class="col-num">Débito</th>
                  <th class="col-num">Crédito</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(m, i) in movimientos" :key="i">
                  <td><strong>{{ m.cuentaPuc }}</strong> ({{ m.descripcionCuenta }})</td>
                  <td>{{ m.descripcion }}</td>
                  <td class="col-num" style="color: var(--income); font-weight: 700;">{{ formatearMoneda(m.debito) }}</td>
                  <td class="col-num" style="color: var(--expense); font-weight: 700;">{{ formatearMoneda(m.credito) }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="2">TOTAL CUADRADO</td>
                  <td class="col-num" style="color: var(--income);">{{ formatearMoneda(totalDebito) }}</td>
                  <td class="col-num" style="color: var(--expense);">{{ formatearMoneda(totalCredito) }}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div class="wizard-footer">
          <button
            type="button"
            class="btn-wizard-prev"
            :disabled="enviandoComprobante"
            @click="pasoActual = 2"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span>Anterior: Modificar Asiento</span>
          </button>

          <button
            v-if="!exitoEnvio"
            type="button"
            class="btn-registrar-final"
            :disabled="enviandoComprobante"
            @click="mostrarModalConfirmacion = true"
          >
            <span v-if="!enviandoComprobante">Registrar Comprobante</span>
            <span v-else>Guardando...</span>
          </button>

          <button
            v-else
            type="button"
            class="btn-registrar-final"
            @click="reiniciarFormulario"
          >
            Registrar Otro Comprobante
          </button>
        </div>
      </section>
    </main>

    <!-- MODAL PARA REGISTRAR MOVIMIENTO -->
    <div v-if="mostrarModalMovimiento" class="modal-backdrop">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-asiento-title">
        <div class="modal-dialog-header">
          <h3 id="modal-asiento-title" class="modal-title">Asiento Contable</h3>
        </div>

        <!-- PASO 1 DEL MODAL: Movimiento (Débito/Crédito) y Número de Cuenta -->
        <div v-if="pasoModalMovimiento === 1" class="modal-mov-body">
          <div class="form-group">
            <label>Movimiento:</label>
            <div class="radio-pills radio-pills-fit">
              <button
                type="button"
                class="radio-btn"
                :class="{ 'active-debito': tipoMovimientoModal === 'debito' }"
                @click="tipoMovimientoModal = 'debito'"
              >
                Débito
              </button>
              <button
                type="button"
                class="radio-btn"
                :class="{ 'active-credito': tipoMovimientoModal === 'credito' }"
                @click="tipoMovimientoModal = 'credito'"
              >
                Crédito
              </button>
            </div>
          </div>

          <div class="form-group">
            <label for="modal-numero-cuenta">Número de Cuenta:</label>
            <input
              id="modal-numero-cuenta"
              v-model="numeroCuentaModal"
              type="text"
              inputmode="numeric"
              class="input-field"
              :class="{ 'input-error': Boolean(errorCuentaModal) }"
              placeholder="Ej. 11051005"
              autocomplete="off"
              @input="errorCuentaModal = ''"
              @keyup.enter="validarYAvanzarModalMovimiento"
            />
            <span v-if="errorCuentaModal" class="field-error-text">{{ errorCuentaModal }}</span>
            <a
              href="#/cuentasPuc"
              target="_blank"
              rel="noopener noreferrer"
              class="link-ayuda-puc"
            >
              ¿No sabes qué número de cuenta poner?
            </a>
          </div>
        </div>

        <!-- PASO 2 DEL MODAL: Monto / Base y campos condicionales -->
        <div v-else-if="pasoModalMovimiento === 2" class="modal-mov-body">
          <div class="modal-ref-box">
            <span class="modal-ref-badge" :class="tipoMovimientoModal === 'debito' ? 'badge-debito' : 'badge-credito'">
              {{ tipoMovimientoModal === 'debito' ? 'Débito' : 'Crédito' }}
            </span>
            <p class="modal-ref-cuenta">
              <strong>{{ cuentaModalEncontrada?.cuenta }}</strong> — {{ cuentaModalEncontrada?.descripcion }}
            </p>
          </div>

          <!-- Monto o Base (si basertncion es True) -->
          <div class="form-group">
            <label for="modal-valor">
              {{ cuentaModalEncontrada?.basertncion ? 'Base' : 'Monto' }}
              <span v-if="cuentaModalEncontrada?.basertncion" class="modal-porc-tag">
                ({{ cuentaModalEncontrada.porcenretencion }}% retención)
              </span>
              <span class="required-star">*</span>
            </label>
            <input
              id="modal-valor"
              v-model="modalPaso2.valorStr"
              type="text"
              inputmode="decimal"
              class="input-field"
              :class="{ 'input-error': Boolean(erroresModalPaso2.valor) }"
              :placeholder="cuentaModalEncontrada?.basertncion ? 'Ingresa el valor base (ej. 100000)' : 'Ingresa el monto (ej. 50000)'"
              autocomplete="off"
              @input="erroresModalPaso2.valor = ''"
              @keydown.enter.prevent="enfocarSiguienteCampo"
            />
            <span v-if="erroresModalPaso2.valor" class="field-error-text">{{ erroresModalPaso2.valor }}</span>

            <!-- Vista previa del cálculo de retención cuando basertncion es True -->
            <div v-if="cuentaModalEncontrada?.basertncion && valorNumericoModal > 0" class="retencion-preview">
              Valor calculado para <strong>{{ tipoMovimientoModal === 'debito' ? 'Débito' : 'Crédito' }}</strong>
              ({{ cuentaModalEncontrada.porcenretencion }}%):
              <strong>{{ formatearMoneda(montoFinalModal) }}</strong>
            </div>
          </div>

          <!-- Descripción del movimiento -->
          <div class="form-group">
            <label for="modal-descripcion">Descripción del movimiento</label>
            <input
              id="modal-descripcion"
              v-model="modalPaso2.descripcion"
              type="text"
              class="input-field"
              placeholder="Ej. Pago de factura, entrada de mercancía..."
              autocomplete="off"
              @keydown.enter.prevent="enfocarSiguienteCampo"
            />
          </div>

          <!-- Departamento y Centro de Costo (si dprtmntocsto === True) -->
          <div v-if="cuentaModalEncontrada?.requiereDeptoCosto" class="form-grid-2">
            <div class="form-group">
              <label for="modal-depto">Departamento <span class="required-star">*</span></label>
              <input
                id="modal-depto"
                v-model="modalPaso2.departamentoStr"
                type="text"
                class="input-field"
                :class="{ 'input-error': Boolean(erroresModalPaso2.departamento) }"
                placeholder="Ej. 1 o Administración"
                autocomplete="off"
                @input="erroresModalPaso2.departamento = ''"
                @keydown.enter.prevent="enfocarSiguienteCampo"
              />
              <span v-if="erroresModalPaso2.departamento" class="field-error-text">{{ erroresModalPaso2.departamento }}</span>
            </div>

            <div class="form-group">
              <label for="modal-ccosto">Centro de Costo <span class="required-star">*</span></label>
              <input
                id="modal-ccosto"
                v-model="modalPaso2.cCostoStr"
                type="text"
                class="input-field"
                :class="{ 'input-error': Boolean(erroresModalPaso2.cCosto) }"
                placeholder="Ej. 1 o Ventas"
                autocomplete="off"
                @input="erroresModalPaso2.cCosto = ''"
                @keydown.enter.prevent="enfocarSiguienteCampo"
              />
              <span v-if="erroresModalPaso2.cCosto" class="field-error-text">{{ erroresModalPaso2.cCosto }}</span>
            </div>
          </div>

          <!-- Proyecto y Actividad (si jbno === True) -->
          <div v-if="cuentaModalEncontrada?.requiereProyectoActividad" class="form-grid-2">
            <div class="form-group">
              <label for="modal-proyecto">Proyecto <span class="required-star">*</span></label>
              <input
                id="modal-proyecto"
                v-model="modalPaso2.proyecto"
                type="text"
                class="input-field"
                :class="{ 'input-error': Boolean(erroresModalPaso2.proyecto) }"
                placeholder="Ej. aabbccddee"
                autocomplete="off"
                @input="erroresModalPaso2.proyecto = ''"
                @keydown.enter.prevent="enfocarSiguienteCampo"
              />
              <span v-if="erroresModalPaso2.proyecto" class="field-error-text">{{ erroresModalPaso2.proyecto }}</span>
            </div>

            <div class="form-group">
              <label for="modal-actividad">Actividad <span class="required-star">*</span></label>
              <input
                id="modal-actividad"
                v-model="modalPaso2.actividad"
                type="text"
                class="input-field"
                :class="{ 'input-error': Boolean(erroresModalPaso2.actividad) }"
                placeholder="Ej. aaa"
                autocomplete="off"
                @input="erroresModalPaso2.actividad = ''"
                @keydown.enter.prevent="enfocarSiguienteCampo"
              />
              <span v-if="erroresModalPaso2.actividad" class="field-error-text">{{ erroresModalPaso2.actividad }}</span>
            </div>
          </div>
        </div>

        <!-- PASO 3 DEL MODAL: Resumen y Agregar -->
        <div v-else class="modal-mov-body">
          <div class="modal-ref-box">
            <span class="modal-ref-badge" :class="tipoMovimientoModal === 'debito' ? 'badge-debito' : 'badge-credito'">
              {{ tipoMovimientoModal === 'debito' ? 'Débito' : 'Crédito' }}: {{ formatearMoneda(montoFinalModal) }}
            </span>
            <p class="modal-ref-cuenta">
              <strong>{{ cuentaModalEncontrada?.cuenta }}</strong> — {{ cuentaModalEncontrada?.descripcion }}
            </p>
            <p v-if="modalPaso2.descripcion.trim()" class="modal-body-text">
              Descripción: <strong>{{ modalPaso2.descripcion.trim() }}</strong>
            </p>
            <p v-if="cuentaModalEncontrada?.basertncion" class="modal-body-text">
              Base: <strong>{{ formatearMoneda(valorNumericoModal) }}</strong> ({{ cuentaModalEncontrada.porcenretencion }}%)
            </p>
            <p v-if="cuentaModalEncontrada?.requiereDeptoCosto" class="modal-body-text">
              Depto: <strong>{{ modalPaso2.departamentoStr.trim() }}</strong> | C. Costo: <strong>{{ modalPaso2.cCostoStr.trim() }}</strong>
            </p>
            <p v-if="cuentaModalEncontrada?.requiereProyectoActividad" class="modal-body-text">
              Proyecto: <strong>{{ modalPaso2.proyecto }}</strong> | Actividad: <strong>{{ modalPaso2.actividad }}</strong>
            </p>
          </div>
        </div>

        <div class="modal-dialog-actions modal-actions-between">
          <button
            type="button"
            class="btn-modal-warning"
            @click="mostrarConfirmarCancelarMov = true"
          >
            Cancelar
          </button>

          <div class="modal-right-actions">
            <button
              v-if="pasoModalMovimiento > 1"
              type="button"
              class="btn-modal-secondary"
              @click="pasoModalMovimiento--"
            >
              Anterior
            </button>
            <button
              v-if="pasoModalMovimiento === 1"
              type="button"
              class="btn-modal-confirm"
              @click="validarYAvanzarModalMovimiento"
            >
              Siguiente
            </button>
            <button
              v-else-if="pasoModalMovimiento === 2"
              type="button"
              class="btn-modal-confirm"
              @click="validarYAvanzarModalPaso2"
            >
              Siguiente
            </button>
            <button
              v-else
              type="button"
              class="btn-modal-success"
              @click="mostrarConfirmarAgregarMov = true"
            >
              {{ indexMovimientoEditando !== null ? 'Actualizar' : 'Agregar' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- DIALOG DE CONFIRMACIÓN PARA AGREGAR EL MOVIMIENTO -->
    <div v-if="mostrarConfirmarAgregarMov" class="modal-backdrop modal-backdrop-top">
      <div class="modal-dialog modal-dialog-sm" role="alertdialog" aria-modal="true">
        <div class="modal-dialog-header">
          <h3 class="modal-title">¿Agregar movimiento?</h3>
        </div>
        <p class="modal-body-text">
          ¿Estás seguro de agregar este movimiento de
          <strong>{{ tipoMovimientoModal === 'debito' ? 'Débito' : 'Crédito' }}</strong>
          por <strong>{{ formatearMoneda(montoFinalModal) }}</strong> a la cuenta
          <strong>{{ cuentaModalEncontrada?.cuenta }}</strong>?
        </p>
        <div class="modal-dialog-actions">
          <button
            type="button"
            class="btn-modal-warning"
            @click="mostrarConfirmarAgregarMov = false"
          >
            No
          </button>
          <button
            type="button"
            class="btn-modal-success"
            @click="confirmarAgregarMovimiento"
          >
            Sí, agregar
          </button>
        </div>
      </div>
    </div>

    <!-- DIALOG DE CONFIRMACIÓN PARA CANCELAR EL MOVIMIENTO -->
    <div v-if="mostrarConfirmarCancelarMov" class="modal-backdrop modal-backdrop-top">
      <div class="modal-dialog modal-dialog-sm" role="alertdialog" aria-modal="true">
        <div class="modal-dialog-header">
          <h3 class="modal-title">¿Cancelar movimiento?</h3>
        </div>
        <p class="modal-body-text">
          ¿Estás seguro de que deseas cancelar este movimiento contable? Se perderán los datos ingresados.
        </p>
        <div class="modal-dialog-actions">
          <button
            type="button"
            class="btn-modal-cancel"
            @click="mostrarConfirmarCancelarMov = false"
          >
            No
          </button>
          <button
            type="button"
            class="btn-modal-danger"
            @click="confirmarCancelarMovimiento"
          >
            Sí, cancelar
          </button>
        </div>
      </div>
    </div>

    <!-- MODAL DE CONFIRMACIÓN AL REGISTRAR -->
    <div v-if="mostrarModalConfirmacion" class="modal-backdrop">
      <div class="modal-dialog">
        <div class="modal-dialog-header">
          <div class="modal-icon-wrapper">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </div>
          <h3 class="modal-title">¿Confirmar Registro?</h3>
        </div>

        <p class="modal-body-text">
          ¿Estás seguro de registrar este comprobante contable para el NIT <strong>{{ cabecera.nitTercero }}</strong>
          con un valor total de <strong>{{ formatearMoneda(totalDebito) }}</strong>?
          Una vez asentado, los movimientos afectarán el catálogo contable.
        </p>

        <div class="modal-dialog-actions">
          <button type="button" class="btn-modal-cancel" @click="mostrarModalConfirmacion = false">
            Cancelar
          </button>
          <button type="button" class="btn-modal-confirm" @click="confirmarYRegistrar">
            Sí, Registrar Comprobante
          </button>
        </div>
      </div>
    </div>

    <!-- PANTALLA DE CARGA BLOQUEANTE MIENTRAS SE GUARDA EN EL SERVIDOR -->
    <div v-if="enviandoComprobante" class="loading-overlay" aria-live="assertive" role="alert">
      <div class="loading-modal">
        <div class="spinner"></div>
        <p class="loading-text">Asentando comprobante contable...</p>
        <p class="loading-subtext">Por favor espere mientras el servidor registra el lote</p>
      </div>
    </div>

    <!-- MODAL DE ÉXITO CON BATCH Y REDIRECCIÓN AL INICIO -->
    <div v-if="mostrarModalExito" class="modal-backdrop">
      <div class="modal-dialog">
        <div class="modal-dialog-header">
          <div class="modal-icon-wrapper success">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
              <polyline points="22 4 12 14.01 9 11.01"></polyline>
            </svg>
          </div>
          <h3 class="modal-title">¡Comprobante Registrado!</h3>
        </div>

        <div class="modal-body-text">
          <p>{{ exitoEnvio }}</p>
          <div class="batch-result-highlight" v-if="batchRegistrado">
            <span class="batch-label">Número de Batch Asignado</span>
            <span class="batch-number">#{{ batchRegistrado }}</span>
          </div>
          <p style="font-size: 0.88rem; color: var(--text-muted); margin-top: 0.5rem;">
            Presiona OK para iniciar un nuevo comprobante.
          </p>
        </div>

        <div class="modal-dialog-actions">
          <button type="button" class="btn-modal-confirm" @click="aceptarExitoEIrAInicio">
            OK
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style src="../styles/digitarComprobante.css"></style>
