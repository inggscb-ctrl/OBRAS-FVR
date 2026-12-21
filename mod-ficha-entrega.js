// mod-ficha-entrega.js — Armador y Lámina 16:9 de Ficha de Entrega Presidencial (4 Láminas: Resumen + Antes + Durante + Después)
// Calcula automáticamente Edificios/Apartamentos/Casas (Existentes/Intervenidos/Culminados), Impacto (Viviendas/Familias/Personas),
// Resguardo (Familias en Carpas/Campamento/Refugio Solidario), Organización Comunitaria (Comuna/Consejo Comunal/Condominio/Emprendimientos/Comités/Locales)
// y Datos Validados por Inspección (Frentes, Trabajadores, Trabajadores de la Comunidad y Actividades en Ejecución) para Entregas Completas o Parciales.
import { VE_ESTADOS_ETIQUETAS, VE_COORDENADAS_ESTADOS, normalizarEstadoVE } from "./ve-geo.js";

let seleccionBloquesIds = new Set();
let ultimaObraIdEntrega = null;
let fotoFachadaElegidaUrl = "";
let subtituloEntregaManual = "";
let ejecutorEntregaManual = "FUNDACIÓN VENEZUELA RENACE";
let incluirLaminaAntes = true;
let incluirLaminaDurante = true;
let incluirLaminaDespues = true;
let mostrarPersonasResguardo = false;
let mostrarDescFotosEntrega = true;
let mostrarCertificadoEntrega = true;
let opcionesEntregaAbiertas = false;
let mapaEntregaInst = null;
const PRINT_MODE_KEY_FE = "fvr_fe_print_mode_v2";
let modoImpresionFE = (() => {
  try {
    return localStorage.getItem(PRINT_MODE_KEY_FE) === "papel" ? "papel" : "slide169";
  } catch {
    return "slide169";
  }
})();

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

function fmtFechaDMY(raw) {
  if (!raw || raw === "Por definir" || raw === "—") return "POR DEFINIR";
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const m2 = String(raw).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m2) return `${m2[1]}/${m2[2]}/${m2[3]}`;
  return String(raw).toUpperCase();
}

function parseFechaISO(raw) {
  if (!raw) return null;
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const m2 = String(raw).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m2) return new Date(Number(m2[3]), Number(m2[2]) - 1, Number(m2[1]));
  return null;
}

function calcularDiasEjecucion(inicioRaw, finRaw) {
  const d1 = parseFechaISO(inicioRaw);
  const d2 = parseFechaISO(finRaw);
  if (!d1 || !d2) return null;
  const diff = Math.round((d2.getTime() - d1.getTime()) / 86400000);
  return diff >= 0 ? diff : null;
}

function separarMuniParroquia(texto) {
  const s = String(texto || "").trim();
  if (!s || s === "—") return { municipio: "—", parroquia: "—" };
  const p = s.split("/");
  return {
    municipio: (p[0] || "—").trim() || "—",
    parroquia: (p.slice(1).join("/") || "—").trim() || "—"
  };
}

function esUrlFotoValida(url) {
  const s = String(url || "").trim();
  return /^(https?:\/\/|data:image\/|\.{1,2}\/)/i.test(s);
}

function extraerListaActividades(texto) {
  const raw = String(texto || "").trim();
  if (!raw || raw === "—") return [];
  const partes = raw
    .split(/\r?\n|•|;/)
    .map((s) => s.replace(/^[-*·\d.)\s]+/, "").trim())
    .filter((s) => s.length >= 2);
  const unicos = [];
  const vistos = new Set();
  for (const p of partes) {
    const k = p.toLowerCase();
    if (!vistos.has(k)) {
      vistos.add(k);
      unicos.push(p);
    }
  }
  return unicos;
}

function sincronizarSeleccionConObra(obra, forzarTodos = false) {
  if (!obra) {
    seleccionBloquesIds = new Set();
    ultimaObraIdEntrega = null;
    fotoFachadaElegidaUrl = "";
    subtituloEntregaManual = "";
    return;
  }
  const bloques = obra.bloques || [];
  if (forzarTodos || Number(ultimaObraIdEntrega) !== Number(obra.id)) {
    ultimaObraIdEntrega = Number(obra.id);
    seleccionBloquesIds = new Set(bloques.map((b) => Number(b.id)));
    fotoFachadaElegidaUrl = obra.fotoPrincipal || obra.todasLasFotos?.[0]?.url || "";
    subtituloEntregaManual = "";
  } else {
    const validos = new Set(bloques.map((b) => Number(b.id)));
    seleccionBloquesIds = new Set([...seleccionBloquesIds].filter((id) => validos.has(id)));
  }
}

