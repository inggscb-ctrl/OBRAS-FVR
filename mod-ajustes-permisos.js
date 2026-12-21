// mod-ajustes-permisos.js — Atributos por Rol y Usuario + 24 Estados y 335 Municipios en Todos los Módulos, Simulador y Usuarios
import { supabase } from "./supabase-api.js";
import {
  poblarSelectEstadosVE,
  poblarSelectMunicipiosVE,
  poblarSelectParroquiasVE,
  actualizarTodosSelectsEstadosEnDOM,
  normalizarEstadoVE
} from "./ve-geo.js";

const CACHE_ROLES_KEY = "fvr_plantillas_roles_v7";

const ATRIBUTOS_CATALOGO = [
  { clave: "ver_obras", nombre: "Ver Obras y Mapa", btnIds: ["btnVistaMapaInicio"] },
  { clave: "sala_situacional", nombre: "CCO (Centro de Control de Operaciones)", btnIds: ["btnToggleSalaSituacional"] },
  { clave: "ficha_tecnica", nombre: "Ficha Técnica Integral (en Fichas)", btnIds: [] },
  { clave: "ficha_ejecutiva", nombre: "Ficha Ejecutiva (en Fichas)", btnIds: [] },
  { clave: "ficha_entrega", nombre: "Ficha Entrega Presidencial (en Fichas)", btnIds: [] },
  { clave: "imprimir", nombre: "Imprimir / PDF", btnIds: ["btnImprimir"] },
  { clave: "dashboard", nombre: "Dashboard General", btnIds: ["btnToggleDashboard"] },
  { clave: "crear_obra", nombre: "Nueva Obra (Contrataciones)", btnIds: ["btnToggleNuevaObra"] },
  { clave: "asignar_supervisores", nombre: "Asignar Obras (Supervisores)", btnIds: ["btnToggleAsignarSupervisores"] },
  { clave: "editar_obra", nombre: "Editar Obra / Edificios / Casas", btnIds: ["btnEditarObraGeneral"] },
  { clave: "sin_etiqueta", nombre: "Sin Etiqueta (Gris)", btnIds: ["btnToggleSinEtiqueta"] },
  { clave: "lista_negra", nombre: "Lista Negra (Sin Atender)", btnIds: ["btnToggleListaNegra"] },
  { clave: "avances", nombre: "Avances y Validación", btnIds: ["btnToggleAvancesSemanales"] },
  { clave: "reportes_rapidos", nombre: "Reportes Rápidos / Contingencias", btnIds: ["btnToggleReportesRapidos"] },
  { clave: "fotos", nombre: "Evidencias Fotográficas", btnIds: ["btnToggleFotos"] },
  { clave: "cronograma", nombre: "Cronograma / Alertas", btnIds: ["btnToggleCronograma"] },
  { clave: "expedientes", nombre: "Expedientes", btnIds: ["btnToggleExpedientes"] },
  { clave: "partidas", nombre: "Partidas / Obras Extras", btnIds: ["btnTogglePartidas"] },
  { clave: "oac", nombre: "Atención Ciudadano (OAC)", btnIds: ["btnToggleOAC"] },
  { clave: "psicosocial", nombre: "Atención Psicosocial (Privado)", btnIds: ["btnTogglePsicosocial"] },
  { clave: "entes_procura", nombre: "Entes Adscritos / Procura", btnIds: ["btnToggleEntesProcura"] },
  { clave: "directorio", nombre: "Directorio", btnIds: ["btnToggleDirectorio"] },
  // { clave: "personalizar", nombre: "Personalizar Diseño", btnIds: ["btnTogglePersonalizar"] }, // Suspendido temporalmente
  {
    clave: "sesion_unica",
    nombre: "Sesión única por dispositivo",
    btnIds: [],
    esSeguridad: true,
    desc: "Si está activo, al iniciar sesión en un dispositivo nuevo se cerrarán automáticamente las sesiones previas de este usuario en otros equipos."
  }
];

const ROLES_INFO = [
  { clave: "SUPER_ADMIN", nivel: "Nivel 3 · Estratégico (Admin)", nombre: "Super Admin", desc: "Control total nacional y gestión de seguridad, soporte y atributos." },
  { clave: "PRESIDENCIA", nivel: "Nivel 4 · Político", nombre: "Presidencia FVR", desc: "Ing. Jacquelin Farías — Comando superior, CCO (Centro de Control de Operaciones) y consolidado nacional." },
  { clave: "DIRECTOR_GENERAL", nivel: "Nivel 3 · Estratégico", nombre: "Dir. Ejecución de Seguimiento y Control (DG)", desc: "Ing. Osmel Mejías — Validación suprema, fecha de entrega, asignación exclusiva de supervisores y criterio en partidas." },
  { clave: "DIRECTORA_CONTRATACIONES", nivel: "Nivel 3 · Estratégico", nombre: "Directora de Ejecución de Obras", desc: "Ing. Siboney Tineo — Autoridad única de aprobación definitiva de nuevas partidas/obras extras y expedientes." },
  { clave: "DIRECTOR_MATERIALES", nivel: "Nivel 3 · Estratégico", nombre: "Dir. Procura y Logística de Materiales", desc: "Ramón Narváez — Procura, logística de materiales, nóminas y catálogo de Entes Adscritos." },
  { clave: "GESTION_SOCIAL", nivel: "Nivel 3 · Estratégico", nombre: "Oficina de Atención al Ciudadano (OAC)", desc: "Atención ciudadana, casos sociales, jornadas y ayudas comunitarias." },
  { clave: "PSICOLOGIA_OAC", nivel: "Nivel 3 · Especialista Reservado", nombre: "Atención Psicosocial (Psicólogo)", desc: "Módulo reservado e independiente para seguimiento psicosocial confidencial." },
  { clave: "RESPONSABLE_ENTE", nivel: "Nivel 1 · Operativo Ente", nombre: "Responsable de Ente Adscrito", desc: "Carga los avances físicos de las obras ejecutadas por su Ente Adscrito." },
  { clave: "INGENIERO_SUPERVISOR", nivel: "Nivel 2 · Operacional", nombre: "Ingeniero Supervisor", desc: "Apoyo técnico de Seguimiento y Control: supervisión de obras contratadas y entes adscritos." },
  { clave: "UNIDAD_CONTRATACIONES", nivel: "Nivel 2 · Operacional", nombre: "Unidad de Apoyo de Ejecución de Obras", desc: "Alta de obras nuevas (sin asignar supervisor), directorio, expedientes y carga de adendums." },
  { clave: "UNIDAD_MATERIALES", nivel: "Nivel 2 · Operacional", nombre: "Unidad de Apoyo / Ingenieros de Materiales", desc: "Apoyo técnico-logístico de Procura y Logística de Materiales para Entes Adscritos." },
  { clave: "INSPECCION", nivel: "Nivel 1 · Operativo", nombre: "Inspección (Gerencia Inspectora)", desc: "Solo modifica porcentajes de avance/validación, memoria fotográfica y documentación técnica." },
  { clave: "CONTRATISTA", nivel: "Nivel 1 · Operativo", nombre: "Contratista (Empresa Ejecutora)", desc: "Solo modifica porcentajes de avance, memoria fotográfica y documentación técnica." }
];

