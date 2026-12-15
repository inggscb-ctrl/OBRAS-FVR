// mod-cronograma.js — Módulo 5: Cronograma, Alertas Críticas y Paralizaciones (FVR)
import { supabase } from "./supabase-api.js";

const BUCKET_ALERTAS_MEDIA = "documentos-fvr";
const MAX_MB_VIDEO_ALERTA = 30;
const MAX_MB_DOC_ALERTA = 20;

const DEPARTAMENTOS_ALERTA = {
  GENERAL: "General — Todos los Departamentos",
  DIRECTOR_GENERAL: "Dir. Ejecución de Seguimiento y Control (DG)",
  DIRECTOR_ESTADAL: "Dirección Estadal",
  EJECUCION_OBRAS: "Dir. de Ejecución de Obras / Contrataciones",
  MATERIALES_PROCURA: "Dir. Procura y Logística de Materiales",
  OAC_SOCIAL: "Oficina de Atención al Ciudadano (OAC)",
  INSPECCION: "Gerencia Inspectora",
  CONTRATISTA: "Empresa Contratista"
};

let gpsAlertaActual = { lat: null, lng: null, precision: null };

const TIPOS_INCIDENCIA = {
  PARALIZACION: "Paralización de Obra",
  PATOLOGIA_ESTRUCTURAL: "Riesgo / Patología Estructural",
  ESTUDIOS_PERMISOS: "Estudios Previos / Permisos",
  SERVICIOS_BASICOS: "Servicios Básicos (Agua / Ascensores / Elect.)",
  SUMINISTRO_LOGISTICA: "Suministro de Materiales / Equipos",
  FINANCIERO_ADMIN: "Administrativo / Presupuestario",
  COMUNITARIO_ACCESO: "Vocería / Acceso / Desalojo"
};

const ESTATUS_OBRA_ETIQUETAS = {
  planificada: "Planificada",
  en_ejecucion: "En ejecución",
  paralizada: "Paralizada",
  culminada: "Culminada",
  entregada: "Entregada"
};

