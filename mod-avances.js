// mod-avances.js — Bloque 2 (Pulido): Avances Semanales, Protección % Decreciente, Validación de Plazos y 3 Fechas
import { supabase } from "./supabase-api.js";

const TIPO_LABELS = {
  SEMANAL: "Semanal Ordinario",
  SIGNIFICATIVO: "Avance Significativo / Novedad",
  ESPECIAL: "Respuesta a Reporte Especial"
};

const NIVEL_LABELS = {
  PENDIENTE: "Sin validar",
  INSPECCION: "Inspección",
  DIRECTOR_ESTADAL: "Director Estadal",
  DIRECTOR_GENERAL: "Director General (Suprema)",
  SUPER_ADMIN: "Super Admin",
  HISTORICO: "Histórico previo"
};

let tabActiva = "grafica";
let avancesObraCache = [];
let solicitudesObraCache = [];
let pendientesGlobalCache = [];
let obrasMapaCache = {};
let gpsAvance = { lat: null, lng: null };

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
      estadoEfectivo: "TODOS",
      contratistaEfectivoId: null,
      inspectoraEfectivaId: null,
      esSuperAdmin: false,
      puedeEditarObraActual: false
    }
  );
}

function obtenerSemanaISO(fechaStr) {
  const d = fechaStr ? new Date(`${fechaStr}T12:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const copia = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dia = copia.getUTCDay() || 7;
  copia.setUTCDate(copia.getUTCDate() + 4 - dia);
  const inicioAnio = new Date(Date.UTC(copia.getUTCFullYear(), 0, 1));
  const sem = Math.ceil(((copia - inicioAnio) / 86400000 + 1) / 7);
  return `${copia.getUTCFullYear()}-W${String(sem).padStart(2, "0")}`;
}

function formatearFechaCorta(iso) {
  if (!iso || iso === "Por definir" || iso === "—") return "Por definir";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

function normalizarFechaInput(iso) {
  if (!iso) return "";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

function obtenerDatetimeLocalActual() {
  const d = new Date(Date.now() + 60000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function estaSolicitudVencida(s) {
  if (!s || s.estatus !== "PENDIENTE" || !s.fecha_limite) return false;
  const lim = new Date(s.fecha_limite).getTime();
  return !Number.isNaN(lim) && lim < Date.now();
}

function formatearPct(num) {
  const n = Number(num) || 0;
  return `${n.toFixed(2).replace(".", ",")}%`;
}

function puedeCargarEnObra(auth, obra) {
  if (!obra) return false;
  if (auth.rolEfectivo === "SUPER_ADMIN") return true;
  if (auth.rolEfectivo === "CONTRATISTA") {
    return Boolean(auth.contratistaEfectivoId && Number(obra.actores?.contratistaId) === Number(auth.contratistaEfectivoId));
  }
  return false;
}

function puedeSolicitarEspecial(auth, obra) {
  if (!obra) return false;
  if (["SUPER_ADMIN", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR"].includes(auth.rolEfectivo)) return true;
  if (auth.rolEfectivo === "INSPECCION") {
    return Boolean(auth.inspectoraEfectivaId && Number(obra.actores?.inspectoraId) === Number(auth.inspectoraEfectivaId));
  }
  return false;
}

function construirUrlWhatsAppAvance(obra, motivoExtra = "") {
  const auth = obtenerAuth();
  const remitente = auth.perfil?.nombre_completo || auth.rolEfectivo || "Seguimiento y Control FVR";
  const telRaw = (obra?.actores?.residenteTelefono && obra.actores.residenteTelefono !== "—")
    ? obra.actores.residenteTelefono
    : "";
  let tel = String(telRaw).replace(/\D/g, "");
  if (tel.startsWith("0")) tel = "58" + tel.slice(1);
  else if (tel && !tel.startsWith("58") && tel.length === 10) tel = "58" + tel;

  const contratista = obra?.actores?.contratista || "Empresa Contratista";
  const insp = obra?.actores?.inspectora && obra.actores.inspectora !== "—" ? ` (${obra.actores.inspectora})` : "";
  const msg =
    `Hola ${contratista}, les escribe ${remitente} desde el Sistema de Control de Obras FVR.

` +
    `Solicitamos cargar la *actualización del avance de la obra*:
` +
    `• Obra: *${obra?.codigo || ""} — ${obra?.nombre || ""}*
` +
    `• Estado: ${obra?.ubicacion?.estado || ""}
` +
    (motivoExtra ? `• Requerimiento: ${motivoExtra}
` : "") +
    `
Recuerden que el corte cargado en la plataforma debe quedar *validado por la Gerencia de Inspección${insp}*. Gracias.`;

  return tel
    ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

function puedeValidarAvance(auth, obra, avance) {
  if (!obra || !avance) return { ok: false, razon: "" };
  const rol = auth.rolEfectivo;
  if (rol === "SUPER_ADMIN" || rol === "DIRECTOR_GENERAL") {
    return { ok: true, nivel: rol };
  }
  if (avance.val_dg_estado) {
    return { ok: false, razon: "Dictamen firme de Dirección General" };
  }
  if (rol === "INSPECCION") {
    const enInsp = Boolean(auth.inspectoraEfectivaId && Number(obra.actores?.inspectoraId) === Number(auth.inspectoraEfectivaId));
    return enInsp ? { ok: true, nivel: "INSPECCION" } : { ok: false, razon: "Obra de otra inspectora" };
  }
  return { ok: false, razon: "" };
}

function inyectarEstilosAvances() {
  if (document.getElementById("estilosModAvancesFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModAvancesFVR";
  style.textContent = `
    #btnToggleReporte {
      display: none !important;
    }

    #btnToggleAvancesSemanales {
      border-bottom: 2.5px solid #22c55e !important;
      font-weight: 700 !important;
    }

    .badge-delta-fvr {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-top: 6px;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.74rem;
      font-weight: 700;
    }

    .delta-pos { background: rgba(34, 197, 94, 0.22); color: #bbf7d0; border: 1px solid rgba(74, 222, 128, 0.5); }
    .delta-cero { background: rgba(250, 204, 21, 0.22); color: #fef08a; border: 1px solid rgba(250, 204, 21, 0.5); }
    .delta-neg { background: rgba(239, 68, 68, 0.28); color: #fecaca; border: 1px solid rgba(248, 113, 113, 0.55); }
    .delta-neutro { background: rgba(255, 255, 255, 0.14); color: #e2e8f0; border: 1px solid rgba(255, 255, 255, 0.25); }

    .tira-tres-fechas {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin-top: 10px;
    }

    .caja-fecha-hito {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 9px;
      padding: 8px 10px;
      font-size: 0.79rem;
    }

    .caja-fecha-hito small {
      display: block;
      font-size: 0.68rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      color: var(--texto-suave, #475569);
    }

    .caja-fecha-hito strong {
      font-size: 0.92rem;
      color: var(--texto, #0f172a);
    }

    .banner-reporte-especial {
      width: calc(100% - 24px);
      max-width: 1356px;
      margin: 10px auto 0;
      padding: 10px 14px;
      background: #fef2f2;
      border: 1px solid #fca5a5;
      border-left: 5px solid #dc2626;
      border-radius: 9px;
      color: #991b1b;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 0.84rem;
    }

    .badge-vencida-fvr {
      background: #b91c1c;
      color: #ffffff;
      border: 1px solid #7f1d1d;
    }

    .tabs-avances-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin: 14px 0 12px;
    }

    .tab-av-btn {
      padding: 7px 13px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.83rem;
      font-weight: 700;
      cursor: pointer;
    }

    .tab-av-btn.activa {
      background: var(--primario, #0f2c59);
      color: #ffffff;
      border-color: var(--primario, #0f2c59);
    }

    .grafica-svg-wrap {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 10px;
      padding: 12px;
      overflow-x: auto;
    }

    .cadena-validacion-pills {
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 0.74rem;
    }

    @media (max-width: 720px) {
      .tira-tres-fechas {
        grid-template-columns: 1fr;
      }
    }

    @media print {
      .banner-reporte-especial,
      #panelAvancesSemanales {
        display: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function crearInterfazAvances() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleAvancesSemanales")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleAvancesSemanales";
    btn.textContent = "Avances y Validación";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelAvancesSemanales");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosBloque2();
      }
    });
  }

  const ejAvance = document.getElementById("ejAvance");
  if (ejAvance && !document.getElementById("ejDeltaSemanal")) {
    const divDelta = document.createElement("div");
    divDelta.id = "ejDeltaSemanal";
    ejAvance.insertAdjacentElement("afterend", divDelta);
  }

  const ejImpacto = document.getElementById("ejSeccionImpacto");
  if (ejImpacto && !document.getElementById("ejTiraTresFechas")) {
    const tira = document.createElement("div");
    tira.id = "ejTiraTresFechas";
    tira.className = "tira-tres-fechas";
    ejImpacto.insertAdjacentElement("beforebegin", tira);
  }

  if (!document.getElementById("bannerReporteEspecialObra")) {
    const banner = document.createElement("div");
    banner.id = "bannerReporteEspecialObra";
    banner.className = "banner-reporte-especial oculto";
    const barraFiltros = document.querySelector(".controles-barra");
    if (barraFiltros && barraFiltros.parentNode) {
      barraFiltros.parentNode.insertBefore(banner, barraFiltros.nextSibling);
    }
  }

  if (!document.getElementById("panelAvancesSemanales")) {
    const sec = document.createElement("section");
    sec.id = "panelAvancesSemanales";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #16a34a;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Avances Semanales, Gráfica Histórica, Validación Jerárquica y 3 Fechas</h3>
            <small id="avSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnAvSolicitarWhatsApp" class="oculto" style="background:#16a34a;">📲 Solicitar Avance (WhatsApp)</button>
            <button type="button" id="btnRapidoPedirEspecial" class="oculto" style="background:#dc2626;">Solicitar Reporte Especial</button>
            <button type="button" id="btnCerrarPanelAvances" class="secundario">Cerrar</button>
          </div>
        </div>

        <div id="avKpisResumen" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="tabs-avances-fvr">
          <button type="button" id="tabAvGrafica" class="tab-av-btn activa">Medidor y Gráfica Histórica</button>
          <button type="button" id="tabAvComponentes" class="tab-av-btn" style="border-color:#0f2c59;">Frentes por Edificio / Ficha</button>
          <button type="button" id="tabAvCargar" class="tab-av-btn">Cargar Avance Semanal</button>
          <button type="button" id="tabAvValidar" class="tab-av-btn">Validación Jerárquica</button>
          <button type="button" id="tabAvEspeciales" class="tab-av-btn">Reportes Especiales</button>
          <button type="button" id="tabAvFechas" class="tab-av-btn">Las 3 Fechas de Obra</button>
        </div>

        <!-- TAB 1: MEDIDOR Y GRÁFICA HISTÓRICA -->
        <div id="vistaAvGrafica">
          <div id="avAlertaDiscrepancia" class="oculto" style="margin-bottom:10px; padding:9px 12px; border-radius:8px; background:#fef9c3; border:1px solid #fde047; color:#854d0e; font-size:0.83rem;"></div>
          <div class="grafica-svg-wrap" id="contenedorGraficaAvance">
            <small style="color:var(--texto-suave);">Selecciona primero una obra en el menú superior para ver su curva histórica.</small>
          </div>
          <div style="margin-top:14px; overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Semana / Fecha</th>
                  <th>Tipo</th>
                  <th>% Reportado</th>
                  <th>Δ vs. Ant.</th>
                  <th>Dictamen Oficial</th>
                  <th>Cadena (Insp. / Estadal / DG)</th>
                  <th>Descripción Técnica</th>
                </tr>
              </thead>
              <tbody id="tbodyHistorialAvancesObra">
                <tr><td colspan="7">Selecciona primero una obra en el menú superior.</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 1B: FRENTES DE TRABAJO POR EDIFICIO INDIVIDUAL + GENERAR FICHA -->
        <div id="vistaAvComponentes" class="oculto">
          <div id="vistaAvComponentesCont">Cargando edificios y frentes de trabajo...</div>
        </div>

        <!-- TAB 2: CARGAR AVANCE SEMANAL -->
        <div id="vistaAvCargar" class="oculto">
          <div id="avAvisoNoCarga" class="oculto" style="padding:12px; border-radius:8px; background:#f1f5f9; color:#475569; font-size:0.86rem;"></div>
          <form id="formAvanceSemanal" style="padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
            <strong style="display:block; margin-bottom:10px; font-size:0.93rem;">Registrar Corte de Avance Físico</strong>
            <div class="grid-2">
              <div>
                <label for="avTipoReporte">Motivo / Tipo de Reporte *</label>
                <select id="avTipoReporte" required style="width:100%;">
                  <option value="">— Selecciona motivo / tipo de reporte —</option>
                  <option value="SEMANAL">Semanal Ordinario (Corte de la semana)</option>
                  <option value="SIGNIFICATIVO">Avance Significativo / Novedad Relevante</option>
                  <option value="ESPECIAL">Respuesta a Solicitud Especial</option>
                </select>
              </div>
              <div>
                <label for="avFechaCorte">Fecha del Corte *</label>
                <input id="avFechaCorte" type="date" required style="width:100%;" />
              </div>
              <div id="wrapAvSolicitudVinc" class="oculto" style="grid-column: 1 / -1;">
                <label for="avSolicitudSelect">Solicitud Especial que Responde</label>
                <select id="avSolicitudSelect" style="width:100%;">
                  <option value="">— Selecciona la solicitud pendiente —</option>
                </select>
              </div>
              <div>
                <label for="avPorcentajeInput">% Avance Físico Acumulado Propuesto (0 a 100) *</label>
                <input id="avPorcentajeInput" type="number" min="0" max="100" step="0.01" required placeholder="Ej. 48.50" style="width:100%;" />
                <small id="avHintUltimoValidado" style="display:block; margin-top:3px; color:var(--texto-suave);"></small>
              </div>
              <div>
                <label for="avFrentesCantInput">Cantidad de Frentes de Trabajo *</label>
                <input id="avFrentesCantInput" type="number" min="0" step="1" required placeholder="Ej. 12" style="width:100%;" />
              </div>
              <div>
                <label for="avPersonalInput">Total de Trabajadores en Obra *</label>
                <input id="avPersonalInput" type="number" min="0" step="1" required placeholder="Ej. 145" style="width:100%;" />
              </div>
              <div>
                <label for="avTrabComunidadInput">Trabajadores de la Comunidad *</label>
                <input id="avTrabComunidadInput" type="number" min="0" step="1" required placeholder="Ej. 20" style="width:100%;" />
              </div>
              <div>
                <label for="avComponenteSelect">Componente Principal (opcional)</label>
                <select id="avComponenteSelect" style="width:100%;">
                  <option value="">General / Toda la obra</option>
                </select>
              </div>
              <div>
                <label for="avFechaProyectadaProp">Actualizar Fecha Proyectada de Culminación (opcional)</label>
                <input id="avFechaProyectadaProp" type="date" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="avActividadesInput">Actividades en Ejecución / Ejecutadas (una por línea — alimenta la Ficha de Entrega) *</label>
                <textarea id="avActividadesInput" rows="4" required placeholder="Ej.&#10;Repicado de frisos&#10;Demolición de paredes&#10;Reparación de tuberías de aguas blancas y servidas&#10;Colocación de manto asfáltico en techos" style="width:100%;"></textarea>
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="avDescripcionInput">Justificación Técnica / Observaciones del Corte</label>
                <textarea id="avDescripcionInput" rows="2" placeholder="Observaciones técnicas del corte semanal o soporte del porcentaje reportado..." style="width:100%;"></textarea>
              </div>
            </div>

            <div style="margin-top:10px; display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <button type="button" id="btnGpsAvanceSem" class="secundario">Capturar GPS Actual</button>
              <small id="txtGpsAvanceSem" style="color:var(--texto-suave);"></small>
            </div>

            <div style="margin-top:12px; display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
              <button type="submit" id="btnEnviarAvanceSem" style="background:#15803d;">Enviar Reporte a Validación</button>
              <small style="color:var(--texto-suave);">El reporte ingresará como <strong>PENDIENTE</strong> y actualizará la cifra oficial al ser validado.</small>
            </div>
          </form>
        </div>

        <!-- TAB 3: BANDEJA DE VALIDACIÓN JERÁRQUICA -->
        <div id="vistaAvValidar" class="oculto">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <select id="valFiltroAlcance" style="min-width:200px;">
                <option value="OBRA">Solo obra seleccionada arriba</option>
                <option value="TODAS">Todas las obras permitidas</option>
              </select>
              <select id="valFiltroEstado" style="min-width:190px;">
                <option value="PENDIENTE_O_VALIDABLE">Pendientes / Por ratificar</option>
                <option value="PENDIENTE">Solo Pendientes</option>
                <option value="VALIDADO">Solo Validados</option>
                <option value="REFUTADO">Solo Refutados</option>
                <option value="TODOS">Todos los reportes</option>
              </select>
            </div>
            <small style="color:var(--texto-suave);">
              Jerarquía oficial: <strong>Inspección → Director General (prevalece)</strong>.
            </small>
          </div>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Obra / Semana</th>
                  <th>% Propuesto</th>
                  <th>Descripción y Autor</th>
                  <th>Estado y Cadena de Validación</th>
                  <th>Acción de Validación / Refutación</th>
                </tr>
              </thead>
              <tbody id="tbodyBandejaValidacion">
                <tr><td colspan="5">Cargando bandeja de validación...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 4: SOLICITUDES DE REPORTES ESPECIALES -->
        <div id="vistaAvEspeciales" class="oculto">
          <form id="formSolicitudEspecial" class="oculto" style="padding:14px; border:1px solid #fca5a5; border-radius:10px; background:#fef2f2; margin-bottom:14px;">
            <strong style="display:block; margin-bottom:8px; color:#991b1b;">Solicitar Reporte Especial Extraordinario para esta Obra</strong>
            <div class="grid-2">
              <div>
                <label for="solEspPrioridad">Prioridad *</label>
                <select id="solEspPrioridad" required style="width:100%;">
                  <option value="">— Selecciona prioridad —</option>
                  <option value="URGENTE">URGENTE (Atención inmediata)</option>
                  <option value="ALTA">ALTA (Requerimiento directivo)</option>
                  <option value="NORMAL">NORMAL</option>
                </select>
              </div>
              <div>
                <label for="solEspLimite">Fecha / Hora Límite de Entrega (debe ser posterior a la hora actual)</label>
                <input id="solEspLimite" type="datetime-local" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="solEspMotivo">Requerimiento / Qué debe informar la Empresa e Inspección *</label>
                <textarea id="solEspMotivo" rows="2" required placeholder="Ej. Corte extraordinario de impermeabilización y fotografía de fachada Torre 2 antes de las 4:00 PM." style="width:100%;"></textarea>
              </div>
            </div>
            <div style="margin-top:10px;">
              <button type="submit" style="background:#dc2626;">Emitir Solicitud Especial</button>
            </div>
          </form>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Fecha Solicitud</th>
                  <th>Prioridad / Estatus</th>
                  <th>Solicitado Por</th>
                  <th>Requerimiento</th>
                  <th>Límite</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodySolicitudesEspeciales">
                <tr><td colspan="6">Sin solicitudes especiales registradas para esta obra.</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 5: LAS 3 FECHAS DIFERENCIADAS -->
        <div id="vistaAvFechas" class="oculto">
          <div class="grid-2" style="gap:14px;">
            <div class="kpi-box" style="border-top-color:#0f2c59;">
              <small>1. Fecha de Culminación Contractual</small>
              <div style="margin:6px 0;"><strong id="f3ContractualTxt" style="font-size:1.1rem;">Por definir</strong></div>
              <small style="text-transform:none; font-weight:500;">Fijada por Contrato / Adendum (Unidad o Directora de Contrataciones).</small>
              <div id="ctrlFechaContractual" class="oculto" style="margin-top:10px; display:flex; gap:6px; align-items:center;">
                <input id="inpFechaContractual" type="date" style="flex:1;" />
                <button type="button" id="btnGuardarFContractual" style="padding:7px 10px;">Guardar</button>
              </div>
            </div>

            <div class="kpi-box" style="border-top-color:#0d9488;">
              <small>2. Fecha Proyectada de Culminación</small>
              <div style="margin:6px 0;">
                <strong id="f3ProyectadaTxt" style="font-size:1.1rem;">Por definir</strong>
                <span id="f3ProyectadaBadge" class="badge badge-NEUTRO" style="margin-left:6px;">Sin validar</span>
              </div>
              <small style="text-transform:none; font-weight:500;">Propuesta por Contratista según ritmo real y validada por Inspección.</small>
              <div id="ctrlFechaProyectada" class="oculto" style="margin-top:10px; display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                <input id="inpFechaProyectada" type="date" style="flex:1;" />
                <button type="button" id="btnGuardarFProyectada" style="padding:7px 10px; background:#0d9488;">Proponer</button>
                <button type="button" id="btnValidarFProyectada" class="oculto" style="padding:7px 10px; background:#15803d;">Validar Fecha</button>
              </div>
            </div>

            <div class="kpi-box" style="grid-column: 1 / -1; border-top-color:#d4a017;">
              <small>3. Fecha de Entrega Institucional (Dirección General)</small>
              <div style="margin:6px 0;">
                <strong id="f3EntregaTxt" style="font-size:1.18rem; color:var(--primario);">Por definir</strong>
                <small id="f3EntregaAutor" style="display:inline; margin-left:8px; text-transform:none;"></small>
              </div>
              <small style="text-transform:none; font-weight:500;">Hito estratégico independiente de la fecha contractual y proyectada (fijada por Director General o Super Admin).</small>
              <div id="ctrlFechaEntrega" class="oculto" style="margin-top:10px; display:flex; gap:8px; align-items:center; max-width:440px;">
                <input id="inpFechaEntrega" type="date" style="flex:1;" />
                <button type="button" id="btnGuardarFEntrega" style="padding:8px 14px; background:#b45309;">Programar Fecha de Entrega</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarPanelAvances").addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("btnAvSolicitarWhatsApp")?.addEventListener("click", () => {
      const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
      if (!obra) {
        alert("Selecciona primero una obra en el menú superior.");
        return;
      }
      const url = construirUrlWhatsAppAvance(obra);
      window.open(url, "_blank", "noopener");
    });

    document.getElementById("btnRapidoPedirEspecial").addEventListener("click", () => {
      cambiarTabAvances("especiales");
      const inpLim = document.getElementById("solEspLimite");
      if (inpLim) inpLim.min = obtenerDatetimeLocalActual();
      document.getElementById("solEspMotivo")?.focus();
    });

    document.getElementById("tabAvGrafica").addEventListener("click", () => cambiarTabAvances("grafica"));
    document.getElementById("tabAvComponentes")?.addEventListener("click", () => {
      cambiarTabAvances("componentes");
      window.FVR_FICHA_MAESTRA?.renderizarCargadorComponentes?.("vistaAvComponentesCont");
    });
    document.getElementById("tabAvCargar").addEventListener("click", () => cambiarTabAvances("cargar"));
    document.getElementById("tabAvValidar").addEventListener("click", () => cambiarTabAvances("validar"));
    document.getElementById("tabAvEspeciales").addEventListener("click", () => {
      cambiarTabAvances("especiales");
      const inpLim = document.getElementById("solEspLimite");
      if (inpLim) inpLim.min = obtenerDatetimeLocalActual();
    });
    document.getElementById("tabAvFechas").addEventListener("click", () => cambiarTabAvances("fechas"));

    document.getElementById("avTipoReporte").addEventListener("change", (e) => {
      document.getElementById("wrapAvSolicitudVinc")?.classList.toggle("oculto", e.target.value !== "ESPECIAL");
    });

    document.getElementById("btnGpsAvanceSem").addEventListener("click", () => {
      const txt = document.getElementById("txtGpsAvanceSem");
      if (!navigator.geolocation) {
        if (txt) txt.textContent = "GPS no disponible en este navegador.";
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          gpsAvance = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (txt) txt.textContent = `GPS capturado: ${gpsAvance.lat.toFixed(5)}, ${gpsAvance.lng.toFixed(5)}`;
        },
        () => {
          if (txt) txt.textContent = "No se pudo obtener ubicación GPS.";
        }
      );
    });

    document.getElementById("formAvanceSemanal").addEventListener("submit", guardarAvanceSemanal);
    document.getElementById("valFiltroAlcance").addEventListener("change", renderizarBandejaValidacion);
    document.getElementById("valFiltroEstado").addEventListener("change", renderizarBandejaValidacion);
    document.getElementById("formSolicitudEspecial").addEventListener("submit", crearSolicitudEspecial);

    document.getElementById("btnGuardarFContractual").addEventListener("click", () => guardarFechaHito("contractual"));
    document.getElementById("btnGuardarFProyectada").addEventListener("click", () => guardarFechaHito("proyectada"));
    document.getElementById("btnValidarFProyectada").addEventListener("click", () => guardarFechaHito("validar_proyectada"));
    document.getElementById("btnGuardarFEntrega").addEventListener("click", () => guardarFechaHito("entrega"));
  }
}