const ROLES_SELECTOR_USUARIO = [
  ...ROLES_INFO.map((r) => r.clave),
  "PENDIENTE"
];

const MATRIZ_POR_DEFECTO = {
  SUPER_ADMIN: {
    ver_obras: true, sala_situacional: true,
    ficha_ejecutiva: true, ficha_entrega: true, ficha_tecnica: true, imprimir: true,
    dashboard: false, crear_obra: true, asignar_supervisores: true, editar_obra: true, bloques: true,
    sin_etiqueta: true, lista_negra: true, avances: true, reportes_rapidos: true, fotos: true, cronograma: true,
    expedientes: true, partidas: true, oac: true, psicosocial: true, entes_procura: true, directorio: true, personalizar: false, sesion_unica: false
  },
  PRESIDENCIA: {
    ver_obras: true, sala_situacional: true,
    ficha_ejecutiva: true, ficha_entrega: true, ficha_tecnica: false, imprimir: true,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: true, avances: false, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: false, partidas: false, oac: false, psicosocial: false, entes_procura: false, directorio: true, personalizar: false, sesion_unica: false
  },
  DIRECTOR_GENERAL: {
    ver_obras: true, sala_situacional: true,
    ficha_ejecutiva: true, ficha_entrega: true, ficha_tecnica: true, imprimir: true,
    dashboard: false, crear_obra: false, asignar_supervisores: true, editar_obra: true, bloques: true,
    sin_etiqueta: true, lista_negra: true, avances: true, reportes_rapidos: true, fotos: false, cronograma: true,
    expedientes: true, partidas: true, oac: false, psicosocial: false, entes_procura: true, directorio: true, personalizar: false, sesion_unica: false
  },
  DIRECTORA_CONTRATACIONES: {
    ver_obras: true, sala_situacional: true,
    ficha_ejecutiva: true, ficha_entrega: true, ficha_tecnica: false, imprimir: true,
    dashboard: false, crear_obra: true, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: true, avances: false, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: true, partidas: true, oac: false, psicosocial: false, entes_procura: false, directorio: true, personalizar: false, sesion_unica: false
  },
  DIRECTOR_MATERIALES: {
    ver_obras: true, sala_situacional: true,
    ficha_ejecutiva: true, ficha_entrega: true, ficha_tecnica: false, imprimir: true,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: true, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: true, partidas: false, oac: false, psicosocial: false, entes_procura: true, directorio: true, personalizar: false, sesion_unica: false
  },
  UNIDAD_CONTRATACIONES: {
    ver_obras: true, sala_situacional: false,
    ficha_ejecutiva: false, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: true, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: true, avances: false, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: true, partidas: true, oac: false, psicosocial: false, entes_procura: false, directorio: true, personalizar: false, sesion_unica: false
  },
  UNIDAD_MATERIALES: {
    ver_obras: true, sala_situacional: false,
    ficha_ejecutiva: true, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: true, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: true, partidas: false, oac: false, psicosocial: false, entes_procura: true, directorio: false, personalizar: false, sesion_unica: false
  },
  INGENIERO_SUPERVISOR: {
    ver_obras: true, sala_situacional: true,
    ficha_ejecutiva: true, ficha_entrega: true, ficha_tecnica: false, imprimir: true,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: true, bloques: true,
    sin_etiqueta: false, lista_negra: true, avances: true, reportes_rapidos: true, fotos: true, cronograma: false,
    expedientes: true, partidas: false, oac: false, psicosocial: false, entes_procura: true, directorio: true, personalizar: false, sesion_unica: false
  },
  GESTION_SOCIAL: {
    ver_obras: true, sala_situacional: true,
    ficha_ejecutiva: true, ficha_entrega: true, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: false, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: false, partidas: false, oac: true, psicosocial: false, entes_procura: false, directorio: true, personalizar: false, sesion_unica: false
  },
  INSPECCION: {
    ver_obras: true, sala_situacional: false,
    ficha_ejecutiva: false, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: true, reportes_rapidos: true, fotos: true, cronograma: false,
    expedientes: true, partidas: false, oac: false, psicosocial: false, entes_procura: false, directorio: false, personalizar: false, sesion_unica: false
  },
  CONTRATISTA: {
    ver_obras: true, sala_situacional: false,
    ficha_ejecutiva: false, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: true, reportes_rapidos: true, fotos: true, cronograma: false,
    expedientes: true, partidas: false, oac: false, psicosocial: false, entes_procura: false, directorio: false, personalizar: false, sesion_unica: false
  },
  RESPONSABLE_ENTE: {
    ver_obras: false, sala_situacional: false,
    ficha_ejecutiva: true, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: false, reportes_rapidos: true, fotos: false, cronograma: false,
    expedientes: false, partidas: false, oac: false, psicosocial: false, entes_procura: true, directorio: false, personalizar: false, sesion_unica: false
  },
  PSICOLOGIA_OAC: {
    ver_obras: false, sala_situacional: false,
    ficha_ejecutiva: false, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: false, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: false, partidas: false, oac: false, psicosocial: true, entes_procura: false, directorio: false, personalizar: false, sesion_unica: false
  },
  PENDIENTE: {
    ver_obras: false, sala_situacional: false,
    ficha_ejecutiva: false, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: false, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: false, partidas: false, oac: false, psicosocial: false, entes_procura: false, directorio: false, personalizar: false, sesion_unica: false
  },
  ANON: {
    ver_obras: false, sala_situacional: false,
    ficha_ejecutiva: false, ficha_entrega: false, ficha_tecnica: false, imprimir: false,
    dashboard: false, crear_obra: false, asignar_supervisores: false, editar_obra: false, bloques: false,
    sin_etiqueta: false, lista_negra: false, avances: false, reportes_rapidos: false, fotos: false, cronograma: false,
    expedientes: false, partidas: false, oac: false, psicosocial: false, entes_procura: false, directorio: false, personalizar: false, sesion_unica: false
  }
};

let tabPermActiva = "roles";
let plantillasRolesGuardadas = leerCachePlantillas();
let usuariosListaCache = [];
let rolEditandoPlantilla = null;
let usuarioEditandoPerms = null;
let permisosUsuarioActual = {};
let timerScanGeoDom = null;
let timerBarraObs = null;
let timerReaplicarPerms = null;
let barraObsInst = null;
let aplicandoVisibilidad = false;
let ultimoPermisoVerObras = null;
let ultimoUidPermsCargado = null;