let tabActiva = "tablero"; // "tablero" | "alertas" | "editor"
let alertaEditandoId = null;
let listaObrasDb = [];
let listaAlertasDb = [];

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizarFechaIso(valor) {
  if (!valor) return "";
  const txt = String(valor).trim();
  const match = txt.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

function parsearFechaLocal(iso) {
  const limpio = normalizarFechaIso(iso);
  if (!limpio) return null;
  const [y, m, d] = limpio.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatearFechaVisible(iso) {
  const limpio = normalizarFechaIso(iso);
  if (!limpio) return "Por definir";
  const [y, m, d] = limpio.split("-");
  return `${d}/${m}/${y}`;
}

function hoySinHora() {
  const ahora = new Date();
  return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
}

function diasEntre(fechaA, fechaB) {
  if (!fechaA || !fechaB) return null;
  return Math.round((fechaB.getTime() - fechaA.getTime()) / 86400000);
}

function obtenerMapaApp() {
  const mapa = {};
  const estado = window.FVR_APP?.obtenerEstado?.();
  const obrasApp = estado?.todas || estado?.obras || estado?.filtradas || [];
  for (const o of obrasApp) {
    if (o && o.id != null) {
      mapa[String(o.id)] = {
        codigo: o.codigo || `OBR-${o.id}`,
        avanceNum: Number(o.metricas?.avanceNum) || 0,
        avanceTexto: o.metricas?.avanceTexto || "0,00%",
        etiqueta: o.etiqueta || "SIN ETIQUETA",
        etiquetaClase: o.etiquetaClase || "NEUTRO"
      };
    }
  }
  return mapa;
}

function evaluarCronogramaObra(obraDb, avanceNum) {
  const estatus = String(obraDb.estado_obra || "").toLowerCase().trim();
  const fInicio = parsearFechaLocal(obraDb.fecha_inicio);
  const fCulm = parsearFechaLocal(obraDb.fecha_culminacion);
  const hoy = hoySinHora();

  let pctTiempo = null;
  if (fInicio && fCulm && fCulm.getTime() > fInicio.getTime()) {
    const totalDias = diasEntre(fInicio, fCulm);
    const transcurridos = diasEntre(fInicio, hoy);
    const ratio = (transcurridos / totalDias) * 100;
    pctTiempo = Number(Math.min(100, Math.max(0, ratio)).toFixed(1));
  }

  const diasRestantes = fCulm ? diasEntre(hoy, fCulm) : null;
  const brecha = pctTiempo !== null ? Number((avanceNum - pctTiempo).toFixed(1)) : null;

  let estadoPlazo = "EN_PLAZO";
  let textoPlazo = "En plazo";
  let badgeClase = "badge-VERDE";

  if (estatus === "culminada" || estatus === "entregada" || avanceNum >= 100) {
    estadoPlazo = "CULMINADA";
    textoPlazo = estatus === "entregada" ? "Entregada" : "Culminada";
    badgeClase = "badge-BLANCA";
  } else if (estatus === "paralizada") {
    estadoPlazo = "PARALIZADA";
    textoPlazo = "Paralizada";
    badgeClase = "badge-ROJO";
  } else if (!fCulm) {
    estadoPlazo = "SIN_FECHAS";
    textoPlazo = "Sin fecha meta";
    badgeClase = "badge-NEUTRO";
  } else if (diasRestantes < 0) {
    estadoPlazo = "RETRASADA";
    textoPlazo = `Retraso (${Math.abs(diasRestantes)} d)`;
    badgeClase = "badge-ROJO";
  } else if (diasRestantes <= 15) {
    estadoPlazo = "PROXIMA";
    textoPlazo = `Vence en ${diasRestantes} d`;
    badgeClase = "badge-AMARILLO";
  } else {
    estadoPlazo = "EN_PLAZO";
    textoPlazo = `${diasRestantes} d restantes`;
    badgeClase = "badge-VERDE";
  }

  return {
    estatus,
    pctTiempo,
    diasRestantes,
    brecha,
    estadoPlazo,
    textoPlazo,
    badgeClase
  };
}

function inyectarEstilosCronograma() {
  if (document.getElementById("estilosModCronogramaFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModCronogramaFVR";
  style.textContent = `
    #btnToggleCronograma {
      border-bottom: 2.5px solid #f97316 !important;
    }

    .tabs-crono-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 14px 0 12px;
    }

    .tab-crono-btn {
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.84rem;
      font-weight: 700;
      cursor: pointer;
    }

    .tab-crono-btn.activa {
      background: var(--primario, #0f2c59);
      color: #ffffff;
      border-color: var(--primario, #0f2c59);
    }

    .crono-brecha-neg {
      color: #dc2626;
      font-weight: 700;
    }

    .crono-brecha-pos {
      color: #15803d;
      font-weight: 700;
    }
  `;
  document.head.appendChild(style);
}

function crearInterfazCronograma() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleCronograma")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleCronograma";
    btn.textContent = "Cronograma / Alertas";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const seccion = document.getElementById("panelCronogramaAlertas");
      if (!seccion) return;
      seccion.classList.toggle("oculto");
      if (!seccion.classList.contains("oculto")) {
        await cargarDatosCronograma();
      }
    });
  }

  if (!document.getElementById("panelCronogramaAlertas")) {
    const sec = document.createElement("section");
    sec.id = "panelCronogramaAlertas";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #ea580c;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Control de Cronograma, Alertas Técnicas y Paralizaciones</h3>
            <small id="cronoSubtituloObra" style="color:var(--texto-suave);">Seguimiento de plazos, desfases de ejecución y riesgos críticos</small>
          </div>
          <button type="button" id="btnCerrarCronograma" class="secundario">Cerrar</button>
        </div>

        <div id="cronoKpisResumen" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="tabs-crono-fvr">
          <button type="button" id="tabCronoTablero" class="tab-crono-btn activa">Semáforo de Cronograma</button>
          <button type="button" id="tabCronoAlertas" class="tab-crono-btn">Alertas y Paralizaciones</button>
          <button type="button" id="tabCronoEditor" class="tab-crono-btn">Actualizar Fechas / Estatus</button>
        </div>

        <!-- VISTA 1: TABLERO DE CRONOGRAMA -->
        <div id="vistaCronoTablero">
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
            <select id="cronoFiltroPlazo" style="min-width:210px;">
              <option value="TODAS">Todas las obras</option>
              <option value="ALERTA_CRITICA">Con alertas activas</option>
              <option value="PARALIZADA">Paralizadas</option>
              <option value="RETRASADA">Con retraso en plazo</option>
              <option value="PROXIMA">Próximas a vencer (≤ 15 días)</option>
              <option value="DESFASE">Con desfase físico > 15%</option>
              <option value="SIN_FECHAS">Sin fecha meta definida</option>
              <option value="EN_PLAZO">En plazo</option>
              <option value="CULMINADA">Culminadas / Entregadas</option>
            </select>
            <input id="cronoBuscarInput" type="search" placeholder="Filtrar por código, obra o estado..." style="flex:1; min-width:220px;" />
          </div>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Obra</th>
                  <th>Estatus</th>
                  <th>Inicio / Meta</th>
                  <th>Semáforo Plazo</th>
                  <th>Tiempo vs. Avance</th>
                  <th>Alertas</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="cronoTablaListado">
                <tr><td colspan="7">Cargando control de cronograma...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- VISTA 2: BITÁCORA DE ALERTAS Y PARALIZACIONES -->
        <div id="vistaCronoAlertas" class="oculto">
          <form id="formAlertaObra" style="padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
            <strong id="alertaTituloForm" style="display:block; margin-bottom:10px; font-size:0.94rem;">
              Registrar Nueva Alerta Técnica o Paralización
            </strong>

            <div class="grid-2">
              <div style="grid-column: 1 / -1;">
                <label for="alertaObraSelect">Obra Afectada *</label>
                <select id="alertaObraSelect" required style="width:100%;"></select>
              </div>
              <div>
                <label for="alertaTipo">Tipo de Incidencia *</label>
                <select id="alertaTipo" required style="width:100%;">
                  <option value="">— Selecciona tipo de incidencia —</option>
                  <option value="PARALIZACION">Paralización de Obra</option>
                  <option value="PATOLOGIA_ESTRUCTURAL">Riesgo / Patología Estructural</option>
                  <option value="ESTUDIOS_PERMISOS">Estudios Previos / Permisos (Geotecnia, Ensayos)</option>
                  <option value="SERVICIOS_BASICOS">Servicios Básicos (Agua, Ascensores, Electricidad)</option>
                  <option value="SUMINISTRO_LOGISTICA">Suministro de Materiales / Equipos</option>
                  <option value="FINANCIERO_ADMIN">Administrativo / Presupuestario</option>
                  <option value="COMUNITARIO_ACCESO">Vocería / Acceso / Desalojo</option>
                </select>
              </div>
              <div>
                <label for="alertaSeveridad">Nivel de Severidad *</label>
                <select id="alertaSeveridad" required style="width:100%;">
                  <option value="">— Selecciona nivel de severidad —</option>
                  <option value="CRITICA">CRÍTICA (Detiene ejecución o riesgo estructural)</option>
                  <option value="ALTA">ALTA (Afecta ruta crítica o servicios)</option>
                  <option value="MEDIA">MEDIA (Requiere seguimiento preventivo)</option>
                </select>
              </div>
              <div>
                <label for="alertaEstatus">Estatus de la Alerta *</label>
                <select id="alertaEstatus" required style="width:100%;">
                  <option value="">— Selecciona estatus —</option>
                  <option value="ACTIVA">ACTIVA</option>
                  <option value="EN_GESTION">EN GESTIÓN</option>
                  <option value="RESUELTA">RESUELTA</option>
                </select>
              </div>
              <div>
                <label for="alertaDepartamento">Departamento Destinatario *</label>
                <select id="alertaDepartamento" required style="width:100%;">
                  <option value="">— Selecciona departamento destinatario —</option>
                  ${Object.entries(DEPARTAMENTOS_ALERTA).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="alertaResponsable">Responsable de Gestión</label>
                <input id="alertaResponsable" type="text" placeholder="Ej. Gerencia Técnica / Contratista / Hidrocapital" style="width:100%;" />
              </div>
              <div>
                <label for="alertaFechaInicio">Fecha de Detección / Paralización *</label>
                <input id="alertaFechaInicio" type="date" required style="width:100%;" />
              </div>
              <div>
                <label for="alertaFechaEst">Fecha Estimada de Solución</label>
                <input id="alertaFechaEst" type="date" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="alertaTitulo">Título Breve de la Alerta / Motivo *</label>
                <input id="alertaTitulo" type="text" required placeholder="Ej. Apuntalamiento preventivo requerido en Torre 05 previo a demolición" style="width:100%;" />
              </div>
              <div>
                <label for="alertaDescripcion">Descripción Técnica / Patológica</label>
                <textarea id="alertaDescripcion" rows="2" placeholder="Detalla hallazgos, frentes afectados, ensayos pendientes o causa de paralización..." style="width:100%;"></textarea>
              </div>
              <div>
                <label for="alertaMitigacion">Acción de Mitigación / Plan Correctivo</label>
                <textarea id="alertaMitigacion" rows="2" placeholder="Describe medidas de seguridad, gestión técnica o requerimientos para destrabar..." style="width:100%;"></textarea>
              </div>
              <div>
                <label for="alertaAdjuntosInput">Adjuntos Multimedia (Fotos / PDF ≤ ${MAX_MB_DOC_ALERTA} MB)</label>
                <input id="alertaAdjuntosInput" type="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx" style="width:100%;" />
                <label for="alertaUrlDriveInput" style="margin-top:6px;">O Enlace Google Drive (recomendado para videos largos / carpetas)</label>
                <input id="alertaUrlDriveInput" type="url" placeholder="https://drive.google.com/..." style="width:100%;" />
              </div>
              <div style="display:flex; flex-direction:column; justify-content:flex-end;">
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  <button type="button" id="btnGpsAlertaTrans" class="secundario" style="padding:6px 10px; font-size:0.78rem;">Capturar mi GPS actual</button>
                  <small id="txtGpsAlertaTrans" style="color:var(--texto-suave);">Georreferenciación opcional</small>
                </div>
              </div>
            </div>

            <div style="margin-top:10px; display:flex; align-items:center; gap:8px;">
              <input id="alertaSyncParalizada" type="checkbox" style="width:17px; height:17px; cursor:pointer;" />
              <label for="alertaSyncParalizada" style="margin:0; cursor:pointer;">
                Actualizar automáticamente el estatus de esta obra a <strong>PARALIZADA</strong> al guardar
              </label>
            </div>

            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button type="submit" id="btnGuardarAlerta" style="background:#dc2626;">Registrar Alerta</button>
              <button type="button" id="btnCancelarEdicionAlerta" class="secundario oculto">Cancelar Edición</button>
            </div>
          </form>

          <div style="margin-top:14px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            <select id="alertaFiltroAlcance" style="min-width:190px;">
              <option value="TODAS">Todas las obras</option>
              <option value="ACTUAL">Solo obra seleccionada arriba</option>
            </select>
            <select id="alertaFiltroDepto" style="min-width:210px;">
              <option value="">Todos los departamentos</option>
              ${Object.entries(DEPARTAMENTOS_ALERTA).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
            </select>
            <select id="alertaFiltroEstatus" style="min-width:180px;">
              <option value="ABIERTAS">Solo Activas y En Gestión</option>
              <option value="TODAS">Todos los estatus</option>
              <option value="ACTIVA">Solo Activas</option>
              <option value="EN_GESTION">Solo En Gestión</option>
              <option value="RESUELTA">Solo Resueltas</option>
            </select>
          </div>

          <div style="margin-top:12px; overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Obra</th>
                  <th>Severidad / Estatus</th>
                  <th>Tipo e Incidencia</th>
                  <th>Plan Correctivo y Responsable</th>
                  <th>Fechas / Días</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="alertaTablaListado">
                <tr><td colspan="6">Cargando alertas registradas...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- VISTA 3: EDITOR RÁPIDO DE CRONOGRAMA -->
        <div id="vistaCronoEditor" class="oculto">
          <form id="formEditorCronograma" style="padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
            <strong style="display:block; margin-bottom:10px; font-size:0.94rem;">
              Actualizar Fechas de Cronograma y Estatus Operativo
            </strong>

            <div class="grid-2">
              <div style="grid-column: 1 / -1;">
                <label for="edCronoObraSelect">Obra a Actualizar *</label>
                <select id="edCronoObraSelect" required style="width:100%;"></select>
              </div>
              <div>
                <label for="edCronoEstatus">Estatus Operativo *</label>
                <select id="edCronoEstatus" style="width:100%;">
                  <option value="">Sin definir</option>
                  <option value="planificada">Planificada</option>
                  <option value="en_ejecucion">En ejecución</option>
                  <option value="paralizada">Paralizada</option>
                  <option value="culminada">Culminada</option>
                  <option value="entregada">Entregada</option>
                </select>
              </div>
              <div>
                <label for="edCronoInicio">Fecha de Inicio</label>
                <input id="edCronoInicio" type="date" style="width:100%;" />
              </div>
              <div>
                <label for="edCronoCulminacion">Fecha Estimada de Culminación</label>
                <input id="edCronoCulminacion" type="date" style="width:100%;" />
              </div>
              <div>
                <label for="edCronoEntrega">Fecha Real de Entrega</label>
                <input id="edCronoEntrega" type="date" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="edCronoNota">Observaciones de Cronograma / Hitos Clave</label>
                <textarea id="edCronoNota" rows="2" placeholder="Ej. Prórroga aprobada por lluvias, entrega parcial Torre 1 programada..." style="width:100%;"></textarea>
              </div>
            </div>

            <div id="edCronoResumenVisual" class="kpis-fila" style="margin-top:12px;"></div>

            <div style="margin-top:12px;">
              <button type="submit" id="btnGuardarCronograma">Guardar Cambios de Cronograma</button>
            </div>
          </form>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarCronograma").addEventListener("click", () => {
      sec.classList.add("oculto");
      limpiarFormularioAlerta();
    });

    document.getElementById("tabCronoTablero").addEventListener("click", () => cambiarTabCrono("tablero"));
    document.getElementById("tabCronoAlertas").addEventListener("click", () => cambiarTabCrono("alertas"));
    document.getElementById("tabCronoEditor").addEventListener("click", () => cambiarTabCrono("editor"));

    document.getElementById("cronoFiltroPlazo").addEventListener("change", renderizarTableroCronograma);
    document.getElementById("cronoBuscarInput").addEventListener("input", renderizarTableroCronograma);

    document.getElementById("alertaFiltroAlcance").addEventListener("change", renderizarTablaAlertas);
    document.getElementById("alertaFiltroDepto")?.addEventListener("change", renderizarTablaAlertas);
    document.getElementById("alertaFiltroEstatus").addEventListener("change", renderizarTablaAlertas);

    document.getElementById("btnGpsAlertaTrans")?.addEventListener("click", () => {
      const txt = document.getElementById("txtGpsAlertaTrans");
      if (!navigator.geolocation) {
        if (txt) txt.textContent = "GPS no disponible en este navegador.";
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          gpsAlertaActual = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            precision: Math.round(pos.coords.accuracy || 0)
          };
          if (txt) txt.textContent = `GPS listo: ${gpsAlertaActual.lat.toFixed(5)}, ${gpsAlertaActual.lng.toFixed(5)} (±${gpsAlertaActual.precision} m)`;
        },
        () => {
          if (txt) txt.textContent = "No se pudo obtener ubicación GPS.";
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

    document.getElementById("alertaTipo").addEventListener("change", (e) => {
      const chk = document.getElementById("alertaSyncParalizada");
      if (chk && alertaEditandoId === null) {
        chk.checked = e.target.value === "PARALIZACION";
      }
    });

    document.getElementById("btnCancelarEdicionAlerta").addEventListener("click", limpiarFormularioAlerta);
    document.getElementById("formAlertaObra").addEventListener("submit", guardarAlertaFormulario);

    document.getElementById("edCronoObraSelect").addEventListener("change", () => {
      const val = document.getElementById("edCronoObraSelect").value;
      cargarObraEnEditor(val ? Number(val) : null);
    });
    ["edCronoEstatus", "edCronoInicio", "edCronoCulminacion"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", pintarResumenEditorVisual);
    });
    document.getElementById("formEditorCronograma").addEventListener("submit", guardarCronogramaEditor);
  }
}

function cambiarTabCrono(nuevaTab) {
  tabActiva = nuevaTab;
  document.getElementById("tabCronoTablero")?.classList.toggle("activa", tabActiva === "tablero");
  document.getElementById("tabCronoAlertas")?.classList.toggle("activa", tabActiva === "alertas");
  document.getElementById("tabCronoEditor")?.classList.toggle("activa", tabActiva === "editor");

  document.getElementById("vistaCronoTablero")?.classList.toggle("oculto", tabActiva !== "tablero");
  document.getElementById("vistaCronoAlertas")?.classList.toggle("oculto", tabActiva !== "alertas");
  document.getElementById("vistaCronoEditor")?.classList.toggle("oculto", tabActiva !== "editor");
}

function limpiarFormularioAlerta() {
  alertaEditandoId = null;
  const form = document.getElementById("formAlertaObra");
  form?.reset();
  const hoyIso = new Date().toISOString().slice(0, 10);
  const fInicio = document.getElementById("alertaFechaInicio");
  if (fInicio) fInicio.value = hoyIso;

  const sel = document.getElementById("alertaObraSelect");
  if (sel) sel.value = "";
  const selDep = document.getElementById("alertaDepartamento");
  if (selDep) selDep.value = "";
  gpsAlertaActual = { lat: null, lng: null, precision: null };
  const txtGps = document.getElementById("txtGpsAlertaTrans");
  if (txtGps) txtGps.textContent = "Georreferenciación opcional";

  const chk = document.getElementById("alertaSyncParalizada");
  if (chk) chk.checked = document.getElementById("alertaTipo")?.value === "PARALIZACION";

  document.getElementById("alertaTituloForm").textContent = "Registrar Nueva Alerta Técnica o Paralización";
  document.getElementById("btnGuardarAlerta").textContent = "Registrar Alerta";
  document.getElementById("btnCancelarEdicionAlerta").classList.add("oculto");
}

function poblarSelectoresObras() {
  const mapaApp = obtenerMapaApp();
  const opciones =
    `<option value="">— Selecciona una obra (${listaObrasDb.length} disponibles) —</option>` +
    listaObrasDb
      .map((o) => {
        const cod = mapaApp[String(o.id)]?.codigo || (o.nro_seguimiento ? `SEG-${String(o.nro_seguimiento).padStart(3, "0")}` : `OBR-${o.id}`);
        return `<option value="${escaparHtml(o.id)}">${escaparHtml(cod)} — ${escaparHtml(o.estado_geografico || "—")} — ${escaparHtml((o.nombre || "").slice(0, 75))}</option>`;
      })
      .join("");

  const selAlerta = document.getElementById("alertaObraSelect");
  const selEditor = document.getElementById("edCronoObraSelect");

  if (selAlerta) {
    const prev = selAlerta.value;
    selAlerta.innerHTML = opciones;
    selAlerta.value =
      prev && Array.from(selAlerta.options).some((o) => o.value === prev) ? prev : "";
  }

  if (selEditor) {
    const prev = selEditor.value;
    selEditor.innerHTML = opciones;
    selEditor.value =
      prev && Array.from(selEditor.options).some((o) => o.value === prev) ? prev : "";
    cargarObraEnEditor(selEditor.value ? Number(selEditor.value) : null);
  }
}

function cargarObraEnEditor(obraId) {
  const obra = obraId ? listaObrasDb.find((o) => Number(o.id) === Number(obraId)) : null;
  if (!obra) {
    const sel = document.getElementById("edCronoObraSelect");
    if (sel) sel.value = "";
    document.getElementById("edCronoEstatus").value = "";
    document.getElementById("edCronoInicio").value = "";
    document.getElementById("edCronoCulminacion").value = "";
    document.getElementById("edCronoEntrega").value = "";
    document.getElementById("edCronoNota").value = "";
    const box = document.getElementById("edCronoResumenVisual");
    if (box) box.innerHTML = "";
    return;
  }

  const sel = document.getElementById("edCronoObraSelect");
  if (sel) sel.value = String(obra.id);

  document.getElementById("edCronoEstatus").value = String(obra.estado_obra || "").toLowerCase().trim();
  document.getElementById("edCronoInicio").value = normalizarFechaIso(obra.fecha_inicio);
  document.getElementById("edCronoCulminacion").value = normalizarFechaIso(obra.fecha_culminacion);
  document.getElementById("edCronoEntrega").value = normalizarFechaIso(obra.fecha_entrega);
  document.getElementById("edCronoNota").value = obra.cronograma_nota || "";

  pintarResumenEditorVisual();
}

function pintarResumenEditorVisual() {
  const box = document.getElementById("edCronoResumenVisual");
  const obraId = Number(document.getElementById("edCronoObraSelect")?.value);
  if (!box || !obraId) return;

  const mapaApp = obtenerMapaApp();
  const av = mapaApp[String(obraId)]?.avanceNum || 0;
  const obraSimulada = {
    estado_obra: document.getElementById("edCronoEstatus")?.value || "",
    fecha_inicio: document.getElementById("edCronoInicio")?.value || null,
    fecha_culminacion: document.getElementById("edCronoCulminacion")?.value || null
  };
  const ev = evaluarCronogramaObra(obraSimulada, av);
  const tiempoTxt = ev.pctTiempo !== null ? `${ev.pctTiempo.toFixed(1).replace(".", ",")}%` : "N/A";
  const brechaTxt = ev.brecha !== null ? `${ev.brecha > 0 ? "+" : ""}${ev.brecha.toFixed(1).replace(".", ",")}%` : "N/A";

  box.innerHTML = `
    <div class="kpi-box"><small>Estado de Plazo</small><div><span class="badge ${ev.badgeClase}">${escaparHtml(ev.textoPlazo)}</span></div></div>
    <div class="kpi-box"><small>Tiempo Transcurrido</small><div><strong>${tiempoTxt}</strong></div></div>
    <div class="kpi-box"><small>Avance Físico Actual</small><div><strong>${av.toFixed(2).replace(".", ",")}%</strong></div></div>
    <div class="kpi-box"><small>Brecha (Avance vs. Tiempo)</small><div><strong class="${ev.brecha !== null && ev.brecha < -15 ? "crono-brecha-neg" : "crono-brecha-pos"}">${brechaTxt}</strong></div></div>
  `;
}

function actualizarSubtituloCrono() {
  const sub = document.getElementById("cronoSubtituloObra");
  if (!sub) return;
  const nObras = listaObrasDb.length;
  sub.textContent = nObras > 0
    ? `Seguimiento de plazos, desfases de ejecución y riesgos críticos (${nObras} obra${nObras === 1 ? "" : "s"} en alcance)`
    : "Seguimiento de plazos, desfases de ejecución y riesgos críticos";
}

function pintarKpisCronograma() {
  const box = document.getElementById("cronoKpisResumen");
  if (!box) return;

  const mapaApp = obtenerMapaApp();
  let paralizadas = 0;
  let retrasadas = 0;
  let proximas = 0;
  let sinFechas = 0;
  let enPlazo = 0;
  let culminadas = 0;

  for (const o of listaObrasDb) {
    const av = mapaApp[String(o.id)]?.avanceNum || 0;
    const ev = evaluarCronogramaObra(o, av);
    if (ev.estadoPlazo === "PARALIZADA") paralizadas++;
    else if (ev.estadoPlazo === "RETRASADA") retrasadas++;
    else if (ev.estadoPlazo === "PROXIMA") proximas++;
    else if (ev.estadoPlazo === "SIN_FECHAS") sinFechas++;
    else if (ev.estadoPlazo === "CULMINADA") culminadas++;
    else enPlazo++;
  }

  const alertasAbiertas = listaAlertasDb.filter((a) => a.estatus !== "RESUELTA");
  const alertasCriticas = alertasAbiertas.filter((a) => a.severidad === "CRITICA");

  box.innerHTML = `
    <div class="kpi-box" style="${paralizadas > 0 ? "border-top-color:#dc2626;" : ""}">
      <small>Obras Paralizadas</small>
      <div><strong style="${paralizadas > 0 ? "color:#dc2626;" : ""}">${paralizadas}</strong></div>
    </div>
    <div class="kpi-box" style="${retrasadas > 0 ? "border-top-color:#dc2626;" : ""}">
      <small>Obras con Retraso</small>
      <div><strong style="${retrasadas > 0 ? "color:#dc2626;" : ""}">${retrasadas}</strong></div>
    </div>
    <div class="kpi-box" style="${proximas > 0 ? "border-top-color:#d97706;" : ""}">
      <small>Vencen en ≤ 15 días</small>
      <div><strong>${proximas}</strong></div>
    </div>
    <div class="kpi-box" style="${alertasAbiertas.length > 0 ? "border-top-color:#ea580c;" : ""}">
      <small>Alertas Activas (Críticas)</small>
      <div><strong>${alertasAbiertas.length} (${alertasCriticas.length})</strong></div>
    </div>
    <div class="kpi-box">
      <small>En Plazo / Culminadas</small>
      <div><strong style="color:#15803d;">${enPlazo} / ${culminadas}</strong></div>
    </div>
    <div class="kpi-box">
      <small>Sin Fecha Meta</small>
      <div><strong>${sinFechas}</strong></div>
    </div>
  `;

  document.getElementById("tabCronoAlertas").textContent = `Alertas y Paralizaciones (${alertasAbiertas.length} activas)`;
}

function renderizarTableroCronograma() {
  const tbody = document.getElementById("cronoTablaListado");
  if (!tbody) return;

  const filtro = document.getElementById("cronoFiltroPlazo")?.value || "TODAS";
  const q = (document.getElementById("cronoBuscarInput")?.value || "").toLowerCase().trim();
  const mapaApp = obtenerMapaApp();

  const alertasPorObra = {};
  for (const a of listaAlertasDb) {
    if (a.estatus === "RESUELTA") continue;
    const k = String(a.obra_id);
    (alertasPorObra[k] = alertasPorObra[k] || []).push(a);
  }

  const filas = listaObrasDb
    .map((o) => {
      const info = mapaApp[String(o.id)] || {
        codigo: o.nro_seguimiento ? `SEG-${String(o.nro_seguimiento).padStart(3, "0")}` : `OBR-${o.id}`,
        avanceNum: 0,
        avanceTexto: "0,00%"
      };
      const ev = evaluarCronogramaObra(o, info.avanceNum);
      const alertasActivas = alertasPorObra[String(o.id)] || [];
      return { o, info, ev, alertasActivas };
    })
    .filter(({ o, info, ev, alertasActivas }) => {
      if (filtro === "ALERTA_CRITICA" && alertasActivas.length === 0) return false;
      else if (filtro === "DESFASE" && !(ev.brecha !== null && ev.brecha < -15 && ev.estadoPlazo !== "CULMINADA")) return false;
      else if (
        ["PARALIZADA", "RETRASADA", "PROXIMA", "SIN_FECHAS", "EN_PLAZO", "CULMINADA"].includes(filtro) &&
        ev.estadoPlazo !== filtro
      ) {
        return false;
      }

      if (q) {
        const blob = `${info.codigo} ${o.nombre || ""} ${o.estado_geografico || ""} ${o.estado_obra || ""}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const peso = { PARALIZADA: 1, RETRASADA: 2, PROXIMA: 3, EN_PLAZO: 4, SIN_FECHAS: 5, CULMINADA: 6 };
      const diffAlertas = (b.alertasActivas.length > 0 ? 1 : 0) - (a.alertasActivas.length > 0 ? 1 : 0);
      if (diffAlertas !== 0) return diffAlertas;
      return (peso[a.ev.estadoPlazo] || 9) - (peso[b.ev.estadoPlazo] || 9);
    });

  if (!filas.length) {
    tbody.innerHTML = `<tr><td colspan="7">No hay obras que coincidan con este criterio de cronograma.</td></tr>`;
    return;
  }

  tbody.innerHTML = filas
    .map(({ o, info, ev, alertasActivas }) => {
      const estatusLabel = ESTATUS_OBRA_ETIQUETAS[ev.estatus] || (o.estado_obra || "Sin definir");
      const tiempoTxt = ev.pctTiempo !== null ? `${ev.pctTiempo.toFixed(0)}% t` : "—";
      const brechaHtml =
        ev.brecha !== null && ev.estadoPlazo !== "CULMINADA"
          ? `<small class="${ev.brecha < -15 ? "crono-brecha-neg" : "crono-brecha-pos"}" style="display:block;">Brecha: ${ev.brecha > 0 ? "+" : ""}${ev.brecha.toFixed(1).replace(".", ",")}%</small>`
          : "";

      const alertaBadge = alertasActivas.length
        ? `<span class="badge badge-ROJO">${alertasActivas.length} activa${alertasActivas.length > 1 ? "s" : ""}</span>`
        : `<small style="color:var(--texto-suave);">Sin alertas</small>`;

      return `
        <tr>
          <td>
            <small style="color:var(--texto-suave); display:block;">${escaparHtml(info.codigo)} · ${escaparHtml(o.estado_geografico || "—")}</small>
            <strong>${escaparHtml((o.nombre || "Sin nombre").slice(0, 72))}</strong>
          </td>
          <td style="white-space:nowrap;">${escaparHtml(estatusLabel)}</td>
          <td style="white-space:nowrap; font-size:0.8rem;">
            <div>Inic: ${escaparHtml(formatearFechaVisible(o.fecha_inicio))}</div>
            <div>Meta: <strong>${escaparHtml(formatearFechaVisible(o.fecha_culminacion))}</strong></div>
          </td>
          <td style="white-space:nowrap;">
            <span class="badge ${ev.badgeClase}">${escaparHtml(ev.textoPlazo)}</span>
          </td>
          <td style="white-space:nowrap;">
            <div>${tiempoTxt} / <strong>${escaparHtml(info.avanceTexto)}</strong></div>
            ${brechaHtml}
          </td>
          <td style="white-space:nowrap;">${alertaBadge}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="secundario btn-ir-editor-crono" data-id="${escaparHtml(o.id)}" style="padding:4px 8px; font-size:0.76rem;">Fechas</button>
            <button type="button" class="secundario btn-ir-alerta-obra" data-id="${escaparHtml(o.id)}" style="padding:4px 8px; font-size:0.76rem; color:#dc2626;">+ Alerta</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-ir-editor-crono").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      cargarObraEnEditor(id);
      cambiarTabCrono("editor");
    });
  });

  tbody.querySelectorAll(".btn-ir-alerta-obra").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      limpiarFormularioAlerta();
      const sel = document.getElementById("alertaObraSelect");
      if (sel) sel.value = String(id);
      cambiarTabCrono("alertas");
      document.getElementById("alertaTitulo")?.focus();
    });
  });
}