function cambiarTabAvances(tab) {
  tabActiva = tab;
  const mapa = {
    grafica: ["tabAvGrafica", "vistaAvGrafica"],
    componentes: ["tabAvComponentes", "vistaAvComponentes"],
    cargar: ["tabAvCargar", "vistaAvCargar"],
    validar: ["tabAvValidar", "vistaAvValidar"],
    especiales: ["tabAvEspeciales", "vistaAvEspeciales"],
    fechas: ["tabAvFechas", "vistaAvFechas"]
  };
  Object.entries(mapa).forEach(([k, [btnId, vistaId]]) => {
    document.getElementById(btnId)?.classList.toggle("activa", k === tab);
    document.getElementById(vistaId)?.classList.toggle("oculto", k !== tab);
  });
}

function pintarIndicadoresEnFichas() {
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const deltaBox = document.getElementById("ejDeltaSemanal");
  const tiraFechas = document.getElementById("ejTiraTresFechas");
  const tecFechas = document.getElementById("tecFechas");

  if (!obra) {
    if (deltaBox) deltaBox.innerHTML = "";
    if (tiraFechas) tiraFechas.innerHTML = "";
    return;
  }

  if (deltaBox) {
    const d = obra.metricas?.deltaSemanal;
    const pend = obra.metricas?.pendientesValidacion || 0;
    let htmlDelta = "";
    if (d !== null && d !== undefined) {
      const cls = d > 0 ? "delta-pos" : d === 0 ? "delta-cero" : "delta-neg";
      const signo = d > 0 ? "+" : "";
      htmlDelta = `<span class="badge-delta-fvr ${cls}">${signo}${d.toFixed(2).replace(".", ",")}% vs. sem. ant.</span>`;
    } else {
      htmlDelta = `<span class="badge-delta-fvr delta-neutro">Sin corte previo</span>`;
    }
    if (pend > 0) {
      htmlDelta += `<div style="margin-top:4px; font-size:0.72rem; color:#fde047;">${pend} reporte(s) pendiente(s) por validar</div>`;
    }
    deltaBox.innerHTML = htmlDelta;
  }

  if (tiraFechas) {
    const c = obra.cronograma || {};
    const auth = obtenerAuth();
    const puedeFijarEntrega = ["SUPER_ADMIN", "DIRECTOR_GENERAL"].includes(auth.rolEfectivo);
    tiraFechas.innerHTML = `
      <div class="caja-fecha-hito">
        <small>Culminación Contractual</small>
        <strong>${escaparHtml(formatearFechaCorta(c.culminacion))}</strong>
      </div>
      <div class="caja-fecha-hito">
        <small>Proyectada ${c.proyectadaValidada ? "(Validada)" : "(Estimada)"}</small>
        <strong>${escaparHtml(formatearFechaCorta(c.proyectada))}</strong>
      </div>
      <div class="caja-fecha-hito" style="border-left:3px solid var(--acento);">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
          <small>Entrega Institucional</small>
          ${puedeFijarEntrega ? `<button type="button" id="btnFijarEntregaRapido" class="secundario" style="padding:2px 6px; font-size:0.68rem;">Fijar</button>` : ""}
        </div>
        <strong>${escaparHtml(formatearFechaCorta(c.entrega))}</strong>
      </div>
    `;
    document.getElementById("btnFijarEntregaRapido")?.addEventListener("click", async () => {
      const panel = document.getElementById("panelAvancesSemanales");
      if (panel) {
        panel.classList.remove("oculto");
        await cargarDatosBloque2();
        cambiarTabAvances("fechas");
        document.getElementById("inpFechaEntrega")?.focus();
      }
    });
  }

  if (tecFechas) {
    const c = obra.cronograma || {};
    tecFechas.textContent = `Inicio: ${formatearFechaCorta(c.inicio)} | Contractual: ${formatearFechaCorta(c.culminacion)} | Proyectada: ${formatearFechaCorta(c.proyectada)} | Entrega Inst.: ${formatearFechaCorta(c.entrega)}`;
  }
}