function leerCachePlantillas() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_ROLES_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function guardarCachePlantillas(obj) {
  try {
    localStorage.setItem(CACHE_ROLES_KEY, JSON.stringify(obj || {}));
  } catch {
    // ignorar
  }
}

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function obtenerAuth() {
  return (
    window.FVR_AUTH || {
      sesion: null,
      perfil: null,
      rolReal: "ANON",
      rolEfectivo: "ANON",
      esSuperAdmin: false
    }
  );
}

function asegurarIdBotonImprimir() {
  if (document.getElementById("btnImprimir")) return document.getElementById("btnImprimir");
  const botones = document.querySelectorAll("#barraBotonesHeader button, header.topbar button");
  for (const b of botones) {
    const onclickAttr = String(b.getAttribute("onclick") || "").toLowerCase();
    const txt = String(b.textContent || "").toLowerCase();
    if (onclickAttr.includes("print") || (txt.includes("imprimir") && txt.includes("pdf")) || txt.trim() === "imprimir") {
      b.id = "btnImprimir";
      return b;
    }
  }
  return null;
}

function obtenerPlantillaDeRol(rolClave) {
  const rol = String(rolClave || "ANON").toUpperCase();
  const base = { ...(MATRIZ_POR_DEFECTO[rol] || MATRIZ_POR_DEFECTO.ANON) };
  const guardada = plantillasRolesGuardadas?.[rol];
  if (guardada && typeof guardada === "object") {
    for (const a of ATRIBUTOS_CATALOGO) {
      if (typeof guardada[a.clave] === "boolean") {
        base[a.clave] = guardada[a.clave];
      }
    }
  }
  return base;
}

function calcularPermisosEfectivos() {
  const auth = obtenerAuth();
  const rolEf = String(auth.rolEfectivo || "ANON").toUpperCase();
  const base = obtenerPlantillaDeRol(rolEf);

  if (auth.esSuperAdmin && rolEf !== "SUPER_ADMIN") {
    return { mapa: base, overrides: {} };
  }

  const custom =
    permisosUsuarioActual && typeof permisosUsuarioActual === "object"
      ? permisosUsuarioActual
      : {};

  for (const attr of ATRIBUTOS_CATALOGO) {
    if (typeof custom[attr.clave] === "boolean") {
      base[attr.clave] = custom[attr.clave];
    }
  }
  return { mapa: base, overrides: custom };
}

function programarAplicarVisibilidad() {
  if (timerReaplicarPerms) clearTimeout(timerReaplicarPerms);
  timerReaplicarPerms = setTimeout(() => {
    timerReaplicarPerms = null;
    aplicarVisibilidadDinamicaBotones();
  }, 50);
}

window.FVR_PERMISOS = {
  puede: (clave) => {
    const mapa = calcularPermisosEfectivos().mapa;
    if (clave === "bloques") return Boolean(mapa.editar_obra);
    return Boolean(mapa[clave]);
  },
  tieneOverride: (clave) => calcularPermisosEfectivos().overrides[clave] === true,
  reaplicar: () => programarAplicarVisibilidad()
};

function aplicarPantallaInicioNeutral() {
  [
    "panelDashboardEstadal",
    "panelGestionBloques",
    "panelFotosObra",
    "panelDirectorioFVR",
    "panelCronogramaAlertas",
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
    "panelNuevaObra",
    "panelEditarObraGeneral",
    "panelPersonalizar",
    "panelReporteCampo",
    "panelPermisosSuperAdmin"
  ].forEach((id) => {
    document.getElementById(id)?.classList.add("oculto");
  });

  if (!document.body.classList.contains("sin-sesion") && window.FVR_APP?.mostrarVista) {
    window.FVR_APP.mostrarVista("mapa");
  } else {
    document.getElementById("fichaEjecutiva")?.classList.add("oculto");
    document.getElementById("fichaTecnica")?.classList.add("oculto");
    document.getElementById("panelResumenMapaInicio")?.classList.remove("oculto");
  }
}

function inyectarIngenieroSupervisorEnSimulador() {
  document.querySelectorAll("select").forEach((sel) => {
    const vals = Array.from(sel.options).map((o) => o.value);
    if (vals.includes("CONTRATISTA") && vals.includes("DIRECTOR_GENERAL") && !vals.includes("INGENIERO_SUPERVISOR")) {
      const opt = document.createElement("option");
      opt.value = "INGENIERO_SUPERVISOR";
      opt.textContent = "Ingeniero Supervisor";
      const optEstadal = Array.from(sel.options).find((o) => o.value === "DIRECTOR_ESTADAL");
      if (optEstadal && optEstadal.nextSibling) {
        sel.insertBefore(opt, optEstadal.nextSibling);
      } else {
        sel.appendChild(opt);
      }
    }
  });
}

function ajustarTextoFechaCulminacionPorPerfil() {
  const rol = String(obtenerAuth().rolEfectivo || "").toUpperCase();
  const esContrataciones = rol === "UNIDAD_CONTRATACIONES" || rol === "DIRECTORA_CONTRATACIONES";
  document.querySelectorAll("#ejTiraTresFechas small, #vistaAvFechas small").forEach((el) => {
    const t = el.textContent || "";
    if (esContrataciones && /Culminación Contractual/i.test(t)) {
      el.textContent = t.replace(/Contractual/gi, "").replace(/\s+/g, " ").trim();
    } else if (!esContrataciones && /^1\.\s*Fecha de Culminación$/i.test(t.trim())) {
      el.textContent = "1. Fecha de Culminación Contractual";
    } else if (!esContrataciones && /^Culminación$/i.test(t.trim())) {
      el.textContent = "Culminación Contractual";
    }
  });
}