export function calcularConsolidadoEntrega(obra) {
  const bloques = obra?.bloques || [];
  const tieneBloques = bloques.length > 0;
  const seleccionados = tieneBloques
    ? bloques.filter((b) => seleccionBloquesIds.has(Number(b.id)))
    : [];

  const esParcial = tieneBloques && seleccionados.length > 0 && seleccionados.length < bloques.length;

  let edifExist = 0;
  let edifInterv = 0;
  let edifCulm = 0;
  let aptosExist = 0;
  let aptosInterv = 0;
  let aptosCulm = 0;
  let casasExist = 0;
  let casasInterv = 0;
  let casasCulm = 0;

  let familias = 0;
  let personas = 0;
  let famCarpas = 0;
  let persCarpas = 0;
  let famCampamento = 0;
  let persCampamento = 0;
  let famRefugio = 0;
  let persRefugio = 0;
  let famEnViviendas = 0;

  let emprendimientos = 0;
  let comites = 0;
  let locales = 0;

  const etiquetasSet = new Set();
  const comunasSet = new Set();
  const consejosSet = new Set();
  const condominiosSet = new Set();
  const situacionesSet = new Set();
  const sectoresSet = new Set();
  const fechasInspeccion = [];
  const fechasEntrega = [];

  if (tieneBloques) {
    for (const b of seleccionados) {
      const esCasa = String(b.tipoUnidad || "Edificio").toLowerCase().includes("casa");
      const tot = Math.max(0, Number(b.unidadesTotal) || 0);
      const sinInt = Math.max(0, Number(b.sinIntervenir) || 0);
      const ejec = Math.max(0, Number(b.enEjecucion) || 0);
      const culm = Math.max(0, Number(b.culminadas) || 0);
      const aInt = Math.max(0, tot - sinInt);
      const intervReal = ejec + culm > 0 ? ejec + culm : (Number(b.avanceNum) > 0 ? aInt : 0);

      if (esCasa) {
        casasExist += tot;
        casasInterv += intervReal;
        casasCulm += culm;
      } else {
        edifExist += 1;
        if (intervReal > 0 || Number(b.avanceNum) > 0) edifInterv += 1;
        if ((aInt > 0 && culm >= aInt) || (aInt === 0 && Number(b.avanceNum) >= 100)) edifCulm += 1;
        aptosExist += tot;
        aptosInterv += intervReal;
        aptosCulm += culm;
      }

      familias += Number(b.familias) || 0;
      personas += Number(b.personas) || 0;
      famCarpas += Number(b.familiasCarpas) || 0;
      persCarpas += Number(b.personasCarpas) || 0;
      famCampamento += Number(b.familiasCampamento) || 0;
      persCampamento += Number(b.personasCampamento) || 0;
      famRefugio += Number(b.familiasRefugio) || 0;
      persRefugio += Number(b.personasRefugio) || 0;
      famEnViviendas += Number(b.familiasEnViviendas) || 0;

      emprendimientos += Number(b.emprendimientos) || 0;
      comites += Number(b.comites) || 0;
      locales += Number(b.localesComerciales) || 0;

      if (b.etiquetaClase) etiquetasSet.add(String(b.etiquetaClase).toUpperCase());
      if (b.comuna) comunasSet.add(b.comuna);
      if (b.consejoComunal) consejosSet.add(b.consejoComunal);
      if (b.condominio) condominiosSet.add(b.condominio);
      if (b.situacionFamilias) situacionesSet.add(b.situacionFamilias);
      if (b.sector && b.sector !== "—") sectoresSet.add(b.sector);
      if (b.fechaInspeccion) fechasInspeccion.push(b.fechaInspeccion);
      if (b.fechaUltimaEntrega) fechasEntrega.push(b.fechaUltimaEntrega);
    }
  } else {
    const m = obra?.metricas || {};
    edifExist = Number(m.edificios) || 0;
    edifInterv = edifExist;
    edifCulm = Number(m.avanceNum) >= 100 ? edifExist : 0;
    aptosExist = Number(m.apartamentos) || 0;
    aptosInterv = aptosExist;
    aptosCulm = Number(m.viviendas?.culminadas) || 0;
    casasExist = Number(m.casas) || 0;
    casasInterv = casasExist;
    casasCulm = 0;
    familias = Number(m.familias) || 0;
    personas = Number(m.habitantes) || 0;
    if (Array.isArray(obra?.etiquetasClase) && obra.etiquetasClase.length) {
      obra.etiquetasClase.forEach((e) => etiquetasSet.add(String(e || "").toUpperCase()));
    } else if (obra?.etiquetaClase) {
      etiquetasSet.add(String(obra.etiquetaClase).toUpperCase());
    }
  }

  if (!esParcial && Array.isArray(obra?.etiquetasClase) && obra.etiquetasClase.length) {
    obra.etiquetasClase.forEach((e) => {
      const c = String(e || "").toUpperCase();
      if (c && c !== "GRIS") etiquetasSet.add(c);
    });
  }

  if (etiquetasSet.size > 1 && etiquetasSet.has("GRIS")) {
    etiquetasSet.delete("GRIS");
  }

  if (etiquetasSet.size === 0) {
    if (Array.isArray(obra?.etiquetasClase) && obra.etiquetasClase.length) {
      obra.etiquetasClase.forEach((e) => etiquetasSet.add(String(e || "").toUpperCase()));
    } else if (obra?.etiquetaClase) {
      etiquetasSet.add(String(obra.etiquetaClase).toUpperCase());
    }
  }

  const comObra = obra?.comunitario || {};
  if (comunasSet.size === 0 && comObra.comuna) comunasSet.add(comObra.comuna);
  if (consejosSet.size === 0 && comObra.consejoComunal) consejosSet.add(comObra.consejoComunal);
  if (condominiosSet.size === 0 && comObra.condominio) condominiosSet.add(comObra.condominio);
  if (situacionesSet.size === 0 && comObra.situacionFamilias) situacionesSet.add(comObra.situacionFamilias);
  if (famEnViviendas === 0 && Number(comObra.familiasEnViviendas) > 0) famEnViviendas = Number(comObra.familiasEnViviendas);

  fechasInspeccion.sort();
  fechasEntrega.sort();

  const fechaInspeccion =
    fechasInspeccion[0] || comObra.fechaInspeccion || null;

  const fechaInicio = obra?.cronograma?.inicio || null;
  const fechaCulminacion =
    fechasEntrega[fechasEntrega.length - 1] ||
    (obra?.cronograma?.entrega && obra.cronograma.entrega !== "Por definir" ? obra.cronograma.entrega : null) ||
    (obra?.cronograma?.culminacion && obra.cronograma.culminacion !== "Por definir" ? obra.cronograma.culminacion : null);

  const diasEjecucion = calcularDiasEjecucion(fechaInicio, fechaCulminacion);
  const viviendasTotal = aptosExist + casasExist;

  const actividades = extraerListaActividades(
    obra?.tecnico?.actividadesValidadas || obra?.tecnico?.frentesTrabajo || ""
  );

  return {
    tieneBloques,
    totalBloquesObra: bloques.length,
    seleccionados,
    esParcial,
    infra: {
      edifExist,
      edifInterv,
      edifCulm,
      aptosExist,
      aptosInterv,
      aptosCulm,
      casasExist,
      casasInterv,
      casasCulm
    },
    impacto: {
      viviendas: viviendasTotal,
      familias,
      personas
    },
    resguardo: {
      famCarpas,
      persCarpas,
      famCampamento,
      persCampamento,
      famRefugio,
      persRefugio,
      famEnViviendas,
      situacion: Array.from(situacionesSet).filter((s) => !/^\d+$/.test(String(s).trim())).join(" · ")
    },
    ejecutor: {
      frentes: Number(obra?.metricas?.frentesTrabajoCantidad) || 0,
      trabajadores: Number(obra?.metricas?.personal) || 0,
      trabajadoresComunidad: Number(obra?.metricas?.trabajadoresComunidad) || 0
    },
    fechas: {
      inspeccion: fechaInspeccion,
      inicio: fechaInicio,
      culminacion: fechaCulminacion,
      dias: diasEjecucion
    },
    organizacion: {
      comuna: Array.from(comunasSet).join(" / ") || "—",
      consejoComunal: Array.from(consejosSet).join(" / ") || "—",
      condominio: Array.from(condominiosSet).join(" / ") || "0",
      emprendimientos,
      comites,
      locales
    },
    sector: Array.from(sectoresSet).join(" / ") || (obra?.ubicacion?.referencia !== "—" ? obra?.ubicacion?.referencia : "—"),
    etiquetas: Array.from(etiquetasSet).sort((a, b) => {
      const ord = ["NEGRO", "ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS"];
      const ia = ord.indexOf(String(a || "").toUpperCase());
      const ib = ord.indexOf(String(b || "").toUpperCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    }),
    actividades
  };
}

const ETIQUETAS_CPH_IMG = {
  ROJO: "./etiq-cph-roja.png?v=cph2",
  AMARILLO: "./etiq-cph-amarilla.png?v=cph2",
  VERDE: "./etiq-cph-verde.png?v=cph2"
};
const CERT_HABITABILIDAD_IMG = "./cert-habitabilidad-blanca.jpg?v=cph3";

function renderTarjetaEtiquetaHabitabilidad(clave) {
  const c = String(clave || "GRIS").toUpperCase();
  const cfg = {
    ROJO: {
      bg: "#dc2626",
      fg: "#ffffff",
      border: "#991b1b",
      titulo: "PELIGRO",
      sub: "NO ENTRE NI OCUPE",
      pie: "COMISIÓN PRESIDENCIAL · FUNVISIS"
    },
    AMARILLO: {
      bg: "#fde047",
      fg: "#0f172a",
      border: "#ca8a04",
      titulo: "ATENCIÓN",
      sub: "USO RESTRINGIDO",
      pie: "COMISIÓN PRESIDENCIAL · FUNVISIS"
    },
    VERDE: {
      bg: "#16a34a",
      fg: "#ffffff",
      border: "#15803d",
      titulo: "HABITABLE",
      sub: "ACCESO PERMITIDO",
      pie: "COMISIÓN PRESIDENCIAL · FUNVISIS"
    },
    BLANCA: {
      bg: "#ffffff",
      fg: "#0f2c59",
      border: "#0f2c59",
      titulo: "HABITABLE",
      sub: "CERTIFICADO FVR",
      pie: "FUNDACIÓN VENEZUELA RENACE"
    },
    GRIS: {
      bg: "#e2e8f0",
      fg: "#334155",
      border: "#64748b",
      titulo: "SIN ETIQUETA",
      sub: "PENDIENTE EVALUACIÓN",
      pie: "EVALUACIÓN DE HABITABILIDAD"
    }
  }[c] || {
    bg: "#e2e8f0",
    fg: "#334155",
    border: "#64748b",
    titulo: c,
    sub: "HABITABILIDAD",
    pie: "FVR"
  };

  const imgSrc = ETIQUETAS_CPH_IMG[c] || "";
  if (imgSrc) {
    return `
      <div class="fe-etq-item">
        <div class="fe-etq-img-wrap">
          <img src="${imgSrc}" alt="Etiqueta de Habitabilidad ${escaparHtml(cfg.titulo)} — ${escaparHtml(cfg.sub)}" class="fe-etq-img fe-img-zoom" onerror="this.parentElement.style.display='none'; if(this.parentElement.nextElementSibling) this.parentElement.nextElementSibling.style.display='block';" />
        </div>
        <div class="fe-etq-card" style="display:none; background:${cfg.bg}; color:${cfg.fg}; border-color:${cfg.border};">
          <div class="fe-etq-tit">${escaparHtml(cfg.titulo)}</div>
          <div class="fe-etq-sub">${escaparHtml(cfg.sub)}</div>
          <div class="fe-etq-pie">${escaparHtml(cfg.pie)}</div>
        </div>
      </div>
    `;
  }

  return `
    <div class="fe-etq-item">
      <div class="fe-etq-card" style="background:${cfg.bg}; color:${cfg.fg}; border-color:${cfg.border};">
        <div class="fe-etq-tit">${escaparHtml(cfg.titulo)}</div>
        <div class="fe-etq-sub">${escaparHtml(cfg.sub)}</div>
        <div class="fe-etq-pie">${escaparHtml(cfg.pie)}</div>
      </div>
    </div>
  `;
}

function inyectarEstilosFichaEntrega() {
  if (document.getElementById("estilosFichaEntregaFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosFichaEntregaFVR";
  st.textContent = `
    #btnVistaEntregaPresidencial {
      border-bottom: 2.5px solid #f59e0b !important;
      font-weight: 700 !important;
    }

    .fe-builder-bar {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #cbd5e1);
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
      font-size: 0.8rem;
    }

    .fe-checks-blqs {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(225px, 1fr));
      gap: 7px;
      margin-top: 8px;
      max-height: 190px;
      overflow-y: auto;
      padding: 4px 2px;
    }

    .fe-check-blq-item {
      display: flex !important;
      align-items: flex-start;
      gap: 7px;
      padding: 6px 8px;
      border-radius: 8px;
      border: 1px solid var(--borde, #cbd5e1);
      background: var(--superficie, #ffffff);
      cursor: pointer;
      margin: 0 !important;
      font-size: 0.76rem !important;
    }

    .fe-check-blq-item input {
      width: 15px;
      height: 15px;
      margin-top: 2px;
      flex-shrink: 0;
    }

    /* === LÁMINAS 16:9 PRESIDENCIALES === */
    .fe-slides-stack {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .fe-slide {
      background-color: #ffffff;
      background-image: url("./fondo-ficha-presidencial.jpg");
      background-repeat: no-repeat;
      background-position: center bottom;
      background-size: 100% 100%;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 18px 22px 50px;
      box-shadow: 0 6px 24px rgba(15, 44, 89, 0.08);
      position: relative;
      overflow: hidden;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .fe-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      margin-bottom: 12px;
    }

    .fe-header-left {
      display: flex;
      align-items: stretch;
      gap: 10px;
      min-width: 0;
    }

    .fe-header-bar {
      width: 6px;
      border-radius: 3px;
      background: linear-gradient(180deg, #1d5d9b 0%, #1d5d9b 64%, #eab308 64%, #eab308 100%);
      flex-shrink: 0;
    }

    .fe-header-title {
      margin: 0;
      font-size: 1.48rem;
      font-weight: 900;
      color: #1c588c;
      letter-spacing: 0.4px;
      line-height: 1.08;
      text-transform: uppercase;
    }

    .fe-header-sub {
      margin-top: 3px;
      font-size: 0.9rem;
      font-weight: 800;
      color: #d4a017;
      letter-spacing: 0.4px;
      text-transform: uppercase;
    }

    .fe-header-logo {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .fe-logo-fvr-color {
      height: 64px;
      width: auto;
      display: block;
      object-fit: contain;
    }

    .fe-logo-fvr-color.fotos {
      height: 56px;
    }

    .fe-grid-main {
      display: grid;
      grid-template-columns: 1.04fr 1fr;
      gap: 16px;
      align-items: stretch;
    }

    .fe-col-izq {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .fe-media-card {
      border: 1.5px solid #94a3b8;
      border-radius: 14px;
      padding: 8px;
      background: rgba(255, 255, 255, 0.94);
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      height: 270px;
    }

    .fe-map-slot,
    .fe-photo-slot {
      border-radius: 10px;
      overflow: hidden;
      background: #e2e8f0;
      position: relative;
      height: 100%;
    }

    #feMiniMapa {
      width: 100%;
      height: 100%;
      z-index: 1;
    }

    .fe-photo-slot img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      cursor: zoom-in;
    }

    .fe-eval-card {
      border: 2px solid #eab308;
      border-radius: 14px;
      padding: 12px 14px;
      background: linear-gradient(180deg, rgba(255, 253, 245, 0.92) 0%, rgba(255, 255, 255, 0.90) 100%);
      display: grid;
      grid-template-columns: 175px 1fr;
      gap: 14px;
      align-items: center;
      flex: 1;
    }

    .fe-eval-card.con-cert {
      grid-template-columns: 272px 1fr;
      gap: 12px;
    }

    .fe-eval-col-etq {
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 6px;
      align-items: center;
    }

    .fe-etq-flujo {
      width: 100%;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 16px minmax(0, 1fr);
      grid-template-rows: auto auto auto;
      column-gap: 4px;
      row-gap: 5px;
      align-items: center;
      justify-items: center;
    }

    .fe-flujo-tit {
      align-self: end;
      width: 100%;
      text-align: center;
      min-width: 0;
    }

    .fe-flujo-card-slot {
      display: block;
      width: 100%;
      min-width: 0;
    }

    .fe-flujo-card-slot > .fe-etq-img-wrap {
      margin: 0 auto;
    }

    .fe-flujo-pie {
      align-self: start;
      width: 100%;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }

    .fe-etq-flecha {
      font-size: 1.05rem;
      font-weight: 900;
      color: #d4a017;
      text-align: center;
      line-height: 1;
      align-self: center;
    }

    /* Cuando es 1 etiqueta vs 1 certificado: ambos marcos quedan 100% nivelados con exactamente el mismo ancho y alto */
    .fe-etq-flujo.uno-a-uno .fe-etq-stack {
      width: 100%;
      max-width: 124px;
    }

    .fe-etq-flujo.uno-a-uno .fe-etq-img-wrap {
      width: 100%;
      max-width: 124px;
      aspect-ratio: 960 / 710;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }

    .fe-etq-flujo.uno-a-uno .fe-etq-img {
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100%;
      object-fit: cover;
    }

    .fe-cert-pill-ok {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 999px;
      background: #0f2c59;
      color: #fde68a;
      font-size: 0.54rem;
      font-weight: 900;
      letter-spacing: 0.35px;
      text-transform: uppercase;
    }

    .fe-eval-lbl {
      font-size: 0.68rem;
      font-weight: 900;
      color: #0f2c59;
      letter-spacing: 0.25px;
      text-transform: uppercase;
      line-height: 1.15;
    }

    .fe-etq-stack {
      display: block;
      width: 100%;
      max-width: 168px;
      margin: 0 auto;
      box-sizing: border-box;
    }

    .fe-eval-card.con-cert .fe-etq-stack {
      max-width: 128px;
    }

    .fe-etq-stack.multi {
      padding-right: 8px;
    }

    .fe-etq-item {
      display: block;
      width: 100%;
      position: relative;
      z-index: 1;
      transition: transform 0.15s ease;
    }

    .fe-etq-img-wrap {
      width: 100%;
      max-width: 168px;
      aspect-ratio: 960 / 710;
      border: none;
      border-radius: 0;
      overflow: hidden;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16);
      background: #ffffff;
      position: relative;
    }

    .fe-eval-card.con-cert .fe-etq-img-wrap {
      max-width: 124px;
    }

    .fe-etq-stack.multi > .fe-etq-item .fe-etq-img-wrap {
      max-width: 100%;
    }

    /* Apilado escalonado real: bloque contenedor único (.fe-etq-item), expone el encabezado + logo CPH de cada etiqueta */
    .fe-etq-stack.multi > .fe-etq-item + .fe-etq-item {
      margin-top: -50%;
    }

    .fe-etq-stack.multi > .fe-etq-item + .fe-etq-item .fe-etq-img-wrap {
      box-shadow: 0 -2px 6px rgba(0, 0, 0, 0.28), 0 3px 8px rgba(0, 0, 0, 0.16);
    }

    .fe-etq-stack.multi > .fe-etq-item:nth-child(2) {
      margin-left: 4px;
      z-index: 2;
    }

    .fe-etq-stack.multi > .fe-etq-item:nth-child(3) {
      margin-left: 8px;
      z-index: 3;
    }

    .fe-etq-stack.multi > .fe-etq-item:nth-child(4) {
      margin-left: 10px;
      z-index: 4;
    }

    .fe-etq-stack.multi > .fe-etq-item:hover {
      transform: translateY(-2px);
    }



    .fe-etq-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      cursor: zoom-in;
    }

    .fe-etq-card {
      width: 100%;
      border: 2px solid;
      border-radius: 0;
      padding: 6px 8px;
      text-align: center;
      box-shadow: 0 2px 6px rgba(0,0,0,0.12);
    }

    .fe-etq-tit {
      font-size: 0.85rem;
      font-weight: 900;
      letter-spacing: 0.6px;
      line-height: 1.1;
    }

    .fe-etq-sub {
      font-size: 0.62rem;
      font-weight: 800;
      margin-top: 2px;
      line-height: 1.1;
    }

    .fe-etq-pie {
      font-size: 0.52rem;
      opacity: 0.88;
      margin-top: 3px;
      font-weight: 700;
    }

    .fe-fecha-insp {
      font-size: 0.72rem;
      color: #0f172a;
      margin-top: 2px;
    }

    .fe-fecha-insp strong {
      display: block;
      font-size: 0.92rem;
      color: #0f2c59;
    }

    .fe-resguardo-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 0.84rem;
      color: #0f172a;
    }

    .fe-resguardo-item strong {
      font-weight: 900;
      color: #0f172a;
      font-size: 0.88rem;
    }

    .fe-resguardo-item span {
      display: block;
      font-size: 0.78rem;
      color: #334155;
      margin-top: 1px;
    }

    .fe-col-der {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .fe-sec-box {
      border-left: 3px solid #1c588c;
      padding-left: 10px;
    }

    .fe-sec-titulo {
      font-size: 0.7rem;
      font-weight: 900;
      color: #1c588c;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      margin-bottom: 4px;
    }

    .fe-ubi-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px 12px;
      font-size: 0.75rem;
      color: #334155;
    }

    .fe-ubi-grid strong {
      color: #0f172a;
      font-weight: 700;
    }

    .fe-infra-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
      font-size: 0.76rem;
    }

    .fe-infra-table th {
      background: #e2e8f0 !important;
      color: #334155 !important;
      font-size: 0.64rem !important;
      font-weight: 800 !important;
      text-align: center;
      padding: 4px 6px !important;
      border-bottom: 1px solid #cbd5e1;
    }

    .fe-infra-table td {
      padding: 5px 6px !important;
      text-align: center;
      font-weight: 800;
      font-size: 0.88rem;
      color: #0f172a;
      border-bottom: 1px solid #e2e8f0;
      font-variant-numeric: tabular-nums;
    }

    .fe-infra-table td:first-child {
      text-align: left;
      font-size: 0.7rem;
      color: #334155;
      font-weight: 800;
    }

    .fe-doble-bloque {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .fe-mini-card {
      background: rgba(248, 250, 252, 0.86);
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 7px 9px;
    }

    .fe-mini-card-tit {
      font-size: 0.65rem;
      font-weight: 800;
      color: #475569;
      text-transform: uppercase;
      text-align: center;
      letter-spacing: 0.4px;
      margin-bottom: 5px;
    }

    .fe-mini-card-tit.ejecutor {
      color: #1c588c;
      font-size: 0.73rem;
      font-weight: 900;
    }

    .fe-kpi-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
      text-align: center;
    }

    .fe-kpi-3 strong {
      display: block;
      font-size: 1.08rem;
      font-weight: 900;
      color: #0f172a;
      line-height: 1.15;
      font-variant-numeric: tabular-nums;
    }

    .fe-kpi-3.fechas strong {
      font-size: 0.8rem;
    }

    .fe-kpi-3 small {
      display: block;
      font-size: 0.56rem;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      margin-top: 2px;
      line-height: 1.15;
    }

    .fe-org-com {
      font-size: 0.72rem;
      color: #334155;
      line-height: 1.38;
    }

    .fe-org-com strong {
      color: #0f172a;
    }

    .fe-actividades-box {
      background: rgba(248, 250, 252, 0.84);
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 7px 10px;
      flex: 1;
    }

    .fe-actividades-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3px 14px;
      margin: 4px 0 0;
      padding-left: 14px;
      font-size: 0.71rem;
      color: #1e293b;
      line-height: 1.3;
    }

    /* === LÁMINAS FOTOGRÁFICAS (ANTES / DURANTE / DESPUÉS) === */
    .fe-fotos-etapa-tag {
      display: inline-block;
      font-size: 0.85rem;
      font-weight: 900;
      color: #ffffff;
      background: #1c588c;
      padding: 3px 12px;
      border-radius: 6px;
      letter-spacing: 0.6px;
      margin-bottom: 6px;
    }

    .fe-fotos-mosaic {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }

    .fe-fotos-mosaic.cols-4 {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }

    .fe-foto-tile {
      height: 205px;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid #cbd5e1;
      background: #f1f5f9;
      position: relative;
    }

    .fe-fotos-mosaic.cols-4 .fe-foto-tile {
      height: 188px;
    }

    .fe-fachada-btn-quick {
      position: absolute;
      right: 7px;
      bottom: 7px;
      z-index: 3;
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.55);
      background: rgba(15, 44, 89, 0.84);
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 700;
      cursor: pointer;
    }

    .fe-fachada-btn-quick:hover {
      background: #0f2c59;
    }

    .fe-foto-tile img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      cursor: zoom-in;
    }

    .fe-foto-caption {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      padding: 4px 8px;
      font-size: 0.67rem;
      font-weight: 700;
      color: #ffffff;
      background: linear-gradient(180deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, 0.86) 45%);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .fe-pin-num {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #0f2c59;
      color: #fde047;
      border: 2px solid #ffffff;
      font-size: 0.68rem;
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 5px rgba(0,0,0,0.5);
    }

    @media (max-width: 1020px) {
      .fe-grid-main { grid-template-columns: 1fr; }
      .fe-media-card { height: auto; grid-template-columns: 1fr; }
      .fe-map-slot, .fe-photo-slot { height: 220px; }
      .fe-eval-card { grid-template-columns: 1fr; }
      .fe-doble-bloque { grid-template-columns: 1fr; }
      .fe-fotos-mosaic, .fe-fotos-mosaic.cols-4 { grid-template-columns: repeat(2, 1fr); }
    }

    /* Ocultos en pantalla — activos solo en modo impresión Papel Carta/A4 */
    .fe-print-wave-footer,
    .fe-solo-print {
      display: none;
    }
    .fe-fecha-flujo {
      font-size: 0.62rem;
    }
    .fe-fecha-flujo strong {
      font-size: 0.74rem;
    }
    .fe-sel-print-mode {
      padding: 6px 9px;
      font-size: 0.76rem;
      font-weight: 700;
      border-radius: 9px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #042D5D;
      cursor: pointer;
    }
    .fe-sel-print-mode:focus {
      outline: none;
      border-color: #0f2c59;
      box-shadow: 0 0 0 2px rgba(15, 44, 89, 0.14);
    }
    .fvr-tb-btn-hd {
      display: inline-flex !important;
      align-items: center !important;
      gap: 6px !important;
      background: #0f766e !important;
      color: #ffffff !important;
      border: 1px solid #0f766e !important;
      border-radius: 9px !important;
      padding: 7px 13px !important;
      font-size: 0.8rem !important;
      font-weight: 700 !important;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 1px 2px rgba(15, 118, 110, 0.22) !important;
      transition: background 0.14s ease;
    }
    .fvr-tb-btn-hd:hover:not(:disabled) {
      background: #115e59 !important;
    }
    .fvr-tb-btn-hd:disabled {
      opacity: 0.72;
      cursor: wait;
    }
    .fvr-tb-btn-hd svg {
      width: 15px;
      height: 15px;
      flex-shrink: 0;
    }

    @media (max-width: 640px) {
      #panelFichaEntregaFVR,
      .fe-builder-bar,
      .fe-builder-bar > div,
      .fe-builder-bar > div > div {
        max-width: 100% !important;
        min-width: 0 !important;
        box-sizing: border-box !important;
      }
      .fe-builder-bar .fvr-ficha-seg {
        display: grid !important;
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        width: 100% !important;
        gap: 3px !important;
        box-sizing: border-box !important;
      }
      .fe-builder-bar .fvr-ficha-seg-btn {
        min-width: 0 !important;
        padding: 6px 4px !important;
        font-size: 0.68rem !important;
        white-space: normal !important;
        line-height: 1.15 !important;
        text-align: center !important;
      }
      .fe-builder-bar .fvr-tb-btn-neutro,
      .fe-builder-bar .fvr-tb-btn-primario,
      .fe-builder-bar .fvr-tb-btn-hd,
      .fe-builder-bar .fe-sel-print-mode {
        min-width: 0 !important;
        max-width: 100% !important;
        font-size: 0.73rem !important;
        padding: 6px 9px !important;
        box-sizing: border-box !important;
      }
    }

    /* =========================================================================
       IMPRESIÓN DUAL — FICHA DE ENTREGA PRESIDENCIAL:
       1) Papel Carta / A4 Horizontal (fe-print-papel) — SIN franjas blancas,
          onda vectorial nítida (sin deformación), mayor tipografía y contraste.
       2) Diapositiva 16:9 PDF (fe-print-slide169) — 355.6 x 200.025 mm borde a borde.
       ========================================================================= */
    @media print {
      body.imprimiendo-ficha-entrega * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body.imprimiendo-ficha-entrega .topbar,
      body.imprimiendo-ficha-entrega .barra-simulador-fvr,
      body.imprimiendo-ficha-entrega .controles-barra,
      body.imprimiendo-ficha-entrega #fvrSidebarBackdrop,
      body.imprimiendo-ficha-entrega main.contenedor,
      body.imprimiendo-ficha-entrega #seccionMapa,
      body.imprimiendo-ficha-entrega #panelResumenMapaInicio,
      body.imprimiendo-ficha-entrega #fichaEjecutiva,
      body.imprimiendo-ficha-entrega #fichaTecnica,
      body.imprimiendo-ficha-entrega #panelReporteCampo,
      body.imprimiendo-ficha-entrega #panelNuevaObra,
      body.imprimiendo-ficha-entrega #panelPersonalizar,
      body.imprimiendo-ficha-entrega #panelLogPublicoObra,
      body.imprimiendo-ficha-entrega #bannerReporteEspecialObra,
      body.imprimiendo-ficha-entrega #bandejaFlujoObrasFVR,
      body.imprimiendo-ficha-entrega #avisoAlcanceRol,
      body.imprimiendo-ficha-entrega #btnSoporteFlotanteFVR,
      body.imprimiendo-ficha-entrega #modalSoporteFVR,
      body.imprimiendo-ficha-entrega #contenedorModulosExtra > :not(#panelFichaEntregaFVR),
      body.imprimiendo-ficha-entrega .no-print-entrega {
        display: none !important;
      }
      body.imprimiendo-ficha-entrega .fe-solo-print {
        display: inline !important;
      }
      html:has(body.imprimiendo-ficha-entrega),
      body.imprimiendo-ficha-entrega {
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        background-image: none !important;
      }
      body.imprimiendo-ficha-entrega #contenedorModulosExtra {
        display: block !important;
        width: 100% !important;
        max-width: none !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-ficha-entrega #panelFichaEntregaFVR,
      body.tema-oscuro.imprimiendo-ficha-entrega #panelFichaEntregaFVR {
        display: block !important;
        max-width: none !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        background: #ffffff !important;
      }
      body.imprimiendo-ficha-entrega #feRootPanel,
      body.imprimiendo-ficha-entrega .fe-slides-stack {
        display: block !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        gap: 0 !important;
        border: none !important;
        box-shadow: none !important;
        background: #ffffff !important;
      }
      body.imprimiendo-ficha-entrega .fe-slide {
        box-sizing: border-box !important;
        position: relative !important;
        width: 100vw !important;
        height: 100vh !important;
        min-height: 100vh !important;
        max-height: 100vh !important;
        display: flex !important;
        flex-direction: column !important;
        margin: 0 !important;
        border: none !important;
        box-shadow: none !important;
        border-radius: 0 !important;
        overflow: hidden !important;
        background-color: #ffffff !important;
        page-break-after: always !important;
        break-after: page !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
      body.imprimiendo-ficha-entrega .fe-slide:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
      body.imprimiendo-ficha-entrega .fe-header {
        flex: 0 0 auto !important;
        margin-bottom: 10px !important;
      }
      body.imprimiendo-ficha-entrega .fe-grid-main {
        flex: 1 1 0 !important;
        min-height: 0 !important;
        grid-template-columns: 1.04fr 1fr !important;
        align-items: stretch !important;
      }
      body.imprimiendo-ficha-entrega .fe-col-izq,
      body.imprimiendo-ficha-entrega .fe-col-der {
        height: 100% !important;
        min-height: 0 !important;
        justify-content: space-between !important;
      }
      body.imprimiendo-ficha-entrega .fe-media-card {
        flex: 1.08 1 0 !important;
        min-height: 245px !important;
        height: auto !important;
        grid-template-columns: 1fr 1fr !important;
      }
      body.imprimiendo-ficha-entrega .fe-map-slot,
      body.imprimiendo-ficha-entrega .fe-photo-slot {
        position: relative !important;
        height: 100% !important;
        min-height: 0 !important;
      }
      body.imprimiendo-ficha-entrega .fe-photo-slot img {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        object-fit: cover !important;
      }
      body.imprimiendo-ficha-entrega .fe-eval-card {
        flex: 0.92 1 0 !important;
        grid-template-columns: 170px 1fr !important;
      }
      body.imprimiendo-ficha-entrega .fe-eval-card.con-cert {
        grid-template-columns: 266px 1fr !important;
      }
      body.imprimiendo-ficha-entrega .fe-doble-bloque {
        grid-template-columns: 1fr 1fr !important;
      }
      body.imprimiendo-ficha-entrega .fe-fotos-mosaic {
        flex: 1 1 0 !important;
        min-height: 0 !important;
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        grid-auto-rows: 1fr !important;
        align-content: stretch !important;
        gap: 10px !important;
      }
      body.imprimiendo-ficha-entrega .fe-fotos-mosaic.cols-4 {
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        gap: 8px !important;
      }
      body.imprimiendo-ficha-entrega .fe-foto-tile,
      body.imprimiendo-ficha-entrega .fe-fotos-mosaic.cols-4 .fe-foto-tile {
        height: 100% !important;
        min-height: 0 !important;
        position: relative !important;
      }
      body.imprimiendo-ficha-entrega .fe-foto-tile img {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        object-fit: cover !important;
      }
      body.imprimiendo-ficha-entrega .leaflet-control-zoom,
      body.imprimiendo-ficha-entrega .leaflet-control-attribution {
        display: none !important;
      }

      /* ---------------- MODO 1: PANORÁMICA 16:9 PDF (PREDETERMINADO) ---------------- */
      body.imprimiendo-ficha-entrega.fe-print-slide169 .fe-slide {
        background-image: url("./fondo-ficha-presidencial.jpg") !important;
        background-repeat: no-repeat !important;
        background-position: center bottom !important;
        background-size: 100% 100% !important;
        padding: 15px 24px 48px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-slide169 .fe-header-sub {
        color: #925805 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-slide169 .fe-etq-flecha {
        color: #925805 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-slide169 .fe-header-title {
        color: #042D5D !important;
      }

      /* ---------------- MODO 2: PAPEL CARTA / A4 HORIZONTAL (PREDETERMINADO) ---------------- */
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-slide {
        background-color: #ffffff !important;
        background-image: none !important;
        padding: 7mm 8.5mm 14.5mm !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-print-wave-footer {
        display: block !important;
        position: absolute !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100% !important;
        height: 10.5mm !important;
        pointer-events: none !important;
        z-index: 2 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-header {
        margin-bottom: 10px !important;
        gap: 12px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-header-title {
        font-size: 1.56rem !important;
        color: #042D5D !important;
        line-height: 1.08 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-header-sub {
        font-size: 0.94rem !important;
        color: #925805 !important;
        font-weight: 800 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-logo-fvr-color {
        height: 66px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-logo-fvr-color.fotos {
        height: 58px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-grid-main {
        gap: 15px !important;
        grid-template-columns: 1.03fr 1fr !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-col-izq {
        gap: 11px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-col-der {
        gap: 10px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-media-card {
        flex: 1.10 1 0 !important;
        min-height: 270px !important;
        border: 1.5px solid #64748b !important;
        padding: 7px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-eval-card {
        flex: 0.90 1 0 !important;
        min-height: 210px !important;
        border: 2px solid #b47b00 !important;
        padding: 11px 13px !important;
        grid-template-columns: 180px 1fr !important;
        gap: 12px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-eval-card.con-cert {
        grid-template-columns: 280px 1fr !important;
        gap: 11px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-eval-lbl {
        font-size: 0.72rem !important;
        color: #042D5D !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-etq-flecha {
        color: #925805 !important;
        font-size: 1.15rem !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-cert-pill-ok {
        font-size: 0.62rem !important;
        padding: 1.5px 6px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-fecha-insp {
        font-size: 0.72rem !important;
        color: #0f172a !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-fecha-insp strong {
        font-size: 0.88rem !important;
        color: #000000 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-fecha-flujo {
        font-size: 0.68rem !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-fecha-flujo strong {
        font-size: 0.80rem !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-resguardo-list {
        gap: 9px !important;
        font-size: 0.86rem !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-resguardo-item strong {
        font-size: 0.92rem !important;
        color: #042D5D !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-resguardo-item span {
        font-size: 0.82rem !important;
        color: #1e293b !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-sec-box {
        border-left-color: #042D5D !important;
        padding-left: 10px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-sec-titulo {
        font-size: 0.76rem !important;
        color: #042D5D !important;
        margin-bottom: 5px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-ubi-grid {
        font-size: 0.81rem !important;
        gap: 4px 12px !important;
        color: #0f172a !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-ubi-grid strong {
        color: #042D5D !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-infra-table {
        font-size: 0.82rem !important;
        border-color: #64748b !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-infra-table th {
        background: #042D5D !important;
        color: #ffffff !important;
        font-size: 0.70rem !important;
        padding: 5px 6px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-infra-table td {
        font-size: 0.96rem !important;
        padding: 6px 6px !important;
        color: #000000 !important;
        border-color: #cbd5e1 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-infra-table td:first-child {
        font-size: 0.76rem !important;
        color: #042D5D !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-doble-bloque {
        gap: 10px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-mini-card {
        border: 1.25px solid #94a3b8 !important;
        padding: 8px 10px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-mini-card-tit {
        font-size: 0.71rem !important;
        color: #042D5D !important;
        margin-bottom: 5px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-mini-card-tit.ejecutor {
        font-size: 0.76rem !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-kpi-3 strong {
        font-size: 1.20rem !important;
        color: #000000 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-kpi-3.fechas strong {
        font-size: 0.85rem !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-kpi-3 small {
        font-size: 0.63rem !important;
        color: #1e293b !important;
        font-weight: 700 !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-org-com {
        font-size: 0.78rem !important;
        line-height: 1.40 !important;
        color: #0f172a !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-actividades-box {
        border: 1.25px solid #94a3b8 !important;
        padding: 8px 11px !important;
        flex: 1 1 auto !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-actividades-grid {
        font-size: 0.76rem !important;
        line-height: 1.34 !important;
        gap: 3.5px 14px !important;
        color: #0f172a !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-fotos-etapa-tag {
        font-size: 0.90rem !important;
        padding: 3.5px 13px !important;
        background: #042D5D !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-fotos-mosaic {
        gap: 10px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-fotos-mosaic.cols-4 {
        gap: 8px !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-foto-tile {
        border-color: #64748b !important;
      }
      body.imprimiendo-ficha-entrega.fe-print-papel .fe-foto-caption {
        font-size: 0.73rem !important;
        padding: 4.5px 8px !important;
        background: linear-gradient(180deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, 0.92) 45%) !important;
      }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazFichaEntrega() {
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!contExtra) return;

  // El acceso desde el Menú está unificado en el botón "Fichas" (#btnVistaFichas)
  document.getElementById("btnVistaEntregaPresidencial")?.remove();

  if (!document.getElementById("panelFichaEntregaFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelFichaEntregaFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `<div id="feRootPanel"></div>`;
    contExtra.appendChild(sec);
  }
}

function pintarMapaSatelitalEntrega(obra, seleccionados) {
  const el = document.getElementById("feMiniMapa");
  if (!el || !window.L) return;

  if (mapaEntregaInst) {
    mapaEntregaInst.remove();
    mapaEntregaInst = null;
  }

  const estNorm = normalizarEstadoVE(obra?.ubicacion?.estado || "CARACAS");
  const [cLat, cLng] = VE_COORDENADAS_ESTADOS[estNorm] || [10.4806, -66.9036];
  const oLat = Number(obra?.ubicacion?.lat);
  const oLng = Number(obra?.ubicacion?.lng);
  const baseLat = Number.isFinite(oLat) ? oLat : cLat;
  const baseLng = Number.isFinite(oLng) ? oLng : cLng;

  mapaEntregaInst = L.map("feMiniMapa", {
    zoomControl: true,
    attributionControl: false,
    dragging: true,
    scrollWheelZoom: false
  }).setView([baseLat, baseLng], obra?.ubicacion?.esCoordenadaExacta ? 17 : 12);

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxNativeZoom: 18,
    maxZoom: 20,
    crossOrigin: true
  }).addTo(mapaEntregaInst);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
    maxNativeZoom: 18,
    maxZoom: 20,
    crossOrigin: true
  }).addTo(mapaEntregaInst);

  const pts = [];
  (seleccionados || []).forEach((b, idx) => {
    if (b.tieneGps && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng))) {
      pts.push([Number(b.lat), Number(b.lng)]);
      const numTxt = String(b.bloque || "").match(/\d+/)?.[0] || String(idx + 1);
      L.marker([Number(b.lat), Number(b.lng)], {
        icon: L.divIcon({
          className: "fe-pin-wrap",
          html: `<div class="fe-pin-num">${escaparHtml(numTxt)}</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11]
        })
      })
        .addTo(mapaEntregaInst)
        .bindTooltip(b.bloque, { direction: "top" });
    }
  });

  if (pts.length > 1) {
    mapaEntregaInst.fitBounds(pts, { padding: [24, 24], maxZoom: 18 });
  } else if (pts.length === 1) {
    mapaEntregaInst.setView(pts[0], 17);
  } else {
    L.circleMarker([baseLat, baseLng], {
      radius: 7,
      fillColor: "#dc2626",
      color: "#ffffff",
      weight: 2.5,
      fillOpacity: 0.95
    }).addTo(mapaEntregaInst);
  }

  setTimeout(() => mapaEntregaInst?.invalidateSize(), 180);
}

