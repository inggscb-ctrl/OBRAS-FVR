// mod-ficha-maestra.js — Ficha Maestra Ejecutiva 16:9 (Plan Venezuela Renace)
// + Fórmula Estadística Jerárquica por Alcance (5 Componentes × 25 Actividades, N/A vs 0%, Pesos Personalizables por Obra)
// + Carga de Avance por Componentes por Edificio/Bloque Individual + Mini-Mapa GPS + Toggles de Impresión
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
  gps: true,
  fotos: true,
  impacto: true,
  mostrarNA: false
};

const MESES_CORTOS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

let togglesFicha = leerTogglesGuardados();
let configObraCache = new Map(); // obraId -> config
let avancesBloquesObraCache = new Map(); // obraId -> array of rows
let bloqueVistaFicha = "CONSOLIDADO"; // "CONSOLIDADO" | String(bloqueId)
let miniMapaInst = null;
let miniMapaPin = null;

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
  return [
    "SUPER_ADMIN", "PRESIDENCIA", "DIRECTOR_GENERAL",
    "DIRECTORA_CONTRATACIONES", "DIRECTOR_ESTADAL",
    "INGENIERO_SUPERVISOR", "INSPECCION"
  ].includes(rol);
}

function puedeCargarComponentes(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return [
    "SUPER_ADMIN", "PRESIDENCIA", "DIRECTOR_GENERAL",
    "DIRECTOR_ESTADAL", "INGENIERO_SUPERVISOR",
    "INSPECCION", "CONTRATISTA"
  ].includes(rol);
}

export function construirConfigDefecto(plantillaClave = "REHABILITACION_INTEGRAL") {
  const pl = PLANTILLAS_PESOS_FVR[plantillaClave] || PLANTILLAS_PESOS_FVR.REHABILITACION_INTEGRAL;
  const pesos_componentes = { ...pl.pesos };
  const actividades_config = {};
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
  }
  return {
    plantilla: raw.plantilla || "REHABILITACION_INTEGRAL",
    pesos_componentes: pesos,
    actividades_config: acts,
    nota_alcance: raw.nota_alcance || ""
  };
}