function aplicarVisibilidadDinamicaBotones() {
  if (aplicandoVisibilidad) return;
  aplicandoVisibilidad = true;
  try {
  asegurarIdBotonImprimir();

  const auth = obtenerAuth();
  const { mapa } = calcularPermisosEfectivos();

  const ocultarBtnMenu = (el, visible) => {
    if (!el) return;
    el.style.display = visible ? "" : "none";
    el.classList.toggle("fvr-perm-oculto", !visible);
  };

  for (const attr of ATRIBUTOS_CATALOGO) {
    const permitido = Boolean(mapa[attr.clave]);
    for (const btnId of attr.btnIds) {
      ocultarBtnMenu(document.getElementById(btnId), permitido);
    }
  }

  // Botón unificado "Fichas": visible si el usuario tiene acceso a al menos una de las 3 fichas
  const puedeAlgunaFicha = Boolean(mapa.ficha_tecnica || mapa.ficha_ejecutiva || mapa.ficha_entrega);
  ocultarBtnMenu(document.getElementById("btnVistaFichas"), puedeAlgunaFicha);
  ["btnVistaEjecutiva", "btnVistaTecnica", "btnVistaEntregaPresidencial"].forEach((oldId) => {
    ocultarBtnMenu(document.getElementById(oldId), false);
  });

  // Cerrar de inmediato cualquier panel abierto cuyo permiso no corresponda al usuario/rol actual
  const PANELES_POR_PERMISO = {
    sala_situacional: ["panelSalaSituacional"],
    dashboard: ["panelDashboardEstadal"],
    crear_obra: ["panelNuevaObra"],
    asignar_supervisores: ["panelAsignarSupervisoresFVR"],
    editar_obra: ["panelEditarObraGeneral"],
    sin_etiqueta: ["panelSinEtiquetaGris"],
    lista_negra: ["panelListaNegraFVR"],
    avances: ["panelAvancesSemanales"],
    reportes_rapidos: ["panelReportesRapidosFVR"],
    fotos: ["panelFotosObra", "panelGestionFotos"],
    cronograma: ["panelCronogramaAlertas"],
    expedientes: ["panelExpedientesFVR"],
    partidas: ["panelPartidasFVR"],
    oac: ["panelOACFVR"],
    psicosocial: ["panelPsicosocialFVR"],
    entes_procura: ["panelEntesProcuraFVR"],
    directorio: ["panelDirectorioFVR"],
    personalizar: ["panelPersonalizar"]
  };
  Object.entries(PANELES_POR_PERMISO).forEach(([claveP, idsPaneles]) => {
    if (!mapa[claveP]) {
      idsPaneles.forEach((pid) => document.getElementById(pid)?.classList.add("oculto"));
    }
  });

  const estApp = window.FVR_APP?.obtenerEstado?.();
  if (estApp) {
    if (estApp.vistaActual === "ejecutiva" && !mapa.ficha_ejecutiva) {
      window.FVR_APP.mostrarVista("mapa");
    } else if (estApp.vistaActual === "tecnica" && !mapa.ficha_tecnica) {
      window.FVR_APP.mostrarVista("mapa");
    } else if (estApp.vistaActual === "entrega" && !mapa.ficha_entrega) {
      window.FVR_APP.mostrarVista("mapa");
    }
  }

  const enModoSuperAdmin = Boolean(
    auth.esSuperAdmin && String(auth.rolEfectivo || "").toUpperCase() === "SUPER_ADMIN"
  );
  ocultarBtnMenu(document.getElementById("btnTogglePermisosAdmin"), enModoSuperAdmin);
  if (!enModoSuperAdmin) {
    document.getElementById("panelPermisosSuperAdmin")?.classList.add("oculto");
  }

  const btnOldRep = document.getElementById("btnToggleReporte");
  if (btnOldRep && document.getElementById("btnToggleAvancesSemanales")) {
    ocultarBtnMenu(btnOldRep, false);
  }

  // Notificaciones "Pendientes por Cargar": visibles únicamente para Ingeniero Supervisor
  const esSupActivo = String(auth.rolEfectivo || "").toUpperCase() === "INGENIERO_SUPERVISOR";
  ocultarBtnMenu(document.getElementById("btnTogglePendientesSupervisor"), esSupActivo);
  if (!esSupActivo) {
    document.getElementById("panelPendientesSupervisorFVR")?.classList.add("oculto");
  }

  // Reorganizar categorías del menú lateral para ocultar encabezados sin opciones visibles
  window.FVR_APP?.organizarMenu?.();

  ["topTitulo", "ejTituloInst"].forEach((id) => {
    const el = document.getElementById(id);
    if (el && /autoridad\s+[uú]nica/i.test(el.textContent || "")) {
      el.textContent = "FUNDACIÓN VENEZUELA RENACE";
    }
  });

  ajustarTextoFechaCulminacionPorPerfil();
  const verObrasAhora = Boolean(mapa.ver_obras);
  const cambioVerObras = ultimoPermisoVerObras !== null && ultimoPermisoVerObras !== verObrasAhora;
  ultimoPermisoVerObras = verObrasAhora;

  if (!document.body.classList.contains("sin-sesion")) {
    if (cambioVerObras) {
      window.FVR_APP?.reaplicarCartera?.();
    } else {
      window.FVR_APP?.actualizarResumenMapa?.();
    }
  }
  } finally {
    aplicandoVisibilidad = false;
  }
}

async function cargarPlantillasRolesDesdeSupabase() {
  try {
    const { data, error } = await supabase
      .from("configuracion_roles_fvr")
      .select("rol, permisos");
    if (!error && Array.isArray(data)) {
      const mapa = {};
      for (const row of data) {
        if (row.rol && row.permisos && typeof row.permisos === "object") {
          mapa[String(row.rol).toUpperCase()] = row.permisos;
        }
      }
      plantillasRolesGuardadas = mapa;
      guardarCachePlantillas(mapa);
    }
  } catch {
    // usa caché / matriz por defecto
  }
}

async function cargarPermisosPropiosUsuario(forzar = false) {
  const auth = obtenerAuth();
  const uid = auth.sesion?.user?.id || null;
  if (!uid) {
    ultimoUidPermsCargado = null;
    permisosUsuarioActual = {};
    aplicarVisibilidadDinamicaBotones();
    return;
  }

  if (!forzar && ultimoUidPermsCargado === uid) {
    aplicarVisibilidadDinamicaBotones();
    return;
  }

  await cargarPlantillasRolesDesdeSupabase();

  const { data } = await supabase
    .from("usuarios_fvr")
    .select("permisos_personalizados")
    .eq("id", uid)
    .maybeSingle();

  ultimoUidPermsCargado = uid;
  permisosUsuarioActual = data?.permisos_personalizados || {};
  aplicarVisibilidadDinamicaBotones();
}