function imprimirFichaEntregaPDF() {
  const esSlide169 = modoImpresionFE === "slide169";
  let st = document.getElementById("estiloPaginaFichaEntrega");
  if (st) st.remove();
  st = document.createElement("style");
  st.id = "estiloPaginaFichaEntrega";
  st.textContent = esSlide169
    ? "@media print { @page { size: 355.6mm 200.025mm; margin: 0 !important; } }"
    : "@media print { @page { size: letter landscape; margin: 0 !important; } }";
  document.head.appendChild(st);

  document.body.classList.add("imprimiendo-ficha-entrega");
  document.body.classList.toggle("fe-print-slide169", esSlide169);
  document.body.classList.toggle("fe-print-papel", !esSlide169);

  if (mapaEntregaInst) mapaEntregaInst.invalidateSize();
  const limpiar = () => {
    document.body.classList.remove("imprimiendo-ficha-entrega", "fe-print-slide169", "fe-print-papel");
    document.getElementById("estiloPaginaFichaEntrega")?.remove();
    if (mapaEntregaInst) setTimeout(() => mapaEntregaInst?.invalidateSize?.(), 80);
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  setTimeout(() => {
    if (mapaEntregaInst) mapaEntregaInst.invalidateSize();
    window.print();
    setTimeout(limpiar, 1500);
  }, 180);
}


function cargarHtml2CanvasFE() {
  if (typeof window.html2canvas === "function") return Promise.resolve(window.html2canvas);
  if (window.__fvrH2cPromise) return window.__fvrH2cPromise;
  window.__fvrH2cPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = () => {
      if (typeof window.html2canvas === "function") resolve(window.html2canvas);
      else reject(new Error("No se pudo inicializar el motor de imagen."));
    };
    s.onerror = () => {
      window.__fvrH2cPromise = null;
      reject(new Error("Sin conexión para cargar el exportador HD (requiere internet la primera vez)."));
    };
    document.head.appendChild(s);
  });
  return window.__fvrH2cPromise;
}

