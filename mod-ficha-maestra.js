// mod-ficha-maestra.js — Ficha Maestra Ejecutiva 16:9 (Plan Venezuela Renace)
// + Fórmula Estadística Jerárquica por Alcance (5 Componentes × 25 Actividades + Frentes de Trabajo Personalizados, N/A vs 0%)
// + Lista de Edificios / Casas con Etiqueta Propia + Carga Precargada por Edificio Individual + Botón "Generar Ficha" por Edificio
// + Mini-Mapa GPS + Foto de Fachada + Toggles de Impresión (Contratista, Inspección, Supervisor, Etiqueta, GPS, Fotos, Impacto, N/A)
import { supabase } from "./supabase-api.js";
import { VE_ESTADOS_ETIQUETAS, VE_COORDENADAS_ESTADOS, normalizarEstadoVE } from "./ve-geo.js";

const PREFS_IMPRESION_KEY = "fvr_ficha_maestra_toggles_v1";

export const COMPONENTES_CATALOGO_FVR = [
  {
    clave: "ESTUDIOS",
    nombre: "ESTUDIOS",
    color: "#c2410c",
    pesoDefault: 10,
    actividades: [
      { clave: "VERTICALIDAD", nombre: "Verticalidad", peso: 20 },
      { clave: "GEOTECNICO", nombre: "Geotécnico", peso: 20 },
      { clave: "TOPOGRAFICO", nombre: "Topográfico", peso: 20 },
      { clave: "ESTRUCTURAL", nombre: "Estructural", peso: 25 },
      { clave: "HIDROLOGICO", nombre: "Hidrológico", peso: 15 }
    ]
  },
  {
    clave: "ARQUITECTURA",
    nombre: "ARQUITECTURA",
    color: "#1d4ed8",
    pesoDefault: 25,
    actividades: [
      { clave: "DEMOLICION_ARQ", nombre: "Demolición", peso: 15 },
      { clave: "ACARREO", nombre: "Acarreo", peso: 10 },
      { clave: "CERRAMIENTO", nombre: "Cerramiento", peso: 25 },
      { clave: "FRISO", nombre: "Friso", peso: 25 },
      { clave: "PINTURA", nombre: "Pintura", peso: 25 }
    ]
  },
  {
    clave: "ESTRUCTURA",
    nombre: "ESTRUCTURA",
    color: "#15803d",
    pesoDefault: 25,
    actividades: [
      { clave: "FUNDACION", nombre: "Fundación", peso: 20 },
      { clave: "LOSA", nombre: "Losa", peso: 20 },
      { clave: "COLUMNA", nombre: "Columna", peso: 20 },
      { clave: "VIGA", nombre: "Viga", peso: 20 },
      { clave: "MURO", nombre: "Muro", peso: 20 }
    ]
  },
  {
    clave: "INSTALACIONES",
    nombre: "INSTALACIONES",
    color: "#ea580c",
    pesoDefault: 20,
    actividades: [
      { clave: "ELECTRICIDAD", nombre: "Electricidad", peso: 25 },
      { clave: "AGUA_POTABLE", nombre: "A. Potable", peso: 25 },
      { clave: "AGUA_SERVIDAS", nombre: "A. Servidas", peso: 25 },
      { clave: "GAS", nombre: "Gas", peso: 10 },
      { clave: "ASCENSORES", nombre: "Ascensores", peso: 15 }
    ]
  },
  {
    clave: "EXTERIORES",
    nombre: "EXTERIORES",
    color: "#0369a1",
    pesoDefault: 20,
    actividades: [
      { clave: "DEMOLICION_EXT", nombre: "Demolición", peso: 15 },
      { clave: "IMPERMEABILIZACION", nombre: "Impermeabil.", peso: 30 },
      { clave: "FACHADA", nombre: "Fachada", peso: 30 },
      { clave: "DRENAJES", nombre: "Drenajes", peso: 15 },
      { clave: "OTROS_EXT", nombre: "Otros", peso: 10 }
    ]
  }
];

export const PLANTILLAS_PESOS_FVR = {
  REHABILITACION_INTEGRAL: {
    nombre: "Rehabilitación Integral de Edificios / Viviendas",
    pesos: { ESTUDIOS: 10, ARQUITECTURA: 25, ESTRUCTURA: 25, INSTALACIONES: 20, EXTERIORES: 20 }
  },
  REFORZAMIENTO_ESTRUCTURAL: {
    nombre: "Reforzamiento Estructural / Sismo",
    pesos: { ESTUDIOS: 15, ARQUITECTURA: 15, ESTRUCTURA: 40, INSTALACIONES: 15, EXTERIORES: 15 }
  },
  IMPERMEABILIZACION_FACHADA: {
    nombre: "Impermeabilización / Fachadas / Exteriores",
    pesos: { ESTUDIOS: 5, ARQUITECTURA: 25, ESTRUCTURA: 10, INSTALACIONES: 10, EXTERIORES: 50 }
  },
  INSTALACIONES_ASCENSORES: {
    nombre: "Instalaciones / Ascensores / Servicios",
    pesos: { ESTUDIOS: 5, ARQUITECTURA: 15, ESTRUCTURA: 10, INSTALACIONES: 60, EXTERIORES: 10 }
  },
  PERSONALIZADA: {
    nombre: "Personalizada a medida para esta obra",
    pesos: { ESTUDIOS: 10, ARQUITECTURA: 25, ESTRUCTURA: 25, INSTALACIONES: 20, EXTERIORES: 20 }
  }
};

const TOGGLES_DEFECTO = {
  contratista: true,
  inspeccion: true,
  supervisor: false,
  etiqueta: true,
  certificado: true,
  gps: true,
  fotos: true,
  impacto: true,
  mostrarNA: false
};

const MESES_CORTOS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

const ETIQUETAS_CPH_IMG_FM = {
  ROJO: "./etiq-cph-roja.png?v=cph2",
  AMARILLO: "./etiq-cph-amarilla.png?v=cph2",
  VERDE: "./etiq-cph-verde.png?v=cph2"
};
const CERT_HABITABILIDAD_IMG_FM = "./cert-habitabilidad-blanca.jpg?v=cph3";

// Íconos SVG minimalistas sin fondo (estilo Plan Venezuela Renace)
const FM_SVG_ICONS = {
  calendario: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><rect x="7" y="13" width="2" height="2" fill="currentColor" stroke="none"/><rect x="11" y="13" width="2" height="2" fill="currentColor" stroke="none"/><rect x="15" y="13" width="2" height="2" fill="currentColor" stroke="none"/><rect x="7" y="17" width="2" height="2" fill="currentColor" stroke="none"/><rect x="11" y="17" width="2" height="2" fill="currentColor" stroke="none"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`,
  meta_total: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3L2 11.2l1.4 1.7L5 11.6V20a1 1 0 0 0 1 1h4.5v-5.5h3V21H18a1 1 0 0 0 1-1v-8.4l1.6 1.3L22 11.2 12 3z"/></svg>`,
  meta_intervenir: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 21V4"/><path d="M9 21V4"/><path d="M4 21h7"/><path d="M3 7h18"/><path d="M6 4l13 3"/><path d="M17 7v5"/><path d="M15 12h4v3h-4z"/><line x1="6" y1="11" x2="9" y2="11"/><line x1="6" y1="15" x2="9" y2="15"/></svg>`,
  meta_ejecucion: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/><path d="M4 4l5 5"/><path d="M15 15l5 5"/></svg>`,
  meta_culminadas: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm-1.1 14.2L6.7 12l1.4-1.4 2.8 2.8 5.6-5.6L17.9 9.2z"/></svg>`,
  barras: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3" y="13" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="13" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/></svg>`,
  camara: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 3L7.17 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.17L15 3H9zm3 14a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/><circle cx="12" cy="12.5" r="2.4"/></svg>`,
  ESTUDIOS: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="14" y2="17"/></svg>`,
  ARQUITECTURA: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="1.5"/><line x1="9" y1="7" x2="9.01" y2="7"/><line x1="15" y1="7" x2="15.01" y2="7"/><line x1="9" y1="11" x2="9.01" y2="11"/><line x1="15" y1="11" x2="15.01" y2="11"/><path d="M9 21v-5h6v5"/></svg>`,
  ESTRUCTURA: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16"/><path d="M6 20V5"/><path d="M18 20V5"/><path d="M4 8h16"/><path d="M4 14h16"/><path d="M12 8v12"/></svg>`,
  INSTALACIONES: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  EXTERIORES: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22v-8"/><path d="M12 14a5 5 0 0 0 5-5c0-2.8-2.2-5-5-5S7 6.2 7 9a5 5 0 0 0 5 5z"/><path d="M3 22h18"/></svg>`,
  EXTRA: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  familias: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="7" cy="6.5" r="2.2"/><path d="M3.5 14c0-2 1.6-3.5 3.5-3.5s3.5 1.5 3.5 3.5v4.5h-2V14h-3v4.5h-2V14z"/><circle cx="17" cy="6.5" r="2.2"/><path d="M13.5 14c0-2 1.6-3.5 3.5-3.5s3.5 1.5 3.5 3.5v4.5h-2V14h-3v4.5h-2V14z"/><circle cx="12" cy="10.2" r="1.7"/><path d="M9.6 15.5c0-1.4 1.1-2.5 2.4-2.5s2.4 1.1 2.4 2.5v3h-4.8v-3z"/></svg>`,
  habitantes: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="7" r="3"/><path d="M6.5 18.5c0-3 2.5-5.2 5.5-5.2s5.5 2.2 5.5 5.2V20h-11v-1.5z"/><circle cx="5.5" cy="9.5" r="2.1"/><path d="M1.5 18.5c0-2 1.6-3.5 3.6-3.5.7 0 1.4.2 1.9.5-.8 1-1.3 2.2-1.3 3.5V20H1.5v-1.5z"/><circle cx="18.5" cy="9.5" r="2.1"/><path d="M22.5 18.5c0-2-1.6-3.5-3.6-3.5-.7 0-1.4.2-1.9.5.8 1 1.3 2.2 1.3 3.5V20h4.2v-1.5z"/></svg>`,
  trabajadores: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v1h12V9a6 6 0 0 0-6-6zm-1-1h2v3h-2V2z"/><rect x="4" y="10" width="16" height="2" rx="1"/><path d="M8.5 13.2a3.5 3.5 0 0 0 7 0h-7z"/><path d="M5 20.5c0-2.6 3.1-4.5 7-4.5s7 1.9 7 4.5V21H5v-.5z"/></svg>`
};

function iconoMetaPorIndice(idx) {
  return [FM_SVG_ICONS.meta_total, FM_SVG_ICONS.meta_intervenir, FM_SVG_ICONS.meta_ejecucion, FM_SVG_ICONS.meta_culminadas][idx] || FM_SVG_ICONS.meta_total;
}

function iconoComponenteFM(clave) {
  const k = String(clave || "").toUpperCase();
  return FM_SVG_ICONS[k] || FM_SVG_ICONS.EXTRA;
}

function extraerUrbanismoYUbicacionFM(obra, bloqueSelObj = null) {
  const nomCompleto = String(obra?.nombre || "").trim();
  const muniPar = String(obra?.ubicacion?.municipioParroquia || "").trim();
  const ref = String(obra?.ubicacion?.referencia || "").trim();

  // Separar el nombre puro del urbanismo/obra cuando el nombre incluye ", SECTOR ...", ", PARROQUIA ...", ", MUNICIPIO ...", etc.
  let tituloUrbanismo = nomCompleto;
  let ubicacionExtraida = "";
  const partes = nomCompleto.split(/\s*,\s*/).filter(Boolean);
  if (partes.length > 1) {
    const idxUbi = partes.findIndex((p, i) =>
      i > 0 && /^(sector|parroquia|municipio|edo\.?|estado|av\.?|avenida|calle|caracas|frente|detr[aá]s|al lado|zona|v[ií]a)\b/i.test(p)
    );
    if (idxUbi > 0) {
      tituloUrbanismo = partes.slice(0, idxUbi).join(", ");
      ubicacionExtraida = partes.slice(idxUbi).join(", ");
    }
  }
  if (bloqueSelObj?.bloque) {
    tituloUrbanismo = `${tituloUrbanismo} — ${bloqueSelObj.bloque}`;
  }

  // Construir línea de ubicación con sector + parroquia/municipio sin duplicar fragmentos
  const segmentosUbi = [];
  const agregarSeg = (txt) => {
    const s = String(txt || "").replace(/^\s*[-·—]+\s*|\s*[-·—]+\s*$/g, "").trim();
    if (!s || s === "—") return;
    const low = s.toLowerCase();
    const lowTit = tituloUrbanismo.toLowerCase();
    if (low === lowTit) return;
    // Evitar repetir texto ya incluido
    if (segmentosUbi.some((prev) => prev.toLowerCase().includes(low))) return;
    segmentosUbi.push(s);
  };

  agregarSeg(ubicacionExtraida);
  if (ref && ref.toLowerCase() !== nomCompleto.toLowerCase()) {
    // Si la referencia empieza con el mismo nombre del urbanismo, tomar solo lo que sigue (ej. sector)
    const refLimpia = ref.replace(new RegExp(`^${tituloUrbanismo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[,·-]*\\s*`, "i"), "").trim();
    agregarSeg(refLimpia);
  }
  if (muniPar && muniPar !== "—") {
    const subMuni = muniPar.split(/\s*[\/,]\s*/).filter(Boolean);
    const faltantes = subMuni.filter((p) => !segmentosUbi.join(" ").toLowerCase().includes(p.toLowerCase()));
    if (faltantes.length) agregarSeg(faltantes.join(", "));
  }

  return {
    titulo: tituloUrbanismo || nomCompleto || "OBRA",
    ubicacion: segmentosUbi.join(" · ") || muniPar || "—"
  };
}

function evaluarEstadoCertificadoFM(obra, bloqueSelObj, avanceMostrado) {
  const est = String(obra?.estatus || "").toLowerCase();
  const tieneFechaEntrega = Boolean(
    obra?.cronograma?.entrega &&
    obra.cronograma.entrega !== "Por definir" &&
    obra.cronograma.entrega !== "—"
  );

  if (bloqueSelObj) {
    const esBlanca = String(bloqueSelObj.etiquetaClase || "").toUpperCase() === "BLANCA";
    const entregadas = Number(bloqueSelObj.entregadas) || 0;
    const culminadas = Number(bloqueSelObj.culminadas) || 0;
    const total = Number(bloqueSelObj.unidadesTotal) || 0;
    const aInt = Math.max(0, total - (Number(bloqueSelObj.sinIntervenir) || 0));
    const todoCulm = (aInt > 0 && culminadas >= aInt) || Number(avanceMostrado) >= 100;
    if (entregadas > 0 || esBlanca || est === "entregada") {
      return { aplica: true, estado: "ENTREGADA · HABITABLE" };
    }
    if (todoCulm || culminadas > 0 || tieneFechaEntrega) {
      return { aplica: true, estado: "LISTA PARA ENTREGA" };
    }
    return { aplica: false, estado: "" };
  }

  const esBlancaObra = String(obra?.etiquetaClase || "").toUpperCase() === "BLANCA";
  const viv = obra?.metricas?.viviendas || {};
  const hayEntregadas = (Number(viv.entregadas) || 0) > 0 || (obra?.bloques || []).some((b) => (Number(b.entregadas) || 0) > 0 || String(b.etiquetaClase || "").toUpperCase() === "BLANCA");
  const hayCulminadas = (Number(viv.culminadas) || 0) > 0 || est === "culminada" || Number(avanceMostrado) >= 100;

  if (est === "entregada" || esBlancaObra || hayEntregadas) {
    return { aplica: true, estado: "CERTIFICADA HABITABLE" };
  }
  if (hayCulminadas || tieneFechaEntrega) {
    return { aplica: true, estado: "EN PROCESO DE ENTREGA" };
  }
  return { aplica: false, estado: "" };
}

let togglesFicha = leerTogglesGuardados();
let configObraCache = new Map();
let avancesBloquesObraCache = new Map();
let bloqueVistaFicha = "CONSOLIDADO";
let configVistaAbiertoFM = false;
let bloqueSeleccionadoCargador = null;
let miniMapaInst = null;

function leerTogglesGuardados() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_IMPRESION_KEY) || "{}");
    return { ...TOGGLES_DEFECTO, ...(raw && typeof raw === "object" ? raw : {}) };
  } catch {
    return { ...TOGGLES_DEFECTO };
  }
}

function guardarToggles() {
  try {
    localStorage.setItem(PREFS_IMPRESION_KEY, JSON.stringify(togglesFicha));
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

function fmtNum(n) {
  return (Number(n) || 0).toLocaleString("es-VE");
}

function pad2(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  return v < 10 ? `0${v}` : String(v);
}

function fmtPct(n, dec = 2) {
  return `${(Number(n) || 0).toFixed(dec).replace(".", ",")}%`;
}

function fmtFechaLamina(raw) {
  if (!raw || raw === "Por definir" || raw === "—") return "POR DEFINIR";
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const mes = MESES_CORTOS[Number(m[2]) - 1] || m[2];
    return `${m[3]}${mes}${m[1].slice(2)}`;
  }
  const m2 = String(raw).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m2) {
    const mes = MESES_CORTOS[Number(m2[2]) - 1] || m2[2];
    return `${m2[1]}${mes}${m2[3].slice(2)}`;
  }
  return String(raw).toUpperCase();
}

