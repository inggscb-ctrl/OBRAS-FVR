// mod-contingencias.js — Reportes Rápidos y Contingencias (Opción B — 100 % Autenticado dentro de OBRAS-FVR)
// Motor Multi-Operativo (Sismos, Lluvias, Pases de Revista y Entregas) con tarjetas KPI cliqueables,
// gráfica temporal multi-escala, cumplimiento por estado, WhatsApp de solicitud, puentes a Alertas y OAC,
// y salida ejecutiva de Incidencias (WhatsApp, Excel .csv y PDF Carta Horizontal).
import { supabase } from "./supabase-api.js";
import { VE_ESTADOS_ETIQUETAS, normalizarEstadoVE } from "./ve-geo.js";

const BUCKET_REP = "documentos-fvr";

const TIPOS_OPERATIVO = {
  SISMO: {
    label: "Contingencia Sísmica / Réplicas",
    hallazgos: [
      "Grietas previas (ampliación)",
      "Fisuras en muros / columnas",
      "Desprendimiento de friso / revestimiento",
      "Daño en tabiquería / trabajos ejecutados",
      "Fallas de servicios (agua / electricidad / ascensores)",
      "Novedad social / afectación a familias"
    ]
  },
  LLUVIAS: {
    label: "Contingencia por Lluvias / Vaguada",
    hallazgos: [
      "Filtraciones en techos / losas",
      "Anegamiento en áreas comunes / sótanos",
      "Falla de drenajes / colectores",
      "Deslizamiento / afectación de talud",
      "Fallas de servicios (electricidad / bombeo)",
      "Novedad social / afectación a familias"
    ]
  },
  PASE_REVISTA: {
    label: "Pase de Revista / Control Operativo Rápido",
    hallazgos: [
      "Falta de materiales / insumos",
      "Déficit de personal / cuadrillas",
      "Falla de equipos o maquinaria",
      "Impedimento de acceso / servicios básicos",
      "Frente listo para entrega / inspección",
      "Novedad social / requerimiento comunitario"
    ]
  },
  ENTREGA: {
    label: "Operativo de Entrega / Inauguración",
    hallazgos: [
      "Detalles menores de pintura / acabados",
      "Pendiente limpieza general / áreas exteriores",
      "Pendiente prueba de agua / electricidad",
      "Pendiente articulación con vocería / protocolo",
      "100% listo para acto de entrega"
    ]
  },
  OTRO: {
    label: "Otro Operativo Especial",
    hallazgos: [
      "Novedad técnica / estructural",
      "Novedad logística / materiales",
      "Fallas de servicios básicos",
      "Novedad administrativa / contractual",
      "Novedad social / comunitaria"
    ]
  }
};

const SEVERIDADES = {
  SIN_NOVEDAD: { label: "Sin Novedad", corta: "SIN NOV.", peso: 1, color: "#16a34a", bg: "#dcfce7", text: "#166534", badge: "badge-VERDE" },
  LEVE: { label: "Novedad Leve", corta: "LEVE", peso: 2, color: "#eab308", bg: "#fef9c3", text: "#854d0e", badge: "badge-AMARILLO" },
  MODERADO: { label: "Daño Moderado", corta: "MODERADO", peso: 3, color: "#f97316", bg: "#ffedd5", text: "#9a3412", badge: "badge-AMARILLO" },
  GRAVE: { label: "Daño Grave", corta: "GRAVE", peso: 4, color: "#dc2626", bg: "#fee2e2", text: "#991b1b", badge: "badge-ROJO" }
};

let tabContActiva = "tablero"; // "tablero" | "reportar" | "incidencias" | "operativos"
let operativosCache = [];
let operativoSeleccionadoId = null;
let reportesOpCache = [];
let obrasEntesContCache = [];
let entesCatContCache = [];

let filtroTarjetaCont = ""; // "" | "SIN_NOVEDAD" | "LEVE" | "MODERADO" | "GRAVE" | "URGENTE" | "PENDIENTE"
let filtroEstadoCont = "";
let filtroDominioCont = "";
let escalaGraficaCont = "DIA"; // "DIA" | "12H" | "6H" | "HORA" | "SEMANA"
let solicitadosWhatsAppSet = new Set();
let gpsRepRapido = { lat: null, lng: null };
let severidadFormSel = "";

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtFechaHora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function horasDesde(iso) {
  if (!iso) return 9999;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 9999;
  return Math.max(0, (Date.now() - d.getTime()) / 3600000);
}

function fmtTiempoAtraso(horas) {
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 48) return `${horas.toFixed(1).replace(".", ",")} h`;
  return `${Math.floor(horas / 24)} d ${Math.round(horas % 24)} h`;
}

function normalizarTelWhatsAppVE(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("0")) d = "58" + d.slice(1);
  else if (!d.startsWith("58") && d.length === 10) d = "58" + d;
  return d;
}

function obtenerAuth() {
  return window.FVR_AUTH || { sesion: null, perfil: null, rolEfectivo: "ANON", esSuperAdmin: false };
}

function puedeGestionarOperativos(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "PRESIDENCIA", "DIRECTOR_GENERAL", "DIRECTORA_CONTRATACIONES"].includes(rol);
}

function puedeEscalarIncidencia(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "PRESIDENCIA", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR", "INSPECCION", "GESTION_SOCIAL"].includes(rol);
}

function puedeSolicitarContingenciaWA(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR", "INSPECCION"].includes(rol);
}

function obtenerOperativoActual() {
  if (!operativosCache.length) return null;
  return operativosCache.find((o) => Number(o.id) === Number(operativoSeleccionadoId)) || operativosCache[0];
}

function obtenerObrasD1Autorizadas() {
  return window.FVR_APP?.obtenerEstado?.()?.todas || [];
}

function puedeVerDominio2() {
  return window.FVR_PERMISOS?.puede ? Boolean(window.FVR_PERMISOS.puede("entes_procura")) : true;
}

// Consolida la última situación por código de obra dentro del operativo seleccionado
function construirResumenPorObra(reportes, freqHoras = 6) {
  const porCodigo = new Map();
  // reportes ya viene ordenado desc (más reciente primero)
  for (const r of reportes) {
    const k = String(r.codigo_obra || `REP-${r.id}`);
    if (!porCodigo.has(k)) {
      porCodigo.set(k, {
        codigo: k,
        ultimo: r,
        historial: [r],
        totalReportes: 1
      });
    } else {
      const entry = porCodigo.get(k);
      entry.historial.push(r);
      entry.totalReportes += 1;
    }
  }

  const lista = [];
  for (const item of porCodigo.values()) {
    const h = horasDesde(item.ultimo.created_at);
    const atrasada = h > freqHoras;
    lista.push({
      ...item,
      horasTranscurridas: h,
      atrasada
    });
  }

  // Orden: Urgente primero, luego Grave -> Moderado -> Leve -> Sin Novedad, luego más reciente
  lista.sort((a, b) => {
    const uDiff = (b.ultimo.visita_urgente ? 1 : 0) - (a.ultimo.visita_urgente ? 1 : 0);
    if (uDiff !== 0) return uDiff;
    const pA = SEVERIDADES[a.ultimo.estatus_novedad]?.peso || 0;
    const pB = SEVERIDADES[b.ultimo.estatus_novedad]?.peso || 0;
    if (pB !== pA) return pB - pA;
    return new Date(b.ultimo.created_at).getTime() - new Date(a.ultimo.created_at).getTime();
  });

  return lista;
}