function mostrarAvisoExportFE(msg, esError = false) {
  let el = document.getElementById("fvrExportHdToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "fvrExportHdToast";
    el.style.cssText = "position:fixed; left:50%; bottom:22px; transform:translateX(-50%); z-index:9999; padding:10px 16px; border-radius:10px; font-size:0.82rem; font-weight:700; color:#ffffff; box-shadow:0 10px 26px rgba(9,29,60,0.35); max-width:90vw; text-align:center; transition:opacity 0.2s ease;";
    document.body.appendChild(el);
  }
  el.style.background = esError ? "#b91c1c" : "#0f766e";
  el.style.opacity = "1";
  el.textContent = msg;
  clearTimeout(window.__fvrExportToastTimer);
  window.__fvrExportToastTimer = setTimeout(() => {
    if (el) el.style.opacity = "0";
  }, esError ? 5200 : 3600);
}

function sanitizarNombreArchivoFE(txt) {
  return String(txt || "obra")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "obra";
}

async function imagenADataUrlCoverFE(src, outW, outH) {
  if (!src) return null;
  const esExterna = /^https?:\/\//i.test(src) && !src.startsWith(window.location.origin);
  let loadSrc = src;
  let revoke = null;
  try {
    if (esExterna) {
      const resp = await fetch(src, { mode: "cors", cache: "no-store" });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      loadSrc = URL.createObjectURL(blob);
      revoke = loadSrc;
    }
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      if (!esExterna && !/^data:/i.test(loadSrc)) im.crossOrigin = "anonymous";
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("img load fail"));
      im.src = loadSrc;
    });
    const natW = img.naturalWidth || 0;
    const natH = img.naturalHeight || 0;
    if (!natW || !natH) return null;
    const tw = Math.max(1, Math.round(outW));
    const th = Math.max(1, Math.round(outH));
    const cv = document.createElement("canvas");
    cv.width = tw;
    cv.height = th;
    const ctx = cv.getContext("2d");
    const imgR = natW / natH;
    const boxR = tw / th;
    let sx = 0, sy = 0, sw = natW, sh = natH;
    if (imgR > boxR) {
      sw = natH * boxR;
      sx = (natW - sw) / 2;
    } else {
      sh = natW / boxR;
      sy = (natH - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
    const out = cv.toDataURL("image/png");
    cv.width = 0;
    cv.height = 0;
    return out;
  } catch {
    return null;
  } finally {
    if (revoke) { try { URL.revokeObjectURL(revoke); } catch {} }
  }
}

