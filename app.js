// app.js — Controlador Principal FVR (Inicio: Mapa + Resumen Dashboard por Rol, 4 Capas Desplegables Esri Street/Híbrido/Satélite/OSM sin API Key + Zoom 16, Cascada 24 Estados → 335 Municipios → Parroquias, Supervisores, Certificados CPH/FVR)
import {
  cargarSistemaFVR,
  cargarCatalogosFVR,
  crearNuevaObra,
  actualizarObraGeneral,
  crearNuevoContratista,
  crearNuevaInspectora,
  crearNuevoSupervisor,
  guardarSupervisoresObra,
  moverObraAListaNegra,
  formatearNombreSupervisorIng,
  propagarDatosComunesABloques,
  registrarAvanceDiario,
  contarPendientesOffline,
  obtenerEstilos,
  guardarEstilos,
  ESTILOS_DEFECTO
} from "./supabase-api.js";
import {
  VE_ESTADOS_ETIQUETAS,
  VE_COORDENADAS_ESTADOS,
  CATEGORIAS_TIPO_OBRA,
  USOS_OBRA_CATALOGO,
  normalizarTextoGeo,
  normalizarEstadoVE,
  coincideMunicipioObra,
  coincideParroquiaObra,
  poblarSelectEstadosVE,
  poblarSelectMunicipiosVE,
  poblarSelectParroquiasVE,
  actualizarTodosSelectsEstadosEnDOM
} from "./ve-geo.js";

const ETIQUETAS_VALIDAS = new Set(["ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS", "NEGRO", "NEUTRO"]);

const ROLES_ASIGNAR_SUPERVISOR = new Set([
  "SUPER_ADMIN",
  "DIRECTOR_GENERAL"
]);

const ROLES_ASIGNAR_SUPERVISOR_NUEVA = new Set([
  "SUPER_ADMIN",
  "DIRECTOR_GENERAL"
]);

const COLORES_ETIQUETA = {
  ROJO: { fill: "#dc2626", stroke: "#7f1d1d", nombre: "Roja" },
  AMARILLO: { fill: "#eab308", stroke: "#854d0e", nombre: "Amarilla" },
  VERDE: { fill: "#16a34a", stroke: "#14532d", nombre: "Verde" },
  BLANCA: { fill: "#ffffff", stroke: "#0f172a", nombre: "Blanca (Cert. FVR)" },
  GRIS: { fill: "#64748b", stroke: "#334155", nombre: "Gris (Sin etiqueta)" },
  NEGRO: { fill: "#0f172a", stroke: "#475569", nombre: "Negro" }
};

const NOMBRES_ESTATUS_MAPA = {
  en_ejecucion: "En ejecución",
  culminada: "Culminada",
  paralizada: "Paralizada",
  planificada: "Planificada",
  entregada: "Entregada",
  "SIN REPORTE": "Sin reporte"
};

let todas = [];        // Todas las obras crudas en memoria (uso interno de app.js)
let autorizadas = [];  // Cartera estrictamente autorizada por Rol y Atributos (expuesta a todos los módulos)
let filtradas = [];
let obraActual = null;
let vistaActual = "mapa";
let ultimaFichaActiva = "tecnica";
let modoMapa = "todas";
let estilos = obtenerEstilos();
let mapa = null;
let capaMarcadores = null;
let pickerNuevaObra = null;
let pickerEditarObra = null;
let coordsGpsActuales = { lat: null, lng: null };
let catalogos = { contratistas: [], inspectoras: [], supervisores: [] };
let ultimaFirmaAuth = "";
let datosCargadosParaSesion = false;
let cargandoDatosEnCurso = false;
let ultimosDatosDesdeCache = false;
let errorConexionObras = false;
let mapaTieneVistaValidaConObras = false;
let inicioMapaActivo = true;
let ultimoInicioVisMenu = null;
let ultimaFirmaBtnMenu = "";
let multivistaActiva = false;
let timerSyncPanelesMenu = null;
let huboSesionOperativaEnEstaCarga = false;
let restaurandoEstadoTrabajo = false;
let recargaPendienteSW = false;
let parroquiaPendienteRestaurar = "";

const ESTADO_TRABAJO_KEY = "fvr_estado_trabajo_v2";
const ESTADO_TRABAJO_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas de inactividad reinicia a Inicio / Mapa

const MAPA_BOTON_PANELES_MENU = {
  btnToggleSalaSituacional: ["panelSalaSituacional"],
  btnVistaFichas: ["fichaTecnica", "fichaEjecutiva", "panelFichaEntregaFVR"],
  btnToggleDashboard: ["panelDashboardEstadal"],
  btnToggleNuevaObra: ["panelNuevaObra"],
  btnToggleAsignarSupervisores: ["panelAsignarSupervisoresFVR"],
  btnTogglePendientesSupervisor: ["panelPendientesSupervisorFVR"],
  btnEditarObraGeneral: ["panelEditarObraGeneral"],
  btnToggleSinEtiqueta: ["panelSinEtiquetaGris"],
  btnToggleListaNegra: ["panelListaNegraFVR"],
  btnToggleAvancesSemanales: ["panelAvancesSemanales"],
  btnToggleReportesRapidos: ["panelReportesRapidosFVR"],
  btnToggleFotos: ["panelFotosObra", "panelGestionFotos"],
  btnToggleCronograma: ["panelCronogramaAlertas"],
  btnToggleExpedientes: ["panelExpedientesFVR"],
  btnTogglePartidas: ["panelPartidasFVR"],
  btnToggleOAC: ["panelOACFVR"],
  btnTogglePsicosocial: ["panelPsicosocialFVR"],
  btnToggleEntesProcura: ["panelEntesProcuraFVR"],
  btnToggleDirectorio: ["panelDirectorioFVR"],
  btnTogglePersonalizar: ["panelPersonalizar"],
  btnToggleReporte: ["panelReporteCampo"],
  btnPanelUsuariosAdmin: ["panelSeguridadAdmin"],
  btnTogglePermisosAdmin: ["panelPermisosSuperAdmin"]
};

const PANELES_SECUNDARIOS_ESTATICOS = [
  "fichaEjecutiva",
  "fichaTecnica",
  "panelNuevaObra",
  "panelPersonalizar",
  "panelReporteCampo"
];

// Vistas y módulos que dependen de la barra superior de filtros y selector de obra
const PANELES_CON_BARRA_FILTROS = [
  "fichaEjecutiva",
  "panelFichaEntregaFVR",
  "fichaTecnica",
  "panelDashboardEstadal",
  "panelEditarObraGeneral",
  "panelAvancesSemanales",
  "panelFotosObra",
  "panelGestionFotos",
  "panelExpedientesFVR",
  "panelReporteCampo",
  "panelReportesRapidosFVR"
];

function obtenerUidSesionActual(authObj = window.FVR_AUTH) {
  return authObj?.sesion?.user?.id || authObj?.perfil?.id || null;
}

function guardarEstadoTrabajoActual() {
  if (restaurandoEstadoTrabajo || !datosCargadosParaSesion || !tieneSesionOperativa()) return;
  const uid = obtenerUidSesionActual();
  if (!uid) return;

  try {
    const botonesActivos = Object.keys(MAPA_BOTON_PANELES_MENU).filter((btnId) => esBotonPanelAbierto(btnId));
    const selEst = document.getElementById("filtroEstado");
    const estadoObj = {
      uid,
      ts: Date.now(),
      obraId: obraActual?.id ?? null,
      modoMapa,
      inicioMapaActivo: Boolean(inicioMapaActivo),
      multivistaActiva: Boolean(multivistaActiva),
      botonesActivos,
      ultimaFichaActiva,
      filtros: {
        estado: selEst && !selEst.disabled ? selEst.value || "" : "",
        municipio: document.getElementById("filtroMunicipio")?.value || "",
        parroquia: document.getElementById("filtroParroquia")?.value || "",
        etiqueta: document.getElementById("filtroEtiqueta")?.value || "",
        texto: document.getElementById("filtroTexto")?.value || ""
      }
    };
    localStorage.setItem(ESTADO_TRABAJO_KEY, JSON.stringify(estadoObj));
  } catch {
    // ignorar si localStorage no está disponible
  }
}

function leerEstadoTrabajoGuardado(uidEsperado) {
  if (!uidEsperado) return null;
  try {
    const raw = localStorage.getItem(ESTADO_TRABAJO_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return null;
    if (String(obj.uid || "") !== String(uidEsperado)) {
      localStorage.removeItem(ESTADO_TRABAJO_KEY);
      return null;
    }
    if (!obj.ts || Date.now() - Number(obj.ts) > ESTADO_TRABAJO_TTL_MS) {
      localStorage.removeItem(ESTADO_TRABAJO_KEY);
      return null;
    }
    return obj;
  } catch {
    return null;
  }
}

function limpiarEstadoTrabajoGuardado() {
  try {
    localStorage.removeItem(ESTADO_TRABAJO_KEY);
    localStorage.removeItem("fvr_estado_trabajo_v1");
  } catch {
    // ignorar
  }
}

function usuarioEditandoFormularioActivo() {
  const active = document.activeElement;
  if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) {
    return true;
  }
  return ["panelNuevaObra", "panelEditarObraGeneral", "panelReporteCampo"].some((id) =>
    estaPanelVisible(document.getElementById(id))
  );
}

function aplicarRecargaSWPendienteSiSeguro() {
  if (!recargaPendienteSW || usuarioEditandoFormularioActivo()) return;
  recargaPendienteSW = false;
  guardarEstadoTrabajoActual();
  window.location.reload();
}

function tieneSesionOperativa(authObj = window.FVR_AUTH) {
  const a = authObj || {};
  const rol = String(a.rolEfectivo || "ANON").toUpperCase();
  return Boolean(a.sesion && rol !== "ANON" && rol !== "PENDIENTE");
}

function normalizarCedulaBasica(str) {
  return String(str || "").toUpperCase().replace(/[^VEJPG0-9]/g, "");
}

function obtenerSupervisoresIdsDeObra(o) {
  if (!o?.actores) return [];
  if (Array.isArray(o.actores.supervisoresIds) && o.actores.supervisoresIds.length > 0) {
    return o.actores.supervisoresIds.map(Number).filter(Boolean);
  }
  if (o.actores.supervisorCatalogoId) {
    return [Number(o.actores.supervisorCatalogoId)];
  }
  return [];
}

function normalizarNombreSinPrefijo(v) {
  return normalizarTextoGeo(v)
    .replace(/^(?:ING\.?|INGENIER[OA]\.?|ARQ\.?|ARQUITECT[OA]\.?|TSU\.?|LIC\.?|LICENCIAD[OA]\.?|TEC\.?|TECNIC[OA]\.?|ESP\.?|MGS\.?|DR\.?|DRA\.?|ABG\.?|SOC\.?|ECON\.?)\s+/i, "")
    .trim();
}

function esUsuarioSupervisorDeObra(o, authObj = window.FVR_AUTH) {
  if (!o) return false;
  const auth = authObj || {};
  const supIds = obtenerSupervisoresIdsDeObra(o);
  const listaSups = Array.isArray(o.actores?.supervisores) ? o.actores.supervisores : [];
  if (auth.supervisorEfectivoId) return supIds.includes(Number(auth.supervisorEfectivoId));
  const uid = auth.perfil?.id || auth.sesion?.user?.id || null;
  if (uid) {
    if (o.actores?.ingenieroSupervisorId && String(o.actores.ingenieroSupervisorId) === String(uid)) return true;
    if (listaSups.some((s) => s.profile_id && String(s.profile_id) === String(uid))) return true;
  }
  const cedPerf = normalizarCedulaBasica(auth.perfil?.cedula);
  const nomPerf = normalizarNombreSinPrefijo(auth.perfil?.nombre_completo);
  const supMatch = (catalogos.supervisores || []).find((s) => {
    if (uid && s.profile_id && String(s.profile_id) === String(uid)) return true;
    if (cedPerf && s.cedula && normalizarCedulaBasica(s.cedula) === cedPerf) return true;
    if (nomPerf && s.nombre && normalizarNombreSinPrefijo(s.nombre) === nomPerf) return true;
    return false;
  });
  if (supMatch && supIds.includes(Number(supMatch.id))) return true;
  if (nomPerf && listaSups.some((s) => s.nombre && normalizarNombreSinPrefijo(s.nombre) === nomPerf)) return true;
  const supObraNoms = String(o.actores?.ingenieroSupervisor || "").split("/").map((p) => normalizarNombreSinPrefijo(p)).filter((p) => p && p !== "POR ASIGNAR");
  if (nomPerf && supObraNoms.includes(nomPerf)) return true;
  return false;
}

function puedeEditarObraUsuario(o, authObj = window.FVR_AUTH) {
  if (!o) return false;
  const auth = authObj || {};
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  if (rol === "SUPER_ADMIN") return true;
  if (rol === "DIRECTOR_GENERAL" || rol === "INGENIERO_SUPERVISOR") return esUsuarioSupervisorDeObra(o, auth);
  if (rol === "DIRECTORA_CONTRATACIONES" || rol === "UNIDAD_CONTRATACIONES") return true;
  return false;
}

function esObraVisibleParaUsuario(o, authObj = window.FVR_AUTH) {
  if (!o) return false;
  const auth = authObj || {};
  const rolEf = String(auth.rolEfectivo || "ANON").toUpperCase();
  if (!auth.sesion || rolEf === "ANON" || rolEf === "PENDIENTE") return false;

  // Atributo maestro "Ver Obras y Mapa"
  if (window.FVR_PERMISOS?.puede && !window.FVR_PERMISOS.puede("ver_obras")) {
    return false;
  }

  // Alcance Nacional: Nivel 3/4 Estratégico-Político y Apoyos Nacionales
  if (
    [
      "SUPER_ADMIN",
      "PRESIDENCIA",
      "DIRECTOR_GENERAL",
      "DIRECTORA_CONTRATACIONES",
      "UNIDAD_CONTRATACIONES",
      "DIRECTOR_MATERIALES",
      "UNIDAD_MATERIALES"
    ].includes(rolEf)
  ) {
    return true;
  }

  // Regla de Responsabilidad Persistente: tenga el rol que tenga, si es Ingeniero Supervisor asignado a la obra, siempre la mantiene visible
  if (esUsuarioSupervisorDeObra(o, auth)) {
    return true;
  }

  // Oficina de Atención al Ciudadano (OAC): nacional si tiene TODOS, o filtrado a su estado asignado
  if (rolEf === "GESTION_SOCIAL") {
    const estEf = normalizarEstadoVE(auth.estadoEfectivo || "TODOS");
    if (!estEf || estEf === "TODOS") return true;
    return normalizarEstadoVE(o.ubicacion?.estado) === estEf;
  }

  // Empresa Contratista: solo sus obras asignadas
  if (rolEf === "CONTRATISTA") {
    return Boolean(auth.contratistaEfectivoId && Number(o.actores?.contratistaId) === Number(auth.contratistaEfectivoId));
  }

  // Gerencia Inspectora: solo sus obras asignadas
  if (rolEf === "INSPECCION") {
    return Boolean(auth.inspectoraEfectivaId && Number(o.actores?.inspectoraId) === Number(auth.inspectoraEfectivaId));
  }

  // Ingeniero Supervisor: solo las obras asignadas a él/ella
  if (rolEf === "INGENIERO_SUPERVISOR") {
    return esUsuarioSupervisorDeObra(o, auth);
  }

  return false;
}

function recalcularCarteraAutorizada(authObj = window.FVR_AUTH) {
  autorizadas = (todas || []).filter((o) => esObraVisibleParaUsuario(o, authObj));
  const estEl = document.getElementById("estadoConexion");
  if (estEl && tieneSesionOperativa(authObj) && datosCargadosParaSesion) {
    if (errorConexionObras) {
      estEl.textContent = "Sin conexión con el servidor";
    } else {
      const pendientes = contarPendientesOffline();
      const nAut = autorizadas.length;
      const textoObras = nAut === 1 ? "1 obra registrada" : `${nAut} obras registradas`;
      estEl.textContent = ultimosDatosDesdeCache
        ? `Modo offline (${textoObras} · ${pendientes} pendientes)`
        : `Conectado (${textoObras})`;
    }
  }
  return autorizadas;
}

function sincronizarBloqueoEstadoPorRol(authObj = window.FVR_AUTH) {
  const selEst = document.getElementById("filtroEstado");
  if (!selEst) return;
  const auth = authObj || {};
  const rolEf = String(auth.rolEfectivo || "").toUpperCase();
  const estEf = normalizarEstadoVE(auth.estadoEfectivo || "TODOS");

  if (rolEf === "GESTION_SOCIAL" && estEf && estEf !== "TODOS") {
    if (selEst.value !== estEf) {
      selEst.value = estEf;
      poblarFiltroMunicipioPrincipal(false);
    }
    selEst.disabled = true;
    selEst.title = `Alcance territorial asignado: ${VE_ESTADOS_ETIQUETAS[estEf] || estEf}`;
  } else {
    if (selEst.disabled) {
      selEst.disabled = false;
      selEst.title = "";
      selEst.value = "";
      poblarFiltroMunicipioPrincipal(false);
    }
  }
}

window.FVR_APP = {
  obtenerEstado: () => ({ todas: autorizadas, filtradas, obraActual, catalogos, vistaActual, modoMapa }),
  reaplicarCartera: () => {
    if (!tieneSesionOperativa() || !datosCargadosParaSesion) return;
    const a = window.FVR_AUTH || {};
    const firma = `${a.rolEfectivo || ""}|${a.estadoEfectivo || ""}|${a.contratistaEfectivoId || ""}|${a.inspectoraEfectivaId || ""}|${a.supervisorEfectivoId || ""}|${tienePermiso("ver_obras") ? "1" : "0"}`;
    if (firma === ultimaFirmaAuth) return;
    ultimaFirmaAuth = firma;
    sincronizarBloqueoEstadoPorRol(a);
    aplicarFiltros(obraActual?.id ?? null);
  },
  mostrarVista: (vista) => mostrarVistaPrincipal(vista),
  seleccionarObraPorId: (id, abrirVista = null) => {
    const idx = filtradas.findIndex((x) => Number(x.id) === Number(id));
    if (idx < 0) return;
    const sel = document.getElementById("selectorObra");
    if (sel) sel.value = String(idx);
    sincronizarSelectorObraCustom();
    renderizar(filtradas[idx], { enfocarEnMapa: true });
    if (abrirVista) mostrarVistaPrincipal(abrirVista);
  },
  actualizarResumenMapa: () => renderizarResumenMapaInicio(),
  organizarMenu: () => organizarMenuPorCategorias(),
  abrirEditarObra: (tab = "general") => abrirPanelEditarObraEnTab(tab),
  enfocarSelectorObra: () => {
    const btnCustom = document.getElementById("fvrSelectorObraBtn");
    const target = btnCustom || document.getElementById("selectorObra");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("fvr-selector-resaltado");
      target.focus();
      setTimeout(() => target.classList.remove("fvr-selector-resaltado"), 1800);
    }
  },
  puedeAsignarSupervisor: () => {
    const rol = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
    return ROLES_ASIGNAR_SUPERVISOR.has(rol);
  },
  puedeAsignarSupervisorNueva: () => {
    const rol = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
    return ROLES_ASIGNAR_SUPERVISOR_NUEVA.has(rol);
  },
  esUsuarioSupervisorDeObra: (o, authObj) => esUsuarioSupervisorDeObra(o, authObj),
  puedeEditarObraUsuario: (o, authObj) => puedeEditarObraUsuario(o, authObj),
  renderBadgesEtiquetasHtml: (o, opts) => renderBadgesEtiquetasHtml(o, opts),
  recargarCatalogos: async () => {
    if (!tieneSesionOperativa()) return catalogos;
    catalogos = await cargarCatalogosFVR();
    renderizarSelectContratistas(catalogos.contratistas);
    renderizarSelectInspectoras(catalogos.inspectoras);
    renderizarSelectSupervisores(catalogos.supervisores);
    return catalogos;
  },
  recargarDatos: async () => {
    if (!tieneSesionOperativa()) return [];
    const res = await cargarSistemaFVR();
    todas = res.obras || [];
    aplicarFiltros(obraActual?.id ?? null);
    return todas;
  }
};

function emitirEvento(nombre, detalle) {
  window.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));
}

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function claseEtiquetaSegura(clase) {
  const lim = String(clase || "").toUpperCase().trim();
  if (lim === "NEUTRO" || !ETIQUETAS_VALIDAS.has(lim)) return "GRIS";
  return lim;
}

function obtenerListaEtiquetasObra(o) {
  if (Array.isArray(o?.etiquetasClase) && o.etiquetasClase.length > 0) {
    return o.etiquetasClase.map((c) => claseEtiquetaSegura(c));
  }
  return [claseEtiquetaSegura(o?.etiquetaClase)];
}

function renderBadgesEtiquetasHtml(o, { compacto = false } = {}) {
  const lista = obtenerListaEtiquetasObra(o);
  const cert = o?.numeroCertificadoEtiqueta ? ` · N° ${o.numeroCertificadoEtiqueta}` : "";
  if (lista.length === 1) {
    const cls = lista[0];
    const txt = cls === "GRIS" ? "SIN ETIQUETA (GRIS)" : (compacto ? (COLORES_ETIQUETA[cls]?.nombre || cls) : (o?.etiqueta || COLORES_ETIQUETA[cls]?.nombre || cls));
    return `<span class="badge badge-${escaparHtml(cls)}">${escaparHtml(txt)}</span>`;
  }
  return (
    `<span style="display:inline-flex; flex-wrap:wrap; gap:4px; align-items:center;">` +
    lista
      .map((cls) => {
        const nom = COLORES_ETIQUETA[cls]?.nombre?.replace(/\s*\(CPH\)/i, "") || cls;
        return `<span class="badge badge-${escaparHtml(cls)}" style="${compacto ? "font-size:0.68rem; padding:2px 7px;" : ""}">${escaparHtml(nom)}</span>`;
      })
      .join("") +
    (cert && !compacto ? `<small style="font-size:0.72rem; opacity:0.9;">${escaparHtml(cert)}</small>` : "") +
    `</span>`
  );
}

function formatearEstatusCorto(raw) {
  const c = String(raw || "SIN REPORTE").trim();
  return NOMBRES_ESTATUS_MAPA[c] || NOMBRES_ESTATUS_MAPA[c.toLowerCase()] || c;
}

function urlImagenSegura(url) {
  if (!url || typeof url !== "string") return "";
  const lim = url.trim();
  if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|\.{1,2}\/)/i.test(lim)) {
    return lim;
  }
  return "";
}

function textoEmisorPorColor(color) {
  const c = String(color || "").toUpperCase().trim();
  if (!c) return "Selecciona un color de etiqueta si ya posee evaluación (si queda vacío se registrará como GRIS · Pendiente evaluación).";
  if (c === "BLANCA") return "Emisor: Fundación Venezuela Renace (Certificado de Habitabilidad — Viviendas Intervenidas)";
  if (["ROJO", "AMARILLO", "VERDE"].includes(c)) return "Emisor: Comisión Presidencial de Habitabilidad";
  return "Sin etiqueta asignada — Pendiente evaluación de habitabilidad";
}

function tienePermiso(clave) {
  if (window.FVR_PERMISOS?.puede) return Boolean(window.FVR_PERMISOS.puede(clave));
  return true;
}

function crearIconoPinEtiqueta(claseEtq, esPrincipal = true, resaltado = false) {
  const cls = claseEtiquetaSegura(claseEtq);
  const c = COLORES_ETIQUETA[cls] || COLORES_ETIQUETA.GRIS;
  const tam = resaltado ? 24 : esPrincipal ? 18 : 14;
  const borde = resaltado ? 3.5 : esPrincipal ? 2.5 : 2;
  const anillo = resaltado ? "0 0 0 4px rgba(212,160,23,0.55), 0 3px 8px rgba(0,0,0,0.45)" : "0 2px 5px rgba(0,0,0,0.38)";
  return L.divIcon({
    className: "pin-etiqueta-fvr",
    html: `<div style="width:${tam}px;height:${tam}px;border-radius:50%;background:${c.fill};border:${borde}px solid ${c.stroke};box-shadow:${anillo};"></div>`,
    iconSize: [tam, tam],
    iconAnchor: [tam / 2, tam / 2],
    popupAnchor: [0, -tam / 2]
  });
}

function refrescarTamanoMapa() {
  if (mapa) {
    setTimeout(() => mapa.invalidateSize(), 160);
  }
}

// Capas cartográficas: Vista Sencilla Limpia (Esri Street, sin API Key) por defecto + Híbrido/Satélite (Esri) + Vial Detallado (OSM), desplegable
function agregarCapasBaseMapa(instanciaMapa, { collapsed = true } = {}) {
  const capaEjecutiva = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: "Tiles &copy; Esri",
    maxNativeZoom: 18,
    maxZoom: 20
  });

  const capaHibrida = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; Esri, Maxar, Earthstar Geographics",
      maxNativeZoom: 18,
      maxZoom: 20,
      zIndex: 1
    }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 18,
      maxZoom: 20,
      zIndex: 2
    }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 18,
      maxZoom: 20,
      zIndex: 3
    })
  ]);

  const capaSatelitePuro = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    attribution: "&copy; Esri, Maxar, Earthstar Geographics",
    maxNativeZoom: 18,
    maxZoom: 20
  });

  const capaOSMDetallado = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap",
    maxNativeZoom: 19,
    maxZoom: 20
  });

  capaEjecutiva.addTo(instanciaMapa);
  L.control.layers(
    {
      "Vista Sencilla (Ejecutiva)": capaEjecutiva,
      "Híbrido (Satélite + Calles)": capaHibrida,
      "Satélite Puro": capaSatelitePuro,
      "Mapa Vial Detallado (OSM)": capaOSMDetallado
    },
    null,
    { position: "topright", collapsed }
  ).addTo(instanciaMapa);
}

function crearControlMapaPicker({ mapElId, latInputId, lngInputId, estadoElId, limpiarBtnId }) {
  let mapInst = null;
  let markerInst = null;

  function actualizarPin(lat, lng, centrar = false, zoom = 16) {
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!mapInst) return;
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      if (markerInst) {
        mapInst.removeLayer(markerInst);
        markerInst = null;
      }
      return;
    }
    if (!markerInst) {
      markerInst = L.marker([latNum, lngNum], { draggable: true }).addTo(mapInst);
      markerInst.on("dragend", (ev) => {
        const p = ev.target.getLatLng();
        const iLat = document.getElementById(latInputId);
        const iLng = document.getElementById(lngInputId);
        if (iLat) iLat.value = p.lat.toFixed(6);
        if (iLng) iLng.value = p.lng.toFixed(6);
      });
    } else {
      markerInst.setLatLng([latNum, lngNum]);
    }
    if (centrar) mapInst.setView([latNum, lngNum], zoom);
  }

  function inicializar(latIni = null, lngIni = null, estadoGeo = "CARACAS") {
    if (!window.L) return;
    const cont = document.getElementById(mapElId);
    if (!cont) return;

    const estNorm = normalizarEstadoVE(estadoGeo);
    const [dLat, dLng] = VE_COORDENADAS_ESTADOS[estNorm] || [10.4806, -66.9036];
    const tiene =
      Number.isFinite(Number(latIni)) &&
      latIni !== null &&
      latIni !== "" &&
      Number.isFinite(Number(lngIni)) &&
      lngIni !== null &&
      lngIni !== "";

    if (!mapInst) {
      mapInst = L.map(mapElId, { maxZoom: 20 }).setView(tiene ? [Number(latIni), Number(lngIni)] : [dLat, dLng], tiene ? 16 : 12);
      agregarCapasBaseMapa(mapInst, { collapsed: true });

      mapInst.on("click", (e) => {
        const iLat = document.getElementById(latInputId);
        const iLng = document.getElementById(lngInputId);
        if (iLat) iLat.value = e.latlng.lat.toFixed(6);
        if (iLng) iLng.value = e.latlng.lng.toFixed(6);
        actualizarPin(e.latlng.lat, e.latlng.lng, false);
      });

      const onInputCoord = () => {
        const vLat = document.getElementById(latInputId)?.value;
        const vLng = document.getElementById(lngInputId)?.value;
        if (vLat !== "" && vLng !== "") actualizarPin(vLat, vLng, true, 16);
      };
      document.getElementById(latInputId)?.addEventListener("change", onInputCoord);
      document.getElementById(lngInputId)?.addEventListener("change", onInputCoord);

      if (estadoElId) {
        document.getElementById(estadoElId)?.addEventListener("change", (ev) => {
          const vLat = document.getElementById(latInputId)?.value;
          const vLng = document.getElementById(lngInputId)?.value;
          if (!vLat && !vLng) {
            const [sLat, sLng] = VE_COORDENADAS_ESTADOS[normalizarEstadoVE(ev.target.value)] || [10.4806, -66.9036];
            mapInst.setView([sLat, sLng], 10);
          }
        });
      }

      if (limpiarBtnId) {
        document.getElementById(limpiarBtnId)?.addEventListener("click", () => {
          const iLat = document.getElementById(latInputId);
          const iLng = document.getElementById(lngInputId);
          if (iLat) iLat.value = "";
          if (iLng) iLng.value = "";
          actualizarPin(NaN, NaN, false);
        });
      }
    }

    if (tiene) {
      actualizarPin(latIni, lngIni, true, 16);
    } else {
      actualizarPin(NaN, NaN, false);
      mapInst.setView([dLat, dLng], 10);
    }
    setTimeout(() => mapInst.invalidateSize(), 180);
  }

  return { inicializar, actualizarPin };
}

window.FVR_MAP_PICKER = crearControlMapaPicker;

function renderizarSelectContratistas(lista, seleccionadoId = "") {
  ["newObraContratista", "editObraContratista"].forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = seleccionadoId !== "" ? String(seleccionadoId) : sel.value;
    sel.innerHTML =
      `<option value="">Por asignar</option>` +
      (lista || [])
        .map((c) => {
          const rifTxt = c.rif ? ` (${escaparHtml(c.rif)})` : "";
          return `<option value="${escaparHtml(c.id)}">${escaparHtml(c.nombre)}${rifTxt}</option>`;
        })
        .join("");
    if (prev) sel.value = prev;
  });
}

function renderizarSelectInspectoras(lista, seleccionadoId = "") {
  ["newObraInspectora", "editObraInspectora"].forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = seleccionadoId !== "" ? String(seleccionadoId) : sel.value;
    sel.innerHTML =
      `<option value="">Sin gerencia / inspectora asignada</option>` +
      (lista || [])
        .map((i) => `<option value="${escaparHtml(i.id)}">${escaparHtml(i.nombre)}</option>`)
        .join("");
    if (prev) sel.value = prev;
  });
}

function renderizarSelectSupervisores(lista, seleccionadoId = "") {
  ["newObraSupervisor"].forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = seleccionadoId !== "" ? String(seleccionadoId) : sel.value;
    sel.innerHTML =
      `<option value="">— Selecciona Ingeniero Supervisor —</option>` +
      (lista || [])
        .map(
          (s) =>
            `<option value="${escaparHtml(s.id)}" data-nombre="${escaparHtml(formatearNombreSupervisorIng(s.nombre))}" data-tlf="${escaparHtml(s.telefono || "")}" data-profile="${escaparHtml(s.profile_id || "")}">${escaparHtml(formatearNombreSupervisorIng(s.nombre))}</option>`
        )
        .join("");
    if (prev) sel.value = prev;
  });
}

function actualizarSelectEtiquetas(selectId, incluirTodos = false) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const valPrev = sel.value;
  const opciones = [
    incluirTodos
      ? `<option value="">Todos los Semáforos / Etiquetas</option>`
      : `<option value="">— Selecciona una etiqueta —</option>`,
    `<option value="GRIS">GRIS — Sin etiqueta (Pendiente evaluación)</option>`,
    `<option value="ROJO">ROJA — Crítico / Daño severo</option>`,
    `<option value="AMARILLO">AMARILLA — Alerta / Daño moderado</option>`,
    `<option value="VERDE">VERDE — Habitable / Daño leve</option>`,
    `<option value="BLANCA">BLANCA — Certificado de Habitabilidad FVR (Culminada y entregada)</option>`
  ];
  sel.innerHTML = opciones.join("");
  if (valPrev && Array.from(sel.options).some((o) => o.value === valPrev)) {
    sel.value = valPrev;
  } else {
    sel.value = "";
  }
}

function separarMunicipioParroquia(texto) {
  const s = String(texto || "").trim();
  if (!s || s === "—") return { municipio: "", parroquia: "" };
  const partes = s.split("/");
  return {
    municipio: (partes[0] || "").trim(),
    parroquia: partes.slice(1).join("/").trim()
  };
}

function actualizarLabelsPorRol() {
  const rol = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
  const esContrataciones = rol === "UNIDAD_CONTRATACIONES" || rol === "DIRECTORA_CONTRATACIONES";
  const textoCulm = esContrataciones ? "Fecha de Culminación" : "Fecha de Culminación Contractual";

  const lblNewCulm = document.getElementById("newObraCulminacion")?.closest("div")?.querySelector("label");
  if (lblNewCulm) lblNewCulm.textContent = textoCulm;
  const lblEditCulm = document.querySelector('label[for="editObraCulminacion"]');
  if (lblEditCulm) lblEditCulm.textContent = textoCulm;

  const puedeSup = ROLES_ASIGNAR_SUPERVISOR.has(rol);

  const colSupNueva = document.getElementById("colSupervisorNuevaObra");
  const avisoSupNueva = document.getElementById("avisoSupNuevaSoloDG");
  const selNewSup = document.getElementById("newObraSupervisor");
  if (colSupNueva) colSupNueva.classList.toggle("oculto", !puedeSup);
  if (avisoSupNueva) avisoSupNueva.classList.toggle("oculto", puedeSup);
  if (selNewSup) {
    selNewSup.disabled = !puedeSup;
    selNewSup.required = false;
  }

  const esSupervisor = rol === "INGENIERO_SUPERVISOR";
  const btnUbiEdit = document.getElementById("btnToggleMapaEditObra");
  if (btnUbiEdit) {
    btnUbiEdit.textContent = esSupervisor
      ? "Agregar / Seleccionar Ubicación en Mapa (Obligatorio para Supervisor)"
      : "Agregar / Seleccionar Ubicación en Mapa (Opcional)";
  }
}

function poblarFiltroParroquiaPrincipal(mantenerValor = false) {
  const selEst = document.getElementById("filtroEstado");
  const selMun = document.getElementById("filtroMunicipio");
  const selPar = document.getElementById("filtroParroquia");
  if (!selPar) return;
  const prev = mantenerValor ? selPar.value : "";
  poblarSelectParroquiasVE(selPar, selEst?.value || "", selMun?.value || "", prev, {
    incluirTodos: true,
    valorTodos: "",
    etiquetaTodos: "Todas las Parroquias",
    etiquetaSinMunicipio: "Parroquia (elige un municipio)",
    deshabilitarSinMunicipio: true
  });
}

function poblarFiltroMunicipioPrincipal(mantenerValor = false) {
  const selEst = document.getElementById("filtroEstado");
  const selMun = document.getElementById("filtroMunicipio");
  if (!selMun) return;
  const prev = mantenerValor ? selMun.value : "";
  poblarSelectMunicipiosVE(selMun, selEst?.value || "", prev, {
    incluirTodos: true,
    valorTodos: "",
    etiquetaTodos: "Todos los Municipios",
    etiquetaSinEstado: "Municipio (elige un estado)",
    deshabilitarSinEstado: true
  });
  poblarFiltroParroquiaPrincipal(mantenerValor);
}

function inyectarEstiloBarraConMunicipio() {
  if (document.getElementById("estiloBarraFiltroMuniFVR")) return;
  const st = document.createElement("style");
  st.id = "estiloBarraFiltroMuniFVR";
  st.textContent = `
    body:not(.sin-sesion) .controles-barra {
      display: grid !important;
    }
    body.ocultar-barra-filtros .controles-barra,
    body:not(.sin-sesion).ocultar-barra-filtros .controles-barra,
    body.ocultar-barra-filtros #panelLogPublicoObra,
    body.ocultar-barra-filtros #bannerReporteEspecialObra,
    body.ocultar-barra-filtros #bandejaFlujoObrasFVR,
    body.ocultar-barra-filtros #avisoAlcanceRol {
      display: none !important;
    }
    .controles-barra.con-filtro-municipio {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .controles-barra.con-filtro-municipio #selectorObra {
      grid-column: 1 / -1;
    }
    .controles-barra.con-filtro-municipio #btnLimpiarFiltrosBarra {
      justify-self: start;
      padding: 6px 11px;
      font-size: 0.78rem;
    }
    @media (max-width: 900px) {
      .controles-barra.con-filtro-municipio {
        grid-template-columns: 1fr 1fr !important;
        gap: 8px;
        padding: 10px 12px;
      }
      .controles-barra.con-filtro-municipio #filtroTexto,
      .controles-barra.con-filtro-municipio #selectorObra,
      .controles-barra.con-filtro-municipio #btnLimpiarFiltrosBarra {
        grid-column: 1 / -1;
      }
      .controles-barra.con-filtro-municipio #btnLimpiarFiltrosBarra {
        width: 100%;
      }
      .controles-barra.con-filtro-municipio select,
      .controles-barra.con-filtro-municipio input {
        font-size: 0.82rem;
        padding: 7px 8px;
      }
    }
    .menu-cat-titulo-fvr {
      grid-column: 1 / -1;
      width: 100%;
      flex-basis: 100%;
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.9px;
      color: #fde68a;
      padding: 7px 4px 3px;
      margin-top: 6px;
      border-top: 1px solid rgba(255, 255, 255, 0.18);
    }
    .menu-cat-titulo-fvr:first-of-type {
      border-top: none;
      margin-top: 0;
    }
    .bandeja-flujo-fvr {
      width: calc(100% - 24px);
      max-width: 1356px;
      margin: 10px auto 0;
      padding: 12px 14px;
      border-radius: 10px;
      background: var(--superficie, #ffffff);
      border: 1px solid var(--borde, #cbd5e1);
      border-left: 5px solid #d4a017;
      box-shadow: 0 3px 12px rgba(15, 44, 89, 0.08);
      font-size: 0.82rem;
    }
    .bandeja-flujo-fvr.modo-sup {
      border-left-color: #16a34a;
      background: #f0fdf4;
    }
    .bandeja-flujo-fvr table {
      margin-top: 8px;
      font-size: 0.79rem;
    }
    /* Botón unificado "Fichas": ocultar botones legados individuales sin modificar index.html */
    #btnVistaEjecutiva,
    #btnVistaTecnica,
    #btnVistaEntregaPresidencial {
      display: none !important;
    }
    .fvr-ficha-tab-activa {
      background: #0f2c59 !important;
      color: #ffffff !important;
      border-color: #0f2c59 !important;
      font-weight: 800 !important;
      cursor: default !important;
    }
    .fvr-ficha-tab-activa.entrega {
      background: #b45309 !important;
      border-color: #b45309 !important;
    }
    @media print {
      .bandeja-flujo-fvr { display: none !important; }
    }

    /* =========================================================================
       TEMA EJECUTIVO LIMPIO DEL SISTEMA (NO ALTERA LAS 3 FICHAS NI SUS PDFs)
       ========================================================================= */
    body {
      background-color: #f4f6f9 !important;
      font-family: "Inter", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      -webkit-font-smoothing: antialiased;
    }

    /* Barra superior limpia estilo maqueta */
    header.topbar {
      width: 100% !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
      background: #ffffff !important;
      background-image: none !important;
      color: #0f172a !important;
      border-bottom: 1px solid #e2e8f0 !important;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04) !important;
      min-height: 58px !important;
      padding: 8px 18px !important;
      position: sticky !important;
      top: 0 !important;
      z-index: 1200 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: flex-start !important;
      flex-wrap: nowrap !important;
      gap: 10px !important;
    }
    header.topbar h1,
    header.topbar #topTitulo,
    header.topbar .topbar-titulo,
    header.topbar .brand-text h1 {
      color: #0f2c59 !important;
      font-weight: 800 !important;
      text-shadow: none !important;
    }
    header.topbar p,
    header.topbar small,
    header.topbar .topbar-sub,
    header.topbar .brand-text small,
    header.topbar .brand-text span {
      color: #64748b !important;
      text-shadow: none !important;
    }
    header.topbar .fvr-topbar-sep {
      width: 1px;
      height: 24px;
      background: #e2e8f0;
      display: inline-block;
      margin: 0 2px;
      flex-shrink: 0;
    }
    header.topbar .fvr-topbar-seccion {
      font-size: 0.9rem;
      font-weight: 600;
      color: #334155;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 240px;
    }
    header.topbar > div,
    header.topbar > .brand {
      flex: 0 0 auto !important;
      margin-right: 0 !important;
    }
    header.topbar #estadoConexion {
      margin-left: auto !important;
      min-width: 0 !important;
      max-width: 290px !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      background: #f8fafc !important;
      color: #334155 !important;
      border: 1px solid #e2e8f0 !important;
      border-radius: 999px !important;
      padding: 5px 12px !important;
      font-size: 0.77rem !important;
      font-weight: 600 !important;
      white-space: nowrap;
      box-shadow: none !important;
    }
    @media (max-width: 720px) {
      header.topbar .fvr-topbar-sep,
      header.topbar .fvr-topbar-seccion {
        display: none !important;
      }
    }

    /* Botón hamburguesa limpio a la izquierda */
    #btnToggleMenuHeader.btn-menu-desplegable {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 6px !important;
      min-width: 38px !important;
      height: 38px !important;
      padding: 0 10px !important;
      border-radius: 10px !important;
      background: #f1f5f9 !important;
      color: #0f172a !important;
      border: 1px solid #e2e8f0 !important;
      font-weight: 700 !important;
      font-size: 0.82rem !important;
      box-shadow: none !important;
      flex-shrink: 0 !important;
      order: -10 !important;
      transition: background 0.14s ease, border-color 0.14s ease !important;
    }
    #btnToggleMenuHeader.btn-menu-desplegable:hover,
    #btnToggleMenuHeader.btn-menu-desplegable.abierto {
      background: #e2e8f0 !important;
      border-color: #cbd5e1 !important;
      color: #0f2c59 !important;
    }
    #btnToggleMenuHeader .menu-contador {
      background: #0f2c59 !important;
      color: #ffffff !important;
      border-radius: 999px !important;
      font-size: 0.68rem !important;
      padding: 1px 6px !important;
    }

    /* Fondo semitransparente detrás del sidebar abierto */
    #fvrSidebarBackdrop {
      position: fixed;
      inset: 0;
      top: 58px;
      background: rgba(15, 23, 42, 0.24);
      backdrop-filter: blur(1px);
      z-index: 1185;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.16s ease;
    }
    #fvrSidebarBackdrop.visible {
      opacity: 1;
      pointer-events: auto;
    }

    /* Menú lateral izquierdo de 1 columna (móvil y escritorio, sin recortes) */
    body:not(.sin-sesion) header.topbar #barraBotonesHeader:not(.menu-abierto) {
      display: none !important;
    }
    body:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto {
      display: flex !important;
      flex-direction: column !important;
      flex-wrap: nowrap !important;
      align-items: stretch !important;
      justify-content: flex-start !important;
      position: fixed !important;
      top: 58px !important;
      left: 0 !important;
      right: auto !important;
      bottom: 0 !important;
      width: min(296px, 84vw) !important;
      max-width: 84vw !important;
      height: calc(100vh - 58px) !important;
      height: calc(100dvh - 58px) !important;
      max-height: calc(100dvh - 58px) !important;
      background: #ffffff !important;
      background-image: none !important;
      border: none !important;
      border-right: 1px solid #e2e8f0 !important;
      border-radius: 0 !important;
      box-shadow: 10px 0 32px rgba(15, 23, 42, 0.14) !important;
      padding: 10px 10px calc(36px + env(safe-area-inset-bottom, 22px)) !important;
      gap: 3px !important;
      overflow-x: hidden !important;
      overflow-y: auto !important;
      -webkit-overflow-scrolling: touch !important;
      overscroll-behavior: contain !important;
      z-index: 1190 !important;
      margin: 0 !important;
      box-sizing: border-box !important;
    }
    body:not(.sin-sesion) header.topbar #barraBotonesHeader .menu-cat-titulo-fvr {
      display: block !important;
      flex: 0 0 auto !important;
      width: 100% !important;
      font-size: 0.67rem !important;
      font-weight: 800 !important;
      text-transform: uppercase !important;
      letter-spacing: 0.85px !important;
      color: #64748b !important;
      padding: 13px 12px 5px !important;
      margin: 6px 0 2px !important;
      border-top: 1px solid #e2e8f0 !important;
      background: transparent !important;
      box-sizing: border-box !important;
    }
    body:not(.sin-sesion) header.topbar #barraBotonesHeader .menu-cat-titulo-fvr.primera-cat {
      display: block !important;
      border-top: none !important;
      padding: 6px 12px 4px !important;
      margin-top: 0 !important;
    }
    body:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button {
      display: flex !important;
      flex: 0 0 auto !important;
      align-items: center !important;
      justify-content: flex-start !important;
      gap: 11px !important;
      width: 100% !important;
      min-height: 41px !important;
      padding: 9px 12px !important;
      margin: 0 !important;
      border: none !important;
      outline: none !important;
      border-radius: 9px !important;
      background: transparent !important;
      background-image: none !important;
      color: #1e293b !important;
      font-size: 0.87rem !important;
      font-weight: 500 !important;
      text-align: left !important;
      box-shadow: none !important;
      white-space: normal !important;
      overflow: visible !important;
      text-overflow: clip !important;
      line-height: 1.24 !important;
      cursor: pointer !important;
      box-sizing: border-box !important;
      transition: background 0.13s ease, color 0.13s ease !important;
    }
    /* Respetar estrictamente permisos de usuario/rol y elementos ocultos */
    body:not(.sin-sesion) header.topbar #barraBotonesHeader > button.oculto,
    body:not(.sin-sesion) header.topbar #barraBotonesHeader > button.fvr-perm-oculto,
    body:not(.sin-sesion) header.topbar #barraBotonesHeader > button[style*="display: none"],
    body:not(.sin-sesion) header.topbar #barraBotonesHeader > button[style*="display:none"] {
      display: none !important;
    }
    body:not(.sin-sesion) header.topbar #barraBotonesHeader > button::before,
    body:not(.sin-sesion) header.topbar #barraBotonesHeader > button::after {
      content: none !important;
      display: none !important;
    }
    body:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button:hover {
      background: #f1f5f9 !important;
      color: #0f2c59 !important;
      border: none !important;
      box-shadow: none !important;
    }
    body:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button.activo {
      background: #eff6ff !important;
      color: #0f2c59 !important;
      font-weight: 700 !important;
      border: none !important;
      border-left: 3.5px solid #0f2c59 !important;
      border-radius: 4px 10px 10px 4px !important;
      padding-left: 9.5px !important;
      outline: none !important;
      box-shadow: none !important;
    }
    #barraBotonesHeader > button .fvr-nav-ico {
      width: 17px;
      height: 17px;
      flex-shrink: 0;
      color: #64748b;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    #barraBotonesHeader > button.activo .fvr-nav-ico,
    #barraBotonesHeader > button:hover .fvr-nav-ico {
      color: #0f2c59;
    }
    #barraBotonesHeader > button .asig-badge-cnt,
    #barraBotonesHeader > button .ln-badge-cnt,
    #barraBotonesHeader > button span[class*="badge"],
    #barraBotonesHeader > button span[class*="cnt"] {
      margin-left: auto !important;
      background: #e2e8f0 !important;
      color: #334155 !important;
      border-radius: 999px !important;
      min-width: 22px !important;
      height: 22px !important;
      padding: 0 7px !important;
      font-size: 0.72rem !important;
      font-weight: 700 !important;
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
    }
    /* Control Multivista limpio al pie del sidebar */
    #barraBotonesHeader #barraControlMultivista {
      order: 999 !important;
      flex: 0 0 auto !important;
      margin-top: 14px !important;
      margin-bottom: 12px !important;
      padding: 10px !important;
      border-radius: 10px !important;
      background: #f8fafc !important;
      border: 1px solid #e2e8f0 !important;
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 6px !important;
    }
    #barraBotonesHeader #barraControlMultivista .btn-multivista-toggle {
      background: #ffffff !important;
      color: #334155 !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 8px !important;
      font-size: 0.76rem !important;
      font-weight: 600 !important;
      padding: 6px 10px !important;
      justify-content: center !important;
    }
    #barraBotonesHeader #barraControlMultivista .btn-multivista-toggle.activa {
      background: #eff6ff !important;
      color: #0f2c59 !important;
      border-color: #93c5fd !important;
    }
    #barraBotonesHeader #barraControlMultivista .mv-estado-txt {
      color: #64748b !important;
      font-size: 0.71rem !important;
      text-align: center !important;
    }
    #barraBotonesHeader #barraControlMultivista .btn-solo-inicio-menu {
      background: #ffffff !important;
      color: #0f2c59 !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 7px !important;
      font-size: 0.75rem !important;
      padding: 5px 8px !important;
    }
    /* Ocultar Imprimir global, Personalizar (suspendido temporalmente) y botones legados del menú */
    body:not(.sin-sesion) header.topbar #barraBotonesHeader #btnImprimir,
    body:not(.sin-sesion) header.topbar #barraBotonesHeader #btnTogglePersonalizar,
    body:not(.sin-sesion) header.topbar #barraBotonesHeader #btnVistaEjecutiva,
    body:not(.sin-sesion) header.topbar #barraBotonesHeader #btnVistaTecnica,
    body:not(.sin-sesion) header.topbar #barraBotonesHeader #btnVistaEntregaPresidencial,
    #btnTogglePersonalizar,
    #panelPersonalizar {
      display: none !important;
    }

    /* Barra de filtros compacta en 1 sola fila + cajón desplegable + píldoras activas */
    .controles-barra.fvr-filtros-compactos {
      display: flex !important;
      flex-direction: column !important;
      gap: 8px !important;
      background: #ffffff !important;
      border: 1px solid #e2e8f0 !important;
      border-radius: 12px !important;
      padding: 10px 14px !important;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04) !important;
    }
    .fvr-filtros-fila-principal {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      flex-wrap: nowrap;
    }
    .fvr-filtros-fila-principal #selectorObra {
      flex: 1.55;
      min-width: 240px;
      font-weight: 500;
      font-size: 0.80rem;
      color: #1e293b;
      background-color: #f8fafc;
    }
    .fvr-filtros-fila-principal #filtroTexto {
      flex: 1;
      min-width: 180px;
    }
    .btn-toggle-filtros-fvr {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 13px !important;
      border-radius: 8px !important;
      border: 1px solid #cbd5e1 !important;
      background: #ffffff !important;
      color: #1e293b !important;
      font-size: 0.81rem !important;
      font-weight: 600 !important;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease;
    }
    .btn-toggle-filtros-fvr:hover,
    .btn-toggle-filtros-fvr.abierto {
      background: #f8fafc !important;
      border-color: #0f2c59 !important;
      color: #0f2c59 !important;
    }
    .fvr-filtros-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: #0f2c59;
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 800;
    }
    .fvr-drawer-filtros {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid #f1f5f9;
    }
    .fvr-drawer-filtros.oculto {
      display: none !important;
    }
    .fvr-chips-filtros {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .fvr-chips-filtros.oculto {
      display: none !important;
    }
    .fvr-filtro-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border-radius: 999px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #1e3a8a;
      font-size: 0.73rem;
      font-weight: 600;
    }
    .fvr-filtro-chip button {
      border: none !important;
      background: transparent !important;
      color: #1e3a8a !important;
      padding: 0 2px !important;
      font-size: 0.85rem !important;
      line-height: 1;
      cursor: pointer;
      box-shadow: none !important;
    }
    .fvr-filtro-chip button:hover {
      color: #dc2626 !important;
    }
    @media (max-width: 900px) {
      .fvr-filtros-fila-principal {
        flex-wrap: wrap;
      }
      .fvr-filtros-fila-principal #selectorObra {
        flex: 1 1 100%;
      }
      .fvr-filtros-fila-principal #filtroTexto {
        flex: 1 1 160px;
      }
      .fvr-drawer-filtros {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 560px) {
      .fvr-drawer-filtros {
        grid-template-columns: 1fr;
      }
    }

    /* Tarjetas del sistema limpias (sin afectar las 3 fichas ni sus láminas) */
    main .card,
    #contenedorModulosExtra .card,
    #seccionMapa,
    #panelResumenMapaInicio {
      background: #ffffff;
      border: 1px solid #e2e8f0 !important;
      border-top-width: 1px !important;
      border-radius: 12px !important;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04) !important;
    }
    #panelResumenMapaInicio .kpi-box,
    #contenedorModulosExtra .kpi-box {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-top-width: 2.5px;
      border-radius: 10px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
      font-variant-numeric: tabular-nums;
    }

    /* Inputs y selects limpios fuera de las fichas */
    .controles-barra select,
    .controles-barra input,
    #contenedorModulosExtra select,
    #contenedorModulosExtra input[type="text"],
    #contenedorModulosExtra input[type="search"],
    #contenedorModulosExtra input[type="number"],
    #contenedorModulosExtra input[type="date"],
    #contenedorModulosExtra input[type="email"],
    #contenedorModulosExtra textarea {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      transition: border-color 0.14s ease, box-shadow 0.14s ease;
    }
    .controles-barra select:focus,
    .controles-barra input:focus,
    #contenedorModulosExtra select:focus,
    #contenedorModulosExtra input:focus,
    #contenedorModulosExtra textarea:focus {
      outline: none;
      border-color: #0f2c59;
      box-shadow: 0 0 0 3px rgba(15, 44, 89, 0.10);
    }

    /* Tablas más aireadas en paneles del sistema (excluyendo tablas internas de fichas) */
    #panelResumenMapaInicio table,
    #contenedorModulosExtra > section:not(#panelFichaEntregaFVR) table {
      border-collapse: collapse;
    }
    #panelResumenMapaInicio table th,
    #contenedorModulosExtra > section:not(#panelFichaEntregaFVR) table th {
      background: #f8fafc !important;
      color: #475569 !important;
      font-size: 0.72rem !important;
      font-weight: 700 !important;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      border-bottom: 1.5px solid #e2e8f0 !important;
      border-left: none !important;
      border-right: none !important;
      padding: 9px 11px !important;
    }
    #panelResumenMapaInicio table td,
    #contenedorModulosExtra > section:not(#panelFichaEntregaFVR) table td {
      border-bottom: 1px solid #f1f5f9 !important;
      border-left: none !important;
      border-right: none !important;
      padding: 9px 11px !important;
    }
    #panelResumenMapaInicio table tbody tr:hover,
    #contenedorModulosExtra > section:not(#panelFichaEntregaFVR) table tbody tr:hover {
      background: #f8fafc;
    }

    /* Botones secundarios uniformes y sobrios */
    button.secundario {
      background: #ffffff !important;
      color: #1e293b !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 8px !important;
      font-weight: 600 !important;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    button.secundario:hover:not(:disabled) {
      background: #f8fafc !important;
      border-color: #94a3b8 !important;
      color: #0f2c59 !important;
    }

    /* Control segmentado unificado para el selector de Fichas (solo barra no-print) */
    .fvr-ficha-seg {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 9px;
      background: #e2e8f0;
      border: 1px solid #cbd5e1;
    }
    .fvr-ficha-seg-btn {
      border: none !important;
      background: transparent !important;
      color: #475569 !important;
      padding: 5px 11px !important;
      border-radius: 7px !important;
      font-size: 0.76rem !important;
      font-weight: 600 !important;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: none !important;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .fvr-ficha-seg-btn:hover:not(:disabled) {
      color: #0f2c59 !important;
      background: rgba(255, 255, 255, 0.55) !important;
    }
    .fvr-ficha-seg-btn.activa {
      background: #ffffff !important;
      color: #0f2c59 !important;
      font-weight: 800 !important;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12) !important;
      cursor: default !important;
    }

    /* Botones neutros + primario único en las barras no-print de las Fichas */
    .fvr-tb-btn-neutro {
      display: inline-flex !important;
      align-items: center !important;
      gap: 7px !important;
      background: #ffffff !important;
      color: #1e293b !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 9px !important;
      padding: 7px 13px !important;
      font-size: 0.8rem !important;
      font-weight: 600 !important;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03) !important;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .fvr-tb-btn-neutro:hover {
      background: #f8fafc !important;
      border-color: #94a3b8 !important;
      color: #0f2c59 !important;
    }
    .fvr-tb-btn-neutro.activo {
      background: #eff6ff !important;
      border-color: #0f2c59 !important;
      color: #0f2c59 !important;
    }
    .fvr-tb-btn-primario {
      display: inline-flex !important;
      align-items: center !important;
      gap: 7px !important;
      background: #0f2c59 !important;
      color: #ffffff !important;
      border: 1px solid #0f2c59 !important;
      border-radius: 9px !important;
      padding: 7px 15px !important;
      font-size: 0.8rem !important;
      font-weight: 700 !important;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 1px 2px rgba(15, 44, 89, 0.18) !important;
      transition: background 0.14s ease;
    }
    .fvr-tb-btn-neutro svg,
    .fvr-tb-btn-primario svg {
      width: 15px;
      height: 15px;
      flex-shrink: 0;
    }
    .fvr-selector-resaltado {
      border-color: #0f2c59 !important;
      box-shadow: 0 0 0 3px rgba(15, 44, 89, 0.22) !important;
    }
    .fvr-tb-btn-primario:hover {
      background: #163b75 !important;
    }

    /* Popover limpio para Configurar vista en Ficha Ejecutiva (no-print) */
    .fvr-popover-wrap {
      position: relative;
      display: inline-block;
    }
    .fvr-popover-panel {
      position: absolute;
      right: 0;
      top: calc(100% + 6px);
      z-index: 950;
      width: 245px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px 12px;
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .fvr-popover-panel.oculto {
      display: none !important;
    }
    .fvr-popover-panel label {
      display: flex !important;
      align-items: center;
      gap: 9px;
      margin: 0 !important;
      padding: 6px 8px;
      border-radius: 7px;
      font-size: 0.80rem !important;
      font-weight: 500 !important;
      color: #1e293b !important;
      cursor: pointer;
      line-height: 1.25;
    }
    .fvr-popover-panel label:hover {
      background: #f8fafc;
    }
    .fvr-popover-panel input[type="checkbox"] {
      width: 15px;
      height: 15px;
      margin: 0;
      accent-color: #0f2c59;
    }
    /* =========================================================================
       SELECTOR DE OBRA DELICADO (REEMPLAZA EL DIÁLOGO NATIVO GIGANTE DE ANDROID)
       Sincronizado 1:1 con el <select id="selectorObra"> oculto.
       ========================================================================= */
    .fvr-sel-obra-nativo {
      position: absolute !important;
      width: 1px !important;
      height: 1px !important;
      padding: 0 !important;
      margin: -1px !important;
      overflow: hidden !important;
      clip: rect(0, 0, 0, 0) !important;
      white-space: nowrap !important;
      border: 0 !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }
    .fvr-sel-obra-wrap {
      position: relative;
      flex: 1.55;
      min-width: 240px;
      max-width: 100%;
    }
    button.fvr-sel-obra-btn {
      width: 100% !important;
      min-height: 38px !important;
      padding: 7px 11px !important;
      border-radius: 9px !important;
      border: 1px solid #cbd5e1 !important;
      background: #f8fafc !important;
      color: #1e293b !important;
      font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif !important;
      font-size: 0.80rem !important;
      font-weight: 400 !important;
      line-height: 1.28 !important;
      text-align: left !important;
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
      cursor: pointer !important;
      box-shadow: none !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      transition: border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease !important;
    }
    button.fvr-sel-obra-btn:hover {
      background: #ffffff !important;
      border-color: #94a3b8 !important;
      transform: none !important;
      box-shadow: none !important;
    }
    button.fvr-sel-obra-btn.abierto,
    button.fvr-sel-obra-btn:focus {
      outline: none !important;
      background: #ffffff !important;
      border-color: #0f2c59 !important;
      box-shadow: 0 0 0 2.5px rgba(15, 44, 89, 0.10) !important;
    }
    .fvr-sel-obra-btn-txt {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
      overflow: hidden;
    }
    .fvr-sel-obra-placeholder {
      color: #64748b;
      font-weight: 400;
      font-size: 0.79rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fvr-sel-obra-code-pill {
      flex-shrink: 0;
      font-size: 0.67rem;
      font-weight: 600;
      letter-spacing: 0.25px;
      color: #0f2c59;
      background: #e8f0fe;
      border: 1px solid #d0e1fd;
      padding: 1.5px 6px;
      border-radius: 5px;
      line-height: 1.25;
      font-variant-numeric: tabular-nums;
    }
    .fvr-sel-obra-btn-nom {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 0.80rem;
      font-weight: 500;
      color: #0f172a;
    }
    .fvr-sel-obra-btn-est {
      flex-shrink: 0;
      font-size: 0.70rem;
      font-weight: 400;
      color: #64748b;
      white-space: nowrap;
    }
    .fvr-sel-obra-chev {
      flex-shrink: 0;
      width: 15px;
      height: 15px;
      color: #64748b;
      transition: transform 0.16s ease;
    }
    button.fvr-sel-obra-btn.abierto .fvr-sel-obra-chev {
      transform: rotate(180deg);
      color: #0f2c59;
    }
    .fvr-sel-obra-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(7, 21, 43, 0.46);
      backdrop-filter: blur(1.5px);
      z-index: 2640;
    }
    .fvr-sel-obra-backdrop.oculto {
      display: none !important;
    }
    .fvr-sel-obra-panel {
      position: absolute;
      left: 0;
      right: 0;
      top: calc(100% + 5px);
      z-index: 1250;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.16);
      display: flex;
      flex-direction: column;
      max-height: 360px;
      overflow: hidden;
      font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif;
    }
    .fvr-sel-obra-panel.oculto {
      display: none !important;
    }
    .fvr-sel-obra-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px 6px;
      border-bottom: 1px solid #f1f5f9;
      background: #ffffff;
      flex-shrink: 0;
    }
    .fvr-sel-obra-hdr strong {
      font-size: 0.77rem;
      font-weight: 600;
      color: #0f2c59;
      letter-spacing: 0.1px;
    }
    .fvr-sel-obra-hdr small {
      font-size: 0.70rem;
      font-weight: 400;
      color: #64748b;
      margin-left: 5px;
    }
    button.fvr-sel-obra-close {
      background: #f1f5f9 !important;
      color: #475569 !important;
      border: none !important;
      border-radius: 999px !important;
      width: 26px !important;
      height: 26px !important;
      min-width: 26px !important;
      padding: 0 !important;
      font-size: 0.80rem !important;
      line-height: 1 !important;
      cursor: pointer !important;
      box-shadow: none !important;
    }
    button.fvr-sel-obra-close:hover {
      background: #e2e8f0 !important;
      color: #0f172a !important;
      transform: none !important;
    }
    .fvr-sel-obra-search-wrap {
      padding: 7px 10px;
      border-bottom: 1px solid #f1f5f9;
      background: #f8fafc;
      flex-shrink: 0;
    }
    .fvr-sel-obra-search {
      width: 100% !important;
      padding: 6px 10px !important;
      font-size: 0.77rem !important;
      font-weight: 400 !important;
      border: 1px solid #dbe3ee !important;
      border-radius: 8px !important;
      background: #ffffff !important;
      color: #0f172a !important;
      font-family: inherit !important;
      box-sizing: border-box !important;
    }
    .fvr-sel-obra-search:focus {
      outline: none !important;
      border-color: #0f2c59 !important;
      box-shadow: 0 0 0 2px rgba(15, 44, 89, 0.08) !important;
    }
    .fvr-sel-obra-list {
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      padding: 4px 0;
      flex: 1 1 auto;
      min-height: 0;
    }
    button.fvr-sel-obra-opt {
      width: 100% !important;
      background: transparent !important;
      color: #1e293b !important;
      border: none !important;
      border-bottom: 1px solid #f1f5f9 !important;
      border-radius: 0 !important;
      padding: 8px 12px !important;
      text-align: left !important;
      display: flex !important;
      align-items: flex-start !important;
      justify-content: space-between !important;
      gap: 8px !important;
      cursor: pointer !important;
      box-shadow: none !important;
      white-space: normal !important;
      font-family: inherit !important;
      transition: background 0.12s ease !important;
    }
    button.fvr-sel-obra-opt:last-child {
      border-bottom: none !important;
    }
    button.fvr-sel-obra-opt:hover {
      background: #f8fafc !important;
      transform: none !important;
      box-shadow: none !important;
    }
    button.fvr-sel-obra-opt.activa {
      background: #f0f6ff !important;
    }
    .fvr-sel-obra-opt-body {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .fvr-sel-obra-opt-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .fvr-sel-obra-opt-code {
      font-size: 0.65rem;
      font-weight: 600;
      color: #0f2c59;
      background: #e8f0fe;
      padding: 1px 5.5px;
      border-radius: 4px;
      letter-spacing: 0.2px;
      font-variant-numeric: tabular-nums;
    }
    .fvr-sel-obra-opt-est {
      font-size: 0.66rem;
      font-weight: 400;
      color: #64748b;
    }
    .fvr-sel-obra-opt-tit {
      font-size: 0.78rem;
      font-weight: 400;
      color: #1e293b;
      line-height: 1.32;
      word-break: break-word;
    }
    button.fvr-sel-obra-opt.activa .fvr-sel-obra-opt-tit {
      font-weight: 600;
      color: #0f2c59;
    }
    .fvr-sel-obra-opt-dir {
      font-size: 0.69rem;
      font-weight: 400;
      color: #64748b;
      line-height: 1.25;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fvr-sel-obra-opt-check {
      flex-shrink: 0;
      width: 17px;
      height: 17px;
      border-radius: 50%;
      border: 1.5px solid #cbd5e1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 3px;
      color: #ffffff;
      font-size: 0.65rem;
      font-weight: 700;
      background: #ffffff;
    }
    button.fvr-sel-obra-opt.activa .fvr-sel-obra-opt-check {
      background: #0f2c59;
      border-color: #0f2c59;
    }
    .fvr-sel-obra-vacio {
      padding: 18px 12px;
      text-align: center;
      font-size: 0.76rem;
      font-weight: 400;
      color: #64748b;
    }

    /* Fondo translúcido compartido para el popover Configurar vista en móvil */
    .fvr-popover-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(7, 21, 43, 0.44);
      backdrop-filter: blur(1.5px);
      z-index: 2650;
    }
    .fvr-popover-backdrop.oculto {
      display: none !important;
    }
    .fvr-popover-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 6px;
      border-bottom: 1px solid #f1f5f9;
    }
    .fvr-popover-hdr strong {
      font-size: 0.70rem;
      font-weight: 600;
      color: #475569;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    /* =========================================================================
       SELECTORES DELICADOS UNIVERSALES (FILTROS, BLOQUES Y MODOS)
       Misma línea visual fina que #fvrSelectorObraBtn, con portal body sin cortes.
       ========================================================================= */
    body select.fvr-sel-obra-nativo,
    body .card select.fvr-sel-obra-nativo,
    body .controles-barra select.fvr-sel-obra-nativo,
    body .fm-toolbar select.fvr-sel-obra-nativo,
    body .fe-builder-bar select.fvr-sel-obra-nativo,
    body #contenedorModulosExtra select.fvr-sel-obra-nativo,
    body .fm-modal-card select.fvr-sel-obra-nativo {
      position: absolute !important;
      width: 1px !important;
      height: 1px !important;
      min-width: 0 !important;
      max-width: 1px !important;
      padding: 0 !important;
      margin: -1px !important;
      overflow: hidden !important;
      clip: rect(0, 0, 0, 0) !important;
      white-space: nowrap !important;
      border: 0 !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }

    .fvr-sel-del-wrap {
      position: relative;
      display: block;
      width: 100%;
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
      font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif;
    }
    .fvr-sel-del-wrap.inline {
      display: inline-block;
      width: auto;
      flex: 0 1 auto;
      min-width: 132px;
      max-width: 265px;
    }
    .fvr-sel-del-wrap.compact {
      min-width: 120px;
      max-width: 250px;
    }
    .fvr-sel-del-wrap.oculto {
      display: none !important;
    }

    button.fvr-sel-del-btn {
      width: 100% !important;
      min-height: 36px !important;
      padding: 6.5px 10px !important;
      border-radius: 9px !important;
      border: 1px solid #cbd5e1 !important;
      background: #f8fafc !important;
      color: #1e293b !important;
      font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif !important;
      font-size: 0.78rem !important;
      font-weight: 400 !important;
      line-height: 1.24 !important;
      text-align: left !important;
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 7px !important;
      cursor: pointer !important;
      box-shadow: none !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
      transition: border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease !important;
    }
    .fvr-sel-del-wrap.compact button.fvr-sel-del-btn {
      min-height: 32px !important;
      padding: 5px 9px !important;
      font-size: 0.75rem !important;
      border-radius: 8px !important;
    }
    button.fvr-sel-del-btn:hover:not(:disabled) {
      background: #ffffff !important;
      border-color: #94a3b8 !important;
      transform: none !important;
      box-shadow: none !important;
    }
    button.fvr-sel-del-btn.abierto,
    button.fvr-sel-del-btn:focus {
      outline: none !important;
      background: #ffffff !important;
      border-color: #0f2c59 !important;
      box-shadow: 0 0 0 2.5px rgba(15, 44, 89, 0.10) !important;
    }
    button.fvr-sel-del-btn:disabled {
      opacity: 0.62 !important;
      cursor: not-allowed !important;
      background: #f1f5f9 !important;
    }
    .fvr-sel-del-btn-txt {
      flex: 1 1 auto;
      min-width: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      overflow: hidden;
    }
    .fvr-sel-del-btn-lbl {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
      color: #0f172a;
    }
    .fvr-sel-del-btn-lbl.placeholder {
      font-weight: 400;
      color: #64748b;
    }
    .fvr-sel-del-btn-sub {
      flex-shrink: 0;
      font-size: 0.68rem;
      font-weight: 400;
      color: #64748b;
      white-space: nowrap;
    }
    .fvr-sel-del-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      display: inline-block;
      flex-shrink: 0;
      box-sizing: border-box;
    }
    .fvr-sel-del-chev {
      flex-shrink: 0;
      width: 14px;
      height: 14px;
      color: #64748b;
      transition: transform 0.15s ease;
    }
    button.fvr-sel-del-btn.abierto .fvr-sel-del-chev {
      transform: rotate(180deg);
      color: #0f2c59;
    }

    /* Portal flotante compartido (adjunto a body, jamás recortado por overflow:hidden) */
    .fvr-sel-del-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(7, 21, 43, 0.44);
      backdrop-filter: blur(1.5px);
      z-index: 2660;
    }
    .fvr-sel-del-backdrop.oculto {
      display: none !important;
    }
    .fvr-sel-del-panel {
      position: fixed;
      z-index: 2665;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.18);
      display: flex;
      flex-direction: column;
      min-width: 215px;
      max-width: min(350px, calc(100vw - 20px));
      max-height: 330px;
      overflow: hidden;
      font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif;
      color-scheme: light;
    }
    .fvr-sel-del-panel.oculto {
      display: none !important;
    }
    .fvr-sel-del-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px 6px;
      border-bottom: 1px solid #f1f5f9;
      background: #ffffff;
      flex-shrink: 0;
    }
    .fvr-sel-del-hdr strong {
      font-size: 0.74rem;
      font-weight: 600;
      color: #0f2c59;
      letter-spacing: 0.1px;
    }
    .fvr-sel-del-hdr small {
      font-size: 0.67rem;
      font-weight: 400;
      color: #64748b;
      margin-left: 5px;
    }
    .fvr-sel-del-search-wrap {
      padding: 6px 10px;
      border-bottom: 1px solid #f1f5f9;
      background: #f8fafc;
      flex-shrink: 0;
    }
    .fvr-sel-del-search-wrap.oculto {
      display: none !important;
    }
    .fvr-sel-del-list {
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      padding: 4px 0;
      flex: 1 1 auto;
      min-height: 0;
    }
    button.fvr-sel-del-opt {
      width: 100% !important;
      background: transparent !important;
      color: #1e293b !important;
      border: none !important;
      border-bottom: 1px solid #f1f5f9 !important;
      border-radius: 0 !important;
      padding: 8px 12px !important;
      text-align: left !important;
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
      cursor: pointer !important;
      box-shadow: none !important;
      white-space: normal !important;
      font-family: inherit !important;
      transition: background 0.12s ease !important;
    }
    button.fvr-sel-del-opt:last-child {
      border-bottom: none !important;
    }
    button.fvr-sel-del-opt:hover:not(:disabled) {
      background: #f8fafc !important;
      transform: none !important;
      box-shadow: none !important;
    }
    button.fvr-sel-del-opt.activa {
      background: #f0f6ff !important;
    }
    button.fvr-sel-del-opt:disabled {
      opacity: 0.48 !important;
      cursor: not-allowed !important;
    }
    .fvr-sel-del-opt-left {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .fvr-sel-del-opt-body {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1.5px;
    }
    .fvr-sel-del-opt-tit {
      font-size: 0.78rem;
      font-weight: 400;
      color: #1e293b;
      line-height: 1.28;
      word-break: break-word;
    }
    button.fvr-sel-del-opt.activa .fvr-sel-del-opt-tit {
      font-weight: 600;
      color: #0f2c59;
    }
    .fvr-sel-del-opt-sub {
      font-size: 0.67rem;
      font-weight: 400;
      color: #64748b;
      line-height: 1.2;
    }
    .fvr-sel-del-opt-check {
      flex-shrink: 0;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 1.5px solid #cbd5e1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 0.62rem;
      font-weight: 700;
      background: #ffffff;
    }
    button.fvr-sel-del-opt.activa .fvr-sel-del-opt-check {
      background: #0f2c59;
      border-color: #0f2c59;
    }
    .fvr-sel-del-badge-etq {
      flex-shrink: 0;
      font-size: 0.64rem;
      font-weight: 500;
      color: #475569;
      background: #f1f5f9;
      padding: 1px 6px;
      border-radius: 999px;
      white-space: nowrap;
    }

    .fvr-sel-del-wrap.table-cell {
      min-width: 118px;
      max-width: 100%;
    }
    .fvr-sel-del-wrap.table-cell button.fvr-sel-del-btn {
      min-height: 30px !important;
      padding: 4px 8px !important;
      font-size: 0.74rem !important;
      border-radius: 7px !important;
    }
    .fvr-sel-del-wrap.sim-bar {
      display: inline-block;
      width: auto;
      min-width: 138px;
      max-width: 245px;
    }
    .fvr-sel-del-wrap.sim-bar button.fvr-sel-del-btn {
      min-height: 30px !important;
      padding: 4px 9px !important;
      font-size: 0.77rem !important;
      background: #ffffff !important;
      color: #0f172a !important;
      border-color: rgba(255, 255, 255, 0.75) !important;
      border-radius: 7px !important;
    }
    .fvr-sel-del-wrap.sim-bar .fvr-sel-del-btn-lbl {
      font-weight: 600 !important;
      color: #0f172a !important;
    }
    .fvr-sel-del-wrap.form-block {
      width: 100% !important;
    }
    .fvr-sel-del-optgroup {
      padding: 6px 12px 3px;
      font-size: 0.64rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.55px;
      color: #64748b;
      background: #f8fafc;
      border-top: 1px solid #f1f5f9;
      border-bottom: 1px solid #f1f5f9;
      user-select: none;
    }
    .fvr-sel-del-optgroup:first-child {
      border-top: none;
    }
    button.fvr-sel-del-btn.fvr-selector-invalid {
      border-color: #dc2626 !important;
      box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.18) !important;
      background: #fef2f2 !important;
    }
    .fvr-sel-del-toast {
      position: fixed;
      left: 50%;
      bottom: 22px;
      transform: translateX(-50%);
      z-index: 9998;
      padding: 9px 15px;
      border-radius: 10px;
      background: #b91c1c;
      color: #ffffff;
      font-family: "Plus Jakarta Sans", "Inter", system-ui, sans-serif;
      font-size: 0.79rem;
      font-weight: 600;
      box-shadow: 0 10px 26px rgba(9, 29, 60, 0.32);
      max-width: min(92vw, 420px);
      text-align: center;
      transition: opacity 0.2s ease;
    }
    .fvr-sel-del-toast.oculto {
      opacity: 0;
      pointer-events: none;
    }

    .fvr-sel-del-vacio {
      padding: 16px 12px;
      text-align: center;
      font-size: 0.75rem;
      font-weight: 400;
      color: #64748b;
    }

    @media (max-width: 900px) {
      .fvr-sel-del-wrap.inline.fvr-sel-mobile-full {
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        flex: 1 1 100% !important;
      }
      .sala-filtros-grupo .fvr-sel-del-wrap {
        width: 100% !important;
        max-width: 100% !important;
        flex: 1 1 100% !important;
      }
    }
    @media (max-width: 640px) {
      .fvr-sel-del-wrap.fvr-sel-for-fmSelBloqueVista {
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        flex: 1 1 100% !important;
      }
      .fvr-sel-del-wrap.fvr-sel-for-fmSelModoImpresion,
      .fvr-sel-del-wrap.fvr-sel-for-feSelModoImpresion {
        min-width: 122px !important;
        max-width: 100% !important;
      }
      .fvr-sel-del-panel {
        left: 50% !important;
        right: auto !important;
        top: 50% !important;
        bottom: auto !important;
        transform: translate(-50%, -50%) !important;
        width: min(350px, calc(100vw - 26px)) !important;
        max-width: calc(100vw - 26px) !important;
        max-height: 70vh !important;
        max-height: 70dvh !important;
        border-radius: 14px !important;
        box-shadow: 0 22px 52px rgba(7, 21, 43, 0.38) !important;
      }
      .fvr-sel-del-panel.con-teclado {
        top: 16px !important;
        transform: translateX(-50%) !important;
        max-height: 58dvh !important;
      }
      .fvr-sel-del-btn-sub {
        max-width: 96px;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
    @media print {
      .fvr-sel-del-panel,
      .fvr-sel-del-backdrop,
      .fvr-sel-obra-panel,
      .fvr-sel-obra-backdrop {
        display: none !important;
      }
    }

    button.fvr-popover-close-btn {
      display: none !important;
      background: #f1f5f9 !important;
      color: #475569 !important;
      border: none !important;
      border-radius: 999px !important;
      width: 24px !important;
      height: 24px !important;
      min-width: 24px !important;
      padding: 0 !important;
      font-size: 0.76rem !important;
      line-height: 1 !important;
      cursor: pointer !important;
      box-shadow: none !important;
    }

    /* Botón rápido de cambio de tema (Modo Azul Oscuro <-> Modo Claro Blanco) en la barra superior */
    header.topbar #btnToggleTemaFVR {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 6px !important;
      height: 32px !important;
      padding: 0 11px !important;
      border-radius: 999px !important;
      background: #f1f5f9 !important;
      color: #0f2c59 !important;
      border: 1px solid #cbd5e1 !important;
      font-size: 0.75rem !important;
      font-weight: 700 !important;
      cursor: pointer !important;
      flex-shrink: 0 !important;
      box-shadow: none !important;
      transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease !important;
    }
    header.topbar #btnToggleTemaFVR:hover {
      background: #e2e8f0 !important;
      border-color: #0f2c59 !important;
      transform: none !important;
    }
    header.topbar #btnToggleTemaFVR svg {
      width: 15px;
      height: 15px;
      flex-shrink: 0;
      display: block;
    }
    @media (max-width: 560px) {
      header.topbar #btnToggleTemaFVR {
        width: 34px !important;
        padding: 0 !important;
      }
      header.topbar #btnToggleTemaFVR .fvr-tema-lbl {
        display: none !important;
      }
    }

    /* =========================================================================
       MODALIDAD AZUL OSCURO INSTITUCIONAL (PREDETERMINADO) CON TARJETAS CLARAS
       Marco, barra superior, menú lateral y fondo en azul FVR; tarjetas y formularios
       en fondo claro (#ffffff / #f8fafc) para máxima legibilidad y contraste.
       ========================================================================= */
    body.tema-oscuro {
      --primario: #0f2c59;
      --primario-oscuro: #091d3c;
      --acento: #d4a017;
      --fondo: #081833;
      --superficie: #ffffff;
      --superficie-suave: #f8fafc;
      --texto: #0f172a;
      --texto-suave: #475569;
      --borde: #dbe3ee;
      --sombra-suave: 0 6px 18px rgba(2, 10, 24, 0.28);
      --sombra-card: 0 12px 30px rgba(2, 10, 24, 0.38);
      background-color: #081833 !important;
      background-image: radial-gradient(circle at top right, rgba(22, 61, 120, 0.42), transparent 52%) !important;
      color: #0f172a !important;
      color-scheme: light;
    }

    /* Barra superior azul institucional original */
    body.tema-oscuro header.topbar {
      background: linear-gradient(135deg, #091d3c 0%, #0f2c59 62%, #163d78 100%) !important;
      color: #ffffff !important;
      border-bottom: 2.5px solid #d4a017 !important;
      box-shadow: 0 4px 18px rgba(3, 12, 28, 0.48) !important;
    }
    body.tema-oscuro header.topbar h1,
    body.tema-oscuro header.topbar #topTitulo,
    body.tema-oscuro header.topbar .topbar-titulo,
    body.tema-oscuro header.topbar .brand-text h1 {
      color: #ffffff !important;
    }
    body.tema-oscuro header.topbar p,
    body.tema-oscuro header.topbar small,
    body.tema-oscuro header.topbar .topbar-sub,
    body.tema-oscuro header.topbar .brand-text small,
    body.tema-oscuro header.topbar .brand-text span {
      color: #cbd5e1 !important;
    }
    body.tema-oscuro header.topbar .fvr-topbar-sep {
      background: rgba(255, 255, 255, 0.24) !important;
    }
    body.tema-oscuro header.topbar .fvr-topbar-seccion {
      color: #f1f5f9 !important;
    }
    body.tema-oscuro header.topbar #estadoConexion {
      background: rgba(255, 255, 255, 0.12) !important;
      color: #f1f5f9 !important;
      border: 1px solid rgba(255, 255, 255, 0.24) !important;
    }
    body.tema-oscuro header.topbar #btnToggleTemaFVR {
      background: rgba(255, 255, 255, 0.14) !important;
      color: #fef08a !important;
      border: 1px solid rgba(250, 204, 21, 0.52) !important;
    }
    body.tema-oscuro header.topbar #btnToggleTemaFVR:hover {
      background: rgba(250, 204, 21, 0.24) !important;
      border-color: #fde047 !important;
      color: #ffffff !important;
    }

    /* Botón hamburguesa sobre barra azul */
    body.tema-oscuro #btnToggleMenuHeader.btn-menu-desplegable {
      background: rgba(255, 255, 255, 0.14) !important;
      color: #ffffff !important;
      border: 1px solid rgba(255, 255, 255, 0.28) !important;
    }
    body.tema-oscuro #btnToggleMenuHeader.btn-menu-desplegable:hover,
    body.tema-oscuro #btnToggleMenuHeader.btn-menu-desplegable.abierto {
      background: rgba(212, 160, 23, 0.26) !important;
      border-color: #d4a017 !important;
      color: #ffffff !important;
    }
    body.tema-oscuro #btnToggleMenuHeader .menu-contador {
      background: #d4a017 !important;
      color: #091d3c !important;
    }

    /* Menú lateral azul profundo institucional (especificidad alineada para vencer al tema claro) */
    body.tema-oscuro #fvrSidebarBackdrop {
      background: rgba(3, 10, 24, 0.58) !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto {
      background-color: #091b38 !important;
      background-image: linear-gradient(180deg, #0c2246 0%, #081730 100%) !important;
      border-right: 1px solid #223f6e !important;
      box-shadow: 12px 0 36px rgba(2, 8, 20, 0.62) !important;
      color-scheme: dark !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader .menu-cat-titulo-fvr {
      color: #fbbf24 !important;
      border-top-color: rgba(148, 163, 184, 0.20) !important;
      background: transparent !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader .menu-cat-titulo-fvr.primera-cat {
      color: #fbbf24 !important;
      border-top: none !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button {
      color: #e2e8f0 !important;
      background: transparent !important;
      background-image: none !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button .fvr-nav-ico {
      color: #93c5fd !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button:hover {
      background: rgba(255, 255, 255, 0.09) !important;
      color: #ffffff !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button:hover .fvr-nav-ico {
      color: #fde68a !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button.activo {
      background: linear-gradient(90deg, rgba(37, 99, 235, 0.36) 0%, rgba(30, 64, 175, 0.14) 100%) !important;
      color: #ffffff !important;
      border: none !important;
      border-left: 3.5px solid #d4a017 !important;
      border-radius: 4px 10px 10px 4px !important;
      padding-left: 9.5px !important;
      box-shadow: none !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button.activo .fvr-nav-ico {
      color: #fbbf24 !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button .asig-badge-cnt,
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button .ln-badge-cnt,
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button span[class*="badge"],
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto > button span[class*="cnt"] {
      background: #d4a017 !important;
      color: #091d3c !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader #barraControlMultivista {
      background: rgba(7, 21, 43, 0.68) !important;
      border-color: #223f6e !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader #barraControlMultivista .btn-multivista-toggle,
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader #barraControlMultivista .btn-solo-inicio-menu {
      background: #132c54 !important;
      color: #e2e8f0 !important;
      border-color: #294b80 !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader #barraControlMultivista .btn-multivista-toggle.activa {
      background: rgba(212, 160, 23, 0.24) !important;
      color: #fde68a !important;
      border-color: #d4a017 !important;
    }
    body.tema-oscuro:not(.sin-sesion) header.topbar #barraBotonesHeader #barraControlMultivista .mv-estado-txt {
      color: #9fb5d1 !important;
    }

    /* Tarjetas, filtros, paneles, formularios, CCO y tablas: SIEMPRE FONDO CLARO Y LEGIBLE */
    body.tema-oscuro main .card,
    body.tema-oscuro #contenedorModulosExtra .card,
    body.tema-oscuro #seccionMapa,
    body.tema-oscuro #panelResumenMapaInicio,
    body.tema-oscuro .controles-barra.fvr-filtros-compactos,
    body.tema-oscuro .bandeja-flujo-fvr,
    body.tema-oscuro #panelLogPublicoObra,
    body.tema-oscuro #avisoAlcanceRol,
    body.tema-oscuro .sala-shell {
      background: #ffffff !important;
      color: #0f172a !important;
      border-color: rgba(203, 213, 225, 0.85) !important;
      box-shadow: 0 10px 28px rgba(2, 10, 24, 0.34) !important;
    }
    body.tema-oscuro .bandeja-flujo-fvr.modo-sup {
      background: #f0fdf4 !important;
      color: #0f172a !important;
    }
    body.tema-oscuro .card h2,
    body.tema-oscuro .card h3 {
      color: #0f2c59 !important;
    }
    body.tema-oscuro #fichaEjecutiva.ficha-maestra-activa:not(.oculto) {
      border-color: rgba(148, 163, 184, 0.35) !important;
      box-shadow: 0 12px 32px rgba(2, 10, 24, 0.42) !important;
    }
    body.tema-oscuro .fm-stage-viewport {
      background: #0d2245 !important;
    }

    /* =========================================================================
       BLINDAJE RESPONSIVO MÓVIL — CERO CORTES HORIZONTALES EN TODA LA APP
       ========================================================================= */
    html,
    body {
      width: 100%;
      max-width: 100vw !important;
      overflow-x: clip !important;
    }
    #contenedorModulosExtra,
    #contenedorModulosExtra > section,
    main.contenedor,
    section.contenedor {
      width: 100% !important;
      max-width: 1380px;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }
    .card,
    .card > div,
    .card > form {
      min-width: 0;
      max-width: 100%;
    }
    div[style*="overflow-x:auto"],
    div[style*="overflow-x: auto"] {
      width: 100% !important;
      max-width: 100% !important;
      -webkit-overflow-scrolling: touch;
    }

    @media (max-width: 900px) {
      #contenedorModulosExtra,
      #contenedorModulosExtra > section,
      main.contenedor,
      section.contenedor {
        max-width: 100vw !important;
        padding-left: 8px !important;
        padding-right: 8px !important;
      }
      .card {
        padding: 13px 12px !important;
        overflow-x: clip;
      }
      .grid-2 {
        grid-template-columns: 1fr !important;
        gap: 10px !important;
      }
      .kpis-fila {
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 8px !important;
      }
      .controles-barra.fvr-filtros-compactos {
        width: calc(100% - 16px) !important;
        margin: 8px auto 0 !important;
        padding: 10px !important;
      }
      .bandeja-flujo-fvr,
      .aviso-alcance-rol,
      .banner-reporte-especial {
        width: calc(100% - 16px) !important;
      }
      .fvr-filtros-fila-principal {
        flex-wrap: wrap !important;
        gap: 7px !important;
      }
      .fvr-filtros-fila-principal #selectorObra,
      .fvr-filtros-fila-principal .fvr-sel-obra-wrap {
        flex: 1 1 100% !important;
        min-width: 0 !important;
        width: 100% !important;
      }
      .fvr-filtros-fila-principal #filtroTexto {
        flex: 1 1 140px !important;
        min-width: 0 !important;
        width: 100% !important;
      }
      .tabs-dir-fvr,
      .tabs-gris-fvr {
        gap: 6px !important;
      }
      #dirBuscarTexto,
      #pendSupBuscarTexto,
      #contSelectOperativo,
      #contBuscarTexto,
      #cronoFiltroPlazo,
      #cronoBuscarInput,
      #alertaFiltroDepto,
      #expFiltroCategoria,
      #expBuscarTexto,
      #expFiltroAlertaGlobal,
      #lnFiltroEstatus,
      #ccoBuscarListado,
      #salaSelectObraDestacada,
      #segBuscarUsuario,
      #valFiltroAlcance,
      #valFiltroEstado,
      #grisFiltroNivel,
      #grisFiltroEstado,
      #grisFiltroMunicipio,
      #grisFiltroParroquia,
      #grisBuscarTexto,
      #fmExtraNombreInp {
        min-width: 0 !important;
        max-width: 100% !important;
        flex: 1 1 100% !important;
        width: 100% !important;
      }
      .sala-hero,
      .sala-dominios-bar,
      .sala-controles-bar,
      .sala-cuerpo {
        padding: 12px !important;
      }
      .sala-hero-meta {
        text-align: left !important;
        align-items: flex-start !important;
      }
      .sala-filtros-grupo select {
        min-width: 0 !important;
        width: 100% !important;
      }
    }

    @media (max-width: 640px) {
      header.topbar {
        min-height: 52px !important;
        padding: 6px 10px !important;
        gap: 6px !important;
        width: 100% !important;
        max-width: 100vw !important;
        overflow: hidden !important;
      }
      header.topbar #btnToggleMenuHeader.btn-menu-desplegable {
        min-width: 34px !important;
        width: 34px !important;
        height: 34px !important;
        padding: 0 !important;
      }
      header.topbar img#topLogo,
      header.topbar .top-logo-blanco {
        height: 28px !important;
        max-width: 74px !important;
      }
      header.topbar #estadoConexion {
        flex: 1 1 auto !important;
        min-width: 0 !important;
        max-width: calc(100vw - 164px) !important;
        padding: 4px 8px !important;
        font-size: 0.69rem !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
      }
      header.topbar #btnToggleTemaFVR {
        width: 34px !important;
        height: 34px !important;
        padding: 0 !important;
      }
      header.topbar #btnToggleTemaFVR .fvr-tema-lbl {
        display: none !important;
      }
      #fvrSidebarBackdrop {
        top: 52px !important;
      }
      body:not(.sin-sesion) header.topbar #barraBotonesHeader.menu-abierto {
        display: flex !important;
        flex-direction: column !important;
        flex-wrap: nowrap !important;
        top: 52px !important;
        height: calc(100vh - 52px) !important;
        height: calc(100dvh - 52px) !important;
        max-height: calc(100dvh - 52px) !important;
        width: min(304px, 85vw) !important;
        max-width: 85vw !important;
        padding: 10px 10px calc(44px + env(safe-area-inset-bottom, 26px)) !important;
        gap: 3px !important;
      }
      .card h2,
      .card h3 {
        font-size: 1.02rem !important;
        line-height: 1.25 !important;
      }
      .kpi-box {
        padding: 8px 9px !important;
      }
      .kpi-box small {
        font-size: 0.66rem !important;
      }
      .kpi-box strong {
        font-size: 1.04rem !important;
      }
      /* Permitir salto de línea en botones largos de formularios/tarjetas para que jamás se corten */
      .card button:not(#btnToggleMenuHeader):not(#btnToggleTemaFVR):not(.fm-zoom-btn),
      .fm-toolbar button:not(.fm-zoom-btn),
      .ft-toolbar button,
      .fe-toolbar button {
        white-space: normal !important;
        word-break: break-word !important;
        max-width: 100% !important;
        line-height: 1.2 !important;
      }
      .card input:not([type="checkbox"]):not([type="radio"]):not([type="color"]),
      .card select,
      .card textarea {
        min-width: 0 !important;
        max-width: 100% !important;
        box-sizing: border-box !important;
      }
      .fvr-drawer-filtros {
        grid-template-columns: 1fr !important;
      }
      .fvr-ficha-seg {
        flex-wrap: wrap !important;
        width: 100% !important;
        justify-content: center !important;
      }
      .fvr-ficha-seg-btn {
        flex: 1 1 auto !important;
        text-align: center !important;
        padding: 5px 8px !important;
        font-size: 0.72rem !important;
      }
      .fm-toolbar,
      .ft-toolbar,
      .fe-toolbar {
        padding: 8px 10px !important;
        gap: 6px !important;
      }
      .fm-stage-viewport {
        padding: 6px !important;
      }
      .fvr-popover-panel {
        position: fixed !important;
        left: 50% !important;
        right: auto !important;
        top: 50% !important;
        bottom: auto !important;
        transform: translate(-50%, -50%) !important;
        width: min(320px, calc(100vw - 28px)) !important;
        max-width: calc(100vw - 28px) !important;
        max-height: 78vh !important;
        max-height: 78dvh !important;
        overflow-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
        padding: 12px 14px !important;
        border-radius: 14px !important;
        z-index: 2660 !important;
        box-shadow: 0 22px 52px rgba(7, 21, 43, 0.36) !important;
      }
      button.fvr-popover-close-btn {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
      .fvr-sel-obra-wrap {
        flex: 1 1 100% !important;
        width: 100% !important;
        min-width: 0 !important;
      }
      button.fvr-sel-obra-btn {
        font-size: 0.78rem !important;
        padding: 7px 10px !important;
      }
      .fvr-sel-obra-btn-est {
        display: none !important;
      }
      .fvr-sel-obra-panel.con-teclado {
        top: 16px !important;
        transform: translateX(-50%) !important;
        max-height: 58dvh !important;
      }
      .fvr-sel-obra-panel {
        position: fixed !important;
        left: 50% !important;
        right: auto !important;
        top: 50% !important;
        bottom: auto !important;
        transform: translate(-50%, -50%) !important;
        width: min(370px, calc(100vw - 24px)) !important;
        max-width: calc(100vw - 24px) !important;
        max-height: 74vh !important;
        max-height: 74dvh !important;
        border-radius: 14px !important;
        z-index: 2655 !important;
        box-shadow: 0 22px 52px rgba(7, 21, 43, 0.38) !important;
      }
      .fm-modal-card {
        padding: 12px !important;
        max-width: calc(100vw - 14px) !important;
      }
      .leyenda-etiquetas-mapa {
        gap: 5px 10px !important;
        padding: 7px 9px !important;
        font-size: 0.71rem !important;
      }
    }


    /* Elementos visuales exclusivos de móvil (>640px quedan ocultos / idénticos) */
    .res-mapa-fila-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      width: 100%;
      gap: 8px;
    }
    .res-mapa-mini-track {
      display: none;
    }

    @media (max-width: 640px) {
      /* Espacio inferior para que el botón flotante de Soporte nunca tape la última fila */
      body:not(.sin-sesion) {
        padding-bottom: calc(64px + env(safe-area-inset-bottom, 12px)) !important;
      }

      /* 1. Barra Auditoría Super Admin compacta y alineada */
      #barraSimuladorRoles.barra-simulador-fvr {
        padding: 7px 10px !important;
        gap: 5px !important;
        font-size: 0.72rem !important;
      }
      #barraSimuladorRoles.barra-simulador-fvr > div {
        width: 100% !important;
        gap: 5px !important;
      }
      #barraSimuladorRoles.barra-simulador-fvr strong {
        font-size: 0.72rem !important;
        line-height: 1.2 !important;
      }
      #barraSimuladorRoles.barra-simulador-fvr select,
      #barraSimuladorRoles.barra-simulador-fvr .fvr-sel-del-wrap {
        width: 100% !important;
        max-width: 100% !important;
        flex: 1 1 100% !important;
      }
      #barraSimuladorRoles.barra-simulador-fvr select {
        padding: 6px 9px !important;
        font-size: 0.80rem !important;
      }
      #barraSimuladorRoles.barra-simulador-fvr .fvr-sel-del-wrap button.fvr-sel-del-btn {
        min-height: 36px !important;
        padding: 6px 10px !important;
        font-size: 0.80rem !important;
      }

      /* 2. Tarjeta de Filtros: corrige regla grid 2-col de styles.css y usa 2 filas limpias */
      body:not(.sin-sesion) .controles-barra.fvr-filtros-compactos {
        display: flex !important;
        flex-direction: column !important;
        grid-template-columns: none !important;
        width: calc(100% - 16px) !important;
        margin: 8px auto 0 !important;
        padding: 10px !important;
        gap: 7px !important;
      }
      .fvr-filtros-fila-principal {
        display: flex !important;
        flex-wrap: wrap !important;
        align-items: stretch !important;
        gap: 7px !important;
        width: 100% !important;
      }
      .fvr-filtros-fila-principal #selectorObra {
        flex: 1 1 100% !important;
        width: 100% !important;
        min-width: 0 !important;
        padding: 8px 10px !important;
        font-size: 0.82rem !important;
      }
      .fvr-filtros-fila-principal #filtroTexto {
        flex: 1 1 0 !important;
        width: auto !important;
        min-width: 0 !important;
        padding: 8px 10px !important;
        font-size: 0.82rem !important;
      }
      .fvr-filtros-fila-principal #btnToggleFiltrosAvanzados {
        flex: 0 0 auto !important;
        width: auto !important;
        white-space: nowrap !important;
        padding: 8px 12px !important;
        font-size: 0.80rem !important;
      }
      .fvr-filtros-fila-principal #btnLimpiarFiltrosBarra {
        flex: 1 1 100% !important;
        width: 100% !important;
        padding: 7px 10px !important;
      }

      /* 3. Tarjeta del Mapa: botones lado a lado, altura equilibrada y leyenda compacta 2 cols */
      #seccionMapa {
        padding: 12px 11px !important;
        margin-bottom: 10px !important;
      }
      #seccionMapa .fvr-mapa-acciones-wrap {
        display: grid !important;
        grid-template-columns: 1fr 1fr !important;
        gap: 6px !important;
        width: 100% !important;
      }
      #seccionMapa #btnMapaVerTodas,
      #seccionMapa #btnMapaEnfocarObra {
        width: 100% !important;
        padding: 7px 6px !important;
        font-size: 0.72rem !important;
        text-align: center !important;
        justify-content: center !important;
        line-height: 1.18 !important;
      }
      #seccionMapa #infoCoordenada {
        width: 100% !important;
        font-size: 0.72rem !important;
        line-height: 1.28 !important;
      }
      #seccionMapa #mapa {
        height: 280px !important;
      }
      #leyendaEtiquetasMapa.leyenda-etiquetas-mapa {
        display: grid !important;
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 4px 8px !important;
        padding: 7px 9px !important;
        font-size: 0.69rem !important;
        line-height: 1.22 !important;
      }
      #leyendaEtiquetasMapa .leyenda-etq-item {
        min-width: 0 !important;
      }
      #leyendaEtiquetasMapa .leyenda-etq-item:nth-child(4) {
        grid-column: 1 / -1 !important;
      }

      /* 4. Resumen del Mapa: 8 KPIs más compactos y proporcionados */
      #panelResumenMapaInicio {
        padding: 12px 11px !important;
      }
      #panelResumenMapaInicio #resMapaAccionesRapidas {
        display: grid !important;
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)) !important;
        width: 100% !important;
        gap: 6px !important;
      }
      #panelResumenMapaInicio .kpis-fila {
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 7px !important;
      }
      #panelResumenMapaInicio #resMapaKpisRol {
        margin-top: 7px !important;
      }
      #panelResumenMapaInicio #resMapaKpisPrincipales .kpi-box,
      #panelResumenMapaInicio #resMapaKpisRol .kpi-box {
        padding: 8px 9px !important;
        border-radius: 9px !important;
        display: flex !important;
        flex-direction: column !important;
        justify-content: space-between !important;
      }
      #panelResumenMapaInicio #resMapaKpisPrincipales .kpi-box > small,
      #panelResumenMapaInicio #resMapaKpisRol .kpi-box > small {
        font-size: 0.61rem !important;
        line-height: 1.18 !important;
        letter-spacing: 0.15px !important;
        margin-bottom: 3px !important;
      }
      #panelResumenMapaInicio #resMapaKpisPrincipales .kpi-box strong,
      #panelResumenMapaInicio #resMapaKpisRol .kpi-box strong {
        font-size: 0.96rem !important;
        line-height: 1.18 !important;
      }
      #panelResumenMapaInicio #resMapaKpisPrincipales .kpi-box div small,
      #panelResumenMapaInicio #resMapaKpisRol .kpi-box div small {
        font-size: 0.64rem !important;
        line-height: 1.24 !important;
        margin-top: 2px !important;
        margin-bottom: 0 !important;
      }

      /* 5. Semáforo de Habitabilidad y Obras por Estado: filas compactas + píldora inline + mini barra */
      #panelResumenMapaInicio #resMapaBloquesDetalle {
        margin-top: 8px !important;
        gap: 8px !important;
      }
      #panelResumenMapaInicio #resMapaBloquesDetalle > .kpi-box {
        padding: 10px 10px !important;
        border-radius: 10px !important;
      }
      #panelResumenMapaInicio #resMapaBloquesDetalle > .kpi-box > strong {
        font-size: 0.84rem !important;
        line-height: 1.22 !important;
        margin-bottom: 5px !important;
      }
      #panelResumenMapaInicio .res-mapa-fila-etq,
      #panelResumenMapaInicio .res-mapa-fila-est {
        display: flex !important;
        flex-direction: column !important;
        align-items: stretch !important;
        gap: 4px !important;
        padding: 7px 6px !important;
        border-radius: 6px !important;
      }
      #panelResumenMapaInicio .res-mapa-fila-etq:active,
      #panelResumenMapaInicio .res-mapa-fila-est:active {
        background: #eff6ff !important;
      }
      #panelResumenMapaInicio .res-mapa-fila-etq .badge {
        font-size: 0.64rem !important;
        padding: 2.5px 7.5px !important;
        line-height: 1.2 !important;
      }
      #panelResumenMapaInicio .res-mapa-fila-est .res-mapa-est-nom {
        font-size: 0.78rem !important;
        line-height: 1.18 !important;
        min-width: 0 !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
      }
      #panelResumenMapaInicio .res-mapa-fila-val {
        display: inline-flex !important;
        flex-direction: row !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 6px !important;
        flex-shrink: 0 !important;
      }
      #panelResumenMapaInicio .res-mapa-fila-val small {
        display: inline-flex !important;
        align-items: center !important;
        margin: 0 !important;
        padding: 2px 6px !important;
        border-radius: 999px !important;
        background: #f1f5f9 !important;
        color: #334155 !important;
        font-size: 0.63rem !important;
        font-weight: 700 !important;
        line-height: 1.15 !important;
        text-transform: none !important;
        letter-spacing: 0 !important;
        white-space: nowrap !important;
      }
      #panelResumenMapaInicio .res-mapa-fila-val strong {
        font-size: 0.92rem !important;
        line-height: 1.1 !important;
        min-width: 24px !important;
        text-align: right !important;
        color: #0f172a !important;
      }
      #panelResumenMapaInicio .res-mapa-mini-track {
        display: block !important;
        width: 100% !important;
        height: 4px !important;
        border-radius: 999px !important;
        background: #e2e8f0 !important;
        overflow: hidden !important;
      }
      #panelResumenMapaInicio .res-mapa-mini-fill {
        height: 100% !important;
        border-radius: 999px !important;
      }

      /* 6. Botón flotante de Soporte compacto circular en móvil (no tapa cifras ni filas) */
      #btnSoporteFlotanteFVR {
        width: 40px !important;
        height: 40px !important;
        padding: 0 !important;
        right: 10px !important;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px)) !important;
        border-radius: 50% !important;
        justify-content: center !important;
        gap: 0 !important;
        opacity: 0.92 !important;
        box-shadow: 0 4px 12px rgba(9, 29, 60, 0.34) !important;
      }
      #btnSoporteFlotanteFVR > span:last-child {
        display: none !important;
      }
      #btnSoporteFlotanteFVR > span:first-child {
        font-size: 1.05rem !important;
        line-height: 1 !important;
      }
    }

    @media (max-width: 370px) {
      .kpis-fila {
        grid-template-columns: 1fr !important;
      }
    }


    /* =========================================================================
       PANTALLA DE INGRESO SIEMPRE AZUL Y LIMPIA (TELÉFONO Y PC · v55)
       El Modo Claro solo se aplica dentro del sistema tras iniciar sesión.
       ========================================================================= */
    html:has(body.sin-sesion),
    body.sin-sesion,
    body.sin-sesion:not(.tema-oscuro),
    body.sin-sesion.tema-oscuro {
      background: #071730 !important;
      background-color: #071730 !important;
      background-image: none !important;
      color: #ffffff !important;
      color-scheme: dark !important;
      padding-bottom: 0 !important;
    }
    body.sin-sesion header.topbar,
    body.sin-sesion:not(.tema-oscuro) header.topbar,
    body.sin-sesion.tema-oscuro header.topbar {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      min-height: 0 !important;
      padding: 0 !important;
      margin: 0 !important;
      border: 0 !important;
      overflow: hidden !important;
    }
    body.sin-sesion header.topbar #barraBotonesHeader,
    body.sin-sesion header.topbar #barraBotonesHeader #barraControlMultivista,
    body.sin-sesion #barraBotonesHeader #barraControlMultivista,
    body.sin-sesion #barraBotonesHeader .menu-cat-titulo-fvr,
    body.sin-sesion #fvrSidebarBackdrop,
    body.sin-sesion #btnSoporteFlotanteFVR,
    body.sin-sesion #barraSimuladorRoles,
    body.sin-sesion header.topbar #btnToggleTemaFVR,
    body.sin-sesion header.topbar #btnToggleMenuHeader,
    body.sin-sesion header.topbar .topbar-marca,
    body.sin-sesion header.topbar .topbar-texto,
    body.sin-sesion header.topbar .topbar-logos-wrap,
    body.sin-sesion header.topbar #topLogoPresidencia,
    body.sin-sesion header.topbar .top-logo-sep,
    body.sin-sesion header.topbar #topLogo,
    body.sin-sesion header.topbar #topTitulo,
    body.sin-sesion header.topbar .fvr-topbar-sep,
    body.sin-sesion header.topbar #fvrTopbarSeccionActiva,
    body.sin-sesion header.topbar #estadoConexion {
      display: none !important;
      visibility: hidden !important;
    }
    body.sin-sesion #pantallaBienvenidaPublica {
      min-height: 100vh !important;
      min-height: 100dvh !important;
    }
    body.sin-sesion #modalAuthFVR {
      color-scheme: light !important;
    }

    /* Garantía de impresión limpia siempre en fondo claro y sin sombras residuales */
    @media print {
      body.tema-oscuro {
        background: #ffffff !important;
        background-image: none !important;
        color: #0f172a !important;
        color-scheme: light;
      }
      body.tema-oscuro header.topbar #btnToggleTemaFVR {
        display: none !important;
      }
      body.tema-oscuro #fichaEjecutiva.ficha-maestra-activa:not(.oculto),
      body.imprimiendo-ficha-maestra #fichaEjecutiva.ficha-maestra-activa:not(.oculto),
      body.tema-oscuro #panelFichaEntregaFVR,
      body.imprimiendo-ficha-entrega #panelFichaEntregaFVR,
      body.imprimiendo-ficha-entrega #panelFichaEntregaFVR .fe-slide {
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        background-color: #ffffff !important;
      }
      body.tema-oscuro .fm-stage-viewport {
        background: #ffffff !important;
        padding: 0 !important;
      }
    }
  `;
  document.head.appendChild(st);

  // Cargar fuente Inter suavemente si hay conexión (con fallback instantáneo a system-ui)
  if (!document.getElementById("fvrFuenteInterLink")) {
    const lnk = document.createElement("link");
    lnk.id = "fvrFuenteInterLink";
    lnk.rel = "stylesheet";
    lnk.href = "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap";
    document.head.appendChild(lnk);
  }
}


const ICONOS_MENU_SVG = {
  btnVistaMapaInicio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`,
  btnToggleSalaSituacional: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  btnVistaFichas: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
  btnToggleDashboard: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,
  btnToggleReportesRapidos: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  btnToggleNuevaObra: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  btnEditarObraGeneral: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  btnToggleAsignarSupervisores: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  btnTogglePendientesSupervisor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
  btnToggleAvancesSemanales: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
  btnToggleFotos: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
  btnToggleExpedientes: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
  btnToggleSinEtiqueta: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
  btnToggleListaNegra: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>`,
  btnTogglePartidas: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg>`,
  btnToggleCronograma: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  btnToggleEntesProcura: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><line x1="8" y1="6" x2="8" y2="6.01"/><line x1="16" y1="6" x2="16" y2="6.01"/><line x1="12" y1="6" x2="12" y2="6.01"/><line x1="8" y1="10" x2="8" y2="10.01"/><line x1="16" y1="10" x2="16" y2="10.01"/><line x1="12" y1="10" x2="12" y2="10.01"/></svg>`,
  btnToggleOAC: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  btnTogglePsicosocial: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  btnToggleDirectorio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  btnTogglePersonalizar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
  btnPanelUsuariosAdmin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  btnTogglePermisosAdmin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  btnAccesoSeguridad: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  _default: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/></svg>`
};

function inyectarIconosMenuSidebar() {
  const barra = document.getElementById("barraBotonesHeader");
  if (!barra) return;
  Array.from(barra.children).forEach((el) => {
    if (el.tagName !== "BUTTON") return;
    if (el.querySelector(".fvr-nav-ico")) return;
    const ico = ICONOS_MENU_SVG[el.id] || ICONOS_MENU_SVG._default;
    const span = document.createElement("span");
    span.className = "fvr-nav-ico";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = ico;
    el.insertBefore(span, el.firstChild);
  });
}

function sincronizarVisibilidadTopbarPorSesion() {
  const sinSesion = document.body.classList.contains("sin-sesion");
  const idsBloquear = [
    "barraBotonesHeader",
    "barraControlMultivista",
    "barraSimuladorRoles",
    "fvrSidebarBackdrop",
    "btnSoporteFlotanteFVR"
  ];
  const topbar = document.querySelector("header.topbar");
  if (topbar) {
    if (sinSesion) {
      topbar.style.setProperty("display", "none", "important");
      topbar.style.setProperty("visibility", "hidden", "important");
    } else {
      topbar.style.removeProperty("display");
      topbar.style.removeProperty("visibility");
    }
  }
  idsBloquear.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (sinSesion) {
      el.style.setProperty("display", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
    } else {
      el.style.removeProperty("display");
      el.style.removeProperty("visibility");
    }
  });
  if (sinSesion) {
    document.querySelectorAll("#barraBotonesHeader .menu-cat-titulo-fvr").forEach((el) => el.remove());
  }
}

function iniciarObservadorSesionTopbar() {
  sincronizarVisibilidadTopbarPorSesion();
  if (window.__fvrSesionTopbarObs || !document.body) return;
  const obs = new MutationObserver(() => {
    sincronizarVisibilidadTopbarPorSesion();
  });
  obs.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  window.__fvrSesionTopbarObs = obs;
}

function sincronizarAparienciaTemaTopbar() {
  const esOscuro = estilos?.tema !== "claro";
  const topbar = document.querySelector("header.topbar");
  if (topbar) {
    const logoImg = document.getElementById("topLogo") || Array.from(topbar.querySelectorAll("img")).find((img) => {
      const s = String(img.getAttribute("src") || "").toLowerCase();
      return s.includes("logo-fvr-") || s.includes("logo%20vzla");
    });
    if (logoImg) {
      const targetSrc = esOscuro ? "./logo-fvr-blanco.png" : "./logo-fvr-color.png";
      if (logoImg.getAttribute("src") !== targetSrc) {
        logoImg.setAttribute("src", targetSrc);
      }
      logoImg.style.height = "34px";
      logoImg.style.width = "auto";
      logoImg.style.filter = "none";
    }
  }

  const btnTema = document.getElementById("btnToggleTemaFVR");
  if (btnTema) {
    const icoSol = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.05" y2="7.05"/><line x1="16.95" y1="16.95" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.05" y2="16.95"/><line x1="16.95" y1="7.05" x2="19.07" y2="4.93"/></svg>`;
    const icoLuna = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
    btnTema.innerHTML = esOscuro
      ? `${icoSol}<span class="fvr-tema-lbl">Modo Claro</span>`
      : `${icoLuna}<span class="fvr-tema-lbl">Modo Azul</span>`;
    btnTema.title = esOscuro
      ? "Cambiar a pantalla blanca (Modo Claro)"
      : "Volver a pantalla azul oscura institucional";
    btnTema.setAttribute("aria-pressed", esOscuro ? "true" : "false");
  }

  const selCfgTema = document.getElementById("cfgTema");
  if (selCfgTema) {
    const optOsc = selCfgTema.querySelector('option[value="oscuro"]');
    const optCla = selCfgTema.querySelector('option[value="claro"]');
    if (optOsc) optOsc.textContent = "Azul Oscuro (Predeterminado)";
    if (optCla) optCla.textContent = "Blanco (Claro)";
  }
}

function alternarTemaSistemaFVR() {
  const nuevoTema = estilos?.tema === "claro" ? "oscuro" : "claro";
  estilos = { ...estilos, tema: nuevoTema };
  guardarEstilos(estilos);
  aplicarEstilos();
}

function adaptarTopbarLimpia() {
  const topbar = document.querySelector("header.topbar");
  if (!topbar) return;
  // Ocultar el logo de Presidencia en la barra superior compacta
  topbar.querySelectorAll("img").forEach((img) => {
    const src = String(img.getAttribute("src") || "").toLowerCase();
    if (src.includes("logo-presidencia")) {
      img.style.display = "none";
      const sep = img.nextElementSibling;
      if (sep && sep.tagName === "SPAN" && !sep.textContent.trim()) {
        sep.style.display = "none";
      }
    }
  });
  if (!document.getElementById("fvrTopbarSeccionActiva")) {
    const refBrand = topbar.querySelector(".brand") || topbar.firstElementChild;
    const sep = document.createElement("span");
    sep.className = "fvr-topbar-sep";
    sep.setAttribute("aria-hidden", "true");
    const secLbl = document.createElement("span");
    secLbl.id = "fvrTopbarSeccionActiva";
    secLbl.className = "fvr-topbar-seccion";
    secLbl.textContent = "Inicio / Mapa";
    if (refBrand && refBrand.nextSibling) {
      topbar.insertBefore(sep, refBrand.nextSibling);
      topbar.insertBefore(secLbl, sep.nextSibling);
    } else {
      topbar.appendChild(sep);
      topbar.appendChild(secLbl);
    }
  }
  const estConn = document.getElementById("estadoConexion");
  if (estConn && estConn.parentElement !== topbar) {
    topbar.appendChild(estConn);
  }
  if (!document.getElementById("btnToggleTemaFVR")) {
    const btnTema = document.createElement("button");
    btnTema.type = "button";
    btnTema.id = "btnToggleTemaFVR";
    btnTema.className = "no-print-ficha";
    btnTema.addEventListener("click", alternarTemaSistemaFVR);
    topbar.appendChild(btnTema);
  }
  sincronizarAparienciaTemaTopbar();
  sincronizarVisibilidadTopbarPorSesion();
}

const GRUPOS_MENU_FVR = [
  {
    titulo: "Operación y Consultas",
    ids: ["btnVistaMapaInicio", "btnToggleSalaSituacional", "btnVistaFichas", "btnToggleDashboard", "btnToggleReportesRapidos"]
  },
  {
    titulo: "Gestión de Obras",
    ids: ["btnToggleNuevaObra", "btnEditarObraGeneral", "btnToggleAsignarSupervisores", "btnTogglePendientesSupervisor", "btnToggleAvancesSemanales", "btnToggleFotos", "btnToggleExpedientes"]
  },
  {
    titulo: "Control y Atención Especial",
    ids: ["btnToggleSinEtiqueta", "btnToggleListaNegra", "btnTogglePartidas", "btnToggleCronograma", "btnToggleEntesProcura", "btnToggleOAC", "btnTogglePsicosocial"]
  },
  {
    titulo: "Administración y Perfil",
    ids: ["btnToggleDirectorio", "btnPanelUsuariosAdmin", "btnTogglePermisosAdmin", "btnAccesoSeguridad", "btnImprimir"]
  }
];

function organizarMenuPorCategorias() {
  const barra = document.getElementById("barraBotonesHeader");
  if (!barra || window.__fvrOrganizandoMenu) return;

  if (document.body.classList.contains("sin-sesion")) {
    barra.querySelectorAll(".menu-cat-titulo-fvr").forEach((el) => el.remove());
    return;
  }

  window.__fvrOrganizandoMenu = true;
  try {
    barra.querySelectorAll(".menu-cat-titulo-fvr").forEach((el) => el.remove());

    const ctrlMultivista = document.getElementById("barraControlMultivista");
    const ordenDeseado = [];
    if (ctrlMultivista && ctrlMultivista.parentElement === barra) {
      ordenDeseado.push(ctrlMultivista);
    }

    const esBtnVisibleEnMenu = (b) => {
      if (!b || b.parentElement !== barra) return false;
      if (b.id === "btnImprimir" || b.id === "btnVistaEjecutiva" || b.id === "btnVistaTecnica" || b.id === "btnVistaEntregaPresidencial") return false;
      if (b.style.display === "none" || b.classList.contains("oculto") || b.classList.contains("fvr-perm-oculto")) return false;
      return true;
    };

    const yaEnOrden = new Set(ordenDeseado);
    let esPrimeraCat = true;
    for (const grp of GRUPOS_MENU_FVR) {
      const botonesGrupo = grp.ids
        .map((id) => document.getElementById(id))
        .filter((b) => b && b.parentElement === barra);
      const hayVisibles = botonesGrupo.some(esBtnVisibleEnMenu);
      if (hayVisibles) {
        const hdr = document.createElement("div");
        hdr.className = `menu-cat-titulo-fvr${esPrimeraCat ? " primera-cat" : ""}`;
        hdr.textContent = grp.titulo;
        ordenDeseado.push(hdr);
        esPrimeraCat = false;
      }
      for (const b of botonesGrupo) {
        if (!yaEnOrden.has(b)) {
          ordenDeseado.push(b);
          yaEnOrden.add(b);
        }
      }
    }

    Array.from(barra.children).forEach((el) => {
      if (!yaEnOrden.has(el)) {
        ordenDeseado.push(el);
        yaEnOrden.add(el);
      }
    });

    const frag = document.createDocumentFragment();
    for (const el of ordenDeseado) frag.appendChild(el);
    barra.appendChild(frag);
    inyectarIconosMenuSidebar();
  } finally {
    setTimeout(() => {
      window.__fvrOrganizandoMenu = false;
    }, 80);
  }
}

function simplificarFormularioAsignarObra() {
  const btnNueva = document.getElementById("btnToggleNuevaObra");
  if (btnNueva) btnNueva.textContent = "Asignar Obra";

  const panel = document.getElementById("panelNuevaObra");
  if (!panel || panel.dataset.fvrSimplificado === "1") return;
  panel.dataset.fvrSimplificado = "1";

  const h3 = panel.querySelector("h3");
  if (h3) h3.textContent = "Asignar Nueva Obra (Contrataciones)";

  const form = document.getElementById("formNuevaObra");
  if (!form) return;

  if (!document.getElementById("avisoFlujoAsignarObra")) {
    const aviso = document.createElement("div");
    aviso.id = "avisoFlujoAsignarObra";
    aviso.style.cssText = "padding:10px 12px; border-radius:8px; background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; font-size:0.81rem;";
    aviso.innerHTML =
      `<strong>Flujo Oficial de Alta de Obra:</strong> Contrataciones registra únicamente <strong>1. Identificación y Ubicación</strong> y <strong>2. Empresa Contratista y Gerencia Técnica de Inspección</strong>. ` +
      `Al guardar, la obra llegará automáticamente al <strong>Director de Ejecución de Seguimiento y Control (Ing. Osmel Mejías)</strong> para asignar al Ingeniero Supervisor y activar la carga completa de detalles.`;
    form.insertBefore(aviso, form.firstChild);
  }

  const fieldsets = Array.from(form.querySelectorAll("fieldset"));
  // Fieldset 0: 1. Identificación y Ubicación (SE MANTIENE)
  // Fieldset 1: 2. Estado, Habitabilidad y Cronograma (OCULTO en Contrataciones)
  // Fieldset 2: 3. Actores (SOLO se mantiene Empresa Contratista + Gerencia Técnica de Inspección)
  // Fieldset 3: 4. Metas Físicas y GPS (OCULTO en Contrataciones)
  [fieldsets[1], fieldsets[3]].forEach((fs) => {
    if (!fs) return;
    fs.classList.add("oculto");
    fs.querySelectorAll("[required]").forEach((el) => el.removeAttribute("required"));
  });

  if (fieldsets[2]) {
    const leg = fieldsets[2].querySelector("legend");
    if (leg) leg.innerHTML = "<strong>2. Asignación de Empresa Contratista y Gerencia Técnica de Inspección</strong>";

    [
      "colSupervisorNuevaObra",
      "avisoSupNuevaSoloDG",
      "newObraResidente",
      "newObraResidenteTlf",
      "newObraInspector",
      "newObraInspectorTlf",
      "newObraVocera",
      "newObraVoceraTlf"
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (id === "colSupervisorNuevaObra" || id === "avisoSupNuevaSoloDG") {
        el.classList.add("oculto");
      } else {
        el.closest("div")?.classList.add("oculto");
      }
      el.removeAttribute("required");
    });
  }

  const btnSubmit = form.querySelector('button[type="submit"]');
  if (btnSubmit) btnSubmit.textContent = "Asignar Obra y Enviar a Seguimiento y Control";
}

function esObraPendienteDetallesSupervisor(o) {
  if (!o) return false;
  const sinGps = !o.ubicacion?.esCoordenadaExacta;
  const sinInicio = !o.cronograma?.inicio || o.cronograma.inicio === "Por definir" || o.cronograma.inicio === "—";
  const sinMetas =
    (Number(o.metricas?.totalViviendas) || 0) === 0 &&
    (Number(o.metricas?.edificios) || 0) === 0 &&
    (Number(o.metricas?.instituciones) || 0) === 0;
  return sinGps || sinInicio || sinMetas;
}

function renderizarBandejaFlujoObras() {
  // Las notificaciones de flujo nunca se despliegan automáticamente en pantalla:
  // viven en el menú lateral con su contador en vivo ("Asignar Obras" y "Pendientes por Cargar").
  const box = document.getElementById("bandejaFlujoObrasFVR");
  if (box) box.classList.add("oculto");

  if (!tieneSesionOperativa() || !datosCargadosParaSesion || document.body.classList.contains("sin-sesion")) {
    actualizarBotonYPanelPendientesSupervisor();
    return;
  }

  const auth = window.FVR_AUTH || {};
  const rolEf = String(auth.rolEfectivo || "").toUpperCase();

  if (rolEf === "DIRECTOR_GENERAL" || rolEf === "SUPER_ADMIN") {
    actualizarBotonYPanelAsignarSupervisores();
  }
  actualizarBotonYPanelPendientesSupervisor();
}

function adaptarInterfazAjustesIntegrales() {
  inyectarEstiloBarraConMunicipio();
  iniciarObservadorSesionTopbar();

  // 0. Menú desplegable compacto en la barra superior + Vista única / Multivista + botón "Inicio / Mapa"
  const barra = document.getElementById("barraBotonesHeader");
  const topbarEl = document.querySelector("header.topbar");

  adaptarTopbarLimpia();

  let backdropMenu = document.getElementById("fvrSidebarBackdrop");
  if (!backdropMenu) {
    backdropMenu = document.createElement("div");
    backdropMenu.id = "fvrSidebarBackdrop";
    document.body.appendChild(backdropMenu);
    backdropMenu.addEventListener("click", () => cerrarMenuHeader());
  }

  function cerrarMenuHeader() {
    const b = document.getElementById("barraBotonesHeader");
    const t = document.getElementById("btnToggleMenuHeader");
    b?.classList.remove("menu-abierto");
    document.getElementById("fvrSidebarBackdrop")?.classList.remove("visible");
    if (t) {
      t.classList.remove("abierto");
      t.setAttribute("aria-expanded", "false");
    }
    actualizarEtiquetaBotonMenu();
  }
  window.FVR_CERRAR_MENU = cerrarMenuHeader;

  if (topbarEl && barra && !document.getElementById("btnToggleMenuHeader")) {
    const btnMenu = document.createElement("button");
    btnMenu.type = "button";
    btnMenu.id = "btnToggleMenuHeader";
    btnMenu.className = "btn-menu-desplegable";
    btnMenu.setAttribute("aria-expanded", "false");
    btnMenu.setAttribute("aria-controls", "barraBotonesHeader");
    btnMenu.setAttribute("title", "Abrir / cerrar menú principal");
    btnMenu.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`;
    topbarEl.insertBefore(btnMenu, topbarEl.firstChild);

    btnMenu.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const abierto = barra.classList.toggle("menu-abierto");
      document.getElementById("fvrSidebarBackdrop")?.classList.toggle("visible", abierto);
      btnMenu.classList.toggle("abierto", abierto);
      btnMenu.setAttribute("aria-expanded", abierto ? "true" : "false");
      if (abierto) {
        organizarMenuPorCategorias();
        sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: false });
      }
      actualizarEtiquetaBotonMenu();
    });

    // Barra superior interna del menú: interruptor Multivista + acceso rápido "Solo Inicio"
    if (!document.getElementById("barraControlMultivista")) {
      const ctrlWrap = document.createElement("div");
      ctrlWrap.id = "barraControlMultivista";
      ctrlWrap.className = "barra-control-multivista";
      ctrlWrap.innerHTML = `
        <button type="button" id="btnToggleMultivistaMenu" class="btn-multivista-toggle" aria-pressed="false" title="Actívalo para mantener varios módulos abiertos al mismo tiempo">
          <span class="mv-indicador" aria-hidden="true"></span>
          <span class="mv-texto">Multivista: OFF</span>
        </button>
        <span id="lblEstadoVistasMenu" class="mv-estado-txt">Vista única · Inicio / Mapa activo</span>
        <button type="button" id="btnSoloInicioMenu" class="btn-solo-inicio-menu oculto" title="Cerrar módulos abiertos y dejar solo Inicio / Mapa">
          Solo Inicio
        </button>
      `;
      barra.insertBefore(ctrlWrap, barra.firstChild);

      document.getElementById("btnToggleMultivistaMenu")?.addEventListener("click", (ev) => {
        ev.stopPropagation();
        multivistaActiva = !multivistaActiva;
        actualizarEtiquetaBotonMenu();
        guardarEstadoTrabajoActual();
      });

      document.getElementById("btnSoloInicioMenu")?.addEventListener("click", (ev) => {
        ev.stopPropagation();
        multivistaActiva = false;
        mostrarVistaPrincipal("mapa", { soloInicio: true });
        setTimeout(cerrarMenuHeader, 40);
      });
    }

    // Fase de captura: en Vista única (Multivista OFF), al abrir cualquier otro módulo se desactiva
    // automáticamente Inicio / Mapa y se cierran los demás módulos no seleccionados.
    barra.addEventListener(
      "click",
      (ev) => {
        const btn = ev.target.closest("button");
        if (!btn || document.body.classList.contains("sin-sesion")) return;
        const id = btn.id || "";

        if (
          id === "btnToggleMultivistaMenu" ||
          id === "btnSoloInicioMenu" ||
          id === "btnAccesoSeguridad" ||
          id === "btnImprimir" ||
          id === "btnVistaMapaInicio" ||
          id === "btnVistaFichas" ||
          id === "btnVistaEjecutiva" ||
          id === "btnVistaTecnica" ||
          id === "btnVistaEntregaPresidencial" ||
          String(btn.getAttribute("onclick") || "").toLowerCase().includes("print")
        ) {
          return;
        }

        if (id === "btnEditarObraGeneral" && !obraActual) {
          return;
        }

        const panelesDestino = MAPA_BOTON_PANELES_MENU[id];
        if (panelesDestino) {
          const yaAbierto = esBotonPanelAbierto(id);
          if (!yaAbierto && !multivistaActiva) {
            inicioMapaActivo = false;
            aplicarVisibilidadInicioMapa();
            cerrarPanelesSecundarios(panelesDestino);
          }
          setTimeout(() => sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true }), 45);
        } else {
          // Soporte automático para futuros módulos (Bloques 4, 5 y 6) aún no listados
          if (!multivistaActiva) {
            inicioMapaActivo = false;
            aplicarVisibilidadInicioMapa();
            cerrarPanelesSecundarios();
          }
          setTimeout(() => sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true }), 45);
        }
      },
      true
    );

    // Fase de burbujeo: cerrar el desplegable al elegir opción en Vista única (en Multivista se mantiene abierto para marcar varios)
    barra.addEventListener("click", (ev) => {
      const btn = ev.target.closest("button");
      if (!btn) return;
      const id = btn.id || "";
      if (id === "btnToggleMultivistaMenu") return;

      const esAccionInmediata =
        id === "btnSoloInicioMenu" ||
        id === "btnAccesoSeguridad" ||
        id === "btnImprimir" ||
        String(btn.getAttribute("onclick") || "").toLowerCase().includes("print");

      if (esAccionInmediata || !multivistaActiva) {
        setTimeout(cerrarMenuHeader, 50);
      }
    });

    // Cerrar al hacer clic fuera de la barra superior o presionar Escape
    document.addEventListener("click", (ev) => {
      if (!barra.classList.contains("menu-abierto")) return;
      if (!ev.target.closest("header.topbar")) {
        cerrarMenuHeader();
      }
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && barra.classList.contains("menu-abierto")) {
        cerrarMenuHeader();
      }
    });
  }

  if (barra && !document.getElementById("btnVistaMapaInicio")) {
    const btnInicio = document.createElement("button");
    btnInicio.type = "button";
    btnInicio.id = "btnVistaMapaInicio";
    btnInicio.className = "activo";
    btnInicio.textContent = "Inicio / Mapa";
    const ctrlWrap = document.getElementById("barraControlMultivista");
    if (ctrlWrap && ctrlWrap.nextSibling) {
      barra.insertBefore(btnInicio, ctrlWrap.nextSibling);
    } else {
      barra.appendChild(btnInicio);
    }
    btnInicio.addEventListener("click", () => {
      if (!tienePermiso("ver_obras")) return;
      const haySecundarios = contarPanelesSecundariosAbiertos() > 0;
      if (inicioMapaActivo) {
        if (haySecundarios) {
          // Desactivación manual de Inicio / Mapa
          inicioMapaActivo = false;
          aplicarVisibilidadInicioMapa();
        } else {
          // Evitar pantalla vacía: mantiene Inicio / Mapa y restablece el encuadre general
          modoMapa = "todas";
          actualizarMapa({ reencuadrar: true });
          renderizarResumenMapaInicio();
        }
      } else {
        // Reactivación manual de Inicio / Mapa
        inicioMapaActivo = true;
        if (!multivistaActiva) {
          cerrarPanelesSecundarios();
        }
        modoMapa = "todas";
        aplicarVisibilidadInicioMapa();
        actualizarMapa({ reencuadrar: true });
        renderizarResumenMapaInicio();
      }
      sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
    });
  }

  if (barra && !document.getElementById("btnVistaFichas")) {
    const btnFichas = document.createElement("button");
    btnFichas.type = "button";
    btnFichas.id = "btnVistaFichas";
    btnFichas.textContent = "Fichas";
    btnFichas.title = "Abrir Fichas de Obra (Técnica Integral, Ejecutiva 16:9 y Entrega Presidencial)";
    const refBtnF = document.getElementById("btnToggleSalaSituacional") || document.getElementById("btnVistaMapaInicio");
    if (refBtnF && refBtnF.nextSibling) {
      barra.insertBefore(btnFichas, refBtnF.nextSibling);
    } else {
      barra.appendChild(btnFichas);
    }
    btnFichas.addEventListener("click", () => {
      const pTec = document.getElementById("fichaTecnica");
      const pEj = document.getElementById("fichaEjecutiva");
      const pEnt = document.getElementById("panelFichaEntregaFVR");
      const algunaAbierta = estaPanelVisible(pTec) || estaPanelVisible(pEj) || estaPanelVisible(pEnt);
      if (algunaAbierta) {
        pTec?.classList.add("oculto");
        pEj?.classList.add("oculto");
        pEnt?.classList.add("oculto");
        sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
        return;
      }
      const ordenPref = [ultimaFichaActiva, "tecnica", "ejecutiva", "entrega"].filter(
        (v, idx, arr) => v && arr.indexOf(v) === idx
      );
      const permisoPorFicha = {
        tecnica: "ficha_tecnica",
        ejecutiva: "ficha_ejecutiva",
        entrega: "ficha_entrega"
      };
      const destino = ordenPref.find((k) => tienePermiso(permisoPorFicha[k]));
      if (!destino) {
        alert("Tu perfil no tiene permisos habilitados para visualizar fichas de obra.");
        return;
      }
      mostrarVistaPrincipal(destino);
    });
  }

  // Observador ligero SOLO sobre paneles directos (sin subtree en main/#mapa para evitar bucles con Leaflet)
  if (typeof MutationObserver !== "undefined" && !window.__fvrPanelSyncObs) {
    const panelesObservados = new WeakSet();
    const obsPaneles = new MutationObserver((muts) => {
      const cambioOculto = muts.some((m) => m.target && (m.target.id?.startsWith("panel") || m.target.id === "fichaEjecutiva" || m.target.id === "fichaTecnica"));
      if (cambioOculto) programarSincronizacionMenu();
    });
    const observarPanelDirecto = (el) => {
      if (!el || panelesObservados.has(el)) return;
      panelesObservados.add(el);
      obsPaneles.observe(el, { attributes: true, attributeFilter: ["class"] });
    };

    [
      document.getElementById("fichaEjecutiva"),
      document.getElementById("fichaTecnica"),
      document.getElementById("panelNuevaObra"),
      document.getElementById("panelPersonalizar"),
      document.getElementById("panelReporteCampo")
    ].forEach(observarPanelDirecto);

    const contExtraObs = document.getElementById("contenedorModulosExtra");
    if (contExtraObs) {
      Array.from(contExtraObs.children).forEach(observarPanelDirecto);
      const obsNuevosPaneles = new MutationObserver((muts) => {
        muts.forEach((m) => {
          m.addedNodes.forEach((n) => {
            if (n.nodeType === 1) observarPanelDirecto(n);
          });
        });
      });
      obsNuevosPaneles.observe(contExtraObs, { childList: true });
    }
    window.__fvrPanelSyncObs = obsPaneles;
  }

  const seccionMapa = document.getElementById("seccionMapa");
  if (seccionMapa && !document.getElementById("btnMapaVerTodas")) {
    const headerMapa = seccionMapa.querySelector("div");
    if (headerMapa) {
      headerMapa.style.flexWrap = "wrap";
      headerMapa.style.gap = "8px";
      const wrapBotonesMapa = document.createElement("div");
      wrapBotonesMapa.className = "fvr-mapa-acciones-wrap";
      wrapBotonesMapa.style.display = "flex";
      wrapBotonesMapa.style.alignItems = "center";
      wrapBotonesMapa.style.flexWrap = "wrap";
      wrapBotonesMapa.style.gap = "8px";
      wrapBotonesMapa.innerHTML = `
        <button type="button" id="btnMapaVerTodas" class="secundario" style="padding:4px 10px; font-size:0.76rem;">Ver todas en mapa</button>
        <button type="button" id="btnMapaEnfocarObra" class="secundario" style="padding:4px 10px; font-size:0.76rem;">Enfocar obra seleccionada</button>
      `;
      const infoEl = document.getElementById("infoCoordenada");
      if (infoEl) {
        headerMapa.insertBefore(wrapBotonesMapa, infoEl);
      } else {
        headerMapa.appendChild(wrapBotonesMapa);
      }

      document.getElementById("btnMapaVerTodas")?.addEventListener("click", () => {
        modoMapa = "todas";
        actualizarMapa();
      });
      document.getElementById("btnMapaEnfocarObra")?.addEventListener("click", () => {
        if (!obraActual) return;
        modoMapa = "obra";
        actualizarMapa();
      });
    }

    if (!document.getElementById("panelResumenMapaInicio")) {
      const secRes = document.createElement("section");
      secRes.id = "panelResumenMapaInicio";
      secRes.className = "card";
      secRes.style.borderTop = "4px solid var(--acento)";
      secRes.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <div>
            <h3 style="margin:0;">Resumen del Mapa</h3>
            <small id="resMapaAlcanceTxt" style="color:var(--texto-suave);">Cargando indicadores de las obras visibles en el mapa...</small>
          </div>
          <div id="resMapaAccionesRapidas" style="display:flex; gap:6px; flex-wrap:wrap;"></div>
        </div>
        <div id="resMapaKpisPrincipales" class="kpis-fila"></div>
        <div id="resMapaKpisRol" class="kpis-fila" style="margin-top:10px;"></div>
        <div id="resMapaBloquesDetalle" class="grid-2" style="margin-top:12px;"></div>
      `;
      seccionMapa.insertAdjacentElement("afterend", secRes);
    }
  }

  // 1. Filtro superior: Cascada automática Estado → Municipio → Parroquia
  const selFiltroEstado = document.getElementById("filtroEstado");
  poblarSelectEstadosVE(selFiltroEstado, { incluirTodos: true, valorTodos: "", etiquetaTodos: "Todos los Estados" });
  poblarSelectEstadosVE(document.getElementById("newObraEstado"), { incluirTodos: false, valorActual: "" });

  if (selFiltroEstado && !document.getElementById("filtroMunicipio")) {
    const selFiltroMuni = document.createElement("select");
    selFiltroMuni.id = "filtroMunicipio";
    selFiltroMuni.setAttribute("aria-label", "Filtrar por Municipio");
    selFiltroEstado.insertAdjacentElement("afterend", selFiltroMuni);

    const selFiltroPar = document.createElement("select");
    selFiltroPar.id = "filtroParroquia";
    selFiltroPar.setAttribute("aria-label", "Filtrar por Parroquia");
    selFiltroMuni.insertAdjacentElement("afterend", selFiltroPar);

    const contBarra = selFiltroEstado.closest(".controles-barra");
    contBarra?.classList.add("con-filtro-municipio", "fvr-filtros-compactos");
    if (contBarra && !document.getElementById("fvrFilaFiltrosPrincipal")) {
      const filaPrin = document.createElement("div");
      filaPrin.id = "fvrFilaFiltrosPrincipal";
      filaPrin.className = "fvr-filtros-fila-principal";

      const drawerAv = document.createElement("div");
      drawerAv.id = "fvrDrawerFiltrosAvanzados";
      drawerAv.className = "fvr-drawer-filtros oculto";

      const chipsBar = document.createElement("div");
      chipsBar.id = "fvrChipsFiltrosActivos";
      chipsBar.className = "fvr-chips-filtros oculto";

      const btnToggleFiltros = document.createElement("button");
      btnToggleFiltros.type = "button";
      btnToggleFiltros.id = "btnToggleFiltrosAvanzados";
      btnToggleFiltros.className = "btn-toggle-filtros-fvr";
      btnToggleFiltros.innerHTML = `<span>Filtros</span><span id="badgeCountFiltrosBarra" class="fvr-filtros-badge oculto">0</span><span aria-hidden="true">▾</span>`;

      const btnLimF = document.createElement("button");
      btnLimF.type = "button";
      btnLimF.id = "btnLimpiarFiltrosBarra";
      btnLimF.className = "secundario oculto";
      btnLimF.style.padding = "7px 11px";
      btnLimF.style.fontSize = "0.78rem";
      btnLimF.textContent = "Limpiar";

      const selObraEl = document.getElementById("selectorObra");
      const inpTxtEl = document.getElementById("filtroTexto");
      const selEtqEl = document.getElementById("filtroEtiqueta");

      if (selObraEl) filaPrin.appendChild(selObraEl);
      inicializarSelectorObraCustom();
      if (inpTxtEl) filaPrin.appendChild(inpTxtEl);
      filaPrin.appendChild(btnToggleFiltros);
      filaPrin.appendChild(btnLimF);

      drawerAv.appendChild(selFiltroEstado);
      drawerAv.appendChild(selFiltroMuni);
      drawerAv.appendChild(selFiltroPar);
      if (selEtqEl) drawerAv.appendChild(selEtqEl);

      contBarra.insertBefore(filaPrin, contBarra.firstChild);
      contBarra.appendChild(chipsBar);
      contBarra.appendChild(drawerAv);

      btnToggleFiltros.addEventListener("click", () => {
        const abierto = !drawerAv.classList.toggle("oculto");
        btnToggleFiltros.classList.toggle("abierto", abierto);
      });

      btnLimF.addEventListener("click", () => {
        const selE = document.getElementById("filtroEstado");
        if (selE && !selE.disabled) selE.value = "";
        poblarFiltroMunicipioPrincipal(false);
        const selEt = document.getElementById("filtroEtiqueta");
        if (selEt) selEt.value = "";
        const inpTxt = document.getElementById("filtroTexto");
        if (inpTxt) inpTxt.value = "";
        modoMapa = "todas";
        aplicarFiltros();
      });
    }
    poblarFiltroMunicipioPrincipal(false);
    programarEscaneoSelectoresDelicados();
  }

  // 2. Cascada Estado → Municipio → Parroquia (opcional) en + Nueva Obra
  const inpMuniOld = document.getElementById("newObraMuni");
  if (inpMuniOld && !document.getElementById("newObraMunicipioSel")) {
    const wrapMuni = inpMuniOld.closest("div");
    if (wrapMuni) {
      wrapMuni.innerHTML = `
        <label for="newObraMunicipioSel">Municipio *</label>
        <select id="newObraMunicipioSel" required style="width:100%;"></select>
        <label for="newObraParroquiaSel" style="margin-top:8px;">Parroquia (opcional)</label>
        <select id="newObraParroquiaSel" style="width:100%;"></select>
      `;
      const selEst = document.getElementById("newObraEstado");
      const selMun = document.getElementById("newObraMunicipioSel");
      const selPar = document.getElementById("newObraParroquiaSel");

      const sincronizarNuevaCascada = (mantenerMun = false, mantenerPar = false) => {
        const estV = selEst?.value || "";
        poblarSelectMunicipiosVE(selMun, estV, mantenerMun ? selMun.value : "");
        poblarSelectParroquiasVE(selPar, estV, selMun?.value || "", mantenerPar ? selPar.value : "", { opcional: true });
      };

      sincronizarNuevaCascada(false, false);

      selEst?.addEventListener("change", () => sincronizarNuevaCascada(false, false));
      selMun?.addEventListener("change", () => {
        poblarSelectParroquiasVE(selPar, selEst?.value || "", selMun.value, "", { opcional: true });
      });
      window.addEventListener("fvr:geo-parroquias-listas", () => {
        poblarSelectParroquiasVE(selPar, selEst?.value || "", selMun?.value || "", selPar?.value || "", { opcional: true });
      });
    }
  }

  // 3. Etiquetas y N° de Certificado en + Nueva Obra
  actualizarSelectEtiquetas("filtroEtiqueta", true);
  actualizarSelectEtiquetas("newObraSemaforo", false);

  const selNewSem = document.getElementById("newObraSemaforo");
  if (selNewSem && !document.getElementById("newObraCertificado")) {
    const divCert = document.createElement("div");
    divCert.innerHTML = `
      <label for="newObraCertificado">N° de Certificado de Etiqueta (opcional)</label>
      <input id="newObraCertificado" type="text" placeholder="Ej. HAB-2026-014 o FVR-HAB-009" style="width:100%;" />
      <small id="newObraEmisorHint" style="display:block; margin-top:3px; color:var(--texto-suave);">${textoEmisorPorColor("")}</small>
    `;
    const divFechaInsp = document.createElement("div");
    divFechaInsp.innerHTML = `
      <label for="newObraFechaInspeccion">Fecha de Inspección de Habitabilidad <span id="newObraFechaInspReq" style="color:#dc2626; display:none;">*</span></label>
      <input id="newObraFechaInspeccion" type="date" style="width:100%;" />
      <small style="display:block; margin-top:3px; color:var(--texto-suave);">Obligatoria al registrar un N° de Certificado.</small>
    `;
    selNewSem.closest("div")?.insertAdjacentElement("afterend", divCert);
    divCert.insertAdjacentElement("afterend", divFechaInsp);

    selNewSem.addEventListener("change", () => {
      const hint = document.getElementById("newObraEmisorHint");
      if (hint) hint.textContent = textoEmisorPorColor(selNewSem.value);
    });
    const inpNewCert = document.getElementById("newObraCertificado");
    const syncNewCertReq = () => {
      const tiene = Boolean(inpNewCert?.value.trim());
      const reqStar = document.getElementById("newObraFechaInspReq");
      const inpF = document.getElementById("newObraFechaInspeccion");
      if (reqStar) reqStar.style.display = tiene ? "inline" : "none";
      if (inpF) inpF.required = tiene;
    };
    inpNewCert?.addEventListener("input", syncNewCertReq);
    syncNewCertReq();
  }

  // 4. Tipo de Obra y Uso de Edificación en + Nueva Obra
  const inpNombreNueva = document.getElementById("newObraNombre");
  if (inpNombreNueva && !document.getElementById("newObraCategoria")) {
    const divTipo = document.createElement("div");
    divTipo.innerHTML = `
      <label for="newObraCategoria">Tipo de Obra *</label>
      <select id="newObraCategoria" required style="width:100%;">
        <option value="">— Selecciona tipo de obra —</option>
        ${CATEGORIAS_TIPO_OBRA.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join("")}
      </select>
    `;
    const divUso = document.createElement("div");
    divUso.innerHTML = `
      <label for="newObraUso">Uso / Destino de la Obra *</label>
      <select id="newObraUso" required style="width:100%;">
        <option value="">— Selecciona uso / destino —</option>
        ${USOS_OBRA_CATALOGO.map((u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`).join("")}
      </select>
    `;
    const wrapNom = inpNombreNueva.closest("div");
    wrapNom?.insertAdjacentElement("afterend", divUso);
    wrapNom?.insertAdjacentElement("afterend", divTipo);
  }

  // 5. Ocultar Fecha de Entrega en + Nueva Obra
  const inpEntrega = document.getElementById("newObraEntrega");
  if (inpEntrega) {
    inpEntrega.closest("div")?.classList.add("oculto");
  }

  // 6. Selector de Ingeniero Supervisor + botón "+ Nuevo Supervisor" en + Nueva Obra
  const selInsp = document.getElementById("newObraInspectora");
  if (selInsp && !document.getElementById("newObraSupervisor")) {
    const avisoSoloDG = document.createElement("div");
    avisoSoloDG.id = "avisoSupNuevaSoloDG";
    avisoSoloDG.className = "oculto";
    avisoSoloDG.style.gridColumn = "1 / -1";
    avisoSoloDG.style.padding = "9px 12px";
    avisoSoloDG.style.borderRadius = "8px";
    avisoSoloDG.style.background = "rgba(2, 132, 199, 0.08)";
    avisoSoloDG.style.border = "1px solid #0284c7";
    avisoSoloDG.style.fontSize = "0.8rem";
    avisoSoloDG.innerHTML = `<strong>Asignación de Ingeniero Supervisor:</strong> La obra se registrará como <em>Por asignar</em>. El único rol autorizado para asignar el Ingeniero Supervisor es el <strong>Director de Ejecución de Seguimiento y Control de Obras (Ing. Osmel Mejías)</strong>.`;

    const colSupervisor = document.createElement("div");
    colSupervisor.id = "colSupervisorNuevaObra";
    colSupervisor.style.gridColumn = "1 / -1";
    colSupervisor.style.padding = "10px 12px";
    colSupervisor.style.borderRadius = "8px";
    colSupervisor.style.background = "rgba(15, 44, 89, 0.05)";
    colSupervisor.style.border = "1px solid var(--borde)";
    colSupervisor.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:5px;">
        <label for="newObraSupervisor" style="color:var(--primario); font-weight:700; margin:0;">
          Ingeniero Supervisor Responsable de la Obra (Opcional — Solo Seguimiento y Control)
        </label>
        <button type="button" id="btnMostrarNuevoSupervisor" class="secundario" style="padding:3px 9px; font-size:0.78rem;">
          + Nuevo Supervisor
        </button>
      </div>
      <select id="newObraSupervisor" style="width:100%;">
        <option value="">— Por asignar —</option>
      </select>
      <small style="color:var(--texto-suave); display:block; margin-top:4px;">
        Solo el Director de Ejecución de Seguimiento y Control de Obras (Ing. Osmel Mejías) asigna al Ingeniero Supervisor responsable.
      </small>

      <div id="boxNuevoSupervisor" class="oculto" style="margin-top:10px; padding:12px; border:1px dashed var(--primario); border-radius:8px; background:var(--superficie);">
        <strong style="display:block; font-size:0.86rem; margin-bottom:8px; color:var(--primario);">Registrar Nuevo Ingeniero Supervisor en el Directorio</strong>
        <div class="grid-2" style="gap:8px;">
          <div>
            <label for="newSupNombre">Nombre y Apellido *</label>
            <input id="newSupNombre" type="text" placeholder="Ej. Ing. Carlos Pérez" style="width:100%;" />
          </div>
          <div>
            <label for="newSupCedula">Cédula *</label>
            <input id="newSupCedula" type="text" placeholder="Ej. V-12345678" style="width:100%;" />
          </div>
          <div>
            <label for="newSupTlf">Teléfono *</label>
            <input id="newSupTlf" type="text" placeholder="Ej. 0414-0000000" style="width:100%;" />
          </div>
          <div>
            <label for="newSupCiv">Número CIV</label>
            <input id="newSupCiv" type="text" placeholder="Ej. CIV-145230" style="width:100%;" />
          </div>
          <div style="grid-column: 1 / -1;">
            <label for="newSupCorreo">Correo Electrónico</label>
            <input id="newSupCorreo" type="email" placeholder="supervisor@fvr.gob.ve" style="width:100%;" />
          </div>
        </div>
        <div style="margin-top:10px; display:flex; gap:8px;">
          <button type="button" id="btnGuardarNuevoSupervisor" style="background:#16a34a; padding:6px 12px;">Guardar Supervisor</button>
          <button type="button" id="btnCancelarNuevoSupervisor" class="secundario" style="padding:6px 12px;">Cancelar</button>
        </div>
      </div>
    `;
    const gridActores = selInsp.closest(".grid-2");
    if (gridActores) {
      gridActores.insertBefore(avisoSoloDG, gridActores.firstChild);
      gridActores.insertBefore(colSupervisor, avisoSoloDG.nextSibling);
    }

    const boxSup = document.getElementById("boxNuevoSupervisor");
    document.getElementById("btnMostrarNuevoSupervisor")?.addEventListener("click", () => boxSup?.classList.toggle("oculto"));
    document.getElementById("btnCancelarNuevoSupervisor")?.addEventListener("click", () => boxSup?.classList.add("oculto"));
    document.getElementById("btnGuardarNuevoSupervisor")?.addEventListener("click", async () => {
      const nom = document.getElementById("newSupNombre").value.trim();
      if (!nom) {
        alert("Ingresa el Nombre y Apellido del Ingeniero Supervisor.");
        return;
      }
      const res = await crearNuevoSupervisor({
        nombre: nom,
        cedula: document.getElementById("newSupCedula").value,
        telefono: document.getElementById("newSupTlf").value,
        civ: document.getElementById("newSupCiv").value,
        correo: document.getElementById("newSupCorreo").value
      });
      if (!res.ok) {
        alert("Error creando supervisor: " + (res.error || "Verifica los datos"));
        return;
      }
      catalogos.supervisores.push(res.supervisor);
      catalogos.supervisores.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
      renderizarSelectSupervisores(catalogos.supervisores, res.supervisor.id);
      ["newSupNombre", "newSupCedula", "newSupTlf", "newSupCiv", "newSupCorreo"].forEach((id) => {
        document.getElementById(id).value = "";
      });
      boxSup?.classList.add("oculto");
      alert("Ingeniero Supervisor registrado y seleccionado.");
    });
  }

  // 7. Metas Físicas en + Nueva Obra
  const inpEdif = document.getElementById("newObraEdif");
  if (inpEdif && !document.getElementById("newObraModulos")) {
    const lblEdif = inpEdif.closest("div")?.querySelector("label");
    if (lblEdif) lblEdif.textContent = "Edificios / Torres / Bloques";
    const lblAptos = document.getElementById("newObraAptos")?.closest("div")?.querySelector("label");
    if (lblAptos) lblAptos.textContent = "Apartamentos (en edificios)";
    const lblCasas = document.getElementById("newObraCasas")?.closest("div")?.querySelector("label");
    if (lblCasas) lblCasas.textContent = "Casas a intervenir";

    const divMod = document.createElement("div");
    divMod.innerHTML = `
      <label for="newObraModulos">Módulos en Edificios (opcional)</label>
      <input id="newObraModulos" type="number" min="0" value="0" style="width:100%;" />
    `;
    inpEdif.closest("div")?.insertAdjacentElement("afterend", divMod);

    const divViv = document.createElement("div");
    divViv.innerHTML = `
      <label for="newObraViviendasAuto" style="color:var(--primario);">Total Viviendas (Aptos + Casas — Auto)</label>
      <input id="newObraViviendasAuto" type="number" readonly value="0" style="width:100%; background:#f1f5f9; font-weight:700;" />
    `;
    divMod.insertAdjacentElement("afterend", divViv);

    const recalcVivNueva = () => {
      const a = Number(document.getElementById("newObraAptos")?.value) || 0;
      const c = Number(document.getElementById("newObraCasas")?.value) || 0;
      const el = document.getElementById("newObraViviendasAuto");
      if (el) el.value = String(a + c);
    };
    document.getElementById("newObraAptos")?.addEventListener("input", recalcVivNueva);
    document.getElementById("newObraCasas")?.addEventListener("input", recalcVivNueva);
  }

  // 8. Botón "Agregar Ubicación en Mapa (Opcional)" dentro de + Nueva Obra
  const btnGps = document.getElementById("btnGpsNuevaObra");
  if (btnGps && !document.getElementById("btnToggleMapaNuevaObra")) {
    const btnToggleMap = document.createElement("button");
    btnToggleMap.type = "button";
    btnToggleMap.id = "btnToggleMapaNuevaObra";
    btnToggleMap.className = "secundario";
    btnToggleMap.style.borderColor = "#0284c7";
    btnToggleMap.style.color = "#0369a1";
    btnToggleMap.textContent = "Agregar Ubicación en Mapa (Opcional)";
    btnGps.insertAdjacentElement("beforebegin", btnToggleMap);

    const btnLim = document.createElement("button");
    btnLim.type = "button";
    btnLim.id = "btnLimpiarGpsNuevaObra";
    btnLim.className = "secundario";
    btnLim.textContent = "Limpiar Coordenadas";
    btnLim.style.marginLeft = "6px";
    btnGps.insertAdjacentElement("afterend", btnLim);

    const wrapMap = document.createElement("div");
    wrapMap.id = "wrapMapaNuevaObra";
    wrapMap.className = "oculto";
    wrapMap.style.marginTop = "10px";
    wrapMap.innerHTML = `
      <small style="display:block; color:var(--texto-suave); margin-bottom:4px;">
        Haz clic en el mapa para fijar el punto exacto de la obra, arrastra el pin o usa tu GPS actual.
      </small>
      <div id="mapaPickerNuevaObra" class="mapa-picker-fvr"></div>
    `;
    btnGps.closest("div")?.insertAdjacentElement("afterend", wrapMap);

    pickerNuevaObra = crearControlMapaPicker({
      mapElId: "mapaPickerNuevaObra",
      latInputId: "newObraLat",
      lngInputId: "newObraLng",
      estadoElId: "newObraEstado",
      limpiarBtnId: "btnLimpiarGpsNuevaObra"
    });

    btnToggleMap.addEventListener("click", () => {
      wrapMap.classList.toggle("oculto");
      if (!wrapMap.classList.contains("oculto")) {
        pickerNuevaObra.inicializar(
          document.getElementById("newObraLat")?.value || null,
          document.getElementById("newObraLng")?.value || null,
          document.getElementById("newObraEstado")?.value || "CARACAS"
        );
      }
    });
  }

  // 9. Ingeniero Supervisor, Tipo/Uso y Total Viviendas en Ficha Ejecutiva y Técnica
  const ejContratista = document.getElementById("ejContratista");
  if (ejContratista && !document.getElementById("ejSupervisor")) {
    const pSup = document.createElement("div");
    pSup.style.fontSize = "0.84rem";
    pSup.style.marginTop = "4px";
    pSup.innerHTML = `Ing. Supervisor: <strong id="ejSupervisor">—</strong>`;
    ejContratista.parentElement?.insertAdjacentElement("afterend", pSup);

    const pTipo = document.createElement("div");
    pTipo.style.fontSize = "0.8rem";
    pTipo.style.marginTop = "4px";
    pTipo.style.opacity = "0.92";
    pTipo.innerHTML = `Tipo / Uso: <strong id="ejTipoUso">—</strong>`;
    pSup.insertAdjacentElement("afterend", pTipo);
  }

  const ejAptos = document.getElementById("ejAptos");
  if (ejAptos && !document.getElementById("ejViviendasBox")) {
    const kpiCont = ejAptos.closest(".kpis-fila") || ejAptos.parentElement?.parentElement;
    if (kpiCont) {
      const boxViv = document.createElement("div");
      boxViv.id = "ejViviendasBox";
      boxViv.className = "kpi-box";
      boxViv.style.borderTopColor = "#d4a017";
      boxViv.innerHTML = `<small>Viviendas (Aptos + Casas)</small><div id="ejViviendasTotal"><strong>0</strong></div>`;
      kpiCont.insertBefore(boxViv, kpiCont.firstChild);
    }
  }

  const tecInspectora = document.getElementById("tecInspectora");
  if (tecInspectora && !document.getElementById("tecSupervisor")) {
    const pSupTec = document.createElement("div");
    pSupTec.style.marginTop = "4px";
    pSupTec.innerHTML = `<strong>Ingeniero Supervisor Responsable:</strong> <span id="tecSupervisor">—</span>`;
    tecInspectora.parentElement?.insertAdjacentElement("afterend", pSupTec);
  }

  // 10. Leyenda de colores de etiquetas debajo del mapa principal
  const infoCoord = document.getElementById("infoCoordenada");
  if (infoCoord && !document.getElementById("leyendaEtiquetasMapa")) {
    const ley = document.createElement("div");
    ley.id = "leyendaEtiquetasMapa";
    ley.className = "leyenda-etiquetas-mapa";
    ley.innerHTML = `
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#dc2626;border-color:#7f1d1d;"></span><strong>Roja:</strong> Crítico</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#eab308;border-color:#854d0e;"></span><strong>Amarilla:</strong> Alerta</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#16a34a;border-color:#14532d;"></span><strong>Verde:</strong> Habitable</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#ffffff;border-color:#0f172a;"></span><strong>Blanca (Cert. FVR):</strong> Culminada y entregada</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#64748b;border-color:#334155;"></span><strong>Gris:</strong> Pendiente evaluación</span>
    `;
    const mapaDiv = document.getElementById("mapa");
    if (mapaDiv) {
      mapaDiv.insertAdjacentElement("afterend", ley);
    } else {
      infoCoord.insertAdjacentElement("afterend", ley);
    }
  }

  // 11. Botón Unificado "Editar Obra" (Datos Generales + Edificios/Casas + Armador Ficha Entrega Presidencial)
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (barra && !document.getElementById("btnEditarObraGeneral")) {
    const btnEd = document.createElement("button");
    btnEd.type = "button";
    btnEd.id = "btnEditarObraGeneral";
    btnEd.textContent = "Editar Obra";
    const refBtn = document.getElementById("btnToggleNuevaObra");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btnEd, refBtn.nextSibling);
    } else {
      barra.appendChild(btnEd);
    }

    btnEd.addEventListener("click", () => {
      const panel = document.getElementById("panelEditarObraGeneral");
      if (!panel) return;
      if (!obraActual) {
        alert("Selecciona primero una obra.");
        return;
      }
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        poblarFormularioEditarObra(obraActual);
        cambiarTabEditarObra("general");
      }
    });
  }

  if (contExtra && !document.getElementById("panelEditarObraGeneral")) {
    const secEd = document.createElement("section");
    secEd.id = "panelEditarObraGeneral";
    secEd.className = "contenedor oculto";
    secEd.innerHTML = `
      <div class="card" style="border-top: 5px solid #0f766e;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Editar Obra (Datos Generales, Edificios / Casas y Ficha de Entrega Presidencial)</h3>
            <small id="editObraSubtitulo" style="color:var(--texto-suave);">—</small>
          </div>
          <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center;">
            <button type="button" id="btnMoverObraListaNegra" class="oculto" style="background:#0f172a; padding:6px 11px; font-size:0.78rem;">Mover a Lista Negra</button>
            <button type="button" id="btnCerrarEditarObra" class="secundario">Cerrar</button>
          </div>
        </div>

        <div id="boxConfirmarMoverListaNegra" class="oculto" style="margin-top:12px; padding:12px 14px; border-radius:9px; border:2px solid #0f172a; background:#f8fafc;">
          <strong style="display:block; color:#0f172a; font-size:0.9rem; margin-bottom:6px;">Trasladar Obra a Lista Negra (Sin Atender / Cancelada)</strong>
          <small style="display:block; color:#334155; margin-bottom:10px;">Esta obra se guardará en <code>public.obras_sin_atender</code> con su justificación técnica para consulta sin afectar KPIs ni el mapa operativo.</small>
          <div class="grid-2" style="gap:8px;">
            <div style="grid-column: 1 / -1;"><label for="lnMoverMotivoInp">Motivo Técnico Principal *</label><input id="lnMoverMotivoInp" type="text" placeholder="Ej. Obra cancelada / Fuera de competencia técnica / Atendida por otro ente" style="width:100%;" /></div>
            <div style="grid-column: 1 / -1;"><label for="lnMoverJustifInp">Justificación Técnica Detallada</label><textarea id="lnMoverJustifInp" rows="2" placeholder="Describe las razones técnicas o administrativas del traslado a Lista Negra..." style="width:100%;"></textarea></div>
            <div style="grid-column: 1 / -1;"><label style="display:inline-flex; align-items:center; gap:7px; font-weight:600; cursor:pointer; margin:0;"><input id="lnMoverEliminarObrasChk" type="checkbox" checked style="width:16px; height:16px; margin:0;" /><span>Retirar esta obra de <strong>public.obras</strong> (para que deje de sumar en indicadores, mapa y conteo general)</span></label></div>
          </div>
          <div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnConfirmarMoverLN" style="background:#dc2626; padding:6px 12px; font-size:0.8rem;">Confirmar Traslado a Lista Negra</button>
            <button type="button" id="btnCancelarMoverLN" class="secundario" style="padding:6px 12px; font-size:0.8rem;">Cancelar</button>
          </div>
        </div>

        <div id="avisoSoloLecturaEditarObra" class="oculto" style="margin-top:12px; padding:10px 14px; border-radius:8px; background:#fef9c3; border:1px solid #fde047; color:#854d0e; font-size:0.82rem; line-height:1.45;"></div>

        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; padding-bottom:10px; border-bottom:1px solid var(--borde);">
          <button type="button" id="tabEditObraGeneral" class="secundario" style="padding:6px 12px; font-size:0.8rem; font-weight:700; background:#0f766e; color:#ffffff; border-color:#0f766e;">1. Datos Generales y Mapa</button>
          <button type="button" id="tabEditObraEdificios" class="secundario" style="padding:6px 12px; font-size:0.8rem; font-weight:700;">2. Edificios / Casas y Datos Comunitarios</button>
          <button type="button" id="tabEditObraEntrega" class="secundario" style="padding:6px 12px; font-size:0.8rem; font-weight:700;">3. Armar Ficha Entrega Presidencial</button>
        </div>

        <div id="vistaEditObraGeneral">
        <form id="formEditarObraGeneral" style="margin-top:14px; display:flex; flex-direction:column; gap:14px;">
          <div class="grid-2">
            <div style="grid-column: 1 / -1;">
              <label for="editObraNombre">Nombre de la Obra *</label>
              <input id="editObraNombre" type="text" required style="width:100%;" />
            </div>
            <div>
              <label for="editObraCategoria">Tipo de Obra *</label>
              <select id="editObraCategoria" required style="width:100%;">
                <option value="">— Selecciona tipo de obra —</option>
                ${CATEGORIAS_TIPO_OBRA.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="editObraUso">Uso / Destino de la Obra *</label>
              <select id="editObraUso" required style="width:100%;">
                <option value="">— Selecciona uso / destino —</option>
                ${USOS_OBRA_CATALOGO.map((u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="editObraEstado">Entidad Federal *</label>
              <select id="editObraEstado" required style="width:100%;"></select>
            </div>
            <div>
              <label for="editObraMunicipioSel">Municipio *</label>
              <select id="editObraMunicipioSel" required style="width:100%;"></select>
            </div>
            <div>
              <label for="editObraParroquiaSel">Parroquia (opcional)</label>
              <select id="editObraParroquiaSel" style="width:100%;"></select>
            </div>
            <div>
              <label for="editObraRef">Ubicación de Referencia</label>
              <input id="editObraRef" type="text" style="width:100%;" />
            </div>
            <div style="grid-column: 1 / -1; display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:10px; align-items:start;">
              <div>
                <label for="editObraSemaforo">Etiqueta Principal de Habitabilidad</label>
                <select id="editObraSemaforo" style="width:100%;"></select>
              </div>
              <div>
                <label for="editObraCertificado">N° de Certificado de Etiqueta</label>
                <input id="editObraCertificado" type="text" placeholder="Ej. HAB-2026-014 o FVR-HAB-009" style="width:100%;" />
                <small id="editObraEmisorHint" style="display:block; margin-top:3px; color:var(--texto-suave);"></small>
              </div>
              <div>
                <label for="editObraFechaInspeccion">Fecha de Inspección de Habitabilidad <span id="editObraFechaInspReq" style="color:#dc2626; display:none;">*</span></label>
                <input id="editObraFechaInspeccion" type="date" style="width:100%;" />
                <small style="display:block; margin-top:3px; color:var(--texto-suave);">Obligatoria al registrar un N° de Certificado (base para edificios/casas).</small>
              </div>
            </div>
            <div style="grid-column: 1 / -1; padding:9px 11px; border:1px dashed var(--borde); border-radius:8px; background:var(--superficie-suave);">
              <strong style="display:block; font-size:0.8rem; color:var(--primario); margin-bottom:5px;">Etiquetas Aplicables en Ficha (marca varias si la obra es mixta; Sin Inspección = GRIS)</strong>
              <div id="editObraEtiquetasChecks" style="display:flex; flex-wrap:wrap; gap:8px;">
                <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;"><input type="checkbox" class="chk-edit-etq" value="ROJO" style="width:15px;height:15px;" /><span class="badge badge-ROJO">ROJA</span></label>
                <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;"><input type="checkbox" class="chk-edit-etq" value="AMARILLO" style="width:15px;height:15px;" /><span class="badge badge-AMARILLO">AMARILLA</span></label>
                <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;"><input type="checkbox" class="chk-edit-etq" value="VERDE" style="width:15px;height:15px;" /><span class="badge badge-VERDE">VERDE</span></label>
                <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;"><input type="checkbox" class="chk-edit-etq" value="BLANCA" style="width:15px;height:15px;" /><span class="badge badge-BLANCA">BLANCA (FVR)</span></label>
                <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;"><input type="checkbox" class="chk-edit-etq" value="GRIS" style="width:15px;height:15px;" /><span class="badge badge-GRIS">SIN ETIQUETA (GRIS)</span></label>
                <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;"><input type="checkbox" class="chk-edit-etq" value="NEGRO" style="width:15px;height:15px;" /><span class="badge badge-NEGRO">NEGRO</span></label>
              </div>
            </div>
            <div>
              <label for="editObraInicio">Fecha de Inicio</label>
              <input id="editObraInicio" type="date" style="width:100%;" />
            </div>
            <div>
              <label for="editObraCulminacion">Fecha de Culminación Contractual</label>
              <input id="editObraCulminacion" type="date" style="width:100%;" />
            </div>
            <div>
              <label for="editObraEstadoObra">Estatus de Ejecución</label>
              <select id="editObraEstadoObra" style="width:100%;">
                <option value="planificada">Planificada</option>
                <option value="en_ejecucion">En ejecución</option>
                <option value="paralizada">Paralizada</option>
                <option value="culminada">Culminada</option>
                <option value="entregada">Entregada</option>
              </select>
            </div>
            <div>
              <label for="editObraFrentes">Frentes de Trabajo Activos</label>
              <input id="editObraFrentes" type="text" placeholder="Ej. Impermeabilización, friso, pintura" style="width:100%;" />
            </div>
            <div style="grid-column: 1 / -1;">
              <label for="editObraObjeto">Objeto / Alcance General de la Obra</label>
              <textarea id="editObraObjeto" rows="2" style="width:100%;"></textarea>
            </div>
          </div>

          <div style="padding:12px; border:1px solid var(--borde); border-radius:9px; background:var(--superficie-suave);">
            <strong style="font-size:0.88rem; display:block; margin-bottom:8px;">Responsables y Actores</strong>

            <div class="grid-2">
              <div>
                <label for="editObraContratista">Empresa Contratista</label>
                <select id="editObraContratista" style="width:100%;"></select>
                <small id="editObraContratistaMetaHint" style="display:block; color:var(--texto-suave); font-size:0.74rem; margin-top:2px;"></small>
              </div>
              <div>
                <label for="editObraInspectora">Gerencia Técnica / Inspectora</label>
                <select id="editObraInspectora" style="width:100%;"></select>
                <small id="editObraInspectoraMetaHint" style="display:block; color:var(--texto-suave); font-size:0.74rem; margin-top:2px;"></small>
              </div>
              <div>
                <label for="editObraResidente">Ingeniero Residente (de la Contratista en esta obra)</label>
                <input id="editObraResidente" type="text" placeholder="Nombre y apellido del Ingeniero Residente" style="width:100%;" />
              </div>
              <div>
                <label for="editObraResidenteCiv">CIV / Colegio Residente</label>
                <input id="editObraResidenteCiv" type="text" placeholder="Ej. CIV-123456" style="width:100%;" />
              </div>
              <div>
                <label for="editObraResidenteTlf">Teléfono Residente (WhatsApp)</label>
                <input id="editObraResidenteTlf" type="text" placeholder="Ej. 0414-0000000" style="width:100%;" />
              </div>
              <div>
                <label for="editObraInspector">Ingeniero Inspector (Contacto Gerencia Técnica)</label>
                <input id="editObraInspector" type="text" placeholder="Nombre del Ingeniero Inspector" style="width:100%;" />
              </div>
              <div>
                <label for="editObraInspectorTlf">Teléfono Inspector</label>
                <input id="editObraInspectorTlf" type="text" placeholder="Ej. 0414-0000000" style="width:100%;" />
              </div>
              <div>
                <label for="editObraPersonalGerencia">Personal de la Gerencia Técnica en esta Obra</label>
                <input id="editObraPersonalGerencia" type="text" placeholder="Ej. Ing. Pedro Ruiz (Estructural) / TSU Ana Díaz (Campo)" style="width:100%;" />
              </div>
              <div>
                <label for="editObraVocera">Vocera Comunal</label>
                <input id="editObraVocera" type="text" style="width:100%;" />
              </div>
              <div>
                <label for="editObraVoceraTlf">Teléfono Vocera</label>
                <input id="editObraVoceraTlf" type="text" style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="padding:12px; border:1px solid var(--borde); border-radius:9px; background:var(--superficie-suave);">
            <strong style="font-size:0.88rem; display:block; margin-bottom:4px;">Metas Físicas (Viviendas = Apartamentos + Casas)</strong>
            <small style="display:block; color:var(--texto-suave); margin-bottom:8px;">Al guardar, se crearán automáticamente en la pestaña <strong>2. Edificios / Casas</strong> los ítems correspondientes a la cantidad de edificios y casas indicados.</small>
            <div class="kpis-fila">
              <div>
                <label for="editObraEdif">Edificios / Torres / Bloques</label>
                <input id="editObraEdif" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraModulos">Módulos (opcional)</label>
                <input id="editObraModulos" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraAptos">Apartamentos (en edificios)</label>
                <input id="editObraAptos" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraCasas">Casas</label>
                <input id="editObraCasas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraViviendasAuto" style="color:var(--primario);">Total Viviendas (Auto)</label>
                <input id="editObraViviendasAuto" type="number" readonly value="0" style="width:100%; background:#f1f5f9; font-weight:700;" />
              </div>
              <div>
                <label for="editObraPersonal">Personal en Obra</label>
                <input id="editObraPersonal" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraFamilias">Familias Beneficiadas</label>
                <input id="editObraFamilias" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraHabitantes">Habitantes Beneficiados</label>
                <input id="editObraHabitantes" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraInst">Instituciones</label>
                <input id="editObraInst" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraAulas">Aulas / Ambientes</label>
                <input id="editObraAulas" type="number" min="0" value="0" style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="padding:12px; border:1px solid #0d9488; border-radius:9px; background:var(--superficie-suave);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:6px;">
              <div>
                <strong style="font-size:0.88rem; color:#0f2c59;">Organización Vecinal / Comunitaria y Resguardo Base (Precarga para Edificios / Casas)</strong>
                <small style="display:block; color:var(--texto-suave); font-size:0.76rem;">Cárgalo una sola vez aquí y quedará precargado en cada edificio o casa (si un edificio tiene otra junta o consejo comunal, puedes editarlo solo en ese ítem).</small>
              </div>
              <button type="button" id="btnAplicarComunitarioATodos" class="secundario" style="border-color:#0d9488; color:#0f766e; padding:5px 10px; font-size:0.76rem;">
                Aplicar Org. Vecinal a TODOS los Edificios / Casas
              </button>
            </div>
            <div class="grid-2">
              <div>
                <label for="editObraComuna">Comuna / Circuito Comunal</label>
                <input id="editObraComuna" type="text" placeholder="Ej. Circuito Darío Vivas Las Vegas" style="width:100%;" />
              </div>
              <div>
                <label for="editObraConsejoComunal">Consejo Comunal</label>
                <input id="editObraConsejoComunal" type="text" placeholder="Ej. Guaracarumbo II / Solidaridad" style="width:100%;" />
              </div>
              <div>
                <label for="editObraCondominio">Condominio / Junta de Condominio (si aplica)</label>
                <input id="editObraCondominio" type="text" placeholder="Ej. Condominio Res. Terrazas del Aeropuerto" style="width:100%;" />
              </div>
              <div>
                <label for="editObraFamiliasEnViviendas">Familias en sus Viviendas (durante la intervención)</label>
                <input id="editObraFamiliasEnViviendas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div style="display:flex; align-items:flex-end;">
                <label style="display:inline-flex; align-items:center; gap:7px; font-size:0.79rem; font-weight:600; cursor:pointer; margin:0 0 6px 0;">
                  <input id="editObraPropagarVaciosChk" type="checkbox" checked style="width:16px; height:16px; margin:0;" />
                  <span>Precargar automáticamente en Edificios / Casas vacíos al guardar</span>
                </label>
              </div>
            </div>
          </div>

          <div style="padding:12px; border:1px solid var(--borde); border-radius:9px; background:var(--superficie-suave);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong style="font-size:0.88rem;">Coordenadas y Ubicación en Mapa</strong>
              <button type="button" id="btnToggleMapaEditObra" class="secundario" style="border-color:#0f766e; color:#0f766e;">
                Agregar / Seleccionar Ubicación en Mapa
              </button>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="editObraLat">Latitud GPS</label>
                <input id="editObraLat" type="number" step="any" placeholder="Ej. 10.4806" style="width:100%;" />
              </div>
              <div>
                <label for="editObraLng">Longitud GPS</label>
                <input id="editObraLng" type="number" step="any" placeholder="Ej. -66.9036" style="width:100%;" />
              </div>
            </div>
            <div id="wrapMapaEditObra" class="oculto" style="margin-top:8px;">
              <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <button type="button" id="btnGpsEditarObra" class="secundario">Usar mi GPS actual</button>
                <button type="button" id="btnLimpiarGpsEditarObra" class="secundario">Limpiar Coordenadas</button>
                <small id="estadoGpsEditarObra" style="color:var(--texto-suave);"></small>
              </div>
              <div id="mapaPickerEditarObra" class="mapa-picker-fvr"></div>
            </div>
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarEditarObra" style="background:#0f766e;">Guardar Cambios de Obra</button>
            <button type="button" id="btnCancelarEditarObra" class="secundario">Cancelar</button>
          </div>
        </form>
        </div>

        <div id="vistaEditObraEdificios" class="oculto" style="margin-top:14px;">
          <div id="slotModBloques"></div>
        </div>

        <div id="vistaEditObraEntrega" class="oculto" style="margin-top:14px;">
          <div id="slotArmadorEntrega"></div>
        </div>
      </div>
    `;
    contExtra.appendChild(secEd);

    document.getElementById("tabEditObraGeneral")?.addEventListener("click", () => cambiarTabEditarObra("general"));
    document.getElementById("tabEditObraEdificios")?.addEventListener("click", () => cambiarTabEditarObra("edificios"));
    document.getElementById("tabEditObraEntrega")?.addEventListener("click", () => cambiarTabEditarObra("entrega"));

    poblarSelectEstadosVE(document.getElementById("editObraEstado"), { incluirTodos: false });
    actualizarSelectEtiquetas("editObraSemaforo", false);

    document.getElementById("editObraEstado")?.addEventListener("change", (ev) => {
      const selMunEd = document.getElementById("editObraMunicipioSel");
      const selParEd = document.getElementById("editObraParroquiaSel");
      poblarSelectMunicipiosVE(selMunEd, ev.target.value, "");
      poblarSelectParroquiasVE(selParEd, ev.target.value, selMunEd?.value || "", "", { opcional: true });
    });

    document.getElementById("editObraMunicipioSel")?.addEventListener("change", (ev) => {
      const estEd = document.getElementById("editObraEstado")?.value || "";
      poblarSelectParroquiasVE(document.getElementById("editObraParroquiaSel"), estEd, ev.target.value, "", { opcional: true });
    });

    window.addEventListener("fvr:geo-parroquias-listas", () => {
      const estEd = document.getElementById("editObraEstado")?.value || "";
      const munEd = document.getElementById("editObraMunicipioSel")?.value || "";
      const selParEd = document.getElementById("editObraParroquiaSel");
      if (selParEd && estEd && munEd) {
        poblarSelectParroquiasVE(selParEd, estEd, munEd, selParEd.value || "", { opcional: true });
      }
    });

    const ORDEN_ETQ_PRIO = ["NEGRO", "ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS"];
    const sincronizarEtiquetasDesdeSelect = (val) => {
      const cls = claseEtiquetaSegura(val || "GRIS");
      document.querySelectorAll("#editObraEtiquetasChecks .chk-edit-etq").forEach((c) => {
        c.checked = c.value === cls;
      });
    };
    const sincronizarSelectDesdeEtiquetas = (changedVal) => {
      const chks = Array.from(document.querySelectorAll("#editObraEtiquetasChecks .chk-edit-etq"));
      if (changedVal === "GRIS") {
        const chkGris = chks.find((c) => c.value === "GRIS");
        if (chkGris?.checked) {
          chks.forEach((c) => { if (c.value !== "GRIS") c.checked = false; });
        }
      } else {
        const chkGris = chks.find((c) => c.value === "GRIS");
        if (chkGris) chkGris.checked = false;
      }
      const marcadas = chks.filter((c) => c.checked).map((c) => c.value);
      const principal = ORDEN_ETQ_PRIO.find((k) => marcadas.includes(k)) || "GRIS";
      if (!marcadas.length) {
        const chkGris = chks.find((c) => c.value === "GRIS");
        if (chkGris) chkGris.checked = true;
      }
      const selS = document.getElementById("editObraSemaforo");
      if (selS) selS.value = principal;
      const hint = document.getElementById("editObraEmisorHint");
      if (hint) hint.textContent = textoEmisorPorColor(principal);
    };

    document.getElementById("editObraSemaforo")?.addEventListener("change", (ev) => {
      const hint = document.getElementById("editObraEmisorHint");
      if (hint) hint.textContent = textoEmisorPorColor(ev.target.value);
      sincronizarEtiquetasDesdeSelect(ev.target.value);
    });

    document.querySelectorAll("#editObraEtiquetasChecks .chk-edit-etq").forEach((chk) => {
      chk.addEventListener("change", () => sincronizarSelectDesdeEtiquetas(chk.value));
    });

    pickerEditarObra = crearControlMapaPicker({
      mapElId: "mapaPickerEditarObra",
      latInputId: "editObraLat",
      lngInputId: "editObraLng",
      estadoElId: "editObraEstado",
      limpiarBtnId: "btnLimpiarGpsEditarObra"
    });

    document.getElementById("btnToggleMapaEditObra")?.addEventListener("click", () => {
      const wrap = document.getElementById("wrapMapaEditObra");
      if (!wrap) return;
      wrap.classList.toggle("oculto");
      if (!wrap.classList.contains("oculto")) {
        pickerEditarObra.inicializar(
          document.getElementById("editObraLat")?.value || null,
          document.getElementById("editObraLng")?.value || null,
          document.getElementById("editObraEstado")?.value || "CARACAS"
        );
      }
    });

    const recalcEditViv = () => {
      const a = Number(document.getElementById("editObraAptos")?.value) || 0;
      const c = Number(document.getElementById("editObraCasas")?.value) || 0;
      const el = document.getElementById("editObraViviendasAuto");
      if (el) el.value = String(a + c);
    };
    document.getElementById("editObraAptos")?.addEventListener("input", recalcEditViv);
    document.getElementById("editObraCasas")?.addEventListener("input", recalcEditViv);

    document.getElementById("btnMoverObraListaNegra")?.addEventListener("click", () => {
      if (!obraActual) return;
      document.getElementById("boxConfirmarMoverListaNegra")?.classList.toggle("oculto");
      document.getElementById("lnMoverMotivoInp")?.focus();
    });
    document.getElementById("btnCancelarMoverLN")?.addEventListener("click", () => {
      document.getElementById("boxConfirmarMoverListaNegra")?.classList.add("oculto");
    });
    document.getElementById("btnConfirmarMoverLN")?.addEventListener("click", async () => {
      if (!obraActual) return;
      const rolMover = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
      if (!["SUPER_ADMIN", "DIRECTOR_GENERAL"].includes(rolMover)) { alert("Solo el Director General o Super Admin pueden trasladar obras a la Lista Negra."); return; }
      const motivo = document.getElementById("lnMoverMotivoInp")?.value.trim() || "";
      const justif = document.getElementById("lnMoverJustifInp")?.value.trim() || "";
      const elimDeObras = Boolean(document.getElementById("lnMoverEliminarObrasChk")?.checked);
      if (!motivo) { alert("Escribe el Motivo Técnico Principal del traslado a Lista Negra."); document.getElementById("lnMoverMotivoInp")?.focus(); return; }
      if (!confirm(`¿Confirmas trasladar "${obraActual.codigo} — ${obraActual.nombre}" a la Lista Negra (Sin Atender)?${elimDeObras ? "\n\nSe retirará de public.obras para que no sume a los indicadores." : ""}`)) return;
      const btnM = document.getElementById("btnConfirmarMoverLN");
      if (btnM) btnM.disabled = true;
      const resM = await moverObraAListaNegra(obraActual, { motivo_tecnico: motivo, justificacion_tecnica: justif, eliminar_de_obras: elimDeObras });
      if (btnM) btnM.disabled = false;
      if (!resM.ok) { alert("Error trasladando obra a Lista Negra: " + (resM.error || "Revisa permisos")); return; }
      alert(resM.advertencia || `Obra trasladada a la Lista Negra correctamente.${resM.eliminadaDeObras ? " Ya no sumará en los indicadores ni en el mapa." : ""}`);
      document.getElementById("lnMoverMotivoInp").value = "";
      document.getElementById("lnMoverJustifInp").value = "";
      document.getElementById("boxConfirmarMoverListaNegra")?.classList.add("oculto");
      secEd.classList.add("oculto");
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(null);
      window.FVR_LISTA_NEGRA?.recargar?.();
    });

    const actualizarHintsEmpresasEditarObra = () => {
      const cid = document.getElementById("editObraContratista")?.value || "";
      const iid = document.getElementById("editObraInspectora")?.value || "";
      const cObj = (catalogos.contratistas || []).find((x) => String(x.id) === String(cid));
      const iObj = (catalogos.inspectoras || []).find((x) => String(x.id) === String(iid));
      const hCon = document.getElementById("editObraContratistaMetaHint");
      const hInsp = document.getElementById("editObraInspectoraMetaHint");
      if (hCon) {
        hCon.textContent = cObj
          ? `Rep. Legal: ${cObj.representante || "Sin registrar"}${cObj.ingeniero_residente ? ` · Residente ref.: ${cObj.ingeniero_residente}` : ""}`
          : "";
      }
      if (hInsp) {
        hInsp.textContent = iObj
          ? `Rep. Legal: ${iObj.representante || "Sin registrar"}${iObj.telefonos ? ` · Tlf: ${iObj.telefonos}` : ""}`
          : "";
      }
    };
    document.getElementById("editObraContratista")?.addEventListener("change", () => {
      actualizarHintsEmpresasEditarObra();
      const cid = document.getElementById("editObraContratista")?.value || "";
      const cObj = (catalogos.contratistas || []).find((x) => String(x.id) === String(cid));
      const inpRes = document.getElementById("editObraResidente");
      const inpCiv = document.getElementById("editObraResidenteCiv");
      const inpTlf = document.getElementById("editObraResidenteTlf");
      if (cObj?.ingeniero_residente && inpRes && !inpRes.value.trim()) inpRes.value = cObj.ingeniero_residente;
      if (cObj?.ingeniero_residente_civ && inpCiv && !inpCiv.value.trim()) inpCiv.value = cObj.ingeniero_residente_civ;
      if (cObj?.ingeniero_residente_telefono && inpTlf && !inpTlf.value.trim()) inpTlf.value = cObj.ingeniero_residente_telefono;
    });
    document.getElementById("editObraInspectora")?.addEventListener("change", actualizarHintsEmpresasEditarObra);

    document.getElementById("btnAplicarComunitarioATodos")?.addEventListener("click", async () => {
      if (!obraActual || !puedeEditarObraUsuario(obraActual)) {
        alert("No tienes permiso para editar los bloques de esta obra.");
        return;
      }
      const datosCom = {
        comuna: document.getElementById("editObraComuna")?.value.trim() || "",
        consejo_comunal: document.getElementById("editObraConsejoComunal")?.value.trim() || "",
        condominio: document.getElementById("editObraCondominio")?.value.trim() || "",
        fecha_inspeccion_habitabilidad: document.getElementById("editObraFechaInspeccion")?.value || ""
      };
      if (!datosCom.comuna && !datosCom.consejo_comunal && !datosCom.condominio && !datosCom.fecha_inspeccion_habitabilidad) {
        alert("Escribe al menos un dato (Comuna, Consejo Comunal, Condominio o Fecha de Inspección) antes de aplicarlo a todos los edificios/casas.");
        return;
      }
      if (!confirm("¿Deseas copiar estos datos de Organización Vecinal / Fecha de Inspección a TODOS los edificios y casas de esta obra?\n\nDespués podrás editar individualmente cualquier edificio que tenga una junta o consejo comunal distinto.")) {
        return;
      }
      const btnA = document.getElementById("btnAplicarComunitarioATodos");
      if (btnA) btnA.disabled = true;
      await actualizarObraGeneral(obraActual.id, {
        comuna: datosCom.comuna || null,
        consejo_comunal: datosCom.consejo_comunal || null,
        condominio: datosCom.condominio || null,
        fecha_inspeccion_habitabilidad: datosCom.fecha_inspeccion_habitabilidad || null
      });
      const rProp = await propagarDatosComunesABloques(obraActual.id, datosCom, { sobrescribir: true });
      if (btnA) btnA.disabled = false;
      if (!rProp.ok) {
        alert("Error aplicando datos comunes: " + (rProp.error || "Verifica permisos"));
        return;
      }
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(obraActual.id);
      alert(`Organización vecinal aplicada correctamente a ${rProp.actualizados} edificio(s)/casa(s).`);
    });

    ["btnCerrarEditarObra", "btnCancelarEditarObra"].forEach((id) => {
      document.getElementById(id)?.addEventListener("click", () => secEd.classList.add("oculto"));
    });

    document.getElementById("btnGpsEditarObra")?.addEventListener("click", () => {
      if (!navigator.geolocation) {
        document.getElementById("estadoGpsEditarObra").textContent = "GPS no disponible en este navegador.";
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          document.getElementById("editObraLat").value = pos.coords.latitude.toFixed(6);
          document.getElementById("editObraLng").value = pos.coords.longitude.toFixed(6);
          document.getElementById("estadoGpsEditarObra").textContent = "Coordenadas GPS capturadas.";
          pickerEditarObra?.actualizarPin(pos.coords.latitude, pos.coords.longitude, true, 16);
        },
        () => {
          document.getElementById("estadoGpsEditarObra").textContent = "No se pudo obtener ubicación GPS.";
        }
      );
    });

    document.getElementById("formEditarObraGeneral")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!obraActual) return;

      const rolEf = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
      if (!puedeEditarObraUsuario(obraActual)) {
        alert(rolEf === "DIRECTOR_GENERAL" ? "Modo solo lectura: el Ing. Osmel Mejías solo edita las obras donde figura asignado como Supervisor. Para asignar supervisores, usa el botón «Asignar Obras» del Menú." : "Solo puedes editar las obras donde figuras como Supervisor asignado.");
        return;
      }
      const latVal = document.getElementById("editObraLat").value.trim();
      const lngVal = document.getElementById("editObraLng").value.trim();

      if (rolEf === "INGENIERO_SUPERVISOR" && (!latVal || !lngVal)) {
        alert("Como Ingeniero Supervisor responsable, la ubicación en el mapa (Latitud y Longitud) es obligatoria para guardar los detalles de la obra.");
        document.getElementById("wrapMapaEditObra")?.classList.remove("oculto");
        pickerEditarObra?.inicializar(null, null, document.getElementById("editObraEstado")?.value || "CARACAS");
        return;
      }

      const etqsMarcadas = Array.from(document.querySelectorAll("#editObraEtiquetasChecks .chk-edit-etq:checked")).map((c) => c.value);
      const semVal = etqsMarcadas.length
        ? (["NEGRO", "ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS"].find((k) => etqsMarcadas.includes(k)) || "GRIS")
        : (document.getElementById("editObraSemaforo").value || "GRIS");
      const certVal = document.getElementById("editObraCertificado").value.trim();
      const fechaInspEditVal = document.getElementById("editObraFechaInspeccion")?.value.trim() || "";
      if (certVal && semVal === "GRIS") {
        alert("Ingresaste un N° de Certificado de Etiqueta. Selecciona el color correspondiente (Roja, Amarilla, Verde o Blanca) para actualizar el registro y el mapa automáticamente.");
        document.getElementById("editObraSemaforo")?.focus();
        return;
      }
      if (certVal && !fechaInspEditVal) {
        alert("Ingresaste un N° de Certificado de Etiqueta. Debes indicar también la Fecha de Inspección de Habitabilidad correspondiente.");
        document.getElementById("editObraFechaInspeccion")?.focus();
        return;
      }

      const muniSel = document.getElementById("editObraMunicipioSel").value.trim();
      const parroq = (document.getElementById("editObraParroquiaSel")?.value || "").trim();
      const muniParroq = parroq ? `${muniSel} / ${parroq}` : muniSel;

      const estEditSel = document.getElementById("editObraEstado").value;
      const estadoParaBD = estEditSel === "CARACAS" ? "DISTRITO CAPITAL" : estEditSel;



      const cambios = {
        nombre: document.getElementById("editObraNombre").value,
        objeto: document.getElementById("editObraObjeto")?.value || null,
        estado_obra: document.getElementById("editObraEstadoObra")?.value || "en_ejecucion",
        frentes_trabajo: document.getElementById("editObraFrentes")?.value || null,
        categoria_obra: document.getElementById("editObraCategoria").value,
        uso_edificacion: document.getElementById("editObraUso").value,
        estado_geografico: estadoParaBD,
        municipio_parroquia: muniParroq,
        ubicacion_referencia: document.getElementById("editObraRef").value,
        semaforo: semVal,
        etiquetas_semaforo: etqsMarcadas.length ? etqsMarcadas : [semVal],
        numero_certificado_etiqueta: certVal || null,
        fecha_inicio: document.getElementById("editObraInicio").value || null,
        fecha_culminacion: document.getElementById("editObraCulminacion").value || null,
        contratista_id: document.getElementById("editObraContratista").value || null,
        empresa_inspeccion_id: document.getElementById("editObraInspectora").value || null,
        residente_nombre: document.getElementById("editObraResidente")?.value || null,
        residente_civ: document.getElementById("editObraResidenteCiv")?.value || null,
        residente_telefono: document.getElementById("editObraResidenteTlf")?.value || null,
        inspector_contacto: document.getElementById("editObraInspector")?.value || null,
        inspector_telefono: document.getElementById("editObraInspectorTlf")?.value || null,
        personal_gerencia_tecnica: document.getElementById("editObraPersonalGerencia")?.value || null,
        vocera_comunal: document.getElementById("editObraVocera")?.value || null,
        vocera_telefono: document.getElementById("editObraVoceraTlf")?.value || null,
        comuna: document.getElementById("editObraComuna")?.value || null,
        consejo_comunal: document.getElementById("editObraConsejoComunal")?.value || null,
        condominio: document.getElementById("editObraCondominio")?.value || null,
        fecha_inspeccion_habitabilidad: document.getElementById("editObraFechaInspeccion")?.value || null,
        familias_en_viviendas: document.getElementById("editObraFamiliasEnViviendas")?.value || 0,
        n_edificios: document.getElementById("editObraEdif").value,
        n_modulos: document.getElementById("editObraModulos").value,
        n_apartamentos: document.getElementById("editObraAptos").value,
        n_casas: document.getElementById("editObraCasas").value,
        n_instituciones: document.getElementById("editObraInst")?.value || 0,
        n_aulas: document.getElementById("editObraAulas")?.value || 0,
        cantidad_personal: document.getElementById("editObraPersonal").value,
        familias_beneficiadas: document.getElementById("editObraFamilias")?.value || 0,
        habitantes_beneficiados: document.getElementById("editObraHabitantes")?.value || 0,
        latitud: latVal,
        longitud: lngVal
      };

      const btn = document.getElementById("btnGuardarEditarObra");
      btn.disabled = true;
      const idEditado = obraActual.id;
      const res = await actualizarObraGeneral(idEditado, cambios);

      if (!res.ok) {
        btn.disabled = false;
        alert("Error al actualizar la obra: " + (res.error || "Revisa los datos"));
        return;
      }

      const cantEdifMeta = Math.max(0, parseInt(cambios.n_edificios, 10) || 0);
      const cantCasasMeta = Math.max(0, parseInt(cambios.n_casas, 10) || 0);
      let resAutoItems = { creados: 0, primerIdCreado: null };
      if ((cantEdifMeta > 0 || cantCasasMeta > 0) && window.FVR_BLOQUES?.asegurarItemsDesdeMetas) {
        resAutoItems = await window.FVR_BLOQUES.asegurarItemsDesdeMetas(idEditado, {
          cantEdificios: cantEdifMeta,
          cantCasas: cantCasasMeta,
          semaforoObra: semVal,
          comunaBase: cambios.comuna || "",
          consejoBase: cambios.consejo_comunal || "",
          condominioBase: cambios.condominio || "",
          fechaInspeccionBase: cambios.fecha_inspeccion_habitabilidad || ""
        });
      }
      if (document.getElementById("editObraPropagarVaciosChk")?.checked) {
        await propagarDatosComunesABloques(idEditado, {
          comuna: cambios.comuna || "",
          consejo_comunal: cambios.consejo_comunal || "",
          condominio: cambios.condominio || "",
          fecha_inspeccion_habitabilidad: cambios.fecha_inspeccion_habitabilidad || ""
        }, { sobrescribir: false });
      }

      btn.disabled = false;

      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(idEditado);

      if (resAutoItems?.creados > 0) {
        alert(
          `Datos generales guardados. Se crearon automáticamente ${resAutoItems.creados} ítem(s) en "2. Edificios / Casas y Datos Comunitarios" para cargar el detalle de cada uno.`
        );
        cambiarTabEditarObra("edificios", { editarBloqueId: resAutoItems.primerIdCreado });
      } else {
        alert("Obra, etiqueta y ubicación en mapa actualizadas exitosamente.");
        secEd.classList.add("oculto");
      }
    });
  }

  simplificarFormularioAsignarObra();
}

function cambiarTabEditarObra(tab = "general", opts = {}) {
  const mapaTabs = {
    general: ["tabEditObraGeneral", "vistaEditObraGeneral"],
    edificios: ["tabEditObraEdificios", "vistaEditObraEdificios"],
    entrega: ["tabEditObraEntrega", "vistaEditObraEntrega"]
  };
  Object.entries(mapaTabs).forEach(([clave, [btnId, vistaId]]) => {
    const activa = clave === tab;
    const btn = document.getElementById(btnId);
    const vis = document.getElementById(vistaId);
    if (vis) vis.classList.toggle("oculto", !activa);
    if (btn) {
      btn.style.background = activa ? "#0f766e" : "";
      btn.style.color = activa ? "#ffffff" : "";
      btn.style.borderColor = activa ? "#0f766e" : "";
    }
  });
  if (tab === "edificios") {
    Promise.resolve(window.FVR_BLOQUES?.cargar?.()).then(() => {
      if (opts?.editarBloqueId) {
        window.FVR_BLOQUES?.editarPorId?.(opts.editarBloqueId);
      }
    });
  } else if (tab === "entrega") {
    window.FVR_FICHA_ENTREGA?.renderizarArmadorEmbebido?.(obraActual);
  }
}

function abrirPanelEditarObraEnTab(tab = "general") {
  if (!obraActual) {
    alert("Selecciona primero una obra en el desplegable superior.");
    document.getElementById("selectorObra")?.focus();
    return;
  }
  const panel = document.getElementById("panelEditarObraGeneral");
  if (!panel) return;
  if (!multivistaActiva) {
    inicioMapaActivo = false;
    aplicarVisibilidadInicioMapa();
    cerrarPanelesSecundarios(["panelEditarObraGeneral"]);
  }
  panel.classList.remove("oculto");
  poblarFormularioEditarObra(obraActual);
  cambiarTabEditarObra(tab);
  sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function poblarFormularioEditarObra(o) {
  if (!o) return;
  document.getElementById("editObraSubtitulo").textContent = `${o.codigo} — ${o.nombre}`;
  document.getElementById("editObraNombre").value = o.nombre || "";
  document.getElementById("editObraCategoria").value = CATEGORIAS_TIPO_OBRA.includes(o.categoriaObra)
    ? o.categoriaObra
    : "Habitabilidad";
  document.getElementById("editObraUso").value = USOS_OBRA_CATALOGO.includes(o.usoEdificacion)
    ? o.usoEdificacion
    : "— Sin uso —";

  const est = normalizarEstadoVE(o.ubicacion?.estado || "CARACAS");
  poblarSelectEstadosVE(document.getElementById("editObraEstado"), { incluirTodos: false, valorActual: est });
  const { municipio, parroquia } = separarMunicipioParroquia(o.ubicacion?.municipioParroquia);
  const selMunEd = document.getElementById("editObraMunicipioSel");
  const selParEd = document.getElementById("editObraParroquiaSel");
  poblarSelectMunicipiosVE(selMunEd, est, municipio);
  poblarSelectParroquiasVE(selParEd, est, selMunEd?.value || municipio, parroquia, { opcional: true });
  document.getElementById("editObraRef").value = o.ubicacion?.referencia === "—" ? "" : (o.ubicacion?.referencia || "");

  const clsSem = claseEtiquetaSegura(o.etiquetaClase);
  const etqsLista = obtenerListaEtiquetasObra(o);
  document.getElementById("editObraSemaforo").value = clsSem;
  document.querySelectorAll("#editObraEtiquetasChecks .chk-edit-etq").forEach((c) => {
    c.checked = etqsLista.includes(c.value);
  });
  const inpEditCertEl = document.getElementById("editObraCertificado");
  inpEditCertEl.value = o.numeroCertificadoEtiqueta || "";
  const syncEditCertReq = () => {
    const tiene = Boolean(inpEditCertEl?.value.trim());
    const reqStar = document.getElementById("editObraFechaInspReq");
    const inpF = document.getElementById("editObraFechaInspeccion");
    if (reqStar) reqStar.style.display = tiene ? "inline" : "none";
    if (inpF) inpF.required = tiene;
  };
  if (!inpEditCertEl.dataset.boundFechaReq) {
    inpEditCertEl.dataset.boundFechaReq = "1";
    inpEditCertEl.addEventListener("input", syncEditCertReq);
  }
  syncEditCertReq();
  document.getElementById("editObraEmisorHint").textContent = textoEmisorPorColor(clsSem);

  const rolEd = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
  const puedeEdActual = puedeEditarObraUsuario(o);
  const avisoRo = document.getElementById("avisoSoloLecturaEditarObra");
  const formEd = document.getElementById("formEditarObraGeneral");
  const btnGuardarEd = document.getElementById("btnGuardarEditarObra");
  const btnMoverLn = document.getElementById("btnMoverObraListaNegra");
  document.getElementById("boxConfirmarMoverListaNegra")?.classList.add("oculto");
  if (btnMoverLn) btnMoverLn.classList.toggle("oculto", !["SUPER_ADMIN", "DIRECTOR_GENERAL"].includes(rolEd));
  if (avisoRo) {
    if (!puedeEdActual) {
      avisoRo.classList.remove("oculto");
      avisoRo.innerHTML = rolEd === "DIRECTOR_GENERAL"
        ? `<strong>Modo Solo Lectura:</strong> Como Director de Ejecución de Seguimiento y Control (Ing. Osmel Mejías), solo puedes editar las obras donde figuras asignado como Supervisor (Supervisor actual: <strong>${escaparHtml(o.actores?.ingenieroSupervisor || "Por asignar")}</strong>). Para asignar o reasignar supervisores, utiliza el botón <strong>Asignar Obras</strong> en el Menú.`
        : `<strong>Modo Solo Lectura:</strong> No estás asignado como Supervisor de esta obra.`;
    } else {
      avisoRo.classList.add("oculto");
      avisoRo.innerHTML = "";
    }
  }
  if (formEd) {
    formEd.querySelectorAll("input, select, textarea").forEach((el) => { el.disabled = !puedeEdActual; });
    const btnMapaEd = document.getElementById("btnToggleMapaEditObra");
    if (btnMapaEd) btnMapaEd.disabled = !puedeEdActual;
  }
  if (btnGuardarEd) btnGuardarEd.classList.toggle("oculto", !puedeEdActual);

  const fIni = String(o.cronograma?.inicio || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  const fCul = String(o.cronograma?.culminacion || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  document.getElementById("editObraInicio").value = fIni;
  document.getElementById("editObraCulminacion").value = fCul;

  renderizarSelectContratistas(catalogos.contratistas, o.actores?.contratistaId || "");
  renderizarSelectInspectoras(catalogos.inspectoras, o.actores?.inspectoraId || "");

  const limpiarGuion = (v) => (!v || v === "—" ? "" : v);
  if (document.getElementById("editObraObjeto")) document.getElementById("editObraObjeto").value = limpiarGuion(o.objeto);
  if (document.getElementById("editObraEstadoObra")) {
    const estOb = String(o.estatus || "planificada").toLowerCase();
    document.getElementById("editObraEstadoObra").value = ["planificada", "en_ejecucion", "paralizada", "culminada", "entregada"].includes(estOb) ? estOb : "en_ejecucion";
  }
  if (document.getElementById("editObraFrentes")) document.getElementById("editObraFrentes").value = limpiarGuion(o.tecnico?.frentesTrabajo);
  if (document.getElementById("editObraResidente")) document.getElementById("editObraResidente").value = limpiarGuion(o.actores?.residente);
  if (document.getElementById("editObraResidenteCiv")) document.getElementById("editObraResidenteCiv").value = limpiarGuion(o.actores?.residenteCiv);
  if (document.getElementById("editObraResidenteTlf")) document.getElementById("editObraResidenteTlf").value = limpiarGuion(o.actores?.residenteTelefono);
  if (document.getElementById("editObraInspector")) document.getElementById("editObraInspector").value = limpiarGuion(o.actores?.inspector);
  if (document.getElementById("editObraInspectorTlf")) document.getElementById("editObraInspectorTlf").value = limpiarGuion(o.actores?.inspectorTelefono);
  if (document.getElementById("editObraPersonalGerencia")) document.getElementById("editObraPersonalGerencia").value = limpiarGuion(o.actores?.personalGerenciaTecnica);
  if (document.getElementById("editObraVocera")) document.getElementById("editObraVocera").value = limpiarGuion(o.actores?.vocera);
  if (document.getElementById("editObraVoceraTlf")) document.getElementById("editObraVoceraTlf").value = limpiarGuion(o.actores?.telefonoVocera);

  const hCon = document.getElementById("editObraContratistaMetaHint");
  if (hCon) {
    hCon.textContent = o.actores?.contratista && o.actores.contratista !== "Por asignar"
      ? `Rep. Legal: ${o.actores.representante || "Sin registrar"}`
      : "";
  }
  const hInsp = document.getElementById("editObraInspectoraMetaHint");
  if (hInsp) {
    hInsp.textContent = o.actores?.inspectora && o.actores.inspectora !== "—"
      ? `Rep. Legal: ${o.actores.inspectoraRepresentante || "Sin registrar"}${o.actores.inspectoraTelefonos && o.actores.inspectoraTelefonos !== "—" ? ` · Tlf: ${o.actores.inspectoraTelefonos}` : ""}`
      : "";
  }

  const comEd = o.comunitario || {};
  const limpiarPl = (v) => {
    const s = String(v || "").trim();
    const u = s.toUpperCase();
    return (!s || u === "COMUNA" || u === "CONSEJO COMUNAL" || u === "CONDOMINIO" || u === "—") ? "" : s;
  };
  const primerValorBlq = (campo) => {
    for (const b of (o.bloques || [])) {
      const lim = limpiarPl(b[campo]);
      if (lim) return lim;
    }
    return "";
  };
  if (document.getElementById("editObraComuna")) document.getElementById("editObraComuna").value = limpiarPl(comEd.comuna) || primerValorBlq("comuna");
  if (document.getElementById("editObraConsejoComunal")) document.getElementById("editObraConsejoComunal").value = limpiarPl(comEd.consejoComunal) || primerValorBlq("consejoComunal");
  if (document.getElementById("editObraCondominio")) document.getElementById("editObraCondominio").value = limpiarPl(comEd.condominio) || primerValorBlq("condominio");
  if (document.getElementById("editObraFechaInspeccion")) document.getElementById("editObraFechaInspeccion").value = comEd.fechaInspeccion ? String(comEd.fechaInspeccion).slice(0, 10) : "";
  if (document.getElementById("editObraFamiliasEnViviendas")) document.getElementById("editObraFamiliasEnViviendas").value = Number(comEd.familiasEnViviendas) || 0;
  const btnPropTodos = document.getElementById("btnAplicarComunitarioATodos");
  if (btnPropTodos) btnPropTodos.disabled = !puedeEdActual;

  document.getElementById("editObraEdif").value = o.metricas?.edificios || 0;
  document.getElementById("editObraModulos").value = o.metricas?.modulos || 0;
  document.getElementById("editObraAptos").value = o.metricas?.apartamentos || 0;
  document.getElementById("editObraCasas").value = o.metricas?.casas || 0;
  document.getElementById("editObraViviendasAuto").value = (o.metricas?.apartamentos || 0) + (o.metricas?.casas || 0);
  document.getElementById("editObraPersonal").value = o.metricas?.personal || 0;
  if (document.getElementById("editObraFamilias")) document.getElementById("editObraFamilias").value = o.metricas?.familias || 0;
  if (document.getElementById("editObraHabitantes")) document.getElementById("editObraHabitantes").value = o.metricas?.habitantes || 0;
  if (document.getElementById("editObraInst")) document.getElementById("editObraInst").value = o.metricas?.instituciones || 0;
  if (document.getElementById("editObraAulas")) document.getElementById("editObraAulas").value = o.metricas?.aulas || 0;

  const latEx = o.ubicacion?.latExacta ?? "";
  const lngEx = o.ubicacion?.lngExacta ?? "";
  document.getElementById("editObraLat").value = latEx !== null ? latEx : "";
  document.getElementById("editObraLng").value = lngEx !== null ? lngEx : "";
  document.getElementById("estadoGpsEditarObra").textContent = "";
  document.getElementById("wrapMapaEditObra")?.classList.add("oculto");

  actualizarLabelsPorRol();
}

function aplicarEstilos() {
  // Opción "Personalizar" suspendida: fijar paleta institucional oficial (conservando Modo Azul / Modo Claro)
  estilos.tituloInstitucional = ESTILOS_DEFECTO.tituloInstitucional;
  estilos.colorPrimario = ESTILOS_DEFECTO.colorPrimario;
  estilos.colorAcento = ESTILOS_DEFECTO.colorAcento;

  document.documentElement.style.setProperty("--primario", ESTILOS_DEFECTO.colorPrimario);
  document.documentElement.style.setProperty("--acento", ESTILOS_DEFECTO.colorAcento);
  const esTemaOscuro = estilos.tema !== "claro";
  document.body.classList.toggle("tema-oscuro", esTemaOscuro);
  document.getElementById("panelPersonalizar")?.classList.add("oculto");
  sincronizarVisibilidadTopbarPorSesion();
  sincronizarAparienciaTemaTopbar();

  document.getElementById("topTitulo").textContent = estilos.tituloInstitucional;
  document.getElementById("ejTituloInst").textContent = estilos.tituloInstitucional;
  document.getElementById("ejLema").textContent = estilos.lema;

  document.getElementById("ejSeccionComponentes").classList.toggle("oculto", !estilos.secciones.componentes);
  document.getElementById("ejSeccionFotos").classList.toggle("oculto", !estilos.secciones.fotos);
  document.getElementById("ejSeccionImpacto").classList.toggle("oculto", !estilos.secciones.impacto);
  document.getElementById("tecSeccionBloques").classList.toggle("oculto", !estilos.secciones.bloques);

  document.getElementById("cfgTitulo").value = estilos.tituloInstitucional;
  document.getElementById("cfgLema").value = estilos.lema;
  document.getElementById("cfgColorPrimario").value = estilos.colorPrimario;
  document.getElementById("cfgColorAcento").value = estilos.colorAcento;
  document.getElementById("cfgTema").value = estilos.tema;
  document.getElementById("cfgSecComponentes").checked = estilos.secciones.componentes;
  document.getElementById("cfgSecFotos").checked = estilos.secciones.fotos;
  document.getElementById("cfgSecImpacto").checked = estilos.secciones.impacto;
  document.getElementById("cfgSecBloques").checked = estilos.secciones.bloques;
  refrescarTamanoMapa();
}

function construirLineasMetasPopup(o) {
  const m = o.metricas || {};
  const edif = Number(m.edificios) || 0;
  const mod = Number(m.modulos) || 0;
  const aptos = Number(m.apartamentos) || 0;
  const casas = Number(m.casas) || 0;
  const totalViv = aptos + casas;

  const partes = [];
  if (edif > 0) partes.push(`Edificios: <strong>${edif}</strong>${mod > 0 ? ` (${mod} mód.)` : ""}`);
  if (aptos > 0) partes.push(`Apartamentos: <strong>${aptos}</strong>`);
  if (casas > 0) partes.push(`Casas: <strong>${casas}</strong>`);

  let html = "";
  if (partes.length > 0) {
    html += `<br/>${partes.join(" · ")}`;
  }
  if (totalViv > 0) {
    html += `<br/>Total Viviendas: <strong>${totalViv}</strong>`;
  }
  return html;
}

function construirPopupObraHtml(o) {
  const metasHtml = construirLineasMetasPopup(o);
  const puedeEj = tienePermiso("ficha_ejecutiva");
  const puedeTec = tienePermiso("ficha_tecnica");

  const btns = [];
  if (puedeEj) {
    btns.push(`<button type="button" onclick="window.FVR_APP.seleccionarObraPorId(${o.id}, 'ejecutiva')" style="padding:4px 8px;font-size:0.74rem;background:#0f2c59;color:#fff;border:none;border-radius:6px;cursor:pointer;">Ficha Ejecutiva</button>`);
  }
  if (puedeTec) {
    btns.push(`<button type="button" onclick="window.FVR_APP.seleccionarObraPorId(${o.id}, 'tecnica')" style="padding:4px 8px;font-size:0.74rem;background:#334155;color:#fff;border:none;border-radius:6px;cursor:pointer;">Ficha Técnica</button>`);
  }
  const btnsHtml = btns.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px;">${btns.join("")}</div>` : "";

  return (
    `<strong>${escaparHtml(o.codigo)}</strong> · ${escaparHtml(o.ubicacion.estado)}<br/>` +
    `${escaparHtml(o.nombre)}<br/>` +
    `Tipo / Uso: ${escaparHtml(o.tipologia)}<br/>` +
    `Etiqueta: ${renderBadgesEtiquetasHtml(o, { compacto: true })}` +
    metasHtml +
    `<br/>Ing. Supervisor: ${escaparHtml(o.actores.ingenieroSupervisor)}<br/>` +
    `Avance: <strong>${escaparHtml(o.metricas.avanceTexto)}</strong>` +
    btnsHtml
  );
}

const ZOOM_POR_ESTADO_VE = {
  CARACAS: 11,
  "LA GUAIRA": 11,
  "NUEVA ESPARTA": 11,
  ARAGUA: 10,
  CARABOBO: 10,
  MIRANDA: 10,
  YARACUY: 10,
  TACHIRA: 10,
  TRUJILLO: 10,
  MERIDA: 10,
  COJEDES: 10,
  LARA: 9,
  FALCON: 9,
  PORTUGUESA: 9,
  SUCRE: 9,
  MONAGAS: 9,
  BARINAS: 9,
  ANZOATEGUI: 9,
  "DELTA AMACURO": 9,
  ZULIA: 8,
  GUARICO: 8,
  APURE: 8,
  BOLIVAR: 7,
  AMAZONAS: 7
};

function esCoordenadaVenezuelaValida(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 0.5 && lat <= 13.0 && lng >= -74.0 && lng <= -59.0;
}

function actualizarMapa({ reencuadrar = true } = {}) {
  const mapaEl = document.getElementById("mapa");
  if (!window.L || !mapaEl) return;
  // Evitar inicializar o encuadrar cuando el mapa aún está oculto (0x0 px)
  if (document.body.classList.contains("sin-sesion") || mapaEl.offsetWidth === 0 || mapaEl.offsetHeight === 0) {
    return;
  }

  const listaMapa = filtradas || [];
  const fEstado = document.getElementById("filtroEstado")?.value || "";
  const fMuni = document.getElementById("filtroMunicipio")?.value || "";
  const fParroq = document.getElementById("filtroParroquia")?.value || "";

  if (!mapa) {
    mapa = L.map("mapa", { maxZoom: 20 }).setView([8.2, -66.2], 6);
    agregarCapasBaseMapa(mapa, { collapsed: true });
    capaMarcadores = L.layerGroup().addTo(mapa);
  }

  mapa.invalidateSize(false);
  capaMarcadores.clearLayers();

  if (modoMapa === "obra" && !obraActual) {
    modoMapa = "todas";
  }

  const btnTodas = document.getElementById("btnMapaVerTodas");
  const btnEnfocar = document.getElementById("btnMapaEnfocarObra");
  if (btnTodas) {
    btnTodas.textContent = `Ver todas en mapa (${listaMapa.length})`;
    btnTodas.classList.toggle("activo", modoMapa === "todas");
  }
  if (btnEnfocar) {
    btnEnfocar.classList.toggle("activo", modoMapa === "obra" && Boolean(obraActual));
    btnEnfocar.disabled = !obraActual;
    btnEnfocar.title = obraActual ? `Enfocar ${obraActual.codigo} en el mapa` : "Selecciona primero una obra";
  }

  if (!tienePermiso("ver_obras")) {
    if (reencuadrar) mapa.setView([8.2, -66.2], 6);
    mapaTieneVistaValidaConObras = false;
    document.getElementById("infoCoordenada").textContent = "Tu perfil no tiene habilitado el atributo 'Ver Obras y Mapa'.";
    return;
  }

  if (modoMapa === "todas") {
    // Si NO hay obras en el municipio o parroquia filtrada, devolver el mapa limpiamente al zoom del Estado seleccionado
    // (y si no hay ningún estado seleccionado, mostrar el mapa general de Venezuela).
    if (!listaMapa.length) {
      const estNorm = normalizarEstadoVE(fEstado);
      const tieneEstado = Boolean(estNorm && estNorm !== "TODOS" && VE_COORDENADAS_ESTADOS[estNorm]);
      const nombreEst = tieneEstado ? (VE_ESTADOS_ETIQUETAS[estNorm] || estNorm) : "";
      const subZonaTxt = [fParroq, fMuni].filter(Boolean).join(", ");

      if (tieneEstado) {
        if (reencuadrar) {
          const zoomEst = ZOOM_POR_ESTADO_VE[estNorm] || 9;
          mapa.setView(VE_COORDENADAS_ESTADOS[estNorm], zoomEst);
        }
        document.getElementById("infoCoordenada").textContent = subZonaTxt
          ? `Sin obras registradas en ${subZonaTxt} — mostrando vista del estado ${nombreEst}.`
          : `Sin obras registradas en ${nombreEst} con los filtros actuales.`;
      } else {
        if (reencuadrar) {
          mapa.setView([8.2, -66.2], 6);
        }
        document.getElementById("infoCoordenada").textContent =
          "Sin obras visibles para tu cartera / filtro actual.";
      }
      return;
    }

    const puntosBounds = [];
    const conteoCentroide = {};
    let conGpsExacto = 0;

    for (const o of listaMapa) {
      let lat = Number(o.ubicacion?.lat);
      let lng = Number(o.ubicacion?.lng);
      const estNorm = normalizarEstadoVE(o.ubicacion?.estado || "CARACAS");
      const [cLat, cLng] = VE_COORDENADAS_ESTADOS[estNorm] || [10.4806, -66.9036];

      const coordExactaValida = Boolean(o.ubicacion?.esCoordenadaExacta && esCoordenadaVenezuelaValida(lat, lng));
      if (!esCoordenadaVenezuelaValida(lat, lng)) {
        lat = cLat;
        lng = cLng;
      }

      if (coordExactaValida) {
        conGpsExacto += 1;
      } else {
        const idxEsp = conteoCentroide[estNorm] || 0;
        conteoCentroide[estNorm] = idxEsp + 1;
        if (idxEsp > 0) {
          const ang = idxEsp * 2.39996;
          const radio = 0.0045 * Math.sqrt(idxEsp);
          lat += radio * Math.cos(ang);
          lng += radio * Math.sin(ang);
        }
      }

      const esActual = obraActual && Number(obraActual.id) === Number(o.id);
      puntosBounds.push([lat, lng]);
      L.marker([lat, lng], {
        icon: crearIconoPinEtiqueta(o.etiquetaClase, true, esActual)
      })
        .addTo(capaMarcadores)
        .bindPopup(construirPopupObraHtml(o));
    }

    if (reencuadrar) {
      if (puntosBounds.length > 1) {
        const maxZoomFiltro = fParroq ? 15 : fMuni ? 14 : fEstado ? (conGpsExacto > 0 ? 14 : 12) : 12;
        mapa.fitBounds(puntosBounds, { padding: [36, 36], maxZoom: maxZoomFiltro });
      } else if (puntosBounds.length === 1) {
        const zoomUno = listaMapa[0].ubicacion?.esCoordenadaExacta ? 16 : 12;
        mapa.setView(puntosBounds[0], zoomUno);
      }
    }
    mapaTieneVistaValidaConObras = true;

    document.getElementById("infoCoordenada").textContent =
      `Mostrando ${listaMapa.length} obra(s) en mapa (${conGpsExacto} con GPS exacto · ${listaMapa.length - conGpsExacto} referenciales)`;
    return;
  }

  const o = obraActual;
  if (!o?.ubicacion) return;
  const estNorm = normalizarEstadoVE(o.ubicacion.estado || "CARACAS");
  const [cLat, cLng] = VE_COORDENADAS_ESTADOS[estNorm] || [10.4806, -66.9036];
  let lat = Number(o.ubicacion.lat);
  let lng = Number(o.ubicacion.lng);
  if (!esCoordenadaVenezuelaValida(lat, lng)) {
    lat = cLat;
    lng = cLng;
  }

  const puntosBounds = [[lat, lng]];
  const markerObra = L.marker([lat, lng], {
    icon: crearIconoPinEtiqueta(o.etiquetaClase, true, true)
  })
    .addTo(capaMarcadores)
    .bindPopup(construirPopupObraHtml(o));

  let bloquesConGps = 0;
  for (const b of o.bloques || []) {
    if (b.tieneGps && esCoordenadaVenezuelaValida(b.lat, b.lng)) {
      bloquesConGps += 1;
      puntosBounds.push([b.lat, b.lng]);
      const esCasa = String(b.tipoUnidad || "").toLowerCase().includes("casa");
      const detallesB = [];
      if (b.modulos > 0) detallesB.push(`Módulos: <strong>${b.modulos}</strong>`);
      if (b.unidadesTotal > 0) detallesB.push(`${esCasa ? "Casas" : "Apartamentos"}: <strong>${b.unidadesTotal}</strong>`);
      if (b.culminadas > 0) detallesB.push(`Culminadas: <strong>${b.culminadas}</strong>`);
      if (b.entregadas > 0) detallesB.push(`Entregadas: <strong>${b.entregadas}</strong>`);

      L.marker([b.lat, b.lng], {
        icon: crearIconoPinEtiqueta(b.etiquetaClase, false, false)
      })
        .addTo(capaMarcadores)
        .bindPopup(
          `<strong>${escaparHtml(b.bloque)}</strong> (${escaparHtml(b.tipoUnidad)})<br/>` +
            `Etiqueta: <strong>${escaparHtml(b.etiqueta)}</strong>` +
            (detallesB.length ? `<br/>${detallesB.join(" · ")}` : "") +
            `<br/>Avance: ${escaparHtml(b.avanceTexto)}`
        );
    }
  }

  if (reencuadrar) {
    if (puntosBounds.length > 1) {
      mapa.fitBounds(puntosBounds, { padding: [36, 36], maxZoom: 17 });
    } else {
      mapa.setView([lat, lng], 16);
      markerObra.openPopup();
    }
  }
  mapaTieneVistaValidaConObras = true;

  const extraBloques = bloquesConGps > 0 ? ` · +${bloquesConGps} edificio(s)/casa(s) geolocalizados` : "";
  document.getElementById("infoCoordenada").textContent = o.ubicacion.esCoordenadaExacta
    ? `GPS exacto obra (${o.codigo}): ${lat.toFixed(5)}, ${lng.toFixed(5)}${extraBloques}`
    : `Centro referencial (${o.ubicacion.estado})${extraBloques}`;
}

let tabAsignarSupActivo = "pendientes";

function obtenerObrasPendientesPorAsignar() {
  return (autorizadas || []).filter(
    (o) => obtenerSupervisoresIdsDeObra(o).length === 0 && (!o.actores?.ingenieroSupervisor || o.actores.ingenieroSupervisor === "Por asignar")
  );
}

function crearInterfazAsignarSupervisores() {
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;
  if (!document.getElementById("estilosAsigSupBtnFVR")) {
    const st = document.createElement("style");
    st.id = "estilosAsigSupBtnFVR";
    st.textContent = `
      #btnToggleAsignarSupervisores { border-bottom: 2.5px solid #0ea5e9 !important; font-weight: 700 !important; }
      .asig-badge-cnt { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; margin-left: 6px; border-radius: 999px; background: #0f172a; color: #f8fafc; font-size: 0.68rem; font-weight: 800; }
      .asig-tab-btn { padding: 6px 12px; font-size: 0.8rem; font-weight: 700; border-radius: 999px; }
      .asig-tab-btn.activa { background: #0f2c59 !important; color: #ffffff !important; border-color: #0f2c59 !important; }
    `;
    document.head.appendChild(st);
  }
  if (!document.getElementById("btnToggleAsignarSupervisores")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleAsignarSupervisores";
    btn.textContent = "Asignar Obras";
    btn.title = "Asignar uno o más Supervisores (ING. / ARQ.) a obras pendientes o existentes";
    const refBtn = document.getElementById("btnToggleNuevaObra") || document.getElementById("btnToggleListaNegra");
    if (refBtn && refBtn.nextSibling) barra.insertBefore(btn, refBtn.nextSibling);
    else barra.appendChild(btn);
    btn.addEventListener("click", () => {
      const panel = document.getElementById("panelAsignarSupervisoresFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) renderizarPanelAsignarSupervisores();
    });
  }
  if (!document.getElementById("panelAsignarSupervisoresFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelAsignarSupervisoresFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #0f2c59;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Asignar Obras — Supervisores de Obra (1 o más por Obra)</h3>
            <small style="color:var(--texto-suave);">Dirección de Ejecución de Seguimiento y Control de Obras · Al asignar, el contador de pendientes se descuenta automáticamente.</small>
          </div>
          <button type="button" id="btnCerrarAsignarSup" class="secundario">Cerrar</button>
        </div>
        <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" id="tabAsigPendientes" class="secundario asig-tab-btn activa">Pendientes por Asignar (0)</button>
            <button type="button" id="tabAsigTodas" class="secundario asig-tab-btn">Todas las Obras (Reasignar / Sumar Co-Supervisor)</button>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; flex:1; max-width:520px; justify-content:flex-end;">
            <select id="asigFiltroEstado" style="min-width:165px;"></select>
            <input id="asigBuscarTexto" type="search" placeholder="Buscar por SEG, nombre, contratista o supervisor..." style="flex:1; min-width:190px;" />
          </div>
        </div>
        <div style="margin-top:12px; overflow-x:auto;">
          <table>
            <thead><tr><th>Obra / Ubicación</th><th>Contratista / Inspección</th><th>Seleccionar Uno o Más Supervisores (ING. / ARQ.)</th><th>Acción</th></tr></thead>
            <tbody id="tbodyAsignarSupervisores"><tr><td colspan="4">Cargando obras...</td></tr></tbody>
          </table>
        </div>
      </div>`;
    contExtra.appendChild(sec);
    poblarSelectEstadosVE(document.getElementById("asigFiltroEstado"), { incluirTodos: true, valorTodos: "", etiquetaTodos: "Todos los Estados" });
    document.getElementById("btnCerrarAsignarSup")?.addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("tabAsigPendientes")?.addEventListener("click", () => { tabAsignarSupActivo = "pendientes"; renderizarPanelAsignarSupervisores(); });
    document.getElementById("tabAsigTodas")?.addEventListener("click", () => { tabAsignarSupActivo = "todas"; renderizarPanelAsignarSupervisores(); });
    document.getElementById("asigFiltroEstado")?.addEventListener("change", renderizarPanelAsignarSupervisores);
    document.getElementById("asigBuscarTexto")?.addEventListener("input", renderizarPanelAsignarSupervisores);
  }
}

function actualizarBotonYPanelAsignarSupervisores() {
  crearInterfazAsignarSupervisores();
  const pendientes = obtenerObrasPendientesPorAsignar();
  const n = pendientes.length;
  const btn = document.getElementById("btnToggleAsignarSupervisores");
  if (btn) { btn.innerHTML = n > 0 ? `Asignar Obras <span class="asig-badge-cnt" title="${n} obra(s) pendiente(s) por asignar">${n}</span>` : "Asignar Obras"; inyectarIconosMenuSidebar(); }
  const tabPend = document.getElementById("tabAsigPendientes");
  if (tabPend) tabPend.textContent = `Pendientes por Asignar (${n})`;
  const panel = document.getElementById("panelAsignarSupervisoresFVR");
  if (panel && !panel.classList.contains("oculto")) renderizarPanelAsignarSupervisores();
}

function renderizarPanelAsignarSupervisores() {
  const tbody = document.getElementById("tbodyAsignarSupervisores");
  if (!tbody) return;
  const auth = window.FVR_AUTH || {};
  const rolEf = String(auth.rolEfectivo || "").toUpperCase();
  const puedeAsig = ROLES_ASIGNAR_SUPERVISOR.has(rolEf);
  const pendientes = obtenerObrasPendientesPorAsignar();
  const tabPend = document.getElementById("tabAsigPendientes");
  const tabTod = document.getElementById("tabAsigTodas");
  if (tabPend) { tabPend.textContent = `Pendientes por Asignar (${pendientes.length})`; tabPend.classList.toggle("activa", tabAsignarSupActivo === "pendientes"); }
  if (tabTod) tabTod.classList.toggle("activa", tabAsignarSupActivo === "todas");
  const baseLista = tabAsignarSupActivo === "pendientes" ? pendientes : (autorizadas || []);
  const fEst = document.getElementById("asigFiltroEstado")?.value || "";
  const q = (document.getElementById("asigBuscarTexto")?.value || "").toLowerCase().trim();
  const filtradasAsig = baseLista.filter((o) => {
    if (fEst && normalizarEstadoVE(o.ubicacion?.estado) !== normalizarEstadoVE(fEst)) return false;
    if (q) {
      const blob = `${o.codigo || ""} ${o.nombre || ""} ${o.ubicacion?.estado || ""} ${o.actores?.contratista || ""} ${o.actores?.inspectora || ""} ${o.actores?.ingenieroSupervisor || ""}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });
  if (!filtradasAsig.length) {
    tbody.innerHTML = tabAsignarSupActivo === "pendientes"
      ? `<tr><td colspan="4" style="color:#15803d; font-weight:700;">¡Excelente! No hay obras pendientes por asignar supervisor con este filtro.</td></tr>`
      : `<tr><td colspan="4">No se encontraron obras bajo este filtro.</td></tr>`;
    return;
  }
  const supsLista = (catalogos.supervisores || []).map((s) => ({ ...s, nombre: formatearNombreSupervisorIng(s.nombre) }));
  tbody.innerHTML = filtradasAsig.map((o) => {
    const idsAct = new Set(obtenerSupervisoresIdsDeObra(o));
    const checksHtml = supsLista.map((s) => {
      const chk = idsAct.has(Number(s.id));
      return `<label style="display:inline-flex; align-items:center; gap:4px; padding:3px 8px; border:1px solid ${chk ? "#0f2c59" : "var(--borde)"}; border-radius:999px; background:${chk ? "rgba(15,44,89,0.10)" : "var(--superficie-suave)"}; font-size:0.72rem; margin:0; cursor:${puedeAsig ? "pointer" : "default"};"><input type="checkbox" class="chk-panel-asig-sup" data-oid="${o.id}" value="${escaparHtml(s.id)}" ${chk ? "checked" : ""} ${puedeAsig ? "" : "disabled"} style="width:13px;height:13px;margin:0;" /><span>${escaparHtml(s.nombre)}</span></label>`;
    }).join("");
    return `
      <tr>
        <td><strong>${escaparHtml(o.codigo)}</strong> · ${escaparHtml(VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(o.ubicacion?.estado)] || o.ubicacion?.estado || "")}<small style="display:block; color:var(--texto-suave);">${escaparHtml(o.nombre)}</small><small style="display:block; color:var(--primario); font-weight:600; margin-top:2px;">Actual: ${escaparHtml(o.actores?.ingenieroSupervisor || "Por asignar")}</small></td>
        <td style="font-size:0.76rem;"><div><strong>Emp:</strong> ${escaparHtml(o.actores?.contratista || "Por asignar")}</div><div><strong>Insp:</strong> ${escaparHtml(o.actores?.inspectora || "Sin asignar")}</div></td>
        <td><div style="display:flex; flex-wrap:wrap; gap:4px; max-width:420px;">${checksHtml}</div></td>
        <td style="white-space:nowrap;">${puedeAsig ? `<button type="button" class="btn-guardar-asig-panel" data-oid="${o.id}" style="background:#0f2c59; padding:5px 10px; font-size:0.76rem;">${idsAct.size ? "Actualizar" : "Asignar y Activar"}</button>` : `<small style="color:var(--texto-suave);">Solo lectura</small>`}</td>
      </tr>`;
  }).join("");
  tbody.querySelectorAll(".btn-guardar-asig-panel").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const oid = Number(btn.getAttribute("data-oid"));
      const idsElegidos = Array.from(tbody.querySelectorAll(`.chk-panel-asig-sup[data-oid="${oid}"]:checked`)).map((c) => Number(c.value)).filter(Boolean);
      if (tabAsignarSupActivo === "pendientes" && !idsElegidos.length) { alert("Marca al menos un Supervisor para asignar a esta obra."); return; }
      if (tabAsignarSupActivo === "todas" && !idsElegidos.length) { if (!confirm("¿Deseas dejar esta obra sin supervisor asignado (volverá a Pendientes por Asignar)?")) return; }
      btn.disabled = true;
      const autor = auth.perfil?.nombre_completo || auth.rolEfectivo || "Director General";
      const res = await guardarSupervisoresObra(oid, idsElegidos, autor);
      btn.disabled = false;
      if (!res.ok) { alert("Error guardando supervisor(es): " + (res.error || "Revisa permisos")); return; }
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(oid);
      actualizarBotonYPanelAsignarSupervisores();
    });
  });
}

function obtenerObrasPendientesDetallesSupervisor() {
  return (autorizadas || []).filter((o) => esObraPendienteDetallesSupervisor(o));
}

function crearInterfazPendientesSupervisor() {
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnTogglePendientesSupervisor")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnTogglePendientesSupervisor";
    btn.className = "fvr-perm-oculto";
    btn.style.display = "none";
    btn.textContent = "Pendientes por Cargar";
    btn.title = "Obras asignadas a ti con detalles pendientes por completar (GPS, fechas, metas / edificios)";
    const refBtn = document.getElementById("btnToggleAsignarSupervisores") || document.getElementById("btnEditarObraGeneral");
    if (refBtn && refBtn.nextSibling) barra.insertBefore(btn, refBtn.nextSibling);
    else barra.appendChild(btn);

    btn.addEventListener("click", () => {
      const panel = document.getElementById("panelPendientesSupervisorFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        renderizarPanelPendientesSupervisor();
      }
    });
  }

  if (!document.getElementById("panelPendientesSupervisorFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelPendientesSupervisorFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Obras Asignadas — Pendientes por Cargar Detalles</h3>
            <small id="pendSupSubtitulo" style="color:var(--texto-suave);">Pulsa <strong>Completar Detalles</strong> en cualquier obra para cargar GPS, fechas, metas, edificios/casas, contactos y residentes.</small>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <input id="pendSupBuscarTexto" type="search" placeholder="Buscar por código, nombre, estado o contratista..." style="min-width:220px; padding:6px 10px; font-size:0.8rem;" />
            <button type="button" id="btnCerrarPendSup" class="secundario">Cerrar</button>
          </div>
        </div>
        <div style="margin-top:12px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Obra / Estado</th>
                <th>Empresa / Inspección</th>
                <th>Pendiente por Cargar</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody id="tbodyPendientesSupervisor">
              <tr><td colspan="4">Cargando obras pendientes...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    document.getElementById("btnCerrarPendSup")?.addEventListener("click", () => {
      sec.classList.add("oculto");
      sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
    });
    document.getElementById("pendSupBuscarTexto")?.addEventListener("input", renderizarPanelPendientesSupervisor);
  }
}

function actualizarBotonYPanelPendientesSupervisor() {
  crearInterfazPendientesSupervisor();
  const auth = window.FVR_AUTH || {};
  const rolEf = String(auth.rolEfectivo || "").toUpperCase();
  const esSup = rolEf === "INGENIERO_SUPERVISOR" && tieneSesionOperativa() && !document.body.classList.contains("sin-sesion");

  const btn = document.getElementById("btnTogglePendientesSupervisor");
  const panel = document.getElementById("panelPendientesSupervisorFVR");

  if (!esSup) {
    if (btn) {
      btn.style.display = "none";
      btn.classList.add("fvr-perm-oculto");
    }
    panel?.classList.add("oculto");
    return;
  }

  const pendientes = obtenerObrasPendientesDetallesSupervisor();
  const n = pendientes.length;
  if (btn) {
    btn.style.display = "";
    btn.classList.remove("fvr-perm-oculto");
    btn.innerHTML =
      n > 0
        ? `Pendientes por Cargar <span class="asig-badge-cnt" title="${n} obra(s) pendiente(s) por completar detalles">${n}</span>`
        : "Pendientes por Cargar";
    inyectarIconosMenuSidebar();
  }
  if (panel && !panel.classList.contains("oculto")) {
    renderizarPanelPendientesSupervisor();
  }
}

function renderizarPanelPendientesSupervisor() {
  const tbody = document.getElementById("tbodyPendientesSupervisor");
  const sub = document.getElementById("pendSupSubtitulo");
  if (!tbody) return;

  const pendientes = obtenerObrasPendientesDetallesSupervisor();
  if (sub) {
    sub.innerHTML = pendientes.length
      ? `Tienes <strong>${pendientes.length} obra(s)</strong> asignadas con detalles por completar. Al guardar GPS, fechas y metas, se descuentan automáticamente del contador.`
      : "Todas tus obras asignadas tienen GPS, fechas y metas completas.";
  }

  const q = (document.getElementById("pendSupBuscarTexto")?.value || "").toLowerCase().trim();
  const filtradasPend = pendientes.filter((o) => {
    if (!q) return true;
    const blob = `${o.codigo || ""} ${o.nombre || ""} ${o.ubicacion?.estado || ""} ${o.actores?.contratista || ""} ${o.actores?.inspectora || ""}`.toLowerCase();
    return blob.includes(q);
  });

  if (!filtradasPend.length) {
    tbody.innerHTML = pendientes.length
      ? `<tr><td colspan="4">No se encontraron obras pendientes para esa búsqueda.</td></tr>`
      : `<tr><td colspan="4" style="color:#15803d; font-weight:700;">¡Al día! No tienes obras pendientes por cargar detalles.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtradasPend
    .map((o) => {
      const faltas = [];
      if (!o.ubicacion?.esCoordenadaExacta) faltas.push("GPS en mapa");
      if (!o.cronograma?.inicio || o.cronograma.inicio === "Por definir") faltas.push("Fechas");
      if ((o.metricas?.totalViviendas || 0) === 0 && (o.metricas?.edificios || 0) === 0 && (o.metricas?.instituciones || 0) === 0) {
        faltas.push("Metas / Edificios");
      }
      return `
        <tr>
          <td>
            <strong>${escaparHtml(o.codigo)}</strong> · ${escaparHtml(o.ubicacion?.estado || "")}
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(o.nombre)}</small>
          </td>
          <td style="font-size:0.78rem;">
            <div><strong>Emp:</strong> ${escaparHtml(o.actores?.contratista || "Por asignar")}</div>
            <div><strong>Insp:</strong> ${escaparHtml(o.actores?.inspectora || "—")}</div>
          </td>
          <td><span class="badge badge-AMARILLO" style="font-size:0.7rem;">${escaparHtml(faltas.join(" · "))}</span></td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn-completar-det-sup fvr-tb-btn-primario" data-oid="${o.id}" style="padding:5px 11px; font-size:0.76rem;">Completar Detalles</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-completar-det-sup").forEach((btn) => {
    btn.addEventListener("click", () => {
      const oid = Number(btn.getAttribute("data-oid"));
      window.FVR_APP.seleccionarObraPorId(oid);
      const panelEd = document.getElementById("panelEditarObraGeneral");
      if (panelEd && obraActual) {
        if (!multivistaActiva) {
          inicioMapaActivo = false;
          aplicarVisibilidadInicioMapa();
          cerrarPanelesSecundarios(["panelEditarObraGeneral"]);
        }
        panelEd.classList.remove("oculto");
        poblarFormularioEditarObra(obraActual);
        cambiarTabEditarObra("general");
        sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
        panelEd.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });
}

function renderizarResumenMapaInicio() {
  const sec = document.getElementById("panelResumenMapaInicio");
  const kpisPrin = document.getElementById("resMapaKpisPrincipales");
  const kpisRol = document.getElementById("resMapaKpisRol");
  const detBloques = document.getElementById("resMapaBloquesDetalle");
  const alcanceTxt = document.getElementById("resMapaAlcanceTxt");
  const accRapidas = document.getElementById("resMapaAccionesRapidas");
  if (!sec || !kpisPrin || !kpisRol || !detBloques) return;

  const lista = filtradas || [];
  const auth = window.FVR_AUTH || {};
  const rolEf = String(auth.rolEfectivo || "ANON").toUpperCase();
  const rolLabel = rolEf.replace(/_/g, " ");

  let sumaPct = 0;
  let conAvance = 0;
  let sumaPctActivas = 0;
  let totEdif = 0;
  let totAptos = 0;
  let totCasas = 0;
  let totFamilias = 0;
  let totHabitantes = 0;
  let totPersonal = 0;
  let conGps = 0;
  let vivCulm = 0;
  let vivEntr = 0;
  let vivPend = 0;
  let sinEtiquetaGris = 0;
  let conPendientesVal = 0;
  let sinReporte7d = 0;
  let sinContratista = 0;
  let sinSupervisor = 0;

  const porEtiqueta = { ROJO: 0, AMARILLO: 0, VERDE: 0, BLANCA: 0, GRIS: 0 };
  const porEstado = {};
  const porEstatus = {};

  for (const o of lista) {
    const pct = Number(o.metricas?.avanceNum) || 0;
    sumaPct += pct;
    if (pct > 0) {
      conAvance += 1;
      sumaPctActivas += pct;
    }

    totEdif += Number(o.metricas?.edificios) || 0;
    totAptos += Number(o.metricas?.apartamentos) || 0;
    totCasas += Number(o.metricas?.casas) || 0;
    totFamilias += Number(o.metricas?.familias) || 0;
    totHabitantes += Number(o.metricas?.habitantes) || 0;
    totPersonal += Number(o.metricas?.personal) || 0;
    if (o.ubicacion?.esCoordenadaExacta) conGps += 1;

    const v = o.metricas?.viviendas;
    if (v) {
      vivCulm += Number(v.culminadas) || 0;
      vivEntr += Number(v.entregadas) || 0;
      vivPend += Number(v.pendientesEntregar) || 0;
    }

    const cls = claseEtiquetaSegura(o.etiquetaClase);
    porEtiqueta[cls] = (porEtiqueta[cls] || 0) + 1;
    if (cls === "GRIS") sinEtiquetaGris += 1;

    if ((Number(o.metricas?.pendientesValidacion) || 0) > 0) conPendientesVal += 1;
    if (o.metricas?.diasSinReporte !== null && o.metricas?.diasSinReporte > 7) sinReporte7d += 1;
    if (!o.actores?.contratistaId) sinContratista += 1;
    if (obtenerSupervisoresIdsDeObra(o).length === 0 && (!o.actores?.ingenieroSupervisor || o.actores.ingenieroSupervisor === "Por asignar")) {
      sinSupervisor += 1;
    }

    const est = o.ubicacion?.estado || "SIN ESTADO";
    if (!porEstado[est]) porEstado[est] = { count: 0, suma: 0 };
    porEstado[est].count += 1;
    porEstado[est].suma += pct;

    const st = formatearEstatusCorto(o.estatus);
    porEstatus[st] = (porEstatus[st] || 0) + 1;
  }

  const totViv = totAptos + totCasas;
  const promGen = lista.length ? (sumaPct / lista.length).toFixed(2).replace(".", ",") : "0,00";
  const promAct = conAvance ? (sumaPctActivas / conAvance).toFixed(2).replace(".", ",") : "0,00";

  if (alcanceTxt) {
    const fEst = document.getElementById("filtroEstado")?.value;
    const fMunRaw = document.getElementById("filtroMunicipio")?.value || "";
    const fMun = fMunRaw.includes("::") ? fMunRaw.split("::").slice(1).join("::") : fMunRaw;
    const fPar = document.getElementById("filtroParroquia")?.value || "";
    const fEtq = document.getElementById("filtroEtiqueta")?.value;
    const partesFiltro = [
      `Perfil: ${rolLabel}`,
      `${lista.length} obra(s) en mapa`,
      fEst ? `Estado: ${fEst}` : null,
      fMun ? `Municipio: ${fMun}` : null,
      fPar ? `Parroquia: ${fPar}` : null,
      fEtq ? `Etiqueta: ${fEtq}` : null
    ].filter(Boolean);
    alcanceTxt.textContent = partesFiltro.join(" · ");
  }

  if (accRapidas) {
    const btns = [];
    if (tienePermiso("ficha_ejecutiva") && obraActual) {
      btns.push(`<button type="button" id="btnResAbrirEjecutiva" style="padding:5px 10px; font-size:0.76rem;">Ver Ficha Ejecutiva</button>`);
    }
    if (tienePermiso("ficha_entrega") && obraActual) {
      btns.push(`<button type="button" id="btnResAbrirEntrega" style="padding:5px 10px; font-size:0.76rem; background:#b45309;">Ficha Entrega Presidencial</button>`);
    }
    if (tienePermiso("ficha_tecnica") && obraActual) {
      btns.push(`<button type="button" id="btnResAbrirTecnica" class="secundario" style="padding:5px 10px; font-size:0.76rem;">Ver Ficha Técnica</button>`);
    }
    accRapidas.innerHTML = btns.join("");
    document.getElementById("btnResAbrirEjecutiva")?.addEventListener("click", () => mostrarVistaPrincipal("ejecutiva"));
    document.getElementById("btnResAbrirEntrega")?.addEventListener("click", () => window.FVR_FICHA_ENTREGA?.abrir?.(obraActual));
    document.getElementById("btnResAbrirTecnica")?.addEventListener("click", () => mostrarVistaPrincipal("tecnica"));
  }

  const desgloseViv = [
    totEdif > 0 ? `${totEdif.toLocaleString("es-VE")} Edif.` : null,
    totAptos > 0 ? `${totAptos.toLocaleString("es-VE")} Aptos` : null,
    totCasas > 0 ? `${totCasas.toLocaleString("es-VE")} Casas` : null
  ].filter(Boolean).join(" · ");

  kpisPrin.innerHTML = `
    <div class="kpi-box">
      <small>Obras en Mapa</small>
      <div><strong>${lista.length.toLocaleString("es-VE")}</strong><small style="text-transform:none;">${conGps} GPS exacto</small></div>
    </div>
    <div class="kpi-box" style="border-top-color:#15803d;">
      <small>Avance Promedio</small>
      <div><strong>${promGen}%</strong><small style="text-transform:none;">Con reporte (${conAvance}): ${promAct}%</small></div>
    </div>
    <div class="kpi-box" style="border-top-color:#d4a017;">
      <small>Total Viviendas en Mapa</small>
      <div><strong>${totViv.toLocaleString("es-VE")}</strong>${desgloseViv ? `<small style="text-transform:none;">${escaparHtml(desgloseViv)}</small>` : ""}</div>
    </div>
    <div class="kpi-box" style="border-top-color:#0369a1;">
      <small>Familias / Habitantes</small>
      <div><strong>${totFamilias.toLocaleString("es-VE")} / ${totHabitantes.toLocaleString("es-VE")}</strong><small style="text-transform:none;">Personal: ${totPersonal.toLocaleString("es-VE")}</small></div>
    </div>
  `;

  const tarjetasRol = [];

  if (tienePermiso("bloques") || tienePermiso("dashboard")) {
    if (vivCulm > 0 || vivEntr > 0 || tienePermiso("bloques")) {
      tarjetasRol.push(`
        <div class="kpi-box" style="border-top-color:#0d9488;">
          <small>Viviendas Culm. / Entregadas</small>
          <div><strong style="color:#0d9488;">${vivCulm.toLocaleString("es-VE")}</strong> / <strong style="color:#15803d;">${vivEntr.toLocaleString("es-VE")}</strong>
          <small style="text-transform:none; color:${vivPend > 0 ? "#b45309" : "#15803d"};">Pend. por entregar: ${vivPend.toLocaleString("es-VE")}</small></div>
        </div>
      `);
    }
  }

  if (tienePermiso("avances")) {
    tarjetasRol.push(`
      <div class="kpi-box" style="border-top-color:${conPendientesVal > 0 ? "#d97706" : "#16a34a"};">
        <small>Seguimiento de Avances</small>
        <div><strong>${conPendientesVal} por validar</strong><small style="text-transform:none; color:${sinReporte7d > 0 ? "#dc2626" : "var(--texto-suave)"};">${sinReporte7d} con más de 7 d sin reporte</small></div>
      </div>
    `);
  }

  if (tienePermiso("sin_etiqueta")) {
    tarjetasRol.push(`
      <div class="kpi-box" style="border-top-color:#64748b;">
        <small>Sin Etiqueta (Gris)</small>
        <div><strong>${sinEtiquetaGris}</strong><small style="text-transform:none;">Pendientes de evaluación</small></div>
      </div>
    `);
  }

  if (tienePermiso("directorio") || tienePermiso("crear_obra")) {
    tarjetasRol.push(`
      <div class="kpi-box" style="border-top-color:#0284c7;">
        <small>Control de Asignaciones</small>
        <div><strong>${sinSupervisor} sin Supervisor</strong><small style="text-transform:none;">${sinContratista} sin Contratista</small></div>
      </div>
    `);
  }

  kpisRol.innerHTML = tarjetasRol.join("");
  kpisRol.classList.toggle("oculto", tarjetasRol.length === 0);

  const semBarColors = { ROJO: "#dc2626", AMARILLO: "#eab308", VERDE: "#16a34a", BLANCA: "#0f2c59", GRIS: "#64748b" };
  const semHtml = ["ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS"]
    .map((clave) => {
      const cnt = porEtiqueta[clave] || 0;
      const pctBar = lista.length ? Math.round((cnt / lista.length) * 100) : 0;
      const barW = cnt > 0 ? Math.max(3, pctBar) : 0;
      const nom = COLORES_ETIQUETA[clave]?.nombre || clave;
      return `
        <div class="res-mapa-fila-etq" data-etq="${clave}" style="display:flex; justify-content:space-between; align-items:center; padding:5px 6px; border-bottom:1px solid var(--borde); cursor:pointer; border-radius:6px;" title="Haz clic para filtrar el mapa por ${escaparHtml(nom)}">
          <div class="res-mapa-fila-top">
            <span class="badge badge-${clave}">${escaparHtml(nom)}</span>
            <span class="res-mapa-fila-val"><small style="color:var(--texto-suave); margin-right:8px;">${pctBar}%</small><strong>${cnt}</strong></span>
          </div>
          <div class="res-mapa-mini-track" aria-hidden="true"><div class="res-mapa-mini-fill" style="width:${barW}%; background:${semBarColors[clave] || "#64748b"};"></div></div>
        </div>
      `;
    })
    .join("");

  const estadosLista = Object.entries(porEstado).sort((a, b) => b[1].count - a[1].count);
  let bloqueDerechoTitulo = "Distribución por Estatus de Ejecución";
  let bloqueDerechoHtml = Object.entries(porEstatus)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => {
      const p = lista.length ? Math.round((v / lista.length) * 100) : 0;
      return `
        <div style="padding:4px 0; border-bottom:1px solid var(--borde);">
          <div style="display:flex; justify-content:space-between; font-size:0.84rem;">
            <span>${escaparHtml(k)}</span><strong>${v} (${p}%)</strong>
          </div>
          <div class="barra-track"><div class="barra-fill" style="width:${p}%"></div></div>
        </div>
      `;
    })
    .join("");

  if (estadosLista.length > 1) {
    bloqueDerechoTitulo = "Obras Visibles por Estado (clic para filtrar mapa)";
    const maxEstadoCnt = Math.max(1, ...estadosLista.map(([, i]) => i.count));
    bloqueDerechoHtml = estadosLista
      .map(([est, info]) => {
        const promE = info.count ? (info.suma / info.count).toFixed(1).replace(".", ",") : "0,0";
        const barW = info.count > 0 ? Math.max(3, Math.round((info.count / maxEstadoCnt) * 100)) : 0;
        return `
          <div class="res-mapa-fila-est" data-est="${escaparHtml(est)}" style="display:flex; justify-content:space-between; align-items:center; padding:5px 6px; border-bottom:1px solid var(--borde); cursor:pointer; font-size:0.84rem; border-radius:6px;" title="Filtrar mapa por ${escaparHtml(est)}">
            <div class="res-mapa-fila-top">
              <span class="res-mapa-est-nom"><strong>${escaparHtml(est)}</strong></span>
              <span class="res-mapa-fila-val"><small style="color:var(--texto-suave); margin-right:8px;">Prom: ${promE}%</small><strong>${info.count}</strong></span>
            </div>
            <div class="res-mapa-mini-track" aria-hidden="true"><div class="res-mapa-mini-fill" style="width:${barW}%; background:linear-gradient(90deg, #0f2c59 0%, #2563eb 100%);"></div></div>
          </div>
        `;
      })
      .join("");
  }

  detBloques.innerHTML = `
    <div class="kpi-box">
      <strong style="font-size:0.88rem; display:block; margin-bottom:6px;">Semáforo de Habitabilidad en Mapa (clic para filtrar)</strong>
      ${semHtml}
    </div>
    <div class="kpi-box">
      <strong style="font-size:0.88rem; display:block; margin-bottom:6px;">${escaparHtml(bloqueDerechoTitulo)}</strong>
      ${bloqueDerechoHtml || `<small style="color:var(--texto-suave);">Sin registros visibles.</small>`}
    </div>
  `;

  detBloques.querySelectorAll(".res-mapa-fila-etq").forEach((el) => {
    el.addEventListener("click", () => {
      const selEtq = document.getElementById("filtroEtiqueta");
      if (!selEtq) return;
      const val = el.getAttribute("data-etq");
      selEtq.value = selEtq.value === val ? "" : val;
      modoMapa = "todas";
      aplicarFiltros();
    });
  });

  detBloques.querySelectorAll(".res-mapa-fila-est").forEach((el) => {
    el.addEventListener("click", () => {
      const selEst = document.getElementById("filtroEstado");
      if (!selEst) return;
      const val = el.getAttribute("data-est");
      selEst.value = selEst.value === val ? "" : val;
      poblarFiltroMunicipioPrincipal(false);
      modoMapa = "todas";
      aplicarFiltros();
    });
  });
}

function poblarComponentesFormulario(o) {
  const sel = document.getElementById("repComponente");
  if (!sel) return;
  sel.innerHTML =
    `<option value="">General / Sin componente específico</option>` +
    (o.componentes || [])
      .map(
        (c) =>
          `<option value="${escaparHtml(c.id)}">${escaparHtml(c.nombre)} (${escaparHtml(c.porcentaje)}%)</option>`
      )
      .join("");
}

function renderizar(o, { enfocarEnMapa = false } = {}) {
  if (!o) return;
  obraActual = o;
  poblarComponentesFormulario(o);

  document.getElementById("ejAvance").textContent = o.metricas.avanceTexto;
  const ejEtq = document.getElementById("ejEtiqueta");
  if (obtenerListaEtiquetasObra(o).length > 1) {
    ejEtq.className = "";
    ejEtq.innerHTML = renderBadgesEtiquetasHtml(o, { compacto: false });
  } else {
    ejEtq.textContent = o.etiqueta;
    ejEtq.className = `badge badge-${claseEtiquetaSegura(o.etiquetaClase)}`;
  }

  document.getElementById("ejId").textContent = o.codigo;
  document.getElementById("ejContratista").textContent = o.actores.contratista;
  const ejSup = document.getElementById("ejSupervisor");
  if (ejSup) ejSup.textContent = o.actores.ingenieroSupervisor;
  const ejTipo = document.getElementById("ejTipoUso");
  if (ejTipo) ejTipo.textContent = o.tipologia;
  document.getElementById("ejEstatus").textContent = o.estatus;
  document.getElementById("ejNombreObra").textContent = o.nombre;
  document.getElementById("ejUbicacion").textContent = `${o.ubicacion.estado} — ${o.ubicacion.municipioParroquia}`;

  const ejViv = document.getElementById("ejViviendasTotal");
  if (ejViv) ejViv.innerHTML = `<strong>${escaparHtml(o.metricas.totalViviendas)}</strong>`;

  const modTxt = o.metricas.modulos > 0 ? ` <small style="display:inline;font-weight:600;color:var(--texto-suave);">(${o.metricas.modulos} mód.)</small>` : "";
  document.getElementById("ejAptos").innerHTML = `<strong>${escaparHtml(o.metricas.apartamentos)}</strong>`;
  document.getElementById("ejEdif").innerHTML = `<strong>${escaparHtml(o.metricas.edificios)}</strong>${modTxt}`;
  document.getElementById("ejCasas").innerHTML = `<strong>${escaparHtml(o.metricas.casas)}</strong>`;
  document.getElementById("ejPersonal").innerHTML = `<strong>${escaparHtml(o.metricas.personal)}</strong>`;

  const imgPrin = document.getElementById("ejFotoPrincipal");
  const urlPrin = urlImagenSegura(o.fotoPrincipal);
  if (urlPrin) {
    imgPrin.src = urlPrin;
    imgPrin.classList.remove("oculto");
  } else {
    imgPrin.removeAttribute("src");
    imgPrin.classList.add("oculto");
  }

  document.getElementById("ejSeccionComponentes").innerHTML = (o.componentes || []).length
    ? o.componentes
        .slice(0, 4)
        .map((c) => {
          const pct = Math.min(100, Math.max(0, Number(c.porcentaje) || 0));
          return `
            <div class="kpi-box">
              <div style="display:flex; justify-content:space-between; font-size:0.85rem;">
                <strong>${escaparHtml(c.nombre)}</strong><span>${escaparHtml(pct)}%</span>
              </div>
              <div class="barra-track"><div class="barra-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        })
        .join("")
    : `<small style="color:var(--texto-suave); grid-column:1/-1;">Sin componentes registrados aún para esta obra.</small>`;

  const fotosValidas = (o.galeriaFotos || []).filter((f) => urlImagenSegura(f.url));
  document.getElementById("ejGaleria").innerHTML = fotosValidas.length
    ? fotosValidas
        .map((f) => `<img src="${escaparHtml(urlImagenSegura(f.url))}" alt="${escaparHtml(f.leyenda || o.nombre)}" />`)
        .join("")
    : `<small style="color:var(--texto-suave); grid-column:1/-1;">Sin evidencias fotográficas adicionales.</small>`;

  document.getElementById("ejFamilias").textContent = o.metricas.familias;
  document.getElementById("ejHabitantes").textContent = o.metricas.habitantes;
  document.getElementById("ejTrabajadores").textContent = o.metricas.personal;

  document.getElementById("tecId").textContent = `${o.codigo} · ID ${o.id}`;
  document.getElementById("tecNombre").textContent = o.nombre;
  document.getElementById("tecUbicacion").textContent = `${o.ubicacion.estado} · ${o.ubicacion.municipioParroquia} · ${o.ubicacion.referencia}`;
  const tecEtq = document.getElementById("tecEtiqueta");
  if (obtenerListaEtiquetasObra(o).length > 1) {
    tecEtq.className = "";
    tecEtq.innerHTML = renderBadgesEtiquetasHtml(o, { compacto: false });
  } else {
    tecEtq.textContent = o.etiqueta;
    tecEtq.className = `badge badge-${claseEtiquetaSegura(o.etiquetaClase)}`;
  }
  document.getElementById("tecAvance").textContent = `Avance: ${o.metricas.avanceTexto}`;

  document.getElementById("tecContratista").textContent = o.actores.contratista;
  document.getElementById("tecRif").textContent = o.actores.rif;
  document.getElementById("tecInspectora").textContent = o.actores.inspectora;
  const tecSup = document.getElementById("tecSupervisor");
  if (tecSup) {
    const civ = o.actores.ingenieroSupervisorCiv && o.actores.ingenieroSupervisorCiv !== "—" ? ` · CIV ${o.actores.ingenieroSupervisorCiv}` : "";
    const tlf = o.actores.ingenieroSupervisorTelefono && o.actores.ingenieroSupervisorTelefono !== "—" ? ` (${o.actores.ingenieroSupervisorTelefono})` : "";
    tecSup.textContent = `${o.actores.ingenieroSupervisor}${civ}${tlf}`;
  }
  document.getElementById("tecActoresDetalle").textContent =
    `Inspector: ${o.actores.inspector} (${o.actores.inspectorTelefono}) | Residente: ${o.actores.residente} (${o.actores.residenteTelefono})`;
  document.getElementById("tecVocera").textContent = `${o.actores.vocera} (${o.actores.telefonoVocera})`;

  document.getElementById("tecFechas").textContent =
    `${o.cronograma.inicio} / ${o.cronograma.culminacion} / ${o.cronograma.entrega}`;
  document.getElementById("tecEstatus").textContent = `${o.estatus} · ${o.tipologia}`;
  const modTec = o.metricas.modulos > 0 ? `, Módulos: ${o.metricas.modulos}` : "";
  document.getElementById("tecMetas").textContent =
    `Viviendas: ${o.metricas.totalViviendas} (Aptos: ${o.metricas.apartamentos} + Casas: ${o.metricas.casas}) · Edif/Torres/Bloques: ${o.metricas.edificios}${modTec} · Inst: ${o.metricas.instituciones}, Aulas: ${o.metricas.aulas}`;
  document.getElementById("tecFrentes").textContent =
    `${o.tecnico.frentesTrabajo} (Último avance: ${o.cronograma.ultimoAvance})`;
  document.getElementById("tecObservaciones").textContent =
    `${o.objeto} — ${o.evaluacionTexto}`;

  document.getElementById("tecTablaBloques").innerHTML = (o.bloques || []).length
    ? o.bloques
        .map(
          (b) => `
        <tr>
          <td><strong>${escaparHtml(b.bloque)}</strong>${b.modulos > 0 ? `<small style="display:block;color:var(--texto-suave);">${b.modulos} módulo(s)</small>` : ""}</td>
          <td><span class="badge badge-${claseEtiquetaSegura(b.etiquetaClase)}">${escaparHtml(b.etiqueta)}</span></td>
          <td>${escaparHtml(b.clasificacion)}</td>
          <td>${escaparHtml(b.sector)}${b.tieneGps ? `<small style="display:block;color:var(--primario);">GPS: ${b.lat.toFixed(4)}, ${b.lng.toFixed(4)}</small>` : ""}</td>
          <td>${escaparHtml(b.avanceTexto)}</td>
          <td>${escaparHtml(b.hallazgos)}</td>
        </tr>
      `
        )
        .join("")
    : `<tr><td colspan="6">Sin desglose individual por edificio/torre/bloque o casa registrado para esta obra.</td></tr>`;

  if (enfocarEnMapa) modoMapa = "obra";
  actualizarMapa();
  renderizarResumenMapaInicio();
  guardarEstadoTrabajoActual();
  const panelEdAb = document.getElementById("panelEditarObraGeneral");
  if (panelEdAb && !panelEdAb.classList.contains("oculto")) {
    poblarFormularioEditarObra(o);
  }
  emitirEvento("fvr:obra-seleccionada", { obraActual, filtradas, todas: autorizadas });
}


const PALABRAS_MENORES_ES = new Set([
  "de", "del", "la", "las", "los", "el", "en", "al", "y", "e", "a", "por", "para", "con", "sin", "o", "u"
]);
const SIGLAS_PRESERVAR_ES = new Set([
  "FVR", "SEG", "C.A.", "CA", "S.A.", "SA", "U.E.N.", "UEN", "E.B.N.", "I.U.T.",
  "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII",
  "OPPE", "OPPE44", "CDI", "SRI", "CICPC", "PNB", "GNB", "SENIAT", "PDVSA", "MPPE", "MPPS", "FONA"
]);

function formatearTextoDelicadoES(raw) {
  const s = String(raw || "").trim().replace(/\s+/g, " ").replace(/,\s*/g, ", ").replace(/\.\s*$/, "");
  if (!s) return "";
  // Separar casos tipo "AV.EL MAR" -> "AV. EL MAR"
  const norm = s.replace(/([A-Za-zÁÉÍÓÚÑáéíóúñ])\.([A-Za-zÁÉÍÓÚÑáéíóúñ]{2,})/g, "$1. $2");
  return norm
    .split(" ")
    .map((tok, idx) => {
      if (!tok) return tok;
      const limpia = tok.replace(/^[,(]+|[,)]+$/g, "");
      const pref = tok.slice(0, tok.indexOf(limpia));
      const suf = tok.slice(tok.indexOf(limpia) + limpia.length);
      const up = limpia.toUpperCase();
      if (SIGLAS_PRESERVAR_ES.has(up) || /^[A-Z]\.[A-Z]\.[A-Z]?\.?$/.test(up) || /^[A-Z]+\d+$/.test(up)) {
        return pref + up + suf;
      }
      if (/^KM$/i.test(limpia)) return pref + "Km" + suf;
      if (/^(AV|URB|EDIF|PARR|MUN|MPIO|SEC|NRO|PPAL|RES|BLQ|MZ|CA)\.?$/i.test(limpia)) {
        return pref + limpia.charAt(0).toUpperCase() + limpia.slice(1).toLowerCase() + suf;
      }
      const lower = limpia.toLowerCase();
      const prevTerminaComa = idx > 0 && norm.split(" ")[idx - 1]?.endsWith(",");
      if (idx > 0 && !prevTerminaComa && PALABRAS_MENORES_ES.has(lower)) {
        return pref + lower + suf;
      }
      // Manejar palabras con guion (ej. PI-SUÑER -> Pi-Suñer)
      const cap = lower.split("-").map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : p)).join("-");
      return pref + cap + suf;
    })
    .join(" ");
}

function separarNombreYDireccionObra(nombreRaw) {
  const raw = String(nombreRaw || "").trim();
  if (!raw) return { titulo: "Sin nombre", detalle: "" };
  const idx = raw.indexOf(",");
  if (idx > 3 && idx < raw.length - 2) {
    return {
      titulo: formatearTextoDelicadoES(raw.slice(0, idx)),
      detalle: formatearTextoDelicadoES(raw.slice(idx + 1))
    };
  }
  return { titulo: formatearTextoDelicadoES(raw), detalle: "" };
}

let fvrSelectorObraAbierto = false;
let fvrSelectorObraFiltro = "";

function cerrarSelectorObraCustom() {
  fvrSelectorObraAbierto = false;
  const panel = document.getElementById("fvrSelectorObraPanel");
  const btn = document.getElementById("fvrSelectorObraBtn");
  const bd = document.getElementById("fvrSelectorObraBackdrop");
  panel?.classList.add("oculto");
  bd?.classList.add("oculto");
  if (btn) {
    btn.classList.remove("abierto");
    btn.setAttribute("aria-expanded", "false");
  }
}

function renderListaSelectorObraCustom() {
  const listEl = document.getElementById("fvrSelectorObraList");
  const countEl = document.getElementById("fvrSelectorObraCount");
  const sel = document.getElementById("selectorObra");
  if (!listEl || !sel) return;

  const q = String(fvrSelectorObraFiltro || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const valActual = String(sel.value ?? "");

  const items = filtradas
    .map((o, idx) => ({ o, idx }))
    .filter(({ o }) => {
      if (!q) return true;
      const hay = `${o.codigo || ""} ${o.ubicacion?.estado || ""} ${o.ubicacion?.municipioParroquia || ""} ${o.nombre || ""}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      return hay.includes(q);
    });

  if (countEl) {
    countEl.textContent = q ? `${items.length} de ${filtradas.length}` : `${filtradas.length} disponibles`;
  }

  const headOpt = !q
    ? `<button type="button" class="fvr-sel-obra-opt ${valActual === "" ? "activa" : ""}" data-sel-idx="">
         <div class="fvr-sel-obra-opt-body">
           <span class="fvr-sel-obra-opt-tit" style="color:#64748b;">Todas las obras (vista general del mapa)</span>
         </div>
         <span class="fvr-sel-obra-opt-check" aria-hidden="true">${valActual === "" ? "✓" : ""}</span>
       </button>`
    : "";

  if (!items.length) {
    listEl.innerHTML = `<div class="fvr-sel-obra-vacio">No hay obras que coincidan con “${escaparHtml(fvrSelectorObraFiltro)}”.</div>`;
    return;
  }

  listEl.innerHTML =
    headOpt +
    items
      .map(({ o, idx }) => {
        const activa = valActual === String(idx);
        const { titulo, detalle } = separarNombreYDireccionObra(o.nombre);
        const estDel = formatearTextoDelicadoES(o.ubicacion?.estado || "");
        return `
          <button type="button" class="fvr-sel-obra-opt ${activa ? "activa" : ""}" data-sel-idx="${idx}">
            <div class="fvr-sel-obra-opt-body">
              <div class="fvr-sel-obra-opt-meta">
                <span class="fvr-sel-obra-opt-code">${escaparHtml(o.codigo || "S/C")}</span>
                ${estDel ? `<span class="fvr-sel-obra-opt-est">${escaparHtml(estDel)}</span>` : ""}
              </div>
              <span class="fvr-sel-obra-opt-tit">${escaparHtml(titulo)}</span>
              ${detalle ? `<span class="fvr-sel-obra-opt-dir">${escaparHtml(detalle)}</span>` : ""}
            </div>
            <span class="fvr-sel-obra-opt-check" aria-hidden="true">${activa ? "✓" : ""}</span>
          </button>
        `;
      })
      .join("");

  listEl.querySelectorAll("button.fvr-sel-obra-opt").forEach((b) => {
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const idxStr = b.getAttribute("data-sel-idx") ?? "";
      sel.value = idxStr;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      cerrarSelectorObraCustom();
      sincronizarSelectorObraCustom();
    });
  });
}

function inicializarSelectorObraCustom() {
  const sel = document.getElementById("selectorObra");
  if (!sel || document.getElementById("fvrSelectorObraWrap")) return;

  const wrap = document.createElement("div");
  wrap.id = "fvrSelectorObraWrap";
  wrap.className = "fvr-sel-obra-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "fvrSelectorObraBtn";
  btn.className = "fvr-sel-obra-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  btn.innerHTML = `
    <span id="fvrSelectorObraBtnTxt" class="fvr-sel-obra-btn-txt">
      <span class="fvr-sel-obra-placeholder">— Selecciona una obra —</span>
    </span>
    <svg class="fvr-sel-obra-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
  `;

  const panel = document.createElement("div");
  panel.id = "fvrSelectorObraPanel";
  panel.className = "fvr-sel-obra-panel oculto";
  panel.setAttribute("role", "listbox");
  panel.innerHTML = `
    <div class="fvr-sel-obra-hdr">
      <div><strong>Seleccionar obra</strong><small id="fvrSelectorObraCount"></small></div>
      <button type="button" id="btnCerrarSelectorObra" class="fvr-sel-obra-close" aria-label="Cerrar selector">✕</button>
    </div>
    <div class="fvr-sel-obra-search-wrap">
      <input type="search" id="fvrSelectorObraSearch" class="fvr-sel-obra-search" placeholder="Filtrar por código, nombre o estado…" autocomplete="off" />
    </div>
    <div id="fvrSelectorObraList" class="fvr-sel-obra-list"></div>
  `;

  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  sel.classList.add("fvr-sel-obra-nativo");
  sel.setAttribute("tabindex", "-1");
  sel.setAttribute("aria-hidden", "true");
  wrap.appendChild(btn);
  wrap.appendChild(panel);

  let bd = document.getElementById("fvrSelectorObraBackdrop");
  if (!bd) {
    bd = document.createElement("div");
    bd.id = "fvrSelectorObraBackdrop";
    bd.className = "fvr-sel-obra-backdrop oculto";
    document.body.appendChild(bd);
    bd.addEventListener("click", cerrarSelectorObraCustom);
  }

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (fvrSelectorObraAbierto) {
      cerrarSelectorObraCustom();
      return;
    }
    cerrarSelectorDelicado();
    fvrSelectorObraAbierto = true;
    fvrSelectorObraFiltro = "";
    const srch = document.getElementById("fvrSelectorObraSearch");
    if (srch) srch.value = "";
    renderListaSelectorObraCustom();
    panel.classList.remove("oculto");
    if (window.innerWidth <= 640) {
      bd.classList.remove("oculto");
    }
    btn.classList.add("abierto");
    btn.setAttribute("aria-expanded", "true");
    // Enfocar búsqueda solo en escritorio para evitar salto de teclado automático en móvil
    if (window.innerWidth > 768 && srch) {
      setTimeout(() => srch.focus(), 40);
    }
    const actBtn = panel.querySelector(".fvr-sel-obra-opt.activa");
    if (actBtn) {
      setTimeout(() => actBtn.scrollIntoView({ block: "nearest" }), 30);
    }
  });

  panel.addEventListener("click", (ev) => ev.stopPropagation());
  document.getElementById("btnCerrarSelectorObra")?.addEventListener("click", cerrarSelectorObraCustom);
  const srchObraEl = document.getElementById("fvrSelectorObraSearch");
  srchObraEl?.addEventListener("input", (ev) => {
    fvrSelectorObraFiltro = ev.target.value || "";
    renderListaSelectorObraCustom();
  });
  srchObraEl?.addEventListener("focus", () => {
    if (window.innerWidth <= 640) panel.classList.add("con-teclado");
  });
  srchObraEl?.addEventListener("blur", () => {
    panel.classList.remove("con-teclado");
  });

  if (!window.__fvrSelObraDocListener) {
    window.__fvrSelObraDocListener = true;
    document.addEventListener("click", () => {
      if (fvrSelectorObraAbierto) cerrarSelectorObraCustom();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && fvrSelectorObraAbierto) cerrarSelectorObraCustom();
    });
  }
}

function sincronizarSelectorObraCustom() {
  inicializarSelectorObraCustom();
  const sel = document.getElementById("selectorObra");
  const txtEl = document.getElementById("fvrSelectorObraBtnTxt");
  if (!sel || !txtEl) return;

  const val = String(sel.value ?? "").trim();
  const idx = val !== "" ? Number(val) : -1;
  const obraSel = !Number.isNaN(idx) && idx >= 0 ? filtradas[idx] : null;

  if (obraSel) {
    const { titulo } = separarNombreYDireccionObra(obraSel.nombre);
    const estDel = formatearTextoDelicadoES(obraSel.ubicacion?.estado || "");
    txtEl.innerHTML = `<span class="fvr-sel-obra-code-pill">${escaparHtml(obraSel.codigo || "S/C")}</span><span class="fvr-sel-obra-btn-nom">${escaparHtml(titulo)}</span>${estDel ? `<span class="fvr-sel-obra-btn-est">· ${escaparHtml(estDel)}</span>` : ""}`;
  } else if (filtradas.length > 0) {
    txtEl.innerHTML = `<span class="fvr-sel-obra-placeholder">Selecciona una obra (${filtradas.length} disponibles)</span>`;
  } else {
    txtEl.innerHTML = `<span class="fvr-sel-obra-placeholder">Sin obras en tu cartera / filtro actual</span>`;
  }
  if (fvrSelectorObraAbierto) {
    renderListaSelectorObraCustom();
  }
}


const COLORES_DOT_ETQ_DEL = {
  ROJO: { bg: "#dc2626", border: "#991b1b", label: "Roja" },
  ROJA: { bg: "#dc2626", border: "#991b1b", label: "Roja" },
  AMARILLO: { bg: "#eab308", border: "#a16207", label: "Amarilla" },
  AMARILLA: { bg: "#eab308", border: "#a16207", label: "Amarilla" },
  VERDE: { bg: "#16a34a", border: "#166534", label: "Verde" },
  BLANCA: { bg: "#ffffff", border: "#0f2c59", label: "Blanca" },
  BLANCO: { bg: "#ffffff", border: "#0f2c59", label: "Blanca" },
  GRIS: { bg: "#94a3b8", border: "#475569", label: "Gris" },
  NEGRO: { bg: "#0f172a", border: "#0f172a", label: "Negro" },
  NEGRA: { bg: "#0f172a", border: "#0f172a", label: "Negro" }
};

const CONFIG_SELECTORES_DELICADOS = {
  // Filtros principales de app.js
  filtroEstado: { titulo: "Filtrar por estado", geo: true, searchMin: 8 },
  filtroMunicipio: { titulo: "Filtrar por municipio", geo: true, searchMin: 8 },
  filtroParroquia: { titulo: "Filtrar por parroquia", geo: true, searchMin: 8 },
  filtroEtiqueta: { titulo: "Semáforo / etiqueta", etiqueta: true, searchMin: 99 },
  asigFiltroEstado: { titulo: "Filtrar por estado", geo: true, inline: true, mobileFull: true, searchMin: 8 },

  // Selectores de bloques / edificios / casas y formato de lámina
  fmSelBloqueVista: { titulo: "Seleccionar bloque", inline: true, compact: true, bloque: true, searchMin: 8 },
  fmSelModoImpresion: { titulo: "Formato de impresión", inline: true, compact: true, searchMin: 99 },
  feSelModoImpresion: { titulo: "Formato de impresión", inline: true, compact: true, searchMin: 99 },
  compBloqueSelector: { titulo: "Edificio / casa en edición", bloque: true, searchMin: 8 },
  blqTipoUnidad: { titulo: "Tipo de estructura", searchMin: 99 },
  blqEtiqueta: { titulo: "Etiqueta de habitabilidad", etiqueta: true, searchMin: 99 },
  bfModSelBloque: { titulo: "Filtrar fotos por bloque", inline: true, compact: true, bloque: true, searchMin: 8 },
  bfModSelEtapa: { titulo: "Filtrar por etapa", inline: true, compact: true, searchMin: 99 },
  fotoBloqueInput: { titulo: "Edificio / casa", bloque: true, searchMin: 8 },
  fotoFiltroBloque: { titulo: "Filtrar por bloque", inline: true, compact: true, bloque: true, searchMin: 8 },

  // Filtros de módulos (CCO, Sin Etiqueta, Avances, Cronograma, Expedientes, Lista Negra, Contingencias, Entes, OAC, Partidas)
  salaFiltroEstado: { titulo: "Filtrar por estado", geo: true, inline: true, mobileFull: true, searchMin: 8 },
  salaFiltroTipo: { titulo: "Tipo de obra", inline: true, mobileFull: true, searchMin: 8 },
  salaFiltroEtiqueta: { titulo: "Filtrar por etiqueta", etiqueta: true, inline: true, mobileFull: true, searchMin: 99 },
  ccoFiltroEstatusListado: { titulo: "Estatus de obra", inline: true, compact: true, mobileFull: true, searchMin: 8 },
  ccoFiltroUsoListado: { titulo: "Uso / destino", inline: true, compact: true, mobileFull: true, searchMin: 8 },
  salaSelectObraDestacada: { titulo: "Obra destacada", inline: true, compact: true, mobileFull: true, geo: true, searchMin: 6 },
  grisFiltroNivel: { titulo: "Nivel de registro", inline: true, mobileFull: true, searchMin: 99 },
  grisFiltroEstado: { titulo: "Filtrar por estado", geo: true, inline: true, mobileFull: true, searchMin: 8 },
  grisFiltroMunicipio: { titulo: "Filtrar por municipio", geo: true, inline: true, mobileFull: true, searchMin: 8 },
  grisFiltroParroquia: { titulo: "Filtrar por parroquia", geo: true, inline: true, mobileFull: true, searchMin: 8 },
  grisFiltroInstEstatus: { titulo: "Estatus instrucción", inline: true, mobileFull: true, searchMin: 99 },
  valFiltroAlcance: { titulo: "Alcance de validación", inline: true, mobileFull: true, searchMin: 99 },
  valFiltroEstado: { titulo: "Estatus de validación", inline: true, mobileFull: true, searchMin: 99 },
  cronoFiltroPlazo: { titulo: "Control de plazo", inline: true, mobileFull: true, searchMin: 99 },
  alertaFiltroAlcance: { titulo: "Alcance de alertas", inline: true, mobileFull: true, searchMin: 99 },
  alertaFiltroDepto: { titulo: "Departamento", inline: true, mobileFull: true, searchMin: 8 },
  alertaFiltroEstatus: { titulo: "Estatus de alerta", inline: true, mobileFull: true, searchMin: 99 },
  expFiltroCategoria: { titulo: "Categoría", inline: true, mobileFull: true, searchMin: 8 },
  expFiltroEstatus: { titulo: "Estatus expediente", inline: true, mobileFull: true, searchMin: 99 },
  expFiltroAlertaGlobal: { titulo: "Alertas de vencimiento", inline: true, mobileFull: true, searchMin: 99 },
  lnFiltroEstado: { titulo: "Filtrar por estado", geo: true, inline: true, mobileFull: true, searchMin: 8 },
  lnFiltroEstatus: { titulo: "Estatus Lista Negra", inline: true, mobileFull: true, searchMin: 99 },
  contFiltroEstado: { titulo: "Estatus reporte", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  contFiltroDominio: { titulo: "Dominio operativo", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  incFiltroNivel: { titulo: "Nivel de incidencia", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  entFiltroEnte: { titulo: "Ente adscrito", inline: true, compact: true, mobileFull: true, searchMin: 8 },
  entFiltroEstado: { titulo: "Filtrar por estado", geo: true, inline: true, compact: true, mobileFull: true, searchMin: 8 },
  entFiltroEstatus: { titulo: "Estatus obra", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  matFiltroEnte: { titulo: "Ente adscrito", inline: true, compact: true, mobileFull: true, searchMin: 8 },
  matFiltroEstatus: { titulo: "Estatus procura", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  nomFiltroEnte: { titulo: "Ente adscrito", inline: true, compact: true, mobileFull: true, searchMin: 8 },
  nomFiltroEstatus: { titulo: "Estatus nómina", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  oacFiltroAlcance: { titulo: "Alcance OAC", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  oacFiltroTipo: { titulo: "Tipo solicitud", inline: true, compact: true, mobileFull: true, searchMin: 8 },
  oacFiltroEstatus: { titulo: "Estatus OAC", inline: true, compact: true, mobileFull: true, searchMin: 99 },
  selPartFiltroEstatus: { titulo: "Estatus partida", inline: true, compact: true, mobileFull: true, searchMin: 99 },

  // Formularios principales: + Nueva Obra, Editar Obra y Avance Diario
  newObraEstado: { titulo: "Entidad federal", geo: true, searchMin: 6 },
  newObraMunicipioSel: { titulo: "Municipio", geo: true, searchMin: 6 },
  newObraParroquiaSel: { titulo: "Parroquia", geo: true, searchMin: 6 },
  newObraCategoria: { titulo: "Tipo de obra", searchMin: 8 },
  newObraUso: { titulo: "Uso / destino de edificación", searchMin: 8 },
  newObraEstadoObra: { titulo: "Estatus de ejecución", searchMin: 99 },
  newObraSemaforo: { titulo: "Etiqueta de habitabilidad", etiqueta: true, searchMin: 99 },
  newObraContratista: { titulo: "Empresa contratista", entidad: true, searchMin: 6 },
  newObraInspectora: { titulo: "Gerencia / inspectora", entidad: true, searchMin: 6 },
  newObraSupervisor: { titulo: "Ingeniero supervisor", entidad: true, searchMin: 6 },
  editObraEstado: { titulo: "Entidad federal", geo: true, searchMin: 6 },
  editObraMunicipioSel: { titulo: "Municipio", geo: true, searchMin: 6 },
  editObraParroquiaSel: { titulo: "Parroquia", geo: true, searchMin: 6 },
  editObraCategoria: { titulo: "Tipo de obra", searchMin: 8 },
  editObraUso: { titulo: "Uso / destino de edificación", searchMin: 8 },
  editObraEstadoObra: { titulo: "Estatus de ejecución", searchMin: 99 },
  editObraSemaforo: { titulo: "Etiqueta principal", etiqueta: true, searchMin: 99 },
  editObraContratista: { titulo: "Empresa contratista", entidad: true, searchMin: 6 },
  editObraInspectora: { titulo: "Gerencia / inspectora", entidad: true, searchMin: 6 },
  repComponente: { titulo: "Componente de la obra", searchMin: 8 },

  // Simulador Super Admin
  simRolSelect: { titulo: "Ver como (rol)", inline: true, compact: true, simBar: true, searchMin: 8 },
  simEstadoSelect: { titulo: "Estado simulado", geo: true, inline: true, compact: true, simBar: true, searchMin: 6 },
  simEmpresaSelect: { titulo: "Empresa simulada", entidad: true, inline: true, compact: true, simBar: true, searchMin: 6 },

  // Permisos, Seguridad y Usuarios
  permEditRol: { titulo: "Rol del usuario", searchMin: 8 },
  permEditEstado: { titulo: "Estado asignado", geo: true, searchMin: 6 },
  permEditMunicipio: { titulo: "Municipio asignado", geo: true, searchMin: 6 },
  permEditParroquia: { titulo: "Parroquia asignada", geo: true, searchMin: 6 },
  admNuevoRol: { titulo: "Rol del nuevo usuario", searchMin: 8 },
  admNuevoEstado: { titulo: "Estado asignado", geo: true, searchMin: 6 },
  admNuevaEmpresa: { titulo: "Empresa vinculada", entidad: true, searchMin: 6 },

  // Directorio, Soporte, Pesos/Alcance y Fotos
  dirSupPrefijo: { titulo: "Título / prefijo", searchMin: 99 },
  sopTipoSel: { titulo: "Tipo de novedad", searchMin: 99 },
  fmPlantillaSel: { titulo: "Plantilla de tipología", searchMin: 99 },
  fmExtraCompSel: { titulo: "Componente", inline: true, compact: true, searchMin: 99 },
  compQuickExtraComp: { titulo: "Componente", inline: true, compact: true, searchMin: 99 },
  fotoEtapaInput: { titulo: "Etapa fotográfica", searchMin: 99 },
  fotoCategoriaInput: { titulo: "Categoría", searchMin: 8 },
  selCompAntes: { titulo: "Foto Antes", inline: true, compact: true, searchMin: 6 },
  selCompDespues: { titulo: "Foto Después / Durante", inline: true, compact: true, searchMin: 6 },

  // Formularios de Obras y Gestión en módulos (Avances, Contingencias, Cronograma, Expedientes, Lista Negra, Entes, OAC, Psicosocial, Partidas)
  avTipoReporte: { titulo: "Tipo de reporte", searchMin: 99 },
  avSolicitudSelect: { titulo: "Solicitud asociada", searchMin: 6 },
  avComponenteSelect: { titulo: "Componente / frente", searchMin: 8 },
  solEspPrioridad: { titulo: "Prioridad", searchMin: 99 },
  contSelectOperativo: { titulo: "Operativo activo", inline: true, compact: true, mobileFull: true, searchMin: 6 },
  repRapDominioSel: { titulo: "Dominio operativo", searchMin: 99 },
  repRapObraSel: { titulo: "Obra / edificio", obra: true, searchMin: 6 },
  opTipoSel: { titulo: "Tipo de operativo", searchMin: 99 },
  opFrecuenciaSel: { titulo: "Frecuencia", searchMin: 99 },
  alertaObraSelect: { titulo: "Obra", obra: true, searchMin: 6 },
  alertaTipo: { titulo: "Tipo de alerta", searchMin: 8 },
  alertaSeveridad: { titulo: "Severidad", searchMin: 99 },
  alertaEstatus: { titulo: "Estatus alerta", searchMin: 99 },
  alertaDepartamento: { titulo: "Departamento", searchMin: 8 },
  edCronoObraSelect: { titulo: "Obra", obra: true, searchMin: 6 },
  edCronoEstatus: { titulo: "Estatus de ejecución", searchMin: 99 },
  expCategoriaInput: { titulo: "Categoría documental", searchMin: 8 },
  expTipoInput: { titulo: "Tipo de documento", searchMin: 8 },
  expEstatusInput: { titulo: "Estatus documento", searchMin: 99 },
  lnEstadoSel: { titulo: "Estado", geo: true, searchMin: 6 },
  lnEtiquetaSel: { titulo: "Etiqueta de habitabilidad", etiqueta: true, searchMin: 99 },
  lnEstatusSel: { titulo: "Estatus Lista Negra", searchMin: 99 },
  oeEnteSel: { titulo: "Ente adscrito", entidad: true, searchMin: 6 },
  oeCategoriaSel: { titulo: "Categoría de obra", searchMin: 8 },
  oeUsoSel: { titulo: "Uso / destino", searchMin: 8 },
  oeEstadoSel: { titulo: "Estado", geo: true, searchMin: 6 },
  oeMuniSel: { titulo: "Municipio", geo: true, searchMin: 6 },
  oeParrSel: { titulo: "Parroquia", geo: true, searchMin: 6 },
  oeEstatusSel: { titulo: "Estatus de obra", searchMin: 99 },
  oeSemaforoSel: { titulo: "Etiqueta de habitabilidad", etiqueta: true, searchMin: 99 },
  matObraEnteSel: { titulo: "Obra del ente", obra: true, searchMin: 6 },
  matCatSel: { titulo: "Categoría de material", searchMin: 8 },
  matMonedaSel: { titulo: "Moneda", searchMin: 99 },
  nomObraEnteSel: { titulo: "Obra del ente", obra: true, searchMin: 6 },
  nomPeriodoTipoSel: { titulo: "Período de nómina", searchMin: 99 },
  nomMonedaSel: { titulo: "Moneda", searchMin: 99 },
  oacSolObraSel: { titulo: "Obra asociada", obra: true, searchMin: 6 },
  oacSolEstadoSel: { titulo: "Estado", geo: true, searchMin: 6 },
  oacSolMuniSel: { titulo: "Municipio", geo: true, searchMin: 6 },
  oacSolParrSel: { titulo: "Parroquia", geo: true, searchMin: 6 },
  oacSolTipoSel: { titulo: "Tipo de solicitud", searchMin: 8 },
  oacSolPrioridadSel: { titulo: "Prioridad", searchMin: 99 },
  oacActTipoSel: { titulo: "Tipo de actividad", searchMin: 8 },
  oacActObraSel: { titulo: "Obra asociada", obra: true, searchMin: 6 },
  oacActEstadoSel: { titulo: "Estado", geo: true, searchMin: 6 },
  psiObraSel: { titulo: "Obra asociada", obra: true, searchMin: 6 },
  psiEstadoSel: { titulo: "Estado", geo: true, searchMin: 6 },
  psiRiesgoSel: { titulo: "Nivel de riesgo", searchMin: 99 },
  psiEstatusSel: { titulo: "Estatus caso", searchMin: 99 },
  psiIndObra: { titulo: "Obra asociada", obra: true, searchMin: 6 },
  psiIndEstado: { titulo: "Estado", geo: true, searchMin: 6 },
  psiIndRiesgo: { titulo: "Nivel de riesgo", searchMin: 99 },
  psiIndEstatus: { titulo: "Estatus caso", searchMin: 99 },
  partObraSel: { titulo: "Obra", obra: true, searchMin: 6 },
  partTipoSel: { titulo: "Tipo de partida / extra", searchMin: 99 },
  partMonedaSel: { titulo: "Moneda", searchMin: 99 }
};

const TITULOS_CLASE_SELECT_DEL = [
  ["sel-rol-usr", { titulo: "Rol del usuario", compact: true, tableCell: true, searchMin: 8 }],
  ["sel-estado-usr", { titulo: "Estado asignado", geo: true, compact: true, tableCell: true, searchMin: 6 }],
  ["sel-emp-usr", { titulo: "Empresa vinculada", entidad: true, compact: true, tableCell: true, searchMin: 6 }],
  ["sel-activo-usr", { titulo: "Estado cuenta", compact: true, tableCell: true, searchMin: 99 }],
  ["sel-aprob-rol", { titulo: "Rol a aprobar", compact: true, tableCell: true, searchMin: 8 }],
  ["sel-aprob-est", { titulo: "Estado asignado", geo: true, compact: true, tableCell: true, searchMin: 6 }],
  ["sel-est-ticket", { titulo: "Estatus ticket", compact: true, tableCell: true, searchMin: 99 }],
  ["sel-etapa-foto", { titulo: "Etapa fotográfica", compact: true, searchMin: 99 }],
  ["sel-bloque-foto", { titulo: "Edificio / casa", bloque: true, compact: true, searchMin: 8 }],
  ["sel-cat-foto", { titulo: "Categoría foto", compact: true, searchMin: 8 }],
  ["sel-mat-est", { titulo: "Estatus procura", compact: true, tableCell: true, searchMin: 99 }],
  ["sel-nom-est", { titulo: "Estatus nómina", compact: true, tableCell: true, searchMin: 99 }],
  ["sel-oac-est", { titulo: "Estatus solicitud", compact: true, tableCell: true, searchMin: 99 }],
  ["sel-psi-est", { titulo: "Estatus caso", compact: true, tableCell: true, searchMin: 99 }],
  ["sel-psi-ind-est", { titulo: "Estatus caso", compact: true, tableCell: true, searchMin: 99 }],
  ["sel-sup-gris", { titulo: "Supervisor asignado", entidad: true, compact: true, tableCell: true, searchMin: 6 }]
];

function limpiarTituloLabelDel(txt) {
  return String(txt || "")
    .replace(/\s*\*\s*/g, " ")
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/:\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function inferirConfigSelectorDelicado(sel) {
  if (!sel) return { titulo: "Seleccionar", searchMin: 8 };
  if (sel.id && CONFIG_SELECTORES_DELICADOS[sel.id]) {
    return CONFIG_SELECTORES_DELICADOS[sel.id];
  }
  for (const [cls, cfgCls] of TITULOS_CLASE_SELECT_DEL) {
    if (sel.classList.contains(cls)) return { ...cfgCls };
  }
  let titulo = "";
  if (sel.id) {
    const lbl = document.querySelector(`label[for="${CSS.escape ? CSS.escape(sel.id) : sel.id}"]`);
    if (lbl) titulo = limpiarTituloLabelDel(lbl.textContent);
  }
  if (!titulo) {
    const prevLbl = sel.previousElementSibling?.tagName === "LABEL" ? sel.previousElementSibling : sel.closest("div")?.querySelector("label");
    if (prevLbl) titulo = limpiarTituloLabelDel(prevLbl.textContent);
  }
  if (!titulo) titulo = limpiarTituloLabelDel(sel.getAttribute("aria-label") || sel.getAttribute("title") || "");
  if (!titulo) titulo = "Seleccionar";

  const idCls = `${sel.id || ""} ${sel.className || ""} ${sel.name || ""}`;
  const geo = /(estado|muni|parr|est\b)/i.test(idCls) && !/(estatus|estadoobra|estado_obra|estat)/i.test(idCls);
  const etiqueta = /(semaforo|etiqueta|etq)/i.test(idCls);
  const bloque = /(bloque|blq(?!tipo|etq))/i.test(idCls);
  const entidad = /(contratista|inspectora|supervisor|empresa|ente|sup)/i.test(idCls);
  const obra = /(obrasel|obraselect|obradestacada|obra\b)/i.test(idCls) && !etiqueta && !geo;
  const enTabla = Boolean(sel.closest("td"));
  const enSim = Boolean(sel.closest("#barraSimuladorRoles"));
  const wFull = sel.style.width === "100%";

  return {
    titulo,
    geo,
    etiqueta,
    bloque,
    entidad,
    obra,
    compact: enTabla || enSim,
    tableCell: enTabla,
    simBar: enSim,
    inline: !wFull && !enTabla,
    mobileFull: !enTabla && !enSim,
    searchMin: (geo || entidad || obra || bloque) ? 6 : 8
  };
}

function mostrarAvisoSelectorRequerido(msg) {
  let el = document.getElementById("fvrSelDelToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "fvrSelDelToast";
    el.className = "fvr-sel-del-toast oculto";
    el.setAttribute("role", "alert");
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.remove("oculto");
  clearTimeout(window.__fvrSelDelToastTimer);
  window.__fvrSelDelToastTimer = setTimeout(() => {
    el.classList.add("oculto");
  }, 3400);
}

let fvrSelDelActivo = null; // { sel, btn, cfg }
let fvrSelDelFiltro = "";
const fvrSelDelSyncMap = new WeakMap();

function esTextoMayusPredominante(str) {
  const letras = String(str || "").match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) || [];
  if (letras.length < 4) return false;
  const mayus = letras.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length;
  return mayus / letras.length > 0.72;
}

function parsearOpcionDelicada(opt, cfg = {}) {
  const val = String(opt?.value ?? "");
  let raw = String(opt?.textContent || "")
    .replace(/\s*\(\s*CPH\s*\)/gi, "")
    .replace(/Pendiente\s+CPH/gi, "Pendiente evaluación")
    .replace(/\bCPH\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const esPlaceholder = raw.startsWith("— ") || val === "";
  raw = raw.replace(/^—\s*/, "").replace(/\s*—$/, "").trim();

  let tit = raw;
  let sub = "";
  let dot = null;
  let badge = "";

  if (cfg.etiqueta) {
    const kVal = val.toUpperCase();
    if (COLORES_DOT_ETQ_DEL[kVal]) dot = COLORES_DOT_ETQ_DEL[kVal];
  }

  if (cfg.bloque) {
    const mEtq = raw.match(/^(.*?)\s*\((ROJ[OA]|AMARILL[OA]|VERDE|BLANC[OA]|GRIS|NEGR[OA])\)\s*$/i);
    if (mEtq) {
      const k = mEtq[2].toUpperCase();
      tit = esTextoMayusPredominante(mEtq[1]) ? formatearTextoDelicadoES(mEtq[1]) : mEtq[1].trim();
      dot = COLORES_DOT_ETQ_DEL[k] || null;
      badge = dot ? dot.label : mEtq[2];
      return { tit, sub, dot, badge, esPlaceholder };
    }
    const mCount = raw.match(/^(.*?)\s*\(([^)]{1,28})\)\s*$/);
    if (mCount && !raw.includes(" — ")) {
      tit = esTextoMayusPredominante(mCount[1]) ? formatearTextoDelicadoES(mCount[1]) : mCount[1].trim();
      sub = mCount[2].trim();
      return { tit, sub, dot, badge, esPlaceholder };
    }
  }

  const idxDash = raw.indexOf(" — ");
  if (idxDash > 0) {
    const izq = raw.slice(0, idxDash).trim();
    const der = raw.slice(idxDash + 3).trim();
    tit = esTextoMayusPredominante(izq) ? formatearTextoDelicadoES(izq) : izq;
    sub = esTextoMayusPredominante(der) ? formatearTextoDelicadoES(der) : der;
    return { tit, sub, dot, badge, esPlaceholder };
  }

  if ((cfg.geo || cfg.bloque || cfg.obra || cfg.entidad) && esTextoMayusPredominante(raw)) {
    tit = formatearTextoDelicadoES(raw);
  }
  return { tit, sub, dot, badge, esPlaceholder };
}

function asegurarPortalSelectorDelicado() {
  let panel = document.getElementById("fvrSelDelPortal");
  let bd = document.getElementById("fvrSelDelBackdrop");
  if (!bd) {
    bd = document.createElement("div");
    bd.id = "fvrSelDelBackdrop";
    bd.className = "fvr-sel-del-backdrop oculto no-print-ficha no-print-entrega";
    document.body.appendChild(bd);
    bd.addEventListener("click", (ev) => {
      ev.stopPropagation();
      cerrarSelectorDelicado();
    });
  }
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "fvrSelDelPortal";
    panel.className = "fvr-sel-del-panel oculto no-print-ficha no-print-entrega";
    panel.setAttribute("role", "listbox");
    panel.innerHTML = `
      <div class="fvr-sel-del-hdr">
        <div><strong id="fvrSelDelTit">Seleccionar</strong><small id="fvrSelDelCount"></small></div>
        <button type="button" id="btnCerrarSelDelPortal" class="fvr-sel-obra-close" aria-label="Cerrar selector">✕</button>
      </div>
      <div id="fvrSelDelSearchWrap" class="fvr-sel-del-search-wrap oculto">
        <input type="search" id="fvrSelDelSearch" class="fvr-sel-obra-search" placeholder="Filtrar opciones…" autocomplete="off" />
      </div>
      <div id="fvrSelDelList" class="fvr-sel-del-list"></div>
    `;
    document.body.appendChild(panel);
    panel.addEventListener("click", (ev) => ev.stopPropagation());
    document.getElementById("btnCerrarSelDelPortal")?.addEventListener("click", cerrarSelectorDelicado);
    const srch = document.getElementById("fvrSelDelSearch");
    srch?.addEventListener("input", (ev) => {
      fvrSelDelFiltro = ev.target.value || "";
      renderOpcionesPortalDelicado();
    });
    srch?.addEventListener("focus", () => {
      if (window.innerWidth <= 640) panel.classList.add("con-teclado");
    });
    srch?.addEventListener("blur", () => {
      panel.classList.remove("con-teclado");
    });
  }
  if (!window.__fvrSelDelDocListeners) {
    window.__fvrSelDelDocListeners = true;
    document.addEventListener("click", () => {
      if (fvrSelDelActivo) cerrarSelectorDelicado();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && fvrSelDelActivo) cerrarSelectorDelicado();
    });
    window.addEventListener("resize", () => {
      if (!fvrSelDelActivo) return;
      if (window.innerWidth > 640) posicionarPortalSelectorDelicado();
    });
    window.addEventListener("scroll", (ev) => {
      if (!fvrSelDelActivo) return;
      const p = document.getElementById("fvrSelDelPortal");
      if (p && ev.target && p.contains(ev.target)) return;
      if (window.innerWidth > 640) cerrarSelectorDelicado();
    }, true);
  }
  return { panel, bd };
}

function posicionarPortalSelectorDelicado() {
  if (!fvrSelDelActivo) return;
  const { btn } = fvrSelDelActivo;
  const { panel, bd } = asegurarPortalSelectorDelicado();
  if (!btn || !btn.isConnected) {
    cerrarSelectorDelicado();
    return;
  }
  if (window.innerWidth <= 640) {
    panel.style.left = "";
    panel.style.right = "";
    panel.style.top = "";
    panel.style.bottom = "";
    panel.style.width = "";
    bd.classList.remove("oculto");
    return;
  }
  bd.classList.add("oculto");
  const r = btn.getBoundingClientRect();
  const minW = Math.max(220, Math.round(r.width));
  const maxW = Math.min(350, window.innerWidth - 20);
  const targetW = Math.min(maxW, minW);
  panel.style.width = `${targetW}px`;

  let left = r.left;
  if (left + targetW > window.innerWidth - 10) {
    left = Math.max(10, window.innerWidth - targetW - 10);
  }
  if (left < 10) left = 10;

  const estH = Math.min(330, panel.scrollHeight || 260);
  const spaceBelow = window.innerHeight - r.bottom - 12;
  const spaceAbove = r.top - 12;
  if (spaceBelow < Math.min(220, estH) && spaceAbove > spaceBelow) {
    panel.style.top = "auto";
    panel.style.bottom = `${Math.max(10, window.innerHeight - r.top + 5)}px`;
    panel.style.maxHeight = `${Math.max(160, Math.min(330, spaceAbove))}px`;
  } else {
    panel.style.bottom = "auto";
    panel.style.top = `${Math.round(r.bottom + 5)}px`;
    panel.style.maxHeight = `${Math.max(160, Math.min(330, spaceBelow))}px`;
  }
  panel.style.left = `${Math.round(left)}px`;
  panel.style.right = "auto";
}

function cerrarSelectorDelicado() {
  const panel = document.getElementById("fvrSelDelPortal");
  const bd = document.getElementById("fvrSelDelBackdrop");
  panel?.classList.add("oculto");
  panel?.classList.remove("con-teclado");
  bd?.classList.add("oculto");
  if (fvrSelDelActivo?.btn) {
    fvrSelDelActivo.btn.classList.remove("abierto");
    fvrSelDelActivo.btn.setAttribute("aria-expanded", "false");
  }
  fvrSelDelActivo = null;
  fvrSelDelFiltro = "";
}

function renderOpcionesPortalDelicado() {
  if (!fvrSelDelActivo) return;
  const { sel, cfg } = fvrSelDelActivo;
  const listEl = document.getElementById("fvrSelDelList");
  const countEl = document.getElementById("fvrSelDelCount");
  if (!listEl || !sel) return;

  const opts = Array.from(sel.options || []);
  const q = String(fvrSelDelFiltro || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const filtrados = opts.filter((op) => {
    if (!q) return true;
    const hay = `${op.textContent || ""} ${op.value || ""}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return hay.includes(q);
  });

  if (countEl) {
    const validos = opts.filter((op) => String(op.value) !== "").length;
    countEl.textContent = q ? `${filtrados.length} de ${opts.length}` : (validos > 0 ? `${validos}` : "");
  }

  if (!filtrados.length) {
    listEl.innerHTML = `<div class="fvr-sel-del-vacio">Sin coincidencias para “${escaparHtml(fvrSelDelFiltro)}”.</div>`;
    return;
  }

  const valActual = String(sel.value ?? "");
  const filtradosSet = new Set(filtrados);
  const renderOptHtml = (op) => {
    const val = String(op.value ?? "");
    const activa = val === valActual;
    const p = parsearOpcionDelicada(op, cfg);
    const dotHtml = p.dot
      ? `<span class="fvr-sel-del-dot" style="background:${p.dot.bg}; border:1.5px solid ${p.dot.border};" aria-hidden="true"></span>`
      : "";
    const badgeHtml = p.badge
      ? `<span class="fvr-sel-del-badge-etq">${escaparHtml(p.badge)}</span>`
      : "";
    return `
      <button type="button" class="fvr-sel-del-opt ${activa ? "activa" : ""}" data-opt-val="${escaparHtml(val)}" ${op.disabled ? "disabled" : ""}>
        <span class="fvr-sel-del-opt-left">
          ${dotHtml}
          <span class="fvr-sel-del-opt-body">
            <span class="fvr-sel-del-opt-tit"${p.esPlaceholder && !activa ? ' style="color:#64748b;"' : ""}>${escaparHtml(p.tit)}</span>
            ${p.sub ? `<span class="fvr-sel-del-opt-sub">${escaparHtml(p.sub)}</span>` : ""}
          </span>
        </span>
        ${badgeHtml}
        <span class="fvr-sel-del-opt-check" aria-hidden="true">${activa ? "✓" : ""}</span>
      </button>
    `;
  };
  const tieneGrupos = Boolean(sel.querySelector("optgroup"));
  if (tieneGrupos) {
    const partes = [];
    Array.from(sel.children).forEach((child) => {
      if (child.tagName === "OPTGROUP") {
        const subOpts = Array.from(child.querySelectorAll("option")).filter((op) => filtradosSet.has(op));
        if (subOpts.length) {
          partes.push(`<div class="fvr-sel-del-optgroup">${escaparHtml(child.label || "")}</div>`);
          subOpts.forEach((op) => partes.push(renderOptHtml(op)));
        }
      } else if (child.tagName === "OPTION" && filtradosSet.has(child)) {
        partes.push(renderOptHtml(child));
      }
    });
    listEl.innerHTML = partes.join("");
  } else {
    listEl.innerHTML = filtrados.map(renderOptHtml).join("");
  }

  listEl.querySelectorAll("button.fvr-sel-del-opt").forEach((b) => {
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const nuevoVal = b.getAttribute("data-opt-val") ?? "";
      const cambio = String(sel.value ?? "") !== nuevoVal;
      sel.value = nuevoVal;
      if (cambio) {
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      fvrSelDelSyncMap.get(sel)?.();
      cerrarSelectorDelicado();
    });
  });
}

function mejorarSelectorDelicado(sel, cfgExtra = null) {
  if (!sel || sel.tagName !== "SELECT") return;
  if (sel.id === "selectorObra" || sel.multiple || Number(sel.size) > 1) return;
  if (sel.getAttribute("data-fvr-nativo") === "1" || sel.closest("#panelPersonalizar")) return;
  if (sel.dataset.fvrDelicado === "1") {
    fvrSelDelSyncMap.get(sel)?.();
    return;
  }
  const cfg = cfgExtra || inferirConfigSelectorDelicado(sel);
  if (!cfg) return;

  sel.dataset.fvrDelicado = "1";

  const wrap = document.createElement("div");
  wrap.className = "fvr-sel-del-wrap"
    + (cfg.inline ? " inline" : "")
    + (cfg.compact ? " compact" : "")
    + (cfg.tableCell ? " table-cell" : "")
    + (cfg.simBar ? " sim-bar" : "")
    + (cfg.mobileFull ? " fvr-sel-mobile-full" : "")
    + (sel.id ? ` fvr-sel-for-${sel.id}` : "");
  Array.from(sel.classList || []).forEach((cl) => {
    if (cl.startsWith("no-print")) wrap.classList.add(cl);
  });
  if (sel.style.maxWidth && !cfg.simBar) wrap.style.maxWidth = sel.style.maxWidth;
  if (sel.style.marginBottom) wrap.style.marginBottom = sel.style.marginBottom;
  if (sel.style.display === "block" && cfg.tableCell) wrap.classList.add("form-block");
  if (sel.classList.contains("oculto") || sel.style.display === "none") wrap.classList.add("oculto");

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fvr-sel-del-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-label", sel.getAttribute("aria-label") || cfg.titulo || "Seleccionar");
  btn.innerHTML = `
    <span class="fvr-sel-del-btn-txt"></span>
    <svg class="fvr-sel-del-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
  `;

  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  sel.classList.add("fvr-sel-obra-nativo");
  sel.setAttribute("tabindex", "-1");
  sel.setAttribute("aria-hidden", "true");
  wrap.appendChild(btn);

  const syncBtn = () => {
    if (!sel.isConnected || !btn.isConnected) return;
    btn.disabled = Boolean(sel.disabled);
    wrap.classList.toggle("oculto", sel.classList.contains("oculto") || sel.style.display === "none");
    const txtWrap = btn.querySelector(".fvr-sel-del-btn-txt");
    if (!txtWrap) return;
    const optSel = sel.selectedOptions?.[0] || sel.options?.[0] || null;
    if (!optSel) {
      txtWrap.innerHTML = `<span class="fvr-sel-del-btn-lbl placeholder">${escaparHtml(cfg.titulo || "Seleccionar")}</span>`;
      return;
    }
    const p = parsearOpcionDelicada(optSel, cfg);
    const dotHtml = p.dot
      ? `<span class="fvr-sel-del-dot" style="background:${p.dot.bg}; border:1.5px solid ${p.dot.border};" aria-hidden="true"></span>`
      : "";
    const subTxt = cfg.compact && p.badge ? p.badge : (cfg.bloque && p.sub ? p.sub : "");
    const subHtml = subTxt ? `<span class="fvr-sel-del-btn-sub">${escaparHtml(subTxt)}</span>` : "";
    txtWrap.innerHTML = `${dotHtml}<span class="fvr-sel-del-btn-lbl${p.esPlaceholder ? " placeholder" : ""}">${escaparHtml(p.tit)}</span>${subHtml}`;
    if (fvrSelDelActivo?.sel === sel) {
      renderOpcionesPortalDelicado();
    }
  };
  fvrSelDelSyncMap.set(sel, syncBtn);

  const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  if (protoDesc?.get && protoDesc?.set) {
    try {
      Object.defineProperty(sel, "value", {
        configurable: true,
        get() { return protoDesc.get.call(this); },
        set(v) {
          protoDesc.set.call(this, v);
          syncBtn();
        }
      });
    } catch {}
  }

  try {
    sel.focus = () => {
      btn.scrollIntoView({ behavior: "smooth", block: "center" });
      btn.classList.add("fvr-selector-resaltado");
      btn.focus();
      setTimeout(() => btn.classList.remove("fvr-selector-resaltado"), 1800);
    };
  } catch {}
  sel.addEventListener("invalid", (ev) => {
    ev.preventDefault();
    btn.classList.add("fvr-selector-invalid");
    setTimeout(() => btn.classList.remove("fvr-selector-invalid"), 2600);
    if (!window.__fvrInvalidFocusLock) {
      window.__fvrInvalidFocusLock = true;
      setTimeout(() => { window.__fvrInvalidFocusLock = false; }, 320);
      btn.scrollIntoView({ behavior: "smooth", block: "center" });
      btn.focus();
      mostrarAvisoSelectorRequerido(`Selecciona una opción en: ${cfg.titulo || "este campo"}`);
    }
  });

  sel.addEventListener("change", () => {
    btn.classList.remove("fvr-selector-invalid");
    syncBtn();
  });
  sel.form?.addEventListener("reset", () => setTimeout(syncBtn, 0));

  const obsSel = new MutationObserver(() => syncBtn());
  obsSel.observe(sel, { childList: true, attributes: true, attributeFilter: ["disabled", "class", "style"], subtree: true, characterData: true });

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (btn.disabled) return;
    if (fvrSelDelActivo?.sel === sel) {
      cerrarSelectorDelicado();
      return;
    }
    if (fvrSelectorObraAbierto) cerrarSelectorObraCustom();
    document.getElementById("fmPopoverConfigVista")?.classList.add("oculto");
    document.getElementById("fmPopoverBackdrop")?.classList.add("oculto");
    cerrarSelectorDelicado();

    fvrSelDelActivo = { sel, btn, cfg };
    fvrSelDelFiltro = "";
    const { panel } = asegurarPortalSelectorDelicado();
    const titEl = document.getElementById("fvrSelDelTit");
    const srchWrap = document.getElementById("fvrSelDelSearchWrap");
    const srch = document.getElementById("fvrSelDelSearch");
    if (titEl) titEl.textContent = cfg.titulo || sel.getAttribute("aria-label") || "Seleccionar";

    const mostrarBuscador = (sel.options?.length || 0) >= (cfg.searchMin ?? 8);
    if (srchWrap) srchWrap.classList.toggle("oculto", !mostrarBuscador);
    if (srch) srch.value = "";

    renderOpcionesPortalDelicado();
    panel.classList.remove("oculto");
    btn.classList.add("abierto");
    btn.setAttribute("aria-expanded", "true");
    posicionarPortalSelectorDelicado();

    if (mostrarBuscador && window.innerWidth > 768 && srch) {
      setTimeout(() => srch.focus(), 40);
    }
    const act = panel.querySelector(".fvr-sel-del-opt.activa");
    if (act) {
      setTimeout(() => act.scrollIntoView({ block: "nearest" }), 30);
    }
  });

  syncBtn();
}

function escanearSelectoresDelicados() {
  document.querySelectorAll("select").forEach((el) => {
    if (el.id === "selectorObra" || el.multiple || Number(el.size) > 1) return;
    if (el.getAttribute("data-fvr-nativo") === "1" || el.closest("#panelPersonalizar")) return;
    mejorarSelectorDelicado(el);
  });
}

let timerScanDelicado = null;
function programarEscaneoSelectoresDelicados() {
  clearTimeout(timerScanDelicado);
  timerScanDelicado = setTimeout(escanearSelectoresDelicados, 45);
}

function iniciarObservadorSelectoresDelicados() {
  escanearSelectoresDelicados();
  if (!window.__fvrSelDelLabelListener) {
    window.__fvrSelDelLabelListener = true;
    document.addEventListener("click", (ev) => {
      const lbl = ev.target?.closest?.("label[for]");
      if (!lbl || ev.target.closest("input, button, select, textarea, a")) return;
      const targetId = lbl.getAttribute("for");
      if (!targetId) return;
      const targetEl = document.getElementById(targetId);
      if (targetEl?.tagName === "SELECT" && targetEl.dataset.fvrDelicado === "1") {
        const visBtn = targetEl.closest(".fvr-sel-del-wrap")?.querySelector("button.fvr-sel-del-btn");
        if (visBtn && !visBtn.disabled) {
          ev.preventDefault();
          visBtn.click();
        }
      }
    });
  }
  if (window.__fvrSelDelBodyObs) return;
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (!m.addedNodes || m.addedNodes.length === 0) continue;
      for (const n of m.addedNodes) {
        if (n.nodeType === 1 && (n.tagName === "SELECT" || n.querySelector?.("select"))) {
          programarEscaneoSelectoresDelicados();
          return;
        }
      }
    }
  });
  obs.observe(document.body, { childList: true, subtree: true });
  window.__fvrSelDelBodyObs = obs;
}

window.FVR_SELECT_DELICADO = {
  aplicar: mejorarSelectorDelicado,
  escanear: escanearSelectoresDelicados,
  cerrar: cerrarSelectorDelicado
};

function aplicarFiltros(mantenerId = null) {
  const auth = window.FVR_AUTH || {};
  const rolEf = String(auth.rolEfectivo || "").toUpperCase();

  sincronizarBloqueoEstadoPorRol(auth);
  const baseAutorizada = recalcularCarteraAutorizada(auth);
  renderizarBandejaFlujoObras();

  const fEstado = document.getElementById("filtroEstado")?.value || "";
  const fMuni = document.getElementById("filtroMunicipio")?.value || "";
  const fParroq = document.getElementById("filtroParroquia")?.value || "";
  const fEtq = document.getElementById("filtroEtiqueta")?.value || "";
  const q = (document.getElementById("filtroTexto")?.value || "").toLowerCase().trim();

  filtradas = baseAutorizada.filter((o) => {
    if (fEstado && normalizarEstadoVE(o.ubicacion.estado) !== normalizarEstadoVE(fEstado)) return false;
    if (fMuni && !coincideMunicipioObra(o.ubicacion.municipioParroquia, fMuni, o.ubicacion.estado)) return false;
    if (fParroq && !coincideParroquiaObra(o.ubicacion.municipioParroquia, fParroq)) return false;
    if (fEtq && !obtenerListaEtiquetasObra(o).includes(fEtq)) return false;
    if (
      q &&
      !`${o.codigo} ${o.nombre} ${o.actores.contratista} ${o.actores.ingenieroSupervisor} ${o.ubicacion.municipioParroquia} ${o.tipologia}`
        .toLowerCase()
        .includes(q)
    ) {
      return false;
    }
    return true;
  });

  const btnLimF = document.getElementById("btnLimpiarFiltrosBarra");
  const selEstEl = document.getElementById("filtroEstado");
  const chipsActivos = [];
  if (selEstEl && !selEstEl.disabled && fEstado) {
    chipsActivos.push({ tipo: "estado", label: VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(fEstado)] || fEstado });
  }
  if (fMuni) chipsActivos.push({ tipo: "municipio", label: `Mun: ${fMuni}` });
  if (fParroq) chipsActivos.push({ tipo: "parroquia", label: `Pq: ${fParroq}` });
  if (fEtq) chipsActivos.push({ tipo: "etiqueta", label: `Etiqueta: ${fEtq}` });
  const hayFiltroManual = Boolean(chipsActivos.length > 0 || q);
  if (btnLimF) btnLimF.classList.toggle("oculto", !hayFiltroManual);

  const badgeCnt = document.getElementById("badgeCountFiltrosBarra");
  if (badgeCnt) {
    badgeCnt.textContent = String(chipsActivos.length);
    badgeCnt.classList.toggle("oculto", chipsActivos.length === 0);
  }
  const chipsBox = document.getElementById("fvrChipsFiltrosActivos");
  if (chipsBox) {
    if (!chipsActivos.length) {
      chipsBox.classList.add("oculto");
      chipsBox.innerHTML = "";
    } else {
      chipsBox.classList.remove("oculto");
      chipsBox.innerHTML = chipsActivos
        .map(
          (ch) =>
            `<span class="fvr-filtro-chip">${escaparHtml(ch.label)}<button type="button" data-rm-filtro="${ch.tipo}" title="Quitar filtro" aria-label="Quitar filtro">×</button></span>`
        )
        .join("");
      chipsBox.querySelectorAll("[data-rm-filtro]").forEach((bRm) => {
        bRm.addEventListener("click", () => {
          const t = bRm.getAttribute("data-rm-filtro");
          if (t === "estado" && selEstEl && !selEstEl.disabled) {
            selEstEl.value = "";
            poblarFiltroMunicipioPrincipal(false);
          } else if (t === "municipio") {
            const sm = document.getElementById("filtroMunicipio");
            if (sm) sm.value = "";
            poblarFiltroParroquiaPrincipal(false);
          } else if (t === "parroquia") {
            const sp = document.getElementById("filtroParroquia");
            if (sp) sp.value = "";
          } else if (t === "etiqueta") {
            const se = document.getElementById("filtroEtiqueta");
            if (se) se.value = "";
          }
          modoMapa = "todas";
          aplicarFiltros();
        });
      });
    }
  }

  const sel = document.getElementById("selectorObra");
  sel.innerHTML = filtradas.length
    ? `<option value="">— Selecciona una obra (${filtradas.length} disponibles) —</option>` +
      filtradas
        .map(
          (o, i) => {
            const { titulo } = separarNombreYDireccionObra(o.nombre);
            const estDel = formatearTextoDelicadoES(o.ubicacion?.estado || "");
            return `<option value="${i}">${escaparHtml(o.codigo)} · ${escaparHtml(estDel)} · ${escaparHtml(titulo.slice(0, 68))}</option>`;
          }
        )
        .join("")
    : `<option value="">Sin obras en tu cartera / filtro actual</option>`;

  if (filtradas.length > 0) {
    const encontrado =
      mantenerId !== null && mantenerId !== undefined && mantenerId !== ""
        ? filtradas.findIndex((x) => Number(x.id) === Number(mantenerId))
        : -1;

    if (encontrado >= 0) {
      sel.value = String(encontrado);
      sincronizarSelectorObraCustom();
      renderizar(filtradas[encontrado], { enfocarEnMapa: vistaActual !== "mapa" });
    } else {
      limpiarSeleccionObra({ reencuadrar: true, guardarEstado: true });
    }
  } else {
    sincronizarSelectorObraCustom();
    obraActual = null;
    modoMapa = "todas";
    ["panelEditarObraGeneral"].forEach((id) => {
      document.getElementById(id)?.classList.add("oculto");
    });
    const msgVacio = !tienePermiso("ver_obras")
      ? "Tu perfil no tiene habilitado el atributo para visualizar obras"
      : ["CONTRATISTA", "INSPECCION", "INGENIERO_SUPERVISOR"].includes(rolEf)
      ? "Sin obras asignadas en tu cartera para el filtro actual"
      : rolEf === "GESTION_SOCIAL"
      ? "Sin obras registradas en tu estado para el filtro actual"
      : "Sin resultados para el filtro actual";
    document.getElementById("ejNombreObra").textContent = msgVacio;
    document.getElementById("tecNombre").textContent = msgVacio;
    actualizarMapa();
    renderizarResumenMapaInicio();
    guardarEstadoTrabajoActual();
    emitirEvento("fvr:obra-seleccionada", { obraActual: null, filtradas: [], todas: autorizadas });
    if (!restaurandoEstadoTrabajo) {
      sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
    }
  }
}

function limpiarSeleccionObra({ reencuadrar = true, guardarEstado = true } = {}) {
  obraActual = null;
  modoMapa = "todas";
  const sel = document.getElementById("selectorObra");
  if (sel) sel.value = "";
  sincronizarSelectorObraCustom();

  ["panelEditarObraGeneral"].forEach((id) => {
    document.getElementById(id)?.classList.add("oculto");
  });

  const ejNom = document.getElementById("ejNombreObra");
  const tecNom = document.getElementById("tecNombre");
  if (ejNom) ejNom.textContent = "Selecciona una obra para ver su ficha";
  if (tecNom) tecNom.textContent = "Selecciona una obra para ver su ficha";

  actualizarMapa({ reencuadrar });
  renderizarResumenMapaInicio();
  if (guardarEstado) {
    guardarEstadoTrabajoActual();
  }
  emitirEvento("fvr:obra-seleccionada", { obraActual: null, filtradas, todas: autorizadas });
  if (!restaurandoEstadoTrabajo) {
    sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
  }
}

function estaPanelVisible(el) {
  return Boolean(el && !el.classList.contains("oculto"));
}

function obtenerElementosPanelesSecundarios() {
  const encontrados = new Set();
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (contExtra) {
    Array.from(contExtra.children).forEach((el) => {
      if (el.tagName === "SECTION" || (el.id && el.id.startsWith("panel"))) {
        encontrados.add(el);
      }
    });
  }
  PANELES_SECUNDARIOS_ESTATICOS.forEach((id) => {
    const el = document.getElementById(id);
    if (el) encontrados.add(el);
  });
  Object.values(MAPA_BOTON_PANELES_MENU).forEach((ids) => {
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) encontrados.add(el);
    });
  });
  return Array.from(encontrados);
}

function esBotonPanelAbierto(btnId) {
  const ids = MAPA_BOTON_PANELES_MENU[btnId] || [];
  return ids.some((pid) => estaPanelVisible(document.getElementById(pid)));
}

function contarPanelesSecundariosAbiertos() {
  return obtenerElementosPanelesSecundarios().filter((el) => estaPanelVisible(el)).length;
}

function cerrarPanelesSecundarios(excluirIds = []) {
  const excl = new Set(excluirIds || []);
  obtenerElementosPanelesSecundarios().forEach((el) => {
    if (!excl.has(el.id)) {
      el.classList.add("oculto");
    }
  });
}

function aplicarVisibilidadInicioMapa() {
  const visible = Boolean(inicioMapaActivo && tienePermiso("ver_obras"));
  document.getElementById("seccionMapa")?.classList.toggle("oculto", !visible);
  document.getElementById("panelResumenMapaInicio")?.classList.toggle("oculto", !visible);
}

function sincronizarVisibilidadBarraFiltros() {
  if (document.body.classList.contains("sin-sesion")) {
    document.body.classList.remove("ocultar-barra-filtros");
    return;
  }
  const inicioVis = Boolean(inicioMapaActivo && tienePermiso("ver_obras"));
  const algunPanelConBarra = PANELES_CON_BARRA_FILTROS.some((id) =>
    estaPanelVisible(document.getElementById(id))
  );
  document.body.classList.toggle("ocultar-barra-filtros", !(inicioVis || algunPanelConBarra));
}

function actualizarEtiquetaBotonMenu() {
  const barra = document.getElementById("barraBotonesHeader");
  const btnMenu = document.getElementById("btnToggleMenuHeader");
  const menuAbierto = Boolean(barra?.classList.contains("menu-abierto"));
  const secundariosAbiertos = contarPanelesSecundariosAbiertos();
  const inicioVis = Boolean(inicioMapaActivo && tienePermiso("ver_obras"));
  const totalAbiertos = secundariosAbiertos + (inicioVis ? 1 : 0);

  if (btnMenu) {
    const firmaBtn = menuAbierto ? "OPEN" : `CLOSED|${totalAbiertos > 1 || multivistaActiva ? totalAbiertos : 0}`;
    if (firmaBtn !== ultimaFirmaBtnMenu) {
      ultimaFirmaBtnMenu = firmaBtn;
      if (menuAbierto) {
        btnMenu.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      } else {
        const badgeHtml =
          totalAbiertos > 1 || multivistaActiva
            ? `<span class="menu-contador" title="${totalAbiertos} secciones activas">${totalAbiertos}</span>`
            : "";
        btnMenu.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>${badgeHtml}`;
      }
    }
  }

  const btnMv = document.getElementById("btnToggleMultivistaMenu");
  if (btnMv) {
    btnMv.classList.toggle("activa", multivistaActiva);
    btnMv.setAttribute("aria-pressed", multivistaActiva ? "true" : "false");
    const txtMv = btnMv.querySelector(".mv-texto");
    if (txtMv) txtMv.textContent = multivistaActiva ? "Multivista: ON" : "Multivista: OFF";
  }

  const lblEst = document.getElementById("lblEstadoVistasMenu");
  if (lblEst) {
    if (multivistaActiva) {
      lblEst.textContent = `Multivista activa · ${totalAbiertos} sección(es) abierta(s)`;
    } else if (inicioVis) {
      lblEst.textContent = "Vista única · Inicio / Mapa activo";
    } else {
      lblEst.textContent = "Vista única · Solo módulo seleccionado";
    }
  }

  const btnSolo = document.getElementById("btnSoloInicioMenu");
  if (btnSolo) {
    btnSolo.classList.toggle("oculto", secundariosAbiertos === 0 && inicioVis && !multivistaActiva);
  }

  // Actualizar nombre de sección activa en la barra superior
  const secEl = document.getElementById("fvrTopbarSeccionActiva");
  if (secEl) {
    if (estaPanelVisible(document.getElementById("fichaTecnica")) || estaPanelVisible(document.getElementById("fichaEjecutiva")) || estaPanelVisible(document.getElementById("panelFichaEntregaFVR"))) {
      secEl.textContent = "Fichas";
    } else if (estaPanelVisible(document.getElementById("panelSalaSituacional"))) {
      secEl.textContent = "CCO (Control Operaciones)";
    } else if (estaPanelVisible(document.getElementById("panelEditarObraGeneral"))) {
      secEl.textContent = "Editar Obra";
    } else if (estaPanelVisible(document.getElementById("panelAsignarSupervisoresFVR"))) {
      secEl.textContent = "Asignar Obras";
    } else if (estaPanelVisible(document.getElementById("panelPendientesSupervisorFVR"))) {
      secEl.textContent = "Pendientes por Cargar";
    } else if (estaPanelVisible(document.getElementById("panelDirectorioFVR"))) {
      secEl.textContent = "Directorio";
    } else if (estaPanelVisible(document.getElementById("panelListaNegraFVR"))) {
      secEl.textContent = "Lista Negra";
    } else if (estaPanelVisible(document.getElementById("panelReportesRapidosFVR"))) {
      secEl.textContent = "Reportes Rápidos";
    } else if (inicioVis) {
      secEl.textContent = "Inicio / Mapa";
    } else {
      const activoBtn = document.querySelector("#barraBotonesHeader > button.activo");
      secEl.textContent = activoBtn ? activoBtn.textContent.replace(/\d+$/, "").trim() : "OBRAS-FVR";
    }
  }
  inyectarIconosMenuSidebar();
}

function sincronizarEstadosBotonesMenu({ asegurarAlgoVisible = true } = {}) {
  if (document.body.classList.contains("sin-sesion")) return;

  const secundariosAbiertos = contarPanelesSecundariosAbiertos();
  if (asegurarAlgoVisible && secundariosAbiertos === 0 && !inicioMapaActivo && tienePermiso("ver_obras")) {
    inicioMapaActivo = true;
    aplicarVisibilidadInicioMapa();
    modoMapa = "todas";
    actualizarMapa();
    renderizarResumenMapaInicio();
  } else {
    aplicarVisibilidadInicioMapa();
  }

  const inicioVis = Boolean(inicioMapaActivo && tienePermiso("ver_obras"));
  document.getElementById("btnVistaMapaInicio")?.classList.toggle("activo", inicioVis);

  Object.entries(MAPA_BOTON_PANELES_MENU).forEach(([btnId, panelIds]) => {
    const abierto = panelIds.some((pid) => estaPanelVisible(document.getElementById(pid)));
    document.getElementById(btnId)?.classList.toggle("activo", abierto);
  });

  if (estaPanelVisible(document.getElementById("fichaTecnica"))) {
    vistaActual = "tecnica";
    ultimaFichaActiva = "tecnica";
  } else if (estaPanelVisible(document.getElementById("fichaEjecutiva"))) {
    vistaActual = "ejecutiva";
    ultimaFichaActiva = "ejecutiva";
  } else if (estaPanelVisible(document.getElementById("panelFichaEntregaFVR"))) {
    vistaActual = "entrega";
    ultimaFichaActiva = "entrega";
  } else {
    vistaActual = "mapa";
  }

  sincronizarVisibilidadBarraFiltros();
  actualizarEtiquetaBotonMenu();
  guardarEstadoTrabajoActual();
  if (inicioVis && ultimoInicioVisMenu === false) {
    refrescarTamanoMapa();
  }
  ultimoInicioVisMenu = inicioVis;
}

function programarSincronizacionMenu() {
  if (document.body.classList.contains("sin-sesion")) return;
  if (timerSyncPanelesMenu) clearTimeout(timerSyncPanelesMenu);
  timerSyncPanelesMenu = setTimeout(() => {
    timerSyncPanelesMenu = null;
    sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
  }, 30);
}

export function mostrarVistaPrincipal(vista, { soloInicio = false } = {}) {
  let destino = vista || "mapa";
  if (destino === "ejecutiva" && !tienePermiso("ficha_ejecutiva")) destino = "mapa";
  if (destino === "tecnica" && !tienePermiso("ficha_tecnica")) destino = "mapa";
  if (destino === "entrega" && !tienePermiso("ficha_entrega")) destino = "mapa";
  // Permite abrir Fichas aunque aún no haya obra seleccionada (la barra de filtros y selector quedan visibles arriba)

  if (destino === "mapa") {
    inicioMapaActivo = true;
    if (soloInicio) {
      multivistaActiva = false;
    }
    if (soloInicio || !multivistaActiva) {
      cerrarPanelesSecundarios();
    }
    aplicarVisibilidadInicioMapa();
    modoMapa = "todas";
    actualizarMapa();
    renderizarResumenMapaInicio();
  } else if (destino === "ejecutiva") {
    ultimaFichaActiva = "ejecutiva";
    if (!multivistaActiva) {
      inicioMapaActivo = false;
      aplicarVisibilidadInicioMapa();
      cerrarPanelesSecundarios(["fichaEjecutiva"]);
    }
    document.getElementById("fichaEjecutiva")?.classList.remove("oculto");
    window.FVR_FICHA_MAESTRA?.renderizar?.(obraActual);
    if (inicioMapaActivo) {
      modoMapa = "obra";
      actualizarMapa();
    }
  } else if (destino === "tecnica") {
    ultimaFichaActiva = "tecnica";
    if (!multivistaActiva) {
      inicioMapaActivo = false;
      aplicarVisibilidadInicioMapa();
      cerrarPanelesSecundarios(["fichaTecnica"]);
    }
    document.getElementById("fichaTecnica")?.classList.remove("oculto");
    window.FVR_FICHA_TECNICA?.renderizar?.(obraActual);
    if (inicioMapaActivo) {
      modoMapa = "obra";
      actualizarMapa();
    }
  } else if (destino === "entrega") {
    ultimaFichaActiva = "entrega";
    if (!multivistaActiva) {
      inicioMapaActivo = false;
      aplicarVisibilidadInicioMapa();
      cerrarPanelesSecundarios(["panelFichaEntregaFVR"]);
    }
    const pEnt = document.getElementById("panelFichaEntregaFVR");
    if (pEnt) {
      pEnt.classList.remove("oculto");
      window.FVR_FICHA_ENTREGA?.renderizar?.(obraActual);
    }
    if (inicioMapaActivo) {
      modoMapa = "obra";
      actualizarMapa();
    }
  }

  sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
  emitirEvento("fvr:cambiar-vista", { vista: destino });
}

function inicializarEventos() {
  document.getElementById("filtroEstado")?.addEventListener("change", () => {
    poblarFiltroMunicipioPrincipal(false);
    modoMapa = "todas";
    aplicarFiltros();
  });

  document.getElementById("filtroMunicipio")?.addEventListener("change", () => {
    poblarFiltroParroquiaPrincipal(false);
    modoMapa = "todas";
    aplicarFiltros();
  });

  document.getElementById("filtroParroquia")?.addEventListener("change", () => {
    modoMapa = "todas";
    aplicarFiltros();
  });

  window.addEventListener("fvr:geo-parroquias-listas", () => {
    poblarFiltroParroquiaPrincipal(true);
    if (parroquiaPendienteRestaurar) {
      const selPar = document.getElementById("filtroParroquia");
      if (selPar && Array.from(selPar.options).some((o) => o.value === parroquiaPendienteRestaurar)) {
        selPar.value = parroquiaPendienteRestaurar;
        parroquiaPendienteRestaurar = "";
        aplicarFiltros(obraActual?.id ?? null);
      }
    }
  });

  document.getElementById("filtroEtiqueta")?.addEventListener("change", () => {
    if (vistaActual === "mapa") modoMapa = "todas";
    aplicarFiltros();
  });

  document.getElementById("filtroTexto")?.addEventListener("input", () => {
    if (vistaActual === "mapa") modoMapa = "todas";
    aplicarFiltros();
  });

  document.getElementById("selectorObra")?.addEventListener("change", (e) => {
    const val = String(e.target.value ?? "").trim();
    if (val === "") {
      limpiarSeleccionObra({ reencuadrar: true, guardarEstado: true });
      return;
    }
    const idx = Number(val);
    if (!Number.isNaN(idx) && filtradas[idx]) {
      sincronizarSelectorObraCustom();
      renderizar(filtradas[idx], { enfocarEnMapa: true });
    }
  });

  window.addEventListener("fvr:auth-cambio", async (e) => {
    actualizarLabelsPorRol();
    const a = e.detail || window.FVR_AUTH || {};
    const firma = `${a.rolEfectivo || ""}|${a.estadoEfectivo || ""}|${a.contratistaEfectivoId || ""}|${a.inspectoraEfectivaId || ""}|${a.supervisorEfectivoId || ""}|${tienePermiso("ver_obras") ? "1" : "0"}`;

    if (!tieneSesionOperativa(a)) {
      ultimaFirmaAuth = firma;
      limpiarDatosPrivadosYPaneles(a);
      return;
    }

    if (!datosCargadosParaSesion) {
      ultimaFirmaAuth = firma;
      await cargarDatosPrivadosSistema();
      return;
    }

    if (firma !== ultimaFirmaAuth) {
      ultimaFirmaAuth = firma;
      // Cerrar menú desplegable si estaba abierto al cambiar de vista/rol en el simulador
      window.FVR_CERRAR_MENU?.();
      // Cerrar paneles cuyos botones dejaron de estar permitidos para el rol/perfil actual
      setTimeout(() => {
        Object.entries(MAPA_BOTON_PANELES_MENU).forEach(([btnId, panelIds]) => {
          const b = document.getElementById(btnId);
          if (b && (b.style.display === "none" || b.classList.contains("oculto") || b.classList.contains("fvr-perm-oculto"))) {
            panelIds.forEach((pid) => document.getElementById(pid)?.classList.add("oculto"));
          }
        });
        organizarMenuPorCategorias();
        sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
      }, 90);
      if (todas.length > 0) {
        if (vistaActual === "mapa") modoMapa = "todas";
        aplicarFiltros(obraActual?.id ?? null);
      }
    } else {
      renderizarResumenMapaInicio();
    }
  });

  document.getElementById("btnVistaEjecutiva").addEventListener("click", () => {
    if (!tienePermiso("ficha_ejecutiva")) return;
    const el = document.getElementById("fichaEjecutiva");
    if (estaPanelVisible(el)) {
      el.classList.add("oculto");
      sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
    } else {
      mostrarVistaPrincipal("ejecutiva");
    }
  });

  document.getElementById("btnVistaTecnica").addEventListener("click", () => {
    if (!tienePermiso("ficha_tecnica")) return;
    const el = document.getElementById("fichaTecnica");
    if (estaPanelVisible(el)) {
      el.classList.add("oculto");
      sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
    } else {
      mostrarVistaPrincipal("tecnica");
    }
  });

  document.getElementById("btnTogglePersonalizar")?.addEventListener("click", () => {
    // Opción Personalizar suspendida temporalmente
    document.getElementById("panelPersonalizar")?.classList.add("oculto");
  });

  document.getElementById("btnToggleReporte").addEventListener("click", () => {
    document.getElementById("panelReporteCampo").classList.toggle("oculto");
    refrescarTamanoMapa();
  });

  const panelNuevaObra = document.getElementById("panelNuevaObra");
  document.getElementById("btnToggleNuevaObra").addEventListener("click", () => {
    panelNuevaObra.classList.toggle("oculto");
    if (!panelNuevaObra.classList.contains("oculto")) {
      const maxNro = todas.reduce((m, o) => {
        const n = Number(String(o.codigo).replace(/\D/g, "")) || 0;
        return n > m ? n : m;
      }, 0);
      document.getElementById("newObraNro").value = maxNro + 1;
      const sem = document.getElementById("newObraSemaforo");
      const hintSem = document.getElementById("newObraEmisorHint");
      if (hintSem) hintSem.textContent = textoEmisorPorColor(sem?.value || "");
      const estN = document.getElementById("newObraEstado")?.value || "";
      const selMunN = document.getElementById("newObraMunicipioSel");
      const selParN = document.getElementById("newObraParroquiaSel");
      poblarSelectMunicipiosVE(selMunN, estN, selMunN?.value || "");
      poblarSelectParroquiasVE(selParN, estN, selMunN?.value || "", selParN?.value || "", { opcional: true });
      document.getElementById("wrapMapaNuevaObra")?.classList.add("oculto");
      actualizarLabelsPorRol();
    }
    refrescarTamanoMapa();
  });
  ["btnCerrarNuevaObra", "btnCancelarNuevaObra"].forEach((id) =>
    document.getElementById(id).addEventListener("click", () => {
      panelNuevaObra.classList.add("oculto");
      refrescarTamanoMapa();
    })
  );

  const boxNuevoCon = document.getElementById("boxNuevoContratista");
  document.getElementById("btnMostrarNuevoContratista").addEventListener("click", () =>
    boxNuevoCon.classList.toggle("oculto")
  );
  document.getElementById("btnCancelarNuevoContratista").addEventListener("click", () =>
    boxNuevoCon.classList.add("oculto")
  );

  document.getElementById("btnGuardarNuevoContratista").addEventListener("click", async () => {
    const nombreCon = document.getElementById("newConNombre").value.trim();
    if (!nombreCon) {
      alert("Ingresa el nombre o razón social del contratista.");
      return;
    }
    const res = await crearNuevoContratista({
      nombre: nombreCon,
      rif: document.getElementById("newConRif").value,
      representante: document.getElementById("newConRep").value,
      telefonos: document.getElementById("newConTlf").value,
      correos: document.getElementById("newConCorreo").value
    });
    if (!res.ok) {
      alert("Error creando contratista: " + (res.error || "Revisa los datos"));
      return;
    }
    catalogos.contratistas.push(res.contratista);
    catalogos.contratistas.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    renderizarSelectContratistas(catalogos.contratistas, res.contratista.id);
    ["newConNombre", "newConRif", "newConRep", "newConTlf", "newConCorreo"].forEach((id) => {
      document.getElementById(id).value = "";
    });
    boxNuevoCon.classList.add("oculto");
  });

  const boxNuevaInsp = document.getElementById("boxNuevaInspectora");
  document.getElementById("btnMostrarNuevaInspectora").addEventListener("click", () =>
    boxNuevaInsp.classList.toggle("oculto")
  );
  document.getElementById("btnCancelarNuevaInspectora").addEventListener("click", () =>
    boxNuevaInsp.classList.add("oculto")
  );

  document.getElementById("btnGuardarNuevaInspectora").addEventListener("click", async () => {
    const nombreInsp = document.getElementById("newInspNombre").value.trim();
    if (!nombreInsp) {
      alert("Ingresa el nombre de la Gerencia Técnica o Empresa Inspectora.");
      return;
    }
    const res = await crearNuevaInspectora({ nombre: nombreInsp });
    if (!res.ok) {
      alert("Error creando Gerencia / Inspectora: " + (res.error || "Revisa los datos"));
      return;
    }
    catalogos.inspectoras.push(res.inspectora);
    catalogos.inspectoras.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    renderizarSelectInspectoras(catalogos.inspectoras, res.inspectora.id);
    document.getElementById("newInspNombre").value = "";
    boxNuevaInsp.classList.add("oculto");
  });

  document.getElementById("btnGpsNuevaObra").addEventListener("click", () => {
    if (!navigator.geolocation) {
      document.getElementById("estadoGpsNuevaObra").textContent = "Geolocalización no soportada en este navegador.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        document.getElementById("newObraLat").value = pos.coords.latitude.toFixed(6);
        document.getElementById("newObraLng").value = pos.coords.longitude.toFixed(6);
        document.getElementById("estadoGpsNuevaObra").textContent = "Coordenadas capturadas.";
        pickerNuevaObra?.actualizarPin(pos.coords.latitude, pos.coords.longitude, true, 16);
      },
      () => {
        document.getElementById("estadoGpsNuevaObra").textContent = "No se pudo obtener ubicación GPS.";
      }
    );
  });

  document.getElementById("formNuevaObra").addEventListener("submit", async (e) => {
    e.preventDefault();
    const rolEfNueva = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
    const puedeSupNueva = ROLES_ASIGNAR_SUPERVISOR.has(rolEfNueva);
    const selSup = document.getElementById("newObraSupervisor");
    const optSup = puedeSupNueva ? selSup?.selectedOptions?.[0] : null;
    const supCatId = puedeSupNueva ? (selSup?.value || null) : null;

    const semVal = document.getElementById("newObraSemaforo").value || "GRIS";
    const certVal = document.getElementById("newObraCertificado")?.value.trim() || "";
    const fechaInspNuevaVal = document.getElementById("newObraFechaInspeccion")?.value.trim() || "";
    if (certVal && semVal === "GRIS") {
      alert("Ingresaste un N° de Certificado de Etiqueta. Selecciona el color correspondiente (Roja, Amarilla, Verde o Blanca).");
      document.getElementById("newObraSemaforo")?.focus();
      return;
    }
    if (certVal && !fechaInspNuevaVal) {
      alert("Ingresaste un N° de Certificado de Etiqueta. Debes indicar también la Fecha de Inspección de Habitabilidad correspondiente.");
      document.getElementById("newObraFechaInspeccion")?.focus();
      return;
    }

    const muniSel = document.getElementById("newObraMunicipioSel")?.value.trim() || "";
    const parroq = (document.getElementById("newObraParroquiaSel")?.value || "").trim();
    const muniParroq = parroq ? `${muniSel} / ${parroq}` : muniSel;

    const res = await crearNuevaObra({
      nro_seguimiento: document.getElementById("newObraNro").value,
      estado_geografico: document.getElementById("newObraEstado").value === "CARACAS" ? "DISTRITO CAPITAL" : document.getElementById("newObraEstado").value,
      nombre: document.getElementById("newObraNombre").value,
      categoria_obra: document.getElementById("newObraCategoria")?.value || "Habitabilidad",
      uso_edificacion: document.getElementById("newObraUso")?.value || "— Sin uso —",
      municipio_parroquia: muniParroq,
      ubicacion_referencia: document.getElementById("newObraRef").value,
      objeto: document.getElementById("newObraObjeto").value,
      estado_obra: document.getElementById("newObraEstadoObra")?.value || null,
      semaforo: semVal,
      numero_certificado_etiqueta: certVal || null,
      fecha_inspeccion_habitabilidad: fechaInspNuevaVal || null,
      evaluacion_texto: document.getElementById("newObraEvaluacion").value,
      fecha_inicio: document.getElementById("newObraInicio").value || null,
      fecha_culminacion: document.getElementById("newObraCulminacion").value || null,
      frentes_trabajo: document.getElementById("newObraFrentes").value,
      contratista_id: document.getElementById("newObraContratista").value || null,
      empresa_inspeccion_id: document.getElementById("newObraInspectora").value || null,
      supervisor_catalogo_id: supCatId,
      ingeniero_supervisor_id: supCatId ? (optSup?.getAttribute("data-profile") || null) : null,
      ingeniero_supervisor_nombre: supCatId ? (optSup?.getAttribute("data-nombre") || optSup?.textContent || null) : null,
      ingeniero_supervisor_telefono: supCatId ? (optSup?.getAttribute("data-tlf") || null) : null,
      residente_nombre: document.getElementById("newObraResidente").value,
      residente_telefono: document.getElementById("newObraResidenteTlf").value,
      inspector_contacto: document.getElementById("newObraInspector").value,
      inspector_telefono: document.getElementById("newObraInspectorTlf").value,
      vocera_comunal: document.getElementById("newObraVocera").value,
      vocera_telefono: document.getElementById("newObraVoceraTlf").value,
      n_casas: document.getElementById("newObraCasas").value,
      n_apartamentos: document.getElementById("newObraAptos").value,
      n_edificios: document.getElementById("newObraEdif").value,
      n_modulos: document.getElementById("newObraModulos")?.value || 0,
      n_instituciones: document.getElementById("newObraInst").value,
      n_aulas: document.getElementById("newObraAulas").value,
      cantidad_personal: document.getElementById("newObraPersonal").value,
      familias_beneficiadas: document.getElementById("newObraFamilias").value,
      habitantes_beneficiados: document.getElementById("newObraHabitantes").value,
      latitud: document.getElementById("newObraLat").value,
      longitud: document.getElementById("newObraLng").value
    });

    if (!res.ok) {
      alert("Error al guardar la obra: " + (res.error || "Revisa los campos"));
      return;
    }

    alert(
      res.offline
        ? "Sin conexión: obra guardada en cola local."
        : supCatId
        ? "Obra creada exitosamente en Supabase con su Ingeniero Supervisor asignado."
        : "Obra asignada exitosamente. Ya llegó a la bandeja del Ing. Osmel Mejías para asignar Ingeniero Supervisor y activar la carga de detalles."
    );

    e.target.reset();
    poblarSelectEstadosVE(document.getElementById("newObraEstado"), { incluirTodos: false, valorActual: "" });
    const selMunR = document.getElementById("newObraMunicipioSel");
    poblarSelectMunicipiosVE(selMunR, "", "");
    poblarSelectParroquiasVE(document.getElementById("newObraParroquiaSel"), "", "", "", { opcional: true });
    const semR = document.getElementById("newObraSemaforo");
    if (semR) semR.value = "";
    const hintR = document.getElementById("newObraEmisorHint");
    if (hintR) hintR.textContent = textoEmisorPorColor("");
    panelNuevaObra.classList.add("oculto");
    refrescarTamanoMapa();

    if (!res.offline) {
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(res.obra?.id ?? null);
    }
  });

  document.getElementById("btnUsarGps").addEventListener("click", () => {
    if (!navigator.geolocation) {
      document.getElementById("estadoGps").textContent = "Geolocalización no soportada en este navegador.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coordsGpsActuales = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        document.getElementById("estadoGps").textContent =
          `GPS listo: ${coordsGpsActuales.lat.toFixed(5)}, ${coordsGpsActuales.lng.toFixed(5)}`;
      },
      () => {
        document.getElementById("estadoGps").textContent = "No se pudo obtener GPS.";
      }
    );
  });

  document.getElementById("formReporteCampo").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!obraActual) {
      alert("Selecciona primero una obra válida.");
      return;
    }
    const idObraEditada = obraActual.id;
    const res = await registrarAvanceDiario({
      obra_id: idObraEditada,
      componente_id: document.getElementById("repComponente").value || null,
      avance_acumulado_pct: Number(document.getElementById("repAvance").value),
      descripcion: document.getElementById("repDescripcion").value,
      latitud: coordsGpsActuales.lat,
      longitud: coordsGpsActuales.lng
    });
    if (!res?.ok && !res?.offline) {
      alert("Error al guardar el avance: " + (res?.error || "Revisa los datos"));
      return;
    }
    alert(
      res.offline
        ? "Sin conexión: avance guardado en cola local y se enviará al recuperar señal."
        : "Avance registrado en Supabase."
    );
    e.target.reset();
    coordsGpsActuales = { lat: null, lng: null };
    document.getElementById("estadoGps").textContent = "";
    document.getElementById("panelReporteCampo").classList.add("oculto");
    refrescarTamanoMapa();

    if (!res.offline) {
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(idObraEditada);
    }
  });

  document.getElementById("btnGuardarEstilo").addEventListener("click", () => {
    estilos = {
      tituloInstitucional: document.getElementById("cfgTitulo").value,
      lema: document.getElementById("cfgLema").value,
      colorPrimario: document.getElementById("cfgColorPrimario").value,
      colorAcento: document.getElementById("cfgColorAcento").value,
      tema: document.getElementById("cfgTema").value,
      secciones: {
        componentes: document.getElementById("cfgSecComponentes").checked,
        fotos: document.getElementById("cfgSecFotos").checked,
        impacto: document.getElementById("cfgSecImpacto").checked,
        bloques: document.getElementById("cfgSecBloques").checked
      }
    };
    guardarEstilos(estilos);
    estilos = obtenerEstilos();
    aplicarEstilos();
  });

  document.getElementById("btnRestablecerEstilo").addEventListener("click", () => {
    estilos = { ...ESTILOS_DEFECTO, secciones: { ...ESTILOS_DEFECTO.secciones } };
    guardarEstilos(estilos);
    aplicarEstilos();
  });
}

function limpiarDatosPrivadosYPaneles(authObj = window.FVR_AUTH) {
  todas = [];
  autorizadas = [];
  filtradas = [];
  obraActual = null;
  catalogos = { contratistas: [], inspectoras: [], supervisores: [] };
  datosCargadosParaSesion = false;
  mapaTieneVistaValidaConObras = false;
  inicioMapaActivo = true;
  multivistaActiva = false;
  if (huboSesionOperativaEnEstaCarga) {
    limpiarEstadoTrabajoGuardado();
    huboSesionOperativaEnEstaCarga = false;
  }

  document.body.classList.remove("ocultar-barra-filtros");
  document.body.classList.add("sin-sesion");
  sincronizarVisibilidadTopbarPorSesion();
  window.FVR_CERRAR_MENU?.();

  [
    "panelCronogramaAlertas",
    "panelDashboardEstadal",
    "panelGestionFotos",
    "panelDirectorioFVR",
    "panelAvancesSemanales",
    "panelReportesRapidosFVR",
    "panelExpedientesFVR",
    "panelPartidasFVR",
    "panelOACFVR",
    "panelPsicosocialFVR",
    "panelEntesProcuraFVR",
    "panelSalaSituacional",
    "panelFichaEntregaFVR",
    "panelSinEtiquetaGris",
    "panelListaNegraFVR",
    "panelAsignarSupervisoresFVR",
    "panelPendientesSupervisorFVR",
    "panelPermisosSuperAdmin",
    "panelSeguridadAdmin",
    "panelNuevaObra",
    "panelEditarObraGeneral",
    "panelPersonalizar",
    "panelReporteCampo",
    "bannerReporteEspecialObra",
    "bandejaFlujoObrasFVR",
    "avisoAlcanceRol"
  ].forEach((id) => {
    document.getElementById(id)?.classList.add("oculto");
  });

  const sel = document.getElementById("selectorObra");
  if (sel) sel.innerHTML = "";
  cerrarSelectorObraCustom();
  sincronizarSelectorObraCustom();
  if (capaMarcadores) capaMarcadores.clearLayers();

  const estEl = document.getElementById("estadoConexion");
  if (estEl) {
    const esPend = String(authObj?.rolEfectivo || "").toUpperCase() === "PENDIENTE";
    estEl.textContent = esPend
      ? "Cuenta pendiente de activación por el Administrador"
      : "Acceso Privado · Plataforma Institucional";
  }
}

async function cargarDatosPrivadosSistema() {
  if (cargandoDatosEnCurso || !tieneSesionOperativa()) return;
  cargandoDatosEnCurso = true;

  const estEl = document.getElementById("estadoConexion");
  if (estEl) estEl.textContent = "Cargando cartera autorizada...";

  try {
    try {
      catalogos = await cargarCatalogosFVR();
      renderizarSelectContratistas(catalogos.contratistas);
      renderizarSelectInspectoras(catalogos.inspectoras);
      renderizarSelectSupervisores(catalogos.supervisores);
    } catch (err) {
      console.warn("Error cargando catálogos:", err);
    }

    try {
      const { obras, desdeCache } = await cargarSistemaFVR();
      todas = obras || [];
      ultimosDatosDesdeCache = Boolean(desdeCache);
      errorConexionObras = false;
    } catch (err) {
      console.warn("Error cargando obras:", err);
      todas = [];
      ultimosDatosDesdeCache = false;
      errorConexionObras = true;
      if (estEl) estEl.textContent = "Sin conexión con el servidor";
    }

    datosCargadosParaSesion = true;
    huboSesionOperativaEnEstaCarga = true;
    document.body.classList.remove("sin-sesion");
    sincronizarVisibilidadTopbarPorSesion();
    organizarMenuPorCategorias();

    actualizarLabelsPorRol();
    const authIni = window.FVR_AUTH || {};
    ultimaFirmaAuth = `${authIni.rolEfectivo || ""}|${authIni.estadoEfectivo || ""}|${authIni.contratistaEfectivoId || ""}|${authIni.inspectoraEfectivaId || ""}|${authIni.supervisorEfectivoId || ""}|${tienePermiso("ver_obras") ? "1" : "0"}`;

    const estadoGuardado = leerEstadoTrabajoGuardado(obtenerUidSesionActual(authIni));
    if (estadoGuardado) {
      restaurandoEstadoTrabajo = true;
      try {
        const f = estadoGuardado.filtros || {};
        sincronizarBloqueoEstadoPorRol(authIni);
        const selEst = document.getElementById("filtroEstado");
        if (selEst && !selEst.disabled && f.estado && Array.from(selEst.options).some((o) => o.value === f.estado)) {
          selEst.value = f.estado;
        }
        poblarFiltroMunicipioPrincipal(false);
        const selMun = document.getElementById("filtroMunicipio");
        if (selMun && !selMun.disabled && f.municipio && Array.from(selMun.options).some((o) => o.value === f.municipio)) {
          selMun.value = f.municipio;
        }
        poblarFiltroParroquiaPrincipal(false);
        const selPar = document.getElementById("filtroParroquia");
        if (f.parroquia) {
          if (selPar && !selPar.disabled && Array.from(selPar.options).some((o) => o.value === f.parroquia)) {
            selPar.value = f.parroquia;
            parroquiaPendienteRestaurar = "";
          } else {
            parroquiaPendienteRestaurar = f.parroquia;
          }
        }
        const selEtq = document.getElementById("filtroEtiqueta");
        if (selEtq && f.etiqueta && Array.from(selEtq.options).some((o) => o.value === f.etiqueta)) {
          selEtq.value = f.etiqueta;
        }
        const inpTxt = document.getElementById("filtroTexto");
        if (inpTxt && typeof f.texto === "string") {
          inpTxt.value = f.texto;
        }

        const botonesARestaurar = Array.isArray(estadoGuardado.botonesActivos) ? estadoGuardado.botonesActivos : [];
        const hayBotonDeObraARestaurar = botonesARestaurar.some((btnId) =>
          (MAPA_BOTON_PANELES_MENU[btnId] || []).some((pid) => PANELES_CON_BARRA_FILTROS.includes(pid))
        );
        const debeRestaurarObra = Boolean(
          estadoGuardado.obraId !== null &&
          estadoGuardado.obraId !== undefined &&
          (estadoGuardado.modoMapa === "obra" || hayBotonDeObraARestaurar)
        );
        modoMapa = debeRestaurarObra && estadoGuardado.modoMapa === "obra" ? "obra" : "todas";
        inicioMapaActivo = Boolean(estadoGuardado.inicioMapaActivo);
        multivistaActiva = Boolean(estadoGuardado.multivistaActiva);
        aplicarFiltros(debeRestaurarObra ? estadoGuardado.obraId : null);

        // Restaurar módulos/vistas que estaban abiertos antes de salir o refrescar
        cerrarPanelesSecundarios();
        aplicarVisibilidadInicioMapa();

        setTimeout(() => {
          const mvReal = Boolean(estadoGuardado.multivistaActiva);
          const inicioReal = Boolean(estadoGuardado.inicioMapaActivo);
          multivistaActiva = true; // Permite abrir múltiples paneles restaurados sin que se cierren entre sí

          botonesARestaurar.forEach((btnId) => {
            if (btnId === "btnVistaFichas") {
              const pref = estadoGuardado.ultimaFichaActiva || "tecnica";
              if (pref === "ejecutiva" && tienePermiso("ficha_ejecutiva")) {
                ultimaFichaActiva = "ejecutiva";
                document.getElementById("fichaEjecutiva")?.classList.remove("oculto");
                window.FVR_FICHA_MAESTRA?.renderizar?.(obraActual || null, { forzarRecarga: Boolean(obraActual) });
              } else if (pref === "entrega" && tienePermiso("ficha_entrega")) {
                ultimaFichaActiva = "entrega";
                document.getElementById("panelFichaEntregaFVR")?.classList.remove("oculto");
                window.FVR_FICHA_ENTREGA?.renderizar?.(obraActual || null, { forzarRecarga: Boolean(obraActual) });
              } else if (tienePermiso("ficha_tecnica")) {
                ultimaFichaActiva = "tecnica";
                document.getElementById("fichaTecnica")?.classList.remove("oculto");
                window.FVR_FICHA_TECNICA?.renderizar?.(obraActual || null, { forzarRecarga: Boolean(obraActual) });
              }
              return;
            }
            if (btnId === "btnVistaEjecutiva") {
              if (obraActual && tienePermiso("ficha_ejecutiva")) {
                ultimaFichaActiva = "ejecutiva";
                document.getElementById("fichaEjecutiva")?.classList.remove("oculto");
              }
              return;
            }
            if (btnId === "btnVistaTecnica") {
              if (obraActual && tienePermiso("ficha_tecnica")) {
                ultimaFichaActiva = "tecnica";
                document.getElementById("fichaTecnica")?.classList.remove("oculto");
                window.FVR_FICHA_TECNICA?.renderizar?.(obraActual, { forzarRecarga: true });
              }
              return;
            }
            if (btnId === "btnVistaEntregaPresidencial") {
              if (obraActual && tienePermiso("ficha_entrega")) {
                ultimaFichaActiva = "entrega";
                document.getElementById("panelFichaEntregaFVR")?.classList.remove("oculto");
                window.FVR_FICHA_ENTREGA?.renderizar?.(obraActual, { forzarRecarga: true });
              }
              return;
            }
            if (btnId === "btnEditarObraGeneral" && !obraActual) return;
            const btn = document.getElementById(btnId);
            if (!btn || btn.style.display === "none" || btn.classList.contains("oculto")) return;
            if (!esBotonPanelAbierto(btnId)) {
              btn.click();
            }
          });

          multivistaActiva = mvReal;
          inicioMapaActivo = inicioReal;
          window.FVR_CERRAR_MENU?.();
          restaurandoEstadoTrabajo = false;
          sincronizarEstadosBotonesMenu({ asegurarAlgoVisible: true });
          if (inicioMapaActivo) {
            actualizarMapa({ reencuadrar: true });
          }
        }, 120);
      } catch {
        restaurandoEstadoTrabajo = false;
        inicioMapaActivo = true;
        multivistaActiva = false;
        modoMapa = "todas";
        aplicarFiltros();
        mostrarVistaPrincipal("mapa", { soloInicio: true });
      }
    } else {
      inicioMapaActivo = true;
      multivistaActiva = false;
      modoMapa = "todas";
      aplicarFiltros();
      mostrarVistaPrincipal("mapa", { soloInicio: true });

      // Para Presidencia FVR (Nivel 4 · Ing. Jacquelin Farías), abrir Sala Situacional como pantalla principal en sesión nueva
      if (String(authIni.rolEfectivo || "").toUpperCase() === "PRESIDENCIA" && tienePermiso("sala_situacional")) {
        setTimeout(() => {
          window.FVR_SALA_SITUACIONAL?.abrir?.();
        }, 260);
      }
    }

    // Garantizar que el mapa se dibuje y encuadre una sola vez tras el pintado real del DOM
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (inicioMapaActivo) actualizarMapa({ reencuadrar: true });
      }, 220);
    });

    emitirEvento("fvr:datos-cargados", { todas: autorizadas, filtradas, obraActual, catalogos });
  } finally {
    cargandoDatosEnCurso = false;
  }
}

async function iniciarAplicacion() {
  iniciarObservadorSesionTopbar();
  if ("serviceWorker" in navigator) {
    const teniaControlador = Boolean(navigator.serviceWorker.controller);
    let recargandoPorSW = false;

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!teniaControlador || recargandoPorSW) return;
      guardarEstadoTrabajoActual();
      if (usuarioEditandoFormularioActivo()) {
        recargaPendienteSW = true;
        return;
      }
      recargandoPorSW = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "hidden") {
            guardarEstadoTrabajoActual();
          } else if (document.visibilityState === "visible") {
            if (recargaPendienteSW) {
              aplicarRecargaSWPendienteSiSeguro();
            } else if (navigator.onLine) {
              reg.update().catch(() => {});
            }
          }
        });
      })
      .catch((err) => {
        console.warn("No se pudo registrar el Service Worker:", err);
      });
  }

  try {
    localStorage.removeItem("fvr_estado_trabajo_v1");
  } catch {
    // ignorar
  }
  adaptarInterfazAjustesIntegrales();
  crearInterfazAsignarSupervisores();
  crearInterfazPendientesSupervisor();
  // Cargar módulos de Bloques 4, 6 y Soporte Técnico sin requerir cambios en index.html
  import("./mod-partidas.js").catch((err) => console.warn("Módulo mod-partidas.js pendiente:", err));
  import("./mod-soporte.js").catch((err) => console.warn("Módulo mod-soporte.js pendiente:", err));
  import("./mod-sala-situacional.js").catch((err) => console.warn("Módulo mod-sala-situacional.js pendiente:", err));
  import("./mod-oac.js").catch((err) => console.warn("Módulo mod-oac.js pendiente:", err));
  import("./mod-entes-procura.js").catch((err) => console.warn("Módulo mod-entes-procura.js pendiente:", err));
  import("./mod-contingencias.js").catch((err) => console.warn("Módulo mod-contingencias.js pendiente:", err));
  import("./mod-ficha-maestra.js").catch((err) => console.warn("Módulo mod-ficha-maestra.js pendiente:", err));
  import("./mod-ficha-entrega.js").catch((err) => console.warn("Módulo mod-ficha-entrega.js pendiente:", err));
  import("./mod-ficha-tecnica.js").catch((err) => console.warn("Módulo mod-ficha-tecnica.js pendiente:", err));
  import("./mod-psicosocial.js").catch((err) => console.warn("Módulo mod-psicosocial.js pendiente:", err));
  import("./mod-lista-negra.js").catch((err) => console.warn("Módulo mod-lista-negra.js pendiente:", err));
  aplicarEstilos();
  inicializarEventos();
  actualizarTodosSelectsEstadosEnDOM(document);

  // Botón principal de la Portada Privada
  document.getElementById("btnIngresarPortada")?.addEventListener("click", () => {
    if (window.FVR_AUTH?.sesion) {
      if (window.FVR_SEGURIDAD?.abrirPerfil) window.FVR_SEGURIDAD.abrirPerfil();
      else document.getElementById("btnAccesoSeguridad")?.click();
    } else if (window.FVR_SEGURIDAD?.abrirLogin) {
      window.FVR_SEGURIDAD.abrirLogin();
    } else {
      document.getElementById("btnAccesoSeguridad")?.click();
    }
  });

  // Privacidad estricta: NO descargar ni mostrar obras hasta que mod-seguridad.js valide una sesión activa (incluyendo 2FA)
  if (tieneSesionOperativa(window.FVR_AUTH)) {
    await cargarDatosPrivadosSistema();
  } else {
    limpiarDatosPrivadosYPaneles(window.FVR_AUTH);
  }
}

window.addEventListener("pagehide", () => {
  guardarEstadoTrabajoActual();
});

iniciarAplicacion();
setTimeout(() => iniciarObservadorSelectoresDelicados(), 120);