function renderizarTablaAlertas() {
  const tbody = document.getElementById("alertaTablaListado");
  if (!tbody) return;

  const selAlcance = document.getElementById("alertaFiltroAlcance");
  const obraActual = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const barraOculta = document.body.classList.contains("ocultar-barra-filtros");
  const mostrarFiltroObraSup = Boolean(!barraOculta && obraActual);
  if (selAlcance) {
    selAlcance.classList.toggle("oculto", !mostrarFiltroObraSup);
    if (!mostrarFiltroObraSup) selAlcance.value = "TODAS";
  }

  const alcance = mostrarFiltroObraSup ? (selAlcance?.value || "TODAS") : "TODAS";
  const fDepto = document.getElementById("alertaFiltroDepto")?.value || "";
  const fEstatus = document.getElementById("alertaFiltroEstatus")?.value || "ABIERTAS";
  const mapaApp = obtenerMapaApp();
  const obrasById = Object.fromEntries(listaObrasDb.map((o) => [String(o.id), o]));
  const hoy = hoySinHora();

  const filtradas = listaAlertasDb.filter((a) => {
    if (alcance === "ACTUAL" && obraActual && Number(a.obra_id) !== Number(obraActual.id)) return false;
    if (fDepto && (a.departamento_destino || "GENERAL") !== fDepto) return false;
    if (fEstatus === "ABIERTAS" && a.estatus === "RESUELTA") return false;
    else if (["ACTIVA", "EN_GESTION", "RESUELTA"].includes(fEstatus) && a.estatus !== fEstatus) return false;
    return true;
  });

  if (!filtradas.length) {
    tbody.innerHTML = `<tr><td colspan="6">No hay alertas ni paralizaciones registradas con este filtro.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtradas
    .map((a) => {
      const obra = obrasById[String(a.obra_id)];
      const info = mapaApp[String(a.obra_id)];
      const cod = info?.codigo || (obra?.nro_seguimiento ? `SEG-${String(obra.nro_seguimiento).padStart(3, "0")}` : `OBR-${a.obra_id}`);
      const nombreObra = obra?.nombre || "Obra no encontrada";

      const sevClase = a.severidad === "CRITICA" ? "badge-ROJO" : a.severidad === "ALTA" ? "badge-AMARILLO" : "badge-NEUTRO";
      const estClase = a.estatus === "RESUELTA" ? "badge-VERDE" : a.estatus === "EN_GESTION" ? "badge-AMARILLO" : "badge-ROJO";
      const tipoLabel = TIPOS_INCIDENCIA[a.tipo_incidencia] || a.tipo_incidencia;

      const fIni = parsearFechaLocal(a.fecha_inicio);
      const fFin = a.estatus === "RESUELTA" && a.fecha_resolucion ? parsearFechaLocal(a.fecha_resolucion) : hoy;
      const diasTrans = fIni && fFin ? Math.max(0, diasEntre(fIni, fFin)) : 0;

      return `
        <tr>
          <td>
            <small style="color:var(--texto-suave); display:block;">${escaparHtml(cod)}</small>
            <strong>${escaparHtml(nombreObra.slice(0, 52))}</strong>
          </td>
          <td style="white-space:nowrap;">
            <div><span class="badge ${sevClase}">${escaparHtml(a.severidad)}</span></div>
            <div style="margin-top:4px;"><span class="badge ${estClase}">${escaparHtml(a.estatus.replace("_", " "))}</span></div>
          </td>
          <td>
            <small style="color:var(--texto-suave); font-weight:700; display:block;">${escaparHtml(tipoLabel)} · Para: ${escaparHtml(DEPARTAMENTOS_ALERTA[a.departamento_destino || "GENERAL"] || a.departamento_destino || "General")}</small>
            <strong>${escaparHtml(a.titulo)}</strong>
            ${a.descripcion_tecnica ? `<small style="display:block; color:var(--texto-suave); margin-top:2px;">${escaparHtml(a.descripcion_tecnica)}</small>` : ""}
            ${a.latitud && a.longitud ? `<div style="margin-top:3px;"><a href="https://maps.google.com/?q=${a.latitud},${a.longitud}" target="_blank" rel="noopener" style="font-size:0.74rem;">📍 GPS ${Number(a.latitud).toFixed(4)}, ${Number(a.longitud).toFixed(4)}${a.precision_gps ? ` (±${Math.round(a.precision_gps)}m)` : ""}</a></div>` : ""}
            ${Array.isArray(a.adjuntos_multimedia) && a.adjuntos_multimedia.length ? `<div style="margin-top:4px; display:flex; gap:6px; flex-wrap:wrap;">${a.adjuntos_multimedia.map((m) => `<a href="${escaparHtml(m.url)}" target="_blank" rel="noopener" style="font-size:0.73rem; padding:2px 6px; border:1px solid var(--borde); border-radius:5px; text-decoration:none;">${String(m.tipo || "").startsWith("video/") ? "🎬" : String(m.tipo || "").startsWith("image/") ? "🖼" : "📎"} ${escaparHtml((m.nombre || "Archivo").slice(0, 24))}</a>`).join("")}</div>` : ""}
            ${a.url_drive ? `<div style="margin-top:3px;"><a href="${escaparHtml(a.url_drive)}" target="_blank" rel="noopener" style="font-size:0.74rem; font-weight:700;">📁 Ver Video / Carpeta en Google Drive</a></div>` : ""}
          </td>
          <td style="font-size:0.82rem;">
            <div>${escaparHtml(a.accion_mitigacion || "Sin acción registrada.")}</div>
            ${a.responsable ? `<small style="display:block; margin-top:3px; color:var(--texto-suave);"><strong>Resp.:</strong> ${escaparHtml(a.responsable)}</small>` : ""}
            ${a.emisor_nombre ? `<small style="display:block; margin-top:2px; color:var(--texto-suave);">Emitió: ${escaparHtml(a.emisor_nombre)}</small>` : ""}
          </td>
          <td style="white-space:nowrap; font-size:0.8rem;">
            <div>Inic: ${escaparHtml(formatearFechaVisible(a.fecha_inicio))}</div>
            ${a.fecha_estimada_solucion ? `<div>Est.: ${escaparHtml(formatearFechaVisible(a.fecha_estimada_solucion))}</div>` : ""}
            <div><strong>${diasTrans} d ${a.estatus === "RESUELTA" ? "en resolver" : "activa"}</strong></div>
          </td>
          <td style="white-space:nowrap;">
            ${a.estatus !== "RESUELTA" ? `<button type="button" class="btn-resolver-alerta" data-id="${escaparHtml(a.id)}" style="padding:4px 8px; font-size:0.76rem; background:#15803d;">Resolver</button>` : ""}
            <button type="button" class="secundario btn-editar-alerta" data-id="${escaparHtml(a.id)}" style="padding:4px 8px; font-size:0.76rem;">Editar</button>
            <button type="button" class="secundario btn-borrar-alerta" data-id="${escaparHtml(a.id)}" style="padding:4px 8px; font-size:0.76rem; color:#dc2626;">Borrar</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-resolver-alerta").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = listaAlertasDb.find((x) => Number(x.id) === id);
      if (!item) return;

      const hoyIso = new Date().toISOString().slice(0, 10);
      const { error } = await supabase
        .from("obras_alertas_paralizaciones")
        .update({ estatus: "RESUELTA", fecha_resolucion: hoyIso })
        .eq("id", id);

      if (error) {
        alert("No se pudo marcar como resuelta: " + error.message);
        return;
      }

      const obra = obrasById[String(item.obra_id)];
      if (obra && String(obra.estado_obra || "").toLowerCase() === "paralizada") {
        if (confirm("La alerta fue resuelta. ¿Deseas reactivar el estatus de esta obra a EN EJECUCIÓN?")) {
          await supabase.from("obras").update({ estado_obra: "en_ejecucion" }).eq("id", Number(item.obra_id));
        }
      }

      await cargarDatosCronograma();
      await window.FVR_APP.recargarDatos();
    });
  });

  tbody.querySelectorAll(".btn-editar-alerta").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = listaAlertasDb.find((x) => Number(x.id) === id);
      if (!item) return;

      alertaEditandoId = id;
      document.getElementById("alertaObraSelect").value = String(item.obra_id);
      document.getElementById("alertaTipo").value = item.tipo_incidencia || "PARALIZACION";
      document.getElementById("alertaSeveridad").value = item.severidad || "ALTA";
      document.getElementById("alertaEstatus").value = item.estatus || "ACTIVA";
      const selDepEd = document.getElementById("alertaDepartamento");
      if (selDepEd) selDepEd.value = item.departamento_destino || "GENERAL";
      document.getElementById("alertaResponsable").value = item.responsable || "";
      gpsAlertaActual = { lat: item.latitud ?? null, lng: item.longitud ?? null, precision: item.precision_gps ?? null };
      const txtGpsEd = document.getElementById("txtGpsAlertaTrans");
      if (txtGpsEd) {
        txtGpsEd.textContent = gpsAlertaActual.lat && gpsAlertaActual.lng
          ? `GPS guardado: ${Number(gpsAlertaActual.lat).toFixed(5)}, ${Number(gpsAlertaActual.lng).toFixed(5)}`
          : "Georreferenciación opcional";
      }
      document.getElementById("alertaFechaInicio").value = normalizarFechaIso(item.fecha_inicio);
      document.getElementById("alertaFechaEst").value = normalizarFechaIso(item.fecha_estimada_solucion);
      document.getElementById("alertaTitulo").value = item.titulo || "";
      document.getElementById("alertaDescripcion").value = item.descripcion_tecnica || "";
      document.getElementById("alertaMitigacion").value = item.accion_mitigacion || "";
      document.getElementById("alertaSyncParalizada").checked = false;

      document.getElementById("alertaTituloForm").textContent = `Editando Alerta #${item.id}`;
      document.getElementById("btnGuardarAlerta").textContent = "Actualizar Alerta";
      document.getElementById("btnCancelarEdicionAlerta").classList.remove("oculto");
      document.getElementById("formAlertaObra").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });

  tbody.querySelectorAll(".btn-borrar-alerta").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (!confirm("¿Seguro que deseas eliminar este registro de alerta?")) return;
      const { error } = await supabase.from("obras_alertas_paralizaciones").delete().eq("id", id);
      if (error) {
        alert("No se pudo eliminar: " + error.message);
        return;
      }
      await cargarDatosCronograma();
    });
  });
}