async function verificarBannerSolicitudesEspeciales() {
  const banner = document.getElementById("bannerReporteEspecialObra");
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!banner || !obra) {
    banner?.classList.add("oculto");
    return;
  }

  const { data } = await supabase
    .from("obras_solicitudes_reporte")
    .select("*")
    .eq("obra_id", Number(obra.id))
    .eq("estatus", "PENDIENTE")
    .order("created_at", { ascending: false });

  const pendientes = data || [];
  if (!pendientes.length) {
    banner.classList.add("oculto");
    return;
  }

  const ult = pendientes[0];
  const vencida = estaSolicitudVencida(ult);
  const auth = obtenerAuth();
  const puedeResponder = puedeCargarEnObra(auth, obra);

  banner.innerHTML = `
    <div>
      <strong>REPORTE ESPECIAL SOLICITADO (${escaparHtml(ult.prioridad)}):</strong>
      ${vencida ? `<span class="badge badge-vencida-fvr" style="margin:0 6px;">VENCIDA</span>` : ""}
      ${escaparHtml(ult.motivo)}
      <small style="display:block; opacity:0.9; margin-top:2px;">
        Requerido por ${escaparHtml(ult.solicitado_por_nombre)} (${escaparHtml(ult.solicitado_por_rol)})${ult.fecha_limite ? ` · Límite: ${new Date(ult.fecha_limite).toLocaleString("es-VE")}` : ""}
      </small>
    </div>
    ${puedeResponder ? `<button type="button" id="btnResponderEspDesdeBanner" style="background:#dc2626; padding:6px 12px;">Cargar Reporte Especial</button>` : ""}
  `;
  banner.classList.remove("oculto");

  document.getElementById("btnResponderEspDesdeBanner")?.addEventListener("click", async () => {
    const panel = document.getElementById("panelAvancesSemanales");
    if (!panel) return;
    panel.classList.remove("oculto");
    await cargarDatosBloque2();
    cambiarTabAvances("cargar");
    const selTipo = document.getElementById("avTipoReporte");
    if (selTipo) {
      selTipo.value = "ESPECIAL";
      selTipo.dispatchEvent(new Event("change"));
    }
    const selSol = document.getElementById("avSolicitudSelect");
    if (selSol) selSol.value = String(ult.id);
  });
}