function esUrlFotoValida(url) {
  const s = String(url || "").trim();
  return /^(https?:\/\/|data:image\/|\.{1,2}\/)/i.test(s);
}

function obtenerAuth() {
  return window.FVR_AUTH || { sesion: null, perfil: null, rolEfectivo: "ANON", esSuperAdmin: false };
}

function puedeConfigurarPesos(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  // Únicamente el Director de Ejecución de Seguimiento y Control (Ing. Osmel Mejías) y Super Admin modifican pesos y frentes
  return ["SUPER_ADMIN", "DIRECTOR_GENERAL"].includes(rol);
}

function puedeEditarUnidadesEnAvance(auth = obtenerAuth(), obra = null) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  if (rol === "SUPER_ADMIN") return true;
  const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (rol === "DIRECTOR_GENERAL" || rol === "INGENIERO_SUPERVISOR") {
    return Boolean(o && window.FVR_APP?.esUsuarioSupervisorDeObra?.(o, auth));
  }
  return false;
}

function puedeCargarComponentes(auth = obtenerAuth(), obra = null) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  if (rol === "DIRECTOR_GENERAL") {
    const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    return Boolean(o && window.FVR_APP?.esUsuarioSupervisorDeObra?.(o, auth));
  }
  return [
    "SUPER_ADMIN", "INGENIERO_SUPERVISOR",
    "INSPECCION", "CONTRATISTA", "RESPONSABLE_ENTE"
  ].includes(rol);
}

export function construirConfigDefecto(plantillaClave = "REHABILITACION_INTEGRAL") {
  const pl = PLANTILLAS_PESOS_FVR[plantillaClave] || PLANTILLAS_PESOS_FVR.REHABILITACION_INTEGRAL;
  const pesos_componentes = { ...pl.pesos };
  const actividades_config = { _extras: [] };
  for (const comp of COMPONENTES_CATALOGO_FVR) {
    for (const act of comp.actividades) {
      actividades_config[act.clave] = { aplica: true, peso: act.peso };
    }
  }
  return {
    plantilla: plantillaClave,
    pesos_componentes,
    actividades_config,
    nota_alcance: ""
  };
}

export function normalizarConfigObra(raw) {
  const base = construirConfigDefecto(raw?.plantilla || "REHABILITACION_INTEGRAL");
  if (!raw || typeof raw !== "object") return base;

  const pesos = { ...base.pesos_componentes };
  if (raw.pesos_componentes && typeof raw.pesos_componentes === "object") {
    for (const comp of COMPONENTES_CATALOGO_FVR) {
      const v = Number(raw.pesos_componentes[comp.clave]);
      if (Number.isFinite(v) && v >= 0) pesos[comp.clave] = v;
    }
  }

  const acts = { ...base.actividades_config };
  const extras = Array.isArray(raw.actividades_config?._extras)
    ? raw.actividades_config._extras
        .filter((x) => x && x.clave && x.compClave && x.nombre)
        .map((x) => ({
          clave: String(x.clave),
          compClave: String(x.compClave),
          nombre: String(x.nombre).trim(),
          peso: Number.isFinite(Number(x.peso)) && Number(x.peso) >= 0 ? Number(x.peso) : 20
        }))
    : [];
  acts._extras = extras;

  if (raw.actividades_config && typeof raw.actividades_config === "object") {
    for (const comp of COMPONENTES_CATALOGO_FVR) {
      for (const act of comp.actividades) {
        const cfg = raw.actividades_config[act.clave];
        if (cfg && typeof cfg === "object") {
          acts[act.clave] = {
            aplica: cfg.aplica !== false,
            peso: Number.isFinite(Number(cfg.peso)) && Number(cfg.peso) >= 0 ? Number(cfg.peso) : act.peso
          };
        }
      }
    }
    for (const ex of extras) {
      const cfg = raw.actividades_config[ex.clave];
      acts[ex.clave] = {
        aplica: cfg ? cfg.aplica !== false : true,
        peso: cfg && Number.isFinite(Number(cfg.peso)) && Number(cfg.peso) >= 0 ? Number(cfg.peso) : ex.peso
      };
    }
  }

  return {
    plantilla: raw.plantilla || "REHABILITACION_INTEGRAL",
    pesos_componentes: pesos,
    actividades_config: acts,
    nota_alcance: raw.nota_alcance || ""
  };
}

function obtenerActividadesDeComponente(comp, cfg) {
  const extrasComp = (cfg.actividades_config?._extras || []).filter((x) => x.compClave === comp.clave);
  return [
    ...comp.actividades.map((a) => ({ ...a, esExtra: false })),
    ...extrasComp.map((x) => ({ clave: x.clave, nombre: x.nombre, peso: x.peso, esExtra: true }))
  ];
}

export function calcularAvancePonderado(avancesActividades = {}, configRaw = null) {
  const cfg = normalizarConfigObra(configRaw);
  const resultadosComp = [];
  let sumaPesosCompActivos = 0;

  for (const comp of COMPONENTES_CATALOGO_FVR) {
    const pesoCompBase = Number(cfg.pesos_componentes[comp.clave]) || 0;
    let sumaPesosAct = 0;
    let sumaPondAct = 0;
    const detalleActs = [];

    const todasActsComp = obtenerActividadesDeComponente(comp, cfg);

    for (const act of todasActsComp) {
      const cAct = cfg.actividades_config[act.clave] || { aplica: true, peso: act.peso };
      const aplica = cAct.aplica !== false && Number(cAct.peso) > 0;
      const valRaw = avancesActividades?.[act.clave];
      const pct = Number.isFinite(Number(valRaw)) ? Math.min(100, Math.max(0, Number(valRaw))) : 0;

      detalleActs.push({
        clave: act.clave,
        nombre: act.nombre,
        esExtra: Boolean(act.esExtra),
        aplica,
        pesoBase: Number(cAct.peso) || 0,
        pct
      });

      if (aplica) {
        sumaPesosAct += Number(cAct.peso) || 0;
        sumaPondAct += (Number(cAct.peso) || 0) * pct;
      }
    }

    const compActivo = sumaPesosAct > 0 && pesoCompBase > 0;
    const avanceComp = compActivo ? Number((sumaPondAct / sumaPesosAct).toFixed(2)) : null;

    if (compActivo) sumaPesosCompActivos += pesoCompBase;

    resultadosComp.push({
      clave: comp.clave,
      nombre: comp.nombre,
      color: comp.color,
      activo: compActivo,
      pesoBase: pesoCompBase,
      pesoEfectivoPct: 0,
      avancePct: avanceComp,
      aportePct: 0,
      actividades: detalleActs
    });
  }

  let avanceGeneral = 0;
  for (const r of resultadosComp) {
    if (r.activo && sumaPesosCompActivos > 0) {
      r.pesoEfectivoPct = Number(((r.pesoBase / sumaPesosCompActivos) * 100).toFixed(2));
      r.aportePct = Number((((r.avancePct || 0) * r.pesoEfectivoPct) / 100).toFixed(2));
      avanceGeneral += ((r.avancePct || 0) * r.pesoBase) / sumaPesosCompActivos;
    }
  }

  return {
    avanceGeneral: Number(Math.min(100, Math.max(0, avanceGeneral)).toFixed(2)),
    componentes: resultadosComp,
    tieneActivos: sumaPesosCompActivos > 0
  };
}

export function consolidarAvancesObra(obra, rowsBloques = [], configRaw = null) {
  const cfg = normalizarConfigObra(configRaw);
  if (!rowsBloques || !rowsBloques.length) {
    return {
      tieneDesglose: false,
      calculo: calcularAvancePonderado({}, cfg),
      rowsUsadas: []
    };
  }

  const bloquesObra = obra?.bloques || [];
  const mapaBloques = new Map(bloquesObra.map((b) => [Number(b.id), b]));
  const reales = rowsBloques.filter((r) => Number(r.bloque_id) > 0);
  const rowsUsadas = reales.length > 0 ? reales : rowsBloques;

  const items = rowsUsadas.map((r) => {
    const b = mapaBloques.get(Number(r.bloque_id));
    const aInt = b ? Math.max(0, (Number(b.unidadesTotal) || 0) - (Number(b.sinIntervenir) || 0)) : 0;
    return {
      row: r,
      pesoBloque: aInt > 0 ? aInt : 1
    };
  });

  const sumaPesosBloques = items.reduce((acc, it) => acc + it.pesoBloque, 0) || 1;
  const avancesConsolidados = {};

  for (const comp of COMPONENTES_CATALOGO_FVR) {
    const actsComp = obtenerActividadesDeComponente(comp, cfg);
    for (const act of actsComp) {
      let suma = 0;
      for (const it of items) {
        const val = Number(it.row.avances_actividades?.[act.clave]);
        const pct = Number.isFinite(val) ? Math.min(100, Math.max(0, val)) : 0;
        suma += pct * it.pesoBloque;
      }
      avancesConsolidados[act.clave] = Number((suma / sumaPesosBloques).toFixed(2));
    }
  }

  return {
    tieneDesglose: true,
    calculo: calcularAvancePonderado(avancesConsolidados, cfg),
    rowsUsadas
  };
}

async function cargarDatosFichaMaestraParaObra(obraId, forzar = false) {
  const oid = Number(obraId);
  if (!oid) return { config: construirConfigDefecto(), rows: [] };
  if (!forzar && configObraCache.has(oid) && avancesBloquesObraCache.has(oid)) {
    return {
      config: configObraCache.get(oid),
      rows: avancesBloquesObraCache.get(oid)
    };
  }

  try {
    const [rCfg, rRows] = await Promise.all([
      supabase.from("obras_componentes_config").select("*").eq("obra_id", oid).maybeSingle(),
      supabase.from("obras_avance_componentes_bloques").select("*").eq("obra_id", oid).order("bloque_id", { ascending: true })
    ]);
    const cfg = normalizarConfigObra(rCfg?.error ? null : rCfg?.data);
    const rows = rRows?.error ? [] : (rRows?.data || []);
    configObraCache.set(oid, cfg);
    avancesBloquesObraCache.set(oid, rows);
    return { config: cfg, rows };
  } catch {
    return { config: construirConfigDefecto(), rows: [] };
  }
}

async function guardarConfigObraEnDb(obraId, cfgObj) {
  const auth = obtenerAuth();
  const payload = {
    obra_id: Number(obraId),
    plantilla: cfgObj.plantilla || "PERSONALIZADA",
    pesos_componentes: cfgObj.pesos_componentes,
    actividades_config: cfgObj.actividades_config,
    nota_alcance: cfgObj.nota_alcance || null,
    updated_by: auth.sesion?.user?.id || null,
    updated_by_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
    updated_at: new Date().toISOString()
  };
  const { error } = await supabase
    .from("obras_componentes_config")
    .upsert(payload, { onConflict: "obra_id" });
  if (!error) {
    configObraCache.set(Number(obraId), normalizarConfigObra(payload));
  }
  return { error };
}