async function cargarDatosCronograma() {
  actualizarSubtituloCrono();
  const [
    { data: obras, error: errO },
    { data: alertas, error: errA }
  ] = await Promise.all([
    supabase
      .from("obras")
      .select("id, nro_seguimiento, nombre, estado_geografico, estado_obra, fecha_inicio, fecha_culminacion, fecha_entrega, cronograma_nota")
      .order("nro_seguimiento", { ascending: true, nullsFirst: false }),
    supabase
      .from("obras_alertas_paralizaciones")
      .select("*")
      .order("created_at", { ascending: false })
  ]);

  if (errO || errA) {
    const msg = errO?.message || errA?.message || "Error consultando Supabase";
    const tbody = document.getElementById("cronoTablaListado");
    if (tbody) tbody.innerHTML = `<tr><td colspan="7">Error al cargar cronograma/alertas: ${escaparHtml(msg)}</td></tr>`;
    return;
  }

  const autorizadasApp = window.FVR_APP?.obtenerEstado?.()?.todas || [];
  const idsAutorizados = new Set(autorizadasApp.map((o) => String(o.id)));
  listaObrasDb = (obras || []).filter((o) => idsAutorizados.has(String(o.id)));
  listaAlertasDb = (alertas || []).filter((a) => idsAutorizados.has(String(a.obra_id)));

  poblarSelectoresObras();
  if (alertaEditandoId === null) {
    const fInicio = document.getElementById("alertaFechaInicio");
    if (fInicio && !fInicio.value) fInicio.value = new Date().toISOString().slice(0, 10);
    const chk = document.getElementById("alertaSyncParalizada");
    if (chk) chk.checked = document.getElementById("alertaTipo")?.value === "PARALIZACION";
  }

  actualizarSubtituloCrono();
  pintarKpisCronograma();
  renderizarTableroCronograma();
  renderizarTablaAlertas();
}