function inyectarEstilosPermisos() {
  if (document.getElementById("estilosModPermisosFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModPermisosFVR";
  style.textContent = `
    #btnTogglePermisosAdmin {
      border-bottom: 2.5px solid #f43f5e !important;
      font-weight: 700 !important;
    }
    .tabs-perm-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin: 12px 0;
    }
    .tab-perm-btn {
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.83rem;
      font-weight: 700;
      cursor: pointer;
    }
    .tab-perm-btn.activa {
      background: #e11d48;
      color: #ffffff;
      border-color: #e11d48;
    }
    .grid-atributos-perm {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
      gap: 8px;
      margin-top: 10px;
    }
    .item-perm-check {
      display: flex !important;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie, #ffffff);
      cursor: pointer;
      font-size: 0.8rem !important;
      font-weight: 600 !important;
      color: var(--texto, #0f172a) !important;
      margin: 0 !important;
    }
    .item-perm-check input {
      width: 16px;
      height: 16px;
      margin: 0;
    }
  `;
  document.head.appendChild(style);
}

function crearInterfazPermisosAdmin() {
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnTogglePermisosAdmin")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnTogglePermisosAdmin";
    btn.textContent = "Atributos";
    btn.style.display = "none";
    barra.appendChild(btn);

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelPermisosSuperAdmin");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosPanelPermisos();
      }
    });
  }

  if (!document.getElementById("panelPermisosSuperAdmin")) {
    const sec = document.createElement("section");
    sec.id = "panelPermisosSuperAdmin";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #e11d48;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Control de Atributos por Rol y por Usuario (Super Admin)</h3>
            <small style="color:var(--texto-suave);">Controla Ficha Ejecutiva, Ficha Técnica, Imprimir/PDF, alcance geográfico (24 Estados / 335 Municipios) y todos los módulos.</small>
          </div>
          <button type="button" id="btnCerrarPermisosAdmin" class="secundario">Cerrar</button>
        </div>

        <div class="tabs-perm-fvr">
          <button type="button" id="tabPermRoles" class="tab-perm-btn activa">Atributos por Rol (Todos los Roles)</button>
          <button type="button" id="tabPermUsuarios" class="tab-perm-btn">Atributos por Usuario Registrado</button>
        </div>

        <!-- TAB 1: PLANTILLA GLOBAL DE LOS ROLES -->
        <div id="vistaPermRoles">
          <div style="margin-bottom:10px; padding:10px 12px; border-radius:8px; background:#f0fdf4; border:1px solid #bbf7d0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-size:0.8rem; color:#166534;">
            <span><strong>Orden limpio por rol:</strong> Si antes guardaste plantillas con muchos botones activos, pulsa aquí para aplicar el orden limpio recomendado a todos los roles en 1 clic.</span>
            <button type="button" id="btnAplicarOrdenLimpioTodos" style="background:#15803d; padding:5px 11px; font-size:0.76rem;">Aplicar Orden Limpio a Todos los Roles</button>
          </div>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Rol del Sistema</th>
                  <th>Función Principal</th>
                  <th>Botones Habilitados</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyRolesPlantilla">
                <tr><td colspan="4">Cargando roles...</td></tr>
              </tbody>
            </table>
          </div>

          <div id="boxEditorPlantillaRol" class="oculto" style="margin-top:16px; padding:14px; border:1px solid #e11d48; border-radius:10px; background:var(--superficie-suave);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong id="titEditorPlantillaRol" style="font-size:0.95rem; color:var(--primario);">Editar Rol</strong>
              <button type="button" id="btnCerrarEditorRol" class="secundario" style="padding:4px 10px;">Cerrar editor</button>
            </div>
            <div style="margin-top:10px;">
              <strong style="font-size:0.84rem;">Botones, Fichas e Impresión visibles para todos los usuarios con este Rol:</strong>
              <div id="gridChecksRol" class="grid-atributos-perm"></div>
            </div>
            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" id="btnGuardarPlantillaRol" style="background:#e11d48;">Guardar Atributos del Rol</button>
              <button type="button" id="btnRestablecerPlantillaRol" class="secundario">Restablecer Valores Originales</button>
            </div>
          </div>
        </div>

        <!-- TAB 2: USUARIOS REGISTRADOS Y ATRIBUTOS A MEDIDA -->
        <div id="vistaPermUsuarios" class="oculto">
          <div style="margin-bottom:10px; padding:10px 12px; border-radius:8px; background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; font-size:0.82rem;">
            <strong>¿Cómo se agregan nuevos usuarios?</strong> Cada persona ingresa por <em>Ingresar → Primer Acceso</em> con su Cédula, Teléfono y PIN (queda en estado <strong>PENDIENTE</strong>). Luego aparece en <strong>Usuarios y Seguridad</strong> y aquí para que le asignes su Rol, Entidad Federal, Municipio y atributos.
          </div>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Usuario / Cédula</th>
                  <th>Rol Actual</th>
                  <th>Entidad Federal / Municipio</th>
                  <th>Atributos Personalizados</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyUsuariosPermisos">
                <tr><td colspan="5">Cargando usuarios...</td></tr>
              </tbody>
            </table>
          </div>

          <div id="boxEditorAtributosUsuario" class="oculto" style="margin-top:16px; padding:14px; border:1px solid var(--primario); border-radius:10px; background:var(--superficie-suave);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong id="titEditorAtributos" style="font-size:0.95rem; color:var(--primario);">Editar Atributos</strong>
              <button type="button" id="btnCerrarEditorAtrib" class="secundario" style="padding:4px 10px;">Cerrar editor</button>
            </div>

            <div class="grid-2" style="margin-top:10px;">
              <div>
                <label for="permEditRol">Rol del Usuario</label>
                <select id="permEditRol" style="width:100%;">
                  ${ROLES_SELECTOR_USUARIO.map((r) => `<option value="${r}">${r.replace(/_/g, " ")}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="permEditEstado">Entidad Federal Asignada (24 Estados)</label>
                <select id="permEditEstado" style="width:100%;"></select>
              </div>
              <div>
                <label for="permEditMunicipio">Municipio Asignado (Opcional)</label>
                <select id="permEditMunicipio" style="width:100%;"></select>
              </div>
              <div>
                <label for="permEditParroquia">Parroquia Asignada (Opcional)</label>
                <select id="permEditParroquia" style="width:100%;"></select>
              </div>
            </div>

            <div style="margin-top:12px;">
              <strong style="font-size:0.84rem;">Botones, Fichas e Impresión autorizados para este Usuario (se aplican al instante):</strong>
              <div id="gridChecksAtributos" class="grid-atributos-perm"></div>
            </div>

            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" id="btnGuardarAtributosUser" style="background:#0f2c59;">Guardar Atributos del Usuario</button>
              <button type="button" id="btnRestablecerRolDefecto" class="secundario">Usar Atributos del Rol (Quitar Personalización)</button>
            </div>
          </div>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    poblarSelectEstadosVE(document.getElementById("permEditEstado"), {
      incluirTodos: true,
      valorTodos: "TODOS",
      etiquetaTodos: "TODOS (Alcance Nacional)"
    });
    poblarSelectMunicipiosVE(document.getElementById("permEditMunicipio"), "TODOS", "TODOS", {
      incluirTodos: true,
      valorTodos: "TODOS",
      etiquetaTodos: "Todos los Municipios",
      etiquetaSinEstado: "Todos los Municipios (elige un estado)",
      deshabilitarSinEstado: true
    });
    poblarSelectParroquiasVE(document.getElementById("permEditParroquia"), "TODOS", "TODOS", "TODOS", {
      incluirTodos: true,
      valorTodos: "TODOS",
      etiquetaTodos: "Todas las Parroquias",
      etiquetaSinMunicipio: "Todas las Parroquias (elige un municipio)",
      deshabilitarSinMunicipio: true
    });

    document.getElementById("permEditEstado")?.addEventListener("change", (ev) => {
      const selM = document.getElementById("permEditMunicipio");
      const selP = document.getElementById("permEditParroquia");
      poblarSelectMunicipiosVE(selM, ev.target.value, "TODOS", {
        incluirTodos: true,
        valorTodos: "TODOS",
        etiquetaTodos: "Todos los Municipios",
        etiquetaSinEstado: "Todos los Municipios (elige un estado)",
        deshabilitarSinEstado: true
      });
      poblarSelectParroquiasVE(selP, ev.target.value, selM?.value || "TODOS", "TODOS", {
        incluirTodos: true,
        valorTodos: "TODOS",
        etiquetaTodos: "Todas las Parroquias",
        etiquetaSinMunicipio: "Todas las Parroquias (elige un municipio)",
        deshabilitarSinMunicipio: true
      });
    });

    document.getElementById("permEditMunicipio")?.addEventListener("change", (ev) => {
      const estV = document.getElementById("permEditEstado")?.value || "TODOS";
      poblarSelectParroquiasVE(document.getElementById("permEditParroquia"), estV, ev.target.value, "TODOS", {
        incluirTodos: true,
        valorTodos: "TODOS",
        etiquetaTodos: "Todas las Parroquias",
        etiquetaSinMunicipio: "Todas las Parroquias (elige un municipio)",
        deshabilitarSinMunicipio: true
      });
    });

    window.addEventListener("fvr:geo-parroquias-listas", () => {
      const estV = document.getElementById("permEditEstado")?.value || "TODOS";
      const munV = document.getElementById("permEditMunicipio")?.value || "TODOS";
      const selP = document.getElementById("permEditParroquia");
      if (selP && estV !== "TODOS" && munV !== "TODOS") {
        poblarSelectParroquiasVE(selP, estV, munV, selP.value || "TODOS", {
          incluirTodos: true,
          valorTodos: "TODOS",
          etiquetaTodos: "Todas las Parroquias",
          etiquetaSinMunicipio: "Todas las Parroquias (elige un municipio)",
          deshabilitarSinMunicipio: true
        });
      }
    });

    document.getElementById("btnCerrarPermisosAdmin").addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("tabPermRoles").addEventListener("click", () => cambiarTabPermisos("roles"));
    document.getElementById("tabPermUsuarios").addEventListener("click", () => cambiarTabPermisos("usuarios"));

    document.getElementById("btnCerrarEditorRol").addEventListener("click", () => {
      document.getElementById("boxEditorPlantillaRol")?.classList.add("oculto");
      rolEditandoPlantilla = null;
    });
    document.getElementById("btnRestablecerPlantillaRol").addEventListener("click", () => {
      if (!rolEditandoPlantilla) return;
      pintarCheckboxesEn("gridChecksRol", MATRIZ_POR_DEFECTO[rolEditandoPlantilla] || MATRIZ_POR_DEFECTO.ANON);
    });
    document.getElementById("btnGuardarPlantillaRol").addEventListener("click", guardarPlantillaRolEditado);
    document.getElementById("btnAplicarOrdenLimpioTodos")?.addEventListener("click", async () => {
      if (!confirm("¿Aplicar el orden limpio recomendado a todos los roles (Empresa e Inspección solo Avances/Fotos/Expedientes, Contrataciones solo Asignar Obra/Expedientes/Partidas/Directorio, Supervisor Ficha/Editar/Edificios/Avances/Fotos/Expedientes)?")) return;
      const btn = document.getElementById("btnAplicarOrdenLimpioTodos");
      if (btn) btn.disabled = true;
      const filas = ROLES_INFO.map((r) => ({
        rol: r.clave,
        permisos: MATRIZ_POR_DEFECTO[r.clave] || MATRIZ_POR_DEFECTO.ANON,
        updated_at: new Date().toISOString()
      }));
      const { error } = await supabase.from("configuracion_roles_fvr").upsert(filas, { onConflict: "rol" });
      if (btn) btn.disabled = false;
      if (error) {
        alert("Error aplicando orden limpio en Supabase: " + error.message);
        return;
      }
      plantillasRolesGuardadas = {};
      for (const f of filas) plantillasRolesGuardadas[f.rol] = f.permisos;
      guardarCachePlantillas(plantillasRolesGuardadas);
      renderizarTablaRolesPlantilla();
      aplicarVisibilidadDinamicaBotones();
      alert("¡Orden limpio aplicado a todos los roles correctamente!");
    });

    document.getElementById("btnCerrarEditorAtrib").addEventListener("click", () => {
      document.getElementById("boxEditorAtributosUsuario")?.classList.add("oculto");
      usuarioEditandoPerms = null;
    });

    document.getElementById("permEditRol").addEventListener("change", (e) => {
      pintarCheckboxesEn("gridChecksAtributos", obtenerPlantillaDeRol(e.target.value));
    });

    document.getElementById("btnRestablecerRolDefecto").addEventListener("click", async () => {
      if (!usuarioEditandoPerms) return;
      const rolSel = document.getElementById("permEditRol").value;
      const { error } = await supabase
        .from("usuarios_fvr")
        .update({ rol: rolSel, permisos_personalizados: {}, updated_at: new Date().toISOString() })
        .eq("id", usuarioEditandoPerms.id);
      if (error) {
        alert("Error restableciendo: " + error.message);
        return;
      }
      pintarCheckboxesEn("gridChecksAtributos", obtenerPlantillaDeRol(rolSel));
      const uidActual = obtenerAuth().sesion?.user?.id || null;
      if (uidActual && uidActual === usuarioEditandoPerms.id) {
        permisosUsuarioActual = {};
        aplicarVisibilidadDinamicaBotones();
      }
      alert("Se restablecieron los atributos por defecto del rol.");
      await cargarDatosPanelPermisos();
      await cargarPermisosPropiosUsuario(true);
    });

    document.getElementById("btnGuardarAtributosUser").addEventListener("click", guardarAtributosUsuarioEditado);
  }
}

function cambiarTabPermisos(tab) {
  tabPermActiva = tab;
  document.getElementById("tabPermRoles")?.classList.toggle("activa", tab === "roles");
  document.getElementById("tabPermUsuarios")?.classList.toggle("activa", tab === "usuarios");
  document.getElementById("vistaPermRoles")?.classList.toggle("oculto", tab !== "roles");
  document.getElementById("vistaPermUsuarios")?.classList.toggle("oculto", tab !== "usuarios");
}

function pintarCheckboxesEn(gridId, valores) {
  const grid = document.getElementById(gridId);
  if (!grid) return;
  grid.innerHTML = ATRIBUTOS_CATALOGO.map((a) => {
    const checked = Boolean(valores[a.clave]);
    const extraStyle = a.esSeguridad
      ? ' style="border-color:#d97706; background:rgba(250, 204, 21, 0.12);"'
      : "";
    const titleAttr = a.desc ? ` title="${escaparHtml(a.desc)}"` : "";
    return `
      <label class="item-perm-check"${extraStyle}${titleAttr}>
        <input type="checkbox" class="chk-attr-fvr" data-clave="${escaparHtml(a.clave)}" ${checked ? "checked" : ""} />
        <span>${escaparHtml(a.nombre)}</span>
      </label>
    `;
  }).join("");
}

function renderizarTablaRolesPlantilla() {
  const tbody = document.getElementById("tbodyRolesPlantilla");
  if (!tbody) return;

  tbody.innerHTML = ROLES_INFO.map((r) => {
    const perms = obtenerPlantillaDeRol(r.clave);
    const activos = ATRIBUTOS_CATALOGO.filter((a) => Boolean(perms[a.clave]));
    const resumen = activos.length
      ? activos.map((a) => a.nombre).join(" · ")
      : "Solo Inicio / Mapa y Resumen Dashboard";
    const esCustom = Boolean(plantillasRolesGuardadas?.[r.clave]);

    return `
      <tr>
        <td>
          <span class="badge badge-NEUTRO" style="font-size:0.64rem; margin-bottom:3px; display:inline-block;">${escaparHtml(r.nivel || "")}</span><br/>
          <strong>${escaparHtml(r.nombre)}</strong>
          ${esCustom ? `<span class="badge badge-VERDE" style="margin-left:6px; font-size:0.65rem;">Personalizado</span>` : ""}
          ${perms.sesion_unica ? `<span class="badge badge-AMARILLO" style="margin-left:4px; font-size:0.65rem;">Sesión única</span>` : ""}
        </td>
        <td style="font-size:0.8rem; color:var(--texto-suave);">${escaparHtml(r.desc)}</td>
        <td style="font-size:0.78rem;">
          <strong>${activos.length} / ${ATRIBUTOS_CATALOGO.length}</strong>
          <small style="display:block; color:var(--texto-suave); margin-top:2px;">${escaparHtml(resumen)}</small>
        </td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn-editar-rol-plantilla" data-rol="${escaparHtml(r.clave)}" style="padding:5px 10px; font-size:0.77rem;">Editar Rol</button>
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll(".btn-editar-rol-plantilla").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rol = btn.getAttribute("data-rol");
      const info = ROLES_INFO.find((x) => x.clave === rol);
      if (!info) return;
      rolEditandoPlantilla = rol;
      document.getElementById("titEditorPlantillaRol").textContent = `Editando Atributos del Rol: ${info.nombre}`;
      pintarCheckboxesEn("gridChecksRol", obtenerPlantillaDeRol(rol));
      const box = document.getElementById("boxEditorPlantillaRol");
      box?.classList.remove("oculto");
      box?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });
}

