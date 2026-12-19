// mod-sala-situacional.js — Bloque 6: Sala Situacional Presidencial (Nivel 4 · Político)
// Consolida en tiempo real la data oficial validada de FVR en formato ejecutivo panorámico 16:9 listo para proyección e impresión PDF horizontal.
import { supabase } from "./supabase-api.js";
import { VE_ESTADOS_ETIQUETAS, normalizarEstadoVE } from "./ve-geo.js";

const COLORES_ETQ_SALA = {
  BLANCA: { label: "Blanca · Cert. FVR", fill: "#e2e8f0", stroke: "#0f2c59", pillBg: "#f8fafc", pillText: "#0f2c59" },
  VERDE: { label: "Verde · Habitable (CPH)", fill: "#16a34a", stroke: "#14532d", pillBg: "#dcfce7", pillText: "#166534" },
  AMARILLO: { label: "Amarilla · Alerta (CPH)", fill: "#eab308", stroke: "#854d0e", pillBg: "#fef9c3", pillText: "#854d0e" },
  ROJO: { label: "Roja · Crítico (CPH)", fill: "#dc2626", stroke: "#7f1d1d", pillBg: "#fee2e2", pillText: "#991b1b" },
  GRIS: { label: "Gris · Pendiente CPH", fill: "#64748b", stroke: "#334155", pillBg: "#f1f5f9", pillText: "#475569" }
};

let dominioSalaActivo = "contratadas"; // "contratadas" | "entes" | "consolidado"
let estadoFiltroSala = "";
let tipoFiltroSala = "";
let etiquetaFiltroSala = "";
let modoSemaforoSala = "obras"; // "obras" | "bloques"
let obraDestacadaIdSala = "";
let ccoFiltroCategoriaTabla = "";
let ccoFiltroEstatusTabla = "";
let ccoFiltroUsoTabla = "";
let ccoBuscarTabla = "";

let alertasSalaCache = [];
let partidasSalaCache = [];
let expedientesSalaCache = [];
let oacSolSalaCache = [];
let oacActSalaCache = [];
let oacPsicoAggSala = { total: 0, abiertos: 0, cerrados: 0, alto_riesgo: 0 };
let entesCatSalaCache = [];
let obrasEntesSalaCache = [];
let procuraSalaCache = [];
let nominasSalaCache = [];
let operativoActivoSala = null;
let reportesOpActivoSala = [];
let avancesValSalaCache = [];
let fotosAdjSalaCache = [];
let mapaAvanceObraSala = {};
let cargandoSalaEnCurso = false;
let ultimaActualizacionSala = null;

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function esUrlImagenValida(url) {
  const s = String(url || "").trim();
  return /^https?:\/\//i.test(s);
}

function fmtNum(n) {
  return (Number(n) || 0).toLocaleString("es-VE");
}

function fmtPct(n, dec = 2) {
  return `${(Number(n) || 0).toFixed(dec).replace(".", ",")}%`;
}