async function guardarAlertaFormulario(e) {
  e.preventDefault();
  const obraVal = String(document.getElementById("alertaObraSelect").value || "").trim();
  const obraId = obraVal ? Number(obraVal) : 0;
  const tipoInc = document.getElementById("alertaTipo").value;
  const sevInc = document.getElementById("alertaSeveridad").value;
  const estatus = document.getElementById("alertaEstatus").value;
  const deptoDest = document.getElementById("alertaDepartamento")?.value || "";
  const syncParalizada = Boolean(document.getElementById("alertaSyncParalizada")?.checked);

  if (!obraId) {
    alert("Selecciona la obra afectada.");
    document.getElementById("alertaObraSelect")?.focus();
    return;
  }
  if (!tipoInc || !sevInc || !estatus || !deptoDest) {
    alert("Selecciona tipo de incidencia, severidad, estatus y departamento destinatario.");
    return;
  }

  const btnGuardar = document.getElementById("btnGuardarAlerta");
  if (btnGuardar) btnGuardar.disabled = true;

  try {
    const auth = window.FVR_AUTH || {};
    const archivos = Array.from(document.getElementById("alertaAdjuntosInput")?.files || []);
    const existentes = alertaEditandoId !== null
      ? (listaAlertasDb.find((x) => Number(x.id) === alertaEditandoId)?.adjuntos_multimedia || [])
      : [];
    const adjuntos = Array.isArray(existentes) ? [...existentes] : [];

    for (const file of archivos) {
      const esVideo = String(file.type || "").startsWith("video/");
      const maxMb = esVideo ? MAX_MB_VIDEO_ALERTA : MAX_MB_DOC_ALERTA;
      if (file.size > maxMb * 1024 * 1024) {
        throw new Error(`El archivo "${file.name}" supera el límite de ${maxMb} MB.`);
      }
      const limpio = String(file.name || "adjunto").replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `alertas/obra_${obraId}/${Date.now()}_${limpio}`;
      const { error: errUp } = await supabase.storage.from(BUCKET_ALERTAS_MEDIA).upload(path, file, { upsert: false });
      if (errUp) throw new Error(`Error subiendo "${file.name}": ${errUp.message}`);
      const { data: pub } = supabase.storage.from(BUCKET_ALERTAS_MEDIA).getPublicUrl(path);
      adjuntos.push({ nombre: file.name, url: pub?.publicUrl || "", tipo: file.type || "", bytes: file.size || 0 });
    }

    const payloadBase = {
      obra_id: obraId,
      tipo_incidencia: tipoInc,
      severidad: sevInc,
      estatus,
      titulo: document.getElementById("alertaTitulo").value.trim(),
      descripcion_tecnica: document.getElementById("alertaDescripcion").value.trim() || null,
      accion_mitigacion: document.getElementById("alertaMitigacion").value.trim() || null,
      responsable: document.getElementById("alertaResponsable").value.trim() || null,
      fecha_inicio: document.getElementById("alertaFechaInicio").value || new Date().toISOString().slice(0, 10),
      fecha_estimada_solucion: document.getElementById("alertaFechaEst").value || null,
      fecha_resolucion: estatus === "RESUELTA" ? new Date().toISOString().slice(0, 10) : null
    };

    const payloadCompleto = {
      ...payloadBase,
      departamento_destino: deptoDest,
      emisor_id: auth.sesion?.user?.id || null,
      emisor_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo || null,
      emisor_rol: auth.rolEfectivo || null,
      latitud: gpsAlertaActual.lat,
      longitud: gpsAlertaActual.lng,
      precision_gps: gpsAlertaActual.precision,
      adjuntos_multimedia: adjuntos,
      url_drive: document.getElementById("alertaUrlDriveInput")?.value.trim() || null
    };

    const ejecutar = async (obj) =>
      alertaEditandoId !== null
        ? supabase.from("obras_alertas_paralizaciones").update(obj).eq("id", alertaEditandoId)
        : supabase.from("obras_alertas_paralizaciones").insert([obj]);

    let { error: errorOp } = await ejecutar(payloadCompleto);
    // Compatibilidad si aún no se ejecutó sql-bloque5-oac-alertas.sql
    if (errorOp && /(departamento_destino|adjuntos_multimedia|precision_gps|emisor_|url_drive)/i.test(errorOp.message || "")) {
      const retry = await ejecutar(payloadBase);
      errorOp = retry.error;
    }

    if (errorOp) {
      throw new Error("Error al guardar la alerta: " + errorOp.message);
    }
  } catch (err) {
    alert(err.message || "Error al guardar la alerta.");
    if (btnGuardar) btnGuardar.disabled = false;
    return;
  } finally {
    if (btnGuardar) btnGuardar.disabled = false;
  }

  if (syncParalizada && estatus !== "RESUELTA") {
    await supabase.from("obras").update({ estado_obra: "paralizada" }).eq("id", obraId);
  }

  alert(alertaEditandoId !== null ? "Alerta actualizada correctamente." : "Alerta registrada exitosamente.");
  limpiarFormularioAlerta();
  await cargarDatosCronograma();
  await window.FVR_APP.recargarDatos();
}