// ==============================================================================
// FÓRMULA ESTADÍSTICA JERÁRQUICA CON RENORMALIZACIÓN AUTOMÁTICA (N/A vs 0%)
// ==============================================================================
export function calcularAvancePonderado(avancesActividades = {}, configRaw = null) {
  const cfg = normalizarConfigObra(configRaw);
  const resultadosComp = [];
  let sumaPesosCompActivos = 0;

  for (const comp of COMPONENTES_CATALOGO_FVR) {
    const pesoCompBase = Number(cfg.pesos_componentes[comp.clave]) || 0;
    let sumaPesosAct = 0;
    let sumaPondAct = 0;
    const detalleActs = [];

    for (const act of comp.actividades) {
      const cAct = cfg.actividades_config[act.clave] || { aplica: true, peso: act.peso };
      const aplica = cAct.aplica !== false && Number(cAct.peso) > 0;
      const valRaw = avancesActividades?.[act.clave];
      const pct = Number.isFinite(Number(valRaw)) ? Math.min(100, Math.max(0, Number(valRaw))) : 0;

      detalleActs.push({
        clave: act.clave,
        nombre: act.nombre,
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

// Consolida los registros de avance por edificio/bloque ponderados por unidades a intervenir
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

  // Si existen registros de edificios específicos (bloque_id > 0), usarlos; si no, usar bloque_id === 0 (Obra General)
  const reales = rowsBloques.filter((r) => Number(r.bloque_id) > 0);
  const rowsUsadas = reales.length > 0 ? reales : rowsBloques;

  // Calcular peso por edificio/bloque: unidades a intervenir (si tiene) o peso 1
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
    for (const act of comp.actividades) {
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

function inyectarEstilosFichaMaestra() {
  if (document.getElementById("estilosFichaMaestraFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosFichaMaestraFVR";
  st.textContent = `
    #fichaEjecutiva.ficha-maestra-activa {
      display: block !important;
      padding: 0 !important;
      overflow: hidden;
      border: 1px solid #cbd5e1;
      background: #ffffff;
    }
    .fm-toolbar {
      padding: 10px 14px;
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 0.78rem;
    }
    .fm-toggles-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .fm-toggle-pill {
      display: inline-flex !important;
      align-items: center;
      gap: 5px;
      padding: 4px 8px;
      border-radius: 999px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      font-size: 0.74rem !important;
      font-weight: 700 !important;
      color: #0f2c59 !important;
      cursor: pointer;
      margin: 0 !important;
    }
    .fm-toggle-pill input { width: 14px; height: 14px; margin: 0; }

    /* LAYOUT 16:9 PLAN VENEZUELA RENACE */
    .fm-lamina {
      display: grid;
      grid-template-columns: 270px 1fr;
      min-height: 580px;
      background: #f8fafc;
      color: #0f172a;
      font-family: inherit;
    }

    .fm-sidebar {
      background: linear-gradient(180deg, #0b2247 0%, #102d5c 62%, #071731 100%);
      color: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border-right: 3px solid #d4a017;
    }

    .fm-side-top {
      padding: 12px 14px 10px;
      border-bottom: 2px solid #eab308;
    }
    .fm-side-estado {
      font-size: 0.92rem;
      font-weight: 900;
      letter-spacing: 0.5px;
      color: #ffffff;
      text-transform: uppercase;
    }
    .fm-side-sub {
      font-size: 0.72rem;
      color: #fde68a;
      font-weight: 700;
      letter-spacing: 0.6px;
    }

    .fm-fachada-box {
      position: relative;
      height: 225px;
      background: #0f172a;
      overflow: hidden;
      border-bottom: 2px solid rgba(255,255,255,0.18);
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
      left: 8px;
      bottom: 8px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.66rem;
      font-weight: 800;
      background: rgba(9, 29, 60, 0.85);
      color: #fde68a;
      border: 1px solid rgba(250, 204, 21, 0.5);
    }

    .fm-avance-box {
      padding: 14px 14px 10px;
      text-align: center;
    }
    .fm-avance-lbl {
      font-size: 0.78rem;
      font-weight: 800;
      letter-spacing: 0.8px;
      color: #e2e8f0;
    }
    .fm-avance-num {
      font-size: 2.65rem;
      font-weight: 900;
      line-height: 1.05;
      color: #ffffff;
      margin: 4px 0 6px;
      font-variant-numeric: tabular-nums;
    }
    .fm-avance-bar {
      height: 12px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.22);
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.35);
    }
    .fm-avance-fill {
      height: 100%;
      background: linear-gradient(90deg, #38bdf8 0%, #22d3ee 100%);
    }
    .fm-avance-sub {
      margin-top: 5px;
      font-size: 0.73rem;
      letter-spacing: 0.8px;
      color: #cbd5e1;
      font-weight: 700;
    }

    .fm-gps-box {
      margin: 0 12px 10px;
      border-radius: 9px;
      overflow: hidden;
      border: 1.5px solid rgba(250, 204, 21, 0.55);
      background: #0f172a;
    }
    .fm-gps-hdr {
      padding: 4px 8px;
      font-size: 0.67rem;
      font-weight: 800;
      color: #fde68a;
      background: rgba(7, 23, 49, 0.92);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    #fmMiniMapa {
      width: 100%;
      height: 112px;
      z-index: 1;
    }

    .fm-side-foot {
      padding: 8px 14px 12px;
      text-align: center;
      font-style: italic;
      font-size: 0.88rem;
      color: #fde68a;
      font-weight: 700;
      border-top: 1px solid rgba(255, 255, 255, 0.14);
    }

    /* DERECHA */
    .fm-main {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
    }

    .fm-header-top {
      background: linear-gradient(120deg, #0b2247 0%, #153c78 72%, #1d4e96 100%);
      color: #ffffff;
      padding: 12px 16px 10px;
      border-bottom: 3px solid #d4a017;
    }
    .fm-header-brand {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .fm-header-brand h1 {
      margin: 0;
      font-size: 1.48rem;
      font-weight: 900;
      letter-spacing: 1px;
      color: #ffffff;
      line-height: 1.1;
    }
    .fm-header-brand small {
      display: block;
      font-size: 0.74rem;
      letter-spacing: 0.8px;
      color: #dbeafe;
      margin-top: 2px;
      text-transform: uppercase;
    }

    .fm-meta-strip {
      margin-top: 9px;
      padding-top: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.2);
      display: grid;
      grid-template-columns: 1.45fr 1fr auto;
      gap: 10px;
      align-items: center;
    }

    .fm-obra-ident {
      font-size: 0.8rem;
      line-height: 1.3;
    }
    .fm-obra-ident strong {
      display: block;
      font-size: 0.94rem;
      color: #ffffff;
    }
    .fm-actores-strip {
      font-size: 0.75rem;
      line-height: 1.38;
      color: #e2e8f0;
      border-left: 1px solid rgba(255, 255, 255, 0.25);
      padding-left: 10px;
    }
    .fm-fechas-strip {
      display: flex;
      gap: 10px;
      align-items: center;
      border-left: 1px solid rgba(255, 255, 255, 0.25);
      padding-left: 10px;
    }
    .fm-fecha-box {
      text-align: center;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(250, 204, 21, 0.45);
      border-radius: 7px;
      padding: 4px 9px;
      min-width: 88px;
    }
    .fm-fecha-box small {
      display: block;
      font-size: 0.62rem;
      color: #fde68a;
      text-transform: uppercase;
      font-weight: 700;
    }
    .fm-fecha-box strong {
      font-size: 0.86rem;
      color: #ffffff;
      letter-spacing: 0.4px;
    }

    /* 4 TARJETAS DE METAS */
    .fm-metas-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      padding: 10px 14px 8px;
      background: #ffffff;
    }
    .fm-meta-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-bottom: 4px solid #0f2c59;
      border-radius: 9px;
      padding: 7px 10px;
      text-align: center;
    }
    .fm-meta-card small {
      display: block;
      font-size: 0.65rem;
      font-weight: 800;
      color: #334155;
      text-transform: uppercase;
      line-height: 1.15;
    }
    .fm-meta-card strong {
      display: block;
      font-size: 1.48rem;
      font-weight: 900;
      color: #0f172a;
      line-height: 1.15;
      margin-top: 2px;
      font-variant-numeric: tabular-nums;
    }
    .fm-meta-card span {
      display: block;
      font-size: 0.64rem;
      color: #64748b;
      margin-top: 1px;
    }

    /* 5 COMPONENTES */
    .fm-comp-banner {
      background: #0f2c59;
      color: #ffffff;
      padding: 5px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.78rem;
      font-weight: 800;
      letter-spacing: 0.6px;
    }
    .fm-comp-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
      padding: 8px 14px 10px;
      background: #f1f5f9;
    }
    .fm-comp-col {
      background: #ffffff;
      border: 1px solid #dbe3ee;
      border-radius: 7px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .fm-comp-col.inactivo {
      opacity: 0.45;
    }
    .fm-comp-hdr {
      color: #ffffff;
      padding: 5px 7px;
      font-size: 0.68rem;
      font-weight: 900;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4px;
    }
    .fm-comp-body {
      padding: 6px 7px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      flex: 1;
    }
    .fm-act-row {
      display: grid;
      grid-template-columns: 1fr auto 42px;
      gap: 4px;
      align-items: center;
      font-size: 0.67rem;
    }
    .fm-act-row.na {
      opacity: 0.42;
    }
    .fm-act-nom {
      font-weight: 700;
      color: #1e293b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fm-act-pct {
      font-weight: 800;
      color: #0f172a;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .fm-act-track {
      height: 7px;
      border-radius: 999px;
      background: #e2e8f0;
      overflow: hidden;
    }
    .fm-act-fill {
      height: 100%;
      border-radius: 999px;
    }
    .fm-comp-aporte {
      font-size: 0.61rem;
      color: #475569;
      padding: 3px 7px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
    }

    /* GALERÍA 4 FOTOS */
    .fm-fotos-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      padding: 8px 14px;
      background: #ffffff;
    }
    .fm-foto-item {
      position: relative;
      height: 122px;
      border-radius: 7px;
      overflow: hidden;
      background: #e2e8f0;
      border: 1px solid #cbd5e1;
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
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 0.58rem;
      font-weight: 800;
      color: #fff;
      background: rgba(15, 44, 89, 0.85);
    }

    /* PIE IMPACTO + LOGO */
    .fm-impacto-bar {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr auto;
      gap: 10px;
      align-items: center;
      padding: 10px 16px;
      background: linear-gradient(90deg, #e2e8f0 0%, #f1f5f9 62%, #0b2247 62%, #0b2247 100%);
      border-top: 2px solid #cbd5e1;
    }
    .fm-imp-dato {
      text-align: center;
    }
    .fm-imp-dato small {
      display: block;
      font-size: 0.64rem;
      font-weight: 800;
      color: #334155;
      text-transform: uppercase;
    }
    .fm-imp-dato strong {
      font-size: 1.42rem;
      font-weight: 900;
      color: #0f2c59;
      font-variant-numeric: tabular-nums;
    }
    .fm-brand-logo-box {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      padding-left: 14px;
      color: #ffffff;
    }
    .fm-brand-logo-box img {
      height: 44px;
      width: auto;
      object-fit: contain;
    }

    /* MODAL CONFIGURACIÓN DE PESOS */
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
      max-width: 920px;
      max-height: 92vh;
      overflow-y: auto;
      background: var(--superficie, #ffffff);
      color: var(--texto, #0f172a);
      border-radius: 14px;
      border-top: 5px solid #d4a017;
      padding: 18px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }

    @media (max-width: 1080px) {
      .fm-lamina { grid-template-columns: 1fr; }
      .fm-comp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .fm-meta-strip { grid-template-columns: 1fr; }
      .fm-actores-strip, .fm-fechas-strip { border-left: none; padding-left: 0; }
      .fm-impacto-bar { grid-template-columns: repeat(2, 1fr); background: #f1f5f9; }
      .fm-brand-logo-box { background: #0b2247; padding: 8px 12px; border-radius: 8px; justify-content: center; }
    }
    @media (max-width: 640px) {
      .fm-metas-4 { grid-template-columns: repeat(2, 1fr); }
      .fm-comp-grid { grid-template-columns: 1fr; }
      .fm-fotos-grid { grid-template-columns: repeat(2, 1fr); }
    }

    @media print {
      body.imprimiendo-ficha-maestra * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body.imprimiendo-ficha-maestra .topbar,
      body.imprimiendo-ficha-maestra .barra-simulador-fvr,
      body.imprimiendo-ficha-maestra .controles-barra,
      body.imprimiendo-ficha-maestra #seccionMapa,
      body.imprimiendo-ficha-maestra #panelResumenMapaInicio,
      body.imprimiendo-ficha-maestra #fichaTecnica,
      body.imprimiendo-ficha-maestra #contenedorModulosExtra,
      body.imprimiendo-ficha-maestra #panelLogPublicoObra,
      body.imprimiendo-ficha-maestra #bannerReporteEspecialObra,
      body.imprimiendo-ficha-maestra #avisoAlcanceRol,
      body.imprimiendo-ficha-maestra #btnSoporteFlotanteFVR,
      body.imprimiendo-ficha-maestra #modalSoporteFVR,
      body.imprimiendo-ficha-maestra .no-print-ficha {
        display: none !important;
      }
      body.imprimiendo-ficha-maestra main.contenedor {
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-ficha-maestra #fichaEjecutiva {
        display: block !important;
        border: none !important;
        box-shadow: none !important;
        margin: 0 !important;
      }
      body.imprimiendo-ficha-maestra .fm-lamina {
        grid-template-columns: 250px 1fr !important;
      }
      body.imprimiendo-ficha-maestra .fm-comp-grid {
        grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-ficha-maestra .fm-metas-4 {
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-ficha-maestra .fm-fotos-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      }
    }
  `;
  document.head.appendChild(st);
}

function determinarTarjetasMetas(obra, bloqueSelObj = null, rowBloque = null) {
  // Si se está viendo un edificio/bloque individual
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
      { titulo: esCasa ? "TOTAL CASAS (FRENTE)" : "EDIF. / APARTAMENTOS", valor: esCasa ? fmtNum(total) : `01 / ${fmtNum(total)}`, sub: sinInt > 0 ? `A intervenir: ${fmtNum(aIntervenir)}` : bloqueSelObj.bloque, color: "#0f2c59" },
      { titulo: `${plural} POR INTERVENIR`, valor: fmtNum(porInt), sub: "Pendientes de inicio", color: "#0284c7" },
      { titulo: `${plural} EN EJECUCIÓN`, valor: fmtNum(enEjec), sub: "Trabajos en curso", color: "#eab308" },
      { titulo: `${plural} CULMINADOS`, valor: fmtNum(culm), sub: entr > 0 ? `Entregados: ${fmtNum(entr)}` : "100% terminados", color: "#16a34a" }
    ];
  }

  // Vista Consolidada de la Obra completa
  const m = obra?.metricas || {};
  const v = m.viviendas || {};
  const edifs = Math.max(0, Number(m.edificios) || (obra?.bloques?.length || 0));
  const aptos = Math.max(0, Number(m.apartamentos) || Number(v.aptosEnBloques) || 0);
  const casas = Math.max(0, Number(m.casas) || Number(v.casasEnBloques) || 0);
  const totalUnid = aptos + casas;

  // Caso No Residencial (0 viviendas)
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

  // Regla exacta del usuario:
  // Solo Apartamentos -> TOTAL EDIF. / APARTAMENTOS + APARTAMENTOS ...
  // Solo Casas -> TOTAL CASAS + CASAS ...
  // Ambas (Casas + Apartamentos) -> TOTAL VIVIENDAS + VIVIENDAS ...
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

  // Ocultar hijos legados sin eliminarlos (para no romper selectores de app.js u otros módulos)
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
    miniMapaPin = null;
  }

  const latN = Number(lat);
  const lngN = Number(lng);
  if (!Number.isFinite(latN) || !Number.isFinite(lngN)) return;

  miniMapaInst = L.map("fmMiniMapa", {
    zoomControl: false,
    attributionControl: false,
    dragging: true,
    scrollWheelZoom: false
  }).setView([latN, lngN], esExacta ? 15 : 10);

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18
  }).addTo(miniMapaInst);

  miniMapaPin = L.circleMarker([latN, lngN], {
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
    st.textContent = "@media print { @page { size: landscape; margin: 6mm; } }";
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
    root.innerHTML = `<div style="padding:20px; text-align:center; color:var(--texto-suave);">Selecciona una obra en el desplegable superior o en el mapa para visualizar la <strong>Ficha Maestra FVR</strong>.</div>`;
    return;
  }

  const { config, rows } = await cargarDatosFichaMaestraParaObra(o.id, forzarRecarga);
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

  // Avance principal: si hay desglose de componentes cargado usa la fórmula exacta; si no, el avance oficial de la obra/bloque
  const avanceMostrado = tieneDesglose
    ? calcData.avanceGeneral
    : bloqueSelObj
    ? (Number(bloqueSelObj.avanceNum) || 0)
    : (Number(o.metricas?.avanceNum) || 0);

  // Fecha límite de culminación: prioridad Fecha de Entrega Institucional (fecha límite), sino Fecha de Culminación Contractual
  const fechaInicioTxt = fmtFechaLamina(o.cronograma?.inicio);
  const fechaLimiteRaw =
    o.cronograma?.entrega && o.cronograma.entrega !== "Por definir" && o.cronograma.entrega !== "—"
      ? o.cronograma.entrega
      : o.cronograma?.culminacion;
  const fechaCulmTxt = fmtFechaLamina(fechaLimiteRaw);

  const estadoNombre = VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(o.ubicacion?.estado)] || o.ubicacion?.estado || "VENEZUELA";
  const tarjetasMetas = determinarTarjetasMetas(o, bloqueSelObj, rowBloqueSel);

  // Foto de fachada (fotoPrincipal) y 4 fotos de avance
  const urlFachada = esUrlFotoValida(o.fotoPrincipal) ? o.fotoPrincipal : (o.galeriaFotos?.[0]?.url || "");
  const fotosAvance = (o.galeriaFotos || [])
    .filter((f) => esUrlFotoValida(f.url) && f.url !== urlFachada)
    .slice(0, 4);
  if (fotosAvance.length === 0 && esUrlFotoValida(urlFachada)) {
    // Si solo existe 1 foto en la obra, no duplicar en galería
  }

  // GPS (bloque individual si tiene GPS propio, si no obra)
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
    actoresLineas.push(`<div><strong>Contratista:</strong> ${escaparHtml(o.actores?.contratista || "Por asignar")}</div>`);
  }
  if (togglesFicha.inspeccion) {
    actoresLineas.push(`<div><strong>Inspección:</strong> ${escaparHtml(o.actores?.inspectora || "Sin asignar")}</div>`);
  }
  if (togglesFicha.supervisor) {
    actoresLineas.push(`<div><strong>Ing. Supervisor:</strong> ${escaparHtml(o.actores?.ingenieroSupervisor || "Por asignar")}</div>`);
  }

  const compsParaMostrar = togglesFicha.mostrarNA
    ? calcData.componentes
    : calcData.componentes.filter((c) => c.activo);

  const colsCss = `repeat(${Math.max(1, Math.min(5, compsParaMostrar.length))}, minmax(0, 1fr))`;

  root.innerHTML = `
    <!-- BARRA DE CONTROL Y TOGGLES DE IMPRESIÓN (NO SE IMPRIME) -->
    <div class="fm-toolbar no-print-ficha">
      <div class="fm-toggles-wrap">
        <strong style="color:#0f2c59; font-size:0.76rem;">Mostrar / Imprimir:</strong>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="contratista" ${togglesFicha.contratista ? "checked" : ""} />Contratista</label>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="inspeccion" ${togglesFicha.inspeccion ? "checked" : ""} />Inspección</label>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="supervisor" ${togglesFicha.supervisor ? "checked" : ""} />Supervisor</label>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="etiqueta" ${togglesFicha.etiqueta ? "checked" : ""} />Etiqueta</label>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="gps" ${togglesFicha.gps ? "checked" : ""} />Mapa GPS</label>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="fotos" ${togglesFicha.fotos ? "checked" : ""} />Fotos</label>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="impacto" ${togglesFicha.impacto ? "checked" : ""} />Impacto</label>
        <label class="fm-toggle-pill"><input type="checkbox" data-fm-tog="mostrarNA" ${togglesFicha.mostrarNA ? "checked" : ""} />Ver N/A</label>
      </div>

      <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
        ${bloquesObra.length > 0
          ? `<select id="fmSelBloqueVista" style="padding:5px 8px; font-size:0.76rem; font-weight:700;">
              <option value="CONSOLIDADO" ${bloqueVistaFicha === "CONSOLIDADO" ? "selected" : ""}>Vista: Obra Consolidada (${bloquesObra.length} edif./bloques)</option>
              ${bloquesObra.map((b) => `<option value="${b.id}" ${String(bloqueVistaFicha) === String(b.id) ? "selected" : ""}>Solo: ${escaparHtml(b.bloque)} (${escaparHtml(b.tipoUnidad)})</option>`).join("")}
            </select>`
          : ""}
        ${puedeCargarComponentes() ? `<button type="button" id="btnFmIrCargarComp" style="background:#15803d; padding:5px 10px; font-size:0.75rem;">Cargar Avance por Edificio</button>` : ""}
        ${puedeConfigurarPesos() ? `<button type="button" id="btnFmAbrirPesos" class="secundario" style="padding:5px 10px; font-size:0.75rem; border-color:#d4a017; color:#854d0e;">⚙ Pesos y Alcance (N/A)</button>` : ""}
        <button type="button" id="btnFmImprimir" style="background:#0f2c59; padding:5px 11px; font-size:0.76rem;">Imprimir / PDF 16:9</button>
      </div>
    </div>

    <!-- LÁMINA EJECUTIVA 16:9 PLAN VENEZUELA RENACE -->
    <div class="fm-lamina">
      <!-- COLUMNA IZQUIERDA -->
      <aside class="fm-sidebar">
        <div>
          <div class="fm-side-top">
            <div class="fm-side-estado">${escaparHtml(estadoNombre)}</div>
            <div class="fm-side-sub">SE CONSTRUYE HOY · ${escaparHtml(o.codigo)}</div>
          </div>

          <div class="fm-fachada-box">
            ${urlFachada
              ? `<img src="${escaparHtml(urlFachada)}" alt="Fotografía de Fachada — ${escaparHtml(o.nombre)}" class="fm-img-zoom" />
                 <span class="fm-fachada-tag">FACHADA</span>`
              : `<div style="height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:14px; text-align:center; color:#94a3b8; font-size:0.76rem;">
                   <strong style="color:#fde68a; margin-bottom:4px;">FOTOGRAFÍA DE FACHADA</strong>
                   <span>Marca una foto como "Fachada (Principal)" en Evidencias Fotográficas</span>
                 </div>`}
          </div>

          <div class="fm-avance-box">
            <div class="fm-avance-lbl">AVANCE GENERAL</div>
            <div class="fm-avance-num">${fmtPct(avanceMostrado)}</div>
            <div class="fm-avance-bar">
              <div class="fm-avance-fill" style="width:${Math.min(100, Math.max(0, avanceMostrado)).toFixed(2)}%;"></div>
            </div>
            <div class="fm-avance-sub">DE EJECUCIÓN${tieneDesglose ? " · PONDERADO" : ""}</div>
            ${deltaHtml}
            ${togglesFicha.etiqueta
              ? `<div style="margin-top:8px;"><span class="badge badge-${escaparHtml(o.etiquetaClase || "GRIS")}" style="font-size:0.68rem;">${escaparHtml(o.etiqueta)}</span></div>`
              : ""}
          </div>
        </div>

        <div>
          ${togglesFicha.gps
            ? `<div class="fm-gps-box">
                <div class="fm-gps-hdr">
                  <span>📍 UBICACIÓN GPS</span>
                  <span>${esGpsExacto ? `${Number(latMapa).toFixed(4)}, ${Number(lngMapa).toFixed(4)}` : "Ref. Estadal"}</span>
                </div>
                <div id="fmMiniMapa"></div>
              </div>`
            : ""}
          <div class="fm-side-foot">Obras que Transforman Vidas</div>
        </div>
      </aside>

      <!-- CUERPO DERECHO -->
      <div class="fm-main">
        <div>
          <header class="fm-header-top">
            <div class="fm-header-brand">
              <div>
                <h1>PLAN VENEZUELA RENACE</h1>
                <small>RECONSTRUCCIÓN Y DESARROLLO DE ${escaparHtml(estadoNombre)}</small>
              </div>
              <div style="text-align:right; font-size:0.69rem; color:#fde68a; font-weight:700; line-height:1.25;">
                INFRAESTRUCTURA · COMUNIDADES<br/>BIENESTAR · PROGRESO
              </div>
            </div>

            <div class="fm-meta-strip">
              <div class="fm-obra-ident">
                <strong>${escaparHtml(o.nombre)}${bloqueSelObj ? ` · ${escaparHtml(bloqueSelObj.bloque)}` : ""}</strong>
                <span style="color:#dbeafe;">${escaparHtml(o.ubicacion?.municipioParroquia || "—")}${o.ubicacion?.referencia && o.ubicacion.referencia !== "—" ? ` · ${escaparHtml(o.ubicacion.referencia)}` : ""}</span>
              </div>

              ${actoresLineas.length
                ? `<div class="fm-actores-strip">${actoresLineas.join("")}</div>`
                : `<div></div>`}

              <div class="fm-fechas-strip">
                <div class="fm-fecha-box">
                  <small>Fecha de inicio</small>
                  <strong>${escaparHtml(fechaInicioTxt)}</strong>
                </div>
                <div class="fm-fecha-box">
                  <small>Fecha de culminación</small>
                  <strong>${escaparHtml(fechaCulmTxt)}</strong>
                </div>
              </div>
            </div>
          </header>

          <!-- 4 TARJETAS DE METAS INTELIGENTES -->
          <div class="fm-metas-4">
            ${tarjetasMetas
              .map(
                (t) => `
                <div class="fm-meta-card" style="border-bottom-color:${t.color};">
                  <small>${escaparHtml(t.titulo)}</small>
                  <strong>${escaparHtml(t.valor)}</strong>
                  <span>${escaparHtml(t.sub)}</span>
                </div>
              `
              )
              .join("")}
          </div>

          <!-- MATRIZ DE AVANCE POR COMPONENTE -->
          <div class="fm-comp-banner">
            <span>AVANCE POR COMPONENTE ${tieneDesglose ? "" : "(SIN DESGLOSE CARGADO AÚN)"}</span>
            <span style="font-size:0.7rem; color:#fde68a;">CONSTRUYENDO COMUNIDADES MÁS FUERTES</span>
          </div>

          <div class="fm-comp-grid" style="grid-template-columns:${colsCss};">
            ${compsParaMostrar
              .map((c) => {
                const actsVis = togglesFicha.mostrarNA ? c.actividades : c.actividades.filter((a) => a.aplica);
                return `
                  <div class="fm-comp-col ${c.activo ? "" : "inactivo"}">
                    <div class="fm-comp-hdr" style="background:${c.color};">
                      <span>${escaparHtml(c.nombre)}</span>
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
                                  <span class="fm-act-pct">${pctStr}</span>
                                  <div class="fm-act-track">
                                    <div class="fm-act-fill" style="width:${a.aplica ? Math.min(100, Math.max(0, a.pct)) : 0}%; background:${c.color};"></div>
                                  </div>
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

          <!-- GALERÍA DE 4 FOTOS DE AVANCE -->
          ${togglesFicha.fotos
            ? `
            <div class="fm-comp-banner" style="background:#102d5c;">
              <span>REGISTRO FOTOGRÁFICO DEL AVANCE</span>
              <span style="font-size:0.7rem; color:#fde68a;">INFRAESTRUCTURA PARA UN MEJOR MAÑANA</span>
            </div>
            <div class="fm-fotos-grid">
              ${fotosAvance.length
                ? fotosAvance
                    .map(
                      (f) => `
                      <div class="fm-foto-item">
                        <img src="${escaparHtml(f.url)}" alt="${escaparHtml(f.leyenda || o.nombre)}" class="fm-img-zoom" />
                        ${f.etapa ? `<span class="fm-foto-etapa">${escaparHtml(String(f.etapa).toUpperCase())}</span>` : ""}
                      </div>
                    `
                    )
                    .join("")
                : `<div style="grid-column:1/-1; text-align:center; padding:18px; color:#64748b; font-size:0.78rem; background:#f8fafc; border-radius:8px; border:1px dashed #cbd5e1;">
                     Sube fotografías del avance desde <strong>Evidencias Fotográficas</strong> para mostrar aquí las 4 imágenes destacadas.
                   </div>`}
            </div>`
            : ""}
        </div>

        <!-- PIE DE IMPACTO SOCIAL + LOGO -->
        ${togglesFicha.impacto
          ? `
          <footer class="fm-impacto-bar">
            <div class="fm-imp-dato">
              <small>FAMILIAS</small>
              <strong>${fmtNum(o.metricas?.familias || 0)}</strong>
            </div>
            <div class="fm-imp-dato">
              <small>HABITANTES</small>
              <strong>${fmtNum(o.metricas?.habitantes || 0)}</strong>
            </div>
            <div class="fm-imp-dato">
              <small>TRABAJADORES</small>
              <strong>${fmtNum(o.metricas?.personal || 0)}</strong>
            </div>
            <div class="fm-brand-logo-box">
              <img src="./Logo Vzla Renace.png" alt="Plan Venezuela Renace" onerror="this.style.display='none'" />
              <div style="font-size:0.78rem; font-weight:900; line-height:1.1; text-align:right;">
                PLAN<br/><span style="color:#fde68a;">VENEZUELA</span><br/>renace
              </div>
            </div>
          </footer>`
          : ""}
      </div>
    </div>
  `;

  // Enlazar toggles de impresión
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

  document.getElementById("btnFmImprimir")?.addEventListener("click", imprimirFichaMaestra16x9);

  document.getElementById("btnFmAbrirPesos")?.addEventListener("click", () => abrirModalPesosAlcance(o, config));

  document.getElementById("btnFmIrCargarComp")?.addEventListener("click", () => {
    const panelAv = document.getElementById("panelAvancesSemanales");
    const btnAv = document.getElementById("btnToggleAvancesSemanales");
    if (panelAv && panelAv.classList.contains("oculto") && btnAv) {
      btnAv.click();
    }
    setTimeout(() => {
      document.getElementById("tabAvComponentes")?.click();
    }, 120);
  });

  // Zoom en imágenes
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
    pintarMiniMapaGPS(latMapa, lngMapa, `${o.codigo} — ${o.nombre}`, esGpsExacto);
  }
}

// ==============================================================================
// MODAL CONFIGURADOR DE PESOS Y ALCANCE (N/A vs 0%) POR OBRA
// ==============================================================================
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
          <h3 style="margin:0; font-size:1.04rem; color:var(--primario);">Configurar Alcance (N/A) y Ponderación Personalizada</h3>
          <small style="color:var(--texto-suave);">${escaparHtml(obra.codigo)} — ${escaparHtml(obra.nombre)}</small>
        </div>
        <button type="button" id="btnCerrarModalPesos" class="secundario" style="padding:4px 10px;">✕</button>
      </div>

      <div style="padding:10px 12px; border-radius:8px; background:#eff6ff; border:1px solid #bfdbfe; font-size:0.79rem; color:#1e3a8a; margin-bottom:12px;">
        <strong>Renormalización automática:</strong> Desmarca las actividades que <strong>NO forman parte del alcance (N/A)</strong> de esta obra. Sus pesos salen del denominador automáticamente y el sistema recalcula los porcentajes efectivos al 100%.
      </div>

      <div class="grid-2" style="margin-bottom:12px;">
        <div>
          <label for="fmPlantillaSel">Plantilla Rápida por Tipología</label>
          <select id="fmPlantillaSel" style="width:100%;">
            ${Object.entries(PLANTILLAS_PESOS_FVR).map(([k, v]) => `<option value="${k}" ${cfg.plantilla === k ? "selected" : ""}>${escaparHtml(v.nombre)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label for="fmNotaAlcanceInp">Nota / Justificación del Alcance (opcional)</label>
          <input id="fmNotaAlcanceInp" type="text" value="${escaparHtml(cfg.nota_alcance || "")}" placeholder="Ej. Pesos ajustados según presupuesto aprobado / sin ascensores" style="width:100%;" />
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

  function pintarGridEditor() {
    const grid = document.getElementById("fmEditorPesosGrid");
    if (!grid) return;

    const sumaComp = COMPONENTES_CATALOGO_FVR.reduce((acc, c) => {
      const algAct = c.actividades.some((a) => estadoEdit.actividades_config[a.clave]?.aplica !== false);
      return acc + (algAct ? (Number(estadoEdit.pesos_componentes[c.clave]) || 0) : 0);
    }, 0);

    document.getElementById("fmSumaPesosHint").textContent =
      `Suma de pesos base activos: ${sumaComp} (se renormaliza automáticamente al 100%).`;

    grid.innerHTML = COMPONENTES_CATALOGO_FVR.map((comp) => {
      const pesoC = Number(estadoEdit.pesos_componentes[comp.clave]) || 0;
      const algAct = comp.actividades.some((a) => estadoEdit.actividades_config[a.clave]?.aplica !== false);
      const effC = algAct && sumaComp > 0 ? Math.round((pesoC / sumaComp) * 100) : 0;

      return `
        <div style="border:1px solid var(--borde); border-radius:9px; overflow:hidden; background:var(--superficie-suave);">
          <div style="background:${comp.color}; color:#fff; padding:7px 10px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <strong style="font-size:0.78rem;">${escaparHtml(comp.nombre)} (${effC}% ef.)</strong>
            <input type="number" min="0" max="100" step="1" class="inp-peso-comp" data-comp="${comp.clave}" value="${pesoC}" style="width:58px; padding:2px 5px; font-size:0.76rem; color:#0f172a;" title="Peso del componente" />
          </div>
          <div style="padding:8px 10px; display:flex; flex-direction:column; gap:5px;">
            ${comp.actividades
              .map((act) => {
                const cA = estadoEdit.actividades_config[act.clave] || { aplica: true, peso: act.peso };
                return `
                  <div style="display:grid; grid-template-columns:18px 1fr 54px; gap:6px; align-items:center; font-size:0.76rem;">
                    <input type="checkbox" class="chk-act-aplica" data-act="${act.clave}" ${cA.aplica !== false ? "checked" : ""} title="Desmarca para marcar N/A" />
                    <span style="${cA.aplica === false ? "text-decoration:line-through; color:#94a3b8;" : "font-weight:600;"}">${escaparHtml(act.nombre)}</span>
                    <input type="number" min="0" max="100" step="1" class="inp-peso-act" data-act="${act.clave}" value="${Number(cA.peso) || 0}" ${cA.aplica === false ? "disabled" : ""} style="padding:2px 5px; font-size:0.74rem;" title="Peso interno de la actividad" />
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
  }

  pintarGridEditor();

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
    const auth = obtenerAuth();
    const btn = document.getElementById("btnGuardarConfigPesos");
    if (btn) btn.disabled = true;

    const payload = {
      obra_id: Number(obra.id),
      plantilla: document.getElementById("fmPlantillaSel")?.value || "PERSONALIZADA",
      pesos_componentes: estadoEdit.pesos_componentes,
      actividades_config: estadoEdit.actividades_config,
      nota_alcance: document.getElementById("fmNotaAlcanceInp")?.value.trim() || null,
      updated_by: auth.sesion?.user?.id || null,
      updated_by_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      updated_at: new Date().toISOString()
    };

    const { error } = await supabase
      .from("obras_componentes_config")
      .upsert(payload, { onConflict: "obra_id" });

    if (btn) btn.disabled = false;

    if (error) {
      alert("Error guardando configuración (verifica haber ejecutado sql-ficha-maestra-psicosocial.sql): " + error.message);
      return;
    }

    configObraCache.set(Number(obra.id), normalizarConfigObra(payload));
    alert("Alcance y ponderación guardados. La Ficha Maestra y la fórmula se recalcularon automáticamente.");
    cerrar();
    await renderizarFichaMaestra(obra, { forzarRecarga: true });
    window.FVR_FICHA_MAESTRA?.refrescarCargadorComponentes?.();
  });
}

// ==============================================================================
// CARGADOR DE AVANCE POR COMPONENTES POR EDIFICIO INDIVIDUAL (EN MOD-AVANCES)
// ==============================================================================
export async function renderizarCargadorComponentesEnContenedor(containerId) {
  const cont = document.getElementById(containerId);
  if (!cont) return;

  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!obra) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">Selecciona primero una obra en el desplegable superior para cargar el avance por componentes y por edificio individual.</small></div>`;
    return;
  }

  const { config, rows } = await cargarDatosFichaMaestraParaObra(obra.id, true);
  const bloques = obra.bloques || [];
  const puedeEd = puedeCargarComponentes();

  // Opciones de edificios/bloques individuales (o Obra General si aún no tiene edificios desglosados)
  const opcionesBloques = bloques.length > 0
    ? bloques.map((b) => ({
        id: Number(b.id),
        nombre: `${b.bloque} (${b.tipoUnidad}${b.unidadesTotal > 0 ? ` · ${b.unidadesTotal} unid.` : ""})`,
        bloqueObj: b
      }))
    : [{ id: 0, nombre: "Obra General (sin edificios individuales cargados aún)", bloqueObj: null }];

  const consActual = consolidarAvancesObra(obra, rows, config);

  cont.innerHTML = `
    <div style="padding:13px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <div>
          <strong style="font-size:0.94rem; color:var(--primario);">Carga de Avance por Componentes por Edificio / Bloque Individual</strong>
          <small style="display:block; color:var(--texto-suave);">
            Las empresas y supervisores cargan los % activos de cada edificio; la fórmula pondera automáticamente el avance del edificio y el consolidado oficial de la obra.
          </small>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${puedeConfigurarPesos() ? `<button type="button" id="btnCompConfigPesosInline" class="secundario" style="padding:5px 10px; font-size:0.76rem; border-color:#d4a017; color:#854d0e;">⚙ Configurar Pesos / N/A</button>` : ""}
          <button type="button" id="btnCompPasarASemanal" style="background:#0f2c59; padding:5px 11px; font-size:0.76rem;">Llevar % Consolidado a Avance Semanal →</button>
        </div>
      </div>

      <div class="kpis-fila" style="margin-bottom:12px;">
        <div class="kpi-box" style="border-top-color:#0f2c59;">
          <small>Avance Consolidado Obra (Fórmula)</small>
          <div><strong id="compKpiObraTotal" style="color:#0f2c59;">${consActual.tieneDesglose ? fmtPct(consActual.calculo.avanceGeneral) : "Sin carga"}</strong></div>
        </div>
        <div class="kpi-box" style="border-top-color:#15803d;">
          <small>Avance Calculado del Edificio Seleccionado</small>
          <div><strong id="compKpiBloqueActual" style="color:#15803d;">0,00%</strong></div>
        </div>
        <div class="kpi-box" style="border-top-color:#d4a017;">
          <small>Edificios con Avance Cargado</small>
          <div><strong>${rows.filter((r) => Number(r.bloque_id) > 0).length} / ${bloques.length || 1}</strong></div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:12px;">
        <div>
          <label for="compBloqueSelector"><strong>1. Selecciona el Edificio / Bloque Individual *</strong></label>
          <select id="compBloqueSelector" style="width:100%; font-weight:700;">
            ${opcionesBloques.map((op) => {
              const r = rows.find((x) => Number(x.bloque_id) === op.id);
              const pctTxt = r ? ` — ${fmtPct(r.avance_bloque_calc, 1)}` : " — Sin cargar";
              return `<option value="${op.id}">${escaparHtml(op.nombre)}${pctTxt}</option>`;
            }).join("")}
          </select>
        </div>
        <div class="grid-2" style="gap:8px;">
          <div>
            <label for="compUnidEjecInp">Viviendas En Ejecución (Edif.)</label>
            <input id="compUnidEjecInp" type="number" min="0" value="0" style="width:100%;" ${puedeEd ? "" : "disabled"} />
          </div>
          <div>
            <label for="compUnidCulmInp">Viviendas Culminadas (Edif.)</label>
            <input id="compUnidCulmInp" type="number" min="0" value="0" style="width:100%;" ${puedeEd ? "" : "disabled"} />
          </div>
        </div>
      </div>

      <div id="compInputs5Columnas" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:10px;"></div>

      <div style="margin-top:12px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
        ${puedeEd ? `<button type="button" id="btnGuardarAvanceCompBloque" style="background:#15803d; padding:9px 16px;">Guardar Avance de este Edificio</button>` : `<small style="color:var(--texto-suave);">Modo solo lectura para tu perfil.</small>`}
        <small id="compEstadoGuardadoTxt" style="color:var(--texto-suave);"></small>
      </div>
    </div>
  `;

  document.getElementById("btnCompConfigPesosInline")?.addEventListener("click", () => abrirModalPesosAlcance(obra, config));

  let valoresActuales = {};

  function cargarBloqueEnInputs() {
    const bid = Number(document.getElementById("compBloqueSelector")?.value || 0);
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
                    <label style="margin:0; font-weight:600; flex:1;">${escaparHtml(a.nombre)}</label>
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

  document.getElementById("compBloqueSelector")?.addEventListener("change", cargarBloqueEnInputs);
  cargarBloqueEnInputs();

  document.getElementById("btnGuardarAvanceCompBloque")?.addEventListener("click", async () => {
    const auth = obtenerAuth();
    const bid = Number(document.getElementById("compBloqueSelector")?.value || 0);
    const blqEntry = opcionesBloques.find((o) => o.id === bid);
    const live = calcularAvancePonderado(valoresActuales, config);
    const compMap = {};
    live.componentes.forEach((c) => {
      if (c.activo) compMap[c.clave] = c.avancePct;
    });

    const unidEjec = Math.max(0, Number(document.getElementById("compUnidEjecInp")?.value) || 0);
    const unidCulm = Math.max(0, Number(document.getElementById("compUnidCulmInp")?.value) || 0);

    const btn = document.getElementById("btnGuardarAvanceCompBloque");
    if (btn) btn.disabled = true;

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
      alert("Error guardando avance por componentes (verifica haber ejecutado sql-ficha-maestra-psicosocial.sql): " + error.message);
      return;
    }

    // Sincronizar también el avance físico y viviendas del edificio en obras_bloques si es un bloque real
    if (bid > 0) {
      await supabase
        .from("obras_bloques")
        .update({
          avance_fisico_bloque: live.avanceGeneral,
          unidades_en_ejecucion: unidEjec,
          unidades_culminadas: unidCulm
        })
        .eq("id", bid);
    }

    if (btn) btn.disabled = false;
    const msgEl = document.getElementById("compEstadoGuardadoTxt");
    if (msgEl) msgEl.textContent = `✓ Guardado (${fmtPct(live.avanceGeneral)}). Recalculando obra...`;

    await cargarDatosFichaMaestraParaObra(obra.id, true);
    await window.FVR_APP?.recargarDatos?.();
    await renderizarCargadorComponentesEnContenedor(containerId);
    await renderizarFichaMaestra(window.FVR_APP?.obtenerEstado?.()?.obraActual, { forzarRecarga: true });
  });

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

window.FVR_FICHA_MAESTRA = {
  renderizar: renderizarFichaMaestra,
  renderizarCargadorComponentes: renderizarCargadorComponentesEnContenedor,
  refrescarCargadorComponentes: () => renderizarCargadorComponentesEnContenedor("vistaAvComponentesCont"),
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
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarFichaMaestra);
} else {
  iniciarFichaMaestra();
}