async function guardarPlantillaRolEditado() {
  if (!rolEditandoPlantilla) return;
  const permisosObj = {};
  document.querySelectorAll("#gridChecksRol .chk-attr-fvr").forEach((chk) => {
    const clave = chk.getAttribute("data-clave");
    if (clave) permisosObj[clave] = Boolean(chk.checked);
  });

  const btn = document.getElementById("btnGuardarPlantillaRol");
  btn.disabled = true;

  plantillasRolesGuardadas[rolEditandoPlantilla] = permisosObj;
  guardarCachePlantillas(plantillasRolesGuardadas);

  const { error } = await supabase
    .from("configuracion_roles_fvr")
    .upsert(
      {
        rol: rolEditandoPlantilla,
        permisos: permisosObj,
        updated_at: new Date().toISOString()
      },
      { onConflict: "rol" }
    );

  btn.disabled = false;

  if (error) {
    alert(
      "Los atributos se aplicaron en este equipo, pero verifica que la tabla 'configuracion_roles_fvr' exista en Supabase.\nDetalle: " +
        error.message
    );
  } else {
    alert(`Atributos guardados para el rol ${rolEditandoPlantilla.replace(/_/g, " ")}. Ya puedes comprobarlos en el Simulador "Ver como".`);
  }

  document.getElementById("boxEditorPlantillaRol")?.classList.add("oculto");
  rolEditandoPlantilla = null;
  renderizarTablaRolesPlantilla();
  aplicarVisibilidadDinamicaBotones();
}