async function generarSnapshotMapaSatelitalFE(obra, seleccionados, cssW, cssH) {
  const estNorm = normalizarEstadoVE(obra?.ubicacion?.estado || "CARACAS");
  const [cLat, cLng] = VE_COORDENADAS_ESTADOS[estNorm] || [10.4806, -66.9036];
  const oLat = Number(obra?.ubicacion?.lat);
  const oLng = Number(obra?.ubicacion?.lng);
  let centerLat = Number.isFinite(oLat) ? oLat : cLat;
  let centerLng = Number.isFinite(oLng) ? oLng : cLng;
  let zoom = obra?.ubicacion?.esCoordenadaExacta ? 17 : 12;

  const pines = [];
  (seleccionados || []).forEach((b, idx) => {
    if (b.tieneGps && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng))) {
      pines.push({
        lat: Number(b.lat),
        lng: Number(b.lng),
        num: String(b.bloque || "").match(/\d+/)?.[0] || String(idx + 1)
      });
    }
  });

  if (pines.length > 1) {
    const lats = pines.map((p) => p.lat);
    const lngs = pines.map((p) => p.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    centerLat = (minLat + maxLat) / 2;
    centerLng = (minLng + maxLng) / 2;
    // Seleccionar el zoom más cercano que contenga todos los marcadores con margen
    for (let z = 18; z >= 10; z--) {
      const world = Math.pow(2, z) * 256;
      const dx = ((maxLng - minLng) / 360) * world;
      const toY0 = (la) => {
        const rad = (la * Math.PI) / 180;
        return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * world;
      };
      const dy = Math.abs(toY0(minLat) - toY0(maxLat));
      if (dx <= cssW - 56 && dy <= cssH - 56) { zoom = z; break; }
    }
  } else if (pines.length === 1) {
    centerLat = pines[0].lat;
    centerLng = pines[0].lng;
    zoom = 17;
  }

  const dpr = 2;
  const tw = Math.round(cssW * dpr);
  const th = Math.round(cssH * dpr);
  const n = Math.pow(2, zoom);
  const worldPx = n * 256;
  const toX = (lon) => ((lon + 180) / 360) * worldPx;
  const toY = (la) => {
    const rad = (la * Math.PI) / 180;
    return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * worldPx;
  };
  const cx = toX(centerLng);
  const cy = toY(centerLat);
  const left = cx - cssW / 2;
  const top = cy - cssH / 2;
  const tx0 = Math.floor(left / 256);
  const tx1 = Math.floor((left + cssW) / 256);
  const ty0 = Math.floor(top / 256);
  const ty1 = Math.floor((top + cssH) / 256);

  const cv = document.createElement("canvas");
  cv.width = tw;
  cv.height = th;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, tw, th);

  const maxIdx = n - 1;
  const cargarCapa = async (baseUrl) => {
    const tareas = [];
    for (let ty = ty0; ty <= ty1; ty++) {
      if (ty < 0 || ty > maxIdx) continue;
      for (let tx = tx0; tx <= tx1; tx++) {
        const txWrap = ((tx % n) + n) % n;
        const url = `${baseUrl}/${zoom}/${ty}/${txWrap}`;
        const dx = Math.round((tx * 256 - left) * dpr);
        const dy = Math.round((ty * 256 - top) * dpr);
        tareas.push(
          new Promise((res) => {
            const im = new Image();
            im.crossOrigin = "anonymous";
            im.onload = () => { ctx.drawImage(im, dx, dy, Math.ceil(256 * dpr), Math.ceil(256 * dpr)); res(true); };
            im.onerror = () => res(false);
            im.src = url;
          })
        );
      }
    }
    return Promise.all(tareas);
  };

  const okSat = await cargarCapa("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile");
  if (!okSat.some(Boolean)) {
    cv.width = 0; cv.height = 0;
    return null;
  }
  await cargarCapa("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile");

  if (pines.length > 0) {
    pines.forEach((p) => {
      const px = (toX(p.lng) - left) * dpr;
      const py = (toY(p.lat) - top) * dpr;
      ctx.beginPath();
      ctx.arc(px, py, 11 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = "#0f2c59";
      ctx.fill();
      ctx.lineWidth = 2.2 * dpr;
      ctx.strokeStyle = "#facc15";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = `900 ${Math.round(10 * dpr)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(p.num).slice(0, 3), px, py + 0.5 * dpr);
    });
  } else {
    ctx.beginPath();
    ctx.arc(tw / 2, th / 2, 7.5 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626";
    ctx.fill();
    ctx.lineWidth = 2.6 * dpr;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }

  const out = cv.toDataURL("image/png");
  cv.width = 0;
  cv.height = 0;
  return out;
}

async function descargarPortadaPresidencialPNG(obra, seleccionados) {
  const btn = document.getElementById("btnFeDescargarPortadaPNG");
  const slideOrig = document.getElementById("feLaminaPortada");
  if (!slideOrig || (btn && btn.disabled)) return;

  const htmlOrig = btn ? btn.innerHTML : "";
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">⏳ Generando HD…</span>`;
  }

  let canvas = null;
  try {
    const html2canvas = await cargarHtml2CanvasFE();
    if (document.fonts?.ready) {
      try { await document.fonts.ready; } catch {}
    }

    // 1. Pre-recortar fotos/etiquetas cover en base64 (fachada ajustada al cuadro 16:9 de la portada)
    const imgsMap = new Map();
    const imgsLive = Array.from(slideOrig.querySelectorAll("img"));
    let fallosExt = 0;

    await Promise.all(
      imgsLive.map(async (imgEl, idx) => {
        const src = imgEl.currentSrc || imgEl.getAttribute("src") || "";
        if (!src) return;
        imgEl.setAttribute("data-fe-exp-idx", String(idx));
        const cs = window.getComputedStyle(imgEl);
        const esFachada = Boolean(imgEl.closest(".fe-photo-slot"));
        const r = imgEl.getBoundingClientRect();
        const boxW = esFachada ? 310 : Math.max(24, Math.round(r.width));
        const boxH = esFachada ? 262 : Math.max(24, Math.round(r.height));
        if (cs.objectFit === "cover" || esFachada) {
          const cropped = await imagenADataUrlCoverFE(src, boxW * 2, boxH * 2);
          if (cropped) {
            imgsMap.set(String(idx), cropped);
          } else if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
            fallosExt++;
          }
        }
      })
    );

    // 2. Generar mapa satelital 2x exacto para el cuadro de la portada (independiente del ancho móvil)
    const mapaSnapUrl = await generarSnapshotMapaSatelitalFE(obra, seleccionados, 310, 262);

    // 3. Capturar únicamente la portada en 1344 x 756 px (2x = 2688 x 1512 px; respaldo 1.5x / 1.25x)
    const esMovil = window.innerWidth <= 768;
    const escalasIntento = esMovil ? [2, 1.5, 1.25] : [2, 1.5];
    let ultimoError = null;

    for (const sc of escalasIntento) {
      try {
        canvas = await html2canvas(slideOrig, {
          scale: sc,
          width: 1344,
          height: 756,
          windowWidth: 1400,
          windowHeight: 900,
          scrollX: 0,
          scrollY: 0,
          useCORS: true,
          allowTaint: false,
          backgroundColor: "#ffffff",
          logging: false,
          onclone: (doc) => {
            const sl = doc.getElementById("feLaminaPortada");
            if (!sl) return;
            sl.style.width = "1344px";
            sl.style.minWidth = "1344px";
            sl.style.maxWidth = "1344px";
            sl.style.height = "756px";
            sl.style.minHeight = "756px";
            sl.style.maxHeight = "756px";
            sl.style.display = "flex";
            sl.style.flexDirection = "column";
            sl.style.boxSizing = "border-box";
            sl.style.padding = "15px 24px 48px";
            sl.style.margin = "0";
            sl.style.border = "none";
            sl.style.borderRadius = "0";
            sl.style.boxShadow = "none";
            sl.style.backgroundColor = "#ffffff";
            sl.style.backgroundImage = 'url("./fondo-ficha-presidencial.jpg")';
            sl.style.backgroundSize = "100% 100%";
            sl.style.backgroundPosition = "center bottom";
            sl.style.backgroundRepeat = "no-repeat";

            // Forzar cuadrícula panorámica 2 columnas aunque se exporte desde teléfono
            const gm = sl.querySelector(".fe-grid-main");
            if (gm) {
              gm.style.flex = "1 1 0";
              gm.style.minHeight = "0";
              gm.style.gridTemplateColumns = "1.04fr 1fr";
              gm.style.alignItems = "stretch";
              gm.style.gap = "15px";
            }
            const colIzq = sl.querySelector(".fe-col-izq");
            const colDer = sl.querySelector(".fe-col-der");
            if (colIzq) { colIzq.style.height = "100%"; colIzq.style.minHeight = "0"; colIzq.style.justifyContent = "space-between"; colIzq.style.gap = "10px"; }
            if (colDer) { colDer.style.height = "100%"; colDer.style.minHeight = "0"; colDer.style.justifyContent = "space-between"; colDer.style.gap = "9px"; }

            const mc = sl.querySelector(".fe-media-card");
            if (mc) {
              mc.style.flex = "1.08 1 0";
              mc.style.height = "auto";
              mc.style.minHeight = "255px";
              mc.style.gridTemplateColumns = "1fr 1fr";
            }
            const ms = sl.querySelector(".fe-map-slot");
            const ps = sl.querySelector(".fe-photo-slot");
            if (ms) { ms.style.position = "relative"; ms.style.height = "100%"; ms.style.minHeight = "0"; }
            if (ps) { ps.style.position = "relative"; ps.style.height = "100%"; ps.style.minHeight = "0"; }
            const ec = sl.querySelector(".fe-eval-card");
            if (ec) {
              ec.style.flex = "0.92 1 0";
              ec.style.gridTemplateColumns = ec.classList.contains("con-cert") ? "266px 1fr" : "170px 1fr";
            }
            sl.querySelectorAll(".fe-doble-bloque").forEach((db) => {
              db.style.gridTemplateColumns = "1fr 1fr";
            });
            sl.querySelectorAll(".no-print-entrega").forEach((el) => { el.style.display = "none"; });
            sl.querySelectorAll(".fe-solo-print").forEach((el) => { el.style.display = "inline"; });

            sl.querySelectorAll("img[data-fe-exp-idx]").forEach((clImg) => {
              const key = clImg.getAttribute("data-fe-exp-idx");
              if (imgsMap.has(key)) {
                clImg.src = imgsMap.get(key);
                clImg.style.objectFit = "fill";
              }
            });

            const mm = doc.getElementById("feMiniMapa");
            if (mm) {
              mm.querySelectorAll(".leaflet-control-zoom, .leaflet-control-attribution").forEach((c) => { c.style.display = "none"; });
              if (mapaSnapUrl) {
                mm.innerHTML = `<img src="${mapaSnapUrl}" style="width:100%;height:100%;display:block;" alt="Mapa Satelital"/>`;
              }
            }
          }
        });
        if (canvas && canvas.width > 0 && canvas.height > 0) break;
      } catch (errTry) {
        ultimoError = errTry;
        canvas = null;
      }
    }

    if (!canvas) throw (ultimoError || new Error("Memoria insuficiente para generar la imagen."));

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("No se pudo codificar el archivo PNG.");

    const cod = sanitizarNombreArchivoFE(obra?.codigo || "FVR");
    const nom = sanitizarNombreArchivoFE(obra?.nombre || "obra");
    const fileName = `Ficha-Presidencial-${cod}-${nom}-Portada-HD.png`;

    const urlObj = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = urlObj;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(urlObj), 4000);

    const dimsTxt = `${canvas.width} × ${canvas.height} px`;
    mostrarAvisoExportFE(
      fallosExt > 0
        ? `Portada HD descargada (${dimsTxt}). ${fallosExt} foto(s) externa(s) no permitieron incrustarse.`
        : `Portada HD descargada (${dimsTxt})`
    );
  } catch (err) {
    mostrarAvisoExportFE("No se pudo generar la portada HD: " + (err?.message || "Intenta nuevamente."), true);
  } finally {
    slideOrig.querySelectorAll("img[data-fe-exp-idx]").forEach((el) => el.removeAttribute("data-fe-exp-idx"));
    if (canvas) { canvas.width = 0; canvas.height = 0; }
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = htmlOrig;
    }
  }
}

function renderLaminaFotosHtml(tituloEtapa, slotClave, obra, subUbicacion, fotosLista) {
  const top8 = (fotosLista || []).filter((f) => esUrlFotoValida(f.url)).slice(0, 8);
  const claseMosaic = top8.length > 6 ? "fe-fotos-mosaic cols-4" : "fe-fotos-mosaic";
  return `
    <article class="fe-slide">
      <div class="fe-header">
        <div class="fe-header-left">
          <div class="fe-header-bar"></div>
          <div>
            <span class="fe-fotos-etapa-tag">${escaparHtml(tituloEtapa)}</span>
            <h2 class="fe-header-title" style="font-size:1.25rem;">${escaparHtml(obra.nombre)}</h2>
            <div class="fe-header-sub">${escaparHtml(subUbicacion)}</div>
          </div>
        </div>
        <div class="fe-header-logo">
          <button type="button" class="secundario no-print-entrega btn-fe-elegir-slot" data-fe-slot="${escaparHtml(slotClave)}" style="padding:4px 9px; font-size:0.72rem; border-color:#e11d48; color:#e11d48;">🖼 Elegir del Banco (${top8.length}/8)</button>
          <img src="./logo-fvr-color.png" alt="Plan Venezuela Renace" class="fe-logo-fvr-color fotos" onerror="this.onerror=null; this.src='./Logo%20Vzla%20Renace.png';" />
        </div>
      </div>

      <div class="${claseMosaic}">
        ${top8.length
          ? top8
              .map(
                (f) => `
              <div class="fe-foto-tile">
                <img src="${escaparHtml(f.url)}" alt="${escaparHtml(f.leyenda || tituloEtapa)}" class="fe-img-zoom" />
                ${mostrarDescFotosEntrega && f.leyenda && f.leyenda !== "Evidencia de obra" ? `<span class="fe-foto-caption" title="${escaparHtml(f.leyenda)}">${escaparHtml(f.leyenda)}</span>` : ""}
              </div>
            `
              )
              .join("")
          : `<div class="btn-fe-elegir-slot" data-fe-slot="${escaparHtml(slotClave)}" style="grid-column:1/-1; text-align:center; padding:34px; color:#64748b; background:#f8fafc; border-radius:10px; border:1px dashed #cbd5e1; font-size:0.84rem; cursor:pointer;">
               <span class="no-print-entrega">Sin fotografías elegidas para <strong>${escaparHtml(tituloEtapa)}</strong>. Haz clic aquí para seleccionarlas del <strong>Banco de Imágenes</strong>.</span>
               <span class="fe-solo-print">Sin registro fotográfico cargado para esta etapa</span>
             </div>`}
      </div>
      <svg class="fe-print-wave-footer" viewBox="0 0 1024 44" preserveAspectRatio="none" aria-hidden="true"><path d="M0,4 L270,4 C300,4 308,33 342,33 L1024,33 L1024,44 L0,44 Z" fill="#1F4C87"/><path d="M540,29 L1024,29 L1024,33 L540,33 Z" fill="#D4A017"/><path d="M0,4 L270,4 C300,4 308,33 342,33 L540,33 L540,30 L345,30 C313,30 305,0 270,0 L0,0 Z" fill="#59B8E2"/></svg>
    </article>
  `;
}