function renderizarGraficaHistoricaSVG(obra, avances) {
  const wrap = document.getElementById("contenedorGraficaAvance");
  if (!wrap) return;

  const validados = [...avances]
    .filter((a) => String(a.validacion || "").toLowerCase() === "validado")
    .sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")) || (Number(a.id) - Number(b.id)));

  if (!validados.length) {
    wrap.innerHTML = `<div style="padding:18px; text-align:center; color:var(--texto-suave);">Aún no hay cortes semanales validados para graficar la curva histórica de esta obra.</div>`;
    return;
  }

  const puntos = validados.slice(-14);
  const W = 820;
  const H = 255;
  const padL = 52;
  const padR = 26;
  const padT = 24;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xPos = (idx) => (puntos.length === 1 ? padL + plotW / 2 : padL + (idx / (puntos.length - 1)) * plotW);
  const yPos = (pct) => padT + plotH - (Math.min(100, Math.max(0, Number(pct) || 0)) / 100) * plotH;

  const fIn = normalizarFechaInput(obra.cronograma?.inicio);
  const fCul = normalizarFechaInput(obra.cronograma?.culminacion);
  let lineaTiempoSvg = "";
  if (fIn && fCul) {
    const t0 = new Date(`${fIn}T00:00:00`).getTime();
    const t1 = new Date(`${fCul}T00:00:00`).getTime();
    if (t1 > t0) {
      const coordsT = puntos
        .map((p, idx) => {
          const tp = new Date(`${String(p.fecha).slice(0, 10)}T00:00:00`).getTime();
          const pctT = Math.min(100, Math.max(0, ((tp - t0) / (t1 - t0)) * 100));
          return `${xPos(idx).toFixed(1)},${yPos(pctT).toFixed(1)}`;
        })
        .join(" ");
      lineaTiempoSvg = `<polyline fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6,5" points="${coordsT}" />`;
    }
  }

  const coordsAvance = puntos
    .map((p, idx) => `${xPos(idx).toFixed(1)},${yPos(p.avance_acumulado_pct).toFixed(1)}`)
    .join(" ");

  const areaPath =
    puntos.length > 1
      ? `M ${xPos(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${puntos
          .map((p, idx) => `${xPos(idx).toFixed(1)},${yPos(p.avance_acumulado_pct).toFixed(1)}`)
          .join(" L ")} L ${xPos(puntos.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : "";

  const rejillaY = [0, 25, 50, 75, 100]
    .map((v) => {
      const y = yPos(v).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />
        <text x="${padL - 8}" y="${Number(y) + 4}" text-anchor="end" font-size="11" fill="#64748b">${v}%</text>
      `;
    })
    .join("");

  const nodosSvg = puntos
    .map((p, idx) => {
      const cx = xPos(idx).toFixed(1);
      const cy = yPos(p.avance_acumulado_pct).toFixed(1);
      const pct = Number(p.avance_acumulado_pct) || 0;
      const sem = p.semana_iso ? p.semana_iso.replace(/^\d{4}-/, "") : formatearFechaCorta(p.fecha).slice(0, 5);
      const colorPunto = p.val_dg_estado === "validado" ? "#d4a017" : "#0f2c59";
      return `
        <circle cx="${cx}" cy="${cy}" r="5.5" fill="${colorPunto}" stroke="#ffffff" stroke-width="2">
          <title>${escaparHtml(p.semana_iso || p.fecha)}: ${formatearPct(pct)} (${escaparHtml(NIVEL_LABELS[p.nivel_validacion] || "Validado")})</title>
        </circle>
        <text x="${cx}" y="${Math.max(14, Number(cy) - 10)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f2c59">${pct.toFixed(1).replace(".", ",")}%</text>
        <text x="${cx}" y="${H - 14}" text-anchor="middle" font-size="10" fill="#475569">${escaparHtml(sem)}</text>
      `;
    })
    .join("");

  wrap.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:6px; font-size:0.78rem;">
      <strong>Evolución Semanal de Avance Físico Validado (${escaparHtml(obra.codigo)})</strong>
      <div style="display:flex; gap:12px; flex-wrap:wrap; color:#475569;">
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#0f2c59;margin-right:4px;"></span>Avance Validado</span>
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#d4a017;margin-right:4px;"></span>Ratificado DG</span>
        <span><span style="display:inline-block;width:14px;border-top:2px dashed #94a3b8;vertical-align:middle;margin-right:4px;"></span>Línea Tiempo Contractual</span>
      </div>
    </div>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%; min-width:540px; height:auto; display:block;">
      <defs>
        <linearGradient id="gradAvanceFVR" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f2c59" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#0f2c59" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${rejillaY}
      ${areaPath ? `<path d="${areaPath}" fill="url(#gradAvanceFVR)" />` : ""}
      ${lineaTiempoSvg}
      ${puntos.length > 1 ? `<polyline fill="none" stroke="#0f2c59" stroke-width="3" stroke-linejoin="round" points="${coordsAvance}" />` : ""}
      ${nodosSvg}
    </svg>
  `;
}

function pintarKpisBloque2(obra) {
  const box = document.getElementById("avKpisResumen");
  if (!box || !obra) return;

  const d = obra.metricas?.deltaSemanal;
  const deltaTxt = d !== null && d !== undefined ? `${d > 0 ? "+" : ""}${d.toFixed(2).replace(".", ",")}%` : "Sin corte previo";
  const deltaColor = d > 0 ? "#15803d" : d === 0 ? "#b45309" : d < 0 ? "#dc2626" : "var(--texto)";

  const dias = obra.metricas?.diasSinReporte;
  const cumplimientoTxt = dias === null ? "Sin reportes" : dias <= 7 ? `Al día (${dias} d)` : `Atraso (${dias} d)`;
  const cumplimientoColor = dias !== null && dias > 7 ? "#dc2626" : "#15803d";

  const pendObra = avancesObraCache.filter((a) => !a.validacion || a.validacion === "pendiente").length;
  const espPend = solicitudesObraCache.filter((s) => s.estatus === "PENDIENTE").length;

  box.innerHTML = `
    <div class="kpi-box"><small>Avance Oficial Validado</small><div><strong>${escaparHtml(obra.metricas.avanceTexto)}</strong></div></div>
    <div class="kpi-box"><small>Variación Semanal (Δ)</small><div><strong style="color:${deltaColor};">${deltaTxt}</strong></div></div>
    <div class="kpi-box"><small>Cumplimiento Semanal</small><div><strong style="color:${cumplimientoColor};">${cumplimientoTxt}</strong></div></div>
    <div class="kpi-box" style="${pendObra > 0 ? "border-top-color:#d97706;" : ""}"><small>Por Validar (Obra)</small><div><strong>${pendObra}</strong></div></div>
    <div class="kpi-box" style="${espPend > 0 ? "border-top-color:#dc2626;" : ""}"><small>Reportes Especiales</small><div><strong style="${espPend > 0 ? "color:#dc2626;" : ""}">${espPend}</strong></div></div>
  `;

  const avisoDisc = document.getElementById("avAlertaDiscrepancia");
  if (avisoDisc) {
    const avVal = Number(obra.metricas?.avanceNum) || 0;
    const avBlq = Number(obra.metricas?.avanceBloquesNum) || 0;
    if (avBlq > 0 && Math.abs(avVal - avBlq) >= 5) {
      avisoDisc.innerHTML = `<strong>Nota de Auditoría Técnica:</strong> Existe una diferencia de <strong>${Math.abs(avVal - avBlq).toFixed(2).replace(".", ",")}%</strong> entre el Avance Oficial Validado (${formatearPct(avVal)}) y el promedio ponderado por Bloques (${formatearPct(avBlq)}). Conviene conciliar en el próximo corte semanal.`;
      avisoDisc.classList.remove("oculto");
    } else {
      avisoDisc.classList.add("oculto");
    }
  }
}

function renderizarHistorialObra(obra) {
  const tbody = document.getElementById("tbodyHistorialAvancesObra");
  if (!tbody) return;

  if (!avancesObraCache.length) {
    tbody.innerHTML = `<tr><td colspan="7">No hay cortes de avance registrados para esta obra todavía.</td></tr>`;
    return;
  }

  tbody.innerHTML = avancesObraCache
    .map((a, idx) => {
      const prev = avancesObraCache.slice(idx + 1).find((x) => x.validacion === "validado");
      const delta = prev ? Number(a.avance_acumulado_pct || 0) - Number(prev.avance_acumulado_pct || 0) : null;
      const deltaHtml =
        delta === null
          ? "—"
          : `<strong style="color:${delta > 0 ? "#15803d" : delta === 0 ? "#b45309" : "#dc2626"};">${delta > 0 ? "+" : ""}${delta.toFixed(2).replace(".", ",")}%</strong>`;

      const estVal = String(a.validacion || "pendiente").toLowerCase();
      const clsEst = estVal === "validado" ? "badge-VERDE" : estVal === "refutado" ? "badge-ROJO" : "badge-AMARILLO";

      const pInsp = a.val_inspeccion_estado ? `Insp: <strong>${a.val_inspeccion_estado.toUpperCase()}</strong> (${escaparHtml(a.val_inspeccion_por || "")})` : "Insp: —";
      const pEst = a.val_estadal_estado ? `Estadal: <strong>${a.val_estadal_estado.toUpperCase()}</strong> (${escaparHtml(a.val_estadal_por || "")})` : "Estadal: —";
      const pDg = a.val_dg_estado ? `DG: <strong>${a.val_dg_estado.toUpperCase()}</strong> (${escaparHtml(a.val_dg_por || "")})` : "DG: —";

      return `
        <tr>
          <td style="white-space:nowrap;">
            <strong>${escaparHtml(a.semana_iso || obtenerSemanaISO(a.fecha))}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(formatearFechaCorta(a.fecha))}</small>
          </td>
          <td style="font-size:0.78rem;">${escaparHtml(TIPO_LABELS[a.tipo_reporte] || a.tipo_reporte || "Semanal")}</td>
          <td><strong>${formatearPct(a.avance_acumulado_pct)}</strong></td>
          <td style="white-space:nowrap;">${deltaHtml}</td>
          <td style="white-space:nowrap;">
            <span class="badge ${clsEst}">${escaparHtml(estVal.toUpperCase())}</span>
            <small style="display:block; color:var(--texto-suave); margin-top:2px;">${escaparHtml(NIVEL_LABELS[a.nivel_validacion] || a.nivel_validacion || "")}</small>
          </td>
          <td>
            <div class="cadena-validacion-pills">
              <span>${pInsp}</span>
              <span>${pEst}</span>
              <span>${pDg}</span>
            </div>
          </td>
          <td style="font-size:0.81rem;">
            <div>${escaparHtml(a.descripcion || "—")}</div>
            ${a.fundamento_validacion ? `<small style="display:block; color:#b45309; margin-top:3px;"><strong>Obs. validación:</strong> ${escaparHtml(a.fundamento_validacion)}</small>` : ""}
          </td>
        </tr>
      `;
    })
    .join("");
}