async function guardarCronogramaEditor(e) {
  e.preventDefault();
  const obraVal = String(document.getElementById("edCronoObraSelect").value || "").trim();
  const obraId = obraVal ? Number(obraVal) : 0;
  if (!obraId) {
    alert("Selecciona primero la obra a actualizar.");
    document.getElementById("edCronoObraSelect")?.focus();
    return;
  }

  const payload = {
    estado_obra: document.getElementById("edCronoEstatus").value || null,
    fecha_inicio: document.getElementById("edCronoInicio").value || null,
    fecha_culminacion: document.getElementById("edCronoCulminacion").value || null,
    fecha_entrega: document.getElementById("edCronoEntrega").value || null,
    cronograma_nota: document.getElementById("edCronoNota").value.trim() || null
  };

  const { error } = await supabase.from("obras").update(payload).eq("id", obraId);
  if (error) {
    alert("Error al actualizar el cronograma: " + error.message);
    return;
  }

  alert("Cronograma y estatus de obra actualizados.");
  await window.FVR_APP.recargarDatos();
  await cargarDatosCronograma();
}

inyectarEstilosCronograma();
crearInterfazCronograma();

window.addEventListener("fvr:obra-seleccionada", () => {
  const seccion = document.getElementById("panelCronogramaAlertas");
  if (seccion && !seccion.classList.contains("oculto")) {
    actualizarSubtituloCrono();
    if (document.getElementById("alertaFiltroAlcance")?.value === "ACTUAL") {
      renderizarTablaAlertas();
    }
  }
});

window.addEventListener("fvr:auth-cambio", () => {
  const seccion = document.getElementById("panelCronogramaAlertas");
  if (seccion && !seccion.classList.contains("oculto")) {
    cargarDatosCronograma();
  }
});
