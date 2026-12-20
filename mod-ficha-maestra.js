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
  const st = document.createElement("style");
  st.id = "estilosFichaMaestraFVR";
  st.textContent = `
    #fichaEjecutiva.ficha-maestra-activa:not(.oculto) {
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
    .fm-etq-oficial-img {
      display: block;
      width: 126px;
      max-width: 82%;
      aspect-ratio: 960 / 710;
      height: auto;
      object-fit: cover;
      margin: 7px auto 0;
      border-radius: 0;
      border: none;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.34);
      cursor: zoom-in;
      position: relative;
    }
    .fm-etq-stack {
      display: block;
      box-sizing: border-box;
      width: 124px;
      margin: 7px auto 0;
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
      box-shadow: 0 -2px 6px rgba(0, 0, 0, 0.36), 0 3px 10px rgba(0, 0, 0, 0.38);
    }
    .fm-etq-stack .fm-etq-oficial-img:nth-child(2) { margin-left: 4px; z-index: 2; }
    .fm-etq-stack .fm-etq-oficial-img:nth-child(3) { margin-left: 8px; z-index: 3; }

    .fm-cert-box {
      margin: 8px auto 0;
      padding: 6px 8px 7px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(250, 204, 21, 0.55);
      max-width: 92%;
    }
    .fm-cert-lbl {
      font-size: 0.59rem;
      font-weight: 900;
      color: #fde68a;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .fm-cert-img {
      display: block;
      width: 126px;
      max-width: 100%;
      aspect-ratio: 960 / 710;
      height: auto;
      object-fit: cover;
      margin: 0 auto;
      border-radius: 0;
      border: none;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.34);
      cursor: zoom-in;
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
      height: 118px;
      z-index: 1;
    }
    #fmMiniMapa .leaflet-control-zoom a {
      width: 20px;
      height: 20px;
      line-height: 18px;
      font-size: 12px;
    }
    @media print {
      #fmMiniMapa .leaflet-control-zoom { display: none !important; }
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
    .fm-logo-fvr-png {
      height: 74px;
      width: auto;
      display: block;
      object-fit: contain;
      filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.34));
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

    .fm-fotos-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      padding: 8px 14px;
      background: #ffffff;
    }
    .fm-fotos-grid.cols-5 {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 7px;
    }
    .fm-fotos-grid.cols-6 {
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 6px;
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
    .fm-foto-pie {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      padding: 3px 6px;
      font-size: 0.6rem;
      font-weight: 700;
      color: #ffffff;
      background: linear-gradient(180deg, rgba(9, 29, 60, 0) 0%, rgba(9, 29, 60, 0.88) 45%);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .fm-impacto-bar {
      display: grid;
      grid-template-columns: 1fr auto;
      align-items: stretch;
      background: #f1f5f9;
      border-top: 2px solid #cbd5e1;
    }
    .fm-impacto-bar.solo-logo {
      display: flex;
      justify-content: flex-end;
      background: transparent;
      border-top: none;
    }
    .fm-imp-kpis {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      align-items: center;
      padding: 10px 16px;
      background: linear-gradient(90deg, #e2e8f0 0%, #f1f5f9 100%);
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
      justify-content: center;
      padding: 10px 28px;
      background: linear-gradient(120deg, #0b2247 0%, #143870 100%);
      border-left: 3px solid #d4a017;
      color: #ffffff;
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
      border-top: 5px solid #d4a017;
      padding: 18px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }

    .fm-blq-row-activa {
      background: rgba(15, 44, 89, 0.08) !important;
      outline: 2px solid #0f2c59;
    }

    @media (max-width: 1080px) {
      .fm-lamina { grid-template-columns: 1fr; }
      .fm-comp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .fm-fotos-grid.cols-5, .fm-fotos-grid.cols-6 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .fm-meta-strip { grid-template-columns: 1fr; }
      .fm-actores-strip, .fm-fechas-strip { border-left: none; padding-left: 0; }
      .fm-impacto-bar { grid-template-columns: 1fr; background: #f1f5f9; }
      .fm-brand-logo-box { border-left: none; border-top: 3px solid #d4a017; padding: 10px 18px; }
    }
    @media (max-width: 640px) {
      .fm-metas-4 { grid-template-columns: repeat(2, 1fr); }
      .fm-comp-grid { grid-template-columns: 1fr; }
      .fm-fotos-grid, .fm-fotos-grid.cols-5, .fm-fotos-grid.cols-6 { grid-template-columns: repeat(2, 1fr); }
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
      body.imprimiendo-ficha-maestra .fm-fotos-grid.cols-5 {
        grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-ficha-maestra .fm-fotos-grid.cols-6 {
        grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
        gap: 6px !important;
      }
      body.imprimiendo-ficha-maestra .fm-impacto-bar {
        grid-template-columns: 1fr auto !important;
      }
      body.imprimiendo-ficha-maestra .fm-brand-logo-box {
        padding: 8px 24px !important;
      }
      body.imprimiendo-ficha-maestra .fm-logo-fvr-png {
        height: 66px !important;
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
    const lblEjec = esEnteAdscrito ? "Ente Ejecutor:" : "Contratista:";
    actoresLineas.push(`<div><strong>${lblEjec}</strong> ${escaparHtml(o.actores?.contratista || "Por asignar")}</div>`);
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
      <aside class="fm-sidebar">
        <div>
          <div class="fm-side-top">
            <div class="fm-side-estado">${escaparHtml(estadoNombre)}</div>
            <div class="fm-side-sub">SE CONSTRUYE HOY · ${escaparHtml(o.codigo)}${bloqueSelObj ? ` · ${escaparHtml(bloqueSelObj.bloque)}` : ""}</div>
          </div>

          <div class="fm-fachada-box">
            ${urlFachada
              ? `<img src="${escaparHtml(urlFachada)}" alt="${escaparHtml(leyendaFachada)}" class="fm-img-zoom" />
                 <span class="fm-fachada-tag">FACHADA</span>`
              : `<div id="btnFmFachadaVacia" style="height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:14px; text-align:center; color:#94a3b8; font-size:0.76rem; cursor:pointer;" title="Haz clic para elegir del Banco de Imágenes">
                   <strong style="color:#fde68a; margin-bottom:4px;">FOTOGRAFÍA DE FACHADA</strong>
                   <span>Haz clic aquí o pulsa <strong>Elegir Fotos del Banco</strong></span>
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
            ${togglesFicha.etiqueta
              ? `<div style="margin-top:8px;">
                   <div style="display:flex; flex-wrap:wrap; gap:4px; justify-content:center;">
                     ${etiquetasListaFM.length > 1
                       ? etiquetasListaFM
                           .map((cls) => `<span class="badge badge-${escaparHtml(cls)}" style="font-size:0.66rem;">${escaparHtml(cls === "GRIS" ? "SIN ETIQUETA (GRIS)" : cls)}</span>`)
                           .join("")
                       : `<span class="badge badge-${escaparHtml(etiquetaClase)}" style="font-size:0.68rem;">${escaparHtml(etiquetaTexto)}</span>`}
                   </div>
                   ${(() => {
                     const imgs = etiquetasListaFM
                       .map((cls) => ({ cls, src: ETIQUETAS_CPH_IMG_FM[String(cls || "").toUpperCase()] }))
                       .filter((x) => Boolean(x.src));
                     if (!imgs.length) return "";
                     if (imgs.length === 1) {
                       return `<img src="${imgs[0].src}" alt="Etiqueta Oficial ${escaparHtml(etiquetaTexto)}" class="fm-etq-oficial-img fm-img-zoom" onerror="this.style.display='none'" />`;
                     }
                     return `<div class="fm-etq-stack">${imgs
                       .map((x) => `<img src="${x.src}" alt="Etiqueta Oficial ${escaparHtml(x.cls)}" class="fm-etq-oficial-img fm-img-zoom" onerror="this.style.display='none'" />`)
                       .join("")}</div>`;
                   })()}
                 </div>`
              : ""}
            ${togglesFicha.certificado && certInfoFM.aplica
              ? `<div class="fm-cert-box">
                   <div class="fm-cert-lbl">✓ ${escaparHtml(certInfoFM.estado)}</div>
                   <img src="${CERT_HABITABILIDAD_IMG_FM}" alt="Certificado de Habitabilidad — ${escaparHtml(o.nombre)}" class="fm-cert-img fm-img-zoom" onerror="this.parentElement.style.display='none'" />
                 </div>`
              : ""}
          </div>
        </div>

        <div>
          ${togglesFicha.gps
            ? `<div class="fm-gps-box">
                <div class="fm-gps-hdr">
                  <span>📍 UBICACIÓN GPS</span>
                  <span id="fmGpsCoordLabel">${esGpsExacto ? `${Number(latMapa).toFixed(4)}, ${Number(lngMapa).toFixed(4)}` : "Ref. Estadal"}</span>
                </div>
                <div id="fmMiniMapa"></div>
              </div>`
            : ""}
          <div class="fm-side-foot">Obras que Transforman Vidas</div>
        </div>
      </aside>

      <div class="fm-main">
        <div>
          <header class="fm-header-top">
            <div class="fm-header-brand">
              <div>
                <h1>PLAN VENEZUELA RENACE</h1>
                <small>RECONSTRUCCIÓN Y DESARROLLO DE ${escaparHtml(estadoNombre)}</small>
              </div>
            </div>

            <div class="fm-meta-strip">
              <div class="fm-obra-ident">
                <strong>${escaparHtml(o.nombre)}${bloqueSelObj ? ` — ${escaparHtml(bloqueSelObj.bloque)}` : ""}</strong>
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

          <div class="fm-comp-banner">
            <span>AVANCE POR COMPONENTE / FRENTES DE TRABAJO ${tieneDesglose ? "" : "(SIN DESGLOSE CARGADO AÚN)"}</span>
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

          ${togglesFicha.fotos
            ? `
            <div class="fm-comp-banner" style="background:#102d5c;">
              <span>REGISTRO FOTOGRÁFICO DEL AVANCE</span>
              <span style="font-size:0.7rem; color:#fde68a;">INFRAESTRUCTURA PARA UN MEJOR MAÑANA</span>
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
                : `<div id="btnFmGaleriaVacia" style="grid-column:1/-1; text-align:center; padding:18px; color:#64748b; font-size:0.78rem; background:#f8fafc; border-radius:8px; border:1px dashed #cbd5e1; cursor:pointer;">
                     Haz clic aquí o pulsa <strong>Elegir Fotos del Banco</strong> para seleccionar hasta 6 fotografías del avance.
                   </div>`}
            </div>`
            : ""}
        </div>

        ${togglesFicha.impacto
          ? `
          <footer class="fm-impacto-bar">
            <div class="fm-imp-kpis">
              <div class="fm-imp-dato">
                <small>FAMILIAS</small>
                <strong>${fmtNum(famMostradas)}</strong>
              </div>
              <div class="fm-imp-dato">
                <small>HABITANTES</small>
                <strong>${fmtNum(habMostrados)}</strong>
              </div>
              <div class="fm-imp-dato">
                <small>TRABAJADORES</small>
                <strong>${fmtNum(o.metricas?.personal || 0)}</strong>
              </div>
            </div>
            <div class="fm-brand-logo-box">
              <img src="./logo-fvr-blanco.png" alt="Plan Venezuela Renace" class="fm-logo-fvr-png" onerror="this.style.display='none'" />
            </div>
          </footer>`
          : `
          <footer class="fm-impacto-bar solo-logo">
            <div class="fm-brand-logo-box">
              <img src="./logo-fvr-blanco.png" alt="Plan Venezuela Renace" class="fm-logo-fvr-png" onerror="this.style.display='none'" />
            </div>
          </footer>`}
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