function prepararFormularioCarga(obra) {
  const auth = obtenerAuth();
  const puede = puedeCargarEnObra(auth, obra);
  const form = document.getElementById("formAvanceSemanal");
  const aviso = document.getElementById("avAvisoNoCarga");

  if (!form || !aviso) return;
  form.classList.toggle("oculto", !puede);
  aviso.classList.toggle("oculto", puede);

  if (!puede) {
    aviso.textContent = auth.rolEfectivo === "INSPECCION"
      ? "Como Gerencia de Inspección, tu función es revisar y validar en la pestaña 'Bandeja de Validación' los frentes de trabajo, trabajadores, trabajadores de la comunidad, % de avance y actividades reportadas por la Empresa Contratista."
      : `Tu perfil actual (${auth.rolEfectivo}) no tiene habilitada la carga de cortes en esta obra. Únicamente la Empresa Contratista asignada reporta frentes, trabajadores, % de avance y actividades para su validación por Inspección.`;
    return;
  }

  const inpFrentes = document.getElementById("avFrentesCantInput");
  const inpPers = document.getElementById("avPersonalInput");
  const inpCom = document.getElementById("avTrabComunidadInput");
  const inpAct = document.getElementById("avActividadesInput");
  if (inpFrentes && !inpFrentes.value && obra.metricas?.frentesTrabajoCantidad > 0) inpFrentes.value = String(obra.metricas.frentesTrabajoCantidad);
  if (inpPers && !inpPers.value && obra.metricas?.personal > 0) inpPers.value = String(obra.metricas.personal);
  if (inpCom && !inpCom.value && obra.metricas?.trabajadoresComunidad >= 0) inpCom.value = String(obra.metricas.trabajadoresComunidad || 0);
  if (inpAct && !inpAct.value && obra.tecnico?.actividadesValidadas) inpAct.value = obra.tecnico.actividadesValidadas;

  const fInput = document.getElementById("avFechaCorte");
  if (fInput && !fInput.value) fInput.value = new Date().toISOString().slice(0, 10);

  const hint = document.getElementById("avHintUltimoValidado");
  if (hint) {
    hint.textContent = `Último avance oficial validado: ${obra.metricas?.avanceTexto || "0,00%"} (un valor inferior pedirá confirmación de corrección técnica).`;
  }

  const selComp = document.getElementById("avComponenteSelect");
  if (selComp) {
    selComp.innerHTML =
      `<option value="">General / Toda la obra</option>` +
      (obra.componentes || [])
        .map((c) => `<option value="${escaparHtml(c.id)}">${escaparHtml(c.nombre)} (${escaparHtml(c.porcentaje)}%)</option>`)
        .join("");
  }

  const selSol = document.getElementById("avSolicitudSelect");
  if (selSol) {
    const pend = solicitudesObraCache.filter((s) => s.estatus === "PENDIENTE");
    selSol.innerHTML =
      `<option value="">— Selecciona la solicitud pendiente —</option>` +
      pend.map((s) => `<option value="${escaparHtml(s.id)}">[${escaparHtml(s.prioridad)}] ${escaparHtml(s.motivo.slice(0, 80))}</option>`).join("");
  }
}