function inyectarEstilosContingencias() {
  if (document.getElementById("estilosModContingenciasFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosModContingenciasFVR";
  st.textContent = `
    #btnToggleReportesRapidos {
      border-bottom: 2.5px solid #ef4444 !important;
      position: relative;
      font-weight: 700;
    }
    .cont-tabs {
      display: flex;
      gap: 7px;
      flex-wrap: wrap;
      margin: 12px 0;
    }
    .cont-tab-btn {
      padding: 7px 13px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
    }
    .cont-tab-btn.activa {
      background: #0f2c59;
      color: #ffffff;
      border-color: #0f2c59;
    }
    .cont-kpis-7 {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 8px;
      margin-top: 12px;
    }
    .cont-kpi-card {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #dbe3ee);
      border-top: 4px solid #0f2c59;
      border-radius: 10px;
      padding: 9px 10px;
      text-align: center;
      cursor: pointer;
      transition: transform 0.12s ease, box-shadow 0.12s ease;
      user-select: none;
    }
    .cont-kpi-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 12px rgba(15, 44, 89, 0.12);
    }
    .cont-kpi-card.activa {
      box-shadow: 0 0 0 2.5px #0f2c59;
      background: rgba(15, 44, 89, 0.06);
    }
    .cont-kpi-card small {
      display: block;
      font-size: 0.65rem;
      font-weight: 800;
      text-transform: uppercase;
      color: var(--texto-suave, #475569);
    }
    .cont-kpi-card strong {
      display: block;
      font-size: 1.4rem;
      font-weight: 900;
      line-height: 1.15;
      margin-top: 2px;
    }
    .cont-kpi-card span {
      display: block;
      font-size: 0.66rem;
      color: var(--texto-suave, #64748b);
    }
    .cont-barra-filtro-activo {
      margin-top: 10px;
      padding: 8px 12px;
      border-radius: 9px;
      background: #0f2c59;
      color: #ffffff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 0.8rem;
    }
    .cont-sev-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      margin-top: 6px;
    }
    .cont-sev-btn {
      padding: 12px 10px !important;
      border-radius: 10px !important;
      border: 2px solid var(--borde, #cbd5e1) !important;
      background: var(--superficie, #ffffff) !important;
      color: var(--texto, #0f172a) !important;
      text-align: left !important;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .cont-sev-btn.sel-SIN_NOVEDAD { border-color: #16a34a !important; background: #dcfce7 !important; color: #14532d !important; }
    .cont-sev-btn.sel-LEVE { border-color: #eab308 !important; background: #fef9c3 !important; color: #713f12 !important; }
    .cont-sev-btn.sel-MODERADO { border-color: #f97316 !important; background: #ffedd5 !important; color: #7c2d12 !important; }
    .cont-sev-btn.sel-GRAVE { border-color: #dc2626 !important; background: #fee2e2 !important; color: #7f1d1d !important; }
    .cont-hallazgos-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 6px;
      margin-top: 6px;
    }
    .cont-hallazgo-chk {
      display: flex !important;
      align-items: center;
      gap: 7px;
      padding: 7px 9px;
      border-radius: 8px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie, #ffffff);
      font-size: 0.78rem !important;
      font-weight: 600 !important;
      cursor: pointer;
      margin: 0 !important;
    }
    .cont-hallazgo-chk input { width: 15px; height: 15px; margin: 0; }
    .cont-estado-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      font-size: 0.75rem;
      cursor: pointer;
    }
    .cont-estado-chip:hover { border-color: #0f2c59; }
    .cont-estado-chip.pend { border-color: #fca5a5; background: #fef2f2; }
    .cont-escala-btn {
      padding: 4px 9px !important;
      font-size: 0.73rem !important;
      border-radius: 999px !important;
      border: 1px solid var(--borde, #cbd5e1) !important;
      background: var(--superficie-suave, #f8fafc) !important;
      color: var(--texto, #0f172a) !important;
      font-weight: 700 !important;
      cursor: pointer;
    }
    .cont-escala-btn.activa {
      background: #0f2c59 !important;
      color: #ffffff !important;
      border-color: #0f2c59 !important;
    }
    .badge-cont-live {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      margin-left: 6px;
      border-radius: 999px;
      background: #dc2626;
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 800;
    }
    .cont-modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 2200;
      background: rgba(9, 29, 60, 0.72);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
    }
    .cont-modal-card {
      width: 100%;
      max-width: 780px;
      max-height: 90vh;
      overflow-y: auto;
      background: var(--superficie, #ffffff);
      color: var(--texto, #0f172a);
      border-radius: 14px;
      border-top: 5px solid #0f2c59;
      padding: 18px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
    }
    @media (max-width: 1050px) {
      .cont-kpis-7 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .cont-sev-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 640px) {
      .cont-kpis-7 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .cont-sev-grid { grid-template-columns: 1fr; }
    }
    @media print {
      body.imprimiendo-reporte-incidencias * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body.imprimiendo-reporte-incidencias .topbar,
      body.imprimiendo-reporte-incidencias .barra-simulador-fvr,
      body.imprimiendo-reporte-incidencias .controles-barra,
      body.imprimiendo-reporte-incidencias main.contenedor,
      body.imprimiendo-reporte-incidencias #panelLogPublicoObra,
      body.imprimiendo-reporte-incidencias #bannerReporteEspecialObra,
      body.imprimiendo-reporte-incidencias #avisoAlcanceRol,
      body.imprimiendo-reporte-incidencias #btnSoporteFlotanteFVR,
      body.imprimiendo-reporte-incidencias #modalSoporteFVR,
      body.imprimiendo-reporte-incidencias .no-print-cont {
        display: none !important;
      }
      body.imprimiendo-reporte-incidencias #contenedorModulosExtra {
        display: block !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-reporte-incidencias #contenedorModulosExtra > *:not(#panelReportesRapidosFVR) {
        display: none !important;
      }
      body.imprimiendo-reporte-incidencias #panelReportesRapidosFVR {
        display: block !important;
        max-width: 100% !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body.imprimiendo-reporte-incidencias .cont-salto-pagina {
        page-break-before: always;
      }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazContingencias() {
  inyectarEstilosContingencias();
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnToggleReportesRapidos")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleReportesRapidos";
    btn.textContent = "Reportes Rápidos";
    btn.title = "Reportes Rápidos y Contingencias (100% Autenticado)";
    const refBtn = document.getElementById("btnToggleAvancesSemanales") || document.getElementById("btnToggleCronograma");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btn, refBtn.nextSibling);
    } else {
      barra.appendChild(btn);
    }

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelReportesRapidosFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosContingencias();
      }
    });
  }

  if (!document.getElementById("panelReportesRapidosFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelReportesRapidosFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #dc2626;">
        <div class="no-print-cont" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Centro de Reportes Rápidos y Contingencias (100% Autenticado)</h3>
            <small style="color:var(--texto-suave);">
              Motor multi-operativo protegido con tu credencial FVR: sin duplicados de obra, cortes en tiempo real, WhatsApp de solicitud y salida ejecutiva PDF/Excel.
            </small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <select id="contSelectOperativo" style="min-width:260px; font-weight:700; padding:6px 9px; font-size:0.82rem;"></select>
            <button type="button" id="btnContSolicitarWA" class="oculto" style="background:#16a34a; padding:6px 10px; font-size:0.78rem;">📲 Solicitar Reporte (WhatsApp)</button>
            <button type="button" id="btnRefrescarCont" class="secundario" style="padding:6px 10px; font-size:0.78rem;">Actualizar</button>
            <button type="button" id="btnCerrarCont" class="secundario" style="padding:6px 10px; font-size:0.78rem;">Cerrar</button>
          </div>
        </div>

        <div class="cont-tabs no-print-cont">
          <button type="button" id="tabContTablero" class="cont-tab-btn activa">Tablero Consolidado</button>
          <button type="button" id="tabContReportar" class="cont-tab-btn">+ Cargar Reporte Rápido</button>
          <button type="button" id="tabContIncidencias" class="cont-tab-btn">Reporte de Incidencias (0)</button>
          <button type="button" id="tabContOperativos" class="cont-tab-btn">Operativos e Histórico</button>
        </div>

        <!-- TAB 1: TABLERO CONSOLIDADO -->
        <div id="vistaContTablero">
          <div id="contKpis7" class="cont-kpis-7"></div>

          <div id="contBarraFiltroActivo" class="cont-barra-filtro-activo oculto no-print-cont">
            <span id="contBarraFiltroTxt">Filtro activo</span>
            <div style="display:flex; gap:8px;">
              <button type="button" id="btnContVerLista" style="background:#d4a017; color:#091d3c; padding:4px 10px; font-size:0.75rem;">Ver lista</button>
              <button type="button" id="btnContQuitarFiltros" style="background:rgba(255,255,255,0.18); color:#fff; padding:4px 10px; font-size:0.75rem;">Quitar filtros</button>
            </div>
          </div>

          <div class="no-print-cont" style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <select id="contFiltroEstado" style="min-width:175px; padding:6px 9px; font-size:0.8rem;">
              <option value="">Todos los Estados</option>
            </select>
            <select id="contFiltroDominio" style="min-width:190px; padding:6px 9px; font-size:0.8rem;">
              <option value="">Todos (Contratadas + Entes)</option>
              <option value="CONTRATADA">Solo Obras Contratadas</option>
              <option value="ENTE_ADSCRITO">Solo Entes Adscritos</option>
            </select>
            <input id="contBuscarTexto" type="search" placeholder="Buscar por código, obra, empresa o usuario..." style="flex:1; min-width:210px; padding:6px 9px; font-size:0.8rem;" />
            <button type="button" id="btnContIrIncidencias" style="background:#b45309; padding:6px 11px; font-size:0.78rem;">Incidencias / PDF</button>
          </div>

          <!-- Gráfica Temporal Multi-Escala + Cumplimiento por Estado -->
          <div class="grid-2 no-print-cont" style="margin-top:12px;">
            <div class="kpi-box">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                <strong style="font-size:0.86rem; color:var(--primario);">Evolución Temporal de Reportes</strong>
                <div style="display:flex; gap:4px; flex-wrap:wrap;">
                  <button type="button" class="cont-escala-btn activa" data-escala="DIA">Por Día</button>
                  <button type="button" class="cont-escala-btn" data-escala="12H">12 h</button>
                  <button type="button" class="cont-escala-btn" data-escala="6H">Cortes 6 h</button>
                  <button type="button" class="cont-escala-btn" data-escala="HORA">Hora</button>
                  <button type="button" class="cont-escala-btn" data-escala="SEMANA">Semanal</button>
                </div>
              </div>
              <div id="contGraficaTemporalWrap" style="overflow-x:auto;"></div>
            </div>

            <div class="kpi-box">
              <strong style="display:block; font-size:0.86rem; color:var(--primario); margin-bottom:6px;">
                Cumplimiento de Cortes por Estado (clic para filtrar atrasadas)
              </strong>
              <div id="contCumplimientoEstados" style="display:flex; flex-wrap:wrap; gap:6px;"></div>
            </div>
          </div>

          <div id="contTablaWrap" style="margin-top:14px; overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Obra / Dominio</th>
                  <th>Estado / Rep.</th>
                  <th>Semáforo / Estatus</th>
                  <th>Hallazgos y Detalle Puntual</th>
                  <th>Último Corte / Responsable</th>
                  <th class="no-print-cont">Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyContConsolidado">
                <tr><td colspan="6">Cargando reportes rápidos...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 2: CARGAR REPORTE RÁPIDO (100% AUTENTICADO) -->
        <div id="vistaContReportar" class="oculto no-print-cont">
          <form id="formReporteRapidoFVR" style="padding:14px; border:1px solid var(--primario); border-radius:10px; background:var(--superficie-suave);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
              <div>
                <strong style="color:var(--primario); font-size:0.95rem;">Enviar Reporte Rápido de Obra</strong>
                <small id="repRapOperativoBadge" style="display:block; color:var(--texto-suave);">—</small>
              </div>
              <span id="repRapUsuarioCredencial" class="badge badge-VERDE" style="font-size:0.74rem;">—</span>
            </div>

            <div class="grid-2">
              <div>
                <label for="repRapDominioSel">Tipo de Cartera *</label>
                <select id="repRapDominioSel" required style="width:100%;">
                  <option value="">— Selecciona tipo de cartera —</option>
                  <option value="CONTRATADA">Obra Contratada (Dominio 1)</option>
                  <option value="ENTE_ADSCRITO">Obra de Ente Adscrito (Dominio 2)</option>
                </select>
              </div>
              <div>
                <label for="repRapObraSel">Obra a Reportar (Código Oficial — Sin Duplicados) *</label>
                <select id="repRapObraSel" required style="width:100%;">
                  <option value="">— Selecciona primero el tipo de cartera —</option>
                </select>
              </div>
            </div>

            <div id="repRapPrevioBanner" class="oculto" style="margin-top:10px; padding:9px 12px; border-radius:8px; background:#eff6ff; border:1px solid #bfdbfe; font-size:0.8rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <span id="repRapPrevioTxt"></span>
              <button type="button" id="btnCopiarObsAnterior" class="secundario" style="padding:4px 9px; font-size:0.75rem;">Copiar observación anterior</button>
            </div>

            <div style="margin-top:12px;">
              <label style="font-weight:800;">Semáforo de Estatus *</label>
              <div class="cont-sev-grid">
                <button type="button" class="cont-sev-btn" data-sev="SIN_NOVEDAD">
                  <strong>🟢 Sin Novedad</strong>
                  <small style="color:inherit; opacity:0.85;">Obra operativa y sin daños visibles</small>
                </button>
                <button type="button" class="cont-sev-btn" data-sev="LEVE">
                  <strong>🟡 Novedad Leve</strong>
                  <small style="color:inherit; opacity:0.85;">Prevención / detalle menor sin riesgo</small>
                </button>
                <button type="button" class="cont-sev-btn" data-sev="MODERADO">
                  <strong>🟠 Daño Moderado</strong>
                  <small style="color:inherit; opacity:0.85;">Trabajos afectados, servicios o tabiquería</small>
                </button>
                <button type="button" class="cont-sev-btn" data-sev="GRAVE">
                  <strong>🔴 Daño Grave</strong>
                  <small style="color:inherit; opacity:0.85;">Riesgo estructural, grietas o paralización</small>
                </button>
              </div>
            </div>

            <div style="margin-top:12px;">
              <label style="font-weight:700;">Hallazgos Identificados (marca los que apliquen)</label>
              <div id="repRapHallazgosGrid" class="cont-hallazgos-grid"></div>
            </div>

            <div style="margin-top:12px; padding:10px 12px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; display:flex; align-items:center; gap:9px;">
              <input id="repRapVisitaUrgente" type="checkbox" style="width:18px; height:18px; cursor:pointer;" />
              <label for="repRapVisitaUrgente" style="margin:0; cursor:pointer; color:#991b1b; font-weight:800;">
                Activar alerta de VISITA TÉCNICA URGENTE (solo ante daño o riesgo prioritario)
              </label>
            </div>

            <div style="margin-top:12px;">
              <label for="repRapObsInp">Detalle Puntual / Observación Verificable *</label>
              <textarea id="repRapObsInp" rows="2" required placeholder="Ej. Bloque 4 sin afectación estructural; fisura superficial en friso piso 2, personal activo." style="width:100%;"></textarea>
            </div>

            <div class="grid-2" style="margin-top:10px;">
              <div>
                <label for="repRapFotosInp">Evidencias Fotográficas (hasta 3 fotos — compresión automática)</label>
                <input id="repRapFotosInp" type="file" multiple accept="image/*" style="width:100%;" />
              </div>
              <div style="display:flex; flex-direction:column; justify-content:flex-end;">
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  <button type="button" id="btnGpsRepRap" class="secundario" style="padding:6px 10px; font-size:0.78rem;">Capturar mi GPS</button>
                  <small id="txtGpsRepRap" style="color:var(--texto-suave);">GPS opcional</small>
                </div>
              </div>
            </div>

            <div style="margin-top:14px; display:flex; gap:10px; flex-wrap:wrap;">
              <button type="submit" id="btnEnviarRepRap" style="background:#dc2626; padding:10px 18px; font-weight:800;">Enviar Reporte Inmediato</button>
              <button type="button" id="btnLimpiarRepRap" class="secundario">Limpiar</button>
            </div>
          </form>
        </div>

        <!-- TAB 3: REPORTE DE INCIDENCIAS (WHATSAPP / EXCEL / PDF HORIZONTAL) -->
        <div id="vistaContIncidencias" class="oculto">
          <div class="no-print-cont" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px; padding:10px 12px; background:var(--superficie-suave); border:1px solid var(--borde); border-radius:10px;">
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
              <select id="incFiltroNivel" style="padding:6px 9px; font-size:0.8rem;">
                <option value="NOVEDADES">Todas las Novedades (Leve + Moderado + Grave)</option>
                <option value="TODAS">Todas las Obras Reportadas</option>
                <option value="GRAVE">Solo Daño Grave</option>
                <option value="MODERADO">Solo Daño Moderado</option>
                <option value="LEVE">Solo Novedad Leve</option>
                <option value="URGENTE">Solo Visita Técnica Urgente</option>
              </select>
              <label style="display:inline-flex; align-items:center; gap:6px; margin:0; font-size:0.8rem; cursor:pointer;">
                <input id="incIncluirFotosPdf" type="checkbox" checked style="width:16px; height:16px;" />
                <span>Incluir fotografías en detalle PDF</span>
              </label>
            </div>
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              <button type="button" id="btnIncCopiarWa" style="background:#16a34a; padding:6px 11px; font-size:0.78rem;">Copiar para WhatsApp</button>
              <button type="button" id="btnIncExportCsv" class="secundario" style="padding:6px 11px; font-size:0.78rem;">Excel (.csv)</button>
              <button type="button" id="btnIncImprimirPdf" style="background:#0f2c59; padding:6px 12px; font-size:0.78rem;">Imprimir / PDF Horizontal</button>
            </div>
          </div>

          <div id="incidenciasContenidoImprimible"></div>
        </div>

        <!-- TAB 4: GESTIÓN DE OPERATIVOS E HISTÓRICO -->
        <div id="vistaContOperativos" class="oculto no-print-cont">
          <form id="formNuevoOperativoFVR" class="oculto" style="padding:14px; border:1px solid var(--primario); border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
            <strong style="display:block; margin-bottom:10px; color:var(--primario); font-size:0.93rem;">Activar Nuevo Operativo / Contingencia</strong>
            <div class="grid-2">
              <div style="grid-column: 1 / -1;">
                <label for="opTituloInp">Nombre del Operativo / Contingencia *</label>
                <input id="opTituloInp" type="text" required placeholder="Ej. Contingencia por Lluvias — Eje Costero y Capital" style="width:100%;" />
              </div>
              <div>
                <label for="opTipoSel">Plantilla / Tipo de Operativo *</label>
                <select id="opTipoSel" required style="width:100%;">
                  <option value="">— Selecciona plantilla —</option>
                  ${Object.entries(TIPOS_OPERATIVO).map(([k, v]) => `<option value="${k}">${escaparHtml(v.label)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="opFrecuenciaSel">Frecuencia de Corte Esperada *</label>
                <select id="opFrecuenciaSel" required style="width:100%;">
                  <option value="">— Selecciona frecuencia de corte —</option>
                  <option value="6">Cada 6 horas (Contingencia Crítica)</option>
                  <option value="12">Cada 12 horas (Alerta / Seguimiento)</option>
                  <option value="24">Cada 24 horas (Pase de Revista Diario)</option>
                  <option value="168">Semanal (Cada 7 días)</option>
                </select>
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="opDescInp">Instrucciones / Alcance del Operativo</label>
                <input id="opDescInp" type="text" placeholder="Ej. Reportar estatus estructural y servicios cada 6 horas." style="width:100%;" />
              </div>
            </div>
            <div style="margin-top:10px;">
              <button type="submit" id="btnCrearOperativo" style="background:#0f2c59;">Activar Operativo</button>
            </div>
          </form>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Operativo / Tipo</th>
                  <th>Frecuencia</th>
                  <th>Inicio / Estatus</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyOperativosHist">
                <tr><td colspan="5">Cargando operativos...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- MODAL FICHA SENCILLA DE OBRA EN OPERATIVO -->
      <div id="modalFichaObraCont" class="cont-modal-overlay oculto no-print-cont">
        <div class="cont-modal-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
            <h3 id="modalFichaContTit" style="margin:0; font-size:1.05rem; color:var(--primario);">Ficha de Seguimiento</h3>
            <button type="button" id="btnCerrarModalFichaCont" class="secundario" style="padding:4px 10px;">✕</button>
          </div>
          <div id="modalFichaContBody"></div>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    enlazarEventosContingencias();
  }
}

function enlazarEventosContingencias() {
  document.getElementById("btnContSolicitarWA")?.addEventListener("click", () => {
    const auth = obtenerAuth();
    const remitente = auth.perfil?.nombre_completo || auth.rolEfectivo || "Seguimiento y Control FVR";
    const opSel = document.getElementById("contSelectOperativo")?.selectedOptions?.[0]?.textContent || "Contingencia Activa";
    const obraAct = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    const telRaw = obraAct?.actores?.residenteTelefono && obraAct.actores.residenteTelefono !== "—" ? obraAct.actores.residenteTelefono : "";
    let tel = String(telRaw).replace(/\D/g, "");
    if (tel.startsWith("0")) tel = "58" + tel.slice(1);
    else if (tel && !tel.startsWith("58") && tel.length === 10) tel = "58" + tel;
    const obraTxt = obraAct ? `\n• Obra: *${obraAct.codigo} — ${obraAct.nombre}* (${obraAct.ubicacion?.estado || ""})` : "";
    const msg =
      `Hola${obraAct?.actores?.contratista ? ` ${obraAct.actores.contratista}` : ""}, les escribe ${remitente} desde el Sistema de Control de Obras FVR.\n\n` +
      `Solicitamos cargar con urgencia el *Reporte Rápido de Contingencia* en la plataforma:\n` +
      `• Operativo: *${opSel}*${obraTxt}\n\n` +
      `Por favor ingresar con su credencial FVR y reportar estatus y evidencias de inmediato.`;
    const url = tel ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank", "noopener");
  });

  document.getElementById("btnCerrarCont")?.addEventListener("click", () => {
    document.getElementById("panelReportesRapidosFVR")?.classList.add("oculto");
  });
  document.getElementById("btnRefrescarCont")?.addEventListener("click", cargarDatosContingencias);

  document.getElementById("contSelectOperativo")?.addEventListener("change", async (e) => {
    operativoSeleccionadoId = Number(e.target.value) || null;
    filtroTarjetaCont = "";
    await cargarReportesDelOperativoActual();
  });

  document.getElementById("tabContTablero")?.addEventListener("click", () => cambiarTabCont("tablero"));
  document.getElementById("tabContReportar")?.addEventListener("click", () => cambiarTabCont("reportar"));
  document.getElementById("tabContIncidencias")?.addEventListener("click", () => cambiarTabCont("incidencias"));
  document.getElementById("tabContOperativos")?.addEventListener("click", () => cambiarTabCont("operativos"));
  document.getElementById("btnContIrIncidencias")?.addEventListener("click", () => cambiarTabCont("incidencias"));

  document.getElementById("btnContVerLista")?.addEventListener("click", () => {
    document.getElementById("contTablaWrap")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.getElementById("btnContQuitarFiltros")?.addEventListener("click", () => {
    filtroTarjetaCont = "";
    filtroEstadoCont = "";
    filtroDominioCont = "";
    const sE = document.getElementById("contFiltroEstado");
    const sD = document.getElementById("contFiltroDominio");
    const iB = document.getElementById("contBuscarTexto");
    if (sE) sE.value = "";
    if (sD) sD.value = "";
    if (iB) iB.value = "";
    renderizarTableroContingencias();
  });

  document.getElementById("contFiltroEstado")?.addEventListener("change", (e) => {
    filtroEstadoCont = e.target.value || "";
    renderizarTableroContingencias();
  });
  document.getElementById("contFiltroDominio")?.addEventListener("change", (e) => {
    filtroDominioCont = e.target.value || "";
    renderizarTableroContingencias();
  });
  document.getElementById("contBuscarTexto")?.addEventListener("input", renderizarTableroContingencias);

  document.querySelectorAll(".cont-escala-btn").forEach((b) => {
    b.addEventListener("click", () => {
      escalaGraficaCont = b.getAttribute("data-escala") || "DIA";
      document.querySelectorAll(".cont-escala-btn").forEach((x) => x.classList.toggle("activa", x === b));
      renderizarGraficaTemporal();
    });
  });

  // Formulario de Reporte Rápido
  document.getElementById("repRapDominioSel")?.addEventListener("change", poblarObrasFormReporteRapido);
  document.getElementById("repRapObraSel")?.addEventListener("change", mostrarUltimoReporteDeObraEnForm);
  document.getElementById("btnCopiarObsAnterior")?.addEventListener("click", () => {
    const cod = document.getElementById("repRapObraSel")?.value || "";
    const ult = reportesOpCache.find((r) => String(r.codigo_obra) === cod);
    if (ult?.observacion) {
      document.getElementById("repRapObsInp").value = ult.observacion;
    }
  });

  document.querySelectorAll(".cont-sev-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      severidadFormSel = btn.getAttribute("data-sev") || "";
      document.querySelectorAll(".cont-sev-btn").forEach((x) => {
        x.classList.remove("sel-SIN_NOVEDAD", "sel-LEVE", "sel-MODERADO", "sel-GRAVE");
      });
      if (severidadFormSel) btn.classList.add(`sel-${severidadFormSel}`);
    });
  });

  document.getElementById("btnGpsRepRap")?.addEventListener("click", () => {
    const txt = document.getElementById("txtGpsRepRap");
    if (!navigator.geolocation) {
      if (txt) txt.textContent = "GPS no disponible.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        gpsRepRapido = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (txt) txt.textContent = `GPS listo: ${gpsRepRapido.lat.toFixed(5)}, ${gpsRepRapido.lng.toFixed(5)}`;
      },
      () => {
        if (txt) txt.textContent = "No se pudo obtener GPS.";
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  document.getElementById("btnLimpiarRepRap")?.addEventListener("click", limpiarFormReporteRapido);
  document.getElementById("formReporteRapidoFVR")?.addEventListener("submit", guardarReporteRapido);

  // Incidencias
  document.getElementById("incFiltroNivel")?.addEventListener("change", renderizarIncidenciasCont);
  document.getElementById("incIncluirFotosPdf")?.addEventListener("change", renderizarIncidenciasCont);
  document.getElementById("btnIncCopiarWa")?.addEventListener("click", copiarParteWhatsAppIncidencias);
  document.getElementById("btnIncExportCsv")?.addEventListener("click", exportarCsvIncidencias);
  document.getElementById("btnIncImprimirPdf")?.addEventListener("click", imprimirIncidenciasPdf);

  // Operativos
  document.getElementById("formNuevoOperativoFVR")?.addEventListener("submit", crearNuevoOperativo);

  // Modal ficha
  const modalFicha = document.getElementById("modalFichaObraCont");
  document.getElementById("btnCerrarModalFichaCont")?.addEventListener("click", () => modalFicha?.classList.add("oculto"));
  modalFicha?.addEventListener("click", (e) => {
    if (e.target === modalFicha) modalFicha.classList.add("oculto");
  });
}

function cambiarTabCont(tab) {
  tabContActiva = tab;
  const mapa = {
    tablero: ["tabContTablero", "vistaContTablero"],
    reportar: ["tabContReportar", "vistaContReportar"],
    incidencias: ["tabContIncidencias", "vistaContIncidencias"],
    operativos: ["tabContOperativos", "vistaContOperativos"]
  };
  Object.entries(mapa).forEach(([k, [bId, vId]]) => {
    document.getElementById(bId)?.classList.toggle("activa", k === tab);
    document.getElementById(vId)?.classList.toggle("oculto", k !== tab);
  });
  if (tab === "reportar") prepararFormReporteRapido();
  if (tab === "incidencias") renderizarIncidenciasCont();
  if (tab === "operativos") renderizarTablaOperativos();
}

async function comprimirImagenCampo(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1280;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w >= h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          if (!blob) resolve(file);
          else resolve(new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.78
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

function prepararFormReporteRapido() {
  const auth = obtenerAuth();
  const op = obtenerOperativoActual();

  const credEl = document.getElementById("repRapUsuarioCredencial");
  if (credEl) {
    credEl.textContent = `${auth.perfil?.nombre_completo || "Usuario"} · ${String(auth.rolEfectivo || "").replace(/_/g, " ")}`;
  }

  const badgeOp = document.getElementById("repRapOperativoBadge");
  if (badgeOp) {
    badgeOp.textContent = op
      ? `Operativo activo: ${op.codigo} — ${op.titulo} (Corte cada ${op.frecuencia_horas} h)`
      : "No hay ningún operativo activo. Activa uno en la pestaña Operativos e Histórico.";
  }

  const selDom = document.getElementById("repRapDominioSel");
  if (selDom) {
    const optD2 = selDom.querySelector('option[value="ENTE_ADSCRITO"]');
    if (optD2) optD2.disabled = !puedeVerDominio2();
  }

  const plantilla = TIPOS_OPERATIVO[op?.tipo_operativo || "PASE_REVISTA"] || TIPOS_OPERATIVO.PASE_REVISTA;
  const gridH = document.getElementById("repRapHallazgosGrid");
  if (gridH) {
    gridH.innerHTML = plantilla.hallazgos
      .map(
        (h) => `
          <label class="cont-hallazgo-chk">
            <input type="checkbox" class="chk-hallazgo-cont" value="${escaparHtml(h)}" />
            <span>${escaparHtml(h)}</span>
          </label>
        `
      )
      .join("");
  }
}

function poblarObrasFormReporteRapido() {
  const dom = document.getElementById("repRapDominioSel")?.value || "";
  const selObra = document.getElementById("repRapObraSel");
  if (!selObra) return;

  document.getElementById("repRapPrevioBanner")?.classList.add("oculto");

  if (!dom) {
    selObra.innerHTML = `<option value="">— Selecciona primero el tipo de cartera —</option>`;
    return;
  }

  if (dom === "CONTRATADA") {
    const obras = obtenerObrasD1Autorizadas();
    selObra.innerHTML =
      `<option value="">— Selecciona una obra contratada (${obras.length} autorizadas) —</option>` +
      obras
        .map(
          (o) =>
            `<option value="${escaparHtml(o.codigo)}" data-oid="${o.id}">${escaparHtml(o.codigo)} — ${escaparHtml(o.ubicacion?.estado || "")} — ${escaparHtml(o.nombre.slice(0, 68))}</option>`
        )
        .join("");
  } else {
    const mapaEntes = new Map(entesCatContCache.map((e) => [Number(e.id), e]));
    selObra.innerHTML =
      `<option value="">— Selecciona una obra de Ente Adscrito (${obrasEntesContCache.length} disponibles) —</option>` +
      obrasEntesContCache
        .map((o) => {
          const ente = mapaEntes.get(Number(o.ente_id));
          const cod = o.codigo_obra || `ENT-${o.id}`;
          return `<option value="${escaparHtml(cod)}" data-oeid="${o.id}">${escaparHtml(cod)} · ${escaparHtml(ente?.siglas || "Ente")} — ${escaparHtml(o.estado_geografico)} — ${escaparHtml(o.nombre.slice(0, 60))}</option>`;
        })
        .join("");
  }
}

function mostrarUltimoReporteDeObraEnForm() {
  const cod = document.getElementById("repRapObraSel")?.value || "";
  const banner = document.getElementById("repRapPrevioBanner");
  const txt = document.getElementById("repRapPrevioTxt");
  if (!banner || !txt) return;

  const ult = cod ? reportesOpCache.find((r) => String(r.codigo_obra) === cod) : null;
  if (!ult) {
    banner.classList.add("oculto");
    return;
  }
  const sev = SEVERIDADES[ult.estatus_novedad]?.label || ult.estatus_novedad;
  txt.innerHTML = `<strong>Último corte registrado (${fmtFechaHora(ult.created_at)}):</strong> ${escaparHtml(sev)} — "${escaparHtml((ult.observacion || "").slice(0, 95))}"`;
  banner.classList.remove("oculto");
}

function limpiarFormReporteRapido() {
  document.getElementById("formReporteRapidoFVR")?.reset();
  severidadFormSel = "";
  gpsRepRapido = { lat: null, lng: null };
  document.querySelectorAll(".cont-sev-btn").forEach((x) => {
    x.classList.remove("sel-SIN_NOVEDAD", "sel-LEVE", "sel-MODERADO", "sel-GRAVE");
  });
  document.getElementById("repRapPrevioBanner")?.classList.add("oculto");
  const txtGps = document.getElementById("txtGpsRepRap");
  if (txtGps) txtGps.textContent = "GPS opcional";
  poblarObrasFormReporteRapido();
}

async function guardarReporteRapido(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  const op = obtenerOperativoActual();
  if (!auth.sesion?.user?.id) return;
  if (!op || op.estatus !== "ACTIVO") {
    alert("Selecciona un operativo ACTIVO para cargar el reporte.");
    return;
  }

  const dom = document.getElementById("repRapDominioSel")?.value || "";
  const selObra = document.getElementById("repRapObraSel");
  const codObra = selObra?.value || "";
  const optSel = selObra?.selectedOptions?.[0];

  if (!dom || !codObra) {
    alert("Selecciona el tipo de cartera y la obra a reportar.");
    return;
  }
  if (!severidadFormSel) {
    alert("Marca el semáforo de estatus (Sin Novedad, Leve, Moderado o Grave).");
    return;
  }

  let obraId = null;
  let obraEnteId = null;
  let nombreObra = "";
  let enteEmpresa = "";
  let estadoGeo = "CARACAS";
  let municipio = null;

  if (dom === "CONTRATADA") {
    obraId = Number(optSel?.getAttribute("data-oid") || 0) || null;
    const o = obtenerObrasD1Autorizadas().find((x) => Number(x.id) === obraId);
    if (!o) {
      alert("No se encontró la obra contratada seleccionada.");
      return;
    }
    nombreObra = o.nombre;
    enteEmpresa = o.actores?.contratista || "Por asignar";
    estadoGeo = normalizarEstadoVE(o.ubicacion?.estado || "CARACAS");
    municipio = String(o.ubicacion?.municipioParroquia || "").split("/")[0]?.trim() || null;
  } else {
    obraEnteId = Number(optSel?.getAttribute("data-oeid") || 0) || null;
    const o = obrasEntesContCache.find((x) => Number(x.id) === obraEnteId);
    if (!o) {
      alert("No se encontró la obra de ente adscrito seleccionada.");
      return;
    }
    const ente = entesCatContCache.find((x) => Number(x.id) === Number(o.ente_id));
    nombreObra = o.nombre;
    enteEmpresa = ente?.nombre || "Ente Adscrito";
    estadoGeo = normalizarEstadoVE(o.estado_geografico || "CARACAS");
    municipio = o.municipio || null;
  }

  const hallazgos = Array.from(document.querySelectorAll(".chk-hallazgo-cont:checked")).map((c) => c.value);
  const urgente = Boolean(document.getElementById("repRapVisitaUrgente")?.checked);
  const obs = document.getElementById("repRapObsInp").value.trim();

  const btn = document.getElementById("btnEnviarRepRap");
  if (btn) btn.disabled = true;

  try {
    const files = Array.from(document.getElementById("repRapFotosInp")?.files || []).slice(0, 3);
    const fotos = [];
    for (const rawFile of files) {
      const comp = await comprimirImagenCampo(rawFile);
      const limpio = String(comp.name || "foto.jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `reportes_rapidos/op_${op.id}/${Date.now()}_${limpio}`;
      const { error: errUp } = await supabase.storage.from(BUCKET_REP).upload(path, comp, { upsert: false });
      if (errUp) throw new Error("Error subiendo foto: " + errUp.message);
      const { data: pub } = supabase.storage.from(BUCKET_REP).getPublicUrl(path);
      fotos.push({ nombre: comp.name, url: pub?.publicUrl || "" });
    }

    const payload = {
      operativo_id: Number(op.id),
      origen_dominio: dom,
      obra_id: obraId,
      obra_ente_id: obraEnteId,
      codigo_obra: codObra,
      nombre_obra: nombreObra,
      ente_o_empresa: enteEmpresa,
      estado_geografico: estadoGeo,
      municipio,
      estatus_novedad: severidadFormSel,
      visita_urgente: urgente,
      hallazgos,
      observacion: obs,
      fotos,
      latitud: gpsRepRapido.lat,
      longitud: gpsRepRapido.lng,
      reportado_por_id: auth.sesion.user.id,
      reportado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      reportado_por_rol: auth.rolEfectivo,
      reportado_por_telefono: auth.perfil?.telefono || null
    };

    const { error } = await supabase.from("reportes_rapidos_fvr").insert(payload);
    if (error) throw error;

    alert(`Reporte inmediato registrado para ${codObra} (${SEVERIDADES[severidadFormSel].label}).`);
    limpiarFormReporteRapido();
    await cargarReportesDelOperativoActual();
    cambiarTabCont("tablero");
  } catch (err) {
    alert("No se pudo enviar el reporte: " + (err.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function crearNuevoOperativo(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion || !puedeGestionarOperativos(auth)) return;

  const titulo = document.getElementById("opTituloInp").value.trim();
  const tipo = document.getElementById("opTipoSel").value;
  const freq = Number(document.getElementById("opFrecuenciaSel").value || 0);
  if (!titulo || !tipo || !freq) {
    alert("Completa nombre, plantilla y frecuencia de corte del operativo.");
    return;
  }

  const btn = document.getElementById("btnCrearOperativo");
  if (btn) btn.disabled = true;
  const { data, error } = await supabase
    .from("operativos_reporte_fvr")
    .insert({
      titulo,
      tipo_operativo: tipo,
      frecuencia_horas: freq,
      estatus: "ACTIVO",
      descripcion: document.getElementById("opDescInp").value.trim() || null,
      creado_por_id: auth.sesion.user.id,
      creado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo
    })
    .select()
    .single();
  if (btn) btn.disabled = false;

  if (error) {
    alert("Error creando operativo: " + error.message);
    return;
  }

  alert(`Operativo "${titulo}" activado (${data?.codigo || "Nuevo"}).`);
  e.target.reset();
  operativoSeleccionadoId = data?.id || null;
  await cargarDatosContingencias();
  cambiarTabCont("tablero");
}

async function cargarDatosContingencias() {
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  document.getElementById("formNuevoOperativoFVR")?.classList.toggle("oculto", !puedeGestionarOperativos(auth));
  document.getElementById("btnContSolicitarWA")?.classList.toggle("oculto", !puedeSolicitarContingenciaWA(auth));

  const [rOps, rEntes, rObrasEntes] = await Promise.all([
    supabase.from("operativos_reporte_fvr").select("*").order("estatus", { ascending: true }).order("created_at", { ascending: false }).limit(50),
    supabase.from("entes_adscritos").select("id, nombre, siglas").order("nombre"),
    supabase.from("obras_entes_adscritos").select("*").limit(300)
  ]);

  if (rOps?.error) {
    const tb = document.getElementById("tbodyContConsolidado");
    if (tb) {
      tb.innerHTML = `<tr><td colspan="6" style="color:#dc2626;">Error cargando Reportes Rápidos (${escaparHtml(rOps.error.message)}). Verifica haber ejecutado <strong>sql-contingencias-reportes-rapidos.sql</strong> en Supabase.</td></tr>`;
    }
    return;
  }

  operativosCache = rOps?.data || [];
  entesCatContCache = rEntes?.error ? [] : (rEntes?.data || []);
  obrasEntesContCache = rObrasEntes?.error ? [] : (rObrasEntes?.data || []);

  if (!operativoSeleccionadoId || !operativosCache.some((o) => Number(o.id) === Number(operativoSeleccionadoId))) {
    const activo = operativosCache.find((o) => o.estatus === "ACTIVO") || operativosCache[0];
    operativoSeleccionadoId = activo?.id || null;
  }

  const selOp = document.getElementById("contSelectOperativo");
  if (selOp) {
    selOp.innerHTML = operativosCache.length
      ? operativosCache
          .map(
            (o) =>
              `<option value="${o.id}">${o.estatus === "ACTIVO" ? "🟢" : "⚪"} ${escaparHtml(o.codigo)} — ${escaparHtml(o.titulo.slice(0, 52))} (${o.frecuencia_horas}h)</option>`
          )
          .join("")
      : `<option value="">Sin operativos creados</option>`;
    if (operativoSeleccionadoId) selOp.value = String(operativoSeleccionadoId);
  }

  renderizarTablaOperativos();
  await cargarReportesDelOperativoActual();
}

async function cargarReportesDelOperativoActual() {
  const op = obtenerOperativoActual();
  if (!op) {
    reportesOpCache = [];
    renderizarTableroContingencias();
    return;
  }

  const { data, error } = await supabase
    .from("reportes_rapidos_fvr")
    .select("*")
    .eq("operativo_id", Number(op.id))
    .order("created_at", { ascending: false })
    .limit(1000);

  if (error) {
    console.warn("Error cargando reportes rápidos:", error);
    reportesOpCache = [];
  } else {
    // Respetar alcance del usuario para Dominio 1 (si no es nacional, ver solo sus obras autorizadas)
    const auth = obtenerAuth();
    const rol = String(auth.rolEfectivo || "").toUpperCase();
    const esNacional = ["SUPER_ADMIN", "PRESIDENCIA", "DIRECTOR_GENERAL", "DIRECTORA_CONTRATACIONES", "UNIDAD_CONTRATACIONES", "DIRECTOR_MATERIALES", "UNIDAD_MATERIALES"].includes(rol);
    const codsD1Aut = new Set(obtenerObrasD1Autorizadas().map((o) => String(o.codigo)));

    reportesOpCache = (data || []).filter((r) => {
      if (esNacional) return true;
      if (r.origen_dominio === "CONTRATADA") return codsD1Aut.has(String(r.codigo_obra));
      if (rol === "GESTION_SOCIAL") {
        const estEf = normalizarEstadoVE(auth.estadoEfectivo || "TODOS");
        return !estEf || estEf === "TODOS" || normalizarEstadoVE(r.estado_geografico) === estEf;
      }
      return String(r.reportado_por_id) === String(auth.sesion?.user?.id);
    });
  }

  poblarFiltroEstadosCont();
  actualizarBadgeHeaderCont();
  renderizarTableroContingencias();
  if (tabContActiva === "incidencias") renderizarIncidenciasCont();
  if (tabContActiva === "reportar") prepararFormReporteRapido();
}

function poblarFiltroEstadosCont() {
  const sel = document.getElementById("contFiltroEstado");
  if (!sel) return;
  const ests = Array.from(new Set(reportesOpCache.map((r) => normalizarEstadoVE(r.estado_geografico || "CARACAS")))).sort((a, b) =>
    (VE_ESTADOS_ETIQUETAS[a] || a).localeCompare(VE_ESTADOS_ETIQUETAS[b] || b, "es")
  );
  sel.innerHTML =
    `<option value="">Todos los Estados</option>` +
    ests.map((e) => `<option value="${escaparHtml(e)}">${escaparHtml(VE_ESTADOS_ETIQUETAS[e] || e)}</option>`).join("");
  sel.value = filtroEstadoCont && ests.includes(filtroEstadoCont) ? filtroEstadoCont : "";
}

function actualizarBadgeHeaderCont() {
  const op = obtenerOperativoActual();
  const resumen = construirResumenPorObra(reportesOpCache, op?.frecuencia_horas || 6);
  const urgentes = resumen.filter((x) => x.ultimo.visita_urgente || x.ultimo.estatus_novedad === "GRAVE").length;
  const incidencias = resumen.filter((x) => x.ultimo.estatus_novedad !== "SIN_NOVEDAD" || x.ultimo.visita_urgente).length;

  const btn = document.getElementById("btnToggleReportesRapidos");
  if (btn) {
    btn.innerHTML = urgentes > 0
      ? `Reportes Rápidos <span class="badge-cont-live" title="${urgentes} obra(s) graves o con visita urgente">${urgentes}</span>`
      : `Reportes Rápidos`;
  }
  const tabInc = document.getElementById("tabContIncidencias");
  if (tabInc) tabInc.textContent = `Reporte de Incidencias (${incidencias})`;
}

function renderizarTableroContingencias() {
  const op = obtenerOperativoActual();
  const freq = op?.frecuencia_horas || 6;
  const freqTxt = freq >= 168 ? "7d" : `${freq}h`;

  const resumenBase = construirResumenPorObra(reportesOpCache, freq);
  const resumenGeo = resumenBase.filter((item) => {
    if (filtroEstadoCont && normalizarEstadoVE(item.ultimo.estado_geografico) !== normalizarEstadoVE(filtroEstadoCont)) return false;
    if (filtroDominioCont && item.ultimo.origen_dominio !== filtroDominioCont) return false;
    return true;
  });

  const cTotal = resumenGeo.length;
  const cSin = resumenGeo.filter((x) => x.ultimo.estatus_novedad === "SIN_NOVEDAD").length;
  const cLeve = resumenGeo.filter((x) => x.ultimo.estatus_novedad === "LEVE").length;
  const cMod = resumenGeo.filter((x) => x.ultimo.estatus_novedad === "MODERADO").length;
  const cGrave = resumenGeo.filter((x) => x.ultimo.estatus_novedad === "GRAVE").length;
  const cUrg = resumenGeo.filter((x) => x.ultimo.visita_urgente).length;
  const cPend = resumenGeo.filter((x) => x.atrasada).length;

  const kpisEl = document.getElementById("contKpis7");
  if (kpisEl) {
    const cards = [
      { k: "", tit: "REPORTADAS", val: cTotal, sub: "Todas", col: "#0f2c59" },
      { k: "SIN_NOVEDAD", tit: "SIN NOV.", val: cSin, sub: "Operat.", col: "#16a34a" },
      { k: "LEVE", tit: "LEVE", val: cLeve, sub: "Prev.", col: "#eab308" },
      { k: "MODERADO", tit: "MODERADO", val: cMod, sub: "Serv.", col: "#f97316" },
      { k: "GRAVE", tit: "GRAVE", val: cGrave, sub: "Alerta", col: "#dc2626" },
      { k: "URGENTE", tit: "URGENTE", val: cUrg, sub: "Visita", col: "#991b1b" },
      { k: "PENDIENTE", tit: `PEND. >${freqTxt}`, val: cPend, sub: "Atraso", col: "#64748b" }
    ];
    kpisEl.innerHTML = cards
      .map(
        (c) => `
          <div class="cont-kpi-card ${filtroTarjetaCont === c.k && c.k !== "" ? "activa" : ""}" data-kpi-cont="${c.k}" style="border-top-color:${c.col};">
            <small>${c.tit}</small>
            <strong style="color:${c.col};">${c.val}</strong>
            <span>${c.sub}</span>
          </div>
        `
      )
      .join("");

    kpisEl.querySelectorAll(".cont-kpi-card").forEach((el) => {
      el.addEventListener("click", () => {
        const k = el.getAttribute("data-kpi-cont") || "";
        filtroTarjetaCont = filtroTarjetaCont === k ? "" : k;
        renderizarTableroContingencias();
      });
    });
  }

  // Barra azul de filtro activo
  const q = (document.getElementById("contBuscarTexto")?.value || "").toLowerCase().trim();
  const hayFiltro = Boolean(filtroTarjetaCont || filtroEstadoCont || filtroDominioCont || q);
  const barraF = document.getElementById("contBarraFiltroActivo");
  if (barraF) {
    barraF.classList.toggle("oculto", !hayFiltro);
    if (hayFiltro) {
      const partes = [
        filtroTarjetaCont ? `Indicador: ${filtroTarjetaCont}` : null,
        filtroEstadoCont ? `Estado: ${VE_ESTADOS_ETIQUETAS[filtroEstadoCont] || filtroEstadoCont}` : null,
        filtroDominioCont ? `Cartera: ${filtroDominioCont}` : null,
        q ? `Búsqueda: "${q}"` : null
      ].filter(Boolean);
      document.getElementById("contBarraFiltroTxt").textContent = `Filtro activo · ${partes.join(" · ")}`;
    }
  }

  renderizarGraficaTemporal();
  renderizarCumplimientoPorEstado(resumenBase);

  const listaFinal = resumenGeo.filter((item) => {
    const r = item.ultimo;
    if (filtroTarjetaCont === "URGENTE" && !r.visita_urgente) return false;
    else if (filtroTarjetaCont === "PENDIENTE" && !item.atrasada) return false;
    else if (["SIN_NOVEDAD", "LEVE", "MODERADO", "GRAVE"].includes(filtroTarjetaCont) && r.estatus_novedad !== filtroTarjetaCont) return false;

    if (q) {
      const blob = `${r.codigo_obra} ${r.nombre_obra} ${r.ente_o_empresa || ""} ${r.estado_geografico} ${r.reportado_por_nombre} ${r.observacion || ""}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });

  renderizarTablaConsolidada(listaFinal, op);
}

function renderizarGraficaTemporal() {
  const wrap = document.getElementById("contGraficaTemporalWrap");
  if (!wrap) return;

  const reps = reportesOpCache.filter((r) => {
    if (filtroEstadoCont && normalizarEstadoVE(r.estado_geografico) !== normalizarEstadoVE(filtroEstadoCont)) return false;
    if (filtroDominioCont && r.origen_dominio !== filtroDominioCont) return false;
    return true;
  });

  if (!reps.length) {
    wrap.innerHTML = `<small style="color:var(--texto-suave);">Sin reportes cargados aún en este operativo.</small>`;
    return;
  }

  const buckets = {};
  for (const r of reps) {
    const d = new Date(r.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const yy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = d.getHours();
    let key = `${yy}-${mm}-${dd}`;
    let label = `${dd}/${mm}`;

    if (escalaGraficaCont === "12H") {
      const turno = hh >= 5 && hh < 17 ? "5a-5p" : "5p-5a";
      key = `${yy}-${mm}-${dd}_${turno}`;
      label = `${dd}/${mm} ${turno}`;
    } else if (escalaGraficaCont === "6H") {
      const c = hh >= 5 && hh < 11 ? "C4" : hh >= 11 && hh < 17 ? "C1" : hh >= 17 && hh < 23 ? "C2" : "C3";
      key = `${yy}-${mm}-${dd}_${c}`;
      label = `${dd}/${mm} ${c}`;
    } else if (escalaGraficaCont === "HORA") {
      key = `${yy}-${mm}-${dd}_${String(hh).padStart(2, "0")}`;
      label = `${dd}/${mm} ${String(hh).padStart(2, "0")}h`;
    } else if (escalaGraficaCont === "SEMANA") {
      const sem = Math.ceil((((d - new Date(yy, 0, 1)) / 86400000) + 1) / 7);
      key = `${yy}-S${String(sem).padStart(2, "0")}`;
      label = `Sem ${sem}`;
    }

    if (!buckets[key]) buckets[key] = { key, label, n: 0, nov: 0 };
    buckets[key].n += 1;
    if (r.estatus_novedad !== "SIN_NOVEDAD" || r.visita_urgente) buckets[key].nov += 1;
  }

  const puntos = Object.values(buckets).sort((a, b) => a.key.localeCompare(b.key)).slice(-12);
  const maxVal = Math.max(1, ...puntos.map((p) => p.n));
  const W = 540;
  const H = 135;
  const barW = Math.min(36, Math.floor((W - 40) / Math.max(1, puntos.length)) - 6);

  const barras = puntos
    .map((p, i) => {
      const x = 24 + i * ((W - 40) / puntos.length);
      const hTot = Math.round((p.n / maxVal) * 86);
      const hNov = Math.round((p.nov / maxVal) * 86);
      const yTot = 104 - hTot;
      const yNov = 104 - hNov;
      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${yTot}" width="${barW}" height="${hTot}" rx="4" fill="#0f2c59">
            <title>${escaparHtml(p.label)}: ${p.n} reporte(s) (${p.nov} con novedad)</title>
          </rect>
          ${hNov > 0 ? `<rect x="${x.toFixed(1)}" y="${yNov}" width="${barW}" height="${hNov}" rx="3" fill="#dc2626" />` : ""}
          <text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(11, yTot - 4)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#0f2c59">${p.n}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="121" text-anchor="middle" font-size="8.2" fill="#475569">${escaparHtml(p.label.slice(-9))}</text>
        </g>
      `;
    })
    .join("");

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%; min-width:340px; height:auto; display:block;">
      <line x1="18" y1="104" x2="${W - 14}" y2="104" stroke="#cbd5e1" stroke-width="1" />
      ${barras}
    </svg>
    <small style="color:var(--texto-suave); font-size:0.7rem;">Azul: reportes totales · Rojo: reportes con novedad o urgencia</small>
  `;
}

function renderizarCumplimientoPorEstado(resumenBase) {
  const cont = document.getElementById("contCumplimientoEstados");
  if (!cont) return;

  const porEst = {};
  for (const item of resumenBase) {
    const est = normalizarEstadoVE(item.ultimo.estado_geografico || "CARACAS");
    if (!porEst[est]) porEst[est] = { est, nombre: VE_ESTADOS_ETIQUETAS[est] || est, ok: 0, pend: 0 };
    if (item.atrasada) porEst[est].pend += 1;
    else porEst[est].ok += 1;
  }

  const lista = Object.values(porEst).sort((a, b) => b.pend - a.pend || b.ok - a.ok);
  if (!lista.length) {
    cont.innerHTML = `<small style="color:var(--texto-suave);">Sin cortes registrados aún.</small>`;
    return;
  }

  cont.innerHTML = lista
    .map(
      (e) => `
        <button type="button" class="cont-estado-chip ${e.pend > 0 ? "pend" : ""}" data-est-chip="${escaparHtml(e.est)}" title="Clic para ver obras pendientes en ${escaparHtml(e.nombre)}">
          <strong>${escaparHtml(e.nombre)}</strong>
          <span style="color:#15803d; font-weight:700;">${e.ok} ok</span> ·
          <span style="color:${e.pend > 0 ? "#dc2626" : "#64748b"}; font-weight:700;">${e.pend} pend.</span>
        </button>
      `
    )
    .join("");

  cont.querySelectorAll(".cont-estado-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const est = btn.getAttribute("data-est-chip") || "";
      filtroEstadoCont = est;
      filtroTarjetaCont = "PENDIENTE";
      const sel = document.getElementById("contFiltroEstado");
      if (sel) sel.value = est;
      renderizarTableroContingencias();
      document.getElementById("contTablaWrap")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

function renderizarTablaConsolidada(lista, op) {
  const tbody = document.getElementById("tbodyContConsolidado");
  if (!tbody) return;

  if (!lista.length) {
    tbody.innerHTML = `<tr><td colspan="6">No hay obras reportadas que coincidan con el filtro actual.</td></tr>`;
    return;
  }

  const escalable = puedeEscalarIncidencia();

  tbody.innerHTML = lista
    .map((item) => {
      const r = item.ultimo;
      const sev = SEVERIDADES[r.estatus_novedad] || SEVERIDADES.SIN_NOVEDAD;
      const hallazgos = Array.isArray(r.hallazgos) ? r.hallazgos : [];
      const fotos = Array.isArray(r.fotos) ? r.fotos : [];
      const yaSolicitado = solicitadosWhatsAppSet.has(item.codigo);
      const tlfWa = normalizarTelWhatsAppVE(r.reportado_por_telefono);

      return `
        <tr>
          <td>
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              <strong>${escaparHtml(r.codigo_obra)}</strong>
              <span class="badge badge-NEUTRO" style="font-size:0.64rem;">${r.origen_dominio === "ENTE_ADSCRITO" ? "Ente Adscrito" : "Contratada"}</span>
            </div>
            <div style="font-size:0.83rem; font-weight:700; margin-top:2px;">${escaparHtml(r.nombre_obra)}</div>
            <small style="color:var(--texto-suave);">${escaparHtml(r.ente_o_empresa || "—")}</small>
          </td>
          <td style="white-space:nowrap; font-size:0.79rem;">
            <strong>${escaparHtml(VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(r.estado_geografico)] || r.estado_geografico)}</strong>
            ${r.municipio ? `<small style="display:block; color:var(--texto-suave);">${escaparHtml(r.municipio)}</small>` : ""}
            <span class="badge badge-NEUTRO" style="margin-top:4px; font-size:0.66rem;">Rep: ${item.totalReportes}</span>
          </td>
          <td style="white-space:nowrap;">
            <span class="badge ${sev.badge}">${escaparHtml(sev.label)}</span>
            ${r.visita_urgente ? `<div style="margin-top:4px;"><span class="badge badge-ROJO" style="font-size:0.66rem;">VISITA URGENTE</span></div>` : ""}
            ${item.atrasada ? `<div style="margin-top:4px;"><small style="color:#dc2626; font-weight:700;">Atraso: ${fmtTiempoAtraso(item.horasTranscurridas)}</small></div>` : ""}
          </td>
          <td style="font-size:0.8rem; max-width:300px;">
            ${hallazgos.length ? `<div style="color:#9a3412; font-weight:700; font-size:0.74rem; margin-bottom:2px;">${escaparHtml(hallazgos.join(" · "))}</div>` : ""}
            <div>${escaparHtml(r.observacion || "Sin detalle adicional.")}</div>
            ${fotos.length ? `<small style="color:#0369a1; display:block; margin-top:3px;">📷 ${fotos.length} foto(s) adjunta(s)</small>` : ""}
          </td>
          <td style="font-size:0.78rem; white-space:nowrap;">
            <strong>${fmtFechaHora(r.created_at)}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(r.reportado_por_nombre)}</small>
            ${r.reportado_por_telefono ? `<small style="display:block; color:var(--texto-suave);">${escaparHtml(r.reportado_por_telefono)}</small>` : ""}
          </td>
          <td class="no-print-cont" style="white-space:nowrap;">
            <div style="display:flex; flex-direction:column; gap:4px;">
              <button type="button" class="secundario btn-cont-ver-ficha" data-cod="${escaparHtml(item.codigo)}" style="padding:4px 8px; font-size:0.74rem;">Ver Ficha</button>
              <button type="button" class="btn-cont-wa" data-cod="${escaparHtml(item.codigo)}" data-tel="${escaparHtml(tlfWa)}" style="padding:4px 8px; font-size:0.73rem; background:${yaSolicitado ? "#15803d" : "#16a34a"};">
                ${yaSolicitado ? "✓ Solicitado" : "📲 Solicitar act."}
              </button>
              ${escalable && r.origen_dominio === "CONTRATADA" && r.obra_id && r.estatus_novedad !== "SIN_NOVEDAD" && !r.alerta_escalada_id
                ? `<button type="button" class="secundario btn-cont-escalar-alerta" data-rid="${r.id}" style="padding:3px 7px; font-size:0.71rem; color:#dc2626; border-color:#fca5a5;">→ Alerta Formal</button>`
                : r.alerta_escalada_id
                ? `<small style="color:#15803d; font-weight:700;">✓ En Alertas</small>`
                : ""}
              ${escalable && !r.oac_solicitud_id && hallazgos.some((h) => /social|familias|comunit/i.test(h))
                ? `<button type="button" class="secundario btn-cont-derivar-oac" data-rid="${r.id}" style="padding:3px 7px; font-size:0.71rem; color:#0f766e; border-color:#5eead4;">→ Remitir OAC</button>`
                : r.oac_solicitud_id
                ? `<small style="color:#0f766e; font-weight:700;">✓ Remitido OAC</small>`
                : ""}
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-cont-ver-ficha").forEach((b) => {
    b.addEventListener("click", () => abrirModalFichaObraCont(b.getAttribute("data-cod")));
  });

  tbody.querySelectorAll(".btn-cont-wa").forEach((b) => {
    b.addEventListener("click", () => {
      const cod = b.getAttribute("data-cod");
      const tel = b.getAttribute("data-tel");
      const item = lista.find((x) => x.codigo === cod);
      if (!item) return;
      const r = item.ultimo;
      const msg =
        `Hola ${r.reportado_por_nombre || ""}, solicitamos actualización de corte del operativo *${op?.titulo || "FVR"}* para la obra *${r.codigo_obra} — ${r.nombre_obra}* (${r.estado_geografico}).\n` +
        `Último reporte hace ${fmtTiempoAtraso(item.horasTranscurridas)} (${SEVERIDADES[r.estatus_novedad]?.label || r.estatus_novedad}).\n` +
        `Por favor ingresa al sistema OBRAS-FVR → Menú → Reportes Rápidos para cargar el nuevo corte.`;
      solicitadosWhatsAppSet.add(cod);
      b.textContent = "✓ Solicitado";
      b.style.background = "#15803d";
      const url = tel
        ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`;
      window.open(url, "_blank", "noopener");
    });
  });

  tbody.querySelectorAll(".btn-cont-escalar-alerta").forEach((b) => {
    b.addEventListener("click", () => escalarReporteAAlertaFormal(Number(b.getAttribute("data-rid"))));
  });

  tbody.querySelectorAll(".btn-cont-derivar-oac").forEach((b) => {
    b.addEventListener("click", () => derivarReporteAOAC(Number(b.getAttribute("data-rid"))));
  });
}

function abrirModalFichaObraCont(codigo) {
  const modal = document.getElementById("modalFichaObraCont");
  const tit = document.getElementById("modalFichaContTit");
  const body = document.getElementById("modalFichaContBody");
  if (!modal || !tit || !body) return;

  const historial = reportesOpCache.filter((r) => String(r.codigo_obra) === String(codigo));
  if (!historial.length) return;
  const ult = historial[0];

  tit.textContent = `${ult.codigo_obra} — ${ult.nombre_obra}`;
  body.innerHTML = `
    <div style="font-size:0.82rem; color:var(--texto-suave); margin-bottom:10px;">
      <strong>${escaparHtml(ult.estado_geografico)}</strong>${ult.municipio ? ` · ${escaparHtml(ult.municipio)}` : ""} ·
      ${escaparHtml(ult.ente_o_empresa || "—")} · <strong>${historial.length} corte(s) en este operativo</strong>
    </div>
    ${historial
      .map((r) => {
        const sev = SEVERIDADES[r.estatus_novedad] || SEVERIDADES.SIN_NOVEDAD;
        const fotos = Array.isArray(r.fotos) ? r.fotos : [];
        const hall = Array.isArray(r.hallazgos) ? r.hallazgos : [];
        return `
          <div style="border:1px solid var(--borde); border-left:4px solid ${sev.color}; border-radius:9px; padding:10px 12px; margin-bottom:10px;">
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
              <div>
                <span class="badge ${sev.badge}">${escaparHtml(sev.label)}</span>
                ${r.visita_urgente ? `<span class="badge badge-ROJO" style="margin-left:4px;">VISITA URGENTE</span>` : ""}
              </div>
              <small style="color:var(--texto-suave); font-weight:700;">${fmtFechaHora(r.created_at)}</small>
            </div>
            ${hall.length ? `<div style="margin-top:5px; font-size:0.78rem; color:#9a3412; font-weight:700;">${escaparHtml(hall.join(" · "))}</div>` : ""}
            <div style="margin-top:5px; font-size:0.84rem;">${escaparHtml(r.observacion || "—")}</div>
            <small style="display:block; margin-top:5px; color:var(--texto-suave);">Reportó: ${escaparHtml(r.reportado_por_nombre)} (${escaparHtml(r.reportado_por_rol)}) ${r.reportado_por_telefono ? `· ${escaparHtml(r.reportado_por_telefono)}` : ""}</small>
            ${fotos.length
              ? `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
                  ${fotos.map((f) => `<a href="${escaparHtml(f.url)}" target="_blank" rel="noopener"><img src="${escaparHtml(f.url)}" alt="${escaparHtml(f.nombre || "Foto")}" style="width:130px; height:95px; object-fit:cover; border-radius:7px; border:1px solid var(--borde);" /></a>`).join("")}
                </div>`
              : ""}
          </div>
        `;
      })
      .join("")}
  `;
  modal.classList.remove("oculto");
}

async function escalarReporteAAlertaFormal(repId) {
  const r = reportesOpCache.find((x) => Number(x.id) === repId);
  if (!r || !r.obra_id) return;
  if (!confirm(`¿Convertir este reporte de ${r.codigo_obra} en una Alerta Formal en el módulo Cronograma / Alertas?`)) return;

  const auth = obtenerAuth();
  const payload = {
    obra_id: Number(r.obra_id),
    tipo_incidencia: r.estatus_novedad === "GRAVE" ? "PATOLOGIA_ESTRUCTURAL" : "SERVICIOS_BASICOS",
    severidad: r.estatus_novedad === "GRAVE" || r.visita_urgente ? "CRITICA" : "ALTA",
    estatus: "ACTIVA",
    titulo: `[Reporte Rápido] ${r.codigo_obra} — ${SEVERIDADES[r.estatus_novedad]?.label || r.estatus_novedad}`,
    descripcion_tecnica: `${(r.hallazgos || []).join("; ")}${r.observacion ? ` · ${r.observacion}` : ""}`,
    responsable: r.reportado_por_nombre || "Seguimiento y Control",
    fecha_inicio: new Date().toISOString().slice(0, 10),
    departamento_destino: "DIRECTOR_GENERAL",
    emisor_id: auth.sesion?.user?.id || null,
    emisor_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
    emisor_rol: auth.rolEfectivo,
    latitud: r.latitud ?? null,
    longitud: r.longitud ?? null,
    adjuntos_multimedia: (r.fotos || []).map((f) => ({ nombre: f.nombre, url: f.url, tipo: "image/jpeg" }))
  };

  const { data, error } = await supabase.from("obras_alertas_paralizaciones").insert([payload]).select("id").single();
  if (error) {
    alert("Error creando alerta formal: " + error.message);
    return;
  }

  await supabase.from("reportes_rapidos_fvr").update({ alerta_escalada_id: data?.id || 1 }).eq("id", repId);
  alert("Alerta Formal creada en Cronograma / Alertas.");
  await cargarReportesDelOperativoActual();
}

async function derivarReporteAOAC(repId) {
  const r = reportesOpCache.find((x) => Number(x.id) === repId);
  if (!r) return;
  if (!confirm(`¿Remitir esta novedad social de ${r.codigo_obra} a la bandeja de la Oficina de Atención al Ciudadano (OAC)?`)) return;

  const auth = obtenerAuth();
  const payload = {
    vinculada_obra: Boolean(r.obra_id),
    obra_id: r.obra_id || null,
    estado_geografico: r.estado_geografico || "CARACAS",
    municipio: r.municipio || null,
    sector_comunidad: r.nombre_obra,
    latitud: r.latitud ?? null,
    longitud: r.longitud ?? null,
    tipo_atencion: "ATENCION_SOCIAL",
    prioridad: r.visita_urgente || r.estatus_novedad === "GRAVE" ? "URGENTE" : "ALTA",
    estatus: "ABIERTA",
    beneficiario_nombre: `Comunidad / Vocería ${r.nombre_obra.slice(0, 50)}`,
    beneficiario_telefono: r.reportado_por_telefono || null,
    descripcion: `[Derivado desde Reporte Rápido ${r.codigo_obra}] ${r.observacion || "Novedad social detectada en campo."}`,
    solicitado_por_id: auth.sesion?.user?.id || null,
    solicitado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
    solicitado_por_rol: auth.rolEfectivo
  };

  const { data, error } = await supabase.from("oac_solicitudes").insert(payload).select("id").single();
  if (error) {
    alert("Error remitiendo a OAC: " + error.message);
    return;
  }

  await supabase.from("reportes_rapidos_fvr").update({ oac_solicitud_id: data?.id || 1 }).eq("id", repId);
  alert("Caso remitido a la Oficina de Atención al Ciudadano (OAC).");
  await cargarReportesDelOperativoActual();
}

function obtenerIncidenciasFiltradas() {
  const op = obtenerOperativoActual();
  const resumen = construirResumenPorObra(reportesOpCache, op?.frecuencia_horas || 6);
  const nivel = document.getElementById("incFiltroNivel")?.value || "NOVEDADES";

  return resumen.filter((item) => {
    const r = item.ultimo;
    if (nivel === "TODAS") return true;
    if (nivel === "NOVEDADES") return r.estatus_novedad !== "SIN_NOVEDAD" || r.visita_urgente;
    if (nivel === "URGENTE") return Boolean(r.visita_urgente);
    return r.estatus_novedad === nivel;
  });
}

function renderizarIncidenciasCont() {
  const cont = document.getElementById("incidenciasContenidoImprimible");
  if (!cont) return;

  const op = obtenerOperativoActual();
  const resumenTodo = construirResumenPorObra(reportesOpCache, op?.frecuencia_horas || 6);
  const lista = obtenerIncidenciasFiltradas();
  const incluirFotos = Boolean(document.getElementById("incIncluirFotosPdf")?.checked);

  const d1 = resumenTodo.filter((x) => x.ultimo.origen_dominio === "CONTRATADA");
  const d2 = resumenTodo.filter((x) => x.ultimo.origen_dominio === "ENTE_ADSCRITO");
  const d1Nov = d1.filter((x) => x.ultimo.estatus_novedad !== "SIN_NOVEDAD" || x.ultimo.visita_urgente).length;
  const d2Nov = d2.filter((x) => x.ultimo.estatus_novedad !== "SIN_NOVEDAD" || x.ultimo.visita_urgente).length;

  const freqHall = {};
  for (const item of lista) {
    for (const h of item.ultimo.hallazgos || []) {
      freqHall[h] = (freqHall[h] || 0) + 1;
    }
  }
  const topHall = Object.entries(freqHall).sort((a, b) => b[1] - a[1]).slice(0, 6);

  cont.innerHTML = `
    <div style="border:1px solid var(--borde); border-radius:10px; padding:14px; background:var(--superficie);">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-bottom:10px; border-bottom:3px solid #d4a017;">
        <div>
          <strong style="font-size:1.05rem; color:#0f2c59;">FUNDACIÓN VENEZUELA RENACE · REPORTE DE INCIDENCIAS</strong>
          <div style="font-size:0.8rem; color:var(--texto-suave);">${escaparHtml(op ? `${op.codigo} — ${op.titulo}` : "Sin operativo")}</div>
        </div>
        <small style="font-weight:700; color:#0f2c59;">Corte: ${fmtFechaHora(new Date().toISOString())}</small>
      </div>

      <div class="kpis-fila" style="margin-top:12px;">
        <div class="kpi-box"><small>Total Obras Reportadas</small><div><strong>${resumenTodo.length}</strong></div></div>
        <div class="kpi-box" style="border-top-color:#dc2626;"><small>En este Reporte</small><div><strong style="color:#dc2626;">${lista.length}</strong></div></div>
        <div class="kpi-box" style="border-top-color:#0f2c59;"><small>Obras Contratadas (D1)</small><div><strong>${d1.length}</strong><small style="text-transform:none;">${d1Nov} con novedad</small></div></div>
        <div class="kpi-box" style="border-top-color:#7c3aed;"><small>Entes Adscritos (D2)</small><div><strong>${d2.length}</strong><small style="text-transform:none;">${d2Nov} con novedad</small></div></div>
      </div>

      ${topHall.length
        ? `<div style="margin-top:10px; padding:8px 10px; border-radius:8px; background:var(--superficie-suave); border:1px solid var(--borde); font-size:0.8rem;">
            <strong style="color:var(--primario);">Hallazgos más frecuentes:</strong>
            ${topHall.map(([k, v]) => `<span class="badge badge-NEUTRO" style="margin:2px 4px;">${escaparHtml(k)} (${v})</span>`).join("")}
          </div>`
        : ""}
    </div>

    <div class="cont-salto-pagina" style="margin-top:14px;">
      ${lista.length
        ? lista
            .map((item) => {
              const r = item.ultimo;
              const sev = SEVERIDADES[r.estatus_novedad] || SEVERIDADES.SIN_NOVEDAD;
              const fotos = incluirFotos && Array.isArray(r.fotos) ? r.fotos : [];
              return `
                <div style="border:1px solid var(--borde); border-left:5px solid ${sev.color}; border-radius:9px; padding:10px 12px; margin-bottom:10px; break-inside:avoid;">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <div>
                      <strong>${escaparHtml(r.codigo_obra)} — ${escaparHtml(r.nombre_obra)}</strong>
                      <small style="display:block; color:var(--texto-suave);">${escaparHtml(r.estado_geografico)} · ${escaparHtml(r.ente_o_empresa || "—")} · ${r.origen_dominio === "ENTE_ADSCRITO" ? "Ente Adscrito" : "Contratada"}</small>
                    </div>
                    <div style="text-align:right;">
                      <span class="badge ${sev.badge}">${escaparHtml(sev.label)}</span>
                      ${r.visita_urgente ? `<span class="badge badge-ROJO" style="margin-left:4px;">VISITA URGENTE</span>` : ""}
                      <small style="display:block; color:var(--texto-suave); margin-top:2px;">${fmtFechaHora(r.created_at)}</small>
                    </div>
                  </div>
                  ${(r.hallazgos || []).length ? `<div style="margin-top:5px; font-size:0.79rem; color:#9a3412; font-weight:700;">Hallazgos: ${escaparHtml(r.hallazgos.join(" · "))}</div>` : ""}
                  <div style="margin-top:4px; font-size:0.83rem;">${escaparHtml(r.observacion || "—")}</div>
                  <small style="display:block; margin-top:4px; color:var(--texto-suave);">Contacto: ${escaparHtml(r.reportado_por_nombre)} (${escaparHtml(r.reportado_por_rol)})${r.reportado_por_telefono ? ` · ${escaparHtml(r.reportado_por_telefono)}` : ""}</small>
                  ${fotos.length
                    ? `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:7px;">
                        ${fotos.map((f) => `<img src="${escaparHtml(f.url)}" alt="Evidencia" style="width:150px; height:105px; object-fit:cover; border-radius:6px; border:1px solid var(--borde);" />`).join("")}
                      </div>`
                    : ""}
                </div>
              `;
            })
            .join("")
        : `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">Sin incidencias para el filtro seleccionado.</small></div>`}
    </div>
  `;
}

async function copiarParteWhatsAppIncidencias() {
  const op = obtenerOperativoActual();
  const resumenTodo = construirResumenPorObra(reportesOpCache, op?.frecuencia_horas || 6);
  const lista = obtenerIncidenciasFiltradas();
  const cSin = resumenTodo.filter((x) => x.ultimo.estatus_novedad === "SIN_NOVEDAD").length;
  const cLeve = resumenTodo.filter((x) => x.ultimo.estatus_novedad === "LEVE").length;
  const cMod = resumenTodo.filter((x) => x.ultimo.estatus_novedad === "MODERADO").length;
  const cGrave = resumenTodo.filter((x) => x.ultimo.estatus_novedad === "GRAVE").length;
  const cUrg = resumenTodo.filter((x) => x.ultimo.visita_urgente).length;

  const lineas = [
    `*FUNDACIÓN VENEZUELA RENACE — PARTE EJECUTIVO*`,
    `*Operativo:* ${op ? `${op.codigo} — ${op.titulo}` : "FVR"}`,
    `*Corte:* ${fmtFechaHora(new Date().toISOString())}`,
    `• Total reportadas: *${resumenTodo.length}*`,
    `• 🟢 Sin novedad: ${cSin} | 🟡 Leve: ${cLeve} | 🟠 Moderado: ${cMod} | 🔴 Grave: ${cGrave}`,
    `• 🚨 Visita Técnica Urgente: *${cUrg}*`,
    ``
  ];

  if (lista.length) {
    lineas.push(`*DETALLE DE INCIDENCIAS (${lista.length}):*`);
    for (const item of lista.slice(0, 25)) {
      const r = item.ultimo;
      const ico = r.estatus_novedad === "GRAVE" ? "🔴" : r.estatus_novedad === "MODERADO" ? "🟠" : r.estatus_novedad === "LEVE" ? "🟡" : "🟢";
      lineas.push(
        `${ico} *${r.codigo_obra}* (${r.estado_geografico}) — ${r.nombre_obra}${r.visita_urgente ? " *[URGENTE]*" : ""}\n` +
        `   _${(r.observacion || "Sin detalle").slice(0, 140)}_\n` +
        `   Resp: ${r.reportado_por_nombre}${r.reportado_por_telefono ? ` (${r.reportado_por_telefono})` : ""}`
      );
    }
  }

  const texto = lineas.join("\n");
  try {
    await navigator.clipboard.writeText(texto);
    alert("Parte ejecutivo copiado. Ya puedes pegarlo directamente en WhatsApp.");
  } catch {
    prompt("Copia el parte ejecutivo para WhatsApp:", texto);
  }
}

function exportarCsvIncidencias() {
  const op = obtenerOperativoActual();
  const lista = obtenerIncidenciasFiltradas();
  const cols = ["Codigo", "Dominio", "Obra", "Empresa_Ente", "Estado", "Municipio", "Estatus", "Visita_Urgente", "Hallazgos", "Observacion", "Reportes", "Ultimo_Corte", "Responsable", "Telefono"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = [cols.join(",")];

  for (const item of lista) {
    const r = item.ultimo;
    filas.push(
      [
        r.codigo_obra,
        r.origen_dominio,
        r.nombre_obra,
        r.ente_o_empresa,
        r.estado_geografico,
        r.municipio,
        r.estatus_novedad,
        r.visita_urgente ? "SI" : "NO",
        (r.hallazgos || []).join(" | "),
        r.observacion,
        item.totalReportes,
        fmtFechaHora(r.created_at),
        r.reportado_por_nombre,
        r.reportado_por_telefono
      ]
        .map(esc)
        .join(",")
    );
  }

  const blob = new Blob(["\uFEFF" + filas.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `FVR_Incidencias_${op?.codigo || "Operativo"}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function imprimirIncidenciasPdf() {
  let stPage = document.getElementById("estiloPaginaHorizontalInc");
  if (!stPage) {
    stPage = document.createElement("style");
    stPage.id = "estiloPaginaHorizontalInc";
    stPage.textContent = "@media print { @page { size: letter landscape; margin: 8mm; } }";
    document.head.appendChild(stPage);
  }
  document.body.classList.add("imprimiendo-reporte-incidencias");
  const limpiar = () => {
    document.body.classList.remove("imprimiendo-reporte-incidencias");
    document.getElementById("estiloPaginaHorizontalInc")?.remove();
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  setTimeout(() => {
    window.print();
    setTimeout(limpiar, 1500);
  }, 60);
}

function renderizarTablaOperativos() {
  const tbody = document.getElementById("tbodyOperativosHist");
  if (!tbody) return;
  const gestor = puedeGestionarOperativos();

  if (!operativosCache.length) {
    tbody.innerHTML = `<tr><td colspan="5">No hay operativos registrados aún.</td></tr>`;
    return;
  }

  tbody.innerHTML = operativosCache
    .map((o) => {
      const activo = o.estatus === "ACTIVO";
      return `
        <tr>
          <td><strong>${escaparHtml(o.codigo)}</strong></td>
          <td>
            <strong>${escaparHtml(o.titulo)}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(TIPOS_OPERATIVO[o.tipo_operativo]?.label || o.tipo_operativo)}</small>
          </td>
          <td>Cada ${o.frecuencia_horas} h</td>
          <td style="white-space:nowrap;">
            <span class="badge ${activo ? "badge-VERDE" : "badge-NEUTRO"}">${escaparHtml(o.estatus)}</span>
            <small style="display:block; color:var(--texto-suave);">${fmtFechaHora(o.fecha_inicio)}</small>
          </td>
          <td style="white-space:nowrap;">
            <button type="button" class="secundario btn-op-abrir" data-id="${o.id}" style="padding:4px 8px; font-size:0.75rem;">Abrir</button>
            ${gestor
              ? `<button type="button" class="secundario btn-op-toggle" data-id="${o.id}" data-est="${activo ? "CERRADO" : "ACTIVO"}" style="padding:4px 8px; font-size:0.75rem; margin-left:4px;">${activo ? "Cerrar" : "Reabrir"}</button>`
              : ""}
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-op-abrir").forEach((b) => {
    b.addEventListener("click", async () => {
      operativoSeleccionadoId = Number(b.getAttribute("data-id"));
      const sel = document.getElementById("contSelectOperativo");
      if (sel) sel.value = String(operativoSeleccionadoId);
      await cargarReportesDelOperativoActual();
      cambiarTabCont("tablero");
    });
  });

  tbody.querySelectorAll(".btn-op-toggle").forEach((b) => {
    b.addEventListener("click", async () => {
      const id = Number(b.getAttribute("data-id"));
      const nuevoEst = b.getAttribute("data-est");
      await supabase
        .from("operativos_reporte_fvr")
        .update({
          estatus: nuevoEst,
          fecha_cierre: nuevoEst === "CERRADO" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString()
        })
        .eq("id", id);
      await cargarDatosContingencias();
    });
  });
}

window.FVR_CONTINGENCIAS = {
  abrirIncidencias: async () => {
    const panel = document.getElementById("panelReportesRapidosFVR");
    const btn = document.getElementById("btnToggleReportesRapidos");
    if (!panel || !btn) return;
    if (panel.classList.contains("oculto")) btn.click();
    await cargarDatosContingencias();
    cambiarTabCont("incidencias");
  },
  recargar: cargarDatosContingencias
};

function iniciarModuloContingencias() {
  crearInterfazContingencias();
  window.FVR_PERMISOS?.reaplicar?.();

  window.addEventListener("fvr:datos-cargados", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    if (obtenerAuth().sesion) cargarDatosContingencias();
  });

  // Sincronizar los filtros superiores de obras (visibles arriba) con Reportes Rápidos / Diarios
  document.getElementById("filtroEstado")?.addEventListener("change", (ev) => {
    const panel = document.getElementById("panelReportesRapidosFVR");
    if (!panel || panel.classList.contains("oculto")) return;
    const selContEst = document.getElementById("contFiltroEstado");
    if (selContEst) {
      const val = ev.target.value || "";
      selContEst.value = Array.from(selContEst.options).some((o) => o.value === val) ? val : "";
      renderizarTodoContingencias();
    }
  });

  window.addEventListener("fvr:obra-seleccionada", (ev) => {
    const panel = document.getElementById("panelReportesRapidosFVR");
    if (!panel || panel.classList.contains("oculto")) return;
    const obraSel = ev.detail?.obra || null;
    if (!obraSel) return;
    const selFormObra = document.getElementById("contObraSelect");
    const key = `D1:${obraSel.id}`;
    if (selFormObra && Array.from(selFormObra.options).some((o) => o.value === key)) {
      selFormObra.value = key;
    }
  });

  window.addEventListener("fvr:auth-cambio", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const panel = document.getElementById("panelReportesRapidosFVR");
    if (panel && !panel.classList.contains("oculto") && obtenerAuth().sesion) {
      cargarDatosContingencias();
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloContingencias);
} else {
  iniciarModuloContingencias();
}