function inyectarEstilosFichaMaestra() {
  if (document.getElementById("estilosFichaMaestraFVR")) return;

  // Cargar Georama desde Google Fonts como respaldo adicional a la fuente local incluida
  if (!document.getElementById("fvrFuenteGeoramaLink")) {
    const lnkG = document.createElement("link");
    lnkG.id = "fvrFuenteGeoramaLink";
    lnkG.rel = "stylesheet";
    lnkG.href = "https://fonts.googleapis.com/css2?family=Georama:wght@400;500;600;700;800;900&display=swap";
    document.head.appendChild(lnkG);
  }

  const st = document.createElement("style");
  st.id = "estilosFichaMaestraFVR";
  st.textContent = `
    @font-face {
      font-family: "Karvest";
      src: url("./Karvest-Black.otf") format("opentype");
      font-weight: 900;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: "Georama";
      src: url("./Georama-VariableFont_wdth,wght.ttf") format("truetype");
      font-weight: 100 900;
      font-style: normal;
      font-display: swap;
    }

    #fichaEjecutiva.ficha-maestra-activa:not(.oculto) {
      display: block !important;
      padding: 0 !important;
      overflow: hidden;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      background: #ffffff;
    }
    .fm-toolbar {
      padding: 10px 14px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 0.78rem;
    }

    /* =========================================================================
       FICHA EJECUTIVA 16:9 — IDENTIDAD OFICIAL PLAN VENEZUELA RENACE
       Paleta oficial: #024282 · #0078C9 · #59B8E2 · #FFB41D · #FFFFFF
       Tipografías oficiales: Karvest Black + Georama
       ========================================================================= */
    .fm-lamina {
      display: grid;
      grid-template-columns: 256px 1fr;
      grid-template-rows: auto 1fr;
      background: #f4f7fa;
      color: #0f172a;
      font-family: "Georama", "Inter", system-ui, -apple-system, sans-serif;
    }

    /* FILA SUPERIOR ALINEADA: ESTADO (BLANCO) + PLAN VENEZUELA RENACE + FECHAS */
    .fm-top-row {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: 256px 1fr;
      border-bottom: 3.5px solid #FFB41D;
    }
    .fm-top-estado {
      background: #ffffff;
      padding: 12px 16px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      border-right: 1px solid #e2e8f0;
    }
    .fm-side-estado {
      font-family: "Karvest", "Georama", sans-serif;
      font-size: 1.48rem;
      font-weight: 900;
      letter-spacing: 0.4px;
      color: #024282;
      line-height: 1.05;
      text-transform: uppercase;
    }
    .fm-side-sub {
      font-family: "Georama", sans-serif;
      font-size: 0.86rem;
      font-weight: 600;
      color: #024282;
      letter-spacing: 0.55px;
      text-transform: uppercase;
      margin-top: 2px;
    }

    .fm-top-brand {
      background-color: #024282;
      background-image:
        url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4MDAgMzAwIiBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIj48ZyBmaWxsPSIjZmZmZmZmIiBmaWxsLW9wYWNpdHk9IjAuMDYiPjxwb2x5Z29uIHBvaW50cz0iNDAwLDMwMCAwLDAgMTEwLDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgMTg1LDAgMjc1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgMzU1LDAgNDQ1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgNTI1LDAgNjE1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgNjkwLDAgODAwLDAiLz48L2c+PC9zdmc+"),
        linear-gradient(100deg, #024282 0%, #0066B3 52%, #0078C9 82%, #1E9AD6 100%);
      background-size: 100% 100%, 100% 100%;
      color: #ffffff;
      padding: 11px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
    }
    .fm-top-brand-titles h1 {
      margin: 0;
      font-family: "Karvest", "Georama", sans-serif;
      font-size: 1.72rem;
      font-weight: 900;
      letter-spacing: 0.8px;
      color: #ffffff;
      line-height: 1.02;
    }
    .fm-top-brand-titles small {
      display: block;
      font-family: "Georama", sans-serif;
      font-size: 0.84rem;
      font-weight: 500;
      letter-spacing: 0.65px;
      color: #c5e8fa;
      margin-top: 3px;
      text-transform: uppercase;
    }

    .fm-fechas-strip {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-shrink: 0;
    }
    .fm-fecha-sep {
      width: 1px;
      height: 30px;
      background: rgba(255, 255, 255, 0.45);
      flex-shrink: 0;
    }
    .fm-fecha-item {
      display: flex;
      align-items: center;
      gap: 8px;
      color: #ffffff;
    }
    .fm-fecha-item svg {
      width: 24px;
      height: 24px;
      color: #ffffff;
      flex-shrink: 0;
    }
    .fm-fecha-item small {
      display: block;
      font-size: 0.64rem;
      font-weight: 600;
      letter-spacing: 0.45px;
      color: #dbeafe;
      text-transform: uppercase;
      line-height: 1.1;
    }
    .fm-fecha-item strong {
      display: block;
      font-family: "Georama", sans-serif;
      font-size: 1.02rem;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: 0.35px;
      line-height: 1.15;
    }

    /* COLUMNA IZQUIERDA (SIDEBAR OFICIAL AZUL CON RAYOS SUTILES) */
    .fm-sidebar {
      background-color: #024282;
      background-image:
        url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4MDAgMzAwIiBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIj48ZyBmaWxsPSIjZmZmZmZmIiBmaWxsLW9wYWNpdHk9IjAuMDYiPjxwb2x5Z29uIHBvaW50cz0iNDAwLDMwMCAwLDAgMTEwLDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgMTg1LDAgMjc1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgMzU1LDAgNDQ1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgNTI1LDAgNjE1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgNjkwLDAgODAwLDAiLz48L2c+PC9zdmc+"),
        linear-gradient(180deg, #024282 0%, #015593 52%, #023E78 100%);
      background-size: 240% 45%, 100% 100%;
      background-position: center bottom, center;
      background-repeat: no-repeat;
      color: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 12px 13px 10px;
      gap: 10px;
    }

    .fm-fachada-box {
      position: relative;
      height: 158px;
      border-radius: 8px;
      background: #0f172a;
      overflow: hidden;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
    }
    .fm-fachada-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      cursor: zoom-in;
    }
    .fm-fachada-tag {
      position: absolute;
      left: 7px;
      top: 7px;
      padding: 2px 9px;
      border-radius: 4px;
      font-size: 0.66rem;
      font-weight: 800;
      letter-spacing: 0.4px;
      background: #FFB41D;
      color: #024282;
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.22);
    }

    .fm-avance-box {
      padding: 2px 2px 4px;
    }
    .fm-avance-lbl {
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.6px;
      color: #dbeafe;
      text-transform: uppercase;
    }
    .fm-avance-num {
      font-family: "Karvest", "Georama", sans-serif;
      font-size: 2.55rem;
      font-weight: 900;
      line-height: 1.04;
      color: #ffffff;
      margin: 2px 0 6px;
      font-variant-numeric: tabular-nums;
    }
    .fm-avance-bar {
      height: 11px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.24);
      overflow: hidden;
    }
    .fm-avance-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #59B8E2 0%, #FFB41D 100%);
    }
    .fm-avance-sub {
      margin-top: 5px;
      font-size: 0.71rem;
      letter-spacing: 0.5px;
      color: #dbeafe;
      font-weight: 600;
      text-transform: uppercase;
    }

    /* HABITABILIDAD Y CERTIFICACIÓN — ETIQUETAS ORIGINALES LADO A LADO, SIN BORDES, ESQUINAS RECTAS */
    .fm-hab-box {
      padding-top: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.28);
    }
    .fm-hab-hdr {
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: 0.45px;
      color: #ffffff;
      text-transform: uppercase;
      margin-bottom: 7px;
      text-align: center;
    }
    .fm-hab-dual {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
      align-items: start;
    }
    .fm-hab-single {
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .fm-hab-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
    }
    .fm-etq-oficial-img {
      display: block;
      width: 100%;
      max-width: 114px;
      aspect-ratio: 960 / 710;
      height: auto;
      object-fit: cover;
      margin: 0 auto;
      border-radius: 0;
      border: none;
      box-shadow: 0 3px 9px rgba(0, 0, 0, 0.34);
      cursor: zoom-in;
      position: relative;
    }
    .fm-hab-single .fm-etq-oficial-img,
    .fm-hab-single .fm-cert-img {
      max-width: 132px;
    }
    .fm-etq-stack {
      display: block;
      box-sizing: border-box;
      width: 100%;
      max-width: 114px;
      margin: 0 auto;
      padding-right: 6px;
    }
    .fm-hab-single .fm-etq-stack {
      max-width: 132px;
      padding-right: 8px;
    }
    .fm-etq-stack .fm-etq-oficial-img {
      display: block;
      width: 100%;
      max-width: 100%;
      margin: 0;
      z-index: 1;
    }
    .fm-etq-stack .fm-etq-oficial-img + .fm-etq-oficial-img {
      margin-top: -50%;
      box-shadow: 0 -2px 6px rgba(0, 0, 0, 0.36), 0 3px 9px rgba(0, 0, 0, 0.38);
    }
    .fm-etq-stack .fm-etq-oficial-img:nth-child(2) { margin-left: 3px; z-index: 2; }
    .fm-etq-stack .fm-etq-oficial-img:nth-child(3) { margin-left: 6px; z-index: 3; }

    .fm-cert-img {
      display: block;
      width: 100%;
      max-width: 114px;
      aspect-ratio: 960 / 710;
      height: auto;
      object-fit: cover;
      margin: 0 auto;
      border-radius: 0;
      border: none;
      box-shadow: 0 3px 9px rgba(0, 0, 0, 0.34);
      cursor: zoom-in;
    }
    .fm-hab-cap {
      font-size: 0.56rem;
      font-weight: 800;
      color: #e2e8f0;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      text-align: center;
      line-height: 1.15;
    }
    .fm-hab-cap.cert {
      color: #86efac;
    }

    /* UBICACIÓN GPS COMPACTA EN 2 COLUMNAS */
    .fm-gps-box {
      padding-top: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.28);
      display: grid;
      grid-template-columns: 92px 1fr;
      gap: 8px;
      align-items: center;
    }
    .fm-gps-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .fm-gps-hdr {
      font-size: 0.68rem;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: 0.35px;
      text-transform: uppercase;
      line-height: 1.15;
    }
    .fm-gps-coord {
      font-size: 0.66rem;
      font-weight: 600;
      color: #c5e8fa;
      line-height: 1.25;
      font-variant-numeric: tabular-nums;
      word-break: break-word;
    }
    .fm-gps-map-wrap {
      border-radius: 7px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.35);
      background: #0f172a;
    }
    #fmMiniMapa {
      width: 100%;
      height: 68px;
      z-index: 1;
    }
    #fmMiniMapa .leaflet-control-zoom a {
      width: 18px;
      height: 18px;
      line-height: 16px;
      font-size: 11px;
    }
    @media print {
      #fmMiniMapa .leaflet-control-zoom,
      #fmMiniMapa .leaflet-control-attribution { display: none !important; }
    }

    /* LEMA CURSIVO CON SUBRAYADO DORADO CURVO */
    .fm-side-foot {
      padding-top: 6px;
      border-top: 1px solid rgba(255, 255, 255, 0.22);
      text-align: center;
    }
    .fm-side-foot-txt {
      font-family: "Brush Script MT", "Segoe Script", "Georgia", serif;
      font-style: italic;
      font-size: 1.12rem;
      font-weight: 700;
      color: #ffffff;
      line-height: 1.1;
      letter-spacing: 0.2px;
    }
    .fm-side-foot-swoosh {
      display: block;
      width: 138px;
      height: 10px;
      margin: 2px auto 0;
    }

    /* ================= COLUMNA PRINCIPAL DERECHA ================= */
    .fm-main {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #f4f7fa;
      min-width: 0;
    }

    /* SUB-ENCABEZADO AZUL: URBANISMO + UBICACIÓN | EMPRESA / INSPECCIÓN / SUPERVISOR */
    .fm-sub-strip {
      background-color: #024282;
      background-image:
        url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4MDAgMzAwIiBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIj48ZyBmaWxsPSIjZmZmZmZmIiBmaWxsLW9wYWNpdHk9IjAuMDYiPjxwb2x5Z29uIHBvaW50cz0iNDAwLDMwMCAwLDAgMTEwLDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgMTg1LDAgMjc1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgMzU1LDAgNDQ1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgNTI1LDAgNjE1LDAiLz48cG9seWdvbiBwb2ludHM9IjQwMCwzMDAgNjkwLDAgODAwLDAiLz48L2c+PC9zdmc+"),
        linear-gradient(105deg, #024282 0%, #01589C 65%, #0072BE 100%);
      background-size: 100% 100%, 100% 100%;
      color: #ffffff;
      padding: 9px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
    }
    .fm-obra-ident {
      flex: 1.25;
      min-width: 0;
    }
    .fm-obra-ident strong {
      display: block;
      font-family: "Georama", sans-serif;
      font-size: 1.24rem;
      font-weight: 900;
      color: #ffffff;
      letter-spacing: 0.25px;
      line-height: 1.15;
      text-transform: uppercase;
    }
    .fm-obra-ubi-line {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
      font-size: 0.78rem;
      font-weight: 600;
      color: #dbeafe;
      text-transform: uppercase;
      line-height: 1.22;
    }
    .fm-obra-ubi-line svg {
      width: 14px;
      height: 14px;
      color: #ffffff;
      flex-shrink: 0;
    }

    .fm-actores-strip {
      flex: 0.92;
      min-width: 220px;
      max-width: 360px;
      padding-left: 14px;
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 0.74rem;
      line-height: 1.25;
      color: #ffffff;
      text-transform: uppercase;
    }
    .fm-actores-strip::before {
      content: "";
      position: absolute;
      left: 0;
      top: 10%;
      bottom: 10%;
      width: 1px;
      background: rgba(255, 255, 255, 0.45);
    }
    .fm-actor-row {
      padding-bottom: 4px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.28);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fm-actor-row:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }
    .fm-actor-row strong {
      font-weight: 800;
      color: #dbeafe;
      margin-right: 4px;
    }

    /* 4 TARJETAS KPI CON ÍCONOS DIRECTOS SIN RECUADRO Y NÚMEROS CENTRADOS */
    .fm-metas-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      padding: 10px 16px 8px;
      background: #f4f7fa;
    }
    .fm-meta-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 9px 11px;
      display: flex;
      align-items: center;
      gap: 10px;
      box-shadow: 0 2px 6px rgba(2, 66, 130, 0.05);
    }
    .fm-meta-ico {
      width: 36px;
      height: 36px;
      color: #024282;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .fm-meta-ico svg {
      width: 34px;
      height: 34px;
      display: block;
    }
    .fm-meta-txt {
      flex: 1;
      min-width: 0;
      text-align: center;
    }
    .fm-meta-txt small {
      display: block;
      font-size: 0.65rem;
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
      line-height: 1.15;
    }
    .fm-meta-txt strong {
      display: block;
      font-family: "Karvest", "Georama", sans-serif;
      font-size: 1.56rem;
      font-weight: 900;
      color: #024282;
      line-height: 1.08;
      margin: 2px 0 1px;
      font-variant-numeric: tabular-nums;
      text-align: center;
    }
    .fm-meta-txt span {
      display: block;
      font-size: 0.64rem;
      color: #475569;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* FRANJAS DIVISORIAS DE SECCIÓN EN #024282 */
    .fm-comp-banner {
      margin: 0 16px;
      background: linear-gradient(95deg, #024282 0%, #01589C 100%);
      color: #ffffff;
      padding: 5px 12px;
      border-radius: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.77rem;
      font-weight: 800;
      letter-spacing: 0.55px;
      text-transform: uppercase;
    }
    .fm-comp-banner-l {
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }
    .fm-comp-banner-l svg {
      width: 15px;
      height: 15px;
      color: #ffffff;
      flex-shrink: 0;
    }
    .fm-comp-banner-r {
      font-size: 0.68rem;
      color: #c5e8fa;
      font-weight: 700;
      letter-spacing: 0.45px;
    }

    /* 5 COMPONENTES CONSERVANDO COLORES ORIGINALES Y BARRAS DE PROGRESO */
    .fm-comp-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
      padding: 8px 16px 9px;
      background: #f4f7fa;
    }
    .fm-comp-col {
      background: #ffffff;
      border: 1px solid #dbe3ee;
      border-radius: 9px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      box-shadow: 0 2px 5px rgba(15, 23, 42, 0.04);
    }
    .fm-comp-col.inactivo {
      opacity: 0.45;
    }
    .fm-comp-hdr {
      color: #ffffff;
      padding: 6px 8px;
      font-size: 0.69rem;
      font-weight: 900;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4px;
    }
    .fm-comp-hdr-l {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .fm-comp-hdr-l svg {
      width: 14px;
      height: 14px;
      color: #ffffff;
      flex-shrink: 0;
    }
    .fm-comp-hdr-l span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fm-comp-body {
      padding: 7px 8px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      flex: 1;
    }
    .fm-act-row {
      display: grid;
      grid-template-columns: 1fr 44px auto;
      gap: 5px;
      align-items: center;
      font-size: 0.68rem;
    }
    .fm-act-row.na {
      opacity: 0.42;
    }
    .fm-act-nom {
      font-weight: 600;
      color: #1e293b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fm-act-track {
      height: 6.5px;
      border-radius: 999px;
      background: #e2e8f0;
      overflow: hidden;
    }
    .fm-act-fill {
      height: 100%;
      border-radius: 999px;
    }
    .fm-act-pct {
      font-weight: 800;
      color: #0f172a;
      font-variant-numeric: tabular-nums;
      text-align: right;
      min-width: 28px;
    }
    .fm-comp-aporte {
      font-size: 0.62rem;
      color: #475569;
      padding: 4px 8px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
    }

    /* REGISTRO FOTOGRÁFICO (HASTA 6 FOTOS) */
    .fm-fotos-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      padding: 8px 16px 10px;
      background: #f4f7fa;
    }
    .fm-fotos-grid.cols-5 {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 7px;
    }
    .fm-fotos-grid.cols-6 {
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 7px;
    }
    .fm-foto-item {
      position: relative;
      height: 112px;
      border-radius: 8px;
      overflow: hidden;
      background: #e2e8f0;
      border: 1px solid #cbd5e1;
      box-shadow: 0 2px 5px rgba(15, 23, 42, 0.06);
    }
    .fm-foto-item img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      cursor: zoom-in;
    }
    .fm-foto-etapa {
      position: absolute;
      left: 5px;
      top: 5px;
      padding: 1.5px 7px;
      border-radius: 4px;
      font-size: 0.58rem;
      font-weight: 800;
      color: #ffffff;
      background: rgba(2, 66, 130, 0.88);
    }
    .fm-foto-pie {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      padding: 3px 6px;
      font-size: 0.6rem;
      font-weight: 700;
      color: #ffffff;
      background: linear-gradient(180deg, rgba(2, 66, 130, 0) 0%, rgba(2, 66, 130, 0.88) 45%);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* PIE INFERIOR: TARJETA BLANCA DE IMPACTO + ONDA CURVA DORADA/AZUL CON LOGO ORIGINAL */
    .fm-impacto-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding: 4px 0 0 16px;
      background: #f4f7fa;
      min-height: 78px;
      gap: 12px;
      position: relative;
      overflow: hidden;
    }
    .fm-impacto-bar.solo-logo {
      justify-content: flex-end;
    }
    .fm-imp-kpis {
      flex: 1;
      max-width: 610px;
      margin-bottom: 10px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 2px 6px rgba(2, 66, 130, 0.05);
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      align-items: center;
      padding: 9px 10px;
    }
    .fm-imp-dato {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      padding: 0 8px;
      border-right: 1px solid #cbd5e1;
    }
    .fm-imp-dato:last-child {
      border-right: none;
    }
    .fm-imp-ico {
      color: #024282;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .fm-imp-ico svg {
      width: 30px;
      height: 30px;
      display: block;
    }
    .fm-imp-txt {
      text-align: center;
    }
    .fm-imp-txt small {
      display: block;
      font-size: 0.64rem;
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.35px;
      line-height: 1.1;
    }
    .fm-imp-txt strong {
      display: block;
      font-family: "Karvest", "Georama", sans-serif;
      font-size: 1.48rem;
      font-weight: 900;
      color: #024282;
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
    }

    /* ESQUINA INFERIOR DERECHA CON ONDA CURVA OFICIAL #FFB41D + #0078C9 + #024282 Y LOGO ORIGINAL */
    .fm-wave-logo-corner {
      position: relative;
      width: 245px;
      height: 82px;
      flex-shrink: 0;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 0 22px 9px 0;
    }
    .fm-wave-bg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 1;
    }
    .fm-logo-fvr-png {
      position: relative;
      z-index: 2;
      height: 58px;
      width: auto;
      display: block;
      object-fit: contain;
      filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.28));
    }

    .fm-modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 2250;
      background: rgba(9, 29, 60, 0.72);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
    }
    .fm-modal-card {
      width: 100%;
      max-width: 940px;
      max-height: 92vh;
      overflow-y: auto;
      background: var(--superficie, #ffffff);
      color: var(--texto, #0f172a);
      border-radius: 14px;
      border-top: 5px solid #FFB41D;
      padding: 18px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }

    .fm-blq-row-activa {
      background: rgba(2, 66, 130, 0.08) !important;
      outline: 2px solid #024282;
    }

    @media (max-width: 1080px) {
      .fm-lamina { grid-template-columns: 1fr; }
      .fm-top-row { grid-template-columns: 1fr; }
      .fm-top-estado { border-right: none; border-bottom: 1px solid #e2e8f0; padding: 8px 14px; }
      .fm-top-brand { flex-wrap: wrap; }
      .fm-sub-strip { flex-direction: column; align-items: stretch; }
      .fm-actores-strip { max-width: none; padding-left: 0; padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.25); }
      .fm-actores-strip::before { display: none; }
      .fm-comp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .fm-fotos-grid.cols-5, .fm-fotos-grid.cols-6 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .fm-impacto-bar { flex-direction: column; align-items: stretch; padding: 8px 14px 0; }
      .fm-imp-kpis { max-width: none; margin-bottom: 4px; }
      .fm-wave-logo-corner { align-self: flex-end; }
    }
    @media (max-width: 640px) {
      .fm-metas-4 { grid-template-columns: repeat(2, 1fr); }
      .fm-comp-grid { grid-template-columns: 1fr; }
      .fm-fotos-grid, .fm-fotos-grid.cols-5, .fm-fotos-grid.cols-6 { grid-template-columns: repeat(2, 1fr); }
      .fm-imp-kpis { grid-template-columns: 1fr; gap: 8px; }
      .fm-imp-dato { border-right: none; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
      .fm-imp-dato:last-child { border-bottom: none; padding-bottom: 0; }
    }

    /* =========================================================================
       BLOQUEO ESTRICTO DE IMPRESIÓN EN 1 SOLA HOJA HORIZONTAL (CARTA / A4)
       ========================================================================= */
    @media print {
      body.imprimiendo-ficha-maestra * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body.imprimiendo-ficha-maestra .topbar,
      body.imprimiendo-ficha-maestra .barra-simulador-fvr,
      body.imprimiendo-ficha-maestra .controles-barra,
      body.imprimiendo-ficha-maestra #fvrSidebarBackdrop,
      body.imprimiendo-ficha-maestra #seccionMapa,
      body.imprimiendo-ficha-maestra #panelResumenMapaInicio,
      body.imprimiendo-ficha-maestra #fichaTecnica,
      body.imprimiendo-ficha-maestra #contenedorModulosExtra,
      body.imprimiendo-ficha-maestra #panelLogPublicoObra,
      body.imprimiendo-ficha-maestra #bannerReporteEspecialObra,
      body.imprimiendo-ficha-maestra #bandejaFlujoObrasFVR,
      body.imprimiendo-ficha-maestra #avisoAlcanceRol,
      body.imprimiendo-ficha-maestra #btnSoporteFlotanteFVR,
      body.imprimiendo-ficha-maestra #modalSoporteFVR,
      body.imprimiendo-ficha-maestra .no-print-ficha {
        display: none !important;
      }
      body.imprimiendo-ficha-maestra,
      body.imprimiendo-ficha-maestra html {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-ficha-maestra main.contenedor {
        max-width: 100% !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-ficha-maestra #fichaEjecutiva {
        display: block !important;
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        margin: 0 !important;
        padding: 0 !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      body.imprimiendo-ficha-maestra .fm-lamina {
        grid-template-columns: 222px 1fr !important;
        grid-template-rows: auto 1fr !important;
        height: 194mm !important;
        max-height: 196mm !important;
        overflow: hidden !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      body.imprimiendo-ficha-maestra .fm-top-row {
        grid-template-columns: 222px 1fr !important;
      }
      body.imprimiendo-ficha-maestra .fm-top-estado {
        padding: 7px 12px !important;
      }
      body.imprimiendo-ficha-maestra .fm-side-estado {
        font-size: 1.24rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-side-sub {
        font-size: 0.72rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-top-brand {
        padding: 7px 14px !important;
      }
      body.imprimiendo-ficha-maestra .fm-top-brand-titles h1 {
        font-size: 1.42rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-top-brand-titles small {
        font-size: 0.72rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-fecha-item svg {
        width: 20px !important;
        height: 20px !important;
      }
      body.imprimiendo-ficha-maestra .fm-fecha-item strong {
        font-size: 0.88rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-sidebar {
        padding: 9px 10px 7px !important;
        gap: 6px !important;
      }
      body.imprimiendo-ficha-maestra .fm-fachada-box {
        height: 122px !important;
      }
      body.imprimiendo-ficha-maestra .fm-avance-num {
        font-size: 2.08rem !important;
        margin: 1px 0 4px !important;
      }
      body.imprimiendo-ficha-maestra .fm-avance-bar {
        height: 9px !important;
      }
      body.imprimiendo-ficha-maestra .fm-hab-box {
        padding-top: 6px !important;
      }
      body.imprimiendo-ficha-maestra .fm-hab-hdr {
        font-size: 0.62rem !important;
        margin-bottom: 5px !important;
      }
      body.imprimiendo-ficha-maestra .fm-etq-oficial-img,
      body.imprimiendo-ficha-maestra .fm-cert-img {
        max-width: 96px !important;
      }
      body.imprimiendo-ficha-maestra .fm-gps-box {
        padding-top: 6px !important;
        grid-template-columns: 78px 1fr !important;
      }
      body.imprimiendo-ficha-maestra #fmMiniMapa {
        height: 58px !important;
      }
      body.imprimiendo-ficha-maestra .fm-side-foot-txt {
        font-size: 0.96rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-sub-strip {
        padding: 7px 14px !important;
      }
      body.imprimiendo-ficha-maestra .fm-obra-ident strong {
        font-size: 1.02rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-obra-ubi-line {
        font-size: 0.68rem !important;
        margin-top: 2px !important;
      }
      body.imprimiendo-ficha-maestra .fm-actores-strip {
        font-size: 0.64rem !important;
        gap: 2px !important;
      }
      body.imprimiendo-ficha-maestra .fm-actor-row {
        padding-bottom: 2px !important;
      }
      body.imprimiendo-ficha-maestra .fm-metas-4 {
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        gap: 7px !important;
        padding: 7px 12px 6px !important;
      }
      body.imprimiendo-ficha-maestra .fm-meta-card {
        padding: 6px 8px !important;
        gap: 6px !important;
      }
      body.imprimiendo-ficha-maestra .fm-meta-ico {
        width: 28px !important;
        height: 28px !important;
      }
      body.imprimiendo-ficha-maestra .fm-meta-ico svg {
        width: 26px !important;
        height: 26px !important;
      }
      body.imprimiendo-ficha-maestra .fm-meta-txt strong {
        font-size: 1.24rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-comp-banner {
        margin: 0 12px !important;
        padding: 4px 10px !important;
        font-size: 0.68rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-comp-grid {
        grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
        gap: 6px !important;
        padding: 6px 12px 6px !important;
      }
      body.imprimiendo-ficha-maestra .fm-comp-hdr {
        padding: 4px 6px !important;
        font-size: 0.6rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-comp-body {
        padding: 5px 6px !important;
        gap: 3px !important;
      }
      body.imprimiendo-ficha-maestra .fm-act-row {
        grid-template-columns: 1fr 34px auto !important;
        font-size: 0.59rem !important;
        gap: 3px !important;
      }
      body.imprimiendo-ficha-maestra .fm-act-track {
        height: 5px !important;
      }
      body.imprimiendo-ficha-maestra .fm-comp-aporte {
        padding: 3px 6px !important;
        font-size: 0.54rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-fotos-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        padding: 6px 12px 6px !important;
        gap: 6px !important;
      }
      body.imprimiendo-ficha-maestra .fm-fotos-grid.cols-5 {
        grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-ficha-maestra .fm-fotos-grid.cols-6 {
        grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
        gap: 5px !important;
      }
      body.imprimiendo-ficha-maestra .fm-foto-item {
        height: 88px !important;
      }
      body.imprimiendo-ficha-maestra .fm-impacto-bar {
        min-height: 64px !important;
        padding: 2px 0 0 12px !important;
      }
      body.imprimiendo-ficha-maestra .fm-imp-kpis {
        margin-bottom: 6px !important;
        padding: 6px 8px !important;
      }
      body.imprimiendo-ficha-maestra .fm-imp-ico svg {
        width: 24px !important;
        height: 24px !important;
      }
      body.imprimiendo-ficha-maestra .fm-imp-txt strong {
        font-size: 1.2rem !important;
      }
      body.imprimiendo-ficha-maestra .fm-wave-logo-corner {
        width: 210px !important;
        height: 68px !important;
        padding: 0 18px 6px 0 !important;
      }
      body.imprimiendo-ficha-maestra .fm-logo-fvr-png {
        height: 49px !important;
      }
    }
  `;
  document.head.appendChild(st);
}