function fmtFechaCorta(iso) {
  if (!iso || iso === "Por definir" || iso === "—") return "Por definir";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

function fmtFechaHoraAhora(d = new Date()) {
  return d.toLocaleString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function obtenerSemanaISO(fechaStr) {
  const d = fechaStr ? new Date(`${String(fechaStr).slice(0, 10)}T12:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const copia = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dia = copia.getUTCDay() || 7;
  copia.setUTCDate(copia.getUTCDate() + 4 - dia);
  const inicioAnio = new Date(Date.UTC(copia.getUTCFullYear(), 0, 1));
  const sem = Math.ceil(((copia - inicioAnio) / 86400000 + 1) / 7);
  return `${copia.getUTCFullYear()}-W${String(sem).padStart(2, "0")}`;
}

function claseEtiquetaSala(cls) {
  const u = String(cls || "").toUpperCase().trim();
  if (u === "ROJO" || u === "AMARILLO" || u === "VERDE" || u === "BLANCA" || u === "GRIS") return u;
  return "GRIS";
}

function diasHastaFecha(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const hoy = new Date();
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((target.getTime() - base.getTime()) / 86400000);
}

function inyectarEstilosSalaSituacional() {
  if (document.getElementById("estilosSalaSituacionalFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosSalaSituacionalFVR";
  st.textContent = `
    #btnToggleSalaSituacional {
      border-bottom: 2.5px solid #d4a017 !important;
      font-weight: 800 !important;
      background: linear-gradient(135deg, rgba(212, 160, 23, 0.2), rgba(15, 44, 89, 0.15));
    }

    #panelSalaSituacional {
      max-width: 1460px;
    }

    .sala-shell {
      background: var(--superficie, #ffffff);
      border-radius: 16px;
      border: 1px solid var(--borde, #dbe3ee);
      box-shadow: 0 12px 32px rgba(9, 29, 60, 0.12);
      overflow: hidden;
    }

    .sala-tricolor-bar {
      height: 6px;
      background: linear-gradient(90deg, #facc15 0%, #facc15 33.3%, #1e3a8a 33.3%, #1e3a8a 66.6%, #dc2626 66.6%, #dc2626 100%);
    }

    .sala-hero {
      background: linear-gradient(125deg, #071936 0%, #0f2c59 58%, #163d7a 100%);
      color: #ffffff;
      padding: 18px 22px;
      border-bottom: 4px solid #d4a017;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 14px;
    }

    .sala-hero-marca {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }

    .sala-hero-logos {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-right: 12px;
      border-right: 1px solid rgba(255, 255, 255, 0.25);
    }

    .sala-hero-logos img {
      height: 44px;
      width: auto;
      object-fit: contain;
    }

    .sala-hero-titulos h2 {
      margin: 0;
      font-size: 1.32rem;
      font-weight: 900;
      letter-spacing: 0.6px;
      color: #ffffff;
      line-height: 1.15;
    }

    .sala-hero-titulos p {
      margin: 3px 0 0;
      font-size: 0.82rem;
      color: #fde68a;
      font-weight: 600;
    }

    .sala-hero-meta {
      text-align: right;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 6px;
    }

    .sala-pill-corte {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 12px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(250, 204, 21, 0.55);
      color: #ffffff;
      font-size: 0.76rem;
      font-weight: 700;
    }

    .sala-dot-live {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #22c55e;
      box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.3);
    }

    .sala-dominios-bar {
      padding: 10px 20px;
      background: #0b2447;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      border-bottom: 1px solid rgba(250, 204, 21, 0.3);
    }

    .sala-dominios-tabs {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .sala-dom-btn {
      padding: 7px 14px !important;
      border-radius: 999px !important;
      border: 1px solid rgba(255, 255, 255, 0.25) !important;
      background: rgba(255, 255, 255, 0.08) !important;
      color: #e2e8f0 !important;
      font-size: 0.79rem !important;
      font-weight: 800 !important;
      cursor: pointer;
    }

    .sala-dom-btn.activa {
      background: #d4a017 !important;
      color: #091d3c !important;
      border-color: #fde68a !important;
    }

    .sala-comparativa-d1-d2 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }

    @media (max-width: 960px) {
      .sala-comparativa-d1-d2 { grid-template-columns: 1fr; }
    }

    .sala-controles-bar {
      padding: 12px 20px;
      background: var(--superficie-suave, #f8fafc);
      border-bottom: 1px solid var(--borde, #dbe3ee);
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .sala-filtros-grupo {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
      flex: 1;
    }

    .sala-filtros-grupo select {
      min-width: 170px;
      padding: 6px 10px;
      font-size: 0.82rem;
      font-weight: 600;
    }

    .sala-acciones-grupo {
      display: flex;
      gap: 7px;
      flex-wrap: wrap;
      align-items: center;
    }

    .sala-cuerpo {
      padding: 18px 20px 22px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .sala-kpis-6 {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 10px;
    }

    .sala-kpi-card {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #dbe3ee);
      border-top: 4px solid #0f2c59;
      border-radius: 12px;
      padding: 12px 13px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 4px;
    }

    .sala-kpi-card.destacada {
      background: linear-gradient(145deg, #0f2c59 0%, #173e7c 100%);
      color: #ffffff;
      border-top-color: #d4a017;
      border-color: #0f2c59;
    }

    .sala-kpi-card.destacada small,
    .sala-kpi-card.destacada .sala-kpi-sub {
      color: #dbeafe !important;
    }

    .sala-kpi-card small {
      font-size: 0.68rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: var(--texto-suave, #475569);
    }

    .sala-kpi-val {
      font-size: 1.55rem;
      font-weight: 900;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }

    .sala-kpi-sub {
      font-size: 0.74rem;
      color: var(--texto-suave, #475569);
      line-height: 1.3;
    }

    .sala-barra-mini {
      height: 7px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.28);
      overflow: hidden;
      display: flex;
      margin-top: 4px;
    }

    .sala-grid-2 {
      display: grid;
      grid-template-columns: 1.35fr 1fr;
      gap: 14px;
      align-items: stretch;
    }

    .sala-grid-2-eq {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 14px;
      align-items: stretch;
    }

    .sala-bloque {
      background: var(--superficie, #ffffff);
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 12px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .sala-bloque-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--borde, #dbe3ee);
    }

    .sala-bloque-hdr h4 {
      margin: 0;
      font-size: 0.94rem;
      font-weight: 800;
      color: var(--primario, #0f2c59);
    }

    .sala-pill-toggle-wrap {
      display: inline-flex;
      background: var(--superficie-suave, #f1f5f9);
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 999px;
      padding: 2px;
      gap: 2px;
    }

    .sala-pill-toggle {
      padding: 3px 10px !important;
      border-radius: 999px !important;
      border: none !important;
      background: transparent !important;
      color: var(--texto-suave, #475569) !important;
      font-size: 0.72rem !important;
      font-weight: 700 !important;
      cursor: pointer;
    }

    .sala-pill-toggle.activa {
      background: #0f2c59 !important;
      color: #ffffff !important;
    }

    .sala-donut-layout {
      display: grid;
      grid-template-columns: 168px 1fr;
      gap: 14px;
      align-items: center;
    }

    .sala-leyenda-etq {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sala-leyenda-fila {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding: 5px 8px;
      border-radius: 8px;
      border: 1px solid transparent;
      cursor: pointer;
      font-size: 0.8rem;
      transition: background 0.12s ease;
    }

    .sala-leyenda-fila:hover {
      background: var(--superficie-suave, #f1f5f9);
      border-color: var(--borde, #dbe3ee);
    }

    .sala-leyenda-fila.seleccionada {
      background: rgba(212, 160, 23, 0.16);
      border-color: #d4a017;
    }

    .sala-tabla-territorial {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.8rem;
    }

    .sala-tabla-territorial th {
      text-align: left;
      font-size: 0.7rem;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      padding: 7px 8px;
      background: #0f2c59;
      color: #ffffff;
    }

    .sala-tabla-territorial td {
      padding: 7px 8px;
      border-bottom: 1px solid var(--borde, #dbe3ee);
    }

    .sala-tabla-territorial tbody tr {
      cursor: pointer;
      transition: background 0.12s ease;
    }

    .sala-tabla-territorial tbody tr:hover {
      background: rgba(15, 44, 89, 0.06);
    }

    .sala-tabla-territorial tbody tr.fila-est-activa {
      background: rgba(212, 160, 23, 0.16);
      font-weight: 700;
    }

    .sala-riesgo-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .sala-mini-box {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #dbe3ee);
      border-left: 4px solid #0f2c59;
      border-radius: 9px;
      padding: 9px 11px;
      font-size: 0.79rem;
    }

    .sala-mini-box small {
      display: block;
      font-size: 0.67rem;
      font-weight: 800;
      text-transform: uppercase;
      color: var(--texto-suave, #475569);
    }

    .sala-vitrina-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }

    .sala-obra-card {
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 11px;
      overflow: hidden;
      background: var(--superficie-suave, #f8fafc);
      display: flex;
      flex-direction: column;
    }

    .sala-fotos-par {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2px;
      background: #0f172a;
      height: 155px;
    }

    .sala-fotos-unica {
      background: #0f172a;
      height: 155px;
      position: relative;
    }

    .sala-foto-slot {
      position: relative;
      overflow: hidden;
      height: 100%;
    }

    .sala-foto-slot img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      cursor: zoom-in;
    }

    .sala-foto-tag {
      position: absolute;
      left: 6px;
      top: 6px;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 0.65rem;
      font-weight: 800;
      letter-spacing: 0.3px;
      color: #ffffff;
      background: rgba(9, 29, 60, 0.84);
      border: 1px solid rgba(255, 255, 255, 0.35);
    }

    .sala-foto-tag.antes { background: rgba(180, 83, 9, 0.9); }
    .sala-foto-tag.despues { background: rgba(21, 128, 61, 0.92); }
    .sala-foto-tag.durante { background: rgba(29, 78, 216, 0.88); }

    .sala-obra-body {
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      flex: 1;
    }

    .sala-pie-oficial {
      padding: 10px 20px;
      background: #091d3c;
      color: #cbd5e1;
      font-size: 0.74rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      border-top: 2px solid #d4a017;
    }

    .cco-cat-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 8px; margin-bottom: 10px; }
    .cco-cat-card { background: var(--superficie-suave, #f8fafc); border: 1.5px solid var(--borde, #dbe3ee); border-left: 4px solid #0f2c59; border-radius: 9px; padding: 8px 10px; cursor: pointer; transition: transform 0.12s ease, border-color 0.12s ease, background 0.12s ease; }
    .cco-cat-card:hover { transform: translateY(-1px); border-color: #0f2c59; }
    .cco-cat-card.activa { background: rgba(212, 160, 23, 0.16); border-color: #d4a017; border-left-color: #d4a017; }
    .cco-cat-card small { display: block; font-size: 0.68rem; font-weight: 800; text-transform: uppercase; color: var(--texto-suave, #475569); }
    .cco-cat-card strong { font-size: 1.15rem; color: var(--primario, #0f2c59); }

    /* Modo Proyección Pantalla Completa */
    #panelSalaSituacional:fullscreen {
      background: #e2e8f0;
      padding: 12px;
      overflow-y: auto;
      max-width: 100%;
    }

    @media (max-width: 1180px) {
      .sala-kpis-6 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .sala-grid-2, .sala-grid-2-eq { grid-template-columns: 1fr; }
      .sala-vitrina-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    @media (max-width: 720px) {
      .sala-kpis-6 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .sala-donut-layout { grid-template-columns: 1fr; justify-items: center; }
      .sala-vitrina-grid { grid-template-columns: 1fr; }
      .sala-riesgo-grid { grid-template-columns: 1fr; }
      .sala-hero-meta { align-items: flex-start; text-align: left; }
    }

    /* Impresión Limpia 16:9 Horizontal (PDF Presidencial) */
    @media print {
      body.imprimiendo-sala-situacional * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body.imprimiendo-sala-situacional .topbar,
      body.imprimiendo-sala-situacional .barra-simulador-fvr,
      body.imprimiendo-sala-situacional .controles-barra,
      body.imprimiendo-sala-situacional main.contenedor,
      body.imprimiendo-sala-situacional #panelLogPublicoObra,
      body.imprimiendo-sala-situacional #bannerReporteEspecialObra,
      body.imprimiendo-sala-situacional #avisoAlcanceRol,
      body.imprimiendo-sala-situacional #btnSoporteFlotanteFVR,
      body.imprimiendo-sala-situacional #modalSoporteFVR,
      body.imprimiendo-sala-situacional .sala-controles-bar,
      body.imprimiendo-sala-situacional .no-print-sala {
        display: none !important;
      }
      body.imprimiendo-sala-situacional #contenedorModulosExtra {
        display: block !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-sala-situacional #contenedorModulosExtra > *:not(#panelSalaSituacional) {
        display: none !important;
      }
      body.imprimiendo-sala-situacional #panelSalaSituacional {
        display: block !important;
        max-width: 100% !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-sala-situacional .sala-shell {
        box-shadow: none !important;
        border: 1px solid #cbd5e1 !important;
        border-radius: 8px !important;
      }
      body.imprimiendo-sala-situacional .sala-kpis-6 {
        grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-sala-situacional .sala-grid-2 {
        grid-template-columns: 1.35fr 1fr !important;
      }
      body.imprimiendo-sala-situacional .sala-grid-2-eq {
        grid-template-columns: 1.25fr 1fr !important;
      }
      body.imprimiendo-sala-situacional .sala-vitrina-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-sala-situacional .sala-bloque,
      body.imprimiendo-sala-situacional .sala-obra-card {
        break-inside: avoid;
      }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazSalaSituacional() {
  inyectarEstilosSalaSituacional();
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnToggleSalaSituacional")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleSalaSituacional";
    btn.textContent = "CCO (Control Operaciones)";
    btn.title = "CCO — Centro de Control de Operaciones (Balance Ejecutivo y Listado por Categorías)";

    const refInicio = document.getElementById("btnVistaMapaInicio");
    if (refInicio && refInicio.nextSibling) {
      barra.insertBefore(btn, refInicio.nextSibling);
    } else {
      barra.appendChild(btn);
    }

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelSalaSituacional");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosSalaSituacional();
      }
    });
  }

  if (!document.getElementById("panelSalaSituacional")) {
    const sec = document.createElement("section");
    sec.id = "panelSalaSituacional";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="sala-shell">
        <div class="sala-tricolor-bar"></div>

        <div class="sala-hero">
          <div class="sala-hero-marca">
            <div class="sala-hero-logos">
              <img src="./logo-presidencia-blanco.png" alt="Despacho de la Presidencia" onerror="this.style.display='none'" />
              <img src="./logo-fvr-blanco.png" alt="Fundación Venezuela Renace" onerror="this.style.display='none'" />
            </div>
            <div class="sala-hero-titulos">
              <h2>CCO — CENTRO DE CONTROL DE OPERACIONES</h2>
              <p>Fundación Venezuela Renace · Balance Ejecutivo Nacional y Listado de Obras por Categorías</p>
            </div>
          </div>

          <div class="sala-hero-meta">
            <span class="sala-pill-corte">
              <span class="sala-dot-live" aria-hidden="true"></span>
              <span id="salaFechaCorteTxt">Corte en vivo</span>
            </span>
            <small id="salaAlcanceBadgeTxt" style="color:#e2e8f0; font-size:0.76rem; font-weight:600;">
              Alcance: Consolidado Nacional (Todas las Entidades)
            </small>
          </div>
        </div>

        <div class="sala-dominios-bar">
          <div class="sala-dominios-tabs">
            <button type="button" id="btnSalaDomContratadas" class="sala-dom-btn activa">1. Obras Contratadas (Dominio 1)</button>
            <button type="button" id="btnSalaDomEntes" class="sala-dom-btn">2. Entes Adscritos y Procura (Dominio 2)</button>
            <button type="button" id="btnSalaDomConsolidado" class="sala-dom-btn">3. Consolidado Total FVR (D1 + D2 + OAC)</button>
          </div>
          <small id="salaDomSubtitulo" style="color:#fde68a; font-size:0.75rem; font-weight:600;">
            Vista activa: Dominio 1 — Obras Contratadas
          </small>
        </div>

        <div class="sala-controles-bar">
          <div class="sala-filtros-grupo">
            <select id="salaFiltroEstado" aria-label="Filtrar Sala Situacional por Estado">
              <option value="">Todo el País (Consolidado Nacional)</option>
            </select>
            <select id="salaFiltroTipo" aria-label="Filtrar Sala Situacional por Tipo de Obra">
              <option value="">Todas las Categorías de Obra</option>
            </select>
            <select id="salaFiltroEtiqueta" aria-label="Filtrar Sala Situacional por Etiqueta">
              <option value="">Todas las Etiquetas</option>
              <option value="BLANCA">Blanca — Cert. Habitabilidad FVR</option>
              <option value="VERDE">Verde — Habitable (CPH)</option>
              <option value="AMARILLO">Amarilla — Alerta (CPH)</option>
              <option value="ROJO">Roja — Crítico (CPH)</option>
              <option value="GRIS">Gris — Pendiente CPH</option>
            </select>
            <button type="button" id="btnSalaLimpiarFiltros" class="secundario oculto" style="padding:5px 10px; font-size:0.78rem;">Ver Todo el País</button>
          </div>

          <div class="sala-acciones-grupo">
            <button type="button" id="btnSalaRefrescar" class="secundario" style="padding:6px 11px; font-size:0.78rem;">Actualizar</button>
            <button type="button" id="btnSalaPantallaCompleta" class="secundario" style="padding:6px 11px; font-size:0.78rem; border-color:#0f2c59; color:#0f2c59;">Proyección 16:9</button>
            <button type="button" id="btnSalaImprimirPdf" style="background:#b45309; padding:6px 13px; font-size:0.79rem;">Imprimir / PDF 16:9</button>
            <button type="button" id="btnCerrarSalaSituacional" class="secundario" style="padding:6px 11px; font-size:0.78rem;">Cerrar</button>
          </div>
        </div>

        <div class="sala-cuerpo">
          <!-- CINTILLO EN VIVO DE OPERATIVO / CONTINGENCIA ACTIVA -->
          <div id="salaBannerOperativoVivo" class="oculto"></div>

          <!-- FILA 1: CINTILLO DE IMPACTO NACIONAL -->
          <div id="salaKpisPrincipales" class="sala-kpis-6"></div>

          <!-- BLOQUE COMPARATIVO 3 DOMINIOS (VISIBLE EN ENTES ADSCRITOS Y CONSOLIDADO TOTAL FVR) -->
          <div id="salaBloqueDominiosComparativa" class="oculto"></div>

          <!-- FILA 2: EVOLUCIÓN SEMANAL + SEMÁFORO DE HABITABILIDAD -->
          <div class="sala-grid-2">
            <div class="sala-bloque">
              <div class="sala-bloque-hdr">
                <div>
                  <h4>Ritmo de Ejecución Semanal Validado (Δ)</h4>
                  <small id="salaCurvaSub" style="color:var(--texto-suave); font-size:0.75rem;">Tendencia consolidada de cortes semanales validados</small>
                </div>
                <span id="salaDeltaNacionalPill" class="badge badge-NEUTRO">Calculando...</span>
              </div>
              <div id="salaCurvaSemanalWrap" style="overflow-x:auto;"></div>
              <div id="salaTramosAvanceWrap"></div>
            </div>

            <div class="sala-bloque">
              <div class="sala-bloque-hdr">
                <div>
                  <h4>Semáforo de Habitabilidad (CPH / FVR)</h4>
                  <small style="color:var(--texto-suave); font-size:0.75rem;">Haz clic en cualquier color para filtrar toda la sala</small>
                </div>
                <div class="sala-pill-toggle-wrap no-print-sala">
                  <button type="button" id="btnSalaSemObras" class="sala-pill-toggle activa">Por Obras</button>
                  <button type="button" id="btnSalaSemBloques" class="sala-pill-toggle">Por Edif./Bloques</button>
                </div>
              </div>
              <div id="salaDonutHabitabilidad" class="sala-donut-layout"></div>
            </div>
          </div>

          <!-- FILA 3: CONSOLIDADO TERRITORIAL + GESTIÓN DE RIESGOS Y ENTREGAS -->
          <div class="sala-grid-2-eq">
            <div class="sala-bloque">
              <div class="sala-bloque-hdr">
                <div>
                  <h4>Consolidado Territorial por Entidad Federal</h4>
                  <small style="color:var(--texto-suave); font-size:0.75rem;">Haz clic en una entidad para enfocar sus indicadores (clic de nuevo para vista nacional)</small>
                </div>
              </div>
              <div style="overflow-x:auto;">
                <table class="sala-tabla-territorial">
                  <thead>
                    <tr>
                      <th>Entidad Federal</th>
                      <th>Obras</th>
                      <th>Viviendas</th>
                      <th>Culm. / Entr.</th>
                      <th>Familias</th>
                      <th>Avance Prom.</th>
                    </tr>
                  </thead>
                  <tbody id="salaTablaEstadosBody"></tbody>
                </table>
              </div>
            </div>

            <div class="sala-bloque">
              <div class="sala-bloque-hdr">
                <div>
                  <h4>Control Ejecutivo de Riesgos, Partidas y Entregas</h4>
                  <small style="color:var(--texto-suave); font-size:0.75rem;">Alertas críticas, trámites contractuales y expedientes en tiempo real</small>
                </div>
              </div>
              <div id="salaControlRiesgosGrid" class="sala-riesgo-grid"></div>
              <div id="salaListasPrioritarias" style="display:flex; flex-direction:column; gap:8px;"></div>
            </div>
          </div>

          <!-- FILA 4: LISTADO DE OBRAS POR CATEGORÍAS (CCO) -->
          <div class="sala-bloque" id="ccoBloqueListadoCategorias">
            <div class="sala-bloque-hdr">
              <div>
                <h4>Listado de Obras por Categorías</h4>
                <small style="color:var(--texto-suave); font-size:0.75rem;">Haz clic en una categoría para ver su listado completo, filtrar por estatus/uso o abrir la ficha de cada obra.</small>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;" class="no-print-sala">
                <button type="button" id="btnCcoExportarCategoriasCsv" class="secundario" style="padding:5px 10px; font-size:0.76rem;">Exportar Listado (.csv)</button>
              </div>
            </div>
            <div id="ccoCardsCategorias" class="cco-cat-cards"></div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;" class="no-print-sala">
              <select id="ccoFiltroEstatusListado" style="min-width:165px; padding:5px 8px; font-size:0.79rem;">
                <option value="">Todos los estatus</option>
                <option value="en_ejecucion">En ejecución</option>
                <option value="culminada">Culminada</option>
                <option value="planificada">Planificada</option>
                <option value="paralizada">Paralizada</option>
                <option value="entregada">Entregada</option>
              </select>
              <select id="ccoFiltroUsoListado" style="min-width:185px; padding:5px 8px; font-size:0.79rem;">
                <option value="">Todos los usos / destinos</option>
              </select>
              <input id="ccoBuscarListado" type="search" placeholder="Buscar por código SEG, nombre, supervisor o contratista..." style="flex:1; min-width:210px; padding:5px 9px; font-size:0.79rem;" />
              <small id="ccoConteoListadoTxt" style="color:var(--texto-suave); font-weight:700;"></small>
            </div>
            <div style="overflow-x:auto; max-height:460px;">
              <table class="sala-tabla-territorial">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Categoría / Uso</th>
                    <th>Obra y Ubicación</th>
                    <th>Etiqueta(s)</th>
                    <th>Estatus</th>
                    <th>Supervisor(es)</th>
                    <th>Metas</th>
                    <th>Avance</th>
                    <th class="no-print-sala">Fichas</th>
                  </tr>
                </thead>
                <tbody id="ccoTablaObrasCategoriaBody">
                  <tr><td colspan="9">Cargando listado por categorías...</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- FILA 5: VITRINA DE OBRAS EMBLEMÁTICAS (ANTES VS. DESPUÉS) -->
          <div class="sala-bloque">
            <div class="sala-bloque-hdr">
              <div>
                <h4>Vitrina de Obras Emblemáticas · Comparativa Antes vs. Después</h4>
                <small style="color:var(--texto-suave); font-size:0.75rem;">Evidencias fotográficas curadas listas para proyección en pase de revista (clic en la imagen para ampliar)</small>
              </div>
              <select id="salaSelectObraDestacada" class="no-print-sala" style="min-width:250px; max-width:360px; padding:5px 9px; font-size:0.78rem;">
                <option value="">— Selección automática de obras emblemáticas —</option>
              </select>
            </div>
            <div id="salaVitrinaObrasGrid" class="sala-vitrina-grid"></div>
          </div>
        </div>

        <div class="sala-pie-oficial">
          <span><strong>FUNDACIÓN VENEZUELA RENACE</strong> · Sistema de Ejecución de Seguimiento y Control de Obras</span>
          <span id="salaPieResumenTxt">Cifras oficiales validadas en tiempo real</span>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    document.getElementById("btnCerrarSalaSituacional")?.addEventListener("click", () => {
      if (document.fullscreenElement === sec) {
        document.exitFullscreen?.().catch(() => {});
      }
      sec.classList.add("oculto");
    });

    document.getElementById("btnSalaRefrescar")?.addEventListener("click", async () => {
      await window.FVR_APP?.recargarDatos?.();
      await cargarDatosSalaSituacional();
    });

    document.getElementById("btnSalaPantallaCompleta")?.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else {
          await sec.requestFullscreen();
        }
      } catch {
        alert("Tu navegador bloqueó el modo pantalla completa. Puedes pulsar F11 para proyectar en 16:9.");
      }
    });

    document.getElementById("btnSalaImprimirPdf")?.addEventListener("click", imprimirSalaSituacional16x9);

    document.getElementById("btnSalaDomContratadas")?.addEventListener("click", () => cambiarDominioSala("contratadas"));
    document.getElementById("btnSalaDomEntes")?.addEventListener("click", () => cambiarDominioSala("entes"));
    document.getElementById("btnSalaDomConsolidado")?.addEventListener("click", () => cambiarDominioSala("consolidado"));

    document.getElementById("salaFiltroEstado")?.addEventListener("change", (e) => {
      estadoFiltroSala = e.target.value || "";
      renderizarSalaSituacional();
    });

    document.getElementById("salaFiltroTipo")?.addEventListener("change", (e) => {
      tipoFiltroSala = e.target.value || "";
      renderizarSalaSituacional();
    });

    document.getElementById("salaFiltroEtiqueta")?.addEventListener("change", (e) => {
      etiquetaFiltroSala = e.target.value || "";
      renderizarSalaSituacional();
    });

    document.getElementById("btnSalaLimpiarFiltros")?.addEventListener("click", () => {
      estadoFiltroSala = "";
      tipoFiltroSala = "";
      etiquetaFiltroSala = "";
      obraDestacadaIdSala = "";
      const sE = document.getElementById("salaFiltroEstado");
      const sT = document.getElementById("salaFiltroTipo");
      const sQ = document.getElementById("salaFiltroEtiqueta");
      const sO = document.getElementById("salaSelectObraDestacada");
      if (sE) sE.value = "";
      if (sT) sT.value = "";
      if (sQ) sQ.value = "";
      if (sO) sO.value = "";
      renderizarSalaSituacional();
    });

    document.getElementById("btnSalaSemObras")?.addEventListener("click", () => {
      modoSemaforoSala = "obras";
      document.getElementById("btnSalaSemObras")?.classList.add("activa");
      document.getElementById("btnSalaSemBloques")?.classList.remove("activa");
      renderizarSalaSituacional();
    });

    document.getElementById("btnSalaSemBloques")?.addEventListener("click", () => {
      modoSemaforoSala = "bloques";
      document.getElementById("btnSalaSemBloques")?.classList.add("activa");
      document.getElementById("btnSalaSemObras")?.classList.remove("activa");
      renderizarSalaSituacional();
    });

    document.getElementById("salaSelectObraDestacada")?.addEventListener("change", (e) => {
      obraDestacadaIdSala = e.target.value || "";
      renderizarVitrinaEmblematica(obtenerObrasFiltradasSala());
    });
    document.getElementById("ccoFiltroEstatusListado")?.addEventListener("change", (e) => {
      ccoFiltroEstatusTabla = e.target.value || "";
      renderizarListadoObrasPorCategoriaCCO(obtenerObrasFiltradasSala());
    });
    document.getElementById("ccoFiltroUsoListado")?.addEventListener("change", (e) => {
      ccoFiltroUsoTabla = e.target.value || "";
      renderizarListadoObrasPorCategoriaCCO(obtenerObrasFiltradasSala());
    });
    document.getElementById("ccoBuscarListado")?.addEventListener("input", (e) => {
      ccoBuscarTabla = e.target.value || "";
      renderizarListadoObrasPorCategoriaCCO(obtenerObrasFiltradasSala());
    });
    document.getElementById("btnCcoExportarCategoriasCsv")?.addEventListener("click", () => {
      exportarListadoCategoriasCcoCsv(obtenerObrasFiltradasSala());
    });

    // Click en imágenes de la vitrina para ampliar con el visor global si existe
    sec.addEventListener("click", (e) => {
      const img = e.target.closest(".sala-foto-slot img");
      if (!img || !img.src) return;
      const modal = document.getElementById("visorFotoAmpliada");
      const vImg = document.getElementById("visorFotoImg");
      const vPie = document.getElementById("visorFotoPie");
      if (modal && vImg && vPie) {
        vImg.src = img.src;
        vPie.textContent = img.alt || "Evidencia fotográfica FVR";
        modal.classList.remove("oculto");
      } else {
        window.open(img.src, "_blank", "noopener");
      }
    });
  }
}

function imprimirSalaSituacional16x9() {
  let stPage = document.getElementById("estiloPaginaHorizontalSala");
  if (!stPage) {
    stPage = document.createElement("style");
    stPage.id = "estiloPaginaHorizontalSala";
    stPage.textContent = "@media print { @page { size: landscape; margin: 7mm; } }";
    document.head.appendChild(stPage);
  }
  document.body.classList.add("imprimiendo-sala-situacional");

  const limpiar = () => {
    document.body.classList.remove("imprimiendo-sala-situacional");
    document.getElementById("estiloPaginaHorizontalSala")?.remove();
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  setTimeout(() => {
    window.print();
    // Respaldo por si el navegador no dispara afterprint
    setTimeout(limpiar, 1500);
  }, 60);
}

function cambiarDominioSala(dom) {
  dominioSalaActivo = dom;
  document.getElementById("btnSalaDomContratadas")?.classList.toggle("activa", dom === "contratadas");
  document.getElementById("btnSalaDomEntes")?.classList.toggle("activa", dom === "entes");
  document.getElementById("btnSalaDomConsolidado")?.classList.toggle("activa", dom === "consolidado");
  const sub = document.getElementById("salaDomSubtitulo");
  if (sub) {
    sub.textContent =
      dom === "entes"
        ? "Vista activa: Dominio 2 — Obras por Entes Adscritos, Procura de Materiales y Nóminas"
        : dom === "consolidado"
        ? "Vista activa: Consolidado Total FVR — Obras Contratadas + Entes Adscritos + Impacto OAC"
        : "Vista activa: Dominio 1 — Obras Contratadas";
  }
  poblarFiltrosSala();
  renderizarSalaSituacional();
}

function mapearObraEnteComoSala(raw, mapaEntes) {
  const ente = mapaEntes.get(Number(raw.ente_id));
  const aptos = Number(raw.n_apartamentos) || 0;
  const casas = Number(raw.n_casas) || 0;
  const culm = Number(raw.viviendas_culminadas) || 0;
  const entr = Math.min(culm, Number(raw.viviendas_entregadas) || 0);
  const pct = Number(raw.avance_fisico_pct) || 0;
  const sem = claseEtiquetaSala(raw.semaforo);
  return {
    id: `ENT_${raw.id}`,
    _esEnte: true,
    _rawEnteId: Number(raw.ente_id),
    _enteNombre: ente?.nombre || "Ente Adscrito",
    _enteSiglas: ente?.siglas || ente?.nombre || "Ente",
    codigo: raw.codigo_obra || `ENT-${raw.id}`,
    nombre: raw.nombre || "Obra Ente Adscrito",
    estatus: raw.estatus_obra || "en_ejecucion",
    categoriaObra: raw.categoria_obra || "Habitabilidad",
    etiquetaClase: sem,
    etiqueta: sem,
    ubicacion: {
      estado: normalizarEstadoVE(raw.estado_geografico || "CARACAS"),
      municipioParroquia: raw.municipio || "—"
    },
    cronograma: {
      inicio: raw.fecha_inicio || "Por definir",
      culminacion: raw.fecha_culminacion || "Por definir",
      entrega: raw.fecha_entrega || "Por definir"
    },
    metricas: {
      avanceNum: pct,
      avanceTexto: `${pct.toFixed(2).replace(".", ",")}%`,
      deltaSemanal: null,
      diasSinReporte: null,
      edificios: Number(raw.n_edificios) || 0,
      apartamentos: aptos,
      casas,
      totalViviendas: aptos + casas,
      familias: Number(raw.familias_beneficiadas) || 0,
      habitantes: Number(raw.habitantes_beneficiados) || 0,
      personal: Number(raw.cantidad_personal) || 0,
      viviendas: {
        culminadas: culm,
        entregadas: entr,
        pendientesEntregar: Math.max(0, culm - entr)
      }
    },
    bloques: [],
    fotoPrincipal: null,
    galeriaFotos: []
  };
}

function obtenerObrasAutorizadasSala() {
  const contratadas = window.FVR_APP?.obtenerEstado?.()?.todas || [];
  if (dominioSalaActivo === "contratadas") return contratadas;
  const mapaEntes = new Map(entesCatSalaCache.map((e) => [Number(e.id), e]));
  const entesMapeadas = (obrasEntesSalaCache || []).map((r) => mapearObraEnteComoSala(r, mapaEntes));
  if (dominioSalaActivo === "entes") return entesMapeadas;
  return [...contratadas, ...entesMapeadas];
}

function obtenerObrasFiltradasSala() {
  const todas = obtenerObrasAutorizadasSala();
  return todas.filter((o) => {
    if (estadoFiltroSala && normalizarEstadoVE(o.ubicacion?.estado) !== normalizarEstadoVE(estadoFiltroSala)) {
      return false;
    }
    if (tipoFiltroSala && String(o.categoriaObra || "Habitabilidad") !== tipoFiltroSala) {
      return false;
    }
    if (etiquetaFiltroSala) {
      const listaE = Array.isArray(o.etiquetasClase) && o.etiquetasClase.length ? o.etiquetasClase.map(claseEtiquetaSala) : [claseEtiquetaSala(o.etiquetaClase)];
      if (!listaE.includes(etiquetaFiltroSala)) return false;
    }
    return true;
  });
}

function poblarFiltrosSala() {
  const todas = obtenerObrasAutorizadasSala();

  const selEst = document.getElementById("salaFiltroEstado");
  if (selEst) {
    const conteoEst = {};
    for (const o of todas) {
      const est = normalizarEstadoVE(o.ubicacion?.estado || "CARACAS");
      conteoEst[est] = (conteoEst[est] || 0) + 1;
    }
    const clavesEst = Object.keys(conteoEst).sort((a, b) =>
      (VE_ESTADOS_ETIQUETAS[a] || a).localeCompare(VE_ESTADOS_ETIQUETAS[b] || b, "es")
    );
    selEst.innerHTML =
      `<option value="">Todo el País — Consolidado Nacional (${todas.length} obras)</option>` +
      clavesEst
        .map((k) => `<option value="${escaparHtml(k)}">${escaparHtml(VE_ESTADOS_ETIQUETAS[k] || k)} (${conteoEst[k]})</option>`)
        .join("");
    selEst.value = estadoFiltroSala && conteoEst[estadoFiltroSala] ? estadoFiltroSala : "";
  }

  const selTipo = document.getElementById("salaFiltroTipo");
  if (selTipo) {
    const tipos = Array.from(new Set(todas.map((o) => String(o.categoriaObra || "Habitabilidad")))).sort((a, b) =>
      a.localeCompare(b, "es")
    );
    selTipo.innerHTML =
      `<option value="">Todos los Tipos de Obra</option>` +
      tipos.map((t) => `<option value="${escaparHtml(t)}">${escaparHtml(t)}</option>`).join("");
    selTipo.value = tipoFiltroSala && tipos.includes(tipoFiltroSala) ? tipoFiltroSala : "";
  }

  const selEtq = document.getElementById("salaFiltroEtiqueta");
  if (selEtq) {
    selEtq.value = etiquetaFiltroSala || "";
  }
}

async function cargarDatosSalaSituacional() {
  if (cargandoSalaEnCurso) return;
  cargandoSalaEnCurso = true;

  const todasD1 = window.FVR_APP?.obtenerEstado?.()?.todas || [];
  const idsAut = new Set(todasD1.map((o) => Number(o.id)));

  poblarFiltrosSala();
  renderizarSalaSituacional(); // Pintado inmediato con data en memoria mientras llegan consultas complementarias

  try {
    const [
      resAlertas, resPartidas, resExp, resAvances, resAdj,
      resOacSol, resOacAct, resOacPsi,
      resEntesCat, resObrasEntes, resProcura, resNominas, resOpAct
    ] = await Promise.all([
      supabase.from("obras_alertas_paralizaciones").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.from("obras_solicitudes_partidas").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.from("obras_expediente_documentos").select("id, obra_id, estatus, fecha_vencimiento, titulo").limit(400),
      supabase
        .from("avances_diarios")
        .select("id, obra_id, fecha, semana_iso, avance_acumulado_pct, validacion, tipo_reporte, descripcion")
        .order("fecha", { ascending: true })
        .limit(1000),
      supabase
        .from("avance_adjuntos")
        .select("id, avance_id, nombre, storage_path, etapa, mostrar_en_ficha, es_principal")
        .order("id", { ascending: false })
        .limit(500),
      supabase.from("oac_solicitudes").select("id, obra_id, estado_geografico, estatus").limit(300),
      supabase.from("oac_actividades").select("id, obra_id, estado_geografico, familias_atendidas, personas_atendidas, cantidad_ayudas").limit(300),
      supabase.rpc("oac_resumen_psicosocial_agregado"),
      supabase.from("entes_adscritos").select("id, nombre, siglas, activo").order("nombre"),
      supabase.from("obras_entes_adscritos").select("*").limit(300),
      supabase.from("entes_procura_materiales").select("id, ente_id, obra_ente_id, estatus, moneda, monto_estimado").limit(400),
      supabase.from("entes_nominas").select("id, ente_id, obra_ente_id, estatus, cantidad_trabajadores, moneda, monto_solicitado, monto_aprobado").limit(400),
      supabase.from("operativos_reporte_fvr").select("*").eq("estatus", "ACTIVO").order("created_at", { ascending: false }).limit(1)
    ]);
    operativoActivoSala = !resOpAct?.error && resOpAct?.data?.length ? resOpAct.data[0] : null;
    if (operativoActivoSala) {
      const rRepsOp = await supabase
        .from("reportes_rapidos_fvr")
        .select("id, codigo_obra, estatus_novedad, visita_urgente, estado_geografico, created_at")
        .eq("operativo_id", Number(operativoActivoSala.id))
        .order("created_at", { ascending: false })
        .limit(500);
      reportesOpActivoSala = rRepsOp?.error ? [] : (rRepsOp?.data || []);
    } else {
      reportesOpActivoSala = [];
    }
    oacSolSalaCache = resOacSol?.error ? [] : (resOacSol?.data || []);
    oacActSalaCache = resOacAct?.error ? [] : (resOacAct?.data || []);
    if (!resOacPsi?.error && resOacPsi?.data && typeof resOacPsi.data === "object") {
      oacPsicoAggSala = resOacPsi.data;
    }
    entesCatSalaCache = resEntesCat?.error ? [] : (resEntesCat?.data || []);
    obrasEntesSalaCache = resObrasEntes?.error ? [] : (resObrasEntes?.data || []);
    procuraSalaCache = resProcura?.error ? [] : (resProcura?.data || []);
    nominasSalaCache = resNominas?.error ? [] : (resNominas?.data || []);

    alertasSalaCache = (resAlertas?.data || []).filter((a) => idsAut.has(Number(a.obra_id)));
    partidasSalaCache = (resPartidas?.data || []).filter((p) => idsAut.has(Number(p.obra_id)));
    expedientesSalaCache = (resExp?.data || []).filter((d) => idsAut.has(Number(d.obra_id)));

    const todosAvances = (resAvances?.data || []).filter((a) => idsAut.has(Number(a.obra_id)));
    mapaAvanceObraSala = {};
    for (const a of todosAvances) {
      mapaAvanceObraSala[Number(a.id)] = Number(a.obra_id);
    }

    avancesValSalaCache = todosAvances.filter(
      (a) =>
        String(a.validacion || "").toLowerCase() === "validado" &&
        String(a.tipo_reporte || "").toUpperCase() !== "ANCLA_FOTO" &&
        String(a.descripcion || "").trim() !== "Registro de evidencia fotográfica"
    );

    fotosAdjSalaCache = (resAdj?.data || []).filter(
      (f) => esUrlImagenValida(f.storage_path) && mapaAvanceObraSala[Number(f.avance_id)]
    );

    ultimaActualizacionSala = new Date();
  } catch (err) {
    console.warn("Sala Situacional operando con datos locales:", err);
  } finally {
    cargandoSalaEnCurso = false;
    renderizarSalaSituacional();
  }
}

function renderizarSalaSituacional() {
  const todas = obtenerObrasAutorizadasSala();
  const filtradas = obtenerObrasFiltradasSala();
  const idsFiltro = new Set(filtradas.map((o) => Number(o.id)));

  const hayFiltro = Boolean(estadoFiltroSala || tipoFiltroSala || etiquetaFiltroSala);
  document.getElementById("btnSalaLimpiarFiltros")?.classList.toggle("oculto", !hayFiltro);

  const fCorte = document.getElementById("salaFechaCorteTxt");
  if (fCorte) {
    fCorte.textContent = `Corte Oficial · ${fmtFechaHoraAhora(ultimaActualizacionSala || new Date())}`;
  }

  const alcanceEl = document.getElementById("salaAlcanceBadgeTxt");
  if (alcanceEl) {
    const partes = [
      estadoFiltroSala ? `Estado: ${VE_ESTADOS_ETIQUETAS[estadoFiltroSala] || estadoFiltroSala}` : "Consolidado Nacional",
      tipoFiltroSala ? `Tipo: ${tipoFiltroSala}` : null,
      etiquetaFiltroSala ? `Etiqueta: ${etiquetaFiltroSala}` : null,
      `${filtradas.length} de ${todas.length} obras`
    ].filter(Boolean);
    alcanceEl.textContent = partes.join(" · ");
  }

  renderizarBannerOperativoVivoSala();
  pintarKpisSala(filtradas, idsFiltro);
  renderizarBloqueDominiosComparativa();
  renderizarCurvaSemanalSala(filtradas, idsFiltro);
  renderizarDonutHabitabilidadSala(filtradas);
  renderizarTablaTerritorialSala(todas, filtradas);
  renderizarControlRiesgosSala(filtradas, idsFiltro);
  renderizarListadoObrasPorCategoriaCCO(filtradas);
  poblarSelectorDestacadaSala(filtradas);
  renderizarVitrinaEmblematica(filtradas);

  const pie = document.getElementById("salaPieResumenTxt");
  if (pie) {
    pie.textContent = `${filtradas.length} obra(s) consolidadas · Generado ${fmtFechaHoraAhora(new Date())}`;
  }
}

function renderizarBannerOperativoVivoSala() {
  const el = document.getElementById("salaBannerOperativoVivo");
  if (!el) return;
  if (!operativoActivoSala || !reportesOpActivoSala.length) {
    el.classList.add("oculto");
    el.innerHTML = "";
    return;
  }

  const porCod = new Map();
  for (const r of reportesOpActivoSala) {
    if (estadoFiltroSala && normalizarEstadoVE(r.estado_geografico) !== normalizarEstadoVE(estadoFiltroSala)) continue;
    if (!porCod.has(r.codigo_obra)) porCod.set(r.codigo_obra, r);
  }
  const ultimos = Array.from(porCod.values());
  if (!ultimos.length) {
    el.classList.add("oculto");
    el.innerHTML = "";
    return;
  }

  const cGrave = ultimos.filter((r) => r.estatus_novedad === "GRAVE").length;
  const cMod = ultimos.filter((r) => r.estatus_novedad === "MODERADO").length;
  const cLeve = ultimos.filter((r) => r.estatus_novedad === "LEVE").length;
  const cUrg = ultimos.filter((r) => r.visita_urgente).length;
  const esAlerta = cGrave > 0 || cUrg > 0;

  el.classList.remove("oculto");
  el.innerHTML = `
    <div style="padding:10px 14px; border-radius:10px; background:${esAlerta ? "#fef2f2" : "#eff6ff"}; border:1px solid ${esAlerta ? "#fca5a5" : "#bfdbfe"}; border-left:5px solid ${esAlerta ? "#dc2626" : "#0f2c59"}; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; font-size:0.82rem;">
      <div>
        <strong style="color:${esAlerta ? "#991b1b" : "#0f2c59"};">OPERATIVO EN VIVO · ${escaparHtml(operativoActivoSala.codigo)}: ${escaparHtml(operativoActivoSala.titulo)}</strong>
        <div style="color:var(--texto-suave); margin-top:2px;">
          <strong>${ultimos.length}</strong> obras reportadas ·
          🔴 <strong>${cGrave}</strong> Grave · 🟠 <strong>${cMod}</strong> Moderado · 🟡 <strong>${cLeve}</strong> Leve ·
          🚨 <strong>${cUrg}</strong> Visita Urgente
        </div>
      </div>
      <button type="button" id="btnSalaAbrirIncidenciasOp" class="no-print-sala" style="background:${esAlerta ? "#dc2626" : "#0f2c59"}; padding:6px 12px; font-size:0.77rem;">
        Abrir Reporte de Incidencias
      </button>
    </div>
  `;
  document.getElementById("btnSalaAbrirIncidenciasOp")?.addEventListener("click", () => {
    document.getElementById("panelSalaSituacional")?.classList.add("oculto");
    window.FVR_CONTINGENCIAS?.abrirIncidencias?.();
  });
}

function renderizarBloqueDominiosComparativa() {
  const cont = document.getElementById("salaBloqueDominiosComparativa");
  if (!cont) return;

  if (dominioSalaActivo === "contratadas") {
    cont.classList.add("oculto");
    cont.innerHTML = "";
    return;
  }

  cont.classList.remove("oculto");
  const d1 = (window.FVR_APP?.obtenerEstado?.()?.todas || []).filter((o) =>
    !estadoFiltroSala || normalizarEstadoVE(o.ubicacion?.estado) === normalizarEstadoVE(estadoFiltroSala)
  );
  const mapaEntes = new Map(entesCatSalaCache.map((e) => [Number(e.id), e]));
  const d2 = (obrasEntesSalaCache || [])
    .map((r) => mapearObraEnteComoSala(r, mapaEntes))
    .filter((o) => !estadoFiltroSala || normalizarEstadoVE(o.ubicacion?.estado) === normalizarEstadoVE(estadoFiltroSala));

  const avD1 = d1.length ? d1.reduce((a, o) => a + (Number(o.metricas?.avanceNum) || 0), 0) / d1.length : 0;
  const vivD1 = d1.reduce((a, o) => a + (Number(o.metricas?.totalViviendas) || 0), 0);
  const avD2 = d2.length ? d2.reduce((a, o) => a + (Number(o.metricas?.avanceNum) || 0), 0) / d2.length : 0;
  const vivD2 = d2.reduce((a, o) => a + (Number(o.metricas?.totalViviendas) || 0), 0);

  const matAprobDesp = procuraSalaCache.filter((p) => ["APROBADA", "DESPACHADA_PARCIAL", "DESPACHADA_TOTAL"].includes(p.estatus)).length;
  const matPend = procuraSalaCache.filter((p) => ["SOLICITADA", "EN_REVISION"].includes(p.estatus)).length;
  const nomAprobPag = nominasSalaCache.filter((n) => ["APROBADA", "PAGADA"].includes(n.estatus)).length;
  const nomPend = nominasSalaCache.filter((n) => ["SOLICITADA", "EN_REVISION"].includes(n.estatus)).length;

  const oacSolScope = oacSolSalaCache.filter((s) => !estadoFiltroSala || normalizarEstadoVE(s.estado_geografico) === normalizarEstadoVE(estadoFiltroSala));
  const oacActScope = oacActSalaCache.filter((a) => !estadoFiltroSala || normalizarEstadoVE(a.estado_geografico) === normalizarEstadoVE(estadoFiltroSala));
  const oacAbiertas = oacSolScope.filter((s) => ["ABIERTA", "EN_ATENCION"].includes(s.estatus)).length;
  const oacResueltas = oacSolScope.filter((s) => ["RESUELTA", "CERRADA"].includes(s.estatus)).length;
  const oacAyudas = oacActScope.reduce((a, x) => a + (Number(x.cantidad_ayudas) || 0), 0);
  const oacPersonas = oacActScope.reduce((a, x) => a + (Number(x.personas_atendidas) || 0), 0);

  if (dominioSalaActivo === "entes") {
    const porEnte = {};
    for (const o of d2) {
      const k = o._enteNombre;
      if (!porEnte[k]) porEnte[k] = { obras: 0, viv: 0, sumaAv: 0, pers: 0 };
      porEnte[k].obras += 1;
      porEnte[k].viv += o.metricas.totalViviendas;
      porEnte[k].sumaAv += o.metricas.avanceNum;
      porEnte[k].pers += o.metricas.personal;
    }
    const filasEnte = Object.entries(porEnte).sort((a, b) => b[1].obras - a[1].obras);

    cont.innerHTML = `
      <div class="sala-bloque" style="border-top:4px solid #7c3aed;">
        <div class="sala-bloque-hdr">
          <h4>Balance por Ente Adscrito · Procura de Materiales y Nóminas (Dominio 2)</h4>
          <small style="color:var(--texto-suave); font-size:0.75rem;">Procura: ${matAprobDesp} aprob./desp. (${matPend} pend.) · Nóminas: ${nomAprobPag} aprob./pag. (${nomPend} pend.)</small>
        </div>
        ${filasEnte.length
          ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(230px, 1fr)); gap:10px;">
              ${filasEnte.map(([nom, st]) => `
                <div class="sala-mini-box" style="border-left-color:#7c3aed;">
                  <small>${escaparHtml(nom)}</small>
                  <strong>${st.obras} obra(s) · Avance ${fmtPct(st.obras ? st.sumaAv / st.obras : 0, 1)}</strong>
                  <div style="color:var(--texto-suave); margin-top:2px;">${fmtNum(st.viv)} viviendas · ${fmtNum(st.pers)} trabajadores</div>
                </div>
              `).join("")}
            </div>`
          : `<small style="color:var(--texto-suave);">Aún no hay obras registradas en el Dominio 2 (Entes Adscritos). Regístralas desde <strong>☰ Menú → Entes Adscritos / Procura</strong>.</small>`}
      </div>
    `;
    return;
  }

  // Vista 3: Consolidado Total FVR (Comparativa Lado a Lado D1 + D2 + Bloque OAC)
  cont.innerHTML = `
    <div class="sala-comparativa-d1-d2">
      <div class="sala-bloque" style="border-top:4px solid #0f2c59;">
        <strong style="font-size:0.86rem; color:#0f2c59;">Dominio 1 · Obras Contratadas</strong>
        <div style="font-size:1.35rem; font-weight:900; color:#0f2c59;">${fmtNum(d1.length)} obras · ${fmtPct(avD1, 1)}</div>
        <small style="color:var(--texto-suave);">Meta viviendas: <strong>${fmtNum(vivD1)}</strong> · Ejecución vía empresas contratistas e inspectoras</small>
      </div>
      <div class="sala-bloque" style="border-top:4px solid #7c3aed;">
        <strong style="font-size:0.86rem; color:#6d28d9;">Dominio 2 · Entes Adscritos y Procura</strong>
        <div style="font-size:1.35rem; font-weight:900; color:#6d28d9;">${fmtNum(d2.length)} obras · ${fmtPct(avD2, 1)}</div>
        <small style="color:var(--texto-suave);">Viviendas: <strong>${fmtNum(vivD2)}</strong> · Materiales: <strong>${matAprobDesp}</strong> aprob./desp. · Nóminas: <strong>${nomAprobPag}</strong> aprob./pag.</small>
      </div>
      <div class="sala-bloque" style="border-top:4px solid #0d9488;">
        <strong style="font-size:0.86rem; color:#0f766e;">Dominio 3 · Atención al Ciudadano (OAC)</strong>
        <div style="font-size:1.35rem; font-weight:900; color:#0f766e;">${fmtNum(oacActScope.length)} jornadas · ${fmtNum(oacAyudas)} ayudas</div>
        <small style="color:var(--texto-suave);">Casos: <strong>${oacResueltas}</strong> resueltos / <strong>${oacAbiertas}</strong> abiertos · <strong>${fmtNum(oacPersonas)}</strong> pers. atendidas · Psicosocial: <strong>${Number(oacPsicoAggSala.total || 0)}</strong></small>
      </div>
    </div>
  `;
}

function pintarKpisSala(lista, idsFiltro) {
  const box = document.getElementById("salaKpisPrincipales");
  if (!box) return;

  let enEjec = 0;
  let culmObras = 0;
  let paralizObras = 0;
  let planifObras = 0;
  let sumaAvSimple = 0;
  let sumaAvPond = 0;
  let sumaPesos = 0;
  let totEdif = 0;
  let totAptos = 0;
  let totCasas = 0;
  let vivCulm = 0;
  let vivEntr = 0;
  let vivPend = 0;
  let totFam = 0;
  let totHab = 0;
  let totPers = 0;
  let deltas = [];
  let sinReporte7d = 0;

  for (const o of lista) {
    const st = String(o.estatus || "").toLowerCase();
    const av = Number(o.metricas?.avanceNum) || 0;
    if (st === "culminada" || st === "entregada" || av >= 100) culmObras++;
    else if (st === "paralizada") paralizObras++;
    else if (st === "planificada") planifObras++;
    else enEjec++;

    const aptos = Number(o.metricas?.apartamentos) || 0;
    const casas = Number(o.metricas?.casas) || 0;
    const peso = Math.max(1, aptos + casas);
    sumaAvSimple += av;
    sumaAvPond += av * peso;
    sumaPesos += peso;

    totEdif += Number(o.metricas?.edificios) || 0;
    totAptos += aptos;
    totCasas += casas;

    const v = o.metricas?.viviendas;
    if (v) {
      vivCulm += Number(v.culminadas) || 0;
      vivEntr += Number(v.entregadas) || 0;
      vivPend += Number(v.pendientesEntregar) || 0;
    }

    totFam += Number(o.metricas?.familias) || 0;
    totHab += Number(o.metricas?.habitantes) || 0;
    totPers += Number(o.metricas?.personal) || 0;

    if (o.metricas?.deltaSemanal !== null && o.metricas?.deltaSemanal !== undefined) {
      deltas.push(Number(o.metricas.deltaSemanal));
    }
    if (o.metricas?.diasSinReporte !== null && o.metricas?.diasSinReporte > 7) {
      sinReporte7d++;
    }
  }

  const totViv = totAptos + totCasas;
  const avPonderado = sumaPesos > 0 ? sumaAvPond / sumaPesos : 0;
  const avSimple = lista.length > 0 ? sumaAvSimple / lista.length : 0;
  const deltaProm = deltas.length > 0 ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null;
  const pctEntrSobreTot = totViv > 0 ? Math.min(100, (vivEntr / totViv) * 100) : 0;
  const pctPendSobreTot = totViv > 0 ? Math.min(100 - pctEntrSobreTot, (vivPend / totViv) * 100) : 0;

  const alertasActivas = alertasSalaCache.filter((a) => idsFiltro.has(Number(a.obra_id)) && a.estatus !== "RESUELTA");
  const alertasCriticas = alertasActivas.filter((a) => a.severidad === "CRITICA");
  const partidasScope = partidasSalaCache.filter((p) => idsFiltro.has(Number(p.obra_id)));
  const partidasEnCurso = partidasScope.filter((p) => !["APROBADA_EN_CONTRATO", "RECHAZADA"].includes(p.estatus));

  box.innerHTML = `
    <div class="sala-kpi-card">
      <small>Cartera de Obras</small>
      <div class="sala-kpi-val" style="color:var(--primario);">${fmtNum(lista.length)}</div>
      <div class="sala-kpi-sub">
        <strong>${enEjec}</strong> Ejec. · <strong style="color:#15803d;">${culmObras}</strong> Culm.<br/>
        <strong>${planifObras}</strong> Planif. · <strong style="color:${paralizObras > 0 ? "#dc2626" : "inherit"};">${paralizObras}</strong> Paraliz.
      </div>
    </div>

    <div class="sala-kpi-card destacada">
      <small>Avance Físico Ponderado</small>
      <div class="sala-kpi-val">${fmtPct(avPonderado)}</div>
      <div class="sala-kpi-sub">
        Prom. simple: <strong>${fmtPct(avSimple)}</strong><br/>
        ${deltaProm !== null ? `Δ Semanal: <strong style="color:${deltaProm >= 0 ? "#86efac" : "#fca5a5"};">${deltaProm > 0 ? "+" : ""}${fmtPct(deltaProm)}</strong>` : "Cifras oficiales validadas"}
      </div>
    </div>

    <div class="sala-kpi-card" style="border-top-color:#0d9488;">
      <small>Viviendas (Meta · Culm. · Entr.)</small>
      <div class="sala-kpi-val">${fmtNum(totViv)}</div>
      <div class="sala-kpi-sub">
        Culm: <strong style="color:#0d9488;">${fmtNum(vivCulm)}</strong> · Entr: <strong style="color:#15803d;">${fmtNum(vivEntr)}</strong><br/>
        Listas p/ entregar: <strong style="color:${vivPend > 0 ? "#b45309" : "#15803d"};">${fmtNum(vivPend)}</strong>
      </div>
      <div class="sala-barra-mini" title="Entregadas vs. Culminadas pendientes por entregar">
        <div style="width:${pctEntrSobreTot.toFixed(1)}%; background:#16a34a;"></div>
        <div style="width:${pctPendSobreTot.toFixed(1)}%; background:#f59e0b;"></div>
      </div>
    </div>

    ${(() => {
      const oacSolScope = oacSolSalaCache.filter((s) => !estadoFiltroSala || normalizarEstadoVE(s.estado_geografico) === normalizarEstadoVE(estadoFiltroSala));
      const oacActScope = oacActSalaCache.filter((a) => !estadoFiltroSala || normalizarEstadoVE(a.estado_geografico) === normalizarEstadoVE(estadoFiltroSala));
      const ayudasOac = oacActScope.reduce((acc, a) => acc + (Number(a.cantidad_ayudas) || 0), 0);
      const oacLinea = oacSolScope.length || oacActScope.length
        ? `<br/>OAC: <strong>${oacActScope.length}</strong> jorn. · <strong>${ayudasOac}</strong> ayudas`
        : "";
      return `
    <div class="sala-kpi-card" style="border-top-color:#d4a017;">
      <small>Impacto Social Directo</small>
      <div class="sala-kpi-val" style="color:#0f2c59;">${fmtNum(totFam)}</div>
      <div class="sala-kpi-sub">
        <strong>Familias beneficiadas</strong><br/>
        <strong>${fmtNum(totHab)}</strong> habitantes protegidos${oacLinea}
      </div>
    </div>`;
    })()}

    <div class="sala-kpi-card" style="border-top-color:#0284c7;">
      <small>Fuerza Laboral y Estructuras</small>
      <div class="sala-kpi-val" style="color:#0369a1;">${fmtNum(totPers)}</div>
      <div class="sala-kpi-sub">
        Trabajadores activos en obra<br/>
        <strong>${fmtNum(totEdif)}</strong> Edif. · <strong>${fmtNum(totAptos)}</strong> Aptos · <strong>${fmtNum(totCasas)}</strong> Casas
      </div>
    </div>

    <div class="sala-kpi-card" style="border-top-color:${alertasCriticas.length > 0 || paralizObras > 0 ? "#dc2626" : "#16a34a"};">
      <small>Control de Riesgos y Gestión</small>
      <div class="sala-kpi-val" style="color:${alertasCriticas.length > 0 ? "#dc2626" : "#15803d"};">${alertasActivas.length}</div>
      <div class="sala-kpi-sub">
        Alertas activas (<strong>${alertasCriticas.length}</strong> críticas)<br/>
        <strong>${partidasEnCurso.length}</strong> partidas en curso · <strong>${sinReporte7d}</strong> &gt;7d sin rep.
      </div>
    </div>
  `;
}

function renderizarCurvaSemanalSala(lista, idsFiltro) {
  const wrap = document.getElementById("salaCurvaSemanalWrap");
  const pill = document.getElementById("salaDeltaNacionalPill");
  const sub = document.getElementById("salaCurvaSub");
  const tramosWrap = document.getElementById("salaTramosAvanceWrap");
  if (!wrap || !pill || !tramosWrap) return;

  // Agrupar avances validados por semana ISO dentro del alcance actual
  const porSemana = {};
  for (const a of avancesValSalaCache) {
    if (!idsFiltro.has(Number(a.obra_id))) continue;
    const sem = a.semana_iso || obtenerSemanaISO(a.fecha);
    if (!sem) continue;
    if (!porSemana[sem]) porSemana[sem] = { porObra: {}, count: 0 };
    const oid = Number(a.obra_id);
    // Quedarnos con el último reporte de esa obra en esa semana
    porSemana[sem].porObra[oid] = Number(a.avance_acumulado_pct) || 0;
    porSemana[sem].count += 1;
  }

  const semanasOrd = Object.keys(porSemana).sort();
  // Construir avance promedio acumulado por semana (llevando adelante el último valor validado conocido de cada obra)
  const ultimoConocidoObra = {};
  const serieSemanal = semanasOrd.map((sem) => {
    Object.entries(porSemana[sem].porObra).forEach(([oid, val]) => {
      ultimoConocidoObra[oid] = val;
    });
    const vals = Object.values(ultimoConocidoObra);
    const prom = vals.length ? vals.reduce((acc, v) => acc + v, 0) / vals.length : 0;
    return {
      semana: sem,
      etiqueta: sem.replace(/^\d{4}-/, ""),
      prom: Number(prom.toFixed(2)),
      cortes: porSemana[sem].count,
      obrasReportadas: vals.length
    };
  });

  const ultimosPuntos = serieSemanal.slice(-10);

  if (ultimosPuntos.length >= 2) {
    const ult = ultimosPuntos[ultimosPuntos.length - 1];
    const ant = ultimosPuntos[ultimosPuntos.length - 2];
    const delta = Number((ult.prom - ant.prom).toFixed(2));
    pill.textContent = `${delta > 0 ? "+" : ""}${fmtPct(delta)} vs. sem. ant.`;
    pill.className = `badge ${delta > 0 ? "badge-VERDE" : delta === 0 ? "badge-AMARILLO" : "badge-ROJO"}`;
    if (sub) sub.textContent = `Evolución de ${ultimosPuntos.length} semanas con cortes validados (${ult.obrasReportadas} obras con histórico)`;
  } else if (ultimosPuntos.length === 1) {
    pill.textContent = `1 semana validada (${fmtPct(ultimosPuntos[0].prom)})`;
    pill.className = "badge badge-AMARILLO";
    if (sub) sub.textContent = "A medida que ingresen nuevos cortes semanales validados se trazará la curva comparativa.";
  } else {
    pill.textContent = "Distribución por Tramo Actual";
    pill.className = "badge badge-NEUTRO";
    if (sub) sub.textContent = "Resumen de madurez física actual de las obras en el alcance seleccionado.";
  }

  if (ultimosPuntos.length >= 2) {
    const W = 640;
    const H = 195;
    const padL = 44;
    const padR = 22;
    const padT = 22;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xPos = (i) => padL + (i / (ultimosPuntos.length - 1)) * plotW;
    const yPos = (v) => padT + plotH - (Math.min(100, Math.max(0, v)) / 100) * plotH;

    const poly = ultimosPuntos.map((p, i) => `${xPos(i).toFixed(1)},${yPos(p.prom).toFixed(1)}`).join(" ");
    const area = `M ${xPos(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${ultimosPuntos
      .map((p, i) => `${xPos(i).toFixed(1)},${yPos(p.prom).toFixed(1)}`)
      .join(" L ")} L ${xPos(ultimosPuntos.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

    const gridY = [0, 25, 50, 75, 100]
      .map((v) => {
        const y = yPos(v).toFixed(1);
        return `
          <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />
          <text x="${padL - 7}" y="${Number(y) + 3.5}" text-anchor="end" font-size="10" fill="#64748b">${v}%</text>
        `;
      })
      .join("");

    const nodos = ultimosPuntos
      .map((p, i) => {
        const cx = xPos(i).toFixed(1);
        const cy = yPos(p.prom).toFixed(1);
        return `
          <circle cx="${cx}" cy="${cy}" r="4.8" fill="#0f2c59" stroke="#d4a017" stroke-width="2">
            <title>${escaparHtml(p.semana)}: ${fmtPct(p.prom)} (${p.cortes} corte(s) validados)</title>
          </circle>
          <text x="${cx}" y="${Math.max(13, Number(cy) - 9)}" text-anchor="middle" font-size="10" font-weight="800" fill="#0f2c59">${p.prom.toFixed(1).replace(".", ",")}%</text>
          <text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="#475569">${escaparHtml(p.etiqueta)}</text>
        `;
      })
      .join("");

    wrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%; min-width:440px; height:auto; display:block;">
        <defs>
          <linearGradient id="gradSalaCurva" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0f2c59" stop-opacity="0.25" />
            <stop offset="100%" stop-color="#d4a017" stop-opacity="0.03" />
          </linearGradient>
        </defs>
        ${gridY}
        <path d="${area}" fill="url(#gradSalaCurva)" />
        <polyline fill="none" stroke="#0f2c59" stroke-width="3" stroke-linejoin="round" points="${poly}" />
        ${nodos}
      </svg>
    `;
  } else {
    wrap.innerHTML = "";
  }

  // Distribución ejecutiva por tramo de avance (siempre útil en juntas directivas)
  const tramos = [
    { label: "Sin inicio (0%)", color: "#94a3b8", n: 0 },
    { label: "1% – 25%", color: "#dc2626", n: 0 },
    { label: "26% – 50%", color: "#f59e0b", n: 0 },
    { label: "51% – 75%", color: "#0284c7", n: 0 },
    { label: "76% – 99%", color: "#0d9488", n: 0 },
    { label: "Culminadas (100%)", color: "#16a34a", n: 0 }
  ];

  for (const o of lista) {
    const p = Number(o.metricas?.avanceNum) || 0;
    if (p <= 0) tramos[0].n++;
    else if (p <= 25) tramos[1].n++;
    else if (p <= 50) tramos[2].n++;
    else if (p <= 75) tramos[3].n++;
    else if (p < 100) tramos[4].n++;
    else tramos[5].n++;
  }

  const tot = Math.max(1, lista.length);
  tramosWrap.innerHTML = `
    <div style="font-size:0.74rem; font-weight:800; color:var(--texto-suave); text-transform:uppercase; margin-bottom:5px;">
      Distribución de Cartera por Tramo de Avance Físico
    </div>
    <div style="display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:6px;">
      ${tramos
        .map(
          (t) => `
          <div style="background:var(--superficie-suave); border:1px solid var(--borde); border-top:3px solid ${t.color}; border-radius:8px; padding:6px 7px; text-align:center;">
            <div style="font-size:1.05rem; font-weight:900; color:var(--texto);">${t.n}</div>
            <div style="font-size:0.65rem; color:var(--texto-suave); line-height:1.15;">${t.label}</div>
            <div style="font-size:0.66rem; font-weight:700; color:${t.color};">${Math.round((t.n / tot) * 100)}%</div>
          </div>
        `
        )
        .join("")}
    </div>
  `;
}

function renderizarDonutHabitabilidadSala(lista) {
  const cont = document.getElementById("salaDonutHabitabilidad");
  if (!cont) return;

  const conteos = { BLANCA: 0, VERDE: 0, AMARILLO: 0, ROJO: 0, GRIS: 0 };
  let total = 0;

  if (modoSemaforoSala === "bloques") {
    for (const o of lista) {
      const blqs = o.bloques || [];
      if (blqs.length > 0) {
        for (const b of blqs) {
          const c = claseEtiquetaSala(b.etiquetaClase);
          conteos[c] = (conteos[c] || 0) + 1;
          total += 1;
        }
      } else {
        const c = claseEtiquetaSala(o.etiquetaClase);
        conteos[c] = (conteos[c] || 0) + 1;
        total += 1;
      }
    }
  } else {
    for (const o of lista) {
      const c = claseEtiquetaSala(o.etiquetaClase);
      conteos[c] = (conteos[c] || 0) + 1;
      total += 1;
    }
  }

  const orden = ["BLANCA", "VERDE", "AMARILLO", "ROJO", "GRIS"];
  const R = 60;
  const C = 2 * Math.PI * R;
  let offset = 0;

  const segmentos = orden
    .filter((k) => conteos[k] > 0)
    .map((k) => {
      const frac = total > 0 ? conteos[k] / total : 0;
      const len = frac * C;
      const seg = `<circle cx="80" cy="80" r="${R}" fill="none" stroke="${COLORES_ETQ_SALA[k].fill}" stroke-width="24" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 80 80)" />`;
      offset += len;
      return seg;
    })
    .join("");

  const etiquetaCentro = modoSemaforoSala === "bloques" ? "Edif./Bloques" : "Obras";

  cont.innerHTML = `
    <div style="display:flex; justify-content:center;">
      <svg viewBox="0 0 160 160" style="width:158px; height:158px;">
        <circle cx="80" cy="80" r="${R}" fill="none" stroke="#e2e8f0" stroke-width="24" />
        ${segmentos}
        <text x="80" y="77" text-anchor="middle" font-size="22" font-weight="900" fill="#0f2c59">${fmtNum(total)}</text>
        <text x="80" y="95" text-anchor="middle" font-size="10" font-weight="700" fill="#64748b">${etiquetaCentro}</text>
      </svg>
    </div>
    <div class="sala-leyenda-etq">
      ${orden
        .map((k) => {
          const info = COLORES_ETQ_SALA[k];
          const val = conteos[k] || 0;
          const pct = total > 0 ? ((val / total) * 100).toFixed(1).replace(".", ",") : "0,0";
          const sel = etiquetaFiltroSala === k;
          return `
            <div class="sala-leyenda-fila ${sel ? "seleccionada" : ""}" data-etq-sala="${k}">
              <span style="display:inline-flex; align-items:center; gap:7px;">
                <span style="width:12px; height:12px; border-radius:50%; background:${info.fill}; border:2px solid ${info.stroke}; display:inline-block;"></span>
                <strong>${escaparHtml(info.label)}</strong>
              </span>
              <span style="white-space:nowrap;">
                <small style="color:var(--texto-suave); margin-right:6px;">${pct}%</small>
                <strong>${fmtNum(val)}</strong>
              </span>
            </div>
          `;
        })
        .join("")}
    </div>
  `;

  cont.querySelectorAll(".sala-leyenda-fila").forEach((fila) => {
    fila.addEventListener("click", () => {
      const k = fila.getAttribute("data-etq-sala") || "";
      etiquetaFiltroSala = etiquetaFiltroSala === k ? "" : k;
      const sel = document.getElementById("salaFiltroEtiqueta");
      if (sel) sel.value = etiquetaFiltroSala;
      renderizarSalaSituacional();
    });
  });
}

function renderizarTablaTerritorialSala(todas, filtradas) {
  const tbody = document.getElementById("salaTablaEstadosBody");
  if (!tbody) return;

  // Mostrar todos los estados que cumplan los filtros de tipo y etiqueta (permitiendo cambiar fácilmente de estado al hacer clic)
  const base = todas.filter((o) => {
    if (tipoFiltroSala && String(o.categoriaObra || "Habitabilidad") !== tipoFiltroSala) return false;
    if (etiquetaFiltroSala && claseEtiquetaSala(o.etiquetaClase) !== etiquetaFiltroSala) return false;
    return true;
  });

  const agg = {};
  for (const o of base) {
    const est = normalizarEstadoVE(o.ubicacion?.estado || "CARACAS");
    if (!agg[est]) {
      agg[est] = {
        estado: est,
        nombre: VE_ESTADOS_ETIQUETAS[est] || est,
        obras: 0,
        viviendas: 0,
        culm: 0,
        entr: 0,
        familias: 0,
        sumaAv: 0
      };
    }
    const r = agg[est];
    r.obras += 1;
    r.viviendas += Number(o.metricas?.totalViviendas) || 0;
    r.culm += Number(o.metricas?.viviendas?.culminadas) || 0;
    r.entr += Number(o.metricas?.viviendas?.entregadas) || 0;
    r.familias += Number(o.metricas?.familias) || 0;
    r.sumaAv += Number(o.metricas?.avanceNum) || 0;
  }

  const filas = Object.values(agg).sort((a, b) => b.obras - a.obras || b.viviendas - a.viviendas);
  if (!filas.length) {
    tbody.innerHTML = `<tr><td colspan="6">Sin registros territoriales para el filtro actual.</td></tr>`;
    return;
  }

  tbody.innerHTML = filas
    .map((r) => {
      const prom = r.obras > 0 ? r.sumaAv / r.obras : 0;
      const activa = estadoFiltroSala && normalizarEstadoVE(estadoFiltroSala) === r.estado;
      return `
        <tr class="${activa ? "fila-est-activa" : ""}" data-est-sala="${escaparHtml(r.estado)}" title="Clic para filtrar la Sala Situacional por ${escaparHtml(r.nombre)}">
          <td><strong>${escaparHtml(r.nombre)}</strong></td>
          <td><strong>${fmtNum(r.obras)}</strong></td>
          <td>${fmtNum(r.viviendas)}</td>
          <td style="white-space:nowrap;"><span style="color:#0d9488; font-weight:700;">${fmtNum(r.culm)}</span> / <span style="color:#15803d; font-weight:700;">${fmtNum(r.entr)}</span></td>
          <td>${fmtNum(r.familias)}</td>
          <td style="min-width:110px;">
            <div style="display:flex; justify-content:space-between; font-size:0.75rem;">
              <strong>${fmtPct(prom, 1)}</strong>
            </div>
            <div class="sala-barra-mini">
              <div style="width:${Math.min(100, prom).toFixed(1)}%; background:${prom >= 75 ? "#16a34a" : prom >= 35 ? "#0f2c59" : "#d97706"};"></div>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("tr[data-est-sala]").forEach((tr) => {
    tr.addEventListener("click", () => {
      const est = tr.getAttribute("data-est-sala") || "";
      estadoFiltroSala = estadoFiltroSala === est ? "" : est;
      const sel = document.getElementById("salaFiltroEstado");
      if (sel) sel.value = estadoFiltroSala;
      renderizarSalaSituacional();
    });
  });
}

function renderizarControlRiesgosSala(lista, idsFiltro) {
  const grid = document.getElementById("salaControlRiesgosGrid");
  const listasCont = document.getElementById("salaListasPrioritarias");
  if (!grid || !listasCont) return;

  const alertasScope = alertasSalaCache.filter((a) => idsFiltro.has(Number(a.obra_id)) && a.estatus !== "RESUELTA");
  const criticas = alertasScope.filter((a) => a.severidad === "CRITICA");

  const partidasScope = partidasSalaCache.filter((p) => idsFiltro.has(Number(p.obra_id)));
  const partPendDir = partidasScope.filter((p) => p.estatus === "EN_REVISION_EJECUCION_OBRAS").length;
  const partAprob = partidasScope.filter((p) => ["APROBADA_PENDIENTE_ADENDUM", "APROBADA_EN_CONTRATO"].includes(p.estatus)).length;
  const partCurso = partidasScope.filter((p) => !["APROBADA_EN_CONTRATO", "RECHAZADA"].includes(p.estatus)).length;

  const docsScope = expedientesSalaCache.filter((d) => idsFiltro.has(Number(d.obra_id)));
  const docsAprob = docsScope.filter((d) => d.estatus === "APROBADO").length;
  const docsVenc = docsScope.filter((d) => {
    const dv = diasHastaFecha(d.fecha_vencimiento);
    return dv !== null && dv <= 30;
  }).length;

  const entregasProx = lista.filter((o) => {
    const de = diasHastaFecha(o.cronograma?.entrega);
    return de !== null && de >= -7 && de <= 45;
  });

  const conRetraso = lista.filter((o) => {
    const st = String(o.estatus || "").toLowerCase();
    if (st === "culminada" || st === "entregada" || (Number(o.metricas?.avanceNum) || 0) >= 100) return false;
    const dc = diasHastaFecha(o.cronograma?.culminacion);
    return dc !== null && dc < 0;
  });

  grid.innerHTML = `
    <div class="sala-mini-box" style="border-left-color:${criticas.length > 0 ? "#dc2626" : "#16a34a"};">
      <small>Alertas y Paralizaciones</small>
      <strong>${alertasScope.length} activa(s) · ${criticas.length} crítica(s)</strong>
      <div style="color:var(--texto-suave); margin-top:2px;">${conRetraso.length} obra(s) con plazo contractual vencido</div>
    </div>

    <div class="sala-mini-box" style="border-left-color:#d4a017;">
      <small>Nuevas Partidas / Obras Extras</small>
      <strong>${partCurso} en trámite · ${partAprob} aprobada(s)</strong>
      <div style="color:var(--texto-suave); margin-top:2px;">${partPendDir} esperando decisión Dir. Ejec. Obras</div>
    </div>

    <div class="sala-mini-box" style="border-left-color:#0d9488;">
      <small>Agenda de Entregas Institucionales</small>
      <strong>${entregasProx.length} programada(s) (≤ 45 días)</strong>
      <div style="color:var(--texto-suave); margin-top:2px;">${lista.filter((o) => (Number(o.metricas?.avanceNum) || 0) >= 80 && (Number(o.metricas?.avanceNum) || 0) < 100).length} obra(s) en recta final (≥ 80%)</div>
    </div>

    <div class="sala-mini-box" style="border-left-color:#0369a1;">
      <small>Salud Documental (Expedientes)</small>
      <strong>${docsAprob} doc(s) aprobados</strong>
      <div style="color:${docsVenc > 0 ? "#dc2626" : "var(--texto-suave)"}; margin-top:2px;">${docsVenc} póliza(s)/doc(s) vencidos o ≤ 30 d</div>
    </div>
  `;

  const mapaObras = Object.fromEntries(lista.map((o) => [Number(o.id), o]));
  const topAlertas = alertasScope.slice(0, 3);
  const topRectaFinal = [...lista]
    .filter((o) => (Number(o.metricas?.avanceNum) || 0) >= 75)
    .sort((a, b) => (Number(b.metricas?.avanceNum) || 0) - (Number(a.metricas?.avanceNum) || 0))
    .slice(0, 3);

  const htmlAlertas = topAlertas.length
    ? `
      <div style="padding:8px 10px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; font-size:0.77rem;">
        <strong style="color:#991b1b; display:block; margin-bottom:4px;">Alertas Prioritarias en Seguimiento</strong>
        ${topAlertas
          .map((a) => {
            const o = mapaObras[Number(a.obra_id)];
            return `<div style="margin-bottom:3px;">• <strong>${escaparHtml(o?.codigo || `OBR-${a.obra_id}`)}</strong> (${escaparHtml(a.severidad)}): ${escaparHtml((a.titulo || "").slice(0, 78))}</div>`;
          })
          .join("")}
      </div>
    `
    : `<div style="padding:8px 10px; border-radius:8px; background:#f0fdf4; border:1px solid #bbf7d0; font-size:0.77rem; color:#166534;"><strong>Sin alertas críticas abiertas</strong> en el alcance seleccionado.</div>`;

  const htmlEntregas = topRectaFinal.length
    ? `
      <div style="padding:8px 10px; border-radius:8px; background:var(--superficie-suave); border:1px solid var(--borde); font-size:0.77rem;">
        <strong style="color:var(--primario); display:block; margin-bottom:4px;">Obras en Recta Final / Mayor Avance Validado</strong>
        ${topRectaFinal
          .map(
            (o) =>
              `<div style="display:flex; justify-content:space-between; gap:6px; margin-bottom:3px;">
                <span><strong>${escaparHtml(o.codigo)}</strong> · ${escaparHtml(o.nombre.slice(0, 48))}</span>
                <strong style="color:#15803d; white-space:nowrap;">${escaparHtml(o.metricas.avanceTexto)}</strong>
              </div>`
          )
          .join("")}
      </div>
    `
    : "";

  listasCont.innerHTML = htmlAlertas + htmlEntregas;
}

function filtrarListadoCategoriasCCO(listaBase) {
  const q = String(ccoBuscarTabla || "").toLowerCase().trim();
  return (listaBase || []).filter((o) => {
    const cat = String(o.categoriaObra || "Habitabilidad");
    if (ccoFiltroCategoriaTabla && cat !== ccoFiltroCategoriaTabla) return false;
    if (ccoFiltroEstatusTabla && String(o.estatus || "").toLowerCase() !== ccoFiltroEstatusTabla) return false;
    if (ccoFiltroUsoTabla && String(o.usoEdificacion || "— Sin uso —") !== ccoFiltroUsoTabla) return false;
    if (q) {
      const blob = `${o.codigo || ""} ${o.nombre || ""} ${cat} ${o.usoEdificacion || ""} ${o.ubicacion?.estado || ""} ${o.ubicacion?.municipioParroquia || ""} ${o.actores?.ingenieroSupervisor || ""} ${o.actores?.contratista || ""}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });
}

function renderizarListadoObrasPorCategoriaCCO(listaScope) {
  const cardsBox = document.getElementById("ccoCardsCategorias");
  const tbody = document.getElementById("ccoTablaObrasCategoriaBody");
  const selUso = document.getElementById("ccoFiltroUsoListado");
  const conteoTxt = document.getElementById("ccoConteoListadoTxt");
  if (!cardsBox || !tbody) return;
  const base = listaScope || [];
  if (selUso) {
    const usos = Array.from(new Set(base.map((o) => String(o.usoEdificacion || "— Sin uso —")))).sort((a, b) => a.localeCompare(b, "es"));
    selUso.innerHTML = `<option value="">Todos los usos / destinos</option>` + usos.map((u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`).join("");
    selUso.value = ccoFiltroUsoTabla && usos.includes(ccoFiltroUsoTabla) ? ccoFiltroUsoTabla : "";
  }
  const porCat = {};
  for (const o of base) {
    const cat = String(o.categoriaObra || "Habitabilidad");
    if (!porCat[cat]) porCat[cat] = { count: 0, viv: 0, sumaAv: 0, culm: 0 };
    porCat[cat].count += 1;
    porCat[cat].viv += Number(o.metricas?.totalViviendas) || 0;
    porCat[cat].sumaAv += Number(o.metricas?.avanceNum) || 0;
    if (String(o.estatus || "").toLowerCase() === "culminada" || String(o.estatus || "").toLowerCase() === "entregada") porCat[cat].culm += 1;
  }
  const catsOrd = Object.entries(porCat).sort((a, b) => b[1].count - a[1].count);
  cardsBox.innerHTML =
    `<div class="cco-cat-card ${!ccoFiltroCategoriaTabla ? "activa" : ""}" data-cco-cat=""><small>Todas las Categorías</small><strong>${fmtNum(base.length)} obras</strong><div style="font-size:0.71rem; color:var(--texto-suave);">${catsOrd.length} categoría(s)</div></div>` +
    catsOrd.map(([cat, st]) => {
      const prom = st.count ? st.sumaAv / st.count : 0;
      const activa = ccoFiltroCategoriaTabla === cat;
      return `<div class="cco-cat-card ${activa ? "activa" : ""}" data-cco-cat="${escaparHtml(cat)}"><small>${escaparHtml(cat)}</small><strong>${fmtNum(st.count)}</strong><div style="font-size:0.71rem; color:var(--texto-suave);">Prom: ${fmtPct(prom, 1)} · ${st.culm} culm.${st.viv > 0 ? ` · ${fmtNum(st.viv)} viv.` : ""}</div></div>`;
    }).join("");
  cardsBox.querySelectorAll(".cco-cat-card").forEach((card) => {
    card.addEventListener("click", () => {
      const cat = card.getAttribute("data-cco-cat") || "";
      ccoFiltroCategoriaTabla = ccoFiltroCategoriaTabla === cat ? "" : cat;
      renderizarListadoObrasPorCategoriaCCO(base);
    });
  });
  const filas = filtrarListadoCategoriasCCO(base);
  if (conteoTxt) conteoTxt.textContent = `Mostrando ${filas.length} de ${base.length} obra(s)${ccoFiltroCategoriaTabla ? ` · ${ccoFiltroCategoriaTabla}` : ""}`;
  if (!filas.length) {
    tbody.innerHTML = `<tr><td colspan="9">Sin obras registradas para esta categoría y filtros.</td></tr>`;
    return;
  }
  tbody.innerHTML = filas.map((o) => {
    const etqs = Array.isArray(o.etiquetasClase) && o.etiquetasClase.length ? o.etiquetasClase : [claseEtiquetaSala(o.etiquetaClase)];
    const badgesEtq = etqs.length > 1
      ? `<span style="display:inline-flex; gap:3px; flex-wrap:wrap;">${etqs.map((e) => `<span class="badge badge-${escaparHtml(e)}" style="font-size:0.64rem; padding:2px 6px;">${escaparHtml(e)}</span>`).join("")}</span>`
      : `<span class="badge badge-${escaparHtml(etqs[0])}" style="font-size:0.66rem;">${etqs[0] === "GRIS" ? "SIN ETIQUETA" : escaparHtml(etqs[0])}</span>`;
    const estObra = String(o.estatus || "planificada").toLowerCase();
    const clsSt = estObra === "culminada" || estObra === "entregada" ? "badge-VERDE" : estObra === "paralizada" ? "badge-ROJO" : estObra === "en_ejecucion" ? "badge-AMARILLO" : "badge-NEUTRO";
    const metasParts = [];
    if (Number(o.metricas?.edificios) > 0) metasParts.push(`${o.metricas.edificios} edif.`);
    if (Number(o.metricas?.totalViviendas) > 0) metasParts.push(`${fmtNum(o.metricas.totalViviendas)} viv.`);
    if (Number(o.metricas?.instituciones) > 0) metasParts.push(`${o.metricas.instituciones} inst.`);
    if (Number(o.metricas?.aulas) > 0) metasParts.push(`${o.metricas.aulas} aulas`);
    return `
      <tr>
        <td style="white-space:nowrap;"><strong>${escaparHtml(o.codigo)}</strong></td>
        <td style="font-size:0.76rem;"><strong>${escaparHtml(o.categoriaObra || "Habitabilidad")}</strong><small style="display:block; color:var(--texto-suave);">${escaparHtml(o.usoEdificacion || "—")}</small></td>
        <td style="font-size:0.78rem;"><strong>${escaparHtml(o.nombre)}</strong><small style="display:block; color:var(--texto-suave);">${escaparHtml(VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(o.ubicacion?.estado)] || o.ubicacion?.estado || "")}${o.ubicacion?.municipioParroquia && o.ubicacion.municipioParroquia !== "—" ? ` · ${escaparHtml(o.ubicacion.municipioParroquia)}` : ""}</small></td>
        <td>${badgesEtq}</td>
        <td style="white-space:nowrap;"><span class="badge ${clsSt}" style="font-size:0.66rem;">${escaparHtml(estObra.replace(/_/g, " "))}</span></td>
        <td style="font-size:0.75rem;">${escaparHtml(o.actores?.ingenieroSupervisor || "Por asignar")}</td>
        <td style="font-size:0.75rem; white-space:nowrap;">${escaparHtml(metasParts.join(" · ") || "—")}</td>
        <td style="white-space:nowrap;"><strong>${escaparHtml(o.metricas?.avanceTexto || "0,00%")}</strong></td>
        <td class="no-print-sala" style="white-space:nowrap;">${!o._esEnte ? `<button type="button" class="secundario btn-cco-ficha-ej" data-oid="${o.id}" style="padding:3px 7px; font-size:0.71rem;">Ejecutiva</button><button type="button" class="secundario btn-cco-ficha-tec" data-oid="${o.id}" style="padding:3px 7px; font-size:0.71rem; margin-left:3px;">Técnica</button>` : `<small style="color:#6d28d9; font-weight:700;">Ente</small>`}</td>
      </tr>`;
  }).join("");
  tbody.querySelectorAll(".btn-cco-ficha-ej").forEach((btn) => {
    btn.addEventListener("click", () => {
      const oid = Number(btn.getAttribute("data-oid"));
      if (!oid) return;
      document.getElementById("panelSalaSituacional")?.classList.add("oculto");
      window.FVR_APP?.seleccionarObraPorId?.(oid, "ejecutiva");
    });
  });
  tbody.querySelectorAll(".btn-cco-ficha-tec").forEach((btn) => {
    btn.addEventListener("click", () => {
      const oid = Number(btn.getAttribute("data-oid"));
      if (!oid) return;
      document.getElementById("panelSalaSituacional")?.classList.add("oculto");
      window.FVR_APP?.seleccionarObraPorId?.(oid, "tecnica");
    });
  });
}

function exportarListadoCategoriasCcoCsv(listaScope) {
  const filas = filtrarListadoCategoriasCCO(listaScope || []);
  if (!filas.length) { alert("No hay obras para exportar en el filtro actual."); return; }
  const cols = ["Codigo", "Categoria", "Uso", "Nombre", "Estado", "Municipio_Parroquia", "Etiquetas", "Estatus", "Supervisores", "Contratista", "Edificios", "Viviendas", "Avance_Pct"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const out = [cols.join(",")];
  for (const o of filas) {
    const etqStr = Array.isArray(o.etiquetasClase) && o.etiquetasClase.length ? o.etiquetasClase.join(" / ") : (o.etiquetaClase || "GRIS");
    out.push([o.codigo, o.categoriaObra || "Habitabilidad", o.usoEdificacion || "", o.nombre, o.ubicacion?.estado || "", o.ubicacion?.municipioParroquia || "", etqStr, o.estatus || "", o.actores?.ingenieroSupervisor || "", o.actores?.contratista || "", o.metricas?.edificios || 0, o.metricas?.totalViviendas || 0, o.metricas?.avanceNum || 0].map(esc).join(","));
  }
  const blob = new Blob(["\uFEFF" + out.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `CCO_Listado_Obras_Categorias_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function poblarSelectorDestacadaSala(lista) {
  const sel = document.getElementById("salaSelectObraDestacada");
  if (!sel) return;
  const prev = obraDestacadaIdSala;
  sel.innerHTML =
    `<option value="">— Selección automática de obras emblemáticas —</option>` +
    lista
      .map((o) => `<option value="${o.id}">${escaparHtml(o.codigo)} — ${escaparHtml(o.ubicacion?.estado || "")} — ${escaparHtml(o.nombre.slice(0, 62))}</option>`)
      .join("");
  sel.value = prev && lista.some((o) => String(o.id) === String(prev)) ? prev : "";
}

function construirFotosPorObraSala(lista) {
  const porObra = {};
  for (const f of fotosAdjSalaCache) {
    const oid = mapaAvanceObraSala[Number(f.avance_id)];
    if (!oid) continue;
    if (!porObra[oid]) porObra[oid] = { antes: null, despues: null, durante: null };
    const et = String(f.etapa || "durante").toLowerCase();
    if (et === "antes" && !porObra[oid].antes) porObra[oid].antes = f;
    else if (et === "despues" && !porObra[oid].despues) porObra[oid].despues = f;
    else if (!porObra[oid].durante) porObra[oid].durante = f;
  }

  // Fallback con fotoPrincipal / galeriaFotos del mapper si aún no llegó el query directo
  for (const o of lista) {
    const oid = Number(o.id);
    if (!porObra[oid]) porObra[oid] = { antes: null, despues: null, durante: null };
    const todasFotosObra = [
      ...(o.fotoPrincipal ? [{ storage_path: o.fotoPrincipal, etapa: "durante", nombre: o.nombre }] : []),
      ...(o.galeriaFotos || []).map((g) => ({ storage_path: g.url, etapa: g.etapa || "durante", nombre: g.leyenda || o.nombre }))
    ];
    for (const f of todasFotosObra) {
      if (!esUrlImagenValida(f.storage_path)) continue;
      const et = String(f.etapa || "durante").toLowerCase();
      if (et === "antes" && !porObra[oid].antes) porObra[oid].antes = f;
      else if (et === "despues" && !porObra[oid].despues) porObra[oid].despues = f;
      else if (!porObra[oid].durante) porObra[oid].durante = f;
    }
  }
  return porObra;
}

function renderizarVitrinaEmblematica(lista) {
  const grid = document.getElementById("salaVitrinaObrasGrid");
  if (!grid) return;

  if (!lista.length) {
    grid.innerHTML = `<small style="color:var(--texto-suave);">No hay obras para mostrar en la vitrina con los filtros actuales.</small>`;
    return;
  }

  const fotosPorObra = construirFotosPorObraSala(lista);

  // Priorizar: 1) Obra fijada manualmente, 2) Obras con comparativa Antes + Después/Durante, 3) Obras con foto + mayor avance/viviendas
  const candidatas = [...lista].sort((a, b) => {
    const fA = fotosPorObra[Number(a.id)] || {};
    const fB = fotosPorObra[Number(b.id)] || {};
    const scoreA =
      (fA.antes && (fA.despues || fA.durante) ? 1000 : 0) +
      (fA.antes || fA.despues || fA.durante ? 300 : 0) +
      (Number(a.metricas?.avanceNum) || 0) * 2 +
      Math.min(100, (Number(a.metricas?.totalViviendas) || 0) / 5);
    const scoreB =
      (fB.antes && (fB.despues || fB.durante) ? 1000 : 0) +
      (fB.antes || fB.despues || fB.durante ? 300 : 0) +
      (Number(b.metricas?.avanceNum) || 0) * 2 +
      Math.min(100, (Number(b.metricas?.totalViviendas) || 0) / 5);
    return scoreB - scoreA;
  });

  let seleccion = candidatas.slice(0, 3);
  if (obraDestacadaIdSala) {
    const elegida = lista.find((o) => String(o.id) === String(obraDestacadaIdSala));
    if (elegida) {
      seleccion = [elegida, ...candidatas.filter((x) => Number(x.id) !== Number(elegida.id)).slice(0, 2)];
    }
  }

  grid.innerHTML = seleccion
    .map((o) => {
      const f = fotosPorObra[Number(o.id)] || {};
      const fotoIzq = f.antes || null;
      const fotoDer = f.despues || f.durante || null;

      let mediaHtml = "";
      if (fotoIzq && fotoDer && fotoIzq.storage_path !== fotoDer.storage_path) {
        const tagDer = f.despues ? "DESPUÉS" : "AVANCE";
        const clsDer = f.despues ? "despues" : "durante";
        mediaHtml = `
          <div class="sala-fotos-par">
            <div class="sala-foto-slot">
              <img src="${escaparHtml(fotoIzq.storage_path)}" alt="${escaparHtml(`${o.codigo} · ANTES — ${fotoIzq.nombre || o.nombre}`)}" />
              <span class="sala-foto-tag antes">ANTES</span>
            </div>
            <div class="sala-foto-slot">
              <img src="${escaparHtml(fotoDer.storage_path)}" alt="${escaparHtml(`${o.codigo} · ${tagDer} — ${fotoDer.nombre || o.nombre}`)}" />
              <span class="sala-foto-tag ${clsDer}">${tagDer}</span>
            </div>
          </div>
        `;
      } else if (fotoDer || fotoIzq) {
        const unica = fotoDer || fotoIzq;
        const tag = f.despues ? "DESPUÉS" : f.antes ? "ANTES" : "EN EJECUCIÓN";
        const cls = f.despues ? "despues" : f.antes ? "antes" : "durante";
        mediaHtml = `
          <div class="sala-fotos-unica">
            <div class="sala-foto-slot">
              <img src="${escaparHtml(unica.storage_path)}" alt="${escaparHtml(`${o.codigo} · ${tag} — ${unica.nombre || o.nombre}`)}" />
              <span class="sala-foto-tag ${cls}">${tag}</span>
            </div>
          </div>
        `;
      } else {
        mediaHtml = `
          <div class="sala-fotos-unica" style="display:flex; align-items:center; justify-content:center; flex-direction:column; color:#cbd5e1; background:linear-gradient(135deg,#0f2c59,#1e3a8a); padding:12px; text-align:center;">
            <strong style="font-size:1.5rem; color:#fde68a;">${escaparHtml(o.metricas.avanceTexto)}</strong>
            <small style="font-size:0.72rem; opacity:0.85;">Sin fotografía cargada en repositorio</small>
          </div>
        `;
      }

      const clsEtq = claseEtiquetaSala(o.etiquetaClase);
      return `
        <article class="sala-obra-card">
          ${mediaHtml}
          <div class="sala-obra-body">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <small style="font-weight:800; color:var(--primario);">${escaparHtml(o.codigo)} · ${escaparHtml(o.ubicacion?.estado || "")}</small>
              <span class="badge badge-${clsEtq}" style="font-size:0.65rem;">${escaparHtml(clsEtq)}</span>
            </div>
            <strong style="font-size:0.84rem; line-height:1.25;">${escaparHtml(o.nombre.slice(0, 78))}</strong>
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.76rem; color:var(--texto-suave); margin-top:auto; padding-top:6px; border-top:1px solid var(--borde);">
              <span>Avance: <strong style="color:#0f2c59;">${escaparHtml(o.metricas.avanceTexto)}</strong></span>
              <span>Viv.: <strong>${fmtNum(o.metricas.totalViviendas)}</strong> · Fam.: <strong>${fmtNum(o.metricas.familias)}</strong></span>
            </div>
            ${!o._esEnte
              ? `<button type="button" class="secundario no-print-sala btn-sala-abrir-ficha" data-oid="${o.id}" style="margin-top:4px; padding:4px 8px; font-size:0.73rem;">Abrir Ficha Ejecutiva</button>`
              : `<small style="color:#6d28d9; font-weight:700;">Ente: ${escaparHtml(o._enteSiglas || "Adscrito")}</small>`}
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll(".btn-sala-abrir-ficha").forEach((btn) => {
    btn.addEventListener("click", () => {
      const oid = Number(btn.getAttribute("data-oid"));
      if (!oid) return;
      document.getElementById("panelSalaSituacional")?.classList.add("oculto");
      window.FVR_APP?.seleccionarObraPorId?.(oid, "ejecutiva");
    });
  });
}

function abrirSalaSituacionalDirecto() {
  const panel = document.getElementById("panelSalaSituacional");
  const btn = document.getElementById("btnToggleSalaSituacional");
  if (!panel || !btn) return;
  if (window.FVR_PERMISOS?.puede && !window.FVR_PERMISOS.puede("sala_situacional")) return;
  if (panel.classList.contains("oculto")) {
    btn.click();
  } else {
    cargarDatosSalaSituacional();
  }
}

window.FVR_SALA_SITUACIONAL = {
  abrir: abrirSalaSituacionalDirecto,
  recargar: cargarDatosSalaSituacional
};

function iniciarSalaSituacional() {
  crearInterfazSalaSituacional();
  window.FVR_PERMISOS?.reaplicar?.();

  window.addEventListener("fvr:datos-cargados", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const panel = document.getElementById("panelSalaSituacional");
    if (panel && !panel.classList.contains("oculto")) {
      cargarDatosSalaSituacional();
    }
  });

  window.addEventListener("fvr:auth-cambio", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const panel = document.getElementById("panelSalaSituacional");
    if (panel && !panel.classList.contains("oculto")) {
      if (window.FVR_PERMISOS?.puede && !window.FVR_PERMISOS.puede("sala_situacional")) {
        panel.classList.add("oculto");
      } else {
        cargarDatosSalaSituacional();
      }
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarSalaSituacional);
} else {
  iniciarSalaSituacional();
}
