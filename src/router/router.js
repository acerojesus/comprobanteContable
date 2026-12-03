import { createRouter, createWebHashHistory } from "vue-router";
import inicio from "../views/inicio.vue";
import login from "../views/login.vue";
import comprobanteContable from "../views/comprobanteContable.vue";
import digitarComprobante from "../views/digitarComprobante.vue";
import consultarMovimiento from "../views/consultarMovimiento.vue";
import cuentasPuc from "../views/cuentasPuc.vue";
import importarComprobante from "../views/importarComprobante.vue";
import taxxa from "../views/taxxa.vue";

const rutas = [
  { path: "/", name: "inicio", component: inicio },
  { path: "/login", name: "login", component: login },
  { path: "/comprobanteContable", name: "comprobanteContable", component: comprobanteContable },
  { path: "/digitarComprobante", name: "digitarComprobante", component: digitarComprobante },
  { path: "/consultarMovimiento", name: "consultarMovimiento", component: consultarMovimiento },
  { path: "/cuentasPuc", name: "cuentasPuc", component: cuentasPuc },
  { path: "/importarComprobante", name: "importarComprobante", component: importarComprobante },
  { path: "/taxxa", name: "taxxa", component: taxxa },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes: rutas,
});

export default router;