function determinarTarjetasMetas(obra, bloqueSelObj = null, rowBloque = null) {
  if (bloqueSelObj) {
    const tipoStr = String(bloqueSelObj.tipoUnidad || "Edificio").toLowerCase();
    const esCasa = tipoStr.includes("casa");
    const total = Math.max(0, Number(bloqueSelObj.unidadesTotal) || 0);
    const sinInt = Math.max(0, Number(bloqueSelObj.sinIntervenir) || 0);
    const aIntervenir = Math.max(0, total - sinInt);
    const enEjec = rowBloque?.unidades_en_ejecucion != null ? Number(rowBloque.unidades_en_ejecucion) : (Number(bloqueSelObj.enEjecucion) || 0);
    const culm = rowBloque?.unidades_culminadas != null ? Number(rowBloque.unidades_culminadas) : (Number(bloqueSelObj.culminadas) || 0);
    const entr = Number(bloqueSelObj.entregadas) || 0;
    const porInt = Math.max(0, aIntervenir - enEjec - culm);
    const plural = esCasa ? "CASAS" : "APARTAMENTOS";

    return [
      { titulo: esCasa ? "TOTAL CASAS" : "EDIF. / APARTAMENTOS", valor: esCasa ? fmtNum(total) : `01 / ${fmtNum(total)}`, sub: sinInt > 0 ? `A intervenir: ${fmtNum(aIntervenir)}` : bloqueSelObj.bloque, color: "#0f2c59" },
      { titulo: `${plural} POR INTERVENIR`, valor: fmtNum(porInt), sub: "Pendientes de inicio", color: "#0284c7" },
      { titulo: `${plural} EN EJECUCIÓN`, valor: fmtNum(enEjec), sub: "Trabajos en curso", color: "#eab308" },
      { titulo: `${plural} CULMINADOS`, valor: fmtNum(culm), sub: entr > 0 ? `Entregados: ${fmtNum(entr)}` : "100% terminados", color: "#16a34a" }
    ];
  }

  const m = obra?.metricas || {};
  const v = m.viviendas || {};
  const edifs = Math.max(0, Number(m.edificios) || (obra?.bloques?.length || 0));
  const aptos = Math.max(0, Number(m.apartamentos) || Number(v.aptosEnBloques) || 0);
  const casas = Math.max(0, Number(m.casas) || Number(v.casasEnBloques) || 0);
  const totalUnid = aptos + casas;

  if (totalUnid === 0) {
    return [
      { titulo: "EDIFICACIONES / BLOQUES", valor: pad2(edifs), sub: obra?.categoriaObra || "Obra", color: "#0f2c59" },
      { titulo: "INSTITUCIONES", valor: fmtNum(m.instituciones || 0), sub: "Espacios intervenidos", color: "#0284c7" },
      { titulo: "AULAS / AMBIENTES", valor: fmtNum(m.aulas || 0), sub: "Meta física", color: "#eab308" },
      { titulo: "PERSONAL ACTIVO", valor: fmtNum(m.personal || 0), sub: "En obra", color: "#16a34a" }
    ];
  }

  const sinInt = Math.max(0, Number(v.sinIntervenir) || 0);
  const aIntervenir = Math.max(0, totalUnid - sinInt);
  const enEjec = Math.max(0, Number(v.enEjecucion) || 0);
  const culm = Math.max(0, Number(v.culminadas) || 0);
  const entr = Math.max(0, Number(v.entregadas) || 0);
  const porInt = Math.max(0, aIntervenir - enEjec - culm);

  if (aptos > 0 && casas === 0) {
    return [
      { titulo: "TOTAL EDIF. / APARTAMENTOS", valor: `${pad2(edifs)} / ${fmtNum(aptos)}`, sub: sinInt > 0 ? `A intervenir: ${fmtNum(aIntervenir)}` : "Meta total de obra", color: "#0f2c59" },
      { titulo: "APARTAMENTOS POR INTERVENIR", valor: fmtNum(porInt), sub: "Pendientes de inicio", color: "#0284c7" },
      { titulo: "APARTAMENTOS EN EJECUCIÓN", valor: fmtNum(enEjec), sub: "Frentes activos", color: "#eab308" },
      { titulo: "APARTAMENTOS CULMINADOS", valor: fmtNum(culm), sub: entr > 0 ? `Entregados: ${fmtNum(entr)}` : "Terminados", color: "#16a34a" }
    ];
  }

  if (casas > 0 && aptos === 0) {
    return [
      { titulo: "TOTAL CASAS", valor: fmtNum(casas), sub: sinInt > 0 ? `A intervenir: ${fmtNum(aIntervenir)}` : "Meta total de casas", color: "#0f2c59" },
      { titulo: "CASAS POR INTERVENIR", valor: fmtNum(porInt), sub: "Pendientes de inicio", color: "#0284c7" },
      { titulo: "CASAS EN EJECUCIÓN", valor: fmtNum(enEjec), sub: "Frentes activos", color: "#eab308" },
      { titulo: "CASAS CULMINADAS", valor: fmtNum(culm), sub: entr > 0 ? `Entregadas: ${fmtNum(entr)}` : "Terminadas", color: "#16a34a" }
    ];
  }

  return [
    { titulo: "TOTAL VIVIENDAS", valor: fmtNum(totalUnid), sub: `${pad2(edifs)} Edif. · ${fmtNum(aptos)} Aptos + ${fmtNum(casas)} Casas`, color: "#0f2c59" },
    { titulo: "VIVIENDAS POR INTERVENIR", valor: fmtNum(porInt), sub: "Pendientes de inicio", color: "#0284c7" },
    { titulo: "VIVIENDAS EN EJECUCIÓN", valor: fmtNum(enEjec), sub: "Frentes activos", color: "#eab308" },
    { titulo: "VIVIENDAS CULMINADAS", valor: fmtNum(culm), sub: entr > 0 ? `Entregadas: ${fmtNum(entr)}` : "Terminadas", color: "#16a34a" }
  ];
}

function asegurarContenedorFichaMaestra() {
  const art = document.getElementById("fichaEjecutiva");
  if (!art) return null;

  if (!art.dataset.fmInit) {
    Array.from(art.children).forEach((ch) => {
      if (ch.id !== "fmRootWrap") {
        ch.classList.add("oculto");
        ch.setAttribute("data-fm-legacy", "1");
      }
    });
    art.classList.add("ficha-maestra-activa");
    art.dataset.fmInit = "1";
  }

  let root = document.getElementById("fmRootWrap");
  if (!root) {
    root = document.createElement("div");
    root.id = "fmRootWrap";
    art.appendChild(root);
  }
  return root;
}

function pintarMiniMapaGPS(lat, lng, tituloPin, esExacta) {
  const el = document.getElementById("fmMiniMapa");
  if (!el || !window.L) return;

  if (miniMapaInst) {
    miniMapaInst.remove();
    miniMapaInst = null;
  }

  const latN = Number(lat);
  const lngN = Number(lng);
  if (!Number.isFinite(latN) || !Number.isFinite(lngN)) return;

  // Escala por defecto a nivel de Parroquia (zoom 13) sobre las coordenadas ya cargadas de la obra/edificio
  const zoomInicial = esExacta ? 13 : 11;

  miniMapaInst = L.map("fmMiniMapa", {
    zoomControl: true,
    attributionControl: false,
    dragging: true,
    scrollWheelZoom: false
  }).setView([latN, lngN], zoomInicial);

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18
  }).addTo(miniMapaInst);

  L.circleMarker([latN, lngN], {
    radius: 7,
    fillColor: "#dc2626",
    color: "#ffffff",
    weight: 2.5,
    fillOpacity: 0.95
  })
    .addTo(miniMapaInst)
    .bindTooltip(tituloPin || "Ubicación Obra", { direction: "top" });

  setTimeout(() => miniMapaInst?.invalidateSize(), 180);
}

