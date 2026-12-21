// mod-ficha-tecnica.js — Ficha Técnica Integral Completa de Obra (Infraestructura, Edificios/Apartamentos/Casas con Etiquetas a Color, Población/Resguardo, Actores, Cronograma, Fuerza Laboral, Componentes, Historial, Alertas y Expedientes)
import { supabase } from "./supabase-api.js";
import { VE_ESTADOS_ETIQUETAS, normalizarEstadoVE } from "./ve-geo.js";

let filtroTipoEdif = "TODOS"; // "TODOS" | "EDIFICIO" | "CASA"
let filtroColorEtq = "TODAS"; // "TODAS" | "ROJO" | "AMARILLO" | "VERDE" | "BLANCA" | "GRIS"
let extrasTecnicaCache = new Map();

const ETIQ_META = {
  ROJO: { nombre: "ROJA", desc: "Crítico / Daño severo", emisor: "", bg: "#fee2e2", fg: "#991b1b", dot: "#dc2626", border: "#dc2626", img: "./etiq-cph-roja.png?v=cph2" },
  AMARILLO: { nombre: "AMARILLA", desc: "Alerta / Daño moderado", emisor: "", bg: "#fef9c3", fg: "#854d0e", dot: "#eab308", border: "#eab308", img: "./etiq-cph-amarilla.png?v=cph2" },
  VERDE: { nombre: "VERDE", desc: "Habitable / Acceso permitido", emisor: "", bg: "#dcfce7", fg: "#166534", dot: "#16a34a", border: "#16a34a", img: "./etiq-cph-verde.png?v=cph2" },
  BLANCA: { nombre: "CERT. BLANCA", desc: "Cert. Habitabilidad FVR", emisor: "FVR", bg: "#ffffff", fg: "#0f2c59", dot: "#ffffff", border: "#0f2c59", img: "./cert-habitabilidad-blanca.jpg?v=cph3" },
  GRIS: { nombre: "GRIS", desc: "Pendiente evaluación", emisor: "", bg: "#f1f5f9", fg: "#334155", dot: "#64748b", border: "#64748b", img: "" },
  NEGRO: { nombre: "NEGRO", desc: "Colapso / Demolición", emisor: "", bg: "#1e293b", fg: "#f8fafc", dot: "#0f172a", border: "#0f172a", img: "" }
};

const ESTATUS_MAP = {
  en_ejecucion: { txt: "En ejecución", cls: "badge-AMARILLO" },
  culminada: { txt: "Culminada", cls: "badge-VERDE" },
  entregada: { txt: "Entregada", cls: "badge-VERDE" },
  paralizada: { txt: "Paralizada", cls: "badge-ROJO" },
  planificada: { txt: "Planificada", cls: "badge-NEUTRO" }
};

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

function fmtPct(n, dec = 2) {
  return `${(Number(n) || 0).toFixed(dec).replace(".", ",")}%`;
}

function fmtFecha(raw) {
  if (!raw || raw === "Por definir" || raw === "—") return "Por definir";
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(raw);
}

function normEtqClave(cls) {
  const up = String(cls || "").toUpperCase().trim();
  if (ETIQ_META[up]) return up;
  if (up.includes("ROJ")) return "ROJO";
  if (up.includes("AMARILL")) return "AMARILLO";
  if (up.includes("VERD")) return "VERDE";
  if (up.includes("BLANC")) return "BLANCA";
  if (up.includes("NEGR")) return "NEGRO";
  return "GRIS";
}

function renderPillEtiquetaColor(claveRaw, textoExtra = "") {
  const k = normEtqClave(claveRaw);
  const m = ETIQ_META[k] || ETIQ_META.GRIS;
  return `
    <span class="ft-etq-pill" style="background:${m.bg}; color:${m.fg}; border-color:${m.border};">
      <span class="ft-etq-dot" style="background:${m.dot}; border-color:${m.border};"></span>
      <span>${escaparHtml(textoExtra || `${m.nombre} (${m.emisor})`)}</span>
    </span>
  `;
}