async function cargarListaUsuariosPermisos() {
  const tbody = document.getElementById("tbodyUsuariosPermisos");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="5">Cargando usuarios registrados...</td></tr>`;

  let { data, error } = await supabase
    .from("usuarios_fvr")
    .select("id, nombre_completo, cedula, telefono, rol, estado_asignado, municipio_asignado, parroquia_asignada, cargo, permisos_personalizados, activo")
    .order("nombre_completo");

  // Compatibilidad si aún no se ejecutó el ALTER TABLE para municipio_asignado o parroquia_asignada
  if (error && /(municipio_asignado|parroquia_asignada)/i.test(error.message || "")) {
    const retry = await supabase
      .from("usuarios_fvr")
      .select("id, nombre_completo, cedula, telefono, rol, estado_asignado, cargo, permisos_personalizados, activo")
      .order("nombre_completo");
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5">Error cargando usuarios: ${escaparHtml(error.message)}</td></tr>`;
    return;
  }

  usuariosListaCache = data || [];
  if (!usuariosListaCache.length) {
    tbody.innerHTML = `<tr><td colspan="5">No hay usuarios registrados aún.</td></tr>`;
    return;
  }

  tbody.innerHTML = usuariosListaCache
    .map((u) => {
      const custom = u.permisos_personalizados && typeof u.permisos_personalizados === "object" ? u.permisos_personalizados : {};
      const cantCustom = Object.keys(custom).length;
      const activosCustom = cantCustom > 0 ? ATRIBUTOS_CATALOGO.filter((a) => custom[a.clave] === true).length : 0;
      const muniTxt = u.municipio_asignado && u.municipio_asignado !== "TODOS" ? ` · Mun. ${u.municipio_asignado}` : "";
      const parrTxt = u.parroquia_asignada && u.parroquia_asignada !== "TODOS" ? ` · Pq. ${u.parroquia_asignada}` : "";
      return `
        <tr>
          <td>
            <strong>${escaparHtml(u.nombre_completo || "Sin nombre")}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(u.cedula || "—")} · ${escaparHtml(u.telefono || "—")}</small>
          </td>
          <td><span class="badge badge-NEUTRO">${escaparHtml(String(u.rol || "").replace(/_/g, " "))}</span></td>
          <td style="font-size:0.8rem;">
            <strong>${escaparHtml(u.estado_asignado || "TODOS")}</strong>${escaparHtml(muniTxt)}${escaparHtml(parrTxt)}
            ${u.cargo ? `<small style="display:block;color:var(--texto-suave);">${escaparHtml(u.cargo)}</small>` : ""}
          </td>
          <td style="font-size:0.79rem;">${cantCustom > 0 ? `<strong>${activosCustom} / ${ATRIBUTOS_CATALOGO.length} activos (a medida)</strong>` : `<span style="color:var(--texto-suave);">Usa plantilla del rol</span>`}</td>
          <td>
            <button type="button" class="btn-abrir-edit-perm" data-id="${escaparHtml(u.id)}" style="padding:4px 9px; font-size:0.76rem;">Configurar Atributos</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-abrir-edit-perm").forEach((btn) => {
    btn.addEventListener("click", () => {
      const uid = btn.getAttribute("data-id");
      const u = usuariosListaCache.find((x) => x.id === uid);
      if (!u) return;

      usuarioEditandoPerms = u;
      document.getElementById("titEditorAtributos").textContent = `Atributos de: ${u.nombre_completo} (${u.cedula || "sin cédula"})`;
      document.getElementById("permEditRol").value = u.rol || "PENDIENTE";

      const estAsignado = normalizarEstadoVE(u.estado_asignado || "TODOS") || "TODOS";
      poblarSelectEstadosVE(document.getElementById("permEditEstado"), {
        incluirTodos: true,
        valorTodos: "TODOS",
        etiquetaTodos: "TODOS (Alcance Nacional)",
        valorActual: estAsignado
      });
      const selMunU = document.getElementById("permEditMunicipio");
      const selParU = document.getElementById("permEditParroquia");
      poblarSelectMunicipiosVE(selMunU, estAsignado, u.municipio_asignado || "TODOS", {
        incluirTodos: true,
        valorTodos: "TODOS",
        etiquetaTodos: "Todos los Municipios",
        etiquetaSinEstado: "Todos los Municipios (elige un estado)",
        deshabilitarSinEstado: true
      });
      poblarSelectParroquiasVE(selParU, estAsignado, selMunU?.value || "TODOS", u.parroquia_asignada || "TODOS", {
        incluirTodos: true,
        valorTodos: "TODOS",
        etiquetaTodos: "Todas las Parroquias",
        etiquetaSinMunicipio: "Todas las Parroquias (elige un municipio)",
        deshabilitarSinMunicipio: true
      });

      const base = obtenerPlantillaDeRol(u.rol);
      const custom = u.permisos_personalizados && typeof u.permisos_personalizados === "object" ? u.permisos_personalizados : {};
      for (const a of ATRIBUTOS_CATALOGO) {
        if (typeof custom[a.clave] === "boolean") base[a.clave] = custom[a.clave];
      }
      pintarCheckboxesEn("gridChecksAtributos", base);
      document.getElementById("boxEditorAtributosUsuario").classList.remove("oculto");
      document.getElementById("boxEditorAtributosUsuario").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });
}

async function guardarAtributosUsuarioEditado() {
  if (!usuarioEditandoPerms) return;
  const nuevoRol = document.getElementById("permEditRol").value;
  const nuevoEstado = document.getElementById("permEditEstado")?.value || "TODOS";
  const nuevoMunicipio = document.getElementById("permEditMunicipio")?.value || "TODOS";
  const nuevaParroquia = document.getElementById("permEditParroquia")?.value || "TODOS";

  const permisosObj = {};
  document.querySelectorAll("#gridChecksAtributos .chk-attr-fvr").forEach((chk) => {
    const clave = chk.getAttribute("data-clave");
    if (clave) permisosObj[clave] = Boolean(chk.checked);
  });

  const btn = document.getElementById("btnGuardarAtributosUser");
  btn.disabled = true;

  let { error } = await supabase
    .from("usuarios_fvr")
    .update({
      rol: nuevoRol,
      estado_asignado: nuevoEstado,
      municipio_asignado: nuevoMunicipio,
      parroquia_asignada: nuevaParroquia,
      permisos_personalizados: permisosObj,
      updated_at: new Date().toISOString()
    })
    .eq("id", usuarioEditandoPerms.id);

  if (error && /(municipio_asignado|parroquia_asignada)/i.test(error.message || "")) {
    const retry = await supabase
      .from("usuarios_fvr")
      .update({
        rol: nuevoRol,
        estado_asignado: nuevoEstado,
        permisos_personalizados: permisosObj,
        updated_at: new Date().toISOString()
      })
      .eq("id", usuarioEditandoPerms.id);
    error = retry.error;
  }

  btn.disabled = false;

  if (error) {
    alert("Error guardando atributos del usuario: " + error.message);
    return;
  }

  const uidActual = obtenerAuth().sesion?.user?.id || null;
  if (uidActual && uidActual === usuarioEditandoPerms.id) {
    permisosUsuarioActual = permisosObj;
    aplicarVisibilidadDinamicaBotones();
  }

  alert(`Atributos y alcance geográfico actualizados para ${usuarioEditandoPerms.nombre_completo}.`);
  document.getElementById("boxEditorAtributosUsuario")?.classList.add("oculto");
  usuarioEditandoPerms = null;
  await cargarDatosPanelPermisos();
  await cargarPermisosPropiosUsuario(true);
}

async function cargarDatosPanelPermisos() {
  await cargarPlantillasRolesDesdeSupabase();
  renderizarTablaRolesPlantilla();
  await cargarListaUsuariosPermisos();
}

inyectarEstilosPermisos();
crearInterfazPermisosAdmin();
aplicarPantallaInicioNeutral();

const barraObs = document.getElementById("barraBotonesHeader");
if (barraObs && typeof MutationObserver !== "undefined") {
  barraObsInst = new MutationObserver(() => {
    if (window.__fvrOrganizandoMenu) return;
    if (timerBarraObs) clearTimeout(timerBarraObs);
    timerBarraObs = setTimeout(() => {
      timerBarraObs = null;
      aplicarVisibilidadDinamicaBotones();
    }, 150);
  });
  barraObsInst.observe(barraObs, { childList: true });
}

// Observador global ligero: SOLO actúa si realmente se insertó un <select> nuevo en el DOM
if (typeof MutationObserver !== "undefined" && document.body) {
  const geoObs = new MutationObserver((muts) => {
    let haySelectNuevo = false;
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType === 1 && (n.tagName === "SELECT" || (n.querySelector && n.querySelector("select")))) {
          haySelectNuevo = true;
          break;
        }
      }
      if (haySelectNuevo) break;
    }
    if (!haySelectNuevo) return;
    if (timerScanGeoDom) clearTimeout(timerScanGeoDom);
    timerScanGeoDom = setTimeout(() => {
      actualizarTodosSelectsEstadosEnDOM(document);
      inyectarIngenieroSupervisorEnSimulador();
    }, 180);
  });
  geoObs.observe(document.body, { childList: true, subtree: true });
}

window.addEventListener("fvr:auth-cambio", async () => {
  await cargarPermisosPropiosUsuario(false);
});

window.addEventListener("fvr:obra-seleccionada", () => {
  setTimeout(ajustarTextoFechaCulminacionPorPerfil, 80);
});

window.addEventListener("fvr:datos-cargados", async () => {
  await cargarPermisosPropiosUsuario(false);
});

setTimeout(cargarPermisosPropiosUsuario, 400);