function imprimirFichaMaestra16x9() {
  let st = document.getElementById("estiloPaginaFichaMaestra");
  if (!st) {
    st = document.createElement("style");
    st.id = "estiloPaginaFichaMaestra";
    st.textContent = "@media print { @page { size: landscape; margin: 5mm; } }";
    document.head.appendChild(st);
  }
  document.body.classList.add("imprimiendo-ficha-maestra");
  if (miniMapaInst) miniMapaInst.invalidateSize();
  const limpiar = () => {
    document.body.classList.remove("imprimiendo-ficha-maestra");
    document.getElementById("estiloPaginaFichaMaestra")?.remove();
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  setTimeout(() => {
    window.print();
    setTimeout(limpiar, 1500);
  }, 80);
}

export async function renderizarFichaMaestra(obra = null, { forzarRecarga = false } = {}) {
  const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const root = asegurarContenedorFichaMaestra();
  if (!root) return;

  if (!o) {
    root.innerHTML = `
      <div class="fm-toolbar no-print-ficha" style="justify-content:space-between; align-items:center; background:#ffffff; border-bottom:1px solid #e2e8f0;">
        <div class="fvr-ficha-seg" role="tablist" aria-label="Tipo de ficha">
          ${window.FVR_PERMISOS?.puede?.("ficha_tecnica") !== false
            ? `<button type="button" id="btnFmIrTecnica" class="fvr-ficha-seg-btn">Técnica Integral</button>`
            : ""}
          <button type="button" class="fvr-ficha-seg-btn activa" disabled>Ejecutiva 16:9</button>
          ${window.FVR_PERMISOS?.puede?.("ficha_entrega") !== false
            ? `<button type="button" id="btnFmIrEntrega" class="fvr-ficha-seg-btn">Entrega Presidencial</button>`
            : ""}
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <button type="button" id="btnFmEditarObraVacia" class="fvr-tb-btn-neutro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Editar Obra / Edificios</span></button>
          <button type="button" id="btnFmImprimirVacia" class="fvr-tb-btn-primario"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg><span>Imprimir / PDF</span></button>
        </div>
      </div>
      <div style="padding:32px 20px; text-align:center; border:1.5px dashed var(--borde, #cbd5e1); border-radius:10px; background:var(--superficie-suave, #f8fafc); color:var(--texto-suave);">
        <strong style="display:block; color:var(--primario); font-size:0.95rem; margin-bottom:6px;">Ninguna obra seleccionada todavía</strong>
        Usa los filtros superiores y elige la obra en el desplegable de arriba para cargar su <strong>Ficha Ejecutiva</strong>.
      </div>
    `;
    document.getElementById("btnFmIrTecnica")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("tecnica"));
    document.getElementById("btnFmIrEntrega")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("entrega"));
    document.getElementById("btnFmEditarObraVacia")?.addEventListener("click", () => {
      alert("Selecciona primero una obra en el desplegable superior para editarla.");
      window.FVR_APP?.enfocarSelectorObra?.();
    });
    document.getElementById("btnFmImprimirVacia")?.addEventListener("click", () => {
      alert("Selecciona primero una obra en el desplegable superior para imprimir su ficha.");
      window.FVR_APP?.enfocarSelectorObra?.();
    });
    return;
  }

  const esEnteAdscrito = Boolean(o.esEnteAdscrito);
  const { config, rows } = esEnteAdscrito
    ? { config: construirConfigDefecto(), rows: [] }
    : await cargarDatosFichaMaestraParaObra(o.id, forzarRecarga);
  const bloquesObra = o.bloques || [];
  const bloqueSelObj =
    bloqueVistaFicha !== "CONSOLIDADO"
      ? bloquesObra.find((b) => String(b.id) === String(bloqueVistaFicha)) || null
      : null;
  if (!bloqueSelObj) bloqueVistaFicha = "CONSOLIDADO";

  let rowBloqueSel = null;
  let calcData;
  let tieneDesglose = false;

  if (bloqueSelObj) {
    rowBloqueSel = rows.find((r) => Number(r.bloque_id) === Number(bloqueSelObj.id)) || null;
    tieneDesglose = Boolean(rowBloqueSel);
    calcData = calcularAvancePonderado(rowBloqueSel?.avances_actividades || {}, config);
  } else {
    const cons = consolidarAvancesObra(o, rows, config);
    tieneDesglose = cons.tieneDesglose;
    calcData = cons.calculo;
  }

  const avanceMostrado = tieneDesglose
    ? calcData.avanceGeneral
    : bloqueSelObj
    ? (Number(bloqueSelObj.avanceNum) || 0)
    : (Number(o.metricas?.avanceNum) || 0);

  const etiquetaTexto = bloqueSelObj ? (bloqueSelObj.etiqueta || o.etiqueta) : o.etiqueta;
  const etiquetaClase = bloqueSelObj ? (bloqueSelObj.etiquetaClase || o.etiquetaClase || "GRIS") : (o.etiquetaClase || "GRIS");
  const etiquetasListaFM = bloqueSelObj
    ? [String(etiquetaClase || "GRIS").toUpperCase()]
    : (Array.isArray(o.etiquetasClase) && o.etiquetasClase.length > 0 ? o.etiquetasClase : [String(etiquetaClase || "GRIS").toUpperCase()]);
  const certInfoFM = evaluarEstadoCertificadoFM(o, bloqueSelObj, avanceMostrado);

  const famMostradas = bloqueSelObj && Number(bloqueSelObj.familias) > 0 ? Number(bloqueSelObj.familias) : (Number(o.metricas?.familias) || 0);
  const habMostrados = bloqueSelObj && Number(bloqueSelObj.personas) > 0 ? Number(bloqueSelObj.personas) : (Number(o.metricas?.habitantes) || 0);

  const fechaInicioTxt = fmtFechaLamina(o.cronograma?.inicio);
  const fechaLimiteRaw =
    o.cronograma?.entrega && o.cronograma.entrega !== "Por definir" && o.cronograma.entrega !== "—"
      ? o.cronograma.entrega
      : o.cronograma?.culminacion;
  const fechaCulmTxt = fmtFechaLamina(fechaLimiteRaw);

  const estadoNombre = VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(o.ubicacion?.estado)] || o.ubicacion?.estado || "VENEZUELA";
  const tarjetasMetas = determinarTarjetasMetas(o, bloqueSelObj, rowBloqueSel);

  // Resolver fotos compartidas desde el Banco de Imágenes (obras_fichas_fotos_config)
  const claveAmbitoFotos = bloqueSelObj ? `BLOQUE_${bloqueSelObj.id}` : "CONSOLIDADO";
  let cfgFotosEj = null;
  if (!esEnteAdscrito && window.FVR_BANCO_FOTOS?.obtenerConfigFicha) {
    cfgFotosEj = await window.FVR_BANCO_FOTOS.obtenerConfigFicha(o.id, "EJECUTIVA", claveAmbitoFotos, forzarRecarga);
    if (!cfgFotosEj && bloqueSelObj) {
      cfgFotosEj = await window.FVR_BANCO_FOTOS.obtenerConfigFicha(o.id, "EJECUTIVA", "CONSOLIDADO", false);
    }
  }

  const poolFotosBanco = (o.todasLasFotos || []).filter((f) => esUrlFotoValida(f.url));
  const mapaFotosPorId = new Map(poolFotosBanco.filter((f) => f.id).map((f) => [Number(f.id), f]));

  let fotoFachadaObj = null;
  if (cfgFotosEj?.foto_fachada_id && mapaFotosPorId.has(Number(cfgFotosEj.foto_fachada_id))) {
    fotoFachadaObj = mapaFotosPorId.get(Number(cfgFotosEj.foto_fachada_id));
  } else if (esUrlFotoValida(o.fotoPrincipal)) {
    fotoFachadaObj = poolFotosBanco.find((f) => f.url === o.fotoPrincipal) || { url: o.fotoPrincipal, leyenda: `Fachada — ${o.nombre}` };
  } else if (o.galeriaFotos?.[0]?.url && esUrlFotoValida(o.galeriaFotos[0].url)) {
    fotoFachadaObj = o.galeriaFotos[0];
  }
  const urlFachada = fotoFachadaObj?.url || "";
  const leyendaFachada = fotoFachadaObj?.leyenda || `Fotografía de Fachada — ${o.nombre}`;

  let fotosAvance = [];
  if (cfgFotosEj && Array.isArray(cfgFotosEj.fotos_ejecutiva_ids) && cfgFotosEj.fotos_ejecutiva_ids.length > 0) {
    fotosAvance = cfgFotosEj.fotos_ejecutiva_ids
      .map((id) => mapaFotosPorId.get(Number(id)))
      .filter((f) => f && esUrlFotoValida(f.url))
      .slice(0, 6);
  } else {
    fotosAvance = (o.galeriaFotos || [])
      .filter((f) => esUrlFotoValida(f.url) && f.url !== urlFachada)
      .slice(0, 6);
  }
  const claseFotosEj = fotosAvance.length >= 6 ? "fm-fotos-grid cols-6" : fotosAvance.length === 5 ? "fm-fotos-grid cols-5" : "fm-fotos-grid";

  const estNorm = normalizarEstadoVE(o.ubicacion?.estado || "CARACAS");
  const [cLat, cLng] = VE_COORDENADAS_ESTADOS[estNorm] || [10.4806, -66.9036];
  const latMapa = bloqueSelObj?.tieneGps ? bloqueSelObj.lat : (o.ubicacion?.lat ?? cLat);
  const lngMapa = bloqueSelObj?.tieneGps ? bloqueSelObj.lng : (o.ubicacion?.lng ?? cLng);
  const esGpsExacto = Boolean(bloqueSelObj?.tieneGps || o.ubicacion?.esCoordenadaExacta);

  const deltaSem = o.metricas?.deltaSemanal;
  const deltaHtml =
    deltaSem !== null && deltaSem !== undefined && !bloqueSelObj
      ? `<div style="margin-top:6px;"><span class="badge ${deltaSem > 0 ? "badge-VERDE" : deltaSem === 0 ? "badge-AMARILLO" : "badge-ROJO"}" style="font-size:0.68rem;">Δ ${deltaSem > 0 ? "+" : ""}${fmtPct(deltaSem)} vs. sem. ant.</span></div>`
      : "";

  const actoresLineas = [];
  if (togglesFicha.contratista) {
    const lblEjec = esEnteAdscrito ? "ENTE EJECUTOR:" : "EMPRESA:";
    actoresLineas.push(`<div class="fm-actor-row" title="${escaparHtml(o.actores?.contratista || "Por asignar")}"><strong>${lblEjec}</strong> ${escaparHtml(o.actores?.contratista || "Por asignar")}</div>`);
  }
  if (togglesFicha.inspeccion) {
    actoresLineas.push(`<div class="fm-actor-row" title="${escaparHtml(o.actores?.inspectora || "Sin asignar")}"><strong>INSPECCIÓN:</strong> ${escaparHtml(o.actores?.inspectora || "Sin asignar")}</div>`);
  }
  if (togglesFicha.supervisor) {
    actoresLineas.push(`<div class="fm-actor-row" title="${escaparHtml(o.actores?.ingenieroSupervisor || "Por asignar")}"><strong>SUPERVISOR:</strong> ${escaparHtml(o.actores?.ingenieroSupervisor || "Por asignar")}</div>`);
  }

  const { titulo: tituloUrbanismoFM, ubicacion: ubicacionSectorFM } = extraerUrbanismoYUbicacionFM(o, bloqueSelObj);

  const imgsCphFM = togglesFicha.etiqueta
    ? etiquetasListaFM
        .map((cls) => ({ cls, src: ETIQUETAS_CPH_IMG_FM[String(cls || "").toUpperCase()] }))
        .filter((x) => Boolean(x.src))
    : [];
  const mostrarCertFM = Boolean(togglesFicha.certificado && certInfoFM.aplica);
  const mostrarBloqueHab = Boolean(togglesFicha.etiqueta || mostrarCertFM);
  const habEsDual = Boolean(togglesFicha.etiqueta && mostrarCertFM);

  const compsParaMostrar = togglesFicha.mostrarNA
    ? calcData.componentes
    : calcData.componentes.filter((c) => c.activo);

  const colsCss = `repeat(${Math.max(1, Math.min(5, compsParaMostrar.length))}, minmax(0, 1fr))`;

  root.innerHTML = `
    <div class="fm-toolbar no-print-ficha" style="flex-direction:column; align-items:stretch; gap:8px; background:#ffffff; border-bottom:1px solid #e2e8f0;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div class="fvr-ficha-seg" role="tablist" aria-label="Tipo de ficha">
          ${window.FVR_PERMISOS?.puede?.("ficha_tecnica") !== false
            ? `<button type="button" id="btnFmIrTecnica" class="fvr-ficha-seg-btn">Técnica Integral</button>`
            : ""}
          <button type="button" class="fvr-ficha-seg-btn activa" disabled>Ejecutiva 16:9</button>
          ${!esEnteAdscrito && window.FVR_PERMISOS?.puede?.("ficha_entrega") !== false
            ? `<button type="button" id="btnFmIrEntrega" class="fvr-ficha-seg-btn">Entrega Presidencial</button>`
            : ""}
        </div>

        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          ${bloquesObra.length > 0
            ? `<select id="fmSelBloqueVista" style="padding:5px 9px; font-size:0.76rem; font-weight:600; border-radius:8px; border:1px solid #cbd5e1; background:#f8fafc;">
                <option value="CONSOLIDADO" ${bloqueVistaFicha === "CONSOLIDADO" ? "selected" : ""}>Obra Consolidada (${bloquesObra.length} edif./casas)</option>
                ${bloquesObra.map((b) => `<option value="${b.id}" ${String(bloqueVistaFicha) === String(b.id) ? "selected" : ""}>${escaparHtml(b.bloque)} (${escaparHtml(b.etiquetaClase || "GRIS")})</option>`).join("")}
              </select>`
            : ""}
          ${!esEnteAdscrito ? `<button type="button" id="btnFmEditarObra" class="fvr-tb-btn-neutro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Editar Obra / Edificios</span></button>` : ""}
          ${!esEnteAdscrito ? `<button type="button" id="btnFmElegirFotosBanco" class="fvr-tb-btn-neutro">Fotos del Banco</button>` : ""}
          ${puedeCargarComponentes() ? `<button type="button" id="btnFmIrCargarComp" class="fvr-tb-btn-neutro">Actualizar Frentes</button>` : ""}
          ${puedeConfigurarPesos() ? `<button type="button" id="btnFmAbrirPesos" class="fvr-tb-btn-neutro">Pesos / N/A</button>` : ""}
          <div class="fvr-popover-wrap">
            <button type="button" id="btnFmToggleConfigVista" class="fvr-tb-btn-neutro ${configVistaAbiertoFM ? "activo" : ""}" aria-expanded="${configVistaAbiertoFM ? "true" : "false"}">⚙ Configurar vista</button>
            <div id="fmPopoverConfigVista" class="fvr-popover-panel ${configVistaAbiertoFM ? "" : "oculto"}">
              <strong style="font-size:0.72rem; color:#475569; text-transform:uppercase; letter-spacing:0.4px; padding-bottom:4px; border-bottom:1px solid #f1f5f9;">Mostrar / Imprimir en lámina</strong>
              <label><input type="checkbox" data-fm-tog="contratista" ${togglesFicha.contratista ? "checked" : ""} />Contratista</label>
              <label><input type="checkbox" data-fm-tog="inspeccion" ${togglesFicha.inspeccion ? "checked" : ""} />Inspección</label>
              <label><input type="checkbox" data-fm-tog="supervisor" ${togglesFicha.supervisor ? "checked" : ""} />Supervisor</label>
              <label><input type="checkbox" data-fm-tog="etiqueta" ${togglesFicha.etiqueta ? "checked" : ""} />Etiqueta CPH</label>
              <label title="Muestra el Certificado de Habitabilidad (Etiqueta Blanca) sin sustituir la etiqueta CPH"><input type="checkbox" data-fm-tog="certificado" ${togglesFicha.certificado ? "checked" : ""} />Certificado Habitable</label>
              <label><input type="checkbox" data-fm-tog="gps" ${togglesFicha.gps ? "checked" : ""} />Mapa GPS</label>
              <label><input type="checkbox" data-fm-tog="fotos" ${togglesFicha.fotos ? "checked" : ""} />Registro Fotográfico</label>
              <label><input type="checkbox" data-fm-tog="impacto" ${togglesFicha.impacto ? "checked" : ""} />Barra de Impacto</label>
              <label><input type="checkbox" data-fm-tog="mostrarNA" ${togglesFicha.mostrarNA ? "checked" : ""} />Mostrar N/A</label>
            </div>
          </div>
          <button type="button" id="btnFmImprimir" class="fvr-tb-btn-primario"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg><span>Imprimir / PDF</span></button>
        </div>
      </div>
    </div>

    <div class="fm-lamina">
      <!-- FILA SUPERIOR ALINEADA: ESTADO (SIN ÍCONO NI CÓDIGO) + PLAN VENEZUELA RENACE + FECHAS -->
      <div class="fm-top-row">
        <div class="fm-top-estado">
          <div class="fm-side-estado">${escaparHtml(estadoNombre)}</div>
          <div class="fm-side-sub">SE CONSTRUYE HOY</div>
        </div>
        <header class="fm-top-brand">
          <div class="fm-top-brand-titles">
            <h1>PLAN VENEZUELA RENACE</h1>
            <small>RECONSTRUCCIÓN Y DESARROLLO DE ${escaparHtml(estadoNombre)}</small>
          </div>
          <div class="fm-fechas-strip">
            <div class="fm-fecha-item">
              ${FM_SVG_ICONS.calendario}
              <div>
                <small>FECHA DE INICIO:</small>
                <strong>${escaparHtml(fechaInicioTxt)}</strong>
              </div>
            </div>
            <span class="fm-fecha-sep" aria-hidden="true"></span>
            <div class="fm-fecha-item">
              ${FM_SVG_ICONS.calendario}
              <div>
                <small>FECHA DE ENTREGA:</small>
                <strong>${escaparHtml(fechaCulmTxt)}</strong>
              </div>
            </div>
          </div>
        </header>
      </div>

      <!-- COLUMNA IZQUIERDA (AZUL OFICIAL PLAN VENEZUELA RENACE) -->
      <aside class="fm-sidebar">
        <div class="fm-fachada-box">
          ${urlFachada
            ? `<img src="${escaparHtml(urlFachada)}" alt="${escaparHtml(leyendaFachada)}" class="fm-img-zoom" />
               <span class="fm-fachada-tag">FACHADA</span>`
            : `<div id="btnFmFachadaVacia" style="height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:14px; text-align:center; color:#cbd5e1; font-size:0.74rem; cursor:pointer;" title="Haz clic para elegir del Banco de Imágenes">
                 <strong style="color:#FFB41D; margin-bottom:4px;">FOTOGRAFÍA DE FACHADA</strong>
                 <span>Haz clic para elegir del <strong>Banco</strong></span>
               </div>`}
        </div>

        <div class="fm-avance-box">
          <div class="fm-avance-lbl">${bloqueSelObj ? `AVANCE · ${escaparHtml(bloqueSelObj.bloque.toUpperCase())}` : "AVANCE GENERAL"}</div>
          <div class="fm-avance-num">${fmtPct(avanceMostrado)}</div>
          <div class="fm-avance-bar">
            <div class="fm-avance-fill" style="width:${Math.min(100, Math.max(0, avanceMostrado)).toFixed(2)}%;"></div>
          </div>
          <div class="fm-avance-sub">DE EJECUCIÓN${tieneDesglose ? " · PONDERADO" : ""}</div>
          ${deltaHtml}
        </div>

        ${mostrarBloqueHab
          ? `<div class="fm-hab-box">
               <div class="fm-hab-hdr">${habEsDual ? "HABITABILIDAD Y CERTIFICACIÓN" : mostrarCertFM ? "CERTIFICADO HABITABLE" : "EVALUACIÓN DE HABITABILIDAD"}</div>
               <div class="${habEsDual ? "fm-hab-dual" : "fm-hab-single"}">
                 ${togglesFicha.etiqueta
                   ? `<div class="fm-hab-col">
                        ${imgsCphFM.length === 1
                          ? `<img src="${imgsCphFM[0].src}" alt="Etiqueta Oficial ${escaparHtml(etiquetaTexto)}" class="fm-etq-oficial-img fm-img-zoom" onerror="this.style.display='none'" />`
                          : imgsCphFM.length > 1
                          ? `<div class="fm-etq-stack">${imgsCphFM
                              .map((x) => `<img src="${x.src}" alt="Etiqueta Oficial ${escaparHtml(x.cls)}" class="fm-etq-oficial-img fm-img-zoom" onerror="this.style.display='none'" />`)
                              .join("")}</div>`
                          : `<span class="badge badge-${escaparHtml(etiquetaClase)}" style="font-size:0.66rem;">${escaparHtml(etiquetaTexto)}</span>`}
                        <span class="fm-hab-cap">${escaparHtml(etiquetasListaFM.length > 1 ? etiquetasListaFM.join(" / ") : etiquetaTexto)}</span>
                      </div>`
                   : ""}
                 ${mostrarCertFM
                   ? `<div class="fm-hab-col">
                        <img src="${CERT_HABITABILIDAD_IMG_FM}" alt="Certificado de Habitabilidad — ${escaparHtml(o.nombre)}" class="fm-cert-img fm-img-zoom" onerror="this.parentElement.style.display='none'" />
                        <span class="fm-hab-cap cert">✓ ${escaparHtml(certInfoFM.estado)}</span>
                      </div>`
                   : ""}
               </div>
             </div>`
          : ""}

        ${togglesFicha.gps
          ? `<div class="fm-gps-box">
               <div class="fm-gps-info">
                 <span class="fm-gps-hdr">UBICACIÓN GPS</span>
                 <span id="fmGpsCoordLabel" class="fm-gps-coord">${esGpsExacto ? `${Number(latMapa).toFixed(4)}, ${Number(lngMapa).toFixed(4)}` : "Ref. Estadal"}</span>
               </div>
               <div class="fm-gps-map-wrap">
                 <div id="fmMiniMapa"></div>
               </div>
             </div>`
          : ""}

        <div class="fm-side-foot">
          <div class="fm-side-foot-txt">Obras que<br/>Transforman Vidas</div>
          <svg class="fm-side-foot-swoosh" viewBox="0 0 160 12" fill="none" aria-hidden="true">
            <path d="M8 9.5 C 52 2.5, 110 2.0, 152 6.5" stroke="#FFB41D" stroke-width="2.8" stroke-linecap="round"/>
          </svg>
        </div>
      </aside>

      <!-- COLUMNA PRINCIPAL DERECHA -->
      <div class="fm-main">
        <div>
          <!-- SUB-ENCABEZADO: NOMBRE DEL URBANISMO + UBICACIÓN CON SECTOR | EMPRESA / INSPECCIÓN / SUPERVISOR -->
          <div class="fm-sub-strip">
            <div class="fm-obra-ident">
              <strong>${escaparHtml(tituloUrbanismoFM)}</strong>
              <div class="fm-obra-ubi-line">
                ${FM_SVG_ICONS.pin}
                <span>${escaparHtml(ubicacionSectorFM)}</span>
              </div>
            </div>
            ${actoresLineas.length
              ? `<div class="fm-actores-strip">${actoresLineas.join("")}</div>`
              : ""}
          </div>

          <!-- 4 TARJETAS KPI: ÍCONOS SIN RECUADRO + NÚMEROS CENTRADOS -->
          <div class="fm-metas-4">
            ${tarjetasMetas
              .map(
                (t, idx) => `
                <div class="fm-meta-card">
                  <div class="fm-meta-ico">${iconoMetaPorIndice(idx)}</div>
                  <div class="fm-meta-txt">
                    <small>${escaparHtml(t.titulo)}</small>
                    <strong>${escaparHtml(t.valor)}</strong>
                    <span>${escaparHtml(t.sub)}</span>
                  </div>
                </div>
              `
              )
              .join("")}
          </div>

          <!-- AVANCE POR COMPONENTE (CONSERVANDO COLORES ORIGINALES Y BARRAS DE PROGRESO) -->
          <div class="fm-comp-banner">
            <span class="fm-comp-banner-l">${FM_SVG_ICONS.barras}<span>AVANCE POR COMPONENTE / FRENTES DE TRABAJO ${tieneDesglose ? "" : "(SIN DESGLOSE CARGADO AÚN)"}</span></span>
            <span class="fm-comp-banner-r">CONSTRUYENDO COMUNIDADES MÁS FUERTES</span>
          </div>

          <div class="fm-comp-grid" style="grid-template-columns:${colsCss};">
            ${compsParaMostrar
              .map((c) => {
                const actsVis = togglesFicha.mostrarNA ? c.actividades : c.actividades.filter((a) => a.aplica);
                return `
                  <div class="fm-comp-col ${c.activo ? "" : "inactivo"}">
                    <div class="fm-comp-hdr" style="background:${c.color};">
                      <span class="fm-comp-hdr-l">${iconoComponenteFM(c.clave)}<span>${escaparHtml(c.nombre)}</span></span>
                      <span>${c.activo ? fmtPct(c.avancePct, 1) : "N/A"}</span>
                    </div>
                    <div class="fm-comp-body">
                      ${actsVis.length
                        ? actsVis
                            .map((a) => {
                              const pctStr = a.aplica ? `${Math.round(a.pct)}%` : "N/A";
                              return `
                                <div class="fm-act-row ${a.aplica ? "" : "na"}">
                                  <span class="fm-act-nom" title="${escaparHtml(a.nombre)}">${escaparHtml(a.nombre)}</span>
                                  <div class="fm-act-track">
                                    <div class="fm-act-fill" style="width:${a.aplica ? Math.min(100, Math.max(0, a.pct)) : 0}%; background:${c.color};"></div>
                                  </div>
                                  <span class="fm-act-pct">${pctStr}</span>
                                </div>
                              `;
                            })
                            .join("")
                        : `<small style="color:#94a3b8; font-size:0.68rem;">Fuera de alcance</small>`}
                    </div>
                    <div class="fm-comp-aporte">
                      <span>Peso: ${c.activo ? `${Math.round(c.pesoEfectivoPct)}%` : "0%"}</span>
                      <strong>Aporte: ${c.activo ? fmtPct(c.aportePct, 1) : "—"}</strong>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>

          <!-- REGISTRO FOTOGRÁFICO DEL AVANCE (HASTA 6 FOTOS) -->
          ${togglesFicha.fotos
            ? `
            <div class="fm-comp-banner">
              <span class="fm-comp-banner-l">${FM_SVG_ICONS.camara}<span>REGISTRO FOTOGRÁFICO DEL AVANCE</span></span>
              <span class="fm-comp-banner-r">INFRAESTRUCTURA PARA UN MEJOR MAÑANA</span>
            </div>
            <div class="${claseFotosEj}">
              ${fotosAvance.length
                ? fotosAvance
                    .map(
                      (f) => `
                      <div class="fm-foto-item">
                        <img src="${escaparHtml(f.url)}" alt="${escaparHtml(f.leyenda || o.nombre)}" class="fm-img-zoom" />
                        ${f.etapa ? `<span class="fm-foto-etapa">${escaparHtml(String(f.etapa).toUpperCase())}</span>` : ""}
                        ${f.leyenda && f.leyenda !== "Evidencia de obra" ? `<span class="fm-foto-pie" title="${escaparHtml(f.leyenda)}">${escaparHtml(f.leyenda)}</span>` : ""}
                      </div>
                    `
                    )
                    .join("")
                : `<div id="btnFmGaleriaVacia" style="grid-column:1/-1; text-align:center; padding:18px; color:#64748b; font-size:0.78rem; background:#ffffff; border-radius:8px; border:1px dashed #cbd5e1; cursor:pointer;">
                     Haz clic aquí o pulsa <strong>Fotos del Banco</strong> para seleccionar hasta 6 fotografías del avance.
                   </div>`}
            </div>`
            : ""}
        </div>

        <!-- BARRA INFERIOR DE IMPACTO + ONDA CURVA OFICIAL CON LOGO ORIGINAL PLAN VENEZUELA RENACE -->
        <footer class="fm-impacto-bar ${togglesFicha.impacto ? "" : "solo-logo"}">
          ${togglesFicha.impacto
            ? `
            <div class="fm-imp-kpis">
              <div class="fm-imp-dato">
                <span class="fm-imp-ico">${FM_SVG_ICONS.familias}</span>
                <div class="fm-imp-txt">
                  <small>FAMILIAS</small>
                  <strong>${fmtNum(famMostradas)}</strong>
                </div>
              </div>
              <div class="fm-imp-dato">
                <span class="fm-imp-ico">${FM_SVG_ICONS.habitantes}</span>
                <div class="fm-imp-txt">
                  <small>HABITANTES</small>
                  <strong>${fmtNum(habMostrados)}</strong>
                </div>
              </div>
              <div class="fm-imp-dato">
                <span class="fm-imp-ico">${FM_SVG_ICONS.trabajadores}</span>
                <div class="fm-imp-txt">
                  <small>TRABAJADORES</small>
                  <strong>${fmtNum(o.metricas?.personal || 0)}</strong>
                </div>
              </div>
            </div>`
            : ""}
          <div class="fm-wave-logo-corner">
            <svg class="fm-wave-bg" viewBox="0 0 260 88" preserveAspectRatio="none" aria-hidden="true">
              <path d="M 8 88 C 68 82, 118 28, 178 12 C 208 4, 236 2, 260 4 L 260 88 Z" fill="#FFB41D"/>
              <path d="M 28 88 C 84 82, 130 34, 186 19 C 214 11, 238 9, 260 11 L 260 88 Z" fill="#0078C9"/>
              <path d="M 46 88 C 98 83, 140 39, 194 24 C 220 17, 241 15, 260 17 L 260 88 Z" fill="#024282"/>
            </svg>
            <img src="./logo-fvr-blanco.png" alt="Plan Venezuela Renace" class="fm-logo-fvr-png" onerror="this.style.display='none'" />
          </div>
        </footer>
      </div>
    </div>
  `;

  const btnCfgFm = document.getElementById("btnFmToggleConfigVista");
  const popCfgFm = document.getElementById("fmPopoverConfigVista");
  btnCfgFm?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    configVistaAbiertoFM = !configVistaAbiertoFM;
    popCfgFm?.classList.toggle("oculto", !configVistaAbiertoFM);
    btnCfgFm.classList.toggle("activo", configVistaAbiertoFM);
    btnCfgFm.setAttribute("aria-expanded", configVistaAbiertoFM ? "true" : "false");
  });
  popCfgFm?.addEventListener("click", (ev) => ev.stopPropagation());
  if (!window.__fvrFmPopDocListener) {
    window.__fvrFmPopDocListener = true;
    document.addEventListener("click", () => {
      if (!configVistaAbiertoFM) return;
      configVistaAbiertoFM = false;
      document.getElementById("fmPopoverConfigVista")?.classList.add("oculto");
      const b = document.getElementById("btnFmToggleConfigVista");
      if (b) {
        b.classList.remove("activo");
        b.setAttribute("aria-expanded", "false");
      }
    });
  }

  root.querySelectorAll("[data-fm-tog]").forEach((chk) => {
    chk.addEventListener("change", () => {
      const k = chk.getAttribute("data-fm-tog");
      togglesFicha[k] = Boolean(chk.checked);
      guardarToggles();
      renderizarFichaMaestra(o, { forzarRecarga: false });
    });
  });

  document.getElementById("fmSelBloqueVista")?.addEventListener("change", (e) => {
    bloqueVistaFicha = e.target.value || "CONSOLIDADO";
    renderizarFichaMaestra(o, { forzarRecarga: false });
  });

  const abrirSelectorEjecutiva = (slotInicial = "fachada") => {
    window.FVR_BANCO_FOTOS?.abrirSelectorParaFicha?.({
      obra: o,
      tipoFicha: "EJECUTIVA",
      claveAmbito: claveAmbitoFotos,
      ambitoLabel: bloqueSelObj ? bloqueSelObj.bloque : "Obra Consolidada",
      slotInicial,
      onGuardado: async () => {
        await renderizarFichaMaestra(o, { forzarRecarga: true });
      }
    });
  };

  document.getElementById("btnFmElegirFotosBanco")?.addEventListener("click", () => abrirSelectorEjecutiva("fachada"));
  document.getElementById("btnFmFachadaVacia")?.addEventListener("click", () => abrirSelectorEjecutiva("fachada"));
  document.getElementById("btnFmGaleriaVacia")?.addEventListener("click", () => abrirSelectorEjecutiva("ejecutiva"));

  document.getElementById("btnFmImprimir")?.addEventListener("click", imprimirFichaMaestra16x9);
  document.getElementById("btnFmEditarObra")?.addEventListener("click", () => window.FVR_APP?.abrirEditarObra?.("edificios"));
  document.getElementById("btnFmIrTecnica")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("tecnica"));
  document.getElementById("btnFmIrEntrega")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("entrega"));
  document.getElementById("btnFmAbrirPesos")?.addEventListener("click", () => abrirModalPesosAlcance(o, config));

  document.getElementById("btnFmIrCargarComp")?.addEventListener("click", () => {
    abrirCargadorDeBloque(bloqueSelObj ? Number(bloqueSelObj.id) : null);
  });

  root.querySelectorAll(".fm-img-zoom").forEach((img) => {
    img.addEventListener("click", () => {
      const modal = document.getElementById("visorFotoAmpliada");
      const vImg = document.getElementById("visorFotoImg");
      const vPie = document.getElementById("visorFotoPie");
      if (modal && vImg && vPie) {
        vImg.src = img.src;
        vPie.textContent = img.alt || o.nombre;
        modal.classList.remove("oculto");
      } else {
        window.open(img.src, "_blank", "noopener");
      }
    });
  });

  if (togglesFicha.gps) {
    pintarMiniMapaGPS(latMapa, lngMapa, `${o.codigo}${bloqueSelObj ? ` · ${bloqueSelObj.bloque}` : ""}`, esGpsExacto);
  }
}