async function guardarAvanceSemanal(e) {
  e.preventDefault();
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const auth = obtenerAuth();
  if (!obra || !puedeCargarEnObra(auth, obra)) {
    alert("No tienes permisos para cargar avances en esta obra.");
    return;
  }

  const fecha = document.getElementById("avFechaCorte").value || new Date().toISOString().slice(0, 10);
  const tipo = document.getElementById("avTipoReporte").value || "";
  if (!tipo) {
    alert("Selecciona el motivo / tipo de reporte.");
    document.getElementById("avTipoReporte")?.focus();
    return;
  }
  const solId = tipo === "ESPECIAL" ? (Number(document.getElementById("avSolicitudSelect").value) || null) : null;
  const pct = Number(document.getElementById("avPorcentajeInput").value);
  const frentesCant = Math.max(0, parseInt(document.getElementById("avFrentesCantInput")?.value, 10) || 0);
  const personal = Math.max(0, parseInt(document.getElementById("avPersonalInput")?.value, 10) || 0);
  const trabComunidad = Math.max(0, parseInt(document.getElementById("avTrabComunidadInput")?.value, 10) || 0);
  const actividadesTxt = (document.getElementById("avActividadesInput")?.value || "").trim();
  const compId = document.getElementById("avComponenteSelect").value ? Number(document.getElementById("avComponenteSelect").value) : null;
  const obsCorte = (document.getElementById("avDescripcionInput")?.value || "").trim();
  const desc = obsCorte || actividadesTxt;
  const fProy = document.getElementById("avFechaProyectadaProp").value || null;
  const btn = document.getElementById("btnEnviarAvanceSem");

  if (Number.isNaN(pct) || pct < 0 || pct > 100) {
    alert("El porcentaje debe estar entre 0 y 100.");
    return;
  }
  if (trabComunidad > personal) {
    alert(`Los Trabajadores de la Comunidad (${trabComunidad}) no pueden superar el Total de Trabajadores en Obra (${personal}).`);
    document.getElementById("avTrabComunidadInput")?.focus();
    return;
  }
  if (!actividadesTxt) {
    alert("Indica las actividades en ejecución o ejecutadas.");
    document.getElementById("avActividadesInput")?.focus();
    return;
  }

  const ultimoValidado = avancesObraCache.find((a) => String(a.validacion || "").toLowerCase() === "validado");
  const pctPrevio = ultimoValidado ? Number(ultimoValidado.avance_acumulado_pct) : Number(obra.metricas?.avanceNum || 0);
  if (pctPrevio > 0 && pct < pctPrevio) {
    const confirmaBaja = confirm(
      `ATENCIÓN: Estás reportando ${formatearPct(pct)}, lo cual es MENOR al último avance oficial validado (${formatearPct(pctPrevio)}).\n\n¿Confirmas que se trata de un ajuste/corrección técnica intencional y no de un error de tipeo?`
    );
    if (!confirmaBaja) {
      document.getElementById("avPorcentajeInput")?.focus();
      return;
    }
  }

  btn.disabled = true;
  try {
    const payload = {
      client_uuid: crypto.randomUUID(),
      obra_id: Number(obra.id),
      componente_id: compId,
      fecha,
      tipo_reporte: tipo,
      semana_iso: obtenerSemanaISO(fecha),
      solicitud_especial_id: solId,
      autor_id: auth.sesion?.user?.id || null,
      autor_nombre: auth.perfil?.nombre_completo || "Usuario FVR",
      autor_rol: auth.rolEfectivo,
      descripcion: desc,
      actividades_ejecucion: actividadesTxt,
      avance_acumulado_pct: pct,
      cantidad_frentes_trabajo: frentesCant,
      personal_reportado: personal,
      trabajadores_comunidad: trabComunidad,
      latitud: gpsAvance.lat,
      longitud: gpsAvance.lng,
      capturado_en: new Date().toISOString(),
      validacion: "pendiente",
      nivel_validacion: "PENDIENTE"
    };

    const { data: creado, error } = await supabase
      .from("avances_diarios")
      .insert([payload])
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    if (solId && creado?.id) {
      await supabase
        .from("obras_solicitudes_reporte")
        .update({ estatus: "ATENDIDA", avance_respuesta_id: creado.id, atendida_en: new Date().toISOString() })
        .eq("id", solId);
    }

    if (fProy) {
      await supabase
        .from("obras")
        .update({ fecha_culminacion_proyectada: fProy, fecha_proyectada_validada: false })
        .eq("id", Number(obra.id));
    }

    alert("Reporte enviado a la Bandeja de Validación. Los frentes, trabajadores, trabajadores de la comunidad, % de avance y actividades se oficializarán al ser validados por Inspección.");
    e.target.reset();
    gpsAvance = { lat: null, lng: null };
    document.getElementById("txtGpsAvanceSem").textContent = "";
    await window.FVR_APP.recargarDatos();
    await cargarDatosBloque2();
    cambiarTabAvances("grafica");
  } catch (err) {
    alert("Error al guardar reporte: " + (err.message || err));
  } finally {
    btn.disabled = false;
  }
}

function renderizarBandejaValidacion() {
  const tbody = document.getElementById("tbodyBandejaValidacion");
  if (!tbody) return;

  const alcance = document.getElementById("valFiltroAlcance")?.value || "OBRA";
  const filtroEst = document.getElementById("valFiltroEstado")?.value || "PENDIENTE_O_VALIDABLE";
  const obraAct = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const auth = obtenerAuth();

  const fuente = alcance === "TODAS" ? pendientesGlobalCache : avancesObraCache;

  const filtrados = fuente.filter((a) => {
    const obraRef = obrasMapaCache[String(a.obra_id)] || null;
    if (auth.rolEfectivo === "CONTRATISTA") {
      if (!obraRef || !auth.contratistaEfectivoId || Number(obraRef.actores?.contratistaId) !== Number(auth.contratistaEfectivoId)) {
        return false;
      }
    } else if (auth.rolEfectivo === "INSPECCION") {
      if (!obraRef || !auth.inspectoraEfectivaId || Number(obraRef.actores?.inspectoraId) !== Number(auth.inspectoraEfectivaId)) {
        return false;
      }
    }

    const est = String(a.validacion || "pendiente").toLowerCase();
    if (filtroEst === "PENDIENTE" && est !== "pendiente") return false;
    if (filtroEst === "VALIDADO" && est !== "validado") return false;
    if (filtroEst === "REFUTADO" && est !== "refutado") return false;
    if (filtroEst === "PENDIENTE_O_VALIDABLE") {
      if (est === "pendiente") return true;
      if (["DIRECTOR_GENERAL", "SUPER_ADMIN"].includes(auth.rolEfectivo) && !a.val_dg_estado) return true;
      if (auth.rolEfectivo === "DIRECTOR_ESTADAL" && !a.val_estadal_estado && !a.val_dg_estado) return true;
      return false;
    }
    return true;
  });

  if (alcance === "OBRA" && !obraAct) {
    tbody.innerHTML = `<tr><td colspan="5">Selecciona primero una obra en el menú superior, o cambia el filtro a <strong>Todas las obras permitidas</strong>.</td></tr>`;
    return;
  }

  if (!filtrados.length) {
    tbody.innerHTML = `<tr><td colspan="5">No hay reportes en esta bandeja con el filtro actual.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtrados
    .map((a) => {
      const obraRef = obrasMapaCache[String(a.obra_id)] || (obraAct && Number(obraAct.id) === Number(a.obra_id) ? obraAct : null);
      const cod = obraRef?.codigo || `OBR-${a.obra_id}`;
      const nomObra = obraRef?.nombre || "Obra";
      const permiso = puedeValidarAvance(auth, obraRef, a);
      const estVal = String(a.validacion || "pendiente").toLowerCase();
      const clsEst = estVal === "validado" ? "badge-VERDE" : estVal === "refutado" ? "badge-ROJO" : "badge-AMARILLO";

      const pInsp = a.val_inspeccion_estado ? `Insp: <strong>${a.val_inspeccion_estado.toUpperCase()}</strong>` : "Insp: pendiente";
      const pEst = a.val_estadal_estado ? `Estadal: <strong>${a.val_estadal_estado.toUpperCase()}</strong>` : "Estadal: pendiente";
      const pDg = a.val_dg_estado ? `DG: <strong>${a.val_dg_estado.toUpperCase()}</strong>` : "DG: pendiente";

      return `
        <tr>
          <td>
            <small style="color:var(--texto-suave); display:block;">${escaparHtml(cod)} · ${escaparHtml(a.semana_iso || formatearFechaCorta(a.fecha))}</small>
            <strong>${escaparHtml(nomObra.slice(0, 48))}</strong>
          </td>
          <td style="white-space:nowrap;">
            <strong style="font-size:1rem;">${formatearPct(a.avance_acumulado_pct)}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(TIPO_LABELS[a.tipo_reporte] || "Semanal")}</small>
          </td>
          <td style="font-size:0.8rem;">
            <div style="margin-bottom:4px; font-size:0.74rem; color:var(--primario); font-weight:700;">
              Frentes: ${Number(a.cantidad_frentes_trabajo) || 0} · Trabajadores: ${Number(a.personal_reportado) || 0} · Comunidad: ${Number(a.trabajadores_comunidad) || 0}
            </div>
            ${a.actividades_ejecucion ? `<div style="white-space:pre-line; font-size:0.76rem; background:var(--superficie-suave); padding:5px 7px; border-radius:6px; border:1px solid var(--borde); margin-bottom:4px;">${escaparHtml(a.actividades_ejecucion)}</div>` : ""}
            ${a.descripcion && a.descripcion !== a.actividades_ejecucion ? `<div>${escaparHtml(a.descripcion)}</div>` : ""}
            <small style="display:block; color:var(--texto-suave); margin-top:2px;">Por: ${escaparHtml(a.autor_nombre || "—")} (${escaparHtml(a.autor_rol || "—")})</small>
          </td>
          <td>
            <span class="badge ${clsEst}">${escaparHtml(estVal.toUpperCase())}</span>
            <div class="cadena-validacion-pills" style="margin-top:4px;">
              <span>${pInsp}</span>
              <span>${pEst}</span>
              <span>${pDg}</span>
            </div>
          </td>
          <td style="min-width:190px;">
            ${
              permiso.ok
                ? `
                  <input type="text" class="inp-nota-val" data-id="${escaparHtml(a.id)}" placeholder="Fundamento / observación..." style="width:100%; padding:4px 7px; font-size:0.78rem; margin-bottom:5px;" />
                  <div style="display:flex; gap:5px;">
                    <button type="button" class="btn-dictamen-av" data-id="${escaparHtml(a.id)}" data-dec="validado" style="flex:1; background:#15803d; padding:5px 7px; font-size:0.75rem;">Validar</button>
                    <button type="button" class="btn-dictamen-av" data-id="${escaparHtml(a.id)}" data-dec="refutado" style="flex:1; background:#dc2626; padding:5px 7px; font-size:0.75rem;">Refutar</button>
                  </div>
                `
                : `<small style="color:var(--texto-suave);">${escaparHtml(permiso.razon || "Solo consulta")}</small>`
            }
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-dictamen-av").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const decision = btn.getAttribute("data-dec");
      const notaEl = tbody.querySelector(`.inp-nota-val[data-id="${id}"]`);
      const nota = notaEl?.value.trim() || "";

      if (decision === "refutado" && !nota) {
        alert("Al refutar un avance es obligatorio escribir el fundamento técnico u observación.");
        notaEl?.focus();
        return;
      }

      const item = fuente.find((x) => Number(x.id) === id);
      const obraRef = obrasMapaCache[String(item?.obra_id)] || obraAct;
      const permiso = puedeValidarAvance(auth, obraRef, item);
      if (!permiso.ok) {
        alert("No tienes autorización para dictaminar este reporte.");
        return;
      }

      const ahora = new Date().toISOString();
      const nombreVal = auth.perfil?.nombre_completo || auth.rolEfectivo;
      const update = {
        validado_por: auth.sesion?.user?.id || null,
        validado_en: ahora,
        fundamento_validacion: nota || `Dictamen ${decision.toUpperCase()} por ${NIVEL_LABELS[permiso.nivel] || permiso.nivel}`
      };

      if (permiso.nivel === "INSPECCION") {
        update.val_inspeccion_estado = decision;
        update.val_inspeccion_por = nombreVal;
        update.val_inspeccion_en = ahora;
        update.val_inspeccion_nota = nota || null;
        if (!item.val_dg_estado && !item.val_estadal_estado) {
          update.validacion = decision;
          update.nivel_validacion = "INSPECCION";
        }
      } else if (permiso.nivel === "DIRECTOR_ESTADAL") {
        update.val_estadal_estado = decision;
        update.val_estadal_por = nombreVal;
        update.val_estadal_en = ahora;
        update.val_estadal_nota = nota || null;
        if (!item.val_dg_estado) {
          update.validacion = decision;
          update.nivel_validacion = "DIRECTOR_ESTADAL";
        }
      } else {
        update.val_dg_estado = decision;
        update.val_dg_por = nombreVal;
        update.val_dg_en = ahora;
        update.val_dg_nota = nota || null;
        update.validacion = decision;
        update.nivel_validacion = permiso.nivel;
      }

      btn.disabled = true;
      const { error } = await supabase.from("avances_diarios").update(update).eq("id", id);
      btn.disabled = false;

      if (error) {
        alert("Error al registrar dictamen: " + error.message);
        return;
      }

      if (decision === "validado" && item?.obra_id) {
        const updObraVal = {};
        if (item.personal_reportado !== null && item.personal_reportado !== undefined) {
          updObraVal.cantidad_personal = Number(item.personal_reportado) || 0;
        }
        if (item.cantidad_frentes_trabajo !== null && item.cantidad_frentes_trabajo !== undefined) {
          updObraVal.cantidad_frentes_trabajo = Number(item.cantidad_frentes_trabajo) || 0;
        }
        if (item.trabajadores_comunidad !== null && item.trabajadores_comunidad !== undefined) {
          updObraVal.trabajadores_comunidad = Number(item.trabajadores_comunidad) || 0;
        }
        const actValidada = String(item.actividades_ejecucion || item.descripcion || "").trim();
        if (actValidada) {
          updObraVal.actividades_ejecucion_validadas = actValidada;
          updObraVal.frentes_trabajo = actValidada.split(/\r?\n/).slice(0, 4).join(" · ");
        }
        if (Object.keys(updObraVal).length > 0) {
          await supabase.from("obras").update(updObraVal).eq("id", Number(item.obra_id));
        }
      }

      alert(`Reporte marcado como ${decision.toUpperCase()} (Nivel: ${NIVEL_LABELS[permiso.nivel] || permiso.nivel}).${decision === "validado" ? " Las cifras de avance, frentes, trabajadores y actividades quedaron oficializadas para la Ficha de Entrega." : ""}`);
      await window.FVR_APP.recargarDatos();
      await cargarDatosBloque2();
    });
  });
}