function separarListaActividades(texto) {
  const raw = String(texto || "").trim();
  if (!raw || raw === "—") return [];
  const partes = raw
    .split(/\r?\n|•|;/)
    .map((s) => s.replace(/^[-*·\d.)\s]+/, "").trim())
    .filter((s) => s.length >= 2);
  const vistos = new Set();
  return partes.filter((p) => {
    const k = p.toLowerCase();
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

async function cargarExtrasTecnicosObra(obraId, forzar = false) {
  const oid = Number(obraId);
  if (!oid) return { alertas: [], expedientes: [], compBloques: [] };
  if (!forzar && extrasTecnicaCache.has(oid)) return extrasTecnicaCache.get(oid);

  try {
    const [rAlert, rExp, rComp] = await Promise.all([
      supabase
        .from("obras_alertas_paralizaciones")
        .select("id, tipo, gravedad, titulo, descripcion, estatus, fecha_evento, created_at")
        .eq("obra_id", oid)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("obras_expediente_documentos")
        .select("id, categoria, nombre_documento, numero_referencia, fecha_documento, archivo_url, created_at")
        .eq("obra_id", oid)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("obras_avance_componentes_bloques")
        .select("bloque_id, bloque_nombre, avance_componentes_calc, avance_bloque_calc, updated_at")
        .eq("obra_id", oid)
        .order("bloque_id", { ascending: true })
    ]);

    const res = {
      alertas: rAlert?.error ? [] : (rAlert?.data || []),
      expedientes: rExp?.error ? [] : (rExp?.data || []),
      compBloques: rComp?.error ? [] : (rComp?.data || [])
    };
    extrasTecnicaCache.set(oid, res);
    return res;
  } catch {
    return { alertas: [], expedientes: [], compBloques: [] };
  }
}

function inyectarEstilosFichaTecnica() {
  if (document.getElementById("estilosFichaTecnicaIntegralFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosFichaTecnicaIntegralFVR";
  st.textContent = `
    #fichaTecnica.ft-integral-activa:not(.oculto) {
      display: block !important;
      padding: 0 !important;
      overflow: hidden;
      border: 1px solid var(--borde, #cbd5e1);
    }

    .ft-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      padding: 10px 16px;
      background: var(--superficie-suave, #f1f5f9);
      border-bottom: 1px solid var(--borde, #cbd5e1);
      font-size: 0.78rem;
    }

    .ft-doc-wrap {
      padding: 18px 20px 22px;
      background: var(--superficie, #ffffff);
      color: var(--texto, #0f172a);
    }

    .ft-banner {
      background: linear-gradient(120deg, #0b2247 0%, #143870 72%, #1e4b8f 100%);
      color: #ffffff;
      border-radius: 11px;
      padding: 13px 18px 16px;
      border-bottom: 4px solid #d4a017;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .ft-banner-top-logos {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.2);
    }

    .ft-logos-png-pair {
      display: flex;
      align-items: center;
      gap: 11px;
      flex-shrink: 0;
    }

    .ft-logo-pres-png {
      height: 36px;
      width: auto;
      display: block;
      object-fit: contain;
      filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.28));
    }

    .ft-logo-fvr-png {
      height: 44px;
      width: auto;
      display: block;
      object-fit: contain;
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.3));
    }

    .ft-logo-sep-png {
      width: 1px;
      height: 30px;
      background: rgba(255, 255, 255, 0.32);
      display: inline-block;
      flex-shrink: 0;
    }

    .ft-banner-body {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 14px;
      align-items: center;
    }

    .ft-banner-code {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 0.74rem;
      font-weight: 800;
      letter-spacing: 0.5px;
      color: #fde68a;
      text-transform: uppercase;
    }

    .ft-banner h2 {
      margin: 4px 0 5px;
      font-size: 1.24rem;
      font-weight: 900;
      line-height: 1.2;
      color: #ffffff;
    }

    .ft-banner-ubi {
      font-size: 0.82rem;
      color: #dbeafe;
      line-height: 1.35;
    }

    .ft-banner-avance {
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(250, 204, 21, 0.45);
      border-radius: 10px;
      padding: 10px 15px;
      text-align: center;
      min-width: 175px;
    }

    .ft-banner-avance small {
      display: block;
      font-size: 0.64rem;
      letter-spacing: 0.6px;
      color: #fde68a;
      font-weight: 800;
      text-transform: uppercase;
    }

    .ft-banner-avance .ft-pct-big {
      font-size: 1.95rem;
      font-weight: 900;
      line-height: 1.1;
      color: #ffffff;
      margin: 3px 0 5px;
      font-variant-numeric: tabular-nums;
    }

    .ft-prog-track {
      height: 8px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.22);
      overflow: hidden;
    }

    .ft-prog-fill {
      height: 100%;
      background: linear-gradient(90deg, #38bdf8 0%, #22c55e 100%);
    }

    .ft-sec {
      margin-top: 18px;
    }

    .ft-sec-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      padding-bottom: 6px;
      margin-bottom: 10px;
      border-bottom: 2px solid #0f2c59;
    }

    .ft-sec-hdr h3 {
      margin: 0;
      font-size: 0.96rem;
      font-weight: 800;
      color: var(--primario, #0f2c59);
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    .ft-etq-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1.5px solid;
      font-size: 0.71rem;
      font-weight: 800;
      white-space: nowrap;
      line-height: 1.25;
    }

    .ft-etq-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      border: 1.5px solid;
      flex-shrink: 0;
    }

    .ft-resumen-etq-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
      margin-top: 10px;
    }

    .ft-etq-stat {
      border-radius: 9px;
      border: 1.5px solid;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      cursor: pointer;
      transition: transform 0.12s ease;
    }

    .ft-etq-stat:hover {
      transform: translateY(-1px);
    }

    .ft-etq-stat.activa {
      box-shadow: 0 0 0 2.5px #0f2c59;
    }

    .ft-etq-stat small {
      font-size: 0.65rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    .ft-etq-stat strong {
      font-size: 1.12rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    .ft-etq-stat span {
      font-size: 0.7rem;
      opacity: 0.9;
    }

    .ft-etq-stat-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
    }

    .ft-etq-mini-img {
      height: 34px;
      width: auto;
      aspect-ratio: 960 / 710;
      object-fit: cover;
      border-radius: 0;
      border: none;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.22);
      flex-shrink: 0;
    }

    .ft-banner-etq-img {
      height: 58px;
      width: auto;
      aspect-ratio: 960 / 710;
      object-fit: cover;
      border-radius: 0;
      border: none;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.32);
      cursor: zoom-in;
      flex-shrink: 0;
    }



    .ft-cert-flecha {
      font-size: 1.15rem;
      font-weight: 900;
      color: #fde68a;
      line-height: 1;
    }

    .ft-cert-badge-blq {
      display: inline-block;
      margin-top: 3px;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 0.64rem;
      font-weight: 800;
      background: #ffffff;
      color: #0f2c59;
      border: 1.5px solid #0f2c59;
      white-space: nowrap;
    }

    .ft-viv-strip {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 8px;
      margin-top: 10px;
    }

    .ft-viv-cell {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #e2e8f0);
      border-top: 3px solid #0f2c59;
      border-radius: 8px;
      padding: 7px 9px;
      text-align: center;
    }

    .ft-viv-cell small {
      display: block;
      font-size: 0.64rem;
      font-weight: 800;
      text-transform: uppercase;
      color: var(--texto-suave, #475569);
    }

    .ft-viv-cell strong {
      font-size: 1.15rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    .ft-stacked-bar {
      display: flex;
      height: 10px;
      border-radius: 999px;
      overflow: hidden;
      background: #e2e8f0;
      margin-top: 8px;
    }

    .ft-info-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .ft-card-box {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 0.82rem;
    }

    .ft-card-box h4 {
      margin: 0 0 8px;
      font-size: 0.84rem;
      font-weight: 800;
      color: var(--primario, #0f2c59);
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    .ft-kv-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .ft-kv-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      border-bottom: 1px dashed var(--borde, #e2e8f0);
      padding-bottom: 4px;
      line-height: 1.35;
    }

    .ft-kv-row:last-child {
      border-bottom: none;
      padding-bottom: 0;
    }

    .ft-kv-row span:first-child {
      color: var(--texto-suave, #475569);
      font-weight: 700;
      flex-shrink: 0;
    }

    .ft-kv-row span:last-child {
      text-align: right;
      color: var(--texto, #0f172a);
      font-weight: 600;
    }

    .ft-table-wrap {
      overflow-x: auto;
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 9px;
    }

    .ft-table {
      width: 100%;
      border-collapse: collapse;
      margin: 0;
      font-size: 0.77rem;
    }

    .ft-table th {
      background: #0f2c59 !important;
      color: #ffffff !important;
      font-size: 0.67rem !important;
      font-weight: 800 !important;
      text-transform: uppercase;
      letter-spacing: 0.35px;
      padding: 7px 7px !important;
      white-space: nowrap;
    }

    .ft-table td {
      padding: 6px 7px !important;
      border-bottom: 1px solid var(--borde, #e2e8f0);
      vertical-align: top;
      line-height: 1.32;
    }

    .ft-table tfoot td {
      background: #f1f5f9;
      font-weight: 800;
      color: #0f2c59;
      border-top: 2px solid #0f2c59;
    }

    .ft-mini-bar {
      width: 58px;
      height: 6px;
      border-radius: 999px;
      background: #e2e8f0;
      overflow: hidden;
      margin-top: 3px;
    }

    .ft-mini-bar > div {
      height: 100%;
      background: #0f2c59;
    }

    .ft-filtros-blq {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      align-items: center;
    }

    .ft-chip-btn {
      padding: 4px 9px !important;
      font-size: 0.72rem !important;
      border-radius: 999px !important;
      border: 1px solid var(--borde, #cbd5e1) !important;
      background: var(--superficie, #ffffff) !important;
      color: var(--texto, #334155) !important;
      font-weight: 700 !important;
    }

    .ft-chip-btn.activa {
      background: #0f2c59 !important;
      color: #ffffff !important;
      border-color: #0f2c59 !important;
    }

    .ft-act-cols {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px 18px;
      margin: 6px 0 0;
      padding-left: 16px;
      font-size: 0.79rem;
      line-height: 1.35;
    }

    @media (max-width: 960px) {
      .ft-banner-body { grid-template-columns: 1fr; }
      .ft-resumen-etq-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .ft-viv-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .ft-info-grid { grid-template-columns: 1fr; }
      .ft-act-cols { grid-template-columns: 1fr; }
    }

    @media print {
      body.imprimiendo-ficha-tecnica * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body.imprimiendo-ficha-tecnica .topbar,
      body.imprimiendo-ficha-tecnica .barra-simulador-fvr,
      body.imprimiendo-ficha-tecnica .controles-barra,
      body.imprimiendo-ficha-tecnica #seccionMapa,
      body.imprimiendo-ficha-tecnica #panelResumenMapaInicio,
      body.imprimiendo-ficha-tecnica #fichaEjecutiva,
      body.imprimiendo-ficha-tecnica #contenedorModulosExtra,
      body.imprimiendo-ficha-tecnica #panelLogPublicoObra,
      body.imprimiendo-ficha-tecnica #bannerReporteEspecialObra,
      body.imprimiendo-ficha-tecnica #bandejaFlujoObrasFVR,
      body.imprimiendo-ficha-tecnica #avisoAlcanceRol,
      body.imprimiendo-ficha-tecnica #btnSoporteFlotanteFVR,
      body.imprimiendo-ficha-tecnica #modalSoporteFVR,
      body.imprimiendo-ficha-tecnica .no-print-tecnica {
        display: none !important;
      }
      body.imprimiendo-ficha-tecnica main.contenedor {
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-ficha-tecnica #fichaTecnica {
        display: block !important;
        border: none !important;
        box-shadow: none !important;
        margin: 0 !important;
      }
      body.imprimiendo-ficha-tecnica .ft-doc-wrap {
        padding: 4px 8px !important;
      }
      body.imprimiendo-ficha-tecnica .ft-sec {
        page-break-inside: avoid;
        break-inside: avoid;
      }
      body.imprimiendo-ficha-tecnica .ft-sec-tabla {
        page-break-inside: auto;
        break-inside: auto;
      }
      body.imprimiendo-ficha-tecnica .ft-resumen-etq-grid {
        grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-ficha-tecnica .ft-viv-strip {
        grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
      }
      body.imprimiendo-ficha-tecnica .ft-info-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      }
    }
  `;
  document.head.appendChild(st);
}

function asegurarContenedorFichaTecnica() {
  const art = document.getElementById("fichaTecnica");
  if (!art) return null;

  if (!art.dataset.ftInit) {
    Array.from(art.children).forEach((ch) => {
      if (ch.id !== "ftRootWrap") {
        ch.classList.add("oculto");
        ch.setAttribute("data-ft-legacy", "1");
      }
    });
    art.classList.add("ft-integral-activa");
    art.dataset.ftInit = "1";
  }

  let root = document.getElementById("ftRootWrap");
  if (!root) {
    root = document.createElement("div");
    root.id = "ftRootWrap";
    art.appendChild(root);
  }
  return root;
}

function imprimirFichaTecnicaPDF() {
  let st = document.getElementById("estiloPaginaFichaTecnica");
  if (!st) {
    st = document.createElement("style");
    st.id = "estiloPaginaFichaTecnica";
    st.textContent = "@media print { @page { size: letter portrait; margin: 8mm; } }";
    document.head.appendChild(st);
  }
  document.body.classList.add("imprimiendo-ficha-tecnica");
  const limpiar = () => {
    document.body.classList.remove("imprimiendo-ficha-tecnica");
    document.getElementById("estiloPaginaFichaTecnica")?.remove();
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  setTimeout(() => {
    window.print();
    setTimeout(limpiar, 1500);
  }, 80);
}

export async function renderizarFichaTecnicaIntegral(obra = null, { forzarRecarga = false } = {}) {
  const root = asegurarContenedorFichaTecnica();
  if (!root) return;

  const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!o) {
    root.innerHTML = `
      <div class="ft-toolbar no-print-tecnica">
        <div class="fvr-ficha-seg" role="tablist" aria-label="Tipo de ficha">
          <button type="button" class="fvr-ficha-seg-btn activa" disabled>Técnica Integral</button>
          ${window.FVR_PERMISOS?.puede?.("ficha_ejecutiva") !== false
            ? `<button type="button" id="btnFtIrEjecutiva" class="fvr-ficha-seg-btn">Ejecutiva 16:9</button>`
            : ""}
          ${window.FVR_PERMISOS?.puede?.("ficha_entrega") !== false
            ? `<button type="button" id="btnFtIrEntrega" class="fvr-ficha-seg-btn">Entrega Presidencial</button>`
            : ""}
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <button type="button" id="btnFtEditarObraVacia" class="fvr-tb-btn-neutro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Editar Obra / Edificios</span></button>
          <button type="button" id="btnFtImprimirVacia" class="fvr-tb-btn-primario"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg><span>Imprimir / PDF</span></button>
        </div>
      </div>
      <div style="padding:32px 20px; text-align:center; border:1.5px dashed var(--borde, #cbd5e1); border-radius:10px; background:var(--superficie-suave, #f8fafc); color:var(--texto-suave);">
        <strong style="display:block; color:var(--primario); font-size:0.95rem; margin-bottom:6px;">Ninguna obra seleccionada todavía</strong>
        Usa los filtros superiores y elige la obra en el desplegable de arriba para cargar su <strong>Ficha Técnica Integral</strong>.
      </div>
    `;
    document.getElementById("btnFtIrEjecutiva")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("ejecutiva"));
    document.getElementById("btnFtIrEntrega")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("entrega"));
    document.getElementById("btnFtEditarObraVacia")?.addEventListener("click", () => {
      alert("Selecciona primero una obra en el desplegable superior para editarla.");
      window.FVR_APP?.enfocarSelectorObra?.();
    });
    document.getElementById("btnFtImprimirVacia")?.addEventListener("click", () => {
      alert("Selecciona primero una obra en el desplegable superior para imprimir su ficha.");
      window.FVR_APP?.enfocarSelectorObra?.();
    });
    return;
  }

  const bloques = o.bloques || [];
  const extras = await cargarExtrasTecnicosObra(o.id, forzarRecarga);

  const estadoNombre = VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(o.ubicacion?.estado)] || o.ubicacion?.estado || "—";
  const stInfo = ESTATUS_MAP[String(o.estatus || "").toLowerCase()] || { txt: o.estatus || "Sin reporte", cls: "badge-NEUTRO" };
  const m = o.metricas || {};
  const v = m.viviendas || {};
  const c = o.cronograma || {};
  const a = o.actores || {};
  const com = o.comunitario || {};

  // Clasificar edificaciones (Edificios vs Casas) y conteo por etiqueta de color
  const conteoColor = {
    ROJO: { edifs: 0, casasReg: 0, vivs: 0 },
    AMARILLO: { edifs: 0, casasReg: 0, vivs: 0 },
    VERDE: { edifs: 0, casasReg: 0, vivs: 0 },
    BLANCA: { edifs: 0, casasReg: 0, vivs: 0 },
    GRIS: { edifs: 0, casasReg: 0, vivs: 0 }
  };

  let cantEdifBlq = 0;
  let cantCasasReg = 0;
  for (const b of bloques) {
    const k = normEtqClave(b.etiquetaClase);
    const esCasa = String(b.tipoUnidad || "Edificio").toLowerCase().includes("casa");
    if (esCasa) cantCasasReg += 1;
    else cantEdifBlq += 1;
    if (conteoColor[k]) {
      if (esCasa) conteoColor[k].casasReg += 1;
      else conteoColor[k].edifs += 1;
      conteoColor[k].vivs += Number(b.unidadesTotal) || 0;
    }
  }

  // Si no hay bloques individuales, reflejar la etiqueta general de la obra en el semáforo
  if (!bloques.length) {
    const kObra = normEtqClave(o.etiquetaClase);
    if (conteoColor[kObra]) {
      conteoColor[kObra].edifs = Number(m.edificios) || 0;
      conteoColor[kObra].casasReg = Number(m.casas) > 0 ? 1 : 0;
      conteoColor[kObra].vivs = Number(m.totalViviendas) || 0;
    }
  }

  // Filtrar tabla de edificaciones según selección del usuario
  const bloquesFiltrados = bloques.filter((b) => {
    const esCasa = String(b.tipoUnidad || "Edificio").toLowerCase().includes("casa");
    if (filtroTipoEdif === "EDIFICIO" && esCasa) return false;
    if (filtroTipoEdif === "CASA" && !esCasa) return false;
    if (filtroColorEtq !== "TODAS" && normEtqClave(b.etiquetaClase) !== filtroColorEtq) return false;
    return true;
  });

  // Totales de las filas filtradas
  const totTabla = bloquesFiltrados.reduce(
    (acc, b) => {
      acc.modulos += Number(b.modulos) || 0;
      acc.total += Number(b.unidadesTotal) || 0;
      acc.sinInt += Number(b.sinIntervenir) || 0;
      acc.porInt += Number(b.porIntervenir) || 0;
      acc.ejec += Number(b.enEjecucion) || 0;
      acc.culm += Number(b.culminadas) || 0;
      acc.entr += Number(b.entregadas) || 0;
      acc.pend += Number(b.pendientesEntregar) || 0;
      acc.fam += Number(b.familias) || 0;
      acc.pers += Number(b.personas) || 0;
      acc.carp += Number(b.familiasCarpas) || 0;
      acc.ref += Number(b.familiasRefugio) || 0;
      acc.camp += Number(b.familiasCampamento) || 0;
      return acc;
    },
    { modulos: 0, total: 0, sinInt: 0, porInt: 0, ejec: 0, culm: 0, entr: 0, pend: 0, fam: 0, pers: 0, carp: 0, ref: 0, camp: 0 }
  );

  // Barra apilada de estado de viviendas
  const baseViv = Math.max(1, Number(v.totalBloques) || Number(m.totalViviendas) || 0);
  const pctEntr = Math.min(100, ((Number(v.entregadas) || 0) / baseViv) * 100);
  const pctPendEnt = Math.min(100 - pctEntr, ((Number(v.pendientesEntregar) || 0) / baseViv) * 100);
  const pctEjec = Math.min(100 - pctEntr - pctPendEnt, ((Number(v.enEjecucion) || 0) / baseViv) * 100);
  const pctSinInt = Math.min(100 - pctEntr - pctPendEnt - pctEjec, ((Number(v.sinIntervenir) || 0) / baseViv) * 100);

  // Actividades en ejecución validadas
  const listaActividades = separarListaActividades(o.tecnico?.actividadesValidadas || o.tecnico?.frentesTrabajo);

  // Consolidar organizaciones comunitarias desde bloques o desde obra
  const comunasUniq = [...new Set([...bloques.map((b) => b.comuna), com.comuna].filter(Boolean))];
  const consejosUniq = [...new Set([...bloques.map((b) => b.consejoComunal), com.consejoComunal].filter(Boolean))];
  const condominiosUniq = [...new Set([...bloques.map((b) => b.condominio), com.condominio].filter(Boolean))];
  const situacionesUniq = [...new Set([...bloques.map((b) => b.situacionFamilias), com.situacionFamilias].filter(Boolean))];

  // Resumen de los 5 componentes si hay carga en obras_avance_componentes_bloques
  const compResumenMap = {};
  for (const row of extras.compBloques || []) {
    const calc = row.avance_componentes_calc || {};
    for (const [k, val] of Object.entries(calc)) {
      if (!compResumenMap[k]) compResumenMap[k] = { suma: 0, n: 0 };
      compResumenMap[k].suma += Number(val) || 0;
      compResumenMap[k].n += 1;
    }
  }
  const compEntries = Object.entries(compResumenMap).map(([k, info]) => ({
    nombre: k,
    pct: info.n > 0 ? info.suma / info.n : 0
  }));

  const gpsObraTxt = o.ubicacion?.esCoordenadaExacta
    ? `${Number(o.ubicacion.latExacta).toFixed(6)}, ${Number(o.ubicacion.lngExacta).toFixed(6)} (GPS exacto)`
    : "Coordenada referencial estadal (sin GPS exacto)";

  const alertasActivas = (extras.alertas || []).filter((x) => String(x.estatus || "").toUpperCase() !== "RESUELTA");

  const estatusLow = String(o.estatus || "").toLowerCase();
  const tieneFechaEntregaObra = Boolean(c.entrega && c.entrega !== "Por definir" && c.entrega !== "—");
  const hayVivEntregadas = (Number(v.entregadas) || 0) > 0 || bloques.some((b) => (Number(b.entregadas) || 0) > 0 || normEtqClave(b.etiquetaClase) === "BLANCA");
  const hayVivCulminadas = (Number(v.culminadas) || 0) > 0 || estatusLow === "culminada" || (Number(m.avanceNum) || 0) >= 100;
  const obraConCertificado = estatusLow === "entregada" || normEtqClave(o.etiquetaClase) === "BLANCA" || hayVivEntregadas || hayVivCulminadas || tieneFechaEntregaObra;
  const estadoCertObraTxt = (estatusLow === "entregada" || hayVivEntregadas || normEtqClave(o.etiquetaClase) === "BLANCA")
    ? "Certificado de Habitabilidad Emitido"
    : "Apta para Certificado de Habitabilidad (Entrega)";

  root.innerHTML = `
    <div class="ft-toolbar no-print-tecnica">
      <div class="fvr-ficha-seg" role="tablist" aria-label="Tipo de ficha">
        <button type="button" class="fvr-ficha-seg-btn activa" disabled>Técnica Integral</button>
        ${window.FVR_PERMISOS?.puede?.("ficha_ejecutiva") !== false
          ? `<button type="button" id="btnFtIrEjecutiva" class="fvr-ficha-seg-btn">Ejecutiva 16:9</button>`
          : ""}
        ${window.FVR_PERMISOS?.puede?.("ficha_entrega") !== false
          ? `<button type="button" id="btnFtIrEntrega" class="fvr-ficha-seg-btn">Entrega Presidencial</button>`
          : ""}
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <button type="button" id="btnFtEditarObra" class="fvr-tb-btn-neutro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Editar Obra / Edificios</span></button>
        <button type="button" id="btnFtImprimir" class="fvr-tb-btn-primario"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg><span>Imprimir / PDF</span></button>
      </div>
    </div>

    <div class="ft-doc-wrap">
      <!-- ENCABEZADO TÉCNICO -->
      <header class="ft-banner">
        <div class="ft-banner-top-logos">
          <div class="ft-logos-png-pair">
            <img src="./logo-presidencia-blanco.png" alt="Despacho de la Presidencia" class="ft-logo-pres-png" onerror="this.style.display='none'" />
            <span class="ft-logo-sep-png" aria-hidden="true"></span>
            <img src="./logo-fvr-blanco.png" alt="Plan Venezuela Renace" class="ft-logo-fvr-png" onerror="this.style.display='none'" />
          </div>
          <div style="text-align:right; font-size:0.72rem; font-weight:800; letter-spacing:0.6px; color:#fde68a; text-transform:uppercase; line-height:1.25;">
            FICHA TÉCNICA INTEGRAL DE OBRA<br/><span style="color:#dbeafe; font-weight:700;">FUNDACIÓN VENEZUELA RENACE</span>
          </div>
        </div>
        <div class="ft-banner-body">
        <div>
          <div class="ft-banner-code">
            <span>${escaparHtml(o.codigo)} · ID ${escaparHtml(o.id)}</span>
            <span>·</span>
            <span>${escaparHtml(o.tipologia)}</span>
            <span class="badge ${stInfo.cls}" style="font-size:0.66rem;">${escaparHtml(stInfo.txt.toUpperCase())}</span>
          </div>
          <h2>${escaparHtml(o.nombre)}</h2>
          <div class="ft-banner-ubi">
            <strong>${escaparHtml(estadoNombre)}</strong> · ${escaparHtml(o.ubicacion?.municipioParroquia || "—")}
            ${o.ubicacion?.referencia && o.ubicacion.referencia !== "—" ? `<br/>Dirección / Referencia: ${escaparHtml(o.ubicacion.referencia)}` : ""}
            <br/><span style="opacity:0.9; font-size:0.76rem;">GPS: ${escaparHtml(gpsObraTxt)}</span>
          </div>
          <div style="margin-top:8px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            ${(() => {
              const listaEtqFt = Array.isArray(o.etiquetasClase) && o.etiquetasClase.length
                ? o.etiquetasClase.map(normEtqClave)
                : [normEtqClave(o.etiquetaClase)];
              const imgsCph = listaEtqFt
                .filter((k) => k !== "BLANCA" && ETIQ_META[k]?.img)
                .map((k) => `<img src="${ETIQ_META[k].img}" alt="Etiqueta de Habitabilidad ${escaparHtml(ETIQ_META[k].nombre)}" class="ft-banner-etq-img ft-img-zoom" onerror="this.style.display='none'" />`);
              const certHtml = obraConCertificado
                ? `${imgsCph.length ? `<span class="ft-cert-flecha" aria-hidden="true">→</span>` : ""}<img src="./cert-habitabilidad-blanca.jpg?v=cph3" alt="Certificado de Habitabilidad — ${escaparHtml(o.nombre)}" class="ft-banner-etq-img ft-img-zoom" onerror="this.style.display='none'" />`
                : "";
              const pillsHtml = listaEtqFt.length > 1
                ? listaEtqFt.map((k) => renderPillEtiquetaColor(k)).join("")
                : renderPillEtiquetaColor(listaEtqFt[0], o.etiqueta);
              return `
                ${imgsCph.join("")}
                ${certHtml}
                <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                  ${pillsHtml}
                  ${obraConCertificado ? `<span class="ft-etq-pill" style="background:#ffffff; color:#0f2c59; border-color:#fde68a;">✓ ${escaparHtml(estadoCertObraTxt)}</span>` : ""}
                  ${o.emisorEtiqueta ? `<span style="font-size:0.72rem; color:#dbeafe;">Emisor: <strong>${escaparHtml(o.emisorEtiqueta)}</strong></span>` : ""}
                  ${com.fechaInspeccion ? `<span style="font-size:0.72rem; color:#fde68a;">Inspección Habitabilidad: <strong>${escaparHtml(fmtFecha(com.fechaInspeccion))}</strong></span>` : ""}
                </div>
              `;
            })()}
          </div>
        </div>

        <div class="ft-banner-avance">
          <small>Avance Físico Oficial</small>
          <div class="ft-pct-big">${escaparHtml(m.avanceTexto || "0,00%")}</div>
          <div class="ft-prog-track"><div class="ft-prog-fill" style="width:${Math.min(100, Math.max(0, Number(m.avanceNum) || 0)).toFixed(2)}%;"></div></div>
          <small style="margin-top:5px; color:#cbd5e1; text-transform:none;">
            Fuente: ${escaparHtml(m.fuenteAvance || "SIN REPORTE")}
            ${m.deltaSemanal !== null && m.deltaSemanal !== undefined ? ` · Δ ${m.deltaSemanal > 0 ? "+" : ""}${fmtPct(m.deltaSemanal)}` : ""}
          </small>
          ${m.pendientesValidacion > 0 ? `<small style="color:#fde047; margin-top:2px;">${m.pendientesValidacion} corte(s) por validar</small>` : ""}
        </div>
        </div>
      </header>

      <!-- SECCIÓN 1: INFRAESTRUCTURA, VIVIENDAS Y SEMÁFORO DE ETIQUETAS POR COLOR -->
      <section class="ft-sec">
        <div class="ft-sec-hdr">
          <h3>1. Infraestructura, Viviendas y Distribución por Etiqueta de Color</h3>
          <small style="color:var(--texto-suave);">Total calculado automáticamente desde ${bloques.length > 0 ? `${bloques.length} edificación(es) registradas` : "metas generales de la obra"}</small>
        </div>

        <div class="kpis-fila">
          <div class="kpi-box" style="border-top-color:#0f2c59;">
            <small>Total Viviendas</small>
            <div><strong>${fmtNum(m.totalViviendas)}</strong><small style="text-transform:none;">Aptos: ${fmtNum(m.apartamentos)} + Casas: ${fmtNum(m.casas)}</small></div>
          </div>
          <div class="kpi-box" style="border-top-color:#0369a1;">
            <small>Edificios / Torres / Bloques</small>
            <div><strong>${fmtNum(m.edificios)}</strong>${m.modulos > 0 ? `<small style="text-transform:none;">${fmtNum(m.modulos)} módulo(s)</small>` : `<small style="text-transform:none;">${fmtNum(m.apartamentos)} apartamentos</small>`}</div>
          </div>
          <div class="kpi-box" style="border-top-color:#0d9488;">
            <small>Casas</small>
            <div><strong>${fmtNum(m.casas)}</strong><small style="text-transform:none;">${cantCasasReg > 0 ? `${cantCasasReg} registro(s) de casas` : "Viviendas unifamiliares"}</small></div>
          </div>
          <div class="kpi-box" style="border-top-color:#15803d;">
            <small>Familias / Personas</small>
            <div><strong>${fmtNum(m.familias)} fam.</strong><small style="text-transform:none;">${m.habitantes > 0 ? `${fmtNum(m.habitantes)} personas` : "Personas opcional"}</small></div>
          </div>
          ${(m.instituciones > 0 || m.aulas > 0)
            ? `<div class="kpi-box" style="border-top-color:#7c3aed;">
                 <small>Instituciones / Aulas</small>
                 <div><strong>${fmtNum(m.instituciones)} / ${fmtNum(m.aulas)}</strong><small style="text-transform:none;">Infraestructura institucional</small></div>
               </div>`
            : ""}
        </div>

        <!-- ESTADO DETALLADO DE VIVIENDAS -->
        <div class="ft-viv-strip">
          <div class="ft-viv-cell" style="border-top-color:#64748b;">
            <small>Sin Intervenir (Sanas)</small>
            <strong>${fmtNum(v.sinIntervenir || 0)}</strong>
          </div>
          <div class="ft-viv-cell" style="border-top-color:#0284c7;">
            <small>Por Intervenir</small>
            <strong style="color:#0369a1;">${fmtNum(v.porIntervenir || 0)}</strong>
          </div>
          <div class="ft-viv-cell" style="border-top-color:#eab308;">
            <small>En Ejecución</small>
            <strong style="color:#b45309;">${fmtNum(v.enEjecucion || 0)}</strong>
          </div>
          <div class="ft-viv-cell" style="border-top-color:#0d9488;">
            <small>Culminadas</small>
            <strong style="color:#0d9488;">${fmtNum(v.culminadas || 0)}</strong>
          </div>
          <div class="ft-viv-cell" style="border-top-color:#16a34a;">
            <small>Entregadas (Llaves)</small>
            <strong style="color:#15803d;">${fmtNum(v.entregadas || 0)}</strong>
          </div>
          <div class="ft-viv-cell" style="border-top-color:${(v.pendientesEntregar || 0) > 0 ? "#d97706" : "#16a34a"};">
            <small>Culm. Pend. Entregar</small>
            <strong style="color:${(v.pendientesEntregar || 0) > 0 ? "#b45309" : "#15803d"};">${fmtNum(v.pendientesEntregar || 0)}</strong>
          </div>
        </div>

        <div class="ft-stacked-bar" title="Entregadas (verde) · Culm. pend. entregar (turquesa) · En ejecución (amarillo) · Sin intervenir (gris)">
          <div style="width:${pctEntr.toFixed(1)}%; background:#16a34a;"></div>
          <div style="width:${pctPendEnt.toFixed(1)}%; background:#0d9488;"></div>
          <div style="width:${pctEjec.toFixed(1)}%; background:#eab308;"></div>
          <div style="width:${pctSinInt.toFixed(1)}%; background:#94a3b8;"></div>
        </div>

        <!-- SEMÁFORO DE ETIQUETAS POR COLOR (CLIC PARA FILTRAR TABLA) -->
        <div class="ft-resumen-etq-grid">
          ${["ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS"]
            .map((k) => {
              const em = ETIQ_META[k];
              const cnt = conteoColor[k];
              const totStruct = cnt.edifs + cnt.casasReg;
              const activa = filtroColorEtq === k;
              return `
                <div class="ft-etq-stat ${activa ? "activa" : ""}" data-ft-color="${k}" style="background:${em.bg}; color:${em.fg}; border-color:${em.border};" title="Haz clic para filtrar el desglose por etiqueta ${em.nombre}">
                  <div class="ft-etq-stat-top">
                    <div>
                      <small><span class="ft-etq-dot" style="display:inline-block; background:${em.dot}; border-color:${em.border}; margin-right:4px; vertical-align:middle;"></span>${em.nombre}${em.emisor ? ` (${em.emisor})` : ""}</small>
                      <strong style="display:block; margin-top:2px;">${fmtNum(totStruct)} <span style="font-size:0.72rem; font-weight:700;">edif./casas</span></strong>
                    </div>
                    ${em.img ? `<img src="${em.img}" alt="Etiqueta ${em.nombre}" class="ft-etq-mini-img" onerror="this.style.display='none'" />` : ""}
                  </div>
                  <span>${fmtNum(cnt.vivs)} viviendas · ${em.desc}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      </section>

      <!-- SECCIÓN 2: DESGLOSE PUNTUAL DE CADA EDIFICIO (CON APARTAMENTOS) Y CASA CON SU ETIQUETA A COLOR -->
      <section class="ft-sec ft-sec-tabla">
        <div class="ft-sec-hdr">
          <h3>2. Detalle Puntual por Edificio (Apartamentos / Módulos) y Casas (${bloquesFiltrados.length} de ${bloques.length})</h3>
          <div class="ft-filtros-blq no-print-tecnica">
            <button type="button" class="ft-chip-btn ${filtroTipoEdif === "TODOS" ? "activa" : ""}" data-ft-tipo="TODOS">Todos (${bloques.length})</button>
            <button type="button" class="ft-chip-btn ${filtroTipoEdif === "EDIFICIO" ? "activa" : ""}" data-ft-tipo="EDIFICIO">Edificios (${cantEdifBlq})</button>
            <button type="button" class="ft-chip-btn ${filtroTipoEdif === "CASA" ? "activa" : ""}" data-ft-tipo="CASA">Casas (${cantCasasReg})</button>
            ${filtroColorEtq !== "TODAS" ? `<button type="button" id="btnFtLimpiarColor" class="ft-chip-btn" style="border-color:#dc2626 !important; color:#dc2626 !important;">✕ Quitar filtro ${escaparHtml(ETIQ_META[filtroColorEtq]?.nombre || filtroColorEtq)}</button>` : ""}
          </div>
        </div>

        <div class="ft-table-wrap">
          <table class="ft-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Edificio / Casa · Tipo · Módulos</th>
                <th>Etiqueta (Color) · Cert. · Insp.</th>
                <th style="text-align:center;">Total Viv./Aptos</th>
                <th style="text-align:center;">Sin Int.</th>
                <th style="text-align:center;">Por Int.</th>
                <th style="text-align:center;">En Ejec.</th>
                <th style="text-align:center;">Culm.</th>
                <th style="text-align:center;">Entreg.</th>
                <th style="text-align:center;">Pend. Entr.</th>
                <th style="text-align:center;">Avance</th>
                <th>Familias / Resguardo</th>
                <th>Clasificación y Hallazgos Técnicos</th>
              </tr>
            </thead>
            <tbody>
              ${bloquesFiltrados.length
                ? bloquesFiltrados
                    .map((b, idx) => {
                      const esCasa = String(b.tipoUnidad || "Edificio").toLowerCase().includes("casa");
                      const resg = [];
                      if (b.familiasCarpas > 0) resg.push(`Carpas: ${b.familiasCarpas}`);
                      if (b.familiasRefugio > 0) resg.push(`Refugio: ${b.familiasRefugio}`);
                      if (b.familiasCampamento > 0) resg.push(`Camp.: ${b.familiasCampamento}`);
                      const avNum = Math.min(100, Math.max(0, Number(b.avanceNum) || 0));
                      return `
                        <tr>
                          <td style="font-weight:700; color:var(--texto-suave);">${idx + 1}</td>
                          <td>
                            <strong style="color:var(--primario);">${escaparHtml(b.bloque)}</strong>
                            <small style="display:block; color:var(--texto-suave);">
                              ${escaparHtml(b.tipoUnidad)}${b.modulos > 0 ? ` · ${b.modulos} mód.` : ""}${b.sector && b.sector !== "—" ? ` · ${escaparHtml(b.sector)}` : ""}
                            </small>
                            ${b.tieneGps ? `<small style="display:block; color:#0369a1;">GPS: ${Number(b.lat).toFixed(5)}, ${Number(b.lng).toFixed(5)}</small>` : ""}
                          </td>
                          <td>
                            ${renderPillEtiquetaColor(b.etiquetaClase, b.etiqueta)}
                            ${(() => {
                              const kBlq = normEtqClave(b.etiquetaClase);
                              const aIntB = Math.max(0, (Number(b.unidadesTotal) || 0) - (Number(b.sinIntervenir) || 0));
                              const culmCompletoB = (aIntB > 0 && (Number(b.culminadas) || 0) >= aIntB) || (Number(b.avanceNum) || 0) >= 100;
                              if ((Number(b.entregadas) || 0) > 0 || kBlq === "BLANCA") {
                                return `<span class="ft-cert-badge-blq">✓ Cert. Habitable (Entregado)</span>`;
                              }
                              if (culmCompletoB || (Number(b.culminadas) || 0) > 0) {
                                return `<span class="ft-cert-badge-blq" style="border-color:#15803d; color:#15803d;">✓ Apto Cert. Habitable</span>`;
                              }
                              return "";
                            })()}
                            ${b.numeroCertificado && b.numeroCertificado !== "—" ? `<small style="display:block; margin-top:2px; font-weight:700; color:#0f2c59;">Cert: ${escaparHtml(b.numeroCertificado)}</small>` : ""}
                            ${b.fechaInspeccion ? `<small style="display:block; color:var(--texto-suave);">Insp: ${escaparHtml(fmtFecha(b.fechaInspeccion))}</small>` : ""}
                          </td>
                          <td style="text-align:center; font-weight:900;">${fmtNum(b.unidadesTotal)}<small style="display:block; font-weight:600; color:var(--texto-suave);">${esCasa ? "casas" : "aptos"}</small></td>
                          <td style="text-align:center;">${fmtNum(b.sinIntervenir)}</td>
                          <td style="text-align:center; color:#0369a1; font-weight:700;">${fmtNum(b.porIntervenir)}</td>
                          <td style="text-align:center; color:#b45309; font-weight:700;">${fmtNum(b.enEjecucion)}</td>
                          <td style="text-align:center; color:#0d9488; font-weight:800;">${fmtNum(b.culminadas)}</td>
                          <td style="text-align:center; color:#15803d; font-weight:800;">${fmtNum(b.entregadas)}</td>
                          <td style="text-align:center; color:${b.pendientesEntregar > 0 ? "#b45309" : "#15803d"}; font-weight:800;">${fmtNum(b.pendientesEntregar)}</td>
                          <td style="text-align:center; white-space:nowrap;">
                            <strong>${escaparHtml(b.avanceTexto && b.avanceTexto !== "—" ? b.avanceTexto : fmtPct(avNum, 1))}</strong>
                            <div class="ft-mini-bar"><div style="width:${avNum.toFixed(1)}%;"></div></div>
                          </td>
                          <td style="font-size:0.74rem;">
                            <strong>${fmtNum(b.familias)} fam.</strong>${b.personas > 0 ? `<small style="display:block; color:var(--texto-suave);">${fmtNum(b.personas)} personas</small>` : ""}
                            ${resg.length ? `<small style="display:block; color:#b45309; font-weight:700;">${escaparHtml(resg.join(" · "))}</small>` : ""}
                          </td>
                          <td style="font-size:0.74rem; max-width:240px;">
                            ${b.clasificacion && b.clasificacion !== "—" ? `<div><strong>${escaparHtml(b.clasificacion)}</strong></div>` : ""}
                            <div style="color:var(--texto-suave);">${escaparHtml(b.hallazgos || "Sin hallazgos registrados.")}</div>
                          </td>
                        </tr>
                      `;
                    })
                    .join("")
                : `<tr><td colspan="13" style="text-align:center; padding:16px; color:var(--texto-suave);">
                    ${bloques.length
                      ? "No hay edificaciones que coincidan con el filtro seleccionado."
                      : "Esta obra aún no tiene edificios ni casas cargados individualmente. El Ingeniero Supervisor puede agregarlos desde <strong>Editar Obra → 2. Edificios / Casas y Datos Comunitarios</strong>."}
                  </td></tr>`}
            </tbody>
            ${bloquesFiltrados.length
              ? `<tfoot>
                  <tr>
                    <td colspan="3">TOTALES CONSOLIDADOS (${bloquesFiltrados.length} edificaciones${totTabla.modulos > 0 ? ` · ${totTabla.modulos} mód.` : ""})</td>
                    <td style="text-align:center;">${fmtNum(totTabla.total)}</td>
                    <td style="text-align:center;">${fmtNum(totTabla.sinInt)}</td>
                    <td style="text-align:center;">${fmtNum(totTabla.porInt)}</td>
                    <td style="text-align:center;">${fmtNum(totTabla.ejec)}</td>
                    <td style="text-align:center;">${fmtNum(totTabla.culm)}</td>
                    <td style="text-align:center;">${fmtNum(totTabla.entr)}</td>
                    <td style="text-align:center;">${fmtNum(totTabla.pend)}</td>
                    <td style="text-align:center;">${escaparHtml(m.avanceTexto)}</td>
                    <td>${fmtNum(totTabla.fam)} fam.${totTabla.pers > 0 ? ` / ${fmtNum(totTabla.pers)} pers.` : ""}</td>
                    <td>Resguardo: Carp ${totTabla.carp} · Ref ${totTabla.ref} · Camp ${totTabla.camp}</td>
                  </tr>
                </tfoot>`
              : ""}
          </table>
        </div>
      </section>

      <!-- SECCIÓN 3: ACTORES TÉCNICOS, CRONOGRAMA Y FUERZA LABORAL -->
      <section class="ft-sec">
        <div class="ft-sec-hdr">
          <h3>3. Actores Responsables, Cronograma y Fuerza Laboral Validada</h3>
        </div>
        <div class="ft-info-grid">
          <div class="ft-card-box">
            <h4>Actores y Responsables de Obra</h4>
            <div class="ft-kv-list">
              <div class="ft-kv-row"><span>Empresa Contratista</span><span>${escaparHtml(a.contratista)}${a.rif && a.rif !== "—" ? ` (${escaparHtml(a.rif)})` : ""}</span></div>
              <div class="ft-kv-row"><span>Representante Legal</span><span>${escaparHtml(a.representante || "—")}</span></div>
              <div class="ft-kv-row"><span>Ingeniero Residente</span><span>${escaparHtml(a.residente || "—")}${a.residenteCiv && a.residenteCiv !== "—" ? ` · ${escaparHtml(a.residenteCiv)}` : ""}${a.residenteTelefono && a.residenteTelefono !== "—" ? ` · ${escaparHtml(a.residenteTelefono)}` : ""}</span></div>
              <div class="ft-kv-row"><span>Gerencia Técnica / Inspectora</span><span>${escaparHtml(a.inspectora || "—")}${a.inspectoraRif && a.inspectoraRif !== "—" ? ` (${escaparHtml(a.inspectoraRif)})` : ""}</span></div>
              ${a.inspectoraRepresentante && a.inspectoraRepresentante !== "—" ? `<div class="ft-kv-row"><span>Rep. Legal Gerencia Técnica</span><span>${escaparHtml(a.inspectoraRepresentante)}${a.inspectoraTelefonos && a.inspectoraTelefonos !== "—" ? ` · ${escaparHtml(a.inspectoraTelefonos)}` : ""}</span></div>` : ""}
              <div class="ft-kv-row"><span>Ingeniero Inspector</span><span>${escaparHtml(a.inspector || "—")}${a.inspectorTelefono && a.inspectorTelefono !== "—" ? ` · ${escaparHtml(a.inspectorTelefono)}` : ""}</span></div>
              ${a.personalGerenciaTecnica && a.personalGerenciaTecnica !== "—" ? `<div class="ft-kv-row"><span>Personal Gerencia en Obra</span><span>${escaparHtml(a.personalGerenciaTecnica)}</span></div>` : ""}
              <div class="ft-kv-row"><span>Ing. Supervisor(es) FVR</span><span>${
                Array.isArray(a.supervisores) && a.supervisores.length > 1
                  ? a.supervisores
                      .map((s, idx) => `${escaparHtml(s.nombre)}${idx === 0 ? " (Principal)" : ""}${s.civ && s.civ !== "—" ? ` · CIV ${escaparHtml(s.civ)}` : ""}${s.telefono && s.telefono !== "—" ? ` · ${escaparHtml(s.telefono)}` : ""}`)
                      .join("<br/>")
                  : `${escaparHtml(a.ingenieroSupervisor || "Por asignar")}${a.ingenieroSupervisorCiv && a.ingenieroSupervisorCiv !== "—" ? ` · CIV ${escaparHtml(a.ingenieroSupervisorCiv)}` : ""}${a.ingenieroSupervisorTelefono && a.ingenieroSupervisorTelefono !== "—" ? ` · ${escaparHtml(a.ingenieroSupervisorTelefono)}` : ""}`
              }</span></div>
              <div class="ft-kv-row"><span>Vocería Comunal</span><span>${escaparHtml(a.vocera || "—")}${a.telefonoVocera && a.telefonoVocera !== "—" ? ` · ${escaparHtml(a.telefonoVocera)}` : ""}</span></div>
            </div>
          </div>

          <div class="ft-card-box">
            <h4>Cronograma, Fechas Clave y Fuerza Laboral</h4>
            <div class="ft-kv-list">
              <div class="ft-kv-row"><span>Fecha de Inicio</span><span>${escaparHtml(fmtFecha(c.inicio))}</span></div>
              <div class="ft-kv-row"><span>Culminación Contractual</span><span>${escaparHtml(fmtFecha(c.culminacion))}</span></div>
              <div class="ft-kv-row"><span>Culminación Proyectada</span><span>${escaparHtml(fmtFecha(c.proyectada))} ${c.proyectada !== "Por definir" ? (c.proyectadaValidada ? "(Validada)" : "(Estimada)") : ""}</span></div>
              <div class="ft-kv-row"><span>Entrega Institucional</span><span>${escaparHtml(fmtFecha(c.entrega))}${c.entregaFijadaPor ? ` · ${escaparHtml(c.entregaFijadaPor)}` : ""}</span></div>
              <div class="ft-kv-row"><span>Último Avance Reportado</span><span>${escaparHtml(fmtFecha(c.ultimoAvance))}${m.diasSinReporte !== null && m.diasSinReporte !== undefined ? ` (hace ${m.diasSinReporte} d)` : ""}</span></div>
              <div class="ft-kv-row"><span>Frentes de Trabajo (Validados)</span><span>${fmtNum(m.frentesTrabajoCantidad || 0)} frentes activos</span></div>
              <div class="ft-kv-row"><span>Trabajadores Totales / Comunidad</span><span>${fmtNum(m.personal || 0)} totales · ${fmtNum(m.trabajadoresComunidad || 0)} de la comunidad</span></div>
            </div>
          </div>
        </div>
      </section>

      <!-- SECCIÓN 4: OBJETO TÉCNICO, ACTIVIDADES VALIDADAS Y ORGANIZACIÓN COMUNITARIA -->
      <section class="ft-sec">
        <div class="ft-sec-hdr">
          <h3>4. Objeto Técnico, Actividades en Ejecución y Organización Comunitaria</h3>
        </div>
        <div class="ft-info-grid">
          <div class="ft-card-box">
            <h4>Objeto, Evaluación y Actividades en Ejecución</h4>
            <div style="margin-bottom:8px;">
              <strong>Objeto / Alcance:</strong>
              <div style="color:var(--texto-suave); margin-top:2px;">${escaparHtml(o.objeto || "—")}</div>
            </div>
            ${o.evaluacionTexto && o.evaluacionTexto !== "—"
              ? `<div style="margin-bottom:8px;"><strong>Evaluación Técnica:</strong> <span style="color:var(--texto-suave);">${escaparHtml(o.evaluacionTexto)}</span></div>`
              : ""}
            <div>
              <strong>Actividades Validadas / En Ejecución:</strong>
              ${listaActividades.length
                ? `<ul class="ft-act-cols">${listaActividades.map((it) => `<li>${escaparHtml(it)}</li>`).join("")}</ul>`
                : `<div style="color:var(--texto-suave); margin-top:2px;">Sin actividades detalladas cargadas aún.</div>`}
            </div>
          </div>

          <div class="ft-card-box">
            <h4>Situación de Resguardo y Organización Comunitaria</h4>
            <div class="ft-kv-list">
              <div class="ft-kv-row"><span>Familias en Carpas</span><span>${fmtNum(com.familiasCarpas || 0)} fam.${com.personasCarpas > 0 ? ` (${fmtNum(com.personasCarpas)} pers.)` : ""}</span></div>
              <div class="ft-kv-row"><span>Familias en Campamento Transitorio</span><span>${fmtNum(com.familiasCampamento || 0)} fam.${com.personasCampamento > 0 ? ` (${fmtNum(com.personasCampamento)} pers.)` : ""}</span></div>
              <div class="ft-kv-row"><span>Familias en Refugio Solidario</span><span>${fmtNum(com.familiasRefugio || 0)} fam.${com.personasRefugio > 0 ? ` (${fmtNum(com.personasRefugio)} pers.)` : ""}</span></div>
              <div class="ft-kv-row"><span>Familias en sus Viviendas</span><span><strong>${fmtNum(com.familiasEnViviendas || 0)} fam.</strong>${situacionesUniq.filter((s) => !/^\d+$/.test(String(s).trim())).length ? ` <small style="color:var(--texto-suave);">(${escaparHtml(situacionesUniq.filter((s) => !/^\d+$/.test(String(s).trim())).join(" · "))})</small>` : ""}</span></div>
              <div class="ft-kv-row"><span>Comuna / Circuito Comunal</span><span>${escaparHtml(comunasUniq.join(" / ") || "—")}</span></div>
              <div class="ft-kv-row"><span>Consejo Comunal</span><span>${escaparHtml(consejosUniq.join(" / ") || "—")}</span></div>
              <div class="ft-kv-row"><span>Condominio</span><span>${escaparHtml(condominiosUniq.join(" / ") || "—")}</span></div>
              <div class="ft-kv-row"><span>Economía y Organización Local</span><span>Emprendimientos: ${fmtNum(com.emprendimientos || 0)} · Comités: ${fmtNum(com.comites || 0)} · Locales: ${fmtNum(com.localesComerciales || 0)}</span></div>
            </div>
          </div>
        </div>
      </section>

      ${compEntries.length
        ? `
        <section class="ft-sec">
          <div class="ft-sec-hdr">
            <h3>5. Avance Técnico Consolidado por Componentes</h3>
          </div>
          <div class="kpis-fila">
            ${compEntries
              .map(
                (ce) => `
              <div class="kpi-box">
                <small>${escaparHtml(ce.nombre)}</small>
                <div><strong>${fmtPct(ce.pct, 1)}</strong></div>
                <div class="barra-track"><div class="barra-fill" style="width:${Math.min(100, Math.max(0, ce.pct)).toFixed(1)}%;"></div></div>
              </div>
            `
              )
              .join("")}
          </div>
        </section>`
        : ""}

      <!-- SECCIÓN FINAL: TRAZABILIDAD DE CORTES, ALERTAS Y EXPEDIENTE -->
      <section class="ft-sec">
        <div class="ft-sec-hdr">
          <h3>${compEntries.length ? "6" : "5"}. Trazabilidad de Avances Recientes, Alertas y Expediente Documental</h3>
        </div>
        <div class="ft-info-grid">
          <div class="ft-card-box">
            <h4>Últimos Cortes de Avance (${(o.avancesRecientes || []).length})</h4>
            ${(o.avancesRecientes || []).length
              ? `<div style="overflow-x:auto;">
                  <table class="ft-table" style="font-size:0.74rem;">
                    <thead>
                      <tr><th>Fecha</th><th>%</th><th>Frentes / Trab.</th><th>Validación</th><th>Detalle</th></tr>
                    </thead>
                    <tbody>
                      ${(o.avancesRecientes || [])
                        .slice(0, 6)
                        .map((av) => {
                          const estV = String(av.validacion || "pendiente").toLowerCase();
                          const bCls = estV === "validado" ? "badge-VERDE" : estV === "refutado" ? "badge-ROJO" : "badge-AMARILLO";
                          return `
                            <tr>
                              <td style="white-space:nowrap;">${escaparHtml(fmtFecha(av.fecha))}</td>
                              <td><strong>${fmtPct(av.avance_acumulado_pct)}</strong></td>
                              <td style="white-space:nowrap;">Fr: ${Number(av.cantidad_frentes_trabajo) || 0} · Tr: ${Number(av.personal_reportado) || 0} (${Number(av.trabajadores_comunidad) || 0} com.)</td>
                              <td><span class="badge ${bCls}" style="font-size:0.65rem;">${escaparHtml(estV.toUpperCase())}</span></td>
                              <td>${escaparHtml(String(av.descripcion || "—").slice(0, 110))}</td>
                            </tr>
                          `;
                        })
                        .join("")}
                    </tbody>
                  </table>
                </div>`
              : `<small style="color:var(--texto-suave);">Sin cortes de avance registrados aún para esta obra.</small>`}
          </div>

          <div class="ft-card-box">
            <h4>Alertas / Contingencias (${alertasActivas.length} activas) y Expedientes (${(extras.expedientes || []).length})</h4>
            ${alertasActivas.length
              ? `<div style="margin-bottom:10px;">
                  ${alertasActivas
                    .slice(0, 4)
                    .map(
                      (al) => `
                    <div style="padding:6px 8px; border-left:3px solid #dc2626; background:#fef2f2; border-radius:6px; margin-bottom:5px; font-size:0.76rem;">
                      <strong style="color:#991b1b;">[${escaparHtml(al.gravedad || al.tipo || "ALERTA")}] ${escaparHtml(al.titulo || "Incidencia")}</strong>
                      <div style="color:#7f1d1d;">${escaparHtml(al.descripcion || "")}</div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div style="margin-bottom:10px; color:#15803d; font-size:0.78rem; font-weight:700;">✓ Sin alertas ni paralizaciones activas.</div>`}

            <strong style="display:block; font-size:0.77rem; margin-bottom:4px; color:var(--primario);">Documentos en Expediente:</strong>
            ${(extras.expedientes || []).length
              ? `<ul style="margin:0; padding-left:16px; font-size:0.75rem; line-height:1.4;">
                  ${(extras.expedientes || [])
                    .slice(0, 6)
                    .map(
                      (d) => `
                    <li>
                      <strong>[${escaparHtml(d.categoria || "DOC")}]</strong> ${escaparHtml(d.nombre_documento || "Documento")}
                      ${d.numero_referencia ? ` (${escaparHtml(d.numero_referencia)})` : ""}
                      ${d.archivo_url ? ` — <a href="${escaparHtml(d.archivo_url)}" target="_blank" rel="noopener">Abrir</a>` : ""}
                    </li>
                  `
                    )
                    .join("")}
                </ul>`
              : `<small style="color:var(--texto-suave);">Sin documentos cargados en el expediente de esta obra.</small>`}
          </div>
        </div>
      </section>
    </div>
  `;

  // Bindings
  document.getElementById("btnFtImprimir")?.addEventListener("click", imprimirFichaTecnicaPDF);
  document.getElementById("btnFtEditarObra")?.addEventListener("click", () => window.FVR_APP?.abrirEditarObra?.("edificios"));
  document.getElementById("btnFtIrEjecutiva")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("ejecutiva"));
  document.getElementById("btnFtIrEntrega")?.addEventListener("click", () => window.FVR_APP?.mostrarVista?.("entrega"));

  root.querySelectorAll("[data-ft-tipo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filtroTipoEdif = btn.getAttribute("data-ft-tipo") || "TODOS";
      renderizarFichaTecnicaIntegral(o, { forzarRecarga: false });
    });
  });

  root.querySelectorAll("[data-ft-color]").forEach((card) => {
    card.addEventListener("click", () => {
      const col = card.getAttribute("data-ft-color") || "TODAS";
      filtroColorEtq = filtroColorEtq === col ? "TODAS" : col;
      renderizarFichaTecnicaIntegral(o, { forzarRecarga: false });
    });
  });

  document.getElementById("btnFtLimpiarColor")?.addEventListener("click", () => {
    filtroColorEtq = "TODAS";
    renderizarFichaTecnicaIntegral(o, { forzarRecarga: false });
  });

  root.querySelectorAll(".ft-img-zoom").forEach((img) => {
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
}

window.FVR_FICHA_TECNICA = {
  renderizar: renderizarFichaTecnicaIntegral
};

function iniciarModuloFichaTecnica() {
  inyectarEstilosFichaTecnica();
  asegurarContenedorFichaTecnica();

  window.addEventListener("fvr:obra-seleccionada", (e) => {
    filtroTipoEdif = "TODOS";
    filtroColorEtq = "TODAS";
    const o = e.detail?.obraActual || null;
    const panel = document.getElementById("fichaTecnica");
    if (panel && !panel.classList.contains("oculto")) {
      renderizarFichaTecnicaIntegral(o, { forzarRecarga: false });
    }
  });

  window.addEventListener("fvr:cambiar-vista", (e) => {
    if (e.detail?.vista === "tecnica") {
      setTimeout(() => {
        renderizarFichaTecnicaIntegral(null, { forzarRecarga: true });
      }, 40);
    }
  });

  window.addEventListener("fvr:datos-cargados", () => {
    const o = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    const panel = document.getElementById("fichaTecnica");
    if (o && panel && !panel.classList.contains("oculto")) {
      renderizarFichaTecnicaIntegral(o, { forzarRecarga: true });
    }
  });

  // Si ya estaba visible al terminar de cargar el módulo dinámicamente
  const panelYa = document.getElementById("fichaTecnica");
  if (panelYa && !panelYa.classList.contains("oculto")) {
    renderizarFichaTecnicaIntegral(null, { forzarRecarga: true });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloFichaTecnica);
} else {
  iniciarModuloFichaTecnica();
}