function abrirModalPesosAlcance(obra, configActual) {
  let modal = document.getElementById("modalConfigPesosFVR");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modalConfigPesosFVR";
    modal.className = "fm-modal-overlay";
    document.body.appendChild(modal);
  }

  const cfg = normalizarConfigObra(configActual);

  modal.innerHTML = `
    <div class="fm-modal-card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
        <div>
          <h3 style="margin:0; font-size:1.04rem; color:var(--primario);">Configurar Alcance (N/A), Pesos y Frentes de Trabajo Extra</h3>
          <small style="color:var(--texto-suave);">${escaparHtml(obra.codigo)} — ${escaparHtml(obra.nombre)}</small>
        </div>
        <button type="button" id="btnCerrarModalPesos" class="secundario" style="padding:4px 10px;">✕</button>
      </div>

      <div style="padding:10px 12px; border-radius:8px; background:#eff6ff; border:1px solid #bfdbfe; font-size:0.79rem; color:#1e3a8a; margin-bottom:12px;">
        <strong>Renormalización automática:</strong> Desmarca lo que sea <strong>N/A</strong> y suma frentes de trabajo adicionales si esta obra tiene partidas fuera de las 25 predeterminadas. Los porcentajes se reescalan al 100% automáticamente.
      </div>

      <div class="grid-2" style="margin-bottom:10px;">
        <div>
          <label for="fmPlantillaSel">Plantilla Rápida por Tipología</label>
          <select id="fmPlantillaSel" style="width:100%;">
            ${Object.entries(PLANTILLAS_PESOS_FVR).map(([k, v]) => `<option value="${k}" ${cfg.plantilla === k ? "selected" : ""}>${escaparHtml(v.nombre)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label for="fmNotaAlcanceInp">Nota / Justificación del Alcance (opcional)</label>
          <input id="fmNotaAlcanceInp" type="text" value="${escaparHtml(cfg.nota_alcance || "")}" placeholder="Ej. Pesos según presupuesto aprobado / sin ascensores" style="width:100%;" />
        </div>
      </div>

      <div style="padding:10px 12px; border:1px dashed #0f2c59; border-radius:9px; background:var(--superficie-suave); margin-bottom:12px;">
        <strong style="display:block; font-size:0.8rem; color:var(--primario); margin-bottom:6px;">+ Sumar Nuevo Frente de Trabajo (Actividad Extra)</strong>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <select id="fmExtraCompSel" style="min-width:155px; padding:5px 7px; font-size:0.78rem;">
            ${COMPONENTES_CATALOGO_FVR.map((c) => `<option value="${c.clave}">${escaparHtml(c.nombre)}</option>`).join("")}
          </select>
          <input id="fmExtraNombreInp" type="text" placeholder="Ej. Planta Eléctrica / Tanque de Agua / Ventanas" style="flex:1; min-width:200px; padding:5px 8px; font-size:0.78rem;" />
          <input id="fmExtraPesoInp" type="number" min="1" max="100" value="20" style="width:70px; padding:5px 6px; font-size:0.78rem;" title="Peso interno" />
          <button type="button" id="btnFmAgregarExtraModal" style="background:#15803d; padding:6px 12px; font-size:0.77rem;">+ Agregar Frente</button>
        </div>
      </div>

      <div id="fmEditorPesosGrid" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:10px;"></div>

      <div style="margin-top:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <small id="fmSumaPesosHint" style="font-weight:700; color:var(--primario);"></small>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btnGuardarConfigPesos" style="background:#0f2c59;">Guardar Configuración de Obra</button>
          <button type="button" id="btnCancelarConfigPesos" class="secundario">Cancelar</button>
        </div>
      </div>
    </div>
  `;

  modal.classList.remove("oculto");
  const estadoEdit = JSON.parse(JSON.stringify(cfg));
  if (!Array.isArray(estadoEdit.actividades_config._extras)) estadoEdit.actividades_config._extras = [];

  function pintarGridEditor() {
    const grid = document.getElementById("fmEditorPesosGrid");
    if (!grid) return;

    const sumaComp = COMPONENTES_CATALOGO_FVR.reduce((acc, c) => {
      const actsComp = obtenerActividadesDeComponente(c, estadoEdit);
      const algAct = actsComp.some((a) => estadoEdit.actividades_config[a.clave]?.aplica !== false);
      return acc + (algAct ? (Number(estadoEdit.pesos_componentes[c.clave]) || 0) : 0);
    }, 0);

    document.getElementById("fmSumaPesosHint").textContent =
      `Suma de pesos base activos: ${sumaComp} (se renormaliza automáticamente al 100%).`;

    grid.innerHTML = COMPONENTES_CATALOGO_FVR.map((comp) => {
      const pesoC = Number(estadoEdit.pesos_componentes[comp.clave]) || 0;
      const actsComp = obtenerActividadesDeComponente(comp, estadoEdit);
      const algAct = actsComp.some((a) => estadoEdit.actividades_config[a.clave]?.aplica !== false);
      const effC = algAct && sumaComp > 0 ? Math.round((pesoC / sumaComp) * 100) : 0;

      return `
        <div style="border:1px solid var(--borde); border-radius:9px; overflow:hidden; background:var(--superficie-suave);">
          <div style="background:${comp.color}; color:#fff; padding:7px 10px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <strong style="font-size:0.78rem;">${escaparHtml(comp.nombre)} (${effC}% ef.)</strong>
            <input type="number" min="0" max="100" step="1" class="inp-peso-comp" data-comp="${comp.clave}" value="${pesoC}" style="width:58px; padding:2px 5px; font-size:0.76rem; color:#0f172a;" title="Peso del componente" />
          </div>
          <div style="padding:8px 10px; display:flex; flex-direction:column; gap:5px;">
            ${actsComp
              .map((act) => {
                const cA = estadoEdit.actividades_config[act.clave] || { aplica: true, peso: act.peso };
                return `
                  <div style="display:grid; grid-template-columns:18px 1fr 50px ${act.esExtra ? "22px" : ""}; gap:5px; align-items:center; font-size:0.76rem;">
                    <input type="checkbox" class="chk-act-aplica" data-act="${act.clave}" ${cA.aplica !== false ? "checked" : ""} title="Desmarca para marcar N/A" />
                    <span style="${cA.aplica === false ? "text-decoration:line-through; color:#94a3b8;" : "font-weight:600;"}">${escaparHtml(act.nombre)}${act.esExtra ? " ★" : ""}</span>
                    <input type="number" min="0" max="100" step="1" class="inp-peso-act" data-act="${act.clave}" value="${Number(cA.peso) || 0}" ${cA.aplica === false ? "disabled" : ""} style="padding:2px 5px; font-size:0.74rem;" title="Peso interno" />
                    ${act.esExtra ? `<button type="button" class="btn-del-extra" data-act="${act.clave}" title="Eliminar frente extra" style="padding:1px 4px; font-size:0.68rem; background:#fee2e2; color:#dc2626; border:1px solid #fecaca;">✕</button>` : ""}
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `;
    }).join("");

    grid.querySelectorAll(".inp-peso-comp").forEach((inp) => {
      inp.addEventListener("change", () => {
        estadoEdit.pesos_componentes[inp.getAttribute("data-comp")] = Math.max(0, Number(inp.value) || 0);
        estadoEdit.plantilla = "PERSONALIZADA";
        const sPl = document.getElementById("fmPlantillaSel");
        if (sPl) sPl.value = "PERSONALIZADA";
        pintarGridEditor();
      });
    });

    grid.querySelectorAll(".chk-act-aplica").forEach((chk) => {
      chk.addEventListener("change", () => {
        const k = chk.getAttribute("data-act");
        estadoEdit.actividades_config[k] = {
          ...(estadoEdit.actividades_config[k] || { peso: 20 }),
          aplica: Boolean(chk.checked)
        };
        pintarGridEditor();
      });
    });

    grid.querySelectorAll(".inp-peso-act").forEach((inp) => {
      inp.addEventListener("change", () => {
        const k = inp.getAttribute("data-act");
        estadoEdit.actividades_config[k] = {
          ...(estadoEdit.actividades_config[k] || { aplica: true }),
          peso: Math.max(0, Number(inp.value) || 0)
        };
        pintarGridEditor();
      });
    });

    grid.querySelectorAll(".btn-del-extra").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.getAttribute("data-act");
        estadoEdit.actividades_config._extras = estadoEdit.actividades_config._extras.filter((x) => x.clave !== k);
        delete estadoEdit.actividades_config[k];
        pintarGridEditor();
      });
    });
  }

  pintarGridEditor();

  document.getElementById("btnFmAgregarExtraModal")?.addEventListener("click", () => {
    const compC = document.getElementById("fmExtraCompSel")?.value || "EXTERIORES";
    const nom = document.getElementById("fmExtraNombreInp")?.value.trim() || "";
    const peso = Math.max(1, Number(document.getElementById("fmExtraPesoInp")?.value) || 20);
    if (!nom) {
      alert("Escribe el nombre del nuevo frente de trabajo.");
      return;
    }
    const clave = `EXTRA_${Date.now()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    estadoEdit.actividades_config._extras.push({ clave, compClave: compC, nombre: nom, peso });
    estadoEdit.actividades_config[clave] = { aplica: true, peso };
    document.getElementById("fmExtraNombreInp").value = "";
    pintarGridEditor();
  });

  document.getElementById("fmPlantillaSel")?.addEventListener("change", (e) => {
    const k = e.target.value;
    const pl = PLANTILLAS_PESOS_FVR[k];
    if (pl && k !== "PERSONALIZADA") {
      estadoEdit.plantilla = k;
      estadoEdit.pesos_componentes = { ...pl.pesos };
      pintarGridEditor();
    }
  });

  const cerrar = () => modal.classList.add("oculto");
  document.getElementById("btnCerrarModalPesos")?.addEventListener("click", cerrar);
  document.getElementById("btnCancelarConfigPesos")?.addEventListener("click", cerrar);

  document.getElementById("btnGuardarConfigPesos")?.addEventListener("click", async () => {
    const btn = document.getElementById("btnGuardarConfigPesos");
    if (btn) btn.disabled = true;
    estadoEdit.plantilla = document.getElementById("fmPlantillaSel")?.value || "PERSONALIZADA";
    estadoEdit.nota_alcance = document.getElementById("fmNotaAlcanceInp")?.value.trim() || null;

    const { error } = await guardarConfigObraEnDb(obra.id, estadoEdit);
    if (btn) btn.disabled = false;

    if (error) {
      alert("Error guardando configuración (verifica haber ejecutado sql-ficha-maestra-psicosocial.sql): " + error.message);
      return;
    }

    alert("Alcance, pesos y frentes de trabajo guardados.");
    cerrar();
    await renderizarFichaMaestra(obra, { forzarRecarga: true });
    window.FVR_FICHA_MAESTRA?.refrescarCargadorComponentes?.();
  });
}

export async function renderizarCargadorComponentesEnContenedor(containerId, bloqueIdPreferido = null) {
  const cont = document.getElementById(containerId);
  if (!cont) return;

  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!obra) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">Selecciona primero una obra en el desplegable superior para ver su lista de edificios/casas y actualizar los frentes de trabajo.</small></div>`;
    return;
  }

  const { config, rows } = await cargarDatosFichaMaestraParaObra(obra.id, true);
  const bloques = obra.bloques || [];
  const puedeEd = puedeCargarComponentes();
  const puedeUnid = puedeEditarUnidadesEnAvance();
  const puedePesos = puedeConfigurarPesos();

  const opcionesBloques = bloques.length > 0
    ? bloques.map((b) => ({
        id: Number(b.id),
        nombre: `${b.bloque} (${b.tipoUnidad}${b.unidadesTotal > 0 ? ` · ${b.unidadesTotal} unid.` : ""})`,
        bloqueObj: b
      }))
    : [{ id: 0, nombre: "Obra General (registra tus edificios o casas para llevar ficha y etiqueta individual)", bloqueObj: null }];

  if (bloqueIdPreferido !== null && opcionesBloques.some((o) => o.id === Number(bloqueIdPreferido))) {
    bloqueSeleccionadoCargador = Number(bloqueIdPreferido);
  } else if (bloqueSeleccionadoCargador === null || !opcionesBloques.some((o) => o.id === Number(bloqueSeleccionadoCargador))) {
    bloqueSeleccionadoCargador = opcionesBloques[0].id;
  }

  const consActual = consolidarAvancesObra(obra, rows, config);

  const tablaEdificiosHtml = bloques.length > 0
    ? `
      <div style="margin-bottom:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie); padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
          <div>
            <strong style="font-size:0.88rem; color:var(--primario);">Lista de Edificios / Casas de esta Obra (${bloques.length}) — Cada uno con su Etiqueta y Ficha propia</strong>
            <small style="display:block; color:var(--texto-suave);">Haz clic en <strong>Actualizar Frentes</strong> para precargar sus avances abajo o en <strong>Generar Ficha</strong> para abrir su lámina 16:9 lista para PDF.</small>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${puedeUnid ? `<button type="button" id="btnCompIrRegistrarEdif" class="secundario" style="padding:5px 10px; font-size:0.76rem; border-color:#0f2c59; color:#0f2c59;">+ Registrar Edificio / Casa</button>` : ""}
            <button type="button" id="btnCompFichaConsolidada" style="background:#0f2c59; padding:5px 10px; font-size:0.76rem;">Ficha Consolidada Obra</button>
          </div>
        </div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Edificio / Casa</th>
                <th>Etiqueta Propia</th>
                <th>Unidades (Ejec. / Culm.)</th>
                <th>Avance Actual</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="tbodyListaEdifEnAvances">
              ${bloques
                .map((b) => {
                  const row = rows.find((r) => Number(r.bloque_id) === Number(b.id));
                  const avVal = row ? Number(row.avance_bloque_calc) : (Number(b.avanceNum) || 0);
                  const ejVal = row?.unidades_en_ejecucion != null ? row.unidades_en_ejecucion : (b.enEjecucion || 0);
                  const cuVal = row?.unidades_culminadas != null ? row.unidades_culminadas : (b.culminadas || 0);
                  const activa = Number(bloqueSeleccionadoCargador) === Number(b.id);
                  return `
                    <tr class="${activa ? "fm-blq-row-activa" : ""}" data-blq-row="${b.id}">
                      <td>
                        <strong>${escaparHtml(b.bloque)}</strong>
                        <small style="display:block; color:var(--texto-suave);">${escaparHtml(b.tipoUnidad)}${b.sector && b.sector !== "—" ? ` · ${escaparHtml(b.sector)}` : ""}</small>
                      </td>
                      <td><span class="badge badge-${escaparHtml(b.etiquetaClase || "GRIS")}" style="font-size:0.7rem;">${escaparHtml(b.etiqueta)}</span></td>
                      <td style="font-size:0.79rem; white-space:nowrap;">Total: <strong>${b.unidadesTotal || 0}</strong> · Ejec: ${ejVal} · Culm: <strong style="color:#15803d;">${cuVal}</strong></td>
                      <td><strong style="color:#0f2c59;">${fmtPct(avVal, 2)}</strong>${row ? `<small style="display:block; color:#15803d;">Precargado ✓</small>` : `<small style="display:block; color:var(--texto-suave);">Pendiente</small>`}</td>
                      <td style="white-space:nowrap;">
                        <button type="button" class="secundario btn-sel-edif-frentes" data-bid="${b.id}" style="padding:4px 8px; font-size:0.74rem;">Actualizar Frentes</button>
                        <button type="button" class="btn-gen-ficha-edif" data-bid="${b.id}" style="padding:4px 9px; font-size:0.74rem; background:#0f2c59; margin-left:4px;">Generar Ficha</button>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `
    : `
      <div style="margin-bottom:12px; padding:10px 12px; border-radius:9px; background:#fef9c3; border:1px solid #fde047; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-size:0.81rem;">
        <span><strong>Esta obra aún no tiene edificios o casas registrados individualmente.</strong> Registra cada edificio/casa con su propia etiqueta para generar una ficha independiente por cada uno.</span>
        ${puedeUnid ? `<button type="button" id="btnCompIrRegistrarEdif" style="background:#0f2c59; padding:5px 11px; font-size:0.76rem;">+ Registrar Edificios / Casas</button>` : `<small style="color:#854d0e;">El Ingeniero Supervisor registra los edificios/casas.</small>`}
      </div>
    `;

  cont.innerHTML = `
    ${tablaEdificiosHtml}

    <div id="boxEditorFrentesEdificio" style="padding:13px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <div>
          <strong style="font-size:0.94rem; color:var(--primario);">Actualizar Frentes de Trabajo (Siempre Precargado)</strong>
          <small style="display:block; color:var(--texto-suave);">
            Los últimos porcentajes guardados se cargan automáticamente: solo actualiza lo que avanzó esta semana y genera la ficha al instante.
          </small>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${puedeConfigurarPesos() ? `<button type="button" id="btnCompConfigPesosInline" class="secundario" style="padding:5px 10px; font-size:0.76rem; border-color:#d4a017; color:#854d0e;">⚙ Pesos / N/A</button>` : ""}
          <button type="button" id="btnCompGenerarFichaActual" style="background:#0f2c59; padding:5px 11px; font-size:0.76rem;">Generar Ficha de este Edificio</button>
          <button type="button" id="btnCompPasarASemanal" class="secundario" style="padding:5px 10px; font-size:0.76rem;">Llevar % a Avance Semanal →</button>
        </div>
      </div>

      <div class="kpis-fila" style="margin-bottom:12px;">
        <div class="kpi-box" style="border-top-color:#0f2c59;">
          <small>Avance Consolidado Obra (Fórmula)</small>
          <div><strong id="compKpiObraTotal" style="color:#0f2c59;">${consActual.tieneDesglose ? fmtPct(consActual.calculo.avanceGeneral) : "Sin carga"}</strong></div>
        </div>
        <div class="kpi-box" style="border-top-color:#15803d;">
          <small>Avance Calculado del Edificio Activo</small>
          <div><strong id="compKpiBloqueActual" style="color:#15803d;">0,00%</strong></div>
        </div>
        <div class="kpi-box" style="border-top-color:#d4a017;">
          <small>Edificios con Frentes Cargados</small>
          <div><strong>${rows.filter((r) => Number(r.bloque_id) > 0).length} / ${bloques.length || 1}</strong></div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:12px;">
        <div>
          <label for="compBloqueSelector"><strong>Edificio / Casa en Edición *</strong></label>
          <select id="compBloqueSelector" style="width:100%; font-weight:700;">
            ${opcionesBloques.map((op) => {
              const r = rows.find((x) => Number(x.bloque_id) === op.id);
              const pctTxt = r ? ` — ${fmtPct(r.avance_bloque_calc, 1)}` : " — Sin cargar";
              return `<option value="${op.id}" ${Number(bloqueSeleccionadoCargador) === op.id ? "selected" : ""}>${escaparHtml(op.nombre)}${pctTxt}</option>`;
            }).join("")}
          </select>
        </div>
        <div class="grid-2" style="gap:8px;">
          <div>
            <label for="compUnidEjecInp">Viviendas En Ejecución (Edif.)${puedeUnid ? "" : " · Solo Supervisor"}</label>
            <input id="compUnidEjecInp" type="number" min="0" value="0" style="width:100%;" ${puedeUnid ? "" : "disabled"} />
          </div>
          <div>
            <label for="compUnidCulmInp">Viviendas Culminadas (Edif.)${puedeUnid ? "" : " · Solo Supervisor"}</label>
            <input id="compUnidCulmInp" type="number" min="0" value="0" style="width:100%;" ${puedeUnid ? "" : "disabled"} />
          </div>
        </div>
      </div>

      ${puedePesos
        ? `<div style="margin-bottom:12px; padding:9px 11px; border:1px dashed #15803d; border-radius:8px; background:var(--superficie); display:flex; gap:7px; flex-wrap:wrap; align-items:center;">
            <strong style="font-size:0.76rem; color:#15803d;">+ Sumar Frente de Trabajo (Dir. General):</strong>
            <select id="compQuickExtraComp" style="padding:4px 7px; font-size:0.76rem;">
              ${COMPONENTES_CATALOGO_FVR.map((c) => `<option value="${c.clave}">${escaparHtml(c.nombre)}</option>`).join("")}
            </select>
            <input id="compQuickExtraNom" type="text" placeholder="Nombre del frente adicional (ej. Tanque / Planta / Cancha)" style="flex:1; min-width:190px; padding:4px 8px; font-size:0.76rem;" />
            <input id="compQuickExtraPeso" type="number" min="1" max="100" value="20" style="width:62px; padding:4px 6px; font-size:0.76rem;" title="Peso" />
            <button type="button" id="btnCompSumarFrenteRapido" style="background:#15803d; padding:5px 11px; font-size:0.75rem;">Sumar Frente</button>
          </div>`
        : ""}

      <div id="compInputs5Columnas" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:10px;"></div>

      <div style="margin-top:12px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
        ${puedeEd ? `<button type="button" id="btnGuardarAvanceCompBloque" style="background:#15803d; padding:9px 16px;">Guardar Avance de este Edificio</button>` : `<small style="color:var(--texto-suave);">Modo solo lectura para tu perfil.</small>`}
        <button type="button" id="btnGuardarYGenerarFicha" style="background:#0f2c59; padding:9px 16px;">${puedeEd ? "Guardar y Generar Ficha 16:9" : "Generar Ficha 16:9"}</button>
        <small id="compEstadoGuardadoTxt" style="color:var(--texto-suave);"></small>
      </div>
    </div>
  `;

  document.getElementById("btnCompConfigPesosInline")?.addEventListener("click", () => abrirModalPesosAlcance(obra, config));

  document.getElementById("btnCompIrRegistrarEdif")?.addEventListener("click", () => {
    window.FVR_APP?.abrirEditarObra?.("edificios");
  });

  document.getElementById("btnCompFichaConsolidada")?.addEventListener("click", () => {
    abrirFichaDeBloque("CONSOLIDADO");
  });

  cont.querySelectorAll(".btn-sel-edif-frentes").forEach((b) => {
    b.addEventListener("click", () => {
      const bid = Number(b.getAttribute("data-bid"));
      bloqueSeleccionadoCargador = bid;
      const sel = document.getElementById("compBloqueSelector");
      if (sel) sel.value = String(bid);
      cont.querySelectorAll("#tbodyListaEdifEnAvances tr").forEach((tr) => {
        tr.classList.toggle("fm-blq-row-activa", Number(tr.getAttribute("data-blq-row")) === bid);
      });
      cargarBloqueEnInputs();
      document.getElementById("boxEditorFrentesEdificio")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });

  cont.querySelectorAll(".btn-gen-ficha-edif").forEach((b) => {
    b.addEventListener("click", () => {
      abrirFichaDeBloque(Number(b.getAttribute("data-bid")));
    });
  });

  document.getElementById("btnCompGenerarFichaActual")?.addEventListener("click", () => {
    const bid = Number(document.getElementById("compBloqueSelector")?.value || 0);
    abrirFichaDeBloque(bid > 0 ? bid : "CONSOLIDADO");
  });

  document.getElementById("btnCompSumarFrenteRapido")?.addEventListener("click", async () => {
    const compC = document.getElementById("compQuickExtraComp")?.value || "EXTERIORES";
    const nom = document.getElementById("compQuickExtraNom")?.value.trim() || "";
    const peso = Math.max(1, Number(document.getElementById("compQuickExtraPeso")?.value) || 20);
    if (!nom) {
      alert("Escribe el nombre del frente de trabajo adicional.");
      document.getElementById("compQuickExtraNom")?.focus();
      return;
    }
    const nuevaCfg = JSON.parse(JSON.stringify(config));
    if (!Array.isArray(nuevaCfg.actividades_config._extras)) nuevaCfg.actividades_config._extras = [];
    const clave = `EXTRA_${Date.now()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    nuevaCfg.actividades_config._extras.push({ clave, compClave: compC, nombre: nom, peso });
    nuevaCfg.actividades_config[clave] = { aplica: true, peso };

    const { error } = await guardarConfigObraEnDb(obra.id, nuevaCfg);
    if (error) {
      alert("Error sumando frente de trabajo: " + error.message);
      return;
    }
    const bidAct = Number(document.getElementById("compBloqueSelector")?.value || 0);
    await renderizarCargadorComponentesEnContenedor(containerId, bidAct);
  });

  let valoresActuales = {};

  function cargarBloqueEnInputs() {
    const bid = Number(document.getElementById("compBloqueSelector")?.value || 0);
    bloqueSeleccionadoCargador = bid;
    const row = rows.find((r) => Number(r.bloque_id) === bid);
    const blqObj = opcionesBloques.find((o) => o.id === bid)?.bloqueObj || null;

    valoresActuales = { ...(row?.avances_actividades || {}) };
    const iEjec = document.getElementById("compUnidEjecInp");
    const iCulm = document.getElementById("compUnidCulmInp");
    if (iEjec) iEjec.value = row?.unidades_en_ejecucion != null ? row.unidades_en_ejecucion : (blqObj?.enEjecucion || 0);
    if (iCulm) iCulm.value = row?.unidades_culminadas != null ? row.unidades_culminadas : (blqObj?.culminadas || 0);

    const grid = document.getElementById("compInputs5Columnas");
    if (!grid) return;

    const calc = calcularAvancePonderado(valoresActuales, config);
    document.getElementById("compKpiBloqueActual").textContent = fmtPct(calc.avanceGeneral);

    grid.innerHTML = calc.componentes
      .map((c) => {
        if (!c.activo) {
          return `
            <div style="border:1px solid var(--borde); border-radius:8px; padding:8px; opacity:0.5; background:#f8fafc;">
              <strong style="font-size:0.78rem; color:${c.color};">${escaparHtml(c.nombre)}</strong>
              <div style="font-size:0.74rem; color:#64748b; margin-top:4px;">N/A (Fuera de alcance)</div>
            </div>
          `;
        }
        return `
          <div style="border:1px solid var(--borde); border-radius:8px; overflow:hidden; background:var(--superficie);">
            <div style="background:${c.color}; color:#fff; padding:6px 9px; display:flex; justify-content:space-between; font-size:0.76rem; font-weight:800;">
              <span>${escaparHtml(c.nombre)}</span>
              <span data-lbl-comp="${c.clave}">${fmtPct(c.avancePct, 1)}</span>
            </div>
            <div style="padding:7px 9px; display:flex; flex-direction:column; gap:6px;">
              ${c.actividades
                .filter((a) => a.aplica)
                .map(
                  (a) => `
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; font-size:0.76rem;">
                    <label style="margin:0; font-weight:600; flex:1;">${escaparHtml(a.nombre)}${a.esExtra ? " ★" : ""}</label>
                    <input type="number" min="0" max="100" step="1" class="inp-pct-act-blq" data-act="${a.clave}" value="${Math.round(a.pct)}" ${puedeEd ? "" : "disabled"} style="width:66px; padding:3px 6px; font-size:0.78rem; text-align:right;" />
                    <span style="font-size:0.7rem; color:#64748b;">%</span>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        `;
      })
      .join("");

    grid.querySelectorAll(".inp-pct-act-blq").forEach((inp) => {
      inp.addEventListener("input", () => {
        const k = inp.getAttribute("data-act");
        valoresActuales[k] = Math.min(100, Math.max(0, Number(inp.value) || 0));
        const live = calcularAvancePonderado(valoresActuales, config);
        document.getElementById("compKpiBloqueActual").textContent = fmtPct(live.avanceGeneral);
        for (const comp of live.componentes) {
          const lbl = grid.querySelector(`[data-lbl-comp="${comp.clave}"]`);
          if (lbl && comp.activo) lbl.textContent = fmtPct(comp.avancePct, 1);
        }
      });
    });
  }

  document.getElementById("compBloqueSelector")?.addEventListener("change", () => {
    cargarBloqueEnInputs();
    cont.querySelectorAll("#tbodyListaEdifEnAvances tr").forEach((tr) => {
      tr.classList.toggle("fm-blq-row-activa", Number(tr.getAttribute("data-blq-row")) === Number(bloqueSeleccionadoCargador));
    });
  });
  cargarBloqueEnInputs();

  async function guardarBloqueActual({ abrirFichaDespues = false } = {}) {
    const bid = Number(document.getElementById("compBloqueSelector")?.value || 0);
    if (!puedeEd) {
      if (abrirFichaDespues) abrirFichaDeBloque(bid > 0 ? bid : "CONSOLIDADO");
      return;
    }

    const auth = obtenerAuth();
    const blqEntry = opcionesBloques.find((o) => o.id === bid);
    const live = calcularAvancePonderado(valoresActuales, config);
    const compMap = {};
    live.componentes.forEach((c) => {
      if (c.activo) compMap[c.clave] = c.avancePct;
    });

    const prevRow = rows.find((r) => Number(r.bloque_id) === bid);
    const unidEjec = puedeUnid
      ? Math.max(0, Number(document.getElementById("compUnidEjecInp")?.value) || 0)
      : (prevRow?.unidades_en_ejecucion ?? blqEntry?.bloqueObj?.enEjecucion ?? null);
    const unidCulm = puedeUnid
      ? Math.max(0, Number(document.getElementById("compUnidCulmInp")?.value) || 0)
      : (prevRow?.unidades_culminadas ?? blqEntry?.bloqueObj?.culminadas ?? null);

    const btn = document.getElementById("btnGuardarAvanceCompBloque");
    const btn2 = document.getElementById("btnGuardarYGenerarFicha");
    if (btn) btn.disabled = true;
    if (btn2) btn2.disabled = true;

    const payload = {
      obra_id: Number(obra.id),
      bloque_id: bid,
      bloque_nombre: blqEntry?.bloqueObj?.bloque || "Obra General",
      avances_actividades: valoresActuales,
      avance_componentes_calc: compMap,
      avance_bloque_calc: live.avanceGeneral,
      unidades_en_ejecucion: unidEjec,
      unidades_culminadas: unidCulm,
      updated_by: auth.sesion?.user?.id || null,
      updated_by_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      updated_by_rol: auth.rolEfectivo,
      updated_at: new Date().toISOString()
    };

    const { error } = await supabase
      .from("obras_avance_componentes_bloques")
      .upsert(payload, { onConflict: "obra_id,bloque_id" });

    if (error) {
      if (btn) btn.disabled = false;
      if (btn2) btn2.disabled = false;
      alert("Error guardando avance por componentes (verifica haber ejecutado sql-ficha-maestra-psicosocial.sql): " + error.message);
      return;
    }

    if (bid > 0) {
      const updBlq = { avance_fisico_bloque: `${live.avanceGeneral.toFixed(2).replace(".", ",")}%` };
      if (puedeUnid) {
        updBlq.unidades_en_ejecucion = unidEjec;
        updBlq.unidades_culminadas = unidCulm;
      }
      await supabase
        .from("seguimiento_edificaciones_bloques")
        .update(updBlq)
        .eq("id", bid);
    }

    if (btn) btn.disabled = false;
    if (btn2) btn2.disabled = false;
    const msgEl = document.getElementById("compEstadoGuardadoTxt");
    if (msgEl) msgEl.textContent = `✓ Guardado (${fmtPct(live.avanceGeneral)}).`;

    await cargarDatosFichaMaestraParaObra(obra.id, true);
    await window.FVR_APP?.recargarDatos?.();

    if (abrirFichaDespues) {
      await abrirFichaDeBloque(bid > 0 ? bid : "CONSOLIDADO");
    } else {
      await renderizarCargadorComponentesEnContenedor(containerId, bid);
      await renderizarFichaMaestra(window.FVR_APP?.obtenerEstado?.()?.obraActual, { forzarRecarga: true });
    }
  }

  document.getElementById("btnGuardarAvanceCompBloque")?.addEventListener("click", () => guardarBloqueActual({ abrirFichaDespues: false }));
  document.getElementById("btnGuardarYGenerarFicha")?.addEventListener("click", () => guardarBloqueActual({ abrirFichaDespues: true }));

  document.getElementById("btnCompPasarASemanal")?.addEventListener("click", async () => {
    const fresh = await cargarDatosFichaMaestraParaObra(obra.id, false);
    const cons = consolidarAvancesObra(obra, fresh.rows, fresh.config);
    if (!cons.tieneDesglose) {
      alert("Guarda primero el avance de al menos un edificio/bloque para calcular el porcentaje consolidado.");
      return;
    }
    const resumenComps = cons.calculo.componentes
      .filter((c) => c.activo)
      .map((c) => `${c.nombre}: ${fmtPct(c.avancePct, 1)}`)
      .join(" | ");

    document.getElementById("tabAvCargar")?.click();
    const inpPct = document.getElementById("avPorcentajeInput");
    const inpDesc = document.getElementById("avDescripcionInput");
    if (inpPct) inpPct.value = String(cons.calculo.avanceGeneral);
    if (inpDesc && !inpDesc.value.trim()) {
      inpDesc.value = `Corte semanal consolidado por componentes (${cons.rowsUsadas.length} frente/edificio): ${resumenComps}.`;
    }
    inpPct?.focus();
  });
}

async function abrirFichaDeBloque(bloqueId = "CONSOLIDADO") {
  bloqueVistaFicha = bloqueId === "CONSOLIDADO" || !bloqueId ? "CONSOLIDADO" : String(bloqueId);
  window.FVR_APP?.mostrarVista?.("ejecutiva");
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  await renderizarFichaMaestra(obra, { forzarRecarga: true });
  document.getElementById("fichaEjecutiva")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function abrirCargadorDeBloque(bloqueId = null) {
  const panelAv = document.getElementById("panelAvancesSemanales");
  const btnAv = document.getElementById("btnToggleAvancesSemanales");
  if (panelAv && panelAv.classList.contains("oculto") && btnAv) {
    btnAv.click();
  }
  setTimeout(() => {
    document.getElementById("tabAvComponentes")?.click();
    renderizarCargadorComponentesEnContenedor("vistaAvComponentesCont", bloqueId);
  }, 120);
}

async function abrirFichaObraEnteAdscrito(obraAdaptada) {
  if (!obraAdaptada) return;
  bloqueVistaFicha = "CONSOLIDADO";
  document.getElementById("fichaEjecutiva")?.classList.remove("oculto");
  await renderizarFichaMaestra(obraAdaptada, { forzarRecarga: false });
  document.getElementById("fichaEjecutiva")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

window.FVR_FICHA_MAESTRA = {
  renderizar: renderizarFichaMaestra,
  abrirFichaObraEnteAdscrito,
  renderizarCargadorComponentes: renderizarCargadorComponentesEnContenedor,
  refrescarCargadorComponentes: () => renderizarCargadorComponentesEnContenedor("vistaAvComponentesCont", bloqueSeleccionadoCargador),
  abrirFichaDeBloque,
  abrirCargadorDeBloque,
  abrirConfigPesos: async () => {
    const o = window.FVR_APP?.obtenerEstado?.()?.obraActual;
    if (!o) return;
    const { config } = await cargarDatosFichaMaestraParaObra(o.id, false);
    abrirModalPesosAlcance(o, config);
  }
};

function iniciarFichaMaestra() {
  inyectarEstilosFichaMaestra();
  asegurarContenedorFichaMaestra();

  window.addEventListener("fvr:obra-seleccionada", (e) => {
    bloqueVistaFicha = "CONSOLIDADO";
    bloqueSeleccionadoCargador = null;
    const o = e.detail?.obraActual || null;
    renderizarFichaMaestra(o, { forzarRecarga: false });
  });

  window.addEventListener("fvr:cambiar-vista", (e) => {
    if (e.detail?.vista === "ejecutiva") {
      setTimeout(() => {
        renderizarFichaMaestra(null, { forzarRecarga: false });
      }, 60);
    }
  });

  window.addEventListener("fvr:datos-cargados", () => {
    const o = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    if (o) renderizarFichaMaestra(o, { forzarRecarga: true });
  });

  window.addEventListener("fvr:ficha-fotos-actualizada", (e) => {
    const det = e.detail || {};
    const o = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    if (o && Number(o.id) === Number(det.obraId) && det.tipoFicha === "EJECUTIVA") {
      renderizarFichaMaestra(o, { forzarRecarga: true });
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarFichaMaestra);
} else {
  iniciarFichaMaestra();
}