export function renderizarArmadorEmbebidoEnEditarObra(obra = null) {
  const slot = document.getElementById("slotArmadorEntrega");
  if (!slot) return;

  const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!o) {
    slot.innerHTML = `<small style="color:var(--texto-suave);">Selecciona primero una obra arriba.</small>`;
    return;
  }

  sincronizarSeleccionConObra(o, false);
  const calc = calcularConsolidadoEntrega(o);
  const bloques = o.bloques || [];

  slot.innerHTML = `
    <div style="padding:12px 14px; border:1px solid #d4a017; border-radius:10px; background:var(--superficie-suave);">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <strong style="font-size:0.95rem; color:var(--primario);">Armador de Ficha de Entrega Presidencial (Completa o Parcial)</strong>
          <small style="display:block; color:var(--texto-suave);">Marca los edificios o casas que se entregarán en este acto. Todos los indicadores se recalculan automáticamente.</small>
        </div>
        <button type="button" id="btnAbrirFichaEntregaDesdeEdit" style="background:#0f2c59; padding:7px 14px; font-size:0.82rem;">
          Generar / Imprimir Ficha Presidencial 16:9 →
        </button>
      </div>

      ${bloques.length
        ? `
        <div style="margin-top:10px; display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          <button type="button" id="btnEmbSelTodas" class="secundario" style="padding:4px 9px; font-size:0.75rem;">Entrega Completa (${bloques.length})</button>
          <button type="button" id="btnEmbSelCulm" class="secundario" style="padding:4px 9px; font-size:0.75rem;">Solo Culminadas</button>
          <button type="button" id="btnEmbSelNinguna" class="secundario" style="padding:4px 9px; font-size:0.75rem;">Limpiar</button>
          <span class="badge ${calc.esParcial ? "badge-AMARILLO" : "badge-VERDE"}" style="font-size:0.72rem;">
            ${calc.esParcial ? `Entrega Parcial (${calc.seleccionados.length} de ${bloques.length})` : `Entrega Completa (${calc.seleccionados.length})`}
          </span>
        </div>
        <div class="fe-checks-blqs">
          ${bloques
            .map((b) => {
              const chk = seleccionBloquesIds.has(Number(b.id));
              return `
                <label class="fe-check-blq-item">
                  <input type="checkbox" class="chk-emb-entrega-blq" data-bid="${b.id}" ${chk ? "checked" : ""} />
                  <div>
                    <strong>${escaparHtml(b.bloque)}</strong>
                    <span class="badge badge-${escaparHtml(b.etiquetaClase || "GRIS")}" style="font-size:0.62rem; margin-left:4px;">${escaparHtml(b.etiquetaClase || "GRIS")}</span>
                    <small style="display:block; color:var(--texto-suave);">${b.unidadesTotal} unid. (${b.culminadas} culm.) · ${b.familias} fam.</small>
                  </div>
                </label>
              `;
            })
            .join("")}
        </div>
      `
        : `<div style="margin-top:10px; padding:9px 11px; border-radius:8px; background:#fef9c3; color:#854d0e; font-size:0.8rem;">Esta obra aún no tiene edificios o casas cargados individualmente. Regístralos en la pestaña <strong>Edificios / Casas</strong> para armar entregas parciales por edificación.</div>`}

      <div class="kpis-fila" style="margin-top:12px;">
        <div class="kpi-box"><small>Edif. / Aptos / Casas</small><div><strong>${calc.infra.edifExist} / ${calc.infra.aptosExist} / ${calc.infra.casasExist}</strong><small style="text-transform:none;">Culm.: ${calc.infra.edifCulm} edif · ${calc.infra.aptosCulm + calc.infra.casasCulm} viv.</small></div></div>
        <div class="kpi-box" style="border-top-color:#15803d;"><small>Impacto (Viv. / Fam.)</small><div><strong>${fmtNum(calc.impacto.viviendas)} viv. · ${fmtNum(calc.impacto.familias)} fam.</strong>${calc.impacto.personas > 0 ? `<small style="text-transform:none;">${fmtNum(calc.impacto.personas)} personas</small>` : ""}</div></div>
        <div class="kpi-box" style="border-top-color:#d97706;"><small>Familias en Resguardo</small><div><strong>Carp: ${calc.resguardo.famCarpas} · Camp: ${calc.resguardo.famCampamento} · Ref: ${calc.resguardo.famRefugio}</strong></div></div>
        <div class="kpi-box" style="border-top-color:#0369a1;"><small>Validado por Inspección</small><div><strong>${calc.ejecutor.frentes} frentes · ${calc.ejecutor.trabajadores} trab.</strong><small style="text-transform:none;">De la comunidad: ${calc.ejecutor.trabajadoresComunidad}</small></div></div>
      </div>
    </div>
  `;

  slot.querySelectorAll(".chk-emb-entrega-blq").forEach((c) => {
    c.addEventListener("change", () => {
      const bid = Number(c.getAttribute("data-bid"));
      if (c.checked) seleccionBloquesIds.add(bid);
      else seleccionBloquesIds.delete(bid);
      renderizarArmadorEmbebidoEnEditarObra(o);
    });
  });

  document.getElementById("btnEmbSelTodas")?.addEventListener("click", () => {
    seleccionBloquesIds = new Set(bloques.map((b) => Number(b.id)));
    renderizarArmadorEmbebidoEnEditarObra(o);
  });

  document.getElementById("btnEmbSelCulm")?.addEventListener("click", () => {
    seleccionBloquesIds = new Set(
      bloques.filter((b) => (Number(b.culminadas) || 0) > 0 || (Number(b.avanceNum) || 0) >= 100).map((b) => Number(b.id))
    );
    renderizarArmadorEmbebidoEnEditarObra(o);
  });

  document.getElementById("btnEmbSelNinguna")?.addEventListener("click", () => {
    seleccionBloquesIds = new Set();
    renderizarArmadorEmbebidoEnEditarObra(o);
  });

  document.getElementById("btnAbrirFichaEntregaDesdeEdit")?.addEventListener("click", () => {
    abrirFichaEntregaPresidencial(o);
  });
}