function renderizarSolicitudesEspeciales(obra) {
  const auth = obtenerAuth();
  const puedePedir = puedeSolicitarEspecial(auth, obra);
  document.getElementById("formSolicitudEspecial")?.classList.toggle("oculto", !puedePedir);
  document.getElementById("btnRapidoPedirEspecial")?.classList.toggle("oculto", !puedePedir);
  document.getElementById("btnAvSolicitarWhatsApp")?.classList.toggle("oculto", !puedePedir);

  const inpLim = document.getElementById("solEspLimite");
  if (inpLim) inpLim.min = obtenerDatetimeLocalActual();

  const tbody = document.getElementById("tbodySolicitudesEspeciales");
  if (!tbody) return;

  if (!solicitudesObraCache.length) {
    tbody.innerHTML = `<tr><td colspan="6">Sin solicitudes de reportes especiales registradas para esta obra.</td></tr>`;
    return;
  }

  tbody.innerHTML = solicitudesObraCache
    .map((s) => {
      const clsPrio = s.prioridad === "URGENTE" ? "badge-ROJO" : s.prioridad === "ALTA" ? "badge-AMARILLO" : "badge-NEUTRO";
      const clsEst = s.estatus === "ATENDIDA" ? "badge-VERDE" : s.estatus === "CANCELADA" ? "badge-NEUTRO" : "badge-ROJO";
      const vencida = estaSolicitudVencida(s);

      return `
        <tr>
          <td style="white-space:nowrap; font-size:0.79rem;">${new Date(s.created_at).toLocaleString("es-VE")}</td>
          <td style="white-space:nowrap;">
            <span class="badge ${clsPrio}">${escaparHtml(s.prioridad)}</span>
            <span class="badge ${clsEst}" style="margin-left:4px;">${escaparHtml(s.estatus)}</span>
            ${vencida ? `<span class="badge badge-vencida-fvr" style="margin-left:4px;">VENCIDA</span>` : ""}
          </td>
          <td style="font-size:0.8rem;"><strong>${escaparHtml(s.solicitado_por_nombre)}</strong><small style="display:block; color:var(--texto-suave);">${escaparHtml(s.solicitado_por_rol)}</small></td>
          <td style="font-size:0.82rem;">${escaparHtml(s.motivo)}</td>
          <td style="white-space:nowrap; font-size:0.79rem; ${vencida ? "color:#dc2626; font-weight:700;" : ""}">${s.fecha_limite ? new Date(s.fecha_limite).toLocaleString("es-VE") : "Sin límite"}</td>
          <td style="white-space:nowrap;">
            ${s.estatus === "PENDIENTE" && puedePedir ? `<button type="button" class="secundario btn-cancelar-sol" data-id="${escaparHtml(s.id)}" style="padding:4px 8px; font-size:0.75rem; color:#dc2626;">Cancelar</button>` : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-cancelar-sol").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (!confirm("¿Cancelar esta solicitud de reporte especial?")) return;
      await supabase.from("obras_solicitudes_reporte").update({ estatus: "CANCELADA" }).eq("id", id);
      await cargarDatosBloque2();
    });
  });
}

async function crearSolicitudEspecial(e) {
  e.preventDefault();
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const auth = obtenerAuth();
  if (!obra || !puedeSolicitarEspecial(auth, obra)) return;

  const prioridadSel = document.getElementById("solEspPrioridad").value;
  if (!prioridadSel) {
    alert("Selecciona la prioridad de la solicitud.");
    document.getElementById("solEspPrioridad")?.focus();
    return;
  }
  const limiteRaw = document.getElementById("solEspLimite").value;
  if (limiteRaw) {
    const msLimite = new Date(limiteRaw).getTime();
    if (Number.isNaN(msLimite) || msLimite <= Date.now()) {
      alert("La fecha y hora límite debe ser posterior a la hora actual.");
      document.getElementById("solEspLimite")?.focus();
      return;
    }
  }

  const payload = {
    obra_id: Number(obra.id),
    solicitado_por_id: auth.sesion?.user?.id || null,
    solicitado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
    solicitado_por_rol: auth.rolEfectivo,
    prioridad: document.getElementById("solEspPrioridad").value,
    motivo: document.getElementById("solEspMotivo").value.trim(),
    fecha_limite: limiteRaw ? new Date(limiteRaw).toISOString() : null,
    estatus: "PENDIENTE"
  };

  const { error } = await supabase.from("obras_solicitudes_reporte").insert([payload]);
  if (error) {
    alert("Error creando solicitud: " + error.message);
    return;
  }

  alert("Solicitud de Reporte Especial emitida. Aparecerá como alerta prioritaria para la Contratista e Inspección.");
  e.target.reset();
  await cargarDatosBloque2();
}

function renderizarTresFechasPanel(obra) {
  if (!obra) return;
  const c = obra.cronograma || {};
  const auth = obtenerAuth();
  const rol = auth.rolEfectivo;

  document.getElementById("f3ContractualTxt").textContent = formatearFechaCorta(c.culminacion);
  document.getElementById("f3ProyectadaTxt").textContent = formatearFechaCorta(c.proyectada);
  const bProy = document.getElementById("f3ProyectadaBadge");
  if (bProy) {
    bProy.textContent = c.proyectadaValidada ? "Validada por Inspección" : "Pendiente validación";
    bProy.className = `badge ${c.proyectadaValidada ? "badge-VERDE" : "badge-AMARILLO"}`;
  }
  document.getElementById("f3EntregaTxt").textContent = formatearFechaCorta(c.entrega);
  document.getElementById("f3EntregaAutor").textContent = c.entregaFijadaPor ? `(Fijada por: ${c.entregaFijadaPor})` : "";

  document.getElementById("inpFechaContractual").value = normalizarFechaInput(c.culminacion);
  document.getElementById("inpFechaProyectada").value = normalizarFechaInput(c.proyectada);
  document.getElementById("inpFechaEntrega").value = normalizarFechaInput(c.entrega);

  const puedeContractual = ["SUPER_ADMIN", "UNIDAD_CONTRATACIONES", "DIRECTORA_CONTRATACIONES"].includes(rol);
  const puedeProponerProy = puedeCargarEnObra(auth, obra);
  const puedeValidarProy = rol === "SUPER_ADMIN" || (rol === "INSPECCION" && puedeCargarEnObra(auth, obra));
  const puedeEntrega = ["SUPER_ADMIN", "DIRECTOR_GENERAL"].includes(rol);

  document.getElementById("ctrlFechaContractual")?.classList.toggle("oculto", !puedeContractual);
  document.getElementById("ctrlFechaProyectada")?.classList.toggle("oculto", !puedeProponerProy);
  document.getElementById("btnValidarFProyectada")?.classList.toggle("oculto", !puedeValidarProy);
  document.getElementById("ctrlFechaEntrega")?.classList.toggle("oculto", !puedeEntrega);
}

async function guardarFechaHito(tipo) {
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const auth = obtenerAuth();
  if (!obra) return;

  let cambios = {};
  if (tipo === "contractual") {
    cambios = { fecha_culminacion: document.getElementById("inpFechaContractual").value || null };
  } else if (tipo === "proyectada") {
    cambios = {
      fecha_culminacion_proyectada: document.getElementById("inpFechaProyectada").value || null,
      fecha_proyectada_validada: ["INSPECCION", "SUPER_ADMIN"].includes(auth.rolEfectivo)
    };
  } else if (tipo === "validar_proyectada") {
    const val = document.getElementById("inpFechaProyectada").value || normalizarFechaInput(obra.cronograma?.proyectada);
    if (!val) {
      alert("Indica primero la Fecha Proyectada para poder validarla.");
      return;
    }
    cambios = { fecha_culminacion_proyectada: val, fecha_proyectada_validada: true };
  } else if (tipo === "entrega") {
    cambios = {
      fecha_entrega: document.getElementById("inpFechaEntrega").value || null,
      fecha_entrega_fijada_por: `${auth.perfil?.nombre_completo || auth.rolEfectivo} (${auth.rolEfectivo})`
    };
  }

  const { error } = await supabase.from("obras").update(cambios).eq("id", Number(obra.id));
  if (error) {
    alert("Error actualizando fecha: " + error.message);
    return;
  }

  alert("Fecha actualizada correctamente.");
  await window.FVR_APP.recargarDatos();
  await cargarDatosBloque2();
}

function limpiarPanelAvancesSinObra() {
  avancesObraCache = [];
  solicitudesObraCache = [];

  const sub = document.getElementById("avSubtituloObra");
  if (sub) sub.textContent = "Selecciona primero una obra en el menú superior.";

  const kpis = document.getElementById("avKpisResumen");
  if (kpis) kpis.innerHTML = "";

  document.getElementById("btnRapidoPedirEspecial")?.classList.add("oculto");
  document.getElementById("btnAvSolicitarWhatsApp")?.classList.add("oculto");

  const avisoDisc = document.getElementById("avAlertaDiscrepancia");
  if (avisoDisc) {
    avisoDisc.classList.add("oculto");
    avisoDisc.innerHTML = "";
  }

  const wrapGraf = document.getElementById("contenedorGraficaAvance");
  if (wrapGraf) {
    wrapGraf.innerHTML = `<div style="padding:18px; text-align:center; color:var(--texto-suave);">Selecciona primero una obra en el menú superior para consultar su gráfica histórica y avance validado.</div>`;
  }

  const tbHist = document.getElementById("tbodyHistorialAvancesObra");
  if (tbHist) {
    tbHist.innerHTML = `<tr><td colspan="7">Selecciona primero una obra en el menú superior.</td></tr>`;
  }

  const formAv = document.getElementById("formAvanceSemanal");
  if (formAv) {
    formAv.reset();
    formAv.classList.add("oculto");
  }
  const avisoCarga = document.getElementById("avAvisoNoCarga");
  if (avisoCarga) {
    avisoCarga.textContent = "Selecciona primero una obra en el menú superior para registrar un corte de avance semanal.";
    avisoCarga.classList.remove("oculto");
  }
  const hintUlt = document.getElementById("avHintUltimoValidado");
  if (hintUlt) hintUlt.textContent = "";

  document.getElementById("formSolicitudEspecial")?.classList.add("oculto");
  const tbSol = document.getElementById("tbodySolicitudesEspeciales");
  if (tbSol) {
    tbSol.innerHTML = `<tr><td colspan="6">Selecciona primero una obra en el menú superior.</td></tr>`;
  }

  ["f3ContractualTxt", "f3ProyectadaTxt", "f3EntregaTxt"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = "—";
  });
  const bProy = document.getElementById("f3ProyectadaBadge");
  if (bProy) {
    bProy.textContent = "Sin obra seleccionada";
    bProy.className = "badge badge-NEUTRO";
  }
  const fAut = document.getElementById("f3EntregaAutor");
  if (fAut) fAut.textContent = "";
  ["inpFechaContractual", "inpFechaProyectada", "inpFechaEntrega"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  ["ctrlFechaContractual", "ctrlFechaProyectada", "btnValidarFProyectada", "ctrlFechaEntrega"].forEach((id) => {
    document.getElementById(id)?.classList.add("oculto");
  });
}

async function cargarDatosBloque2() {
  const estado = window.FVR_APP?.obtenerEstado?.() || {};
  const obra = estado.obraActual || null;
  const todasObras = estado.todas || [];
  obrasMapaCache = Object.fromEntries(todasObras.map((o) => [String(o.id), o]));

  const sub = document.getElementById("avSubtituloObra");
  if (!obra) {
    limpiarPanelAvancesSinObra();
    pintarIndicadoresEnFichas();
    await verificarBannerSolicitudesEspeciales();
    const { data: avGlobal } = await supabase
      .from("avances_diarios")
      .select("*")
      .neq("tipo_reporte", "ANCLA_FOTO")
      .order("fecha", { ascending: false })
      .order("id", { ascending: false })
      .limit(80);
    pendientesGlobalCache = (avGlobal || []).filter((a) => a.descripcion !== "Registro de evidencia fotográfica");
    renderizarBandejaValidacion();
    return;
  }

  if (sub) sub.textContent = `Obra seleccionada: ${obra.codigo} — ${obra.nombre}`;

  const [
    { data: avObra },
    { data: solObra },
    { data: avGlobal }
  ] = await Promise.all([
    supabase
      .from("avances_diarios")
      .select("*")
      .eq("obra_id", Number(obra.id))
      .neq("tipo_reporte", "ANCLA_FOTO")
      .order("fecha", { ascending: false })
      .order("id", { ascending: false })
      .limit(50),
    supabase
      .from("obras_solicitudes_reporte")
      .select("*")
      .eq("obra_id", Number(obra.id))
      .order("created_at", { ascending: false }),
    supabase
      .from("avances_diarios")
      .select("*")
      .neq("tipo_reporte", "ANCLA_FOTO")
      .order("fecha", { ascending: false })
      .order("id", { ascending: false })
      .limit(80)
  ]);

  avancesObraCache = (avObra || []).filter((a) => a.descripcion !== "Registro de evidencia fotográfica");
  solicitudesObraCache = solObra || [];
  pendientesGlobalCache = (avGlobal || []).filter((a) => a.descripcion !== "Registro de evidencia fotográfica");

  pintarIndicadoresEnFichas();
  await verificarBannerSolicitudesEspeciales();
  pintarKpisBloque2(obra);
  renderizarGraficaHistoricaSVG(obra, avancesObraCache);
  renderizarHistorialObra(obra);
  prepararFormularioCarga(obra);
  renderizarBandejaValidacion();
  renderizarSolicitudesEspeciales(obra);
  renderizarTresFechasPanel(obra);
}

inyectarEstilosAvances();
crearInterfazAvances();

window.addEventListener("fvr:obra-seleccionada", async () => {
  pintarIndicadoresEnFichas();
  await verificarBannerSolicitudesEspeciales();
  const panel = document.getElementById("panelAvancesSemanales");
  if (panel && !panel.classList.contains("oculto")) {
    await cargarDatosBloque2();
    if (tabActiva === "componentes") {
      window.FVR_FICHA_MAESTRA?.renderizarCargadorComponentes?.("vistaAvComponentesCont");
    }
  }
});

window.addEventListener("fvr:auth-cambio", async () => {
  pintarIndicadoresEnFichas();
  await verificarBannerSolicitudesEspeciales();
  const panel = document.getElementById("panelAvancesSemanales");
  if (panel && !panel.classList.contains("oculto")) {
    await cargarDatosBloque2();
  }
});