export async function renderizarFichaEntrega(obra = null, { forzarRecarga = false } = {}) {
  const root = document.getElementById("feRootPanel");
  if (!root) return;

  const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!o) {
    root.innerHTML = `
      <div class="fe-builder-bar no-print-entrega" style="background:#ffffff; border-color:#e2e8f0; border-radius:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div class="fvr-ficha-seg" role="tablist" aria-label="Tipo de ficha">
            ${window.FVR_PERMISOS?.puede?.("ficha_tecnica") !== false
              ? `<button type="button" id="btnFeIrTecnica" class="fvr-ficha-seg-btn">Técnica Integral</button>`
              : ""}
            ${window.FVR_PERMISOS?.puede?.("ficha_ejecutiva") !== false
              ? `<button type="button" id="btnFeIrEjecutiva" class="fvr-ficha-seg-btn">Ejecutiva 16:9</button>`
              : ""}
            <button type="button" class="fvr-ficha-seg-btn activa" disabled>Entrega Presidencial</button>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <button type="button" id="btnFeEditarObraVacia" class="fvr-tb-btn-neutro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Editar Obra / Edificios</span></button>
            <button type="button" id="btnFeImprimirVacia" class="fvr-tb-btn-primario"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg><span>Imprimir / PDF</span></button>
          </div>
        </div>
      </div>
      <div class="card" style="padding:32px 20px; text-align:center; border:1.5px dashed var(--borde, #cbd5e1); background:var(--superficie-suave, #f8fafc); color:var(--texto-suave);">
        <strong style="display:block; color:var(--primario); font-size:0.95rem; margin-bottom:6px;">Ninguna obra seleccionada todavía</strong>
        Usa los filtros superiores y elige la obra en el desplegable de arriba para cargar su <strong>Ficha de Entrega Presidencial</strong>.
      </div>
    `;
    document.getElementById("btnFeIrTecnica")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("tecnica"));
    document.getElementById("btnFeIrEjecutiva")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("ejecutiva"));
    document.getElementById("btnFeEditarObraVacia")?.addEventListener("click", () => {
      alert("Selecciona primero una obra en el desplegable superior para editarla.");
      window.FVR_APP?.enfocarSelectorObra?.();
    });
    document.getElementById("btnFeImprimirVacia")?.addEventListener("click", () => {
      alert("Selecciona primero una obra en el desplegable superior para imprimir su ficha.");
      window.FVR_APP?.enfocarSelectorObra?.();
    });
    return;
  }

  sincronizarSeleccionConObra(o, false);
  const calc = calcularConsolidadoEntrega(o);
  const bloques = o.bloques || [];
  const estadoNombre = VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(o.ubicacion?.estado)] || o.ubicacion?.estado || "VENEZUELA";
  const { municipio, parroquia } = separarMuniParroquia(o.ubicacion?.municipioParroquia);
  const subUbicacion = `PARROQUIA ${parroquia}, MUNICIPIO ${municipio}, EDO. ${estadoNombre}`.toUpperCase();

  // Determinar ámbito de fachada: urbanismo completo, o edificio/casa puntual cuando es entrega de 1 solo ítem
  const bloqueUnicoEnt = calc.seleccionados.length === 1 ? calc.seleccionados[0] : null;
  const claveAmbitoEnt = calc.esParcial && bloqueUnicoEnt ? `BLOQUE_${bloqueUnicoEnt.id}` : "CONSOLIDADO";
  const tipoFachadaCtx = (() => {
    if (bloqueUnicoEnt) {
      const esCasaB = String(bloqueUnicoEnt.tipoUnidad || "").toLowerCase().includes("casa");
      return esCasaB ? `fachada de la casa (${bloqueUnicoEnt.bloque})` : `fachada del edificio (${bloqueUnicoEnt.bloque})`;
    }
    if (calc.infra.edifExist === 0 && calc.infra.casasExist > 0) return "fachada de la casa / sector";
    if (calc.infra.edifExist === 1 && calc.infra.casasExist === 0) return "fachada del edificio";
    return "fachada del urbanismo";
  })();

  // Resolver selección compartida desde el Banco de Imágenes (obras_fichas_fotos_config)
  let cfgFotosEnt = window.FVR_BANCO_FOTOS?.obtenerConfigFicha
    ? await window.FVR_BANCO_FOTOS.obtenerConfigFicha(o.id, "ENTREGA", claveAmbitoEnt, forzarRecarga)
    : null;
  if (!cfgFotosEnt && claveAmbitoEnt !== "CONSOLIDADO" && window.FVR_BANCO_FOTOS?.obtenerConfigFicha) {
    cfgFotosEnt = await window.FVR_BANCO_FOTOS.obtenerConfigFicha(o.id, "ENTREGA", "CONSOLIDADO", false);
  }

  const todasFotos = (o.todasLasFotos || []).filter((f) => esUrlFotoValida(f.url));
  const mapaFotosId = new Map(todasFotos.filter((f) => f.id).map((f) => [Number(f.id), f]));

  const resolverLista = (ids, fallbackLista) => {
    if (Array.isArray(ids) && ids.length > 0) {
      const res = ids.map((id) => mapaFotosId.get(Number(id))).filter((f) => f && esUrlFotoValida(f.url));
      if (res.length > 0) return res;
    }
    return fallbackLista || [];
  };

  let fachadaObj = null;
  if (cfgFotosEnt?.foto_fachada_id && mapaFotosId.has(Number(cfgFotosEnt.foto_fachada_id))) {
    fachadaObj = mapaFotosId.get(Number(cfgFotosEnt.foto_fachada_id));
  } else {
    const fachadaDeBloque = bloqueUnicoEnt
      ? todasFotos.find((f) => Number(f.bloqueId) === Number(bloqueUnicoEnt.id) && String(f.categoria || "").toLowerCase() === "fachada") ||
        todasFotos.find((f) => Number(f.bloqueId) === Number(bloqueUnicoEnt.id))
      : null;
    const fachadaGeneral = todasFotos.find((f) => String(f.categoria || "").toLowerCase() === "fachada");
    fachadaObj =
      fachadaDeBloque ||
      fachadaGeneral ||
      todasFotos.find((f) => f.url === o.fotoPrincipal) ||
      todasFotos[0] ||
      null;
  }
  fotoFachadaElegidaUrl = fachadaObj?.url || "";

  const fotosAntes = resolverLista(cfgFotosEnt?.fotos_antes_ids, o.fotosPorEtapa?.antes || []);
  const fotosDurante = resolverLista(cfgFotosEnt?.fotos_durante_ids, o.fotosPorEtapa?.durante || []);
  const fotosDespues = resolverLista(cfgFotosEnt?.fotos_despues_ids, o.fotosPorEtapa?.despues || []);

  const subEntregaAuto = subtituloEntregaManual.trim()
    ? subtituloEntregaManual.trim().toUpperCase()
    : calc.esParcial
    ? `ENTREGA PARCIAL (${calc.seleccionados.map((b) => b.bloque).slice(0, 6).join(", ")}${calc.seleccionados.length > 6 ? "…" : ""})`
    : "";

  const lineaResguardo = (etiqueta, fam, pers) => {
    const persTxt = mostrarPersonasResguardo && pers > 0 ? ` (${fmtNum(pers)} personas)` : "";
    return `
      <div class="fe-resguardo-item">
        <strong>${escaparHtml(etiqueta)}: ${pad2(fam)}</strong>
        <span>${fam === 1 ? "01 familia" : `${pad2(fam)} familias`} en situación de resguardo.${escaparHtml(persTxt)}</span>
      </div>
    `;
  };

  root.innerHTML = `
    <div class="fe-builder-bar no-print-entrega" style="background:#ffffff; border-color:#e2e8f0; border-radius:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div class="fvr-ficha-seg" role="tablist" aria-label="Tipo de ficha">
          ${window.FVR_PERMISOS?.puede?.("ficha_tecnica") !== false
            ? `<button type="button" id="btnFeIrTecnica" class="fvr-ficha-seg-btn">Técnica Integral</button>`
            : ""}
          ${window.FVR_PERMISOS?.puede?.("ficha_ejecutiva") !== false
            ? `<button type="button" id="btnFeIrEjecutiva" class="fvr-ficha-seg-btn">Ejecutiva 16:9</button>`
            : ""}
          <button type="button" class="fvr-ficha-seg-btn activa" disabled>Entrega Presidencial</button>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          <button type="button" id="btnFeIrEditarBlq" class="fvr-tb-btn-neutro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Editar Obra / Edificios</span></button>
          <button type="button" id="btnFeAbrirBancoFotos" class="fvr-tb-btn-neutro">Fotos del Banco</button>
          <button type="button" id="btnFeToggleOpciones" class="fvr-tb-btn-neutro ${opcionesEntregaAbiertas ? "activo" : ""}" aria-expanded="${opcionesEntregaAbiertas ? "true" : "false"}">⚙ Opciones de entrega${calc.esParcial ? ` (Parcial ${calc.seleccionados.length}/${bloques.length})` : ""}</button>
          <select id="feSelModoImpresion" class="fe-sel-print-mode" title="Formato al imprimir o guardar PDF">
            <option value="slide169" ${modoImpresionFE === "slide169" ? "selected" : ""}>Panorámica 16:9</option>
            <option value="papel" ${modoImpresionFE === "papel" ? "selected" : ""}>Papel Carta / A4</option>
          </select>
          <button type="button" id="btnFeDescargarPortadaPNG" class="fvr-tb-btn-hd" title="Descargar solo la portada (Lámina 1) como imagen PNG de alta resolución (2688 × 1512 px)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg><span>Portada HD</span></button>
          <button type="button" id="btnFeImprimirPDF" class="fvr-tb-btn-primario"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg><span>Imprimir / PDF</span></button>
        </div>
      </div>

      <div id="feOpcionesAvanzadasWrap" class="${opcionesEntregaAbiertas ? "" : "oculto"}" style="margin-top:10px; padding-top:10px; border-top:1px solid #f1f5f9;">

      ${bloques.length
        ? `
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          <strong style="font-size:0.76rem;">Edificaciones en esta entrega:</strong>
          <button type="button" id="btnFeSelTodas" class="secundario" style="padding:3px 9px; font-size:0.74rem;">Entrega Completa (${bloques.length})</button>
          <button type="button" id="btnFeSelCulm" class="secundario" style="padding:3px 9px; font-size:0.74rem;">Solo Culminadas</button>
          <button type="button" id="btnFeSelNinguna" class="secundario" style="padding:3px 9px; font-size:0.74rem;">Limpiar</button>
          <span class="badge ${calc.esParcial ? "badge-AMARILLO" : "badge-VERDE"}" style="font-size:0.7rem;">
            ${calc.esParcial ? `Entrega Parcial: ${calc.seleccionados.length} de ${bloques.length}` : `Entrega Completa: ${calc.seleccionados.length}`}
          </span>
        </div>
        <div class="fe-checks-blqs">
          ${bloques
            .map((b) => {
              const chk = seleccionBloquesIds.has(Number(b.id));
              return `
                <label class="fe-check-blq-item">
                  <input type="checkbox" class="chk-fe-blq" data-bid="${b.id}" ${chk ? "checked" : ""} />
                  <div>
                    <strong>${escaparHtml(b.bloque)}</strong>
                    <span class="badge badge-${escaparHtml(b.etiquetaClase || "GRIS")}" style="font-size:0.62rem; margin-left:4px;">${escaparHtml(b.etiquetaClase || "GRIS")}</span>
                    <small style="display:block; color:var(--texto-suave);">${b.unidadesTotal} unid. (${b.culminadas} culm.) · ${b.familias} fam.</small>
                  </div>
                </label>
              `;
            })
            .join("")}
        </div>
      `
        : ""}

      <div class="grid-2" style="margin-top:10px; gap:8px;">
        <div>
          <label for="feInpSubtitulo" style="font-size:0.74rem;">Etiqueta de Fase / Acto (opcional)</label>
          <input id="feInpSubtitulo" type="text" value="${escaparHtml(subtituloEntregaManual)}" placeholder="Ej. FASE I Y II / ENTREGA PARCIAL TORRES 1-4" style="width:100%; padding:5px 8px; font-size:0.78rem;" />
        </div>
        <div style="display:flex; flex-direction:column; justify-content:flex-end;">
          <label style="font-size:0.74rem;">Curaduría Compartida (1 Fachada + hasta 8 fotos por etapa)</label>
          <div style="font-size:0.74rem; color:var(--texto-suave); padding:5px 8px; border:1px solid var(--borde); border-radius:7px; background:var(--superficie);">
            ${cfgFotosEnt?.updated_by_nombre
              ? `Editada por <strong>${escaparHtml(cfgFotosEnt.updated_by_nombre)}</strong> · Fachada: ${fotoFachadaElegidaUrl ? "✓" : "—"} · A:${Math.min(fotosAntes.length, 8)}/8 · D:${Math.min(fotosDurante.length, 8)}/8 · F:${Math.min(fotosDespues.length, 8)}/8`
              : `Usa <strong>🖼 Elegir Fotos del Banco</strong> para seleccionar 1 foto de fachada y hasta 8 fotos por etapa.`}
          </div>
        </div>
      </div>

      <div style="margin-top:9px; display:flex; gap:12px; flex-wrap:wrap; align-items:center; font-size:0.76rem;">
        <strong>Láminas a incluir en PDF:</strong>
        <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;">
          <input type="checkbox" id="feChkAntes" ${incluirLaminaAntes ? "checked" : ""} /> Fotos Antes (${Math.min(fotosAntes.length, 8)}/8)
        </label>
        <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;">
          <input type="checkbox" id="feChkDurante" ${incluirLaminaDurante ? "checked" : ""} /> Fotos Durante (${Math.min(fotosDurante.length, 8)}/8)
        </label>
        <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer;">
          <input type="checkbox" id="feChkDespues" ${incluirLaminaDespues ? "checked" : ""} /> Fotos Después (${Math.min(fotosDespues.length, 8)}/8)
        </label>
        <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer; color:#0369a1;">
          <input type="checkbox" id="feChkPersResg" ${mostrarPersonasResguardo ? "checked" : ""} /> Mostrar también personas en resguardo (opc.)
        </label>
        <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer; color:#0f2c59;">
          <input type="checkbox" id="feChkDescFotos" ${mostrarDescFotosEntrega ? "checked" : ""} /> Mostrar descripción de actividad en fotos
        </label>
        <label style="display:inline-flex; align-items:center; gap:5px; margin:0; cursor:pointer; color:#15803d; font-weight:700;">
          <input type="checkbox" id="feChkCertHab" ${mostrarCertificadoEntrega ? "checked" : ""} /> Incluir Certificado de Habitabilidad (Etiqueta Blanca)
        </label>
      </div>
      </div>
    </div>

    <div class="fe-slides-stack">
      <!-- LÁMINA 1: RESUMEN ENTREGA PRESIDENCIAL -->
      <article id="feLaminaPortada" class="fe-slide">
        <div class="fe-header">
          <div class="fe-header-left">
            <div class="fe-header-bar"></div>
            <div>
              <h1 class="fe-header-title">${escaparHtml(o.nombre)}${subEntregaAuto ? ` — ${escaparHtml(subEntregaAuto)}` : ""}</h1>
              <div class="fe-header-sub">${escaparHtml(subUbicacion)}</div>
            </div>
          </div>
          <div class="fe-header-logo">
            <img src="./logo-fvr-color.png" alt="Plan Venezuela Renace" class="fe-logo-fvr-color" onerror="this.onerror=null; this.src='./Logo%20Vzla%20Renace.png';" />
          </div>
        </div>

        <div class="fe-grid-main">
          <!-- COLUMNA IZQUIERDA -->
          <div class="fe-col-izq">
            <div class="fe-media-card">
              <div class="fe-map-slot">
                <div id="feMiniMapa"></div>
              </div>
              <div class="fe-photo-slot">
                ${fotoFachadaElegidaUrl
                  ? `<img src="${escaparHtml(fotoFachadaElegidaUrl)}" alt="${escaparHtml(fachadaObj?.leyenda || `Foto de ${tipoFachadaCtx} — ${o.nombre}`)}" class="fe-img-zoom" />
                     <button type="button" class="fe-fachada-btn-quick no-print-entrega btn-fe-elegir-slot" data-fe-slot="fachada" title="Elegir foto de ${escaparHtml(tipoFachadaCtx)}">🖼 Cambiar Fachada</button>`
                  : `<div class="btn-fe-elegir-slot" data-fe-slot="fachada" style="height:100%; display:flex; align-items:center; justify-content:center; padding:12px; text-align:center; color:#64748b; font-size:0.78rem; cursor:pointer;"><span class="no-print-entrega">Haz clic para elegir la foto de <strong>${escaparHtml(tipoFachadaCtx)}</strong> del <strong>Banco de Imágenes</strong></span><span class="fe-solo-print">Sin fotografía asignada</span></div>`}
              </div>
            </div>

            <div class="fe-eval-card ${mostrarCertificadoEntrega ? "con-cert" : ""}">
              <div class="fe-eval-col-etq">
                ${(() => {

                  if (mostrarCertificadoEntrega) {
                    const etqDiag = calc.etiquetas.filter((e) => e !== "BLANCA");
                    const listaIzq = etqDiag.length ? etqDiag : calc.etiquetas;
                    const esUnoAUno = listaIzq.length === 1;
                    return `
                      <div class="fe-etq-flujo ${esUnoAUno ? "uno-a-uno" : "multi-izq"}">
                        <!-- Fila 1: Títulos alineados sobre la misma línea base -->
                        <div class="fe-eval-lbl fe-flujo-tit">EVALUACIÓN DE HABITABILIDAD:</div>
                        <div></div>
                        <div class="fe-eval-lbl fe-flujo-tit" style="color:#15803d;">CERTIFICADO HABITABLE</div>

                        <!-- Fila 2: Etiqueta(s) y Certificado nivelados horizontalmente con la flecha al centro -->
                        <div class="fe-flujo-card-slot">
                          <div class="fe-etq-stack ${listaIzq.length > 1 ? "multi" : ""}">
                            ${listaIzq.map((etq) => renderTarjetaEtiquetaHabitabilidad(etq)).join("")}
                          </div>
                        </div>
                        <div class="fe-etq-flecha" aria-hidden="true">→</div>
                        <div class="fe-flujo-card-slot">
                          <div class="fe-etq-img-wrap">
                            <img src="${CERT_HABITABILIDAD_IMG}" alt="Certificado de Habitabilidad — Plan Venezuela Renace" class="fe-etq-img fe-img-zoom" />
                          </div>
                        </div>

                        <!-- Fila 3: Píldora y fechas debajo sin desplazar las etiquetas -->
                        <div class="fe-flujo-pie">
                          <div class="fe-fecha-insp fe-fecha-flujo">
                            INSPECCIÓN:
                            <strong>${escaparHtml(fmtFechaDMY(calc.fechas.inspeccion))}</strong>
                          </div>
                        </div>
                        <div></div>
                        <div class="fe-flujo-pie">
                          <span class="fe-cert-pill-ok">✓ 100% HABITABLE</span>
                          <div class="fe-fecha-insp fe-fecha-flujo">
                            ENTREGA:
                            <strong>${escaparHtml(fmtFechaDMY(calc.fechas.culminacion))}</strong>
                          </div>
                        </div>
                      </div>
                    `;
                  }
                  return `
                    <div class="fe-eval-lbl">EVALUACIÓN DE HABITABILIDAD:</div>
                    <div class="fe-etq-stack ${calc.etiquetas.length > 1 ? "multi" : ""}">
                      ${calc.etiquetas.map((etq) => renderTarjetaEtiquetaHabitabilidad(etq)).join("")}
                    </div>
                    <div class="fe-fecha-insp">
                      FECHA DE INSPECCIÓN:
                      <strong>${escaparHtml(fmtFechaDMY(calc.fechas.inspeccion))}</strong>
                    </div>
                  `;
                })()}
              </div>

              <div class="fe-resguardo-list">
                ${lineaResguardo("FAMILIAS EN CARPAS", calc.resguardo.famCarpas, calc.resguardo.persCarpas)}
                ${lineaResguardo("FAMILIAS EN CAMPAMENTO", calc.resguardo.famCampamento, calc.resguardo.persCampamento)}
                ${lineaResguardo("FAMILIAS EN REFUGIO SOLIDARIO", calc.resguardo.famRefugio, calc.resguardo.persRefugio)}
                <div class="fe-resguardo-item">
                  <strong>FAMILIAS EN SUS VIVIENDAS:</strong>
                  <span>${fmtNum(calc.resguardo.famEnViviendas || 0)} familia(s) durante la intervención${calc.resguardo.situacion ? ` · ${escaparHtml(calc.resguardo.situacion)}` : ""}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- COLUMNA DERECHA -->
          <div class="fe-col-der">
            <div class="fe-sec-box">
              <div class="fe-sec-titulo">📍 UBICACIÓN</div>
              <div class="fe-ubi-grid">
                <div><strong>ESTADO:</strong> ${escaparHtml(estadoNombre)}</div>
                <div><strong>PARROQUIA:</strong> ${escaparHtml(parroquia)}</div>
                <div><strong>SECTOR/ID:</strong> ${escaparHtml(calc.sector)}</div>
                <div><strong>MUNICIPIO:</strong> ${escaparHtml(municipio)}</div>
                <div style="grid-column:1/-1;"><strong>DIRECCIÓN:</strong> ${escaparHtml(o.ubicacion?.referencia || "—")}</div>
              </div>
            </div>

            <div class="fe-sec-box">
              <div class="fe-sec-titulo">🏢 INFRAESTRUCTURA INTERVENIDA</div>
              <table class="fe-infra-table">
                <thead>
                  <tr>
                    <th></th>
                    <th>EXISTENTES</th>
                    <th>INTERVENIDOS</th>
                    <th>CULMINADOS</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>EDIFICIOS</td>
                    <td>${pad2(calc.infra.edifExist)}</td>
                    <td>${pad2(calc.infra.edifInterv)}</td>
                    <td>${pad2(calc.infra.edifCulm)}</td>
                  </tr>
                  <tr>
                    <td>APARTAMENTOS</td>
                    <td>${fmtNum(calc.infra.aptosExist)}</td>
                    <td>${fmtNum(calc.infra.aptosInterv)}</td>
                    <td>${fmtNum(calc.infra.aptosCulm)}</td>
                  </tr>
                  <tr>
                    <td>CASAS</td>
                    <td>${fmtNum(calc.infra.casasExist)}</td>
                    <td>${fmtNum(calc.infra.casasInterv)}</td>
                    <td>${fmtNum(calc.infra.casasCulm)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="fe-doble-bloque">
              <div class="fe-mini-card">
                <div class="fe-mini-card-tit">IMPACTO</div>
                <div class="fe-kpi-3">
                  <div><strong>${fmtNum(calc.impacto.viviendas)}</strong><small>VIVIENDAS</small></div>
                  <div><strong>${fmtNum(calc.impacto.familias)}</strong><small>FAMILIAS</small></div>
                  <div><strong>${calc.impacto.personas > 0 ? fmtNum(calc.impacto.personas) : "—"}</strong><small>PERSONAS</small></div>
                </div>
              </div>
              <div class="fe-mini-card">
                <div class="fe-mini-card-tit ejecutor">EJECUTOR: ${escaparHtml(ejecutorEntregaManual)}</div>
                <div class="fe-kpi-3">
                  <div><strong>${fmtNum(calc.ejecutor.frentes)}</strong><small>FRENTES DE TRABAJO</small></div>
                  <div><strong>${fmtNum(calc.ejecutor.trabajadores)}</strong><small>TRABAJADORES</small></div>
                  <div><strong>${fmtNum(calc.ejecutor.trabajadoresComunidad)}</strong><small>TRABAJADORES DE LA COMUNIDAD</small></div>
                </div>
              </div>
            </div>

            <div class="fe-doble-bloque">
              <div class="fe-mini-card">
                <div class="fe-mini-card-tit">DETALLES DE EJECUCIÓN</div>
                <div class="fe-kpi-3 fechas">
                  <div><strong>${escaparHtml(fmtFechaDMY(calc.fechas.inicio))}</strong><small>FECHA DE INICIO</small></div>
                  <div><strong>${escaparHtml(fmtFechaDMY(calc.fechas.culminacion))}</strong><small>FECHA DE CULMINACIÓN</small></div>
                  <div><strong>${calc.fechas.dias !== null ? `${calc.fechas.dias} DÍAS` : "—"}</strong><small>TIEMPO DE EJECUCIÓN</small></div>
                </div>
              </div>
              <div class="fe-mini-card">
                <div class="fe-mini-card-tit">ORGANIZACIÓN COMUNITARIA</div>
                <div class="fe-org-com">
                  <div>• <strong>Comuna:</strong> ${escaparHtml(calc.organizacion.comuna)}</div>
                  <div>• <strong>Consejo Comunal:</strong> ${escaparHtml(calc.organizacion.consejoComunal)}</div>
                  ${calc.organizacion.condominio && calc.organizacion.condominio !== "0"
                    ? `<div>• <strong>Condominio:</strong> ${escaparHtml(calc.organizacion.condominio)}</div>`
                    : ""}
                  <div style="margin-top:3px;">
                    • <strong>Emprendimientos:</strong> ${fmtNum(calc.organizacion.emprendimientos)} &nbsp;
                    • <strong>Comités:</strong> ${fmtNum(calc.organizacion.comites)} &nbsp;
                    • <strong>Locales:</strong> ${fmtNum(calc.organizacion.locales)}
                  </div>
                </div>
              </div>
            </div>

            <div class="fe-actividades-box">
              <div class="fe-mini-card-tit" style="margin-bottom:2px;">DETALLES DE EJECUCIÓN (ACTIVIDADES VALIDADAS POR INSPECCIÓN)</div>
              ${calc.actividades.length
                ? `<ul class="fe-actividades-grid">
                    ${calc.actividades.slice(0, 18).map((a) => `<li>${escaparHtml(a)}</li>`).join("")}
                  </ul>`
                : `<div style="text-align:center; padding:8px; color:#64748b; font-size:0.74rem;"><span class="no-print-entrega">Sin actividades validadas registradas aún (la Empresa las carga en <strong>Avances y Validación</strong> y las valida Inspección).</span><span class="fe-solo-print">Sin actividades validadas registradas</span></div>`}
            </div>
          </div>
        </div>
        <svg class="fe-print-wave-footer" viewBox="0 0 1024 44" preserveAspectRatio="none" aria-hidden="true"><path d="M0,4 L270,4 C300,4 308,33 342,33 L1024,33 L1024,44 L0,44 Z" fill="#1F4C87"/><path d="M540,29 L1024,29 L1024,33 L540,33 Z" fill="#D4A017"/><path d="M0,4 L270,4 C300,4 308,33 342,33 L540,33 L540,30 L345,30 C313,30 305,0 270,0 L0,0 Z" fill="#59B8E2"/></svg>
      </article>

      ${incluirLaminaAntes ? renderLaminaFotosHtml("FOTOS ANTES:", "antes", o, subUbicacion, fotosAntes) : ""}
      ${incluirLaminaDurante ? renderLaminaFotosHtml("FOTOS DURANTE:", "durante", o, subUbicacion, fotosDurante) : ""}
      ${incluirLaminaDespues ? renderLaminaFotosHtml("FOTOS DESPUÉS:", "despues", o, subUbicacion, fotosDespues) : ""}
    </div>
  `;

  // Bindings del armador
  root.querySelectorAll(".chk-fe-blq").forEach((c) => {
    c.addEventListener("change", () => {
      const bid = Number(c.getAttribute("data-bid"));
      if (c.checked) seleccionBloquesIds.add(bid);
      else seleccionBloquesIds.delete(bid);
      renderizarFichaEntrega(o);
      renderizarArmadorEmbebidoEnEditarObra(o);
    });
  });

  document.getElementById("btnFeSelTodas")?.addEventListener("click", () => {
    seleccionBloquesIds = new Set(bloques.map((b) => Number(b.id)));
    renderizarFichaEntrega(o);
    renderizarArmadorEmbebidoEnEditarObra(o);
  });

  document.getElementById("btnFeSelCulm")?.addEventListener("click", () => {
    seleccionBloquesIds = new Set(
      bloques.filter((b) => (Number(b.culminadas) || 0) > 0 || (Number(b.avanceNum) || 0) >= 100).map((b) => Number(b.id))
    );
    renderizarFichaEntrega(o);
    renderizarArmadorEmbebidoEnEditarObra(o);
  });

  document.getElementById("btnFeSelNinguna")?.addEventListener("click", () => {
    seleccionBloquesIds = new Set();
    renderizarFichaEntrega(o);
    renderizarArmadorEmbebidoEnEditarObra(o);
  });

  document.getElementById("feInpSubtitulo")?.addEventListener("change", (e) => {
    subtituloEntregaManual = e.target.value;
    renderizarFichaEntrega(o);
  });

  const abrirBancoEntrega = (slotIni = "fachada") => {
    window.FVR_BANCO_FOTOS?.abrirSelectorParaFicha?.({
      obra: o,
      tipoFicha: "ENTREGA",
      claveAmbito: claveAmbitoEnt,
      ambitoLabel: calc.esParcial
        ? (bloqueUnicoEnt ? `Entrega Parcial (${bloqueUnicoEnt.bloque})` : `Entrega Parcial (${calc.seleccionados.length} edif.)`)
        : "Entrega Completa (Urbanismo)",
      bloqueIdsPreferidos: [...seleccionBloquesIds],
      slotInicial: slotIni,
      onGuardado: async () => {
        await renderizarFichaEntrega(o, { forzarRecarga: true });
      }
    });
  };

  document.getElementById("btnFeAbrirBancoFotos")?.addEventListener("click", () => abrirBancoEntrega("fachada"));
  root.querySelectorAll(".btn-fe-elegir-slot").forEach((el) => {
    el.addEventListener("click", () => {
      abrirBancoEntrega(el.getAttribute("data-fe-slot") || "fachada");
    });
  });

  document.getElementById("feChkAntes")?.addEventListener("change", (e) => {
    incluirLaminaAntes = Boolean(e.target.checked);
    renderizarFichaEntrega(o);
  });
  document.getElementById("feChkDurante")?.addEventListener("change", (e) => {
    incluirLaminaDurante = Boolean(e.target.checked);
    renderizarFichaEntrega(o);
  });
  document.getElementById("feChkDespues")?.addEventListener("change", (e) => {
    incluirLaminaDespues = Boolean(e.target.checked);
    renderizarFichaEntrega(o);
  });
  document.getElementById("feChkPersResg")?.addEventListener("change", (e) => {
    mostrarPersonasResguardo = Boolean(e.target.checked);
    renderizarFichaEntrega(o);
  });
  document.getElementById("feChkDescFotos")?.addEventListener("change", (e) => {
    mostrarDescFotosEntrega = Boolean(e.target.checked);
    renderizarFichaEntrega(o);
  });
  document.getElementById("feChkCertHab")?.addEventListener("change", (e) => {
    mostrarCertificadoEntrega = Boolean(e.target.checked);
    renderizarFichaEntrega(o);
  });

  document.getElementById("btnFeIrEditarBlq")?.addEventListener("click", () => {
    window.FVR_APP?.abrirEditarObra?.("edificios");
  });

  document.getElementById("btnFeIrTecnica")?.addEventListener("click", () => {
    window.FVR_APP?.mostrarVista?.("tecnica");
  });

  document.getElementById("btnFeIrEjecutiva")?.addEventListener("click", () => {
    window.FVR_APP?.mostrarVista?.("ejecutiva");
  });

  document.getElementById("btnFeToggleOpciones")?.addEventListener("click", () => {
    opcionesEntregaAbiertas = !opcionesEntregaAbiertas;
    document.getElementById("feOpcionesAvanzadasWrap")?.classList.toggle("oculto", !opcionesEntregaAbiertas);
    const btnO = document.getElementById("btnFeToggleOpciones");
    if (btnO) {
      btnO.classList.toggle("activo", opcionesEntregaAbiertas);
      btnO.setAttribute("aria-expanded", opcionesEntregaAbiertas ? "true" : "false");
    }
  });

  document.getElementById("feSelModoImpresion")?.addEventListener("change", (ev) => {
    modoImpresionFE = ev.target.value === "papel" ? "papel" : "slide169";
    try { localStorage.setItem(PRINT_MODE_KEY_FE, modoImpresionFE); } catch {}
  });
  document.getElementById("btnFeDescargarPortadaPNG")?.addEventListener("click", () => {
    descargarPortadaPresidencialPNG(o, calc.seleccionados);
  });
  document.getElementById("btnFeImprimirPDF")?.addEventListener("click", imprimirFichaEntregaPDF);

  root.querySelectorAll(".fe-img-zoom").forEach((img) => {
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

  pintarMapaSatelitalEntrega(o, calc.seleccionados);
}

function abrirFichaEntregaPresidencial(obra = null) {
  const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (window.FVR_APP?.mostrarVista) {
    window.FVR_APP.mostrarVista("entrega");
  } else {
    const panel = document.getElementById("panelFichaEntregaFVR");
    if (panel) {
      panel.classList.remove("oculto");
      renderizarFichaEntrega(o);
    }
  }
  document.getElementById("panelFichaEntregaFVR")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

window.FVR_FICHA_ENTREGA = {
  renderizar: renderizarFichaEntrega,
  renderizarArmadorEmbebido: renderizarArmadorEmbebidoEnEditarObra,
  abrir: abrirFichaEntregaPresidencial
};

function iniciarModuloFichaEntrega() {
  inyectarEstilosFichaEntrega();
  crearInterfazFichaEntrega();
  window.FVR_PERMISOS?.reaplicar?.();

  window.addEventListener("fvr:obra-seleccionada", (e) => {
    const o = e.detail?.obraActual || null;
    sincronizarSeleccionConObra(o, true);
    const panel = document.getElementById("panelFichaEntregaFVR");
    if (panel && !panel.classList.contains("oculto")) {
      renderizarFichaEntrega(o);
    }
    const tabEnt = document.getElementById("vistaEditObraEntrega");
    const panelEd = document.getElementById("panelEditarObraGeneral");
    if (panelEd && !panelEd.classList.contains("oculto") && tabEnt && !tabEnt.classList.contains("oculto")) {
      renderizarArmadorEmbebidoEnEditarObra(o);
    }
  });

  window.addEventListener("fvr:datos-cargados", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const o = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    const panel = document.getElementById("panelFichaEntregaFVR");
    if (panel && !panel.classList.contains("oculto") && o) {
      renderizarFichaEntrega(o, { forzarRecarga: true });
    }
  });

  window.addEventListener("fvr:ficha-fotos-actualizada", (e) => {
    const det = e.detail || {};
    const o = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    const panel = document.getElementById("panelFichaEntregaFVR");
    if (o && Number(o.id) === Number(det.obraId) && det.tipoFicha === "ENTREGA" && panel && !panel.classList.contains("oculto")) {
      renderizarFichaEntrega(o, { forzarRecarga: true });
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloFichaEntrega);
} else {
  iniciarModuloFichaEntrega();
}
