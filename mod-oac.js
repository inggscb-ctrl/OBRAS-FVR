// mod-oac.js — Bloque 5 (Dominio 3): Oficina de Atención al Ciudadano (OAC)
// Solicitudes desde campo (vinculadas a obra o externas con GPS), Jornadas y Ayudas Comunitarias,
// y Módulo Reservado de Atención Psicosocial (privacidad estricta para OAC / Super Admin).
import { supabase } from "./supabase-api.js";
import {
  VE_ESTADOS_ETIQUETAS,
  normalizarEstadoVE,
  poblarSelectEstadosVE,
  poblarSelectMunicipiosVE,
  poblarSelectParroquiasVE
} from "./ve-geo.js";

const BUCKET_OAC = "documentos-fvr";
const MAX_MB_ARCHIVO_OAC = 20;

const TIPOS_ATENCION_OAC = {
  ATENCION_SOCIAL: "Atención Social / Vulnerabilidad Familiar",
  AYUDA_TECNICA: "Ayuda Técnica (Silla de ruedas, bastón, colchón, etc.)",
  SALUD_MEDICAMENTOS: "Salud / Medicamentos / Caso Médico",
  REUBICACION_ALQUILER: "Reubicación Temporal / Albergue / Alquiler",
  JORNADA_COMUNITARIA: "Solicitud de Jornada Comunitaria / Alimentación",
  ATENCION_PSICOSOCIAL: "Atención Psicosocial / Acompañamiento Emocional",
  SERVICIOS_COMUNIDAD: "Enlace Comunitario / Servicios / Vocería",
  OTRO: "Otro Requerimiento Ciudadano"
};

const TIPOS_ACTIVIDAD_OAC = {
  JORNADA_INTEGRAL: "Jornada Social Integral",
  ASAMBLEA_COMUNITARIA: "Asamblea Comunitaria / Vocería",
  MESA_TECNICA: "Mesa Técnica con Comunidad",
  ENTREGA_AYUDAS: "Entrega de Ayudas / Enseres / Dotaciones",
  CENSO_SOCIAL: "Censo Socioeconómico / Levantamiento",
  JORNADA_MEDICA: "Jornada Médica / Salud",
  ATENCION_PSICOSOCIAL_GRUPAL: "Abordaje Psicosocial Comunitario",
  OTRO: "Otra Actividad OAC"
};

const ESTATUS_SOL_OAC = {
  ABIERTA: { label: "Abierta", badge: "badge-ROJO" },
  EN_ATENCION: { label: "En Atención", badge: "badge-AMARILLO" },
  RESUELTA: { label: "Resuelta", badge: "badge-VERDE" },
  CERRADA: { label: "Cerrada", badge: "badge-NEUTRO" }
};

let tabOacActiva = "solicitudes"; // "solicitudes" | "actividades" | "psicosocial" | "resumen"
let solicitudesOacCache = [];
let actividadesOacCache = [];
let psicoOacCache = [];
let resumenPsicoAgregado = { total: 0, abiertos: 0, cerrados: 0, alto_riesgo: 0 };
let gpsSolicitudOac = { lat: null, lng: null, precision: null };

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtFechaCorta(iso) {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

function fmtFechaHora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function obtenerAuth() {
  return window.FVR_AUTH || { sesion: null, perfil: null, rolEfectivo: "ANON", esSuperAdmin: false };
}

function obtenerObrasApp() {
  return window.FVR_APP?.obtenerEstado?.()?.todas || [];
}

function esGestorOAC(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return rol === "SUPER_ADMIN" || rol === "GESTION_SOCIAL";
}

function puedeRegistrarActividadOAC(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "GESTION_SOCIAL", "DIRECTOR_ESTADAL", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR", "PRESIDENCIA"].includes(rol);
}

function inyectarEstilosOAC() {
  if (document.getElementById("estilosModOACFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosModOACFVR";
  st.textContent = `
    #btnToggleOAC {
      border-bottom: 2.5px solid #14b8a6 !important;
      position: relative;
    }
    .oac-tabs {
      display: flex;
      gap: 7px;
      flex-wrap: wrap;
      margin: 12px 0;
    }
    .oac-tab-btn {
      padding: 7px 13px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
    }
    .oac-tab-btn.activa {
      background: #0f766e;
      color: #ffffff;
      border-color: #0f766e;
    }
    .oac-card {
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 10px;
      padding: 13px 14px;
      margin-bottom: 10px;
      background: var(--superficie, #ffffff);
    }
    .oac-modo-switch {
      display: inline-flex;
      gap: 6px;
      background: var(--superficie, #ffffff);
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 9px;
      padding: 4px;
    }
    .oac-modo-btn {
      padding: 5px 11px !important;
      font-size: 0.78rem !important;
      border-radius: 6px !important;
      border: none !important;
      background: transparent !important;
      color: var(--texto-suave, #475569) !important;
      font-weight: 700 !important;
      cursor: pointer;
    }
    .oac-modo-btn.activo {
      background: #0f766e !important;
      color: #ffffff !important;
    }
    .badge-pend-oac {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      margin-left: 6px;
      border-radius: 999px;
      background: #0d9488;
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 800;
    }
    @media print {
      #panelOACFVR { display: none !important; }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazOAC() {
  inyectarEstilosOAC();
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnToggleOAC")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleOAC";
    btn.textContent = "Atención Ciudadano (OAC)";
    const refBtn = document.getElementById("btnTogglePartidas") || document.getElementById("btnToggleExpedientes");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btn, refBtn.nextSibling);
    } else {
      barra.appendChild(btn);
    }

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelOACFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosOAC();
      }
    });
  }

  if (!document.getElementById("panelOACFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelOACFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #0d9488;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Oficina de Atención al Ciudadano (OAC) — Impacto y Casos Sociales</h3>
            <small style="color:var(--texto-suave);">
              Canalización de casos sociales desde urbanismos y comunidades, jornadas comunitarias y entregas de ayudas. (Los casos de Atención Psicosocial se remiten automáticamente al módulo reservado de Psicología).
            </small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnRecargarOAC" class="secundario" style="padding:5px 10px; font-size:0.78rem;">Actualizar</button>
            <button type="button" id="btnCerrarOAC" class="secundario">Cerrar</button>
          </div>
        </div>

        <div id="oacKpisBarra" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="oac-tabs">
          <button type="button" id="tabOacSolicitudes" class="oac-tab-btn activa">Solicitudes de Atención (0)</button>
          <button type="button" id="tabOacActividades" class="oac-tab-btn">Jornadas y Ayudas (0)</button>
          <!-- Atención Psicosocial ahora es un módulo independiente y reservado (mod-psicosocial.js) -->
          <button type="button" id="tabOacResumen" class="oac-tab-btn">Resumen de Impacto OAC</button>
        </div>

        <!-- TAB 1: SOLICITUDES DE ATENCIÓN SOCIAL (CAMPO -> OAC) -->
        <div id="vistaOacSolicitudes">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <button type="button" id="btnToggleFormSolOAC" style="background:#0f766e;">+ Nueva Solicitud de Atención Social</button>
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              <select id="oacFiltroAlcance" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todas (Obras + Externas)</option>
                <option value="OBRA">Solo vinculadas a Obra</option>
                <option value="EXTERNA">Solo Casos Externos</option>
              </select>
              <select id="oacFiltroTipo" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los tipos de atención</option>
                ${Object.entries(TIPOS_ATENCION_OAC).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
              </select>
              <select id="oacFiltroEstatus" style="padding:5px 8px; font-size:0.8rem;">
                <option value="ABIERTAS">Abiertas y En Atención</option>
                <option value="">Todos los estatus</option>
                <option value="ABIERTA">Solo Abiertas</option>
                <option value="EN_ATENCION">Solo En Atención</option>
                <option value="RESUELTA">Solo Resueltas</option>
                <option value="CERRADA">Solo Cerradas</option>
              </select>
            </div>
          </div>

          <form id="formNuevaSolicitudOAC" class="oculto" style="padding:14px; border:1px solid #0d9488; border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
              <strong style="color:#0f766e; font-size:0.93rem;">Enviar Nueva Solicitud de Atención a la OAC</strong>
              <div class="oac-modo-switch">
                <button type="button" id="btnOacModoObra" class="oac-modo-btn activo">Vinculada a una Obra</button>
                <button type="button" id="btnOacModoExterna" class="oac-modo-btn">Caso Externo (Sin Obra)</button>
              </div>
            </div>

            <div class="grid-2">
              <div id="wrapOacSolObra" style="grid-column: 1 / -1;">
                <div class="grid-2">
                  <div>
                    <label for="oacSolObraSel">Obra / Urbanismo *</label>
                    <select id="oacSolObraSel" style="width:100%;"></select>
                  </div>
                  <div>
                    <label for="oacSolBloqueInp">Edificio / Torre / Bloque / Casa / Apto (opcional)</label>
                    <input id="oacSolBloqueInp" type="text" placeholder="Ej. Torre 3, Piso 2, Apto 2-B" style="width:100%;" />
                  </div>
                </div>
              </div>

              <div id="wrapOacSolExterna" class="oculto" style="grid-column: 1 / -1;">
                <div class="grid-2">
                  <div>
                    <label for="oacSolEstadoSel">Entidad Federal *</label>
                    <select id="oacSolEstadoSel" style="width:100%;"></select>
                  </div>
                  <div>
                    <label for="oacSolMuniSel">Municipio *</label>
                    <select id="oacSolMuniSel" style="width:100%;"></select>
                  </div>
                  <div>
                    <label for="oacSolParrSel">Parroquia (opcional)</label>
                    <select id="oacSolParrSel" style="width:100%;"></select>
                  </div>
                  <div>
                    <label for="oacSolSectorInp">Sector / Comunidad / Dirección *</label>
                    <input id="oacSolSectorInp" type="text" placeholder="Ej. Sector La Pedrera, Calle 2" style="width:100%;" />
                  </div>
                </div>
              </div>

              <div>
                <label for="oacSolTipoSel">Tipo de Atención Requerida *</label>
                <select id="oacSolTipoSel" required style="width:100%;">
                  <option value="">— Selecciona tipo de atención —</option>
                  ${Object.entries(TIPOS_ATENCION_OAC).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="oacSolPrioridadSel">Nivel de Prioridad *</label>
                <select id="oacSolPrioridadSel" required style="width:100%;">
                  <option value="">— Selecciona prioridad —</option>
                  <option value="URGENTE">URGENTE (Atención inmediata)</option>
                  <option value="ALTA">ALTA (Prioritario)</option>
                  <option value="MEDIA">MEDIA (Seguimiento regular)</option>
                </select>
              </div>
              <div>
                <label for="oacSolBenefNombre">Nombre del Beneficiario / Vocero *</label>
                <input id="oacSolBenefNombre" type="text" required placeholder="Nombre y Apellido" style="width:100%;" />
              </div>
              <div>
                <label for="oacSolBenefCedula">Cédula (opcional)</label>
                <input id="oacSolBenefCedula" type="text" placeholder="Ej. V-12345678" style="width:100%;" />
              </div>
              <div>
                <label for="oacSolBenefTlf">Teléfono de Contacto</label>
                <input id="oacSolBenefTlf" type="tel" placeholder="Ej. 0414-0000000" style="width:100%;" />
              </div>
              <div>
                <label for="oacSolPersonasInp">Personas en el Núcleo Familiar</label>
                <input id="oacSolPersonasInp" type="number" min="1" value="1" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="oacSolCondicionInp">Condición / Vulnerabilidad (Adulto mayor, discapacidad, niño, salud, etc.)</label>
                <input id="oacSolCondicionInp" type="text" placeholder="Ej. Adulto mayor con movilidad reducida / Madre con 3 niños" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="oacSolDescInp">Descripción del Caso y Requerimiento *</label>
                <textarea id="oacSolDescInp" rows="3" required placeholder="Detalla la situación encontrada en campo y el apoyo requerido por la OAC..." style="width:100%;"></textarea>
              </div>
              <div>
                <label for="oacSolArchivoInp">Soporte / Fotografía / Informe (opcional, máx. ${MAX_MB_ARCHIVO_OAC} MB)</label>
                <input id="oacSolArchivoInp" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,image/*" style="width:100%;" />
              </div>
              <div style="display:flex; flex-direction:column; justify-content:flex-end;">
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  <button type="button" id="btnGpsSolOAC" class="secundario" style="padding:6px 10px; font-size:0.78rem;">Capturar mi GPS actual</button>
                  <small id="txtGpsSolOAC" style="color:var(--texto-suave);">Ubicación GPS opcional</small>
                </div>
              </div>
            </div>

            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button type="submit" id="btnGuardarSolOAC" style="background:#0f766e;">Enviar Solicitud a la OAC</button>
              <button type="button" id="btnCancelarSolOAC" class="secundario">Cancelar</button>
            </div>
          </form>

          <div id="contenedorSolicitudesOAC"></div>
        </div>

        <!-- TAB 2: JORNADAS COMUNITARIAS Y AYUDAS ENTREGADAS -->
        <div id="vistaOacActividades" class="oculto">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <button type="button" id="btnToggleFormActOAC" style="background:#0f2c59;">+ Registrar Jornada o Entrega de Ayudas</button>
            <small style="color:var(--texto-suave);">Registro institucional visible para todos los usuarios autenticados.</small>
          </div>

          <form id="formNuevaActividadOAC" class="oculto" style="padding:14px; border:1px solid var(--primario); border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
            <strong style="display:block; margin-bottom:10px; color:var(--primario); font-size:0.93rem;">Registrar Jornada Comunitaria / Entrega de Ayudas</strong>
            <div class="grid-2">
              <div>
                <label for="oacActFechaInp">Fecha de la Actividad *</label>
                <input id="oacActFechaInp" type="date" required style="width:100%;" />
              </div>
              <div>
                <label for="oacActTipoSel">Tipo de Actividad *</label>
                <select id="oacActTipoSel" required style="width:100%;">
                  <option value="">— Selecciona tipo de actividad —</option>
                  ${Object.entries(TIPOS_ACTIVIDAD_OAC).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="oacActObraSel">Obra / Urbanismo Asociado (opcional)</label>
                <select id="oacActObraSel" style="width:100%;"></select>
              </div>
              <div>
                <label for="oacActEstadoSel">Entidad Federal *</label>
                <select id="oacActEstadoSel" required style="width:100%;"></select>
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="oacActTituloInp">Título de la Jornada / Actividad *</label>
                <input id="oacActTituloInp" type="text" required placeholder="Ej. Jornada de entrega de medicamentos y atención social en Urb. Oropeza Castillo" style="width:100%;" />
              </div>
              <div>
                <label for="oacActFamiliasInp">Familias Atendidas</label>
                <input id="oacActFamiliasInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oacActPersonasInp">Personas Atendidas</label>
                <input id="oacActPersonasInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oacActAyudaTipoInp">Tipo de Ayuda / Dotación Entregada (si aplica)</label>
                <input id="oacActAyudaTipoInp" type="text" placeholder="Ej. Colchones, kits médicos, enseres, bolsas de alimentos" style="width:100%;" />
              </div>
              <div>
                <label for="oacActAyudaCantInp">Cantidad de Ayudas Entregadas</label>
                <input id="oacActAyudaCantInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oacActVoceriaInp">Vocería Comunal / Participantes</label>
                <input id="oacActVoceriaInp" type="text" placeholder="Ej. Consejo Comunal / Ubch / Voceros de edificio" style="width:100%;" />
              </div>
              <div>
                <label for="oacActArchivoInp">Acta / Evidencia Fotográfica (opcional)</label>
                <input id="oacActArchivoInp" type="file" accept=".pdf,image/*" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="oacActResumenInp">Resumen de la Jornada y Acuerdos *</label>
                <textarea id="oacActResumenInp" rows="2" required placeholder="Resume el desarrollo de la jornada, necesidades detectadas y entregas..." style="width:100%;"></textarea>
              </div>
            </div>
            <div style="margin-top:10px; display:flex; gap:8px;">
              <button type="submit" id="btnGuardarActOAC" style="background:#0f2c59;">Guardar Actividad OAC</button>
              <button type="button" id="btnCancelarActOAC" class="secundario">Cancelar</button>
            </div>
          </form>

          <div id="contenedorActividadesOAC"></div>
        </div>

        <!-- TAB 3: ATENCIÓN PSICOSOCIAL (CONFIDENCIAL OAC / PSICÓLOGO) -->
        <div id="vistaOacPsicosocial" class="oculto">
          <div id="oacPsicoBloqueoPrivado" class="oculto" style="padding:16px; border-radius:10px; background:#f8fafc; border:1px solid #cbd5e1;">
            <strong style="color:#0f2c59; display:block; margin-bottom:6px;">Área Reservada — Confidencialidad Clínica y Psicosocial</strong>
            <p style="margin:0 0 10px; font-size:0.84rem; color:#475569;">
              Por protección de datos sensibles, el detalle individual de casos de <strong>Atención Psicosocial</strong> es accesible exclusivamente por el equipo de la <strong>Oficina de Atención al Ciudadano (OAC)</strong> y el <strong>Super Admin</strong>. Si detectaste un caso en campo que requiere acompañamiento psicológico, puedes remitirlo desde la pestaña <em>Solicitudes de Atención</em> eligiendo el tipo <strong>Atención Psicosocial</strong>.
            </p>
            <div id="oacPsicoStatsPublico" class="kpis-fila"></div>
          </div>

          <div id="oacPsicoZonaAutorizada" class="oculto">
            <div style="padding:10px 12px; border-radius:8px; background:#ecfeff; border:1px solid #a5f3fc; color:#155e75; font-size:0.81rem; margin-bottom:12px;">
              <strong>Módulo Reservado de Atención Psicosocial (OAC):</strong> Estructura base lista para los campos definitivos que acuerde el especialista en psicología. Ningún otro rol puede ver nombres ni notas clínicas.
            </div>

            <form id="formNuevoPsicoOAC" style="padding:14px; border:1px solid #0891b2; border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
              <strong style="display:block; margin-bottom:10px; color:#0e7490; font-size:0.92rem;">Registrar Ficha Confidencial de Atención Psicosocial</strong>
              <div class="grid-2">
                <div>
                  <label for="psiBenefNombre">Nombre del Atendido *</label>
                  <input id="psiBenefNombre" type="text" required style="width:100%;" />
                </div>
                <div>
                  <label for="psiBenefCedula">Cédula / Teléfono</label>
                  <input id="psiBenefCedula" type="text" placeholder="Ej. V-12345678 · 0414-0000000" style="width:100%;" />
                </div>
                <div>
                  <label for="psiObraSel">Obra / Urbanismo (opcional)</label>
                  <select id="psiObraSel" style="width:100%;"></select>
                </div>
                <div>
                  <label for="psiEstadoSel">Entidad Federal *</label>
                  <select id="psiEstadoSel" required style="width:100%;"></select>
                </div>
                <div>
                  <label for="psiRiesgoSel">Nivel de Riesgo Psicosocial *</label>
                  <select id="psiRiesgoSel" required style="width:100%;">
                    <option value="">— Selecciona nivel de riesgo —</option>
                    <option value="BAJO">BAJO</option>
                    <option value="MODERADO">MODERADO</option>
                    <option value="ALTO">ALTO</option>
                    <option value="CRITICO">CRÍTICO (Atención prioritaria)</option>
                  </select>
                </div>
                <div>
                  <label for="psiEstatusSel">Estatus del Seguimiento *</label>
                  <select id="psiEstatusSel" required style="width:100%;">
                    <option value="">— Selecciona estatus —</option>
                    <option value="ABIERTO">Abierto / Ingreso</option>
                    <option value="EN_SEGUIMIENTO">En Seguimiento</option>
                    <option value="DERIVADO">Derivado a Red de Salud</option>
                    <option value="CERRADO">Cerrado / Alta</option>
                  </select>
                </div>
                <div>
                  <label for="psiEdadInp">Edad (opcional)</label>
                  <input id="psiEdadInp" type="number" min="0" max="120" style="width:100%;" />
                </div>
                <div>
                  <label for="psiProximaInp">Próxima Sesión / Visita</label>
                  <input id="psiProximaInp" type="date" style="width:100%;" />
                </div>
                <div style="grid-column: 1 / -1;">
                  <label for="psiMotivoInp">Motivo de Atención / Situación Detectada *</label>
                  <input id="psiMotivoInp" type="text" required placeholder="Ej. Crisis de ansiedad post-sísmica / Acompañamiento a grupo familiar desplazado" style="width:100%;" />
                </div>
                <div style="grid-column: 1 / -1;">
                  <label for="psiNotasInp">Notas Confidenciales de Intervención</label>
                  <textarea id="psiNotasInp" rows="2" placeholder="Observaciones reservadas, orientación aplicada o derivación..." style="width:100%;"></textarea>
                </div>
              </div>
              <div style="margin-top:10px;">
                <button type="submit" id="btnGuardarPsicoOAC" style="background:#0e7490;">Guardar Ficha Confidencial</button>
              </div>
            </form>

            <div style="overflow-x:auto;">
              <table>
                <thead>
                  <tr>
                    <th>Código / Fecha</th>
                    <th>Beneficiario / Estado</th>
                    <th>Riesgo / Estatus</th>
                    <th>Motivo y Seguimiento</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody id="tbodyPsicoOAC">
                  <tr><td colspan="5">Sin casos psicosociales registrados.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- TAB 4: RESUMEN DE IMPACTO OAC -->
        <div id="vistaOacResumen" class="oculto">
          <div id="oacResumenTablas" class="grid-2"></div>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    enlazarEventosOAC();
  }
}

let modoSolicitudVinculadaObra = true;

function actualizarModoSolicitudOAC(esVinculada) {
  modoSolicitudVinculadaObra = Boolean(esVinculada);
  document.getElementById("btnOacModoObra")?.classList.toggle("activo", modoSolicitudVinculadaObra);
  document.getElementById("btnOacModoExterna")?.classList.toggle("activo", !modoSolicitudVinculadaObra);
  document.getElementById("wrapOacSolObra")?.classList.toggle("oculto", !modoSolicitudVinculadaObra);
  document.getElementById("wrapOacSolExterna")?.classList.toggle("oculto", modoSolicitudVinculadaObra);
}

function poblarSelectsGeoyObrasOAC() {
  const obras = obtenerObrasApp();
  const optsObras =
    `<option value="">— Selecciona una obra (${obras.length} disponibles) —</option>` +
    obras
      .map((o) => `<option value="${o.id}">${escaparHtml(o.codigo)} — ${escaparHtml(o.ubicacion?.estado || "")} — ${escaparHtml(o.nombre.slice(0, 72))}</option>`)
      .join("");

  ["oacSolObraSel", "oacActObraSel", "psiObraSel"].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = optsObras;
      sel.value = prev && obras.some((o) => String(o.id) === prev) ? prev : "";
    }
  });

  ["oacSolEstadoSel", "oacActEstadoSel", "psiEstadoSel"].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel && sel.options.length < 24) {
      poblarSelectEstadosVE(sel, { incluirTodos: false, valorActual: "" });
    }
  });

  const selEst = document.getElementById("oacSolEstadoSel");
  const selMun = document.getElementById("oacSolMuniSel");
  const selPar = document.getElementById("oacSolParrSel");
  if (selMun && !selMun.options.length) {
    poblarSelectMunicipiosVE(selMun, selEst?.value || "", "");
    poblarSelectParroquiasVE(selPar, selEst?.value || "", selMun?.value || "", "", { opcional: true });
  }
}

function enlazarEventosOAC() {
  document.getElementById("btnCerrarOAC")?.addEventListener("click", () => {
    document.getElementById("panelOACFVR")?.classList.add("oculto");
  });
  document.getElementById("btnRecargarOAC")?.addEventListener("click", cargarDatosOAC);

  document.getElementById("tabOacSolicitudes")?.addEventListener("click", () => cambiarTabOAC("solicitudes"));
  document.getElementById("tabOacActividades")?.addEventListener("click", () => cambiarTabOAC("actividades"));
  document.getElementById("tabOacPsicosocial")?.addEventListener("click", () => cambiarTabOAC("psicosocial"));
  document.getElementById("tabOacResumen")?.addEventListener("click", () => cambiarTabOAC("resumen"));

  document.getElementById("btnToggleFormSolOAC")?.addEventListener("click", () => {
    const f = document.getElementById("formNuevaSolicitudOAC");
    if (!f) return;
    f.classList.toggle("oculto");
    if (!f.classList.contains("oculto")) {
      poblarSelectsGeoyObrasOAC();
    }
  });
  document.getElementById("btnCancelarSolOAC")?.addEventListener("click", () => {
    document.getElementById("formNuevaSolicitudOAC")?.reset();
    document.getElementById("formNuevaSolicitudOAC")?.classList.add("oculto");
  });

  document.getElementById("btnOacModoObra")?.addEventListener("click", () => actualizarModoSolicitudOAC(true));
  document.getElementById("btnOacModoExterna")?.addEventListener("click", () => actualizarModoSolicitudOAC(false));

  document.getElementById("oacSolEstadoSel")?.addEventListener("change", (e) => {
    const selMun = document.getElementById("oacSolMuniSel");
    const selPar = document.getElementById("oacSolParrSel");
    poblarSelectMunicipiosVE(selMun, e.target.value, "");
    poblarSelectParroquiasVE(selPar, e.target.value, selMun?.value || "", "", { opcional: true });
  });
  document.getElementById("oacSolMuniSel")?.addEventListener("change", (e) => {
    const est = document.getElementById("oacSolEstadoSel")?.value || "";
    poblarSelectParroquiasVE(document.getElementById("oacSolParrSel"), est, e.target.value, "", { opcional: true });
  });

  document.getElementById("btnGpsSolOAC")?.addEventListener("click", () => {
    const txt = document.getElementById("txtGpsSolOAC");
    if (!navigator.geolocation) {
      if (txt) txt.textContent = "GPS no disponible en este navegador.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        gpsSolicitudOac = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          precision: Math.round(pos.coords.accuracy || 0)
        };
        if (txt) txt.textContent = `GPS listo: ${gpsSolicitudOac.lat.toFixed(5)}, ${gpsSolicitudOac.lng.toFixed(5)} (±${gpsSolicitudOac.precision} m)`;
      },
      () => {
        if (txt) txt.textContent = "No se pudo obtener la ubicación GPS.";
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  ["oacFiltroAlcance", "oacFiltroTipo", "oacFiltroEstatus"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", renderizarSolicitudesOAC);
  });

  document.getElementById("formNuevaSolicitudOAC")?.addEventListener("submit", guardarSolicitudOAC);

  document.getElementById("btnToggleFormActOAC")?.addEventListener("click", () => {
    const f = document.getElementById("formNuevaActividadOAC");
    if (!f) return;
    f.classList.toggle("oculto");
    if (!f.classList.contains("oculto")) {
      poblarSelectsGeoyObrasOAC();
      const fi = document.getElementById("oacActFechaInp");
      if (fi && !fi.value) fi.value = new Date().toISOString().slice(0, 10);
    }
  });
  document.getElementById("btnCancelarActOAC")?.addEventListener("click", () => {
    document.getElementById("formNuevaActividadOAC")?.reset();
    document.getElementById("formNuevaActividadOAC")?.classList.add("oculto");
  });
  document.getElementById("oacActObraSel")?.addEventListener("change", (e) => {
    const obra = obtenerObrasApp().find((o) => String(o.id) === String(e.target.value));
    if (obra?.ubicacion?.estado) {
      const selE = document.getElementById("oacActEstadoSel");
      if (selE) selE.value = normalizarEstadoVE(obra.ubicacion.estado);
    }
  });
  document.getElementById("psiObraSel")?.addEventListener("change", (e) => {
    const obra = obtenerObrasApp().find((o) => String(o.id) === String(e.target.value));
    if (obra?.ubicacion?.estado) {
      const selE = document.getElementById("psiEstadoSel");
      if (selE) selE.value = normalizarEstadoVE(obra.ubicacion.estado);
    }
  });

  document.getElementById("formNuevaActividadOAC")?.addEventListener("submit", guardarActividadOAC);
  document.getElementById("formNuevoPsicoOAC")?.addEventListener("submit", guardarCasoPsicoOAC);
}

function cambiarTabOAC(tab) {
  tabOacActiva = tab;
  const mapa = {
    solicitudes: ["tabOacSolicitudes", "vistaOacSolicitudes"],
    actividades: ["tabOacActividades", "vistaOacActividades"],
    psicosocial: ["tabOacPsicosocial", "vistaOacPsicosocial"],
    resumen: ["tabOacResumen", "vistaOacResumen"]
  };
  Object.entries(mapa).forEach(([k, [bId, vId]]) => {
    document.getElementById(bId)?.classList.toggle("activa", k === tab);
    document.getElementById(vId)?.classList.toggle("oculto", k !== tab);
  });
}

async function subirArchivoOAC(file, carpeta) {
  if (!file) return null;
  if (file.size > MAX_MB_ARCHIVO_OAC * 1024 * 1024) {
    throw new Error(`El archivo supera el límite de ${MAX_MB_ARCHIVO_OAC} MB.`);
  }
  const limpio = String(file.name || "soporte").replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `oac/${carpeta}/${Date.now()}_${limpio}`;
  const { error } = await supabase.storage.from(BUCKET_OAC).upload(path, file, { upsert: false });
  if (error) throw new Error("Error subiendo archivo: " + error.message);
  const { data } = supabase.storage.from(BUCKET_OAC).getPublicUrl(path);
  return { nombre: file.name, url: data?.publicUrl || "", tipo: file.type || "", bytes: file.size || 0 };
}

async function guardarSolicitudOAC(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  const tipoAt = document.getElementById("oacSolTipoSel")?.value || "";
  const prio = document.getElementById("oacSolPrioridadSel")?.value || "";
  if (!tipoAt || !prio) {
    alert("Selecciona el tipo de atención requerida y el nivel de prioridad.");
    return;
  }

  let obraId = null;
  let bloqueNombre = null;
  let estadoGeo = "";
  let municipio = null;
  let parroquia = null;
  let sector = null;

  if (modoSolicitudVinculadaObra) {
    const valObra = String(document.getElementById("oacSolObraSel")?.value || "").trim();
    const obra = valObra ? obtenerObrasApp().find((o) => String(o.id) === valObra) : null;
    if (!obra) {
      alert("Selecciona la obra / urbanismo asociado, o cambia a 'Caso Externo (Sin Obra)'.");
      document.getElementById("oacSolObraSel")?.focus();
      return;
    }
    obraId = Number(obra.id);
    bloqueNombre = document.getElementById("oacSolBloqueInp")?.value.trim() || null;
    estadoGeo = normalizarEstadoVE(obra.ubicacion?.estado || "CARACAS");
    const mp = String(obra.ubicacion?.municipioParroquia || "").split("/");
    municipio = (mp[0] || "").trim() || null;
    parroquia = mp.slice(1).join("/").trim() || null;
  } else {
    estadoGeo = document.getElementById("oacSolEstadoSel")?.value || "";
    municipio = document.getElementById("oacSolMuniSel")?.value || "";
    parroquia = document.getElementById("oacSolParrSel")?.value || null;
    sector = document.getElementById("oacSolSectorInp")?.value.trim() || "";
    if (!estadoGeo || !municipio || !sector) {
      alert("Para un caso externo indica Entidad Federal, Municipio y Sector / Comunidad.");
      return;
    }
  }

  const btn = document.getElementById("btnGuardarSolOAC");
  if (btn) btn.disabled = true;

  try {
    const file = document.getElementById("oacSolArchivoInp")?.files?.[0] || null;
    const adjuntos = [];
    if (file) {
      const sub = await subirArchivoOAC(file, "solicitudes");
      if (sub) adjuntos.push(sub);
    }

    const payload = {
      vinculada_obra: modoSolicitudVinculadaObra,
      obra_id: obraId,
      bloque_nombre: bloqueNombre,
      estado_geografico: estadoGeo,
      municipio,
      parroquia,
      sector_comunidad: sector,
      latitud: gpsSolicitudOac.lat,
      longitud: gpsSolicitudOac.lng,
      precision_gps: gpsSolicitudOac.precision,
      tipo_atencion: tipoAt,
      prioridad: prio,
      estatus: "ABIERTA",
      beneficiario_nombre: document.getElementById("oacSolBenefNombre").value.trim(),
      beneficiario_cedula: document.getElementById("oacSolBenefCedula").value.trim() || null,
      beneficiario_telefono: document.getElementById("oacSolBenefTlf").value.trim() || null,
      condicion_vulnerabilidad: document.getElementById("oacSolCondicionInp").value.trim() || null,
      personas_nucleo: Number(document.getElementById("oacSolPersonasInp").value) || 1,
      descripcion: document.getElementById("oacSolDescInp").value.trim(),
      adjuntos,
      solicitado_por_id: auth.sesion.user.id,
      solicitado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      solicitado_por_rol: auth.rolEfectivo
    };

    const { error } = await supabase.from("oac_solicitudes").insert(payload);
    if (error) throw error;

    alert("Solicitud enviada exitosamente a la Oficina de Atención al Ciudadano (OAC).");
    e.target.reset();
    gpsSolicitudOac = { lat: null, lng: null, precision: null };
    document.getElementById("txtGpsSolOAC").textContent = "Ubicación GPS opcional";
    e.target.classList.add("oculto");
    await cargarDatosOAC();
  } catch (err) {
    alert("Error enviando solicitud OAC: " + (err.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function guardarActividadOAC(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion || !puedeRegistrarActividadOAC(auth)) return;

  const tipoAct = document.getElementById("oacActTipoSel")?.value || "";
  const est = document.getElementById("oacActEstadoSel")?.value || "";
  if (!tipoAct || !est) {
    alert("Selecciona el tipo de actividad y la Entidad Federal.");
    return;
  }

  const btn = document.getElementById("btnGuardarActOAC");
  if (btn) btn.disabled = true;

  try {
    const file = document.getElementById("oacActArchivoInp")?.files?.[0] || null;
    const adjuntos = [];
    if (file) {
      const sub = await subirArchivoOAC(file, "actividades");
      if (sub) adjuntos.push(sub);
    }

    const obraVal = document.getElementById("oacActObraSel")?.value || "";
    const payload = {
      vinculada_obra: Boolean(obraVal),
      obra_id: obraVal ? Number(obraVal) : null,
      estado_geografico: est,
      fecha: document.getElementById("oacActFechaInp").value || new Date().toISOString().slice(0, 10),
      tipo_actividad: tipoAct,
      titulo: document.getElementById("oacActTituloInp").value.trim(),
      resumen: document.getElementById("oacActResumenInp").value.trim(),
      voceria_participante: document.getElementById("oacActVoceriaInp").value.trim() || null,
      familias_atendidas: Number(document.getElementById("oacActFamiliasInp").value) || 0,
      personas_atendidas: Number(document.getElementById("oacActPersonasInp").value) || 0,
      tipo_ayuda_entregada: document.getElementById("oacActAyudaTipoInp").value.trim() || null,
      cantidad_ayudas: Number(document.getElementById("oacActAyudaCantInp").value) || 0,
      adjuntos,
      registrado_por_id: auth.sesion.user.id,
      registrado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      registrado_por_rol: auth.rolEfectivo
    };

    const { error } = await supabase.from("oac_actividades").insert(payload);
    if (error) throw error;

    alert("Jornada / entrega de ayudas registrada en OAC.");
    e.target.reset();
    e.target.classList.add("oculto");
    await cargarDatosOAC();
  } catch (err) {
    alert("Error registrando actividad OAC: " + (err.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function guardarCasoPsicoOAC(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion || !esGestorOAC(auth)) {
    alert("Solo OAC y Super Admin pueden registrar fichas de atención psicosocial.");
    return;
  }

  const est = document.getElementById("psiEstadoSel")?.value || "";
  const riesgo = document.getElementById("psiRiesgoSel")?.value || "";
  const estatus = document.getElementById("psiEstatusSel")?.value || "";
  if (!est || !riesgo || !estatus) {
    alert("Selecciona Entidad Federal, Nivel de Riesgo y Estatus.");
    return;
  }

  const btn = document.getElementById("btnGuardarPsicoOAC");
  if (btn) btn.disabled = true;

  try {
    const obraVal = document.getElementById("psiObraSel")?.value || "";
    const payload = {
      obra_id: obraVal ? Number(obraVal) : null,
      estado_geografico: est,
      beneficiario_nombre: document.getElementById("psiBenefNombre").value.trim(),
      beneficiario_cedula: document.getElementById("psiBenefCedula").value.trim() || null,
      edad: document.getElementById("psiEdadInp").value ? Number(document.getElementById("psiEdadInp").value) : null,
      nivel_riesgo: riesgo,
      estatus,
      proxima_sesion: document.getElementById("psiProximaInp").value || null,
      motivo_consulta: document.getElementById("psiMotivoInp").value.trim(),
      notas_confidenciales: document.getElementById("psiNotasInp").value.trim() || null,
      registrado_por_id: auth.sesion.user.id,
      registrado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo
    };

    const { error } = await supabase.from("oac_casos_psicosociales").insert(payload);
    if (error) throw error;

    alert("Ficha confidencial de atención psicosocial guardada.");
    e.target.reset();
    await cargarDatosOAC();
  } catch (err) {
    alert("Error guardando ficha psicosocial: " + (err.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function cargarDatosOAC() {
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  poblarSelectsGeoyObrasOAC();
  const gestor = esGestorOAC(auth);
  document.getElementById("btnToggleFormActOAC")?.classList.toggle("oculto", !puedeRegistrarActividadOAC(auth));

  const consultas = [
    supabase.from("oac_solicitudes").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("oac_actividades").select("*").order("fecha", { ascending: false }).limit(150),
    supabase.rpc("oac_resumen_psicosocial_agregado")
  ];
  if (gestor) {
    consultas.push(supabase.from("oac_casos_psicosociales").select("*").order("created_at", { ascending: false }).limit(150));
  }

  const [resSol, resAct, resPsiAgg, resPsiDet] = await Promise.all(consultas);

  if (resSol?.error) {
    const cont = document.getElementById("contenedorSolicitudesOAC");
    if (cont) {
      cont.innerHTML = `<div class="kpi-box" style="border-top-color:#dc2626;"><small style="color:#dc2626; text-transform:none;">No se pudieron cargar las tablas OAC (${escaparHtml(resSol.error.message)}). Verifica haber ejecutado <strong>sql-bloque5-oac-alertas.sql</strong> en Supabase.</small></div>`;
    }
    return;
  }

  solicitudesOacCache = resSol?.data || [];
  actividadesOacCache = resAct?.data || [];
  if (resPsiAgg?.data && typeof resPsiAgg.data === "object") {
    resumenPsicoAgregado = resPsiAgg.data;
  }
  psicoOacCache = gestor ? (resPsiDet?.data || []) : [];

  actualizarBadgesYKpisOAC();
  renderizarSolicitudesOAC();
  renderizarActividadesOAC();
  renderizarPsicosocialOAC();
  renderizarResumenOAC();
}

function actualizarBadgesYKpisOAC() {
  const abiertas = solicitudesOacCache.filter((s) => ["ABIERTA", "EN_ATENCION"].includes(s.estatus)).length;
  const resueltas = solicitudesOacCache.filter((s) => ["RESUELTA", "CERRADA"].includes(s.estatus)).length;
  const ayudas = actividadesOacCache.reduce((acc, a) => acc + (Number(a.cantidad_ayudas) || 0), 0);
  const personasAct = actividadesOacCache.reduce((acc, a) => acc + (Number(a.personas_atendidas) || 0), 0);
  const familiasAct = actividadesOacCache.reduce((acc, a) => acc + (Number(a.familias_atendidas) || 0), 0);

  const btn = document.getElementById("btnToggleOAC");
  if (btn) {
    btn.innerHTML = abiertas > 0
      ? `Atención Ciudadano (OAC) <span class="badge-pend-oac" title="${abiertas} solicitudes abiertas">${abiertas}</span>`
      : `Atención Ciudadano (OAC)`;
  }

  const tSol = document.getElementById("tabOacSolicitudes");
  const tAct = document.getElementById("tabOacActividades");
  if (tSol) tSol.textContent = `Solicitudes de Atención (${solicitudesOacCache.length})`;
  if (tAct) tAct.textContent = `Jornadas y Ayudas (${actividadesOacCache.length})`;

  const kpiBox = document.getElementById("oacKpisBarra");
  if (kpiBox) {
    kpiBox.innerHTML = `
      <div class="kpi-box" style="${abiertas > 0 ? "border-top-color:#dc2626;" : "border-top-color:#15803d;"}"><small>Solicitudes Abiertas</small><div><strong>${abiertas}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#15803d;"><small>Casos Resueltos / Cerrados</small><div><strong style="color:#15803d;">${resueltas}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#0f2c59;"><small>Jornadas Comunitarias</small><div><strong>${actividadesOacCache.length}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#d4a017;"><small>Familias / Personas en Jornadas</small><div><strong>${familiasAct.toLocaleString("es-VE")} / ${personasAct.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#0d9488;"><small>Ayudas / Dotaciones Entregadas</small><div><strong style="color:#0d9488;">${ayudas.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#0891b2;"><small>Casos Psicosociales (Agregado)</small><div><strong>${Number(resumenPsicoAgregado.total || 0)} (${Number(resumenPsicoAgregado.abiertos || 0)} activos)</strong></div></div>
    `;
  }
}

function renderizarSolicitudesOAC() {
  const cont = document.getElementById("contenedorSolicitudesOAC");
  if (!cont) return;

  const fAlc = document.getElementById("oacFiltroAlcance")?.value || "";
  const fTipo = document.getElementById("oacFiltroTipo")?.value || "";
  const fEst = document.getElementById("oacFiltroEstatus")?.value || "ABIERTAS";
  const auth = obtenerAuth();
  const gestor = esGestorOAC(auth);
  const mapaObras = new Map(obtenerObrasApp().map((o) => [Number(o.id), o]));

  const lista = solicitudesOacCache.filter((s) => {
    if (fAlc === "OBRA" && !s.vinculada_obra) return false;
    if (fAlc === "EXTERNA" && s.vinculada_obra) return false;
    if (fTipo && s.tipo_atencion !== fTipo) return false;
    if (fEst === "ABIERTAS" && !["ABIERTA", "EN_ATENCION"].includes(s.estatus)) return false;
    else if (fEst && fEst !== "ABIERTAS" && s.estatus !== fEst) return false;
    return true;
  });

  if (!lista.length) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">No hay solicitudes de atención social con los filtros actuales.</small></div>`;
    return;
  }

  cont.innerHTML = lista.map((s) => {
    const obra = s.obra_id ? mapaObras.get(Number(s.obra_id)) : null;
    const estInfo = ESTATUS_SOL_OAC[s.estatus] || ESTATUS_SOL_OAC.ABIERTA;
    const prioCls = s.prioridad === "URGENTE" ? "badge-ROJO" : s.prioridad === "ALTA" ? "badge-AMARILLO" : "badge-NEUTRO";
    const ubicTxt = s.vinculada_obra && obra
      ? `${obra.codigo} — ${obra.nombre}${s.bloque_nombre ? ` (${s.bloque_nombre})` : ""}`
      : `Caso Externo · ${VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(s.estado_geografico)] || s.estado_geografico}${s.municipio ? `, Mun. ${s.municipio}` : ""}${s.sector_comunidad ? ` · ${s.sector_comunidad}` : ""}`;
    const adj = Array.isArray(s.adjuntos) ? s.adjuntos : [];
    const gpsLink = s.latitud && s.longitud
      ? `<a href="https://maps.google.com/?q=${s.latitud},${s.longitud}" target="_blank" rel="noopener" style="font-size:0.76rem;">📍 Ver GPS (${Number(s.latitud).toFixed(4)}, ${Number(s.longitud).toFixed(4)})</a>`
      : "";

    const panelGestion = gestor ? `
      <div style="margin-top:10px; padding:10px; border-radius:8px; background:var(--superficie-suave); border:1px solid var(--borde);">
        <strong style="font-size:0.79rem; color:#0f766e; display:block; margin-bottom:6px;">Gestión y Seguimiento OAC</strong>
        <div class="grid-2" style="gap:8px;">
          <select class="sel-oac-est" style="padding:5px 7px; font-size:0.79rem;">
            <option value="ABIERTA" ${s.estatus === "ABIERTA" ? "selected" : ""}>Abierta</option>
            <option value="EN_ATENCION" ${s.estatus === "EN_ATENCION" ? "selected" : ""}>En Atención</option>
            <option value="RESUELTA" ${s.estatus === "RESUELTA" ? "selected" : ""}>Resuelta</option>
            <option value="CERRADA" ${s.estatus === "CERRADA" ? "selected" : ""}>Cerrada</option>
          </select>
          <input type="text" class="inp-oac-ayuda" value="${escaparHtml(s.ayuda_entregada || "")}" placeholder="Ayuda o apoyo entregado..." style="padding:5px 7px; font-size:0.79rem;" />
          <input type="text" class="inp-oac-resp" value="${escaparHtml(s.respuesta_oac || "")}" placeholder="Respuesta / acción realizada por OAC..." style="grid-column:1/-1; padding:5px 7px; font-size:0.79rem;" />
        </div>
        <div style="margin-top:7px; display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn-guardar-gestion-oac" style="background:#0f766e; padding:5px 11px; font-size:0.76rem;">Actualizar Caso</button>
        </div>
      </div>
    ` : (s.respuesta_oac || s.ayuda_entregada ? `
      <div style="margin-top:8px; padding:7px 10px; border-left:3px solid #15803d; background:var(--superficie-suave); font-size:0.79rem;">
        <strong>Seguimiento OAC:</strong> ${escaparHtml(s.respuesta_oac || "En gestión")}
        ${s.ayuda_entregada ? ` · <strong>Ayuda entregada:</strong> ${escaparHtml(s.ayuda_entregada)}` : ""}
      </div>` : "");

    return `
      <div class="oac-card" data-oac-sol-id="${s.id}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
          <div>
            <strong>${escaparHtml(s.codigo_caso || `OAC-${s.id}`)}</strong> ·
            <span class="badge ${prioCls}" style="font-size:0.69rem;">${escaparHtml(s.prioridad)}</span>
            <span class="badge badge-NEUTRO" style="font-size:0.69rem; margin-left:4px;">${escaparHtml(TIPOS_ATENCION_OAC[s.tipo_atencion] || s.tipo_atencion)}</span>
            <div style="font-weight:700; margin-top:4px; font-size:0.9rem;">${escaparHtml(ubicTxt)}</div>
            <small style="color:var(--texto-suave);">
              Beneficiario: <strong>${escaparHtml(s.beneficiario_nombre)}</strong>
              ${s.beneficiario_cedula ? ` (${escaparHtml(s.beneficiario_cedula)})` : ""}
              ${s.beneficiario_telefono ? ` · Tel: ${escaparHtml(s.beneficiario_telefono)}` : ""}
              · Núcleo: ${Number(s.personas_nucleo || 1)} pers.
            </small>
          </div>
          <span class="badge ${estInfo.badge}">${escaparHtml(estInfo.label)}</span>
        </div>

        <div style="margin-top:6px; font-size:0.83rem;">
          ${s.condicion_vulnerabilidad ? `<div><strong>Condición:</strong> ${escaparHtml(s.condicion_vulnerabilidad)}</div>` : ""}
          <div>${escaparHtml(s.descripcion)}</div>
        </div>

        <div style="margin-top:6px; display:flex; gap:12px; flex-wrap:wrap; align-items:center; font-size:0.76rem; color:var(--texto-suave);">
          <span>Reportó: ${escaparHtml(s.solicitado_por_nombre || "—")} (${escaparHtml(s.solicitado_por_rol || "")}) · ${fmtFechaHora(s.created_at)}</span>
          ${gpsLink}
          ${adj.map((a) => `<a href="${escaparHtml(a.url)}" target="_blank" rel="noopener">📎 ${escaparHtml(a.nombre || "Adjunto")}</a>`).join(" ")}
        </div>

        ${panelGestion}
      </div>
    `;
  }).join("");

  cont.querySelectorAll(".btn-guardar-gestion-oac").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".oac-card");
      const id = Number(card?.getAttribute("data-oac-sol-id"));
      const est = card.querySelector(".sel-oac-est")?.value || "ABIERTA";
      const ayuda = card.querySelector(".inp-oac-ayuda")?.value.trim() || null;
      const resp = card.querySelector(".inp-oac-resp")?.value.trim() || null;

      btn.disabled = true;
      const { error } = await supabase
        .from("oac_solicitudes")
        .update({
          estatus: est,
          ayuda_entregada: ayuda,
          respuesta_oac: resp,
          atendido_por_id: auth.sesion?.user?.id || null,
          atendido_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
          atendido_en: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("id", id);
      btn.disabled = false;

      if (error) alert("Error actualizando caso OAC: " + error.message);
      else await cargarDatosOAC();
    });
  });
}

function renderizarActividadesOAC() {
  const cont = document.getElementById("contenedorActividadesOAC");
  if (!cont) return;

  if (!actividadesOacCache.length) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">Aún no hay jornadas comunitarias ni entregas de ayudas registradas.</small></div>`;
    return;
  }

  const mapaObras = new Map(obtenerObrasApp().map((o) => [Number(o.id), o]));
  cont.innerHTML = actividadesOacCache.map((a) => {
    const obra = a.obra_id ? mapaObras.get(Number(a.obra_id)) : null;
    const adj = Array.isArray(a.adjuntos) ? a.adjuntos : [];
    return `
      <div class="oac-card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
          <div>
            <span class="badge badge-VERDE" style="font-size:0.7rem;">${escaparHtml(TIPOS_ACTIVIDAD_OAC[a.tipo_actividad] || a.tipo_actividad)}</span>
            <strong style="margin-left:6px;">${escaparHtml(a.titulo)}</strong>
            <small style="display:block; color:var(--texto-suave); margin-top:3px;">
              ${fmtFechaCorta(a.fecha)} · ${escaparHtml(VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(a.estado_geografico)] || a.estado_geografico)}
              ${obra ? ` · Obra: ${escaparHtml(obra.codigo)} — ${escaparHtml(obra.nombre.slice(0, 52))}` : ""}
            </small>
          </div>
          <div style="text-align:right; font-size:0.78rem;">
            <strong>${Number(a.familias_atendidas || 0)} fam. · ${Number(a.personas_atendidas || 0)} pers.</strong>
            ${Number(a.cantidad_ayudas || 0) > 0 ? `<div style="color:#0d9488; font-weight:700;">${a.cantidad_ayudas} ayuda(s) entregada(s)</div>` : ""}
          </div>
        </div>
        <div style="margin-top:6px; font-size:0.83rem;">${escaparHtml(a.resumen)}</div>
        <div style="margin-top:6px; display:flex; gap:12px; flex-wrap:wrap; font-size:0.76rem; color:var(--texto-suave);">
          ${a.tipo_ayuda_entregada ? `<span><strong>Dotación:</strong> ${escaparHtml(a.tipo_ayuda_entregada)}</span>` : ""}
          ${a.voceria_participante ? `<span><strong>Vocería:</strong> ${escaparHtml(a.voceria_participante)}</span>` : ""}
          <span>Registró: ${escaparHtml(a.registrado_por_nombre || "—")}</span>
          ${adj.map((f) => `<a href="${escaparHtml(f.url)}" target="_blank" rel="noopener">📎 ${escaparHtml(f.nombre || "Soporte")}</a>`).join(" ")}
        </div>
      </div>
    `;
  }).join("");
}

function renderizarPsicosocialOAC() {
  const gestor = esGestorOAC();
  document.getElementById("oacPsicoBloqueoPrivado")?.classList.toggle("oculto", gestor);
  document.getElementById("oacPsicoZonaAutorizada")?.classList.toggle("oculto", !gestor);

  if (!gestor) {
    const stats = document.getElementById("oacPsicoStatsPublico");
    if (stats) {
      stats.innerHTML = `
        <div class="kpi-box"><small>Total Casos Registrados</small><div><strong>${Number(resumenPsicoAgregado.total || 0)}</strong></div></div>
        <div class="kpi-box"><small>En Seguimiento Activo</small><div><strong>${Number(resumenPsicoAgregado.abiertos || 0)}</strong></div></div>
        <div class="kpi-box"><small>Cerrados / Derivados</small><div><strong>${Number(resumenPsicoAgregado.cerrados || 0)}</strong></div></div>
      `;
    }
    return;
  }

  const tbody = document.getElementById("tbodyPsicoOAC");
  if (!tbody) return;
  if (!psicoOacCache.length) {
    tbody.innerHTML = `<tr><td colspan="5">Sin fichas de atención psicosocial registradas aún.</td></tr>`;
    return;
  }

  tbody.innerHTML = psicoOacCache.map((p) => {
    const rCls = p.nivel_riesgo === "CRITICO" || p.nivel_riesgo === "ALTO" ? "badge-ROJO" : p.nivel_riesgo === "MODERADO" ? "badge-AMARILLO" : "badge-VERDE";
    return `
      <tr data-psi-id="${p.id}">
        <td style="white-space:nowrap; font-size:0.79rem;">
          <strong>${escaparHtml(p.codigo_reserva || `PSI-${p.id}`)}</strong>
          <small style="display:block; color:var(--texto-suave);">${fmtFechaCorta(p.created_at)}</small>
        </td>
        <td style="font-size:0.81rem;">
          <strong>${escaparHtml(p.beneficiario_nombre)}</strong>
          ${p.edad ? ` (${p.edad} años)` : ""}
          <small style="display:block; color:var(--texto-suave);">${escaparHtml(p.beneficiario_cedula || "—")} · ${escaparHtml(p.estado_geografico)}</small>
        </td>
        <td style="white-space:nowrap;">
          <span class="badge ${rCls}">${escaparHtml(p.nivel_riesgo)}</span>
          <div style="margin-top:4px;">
            <select class="sel-psi-est" style="padding:3px 6px; font-size:0.75rem;">
              <option value="ABIERTO" ${p.estatus === "ABIERTO" ? "selected" : ""}>Abierto</option>
              <option value="EN_SEGUIMIENTO" ${p.estatus === "EN_SEGUIMIENTO" ? "selected" : ""}>En Seguimiento</option>
              <option value="DERIVADO" ${p.estatus === "DERIVADO" ? "selected" : ""}>Derivado</option>
              <option value="CERRADO" ${p.estatus === "CERRADO" ? "selected" : ""}>Cerrado</option>
            </select>
          </div>
        </td>
        <td style="font-size:0.8rem;">
          <strong>${escaparHtml(p.motivo_consulta)}</strong>
          ${p.notas_confidenciales ? `<small style="display:block; color:var(--texto-suave); margin-top:2px;">${escaparHtml(p.notas_confidenciales)}</small>` : ""}
          ${p.proxima_sesion ? `<small style="display:block; color:#0e7490;">Próxima sesión: ${fmtFechaCorta(p.proxima_sesion)}</small>` : ""}
        </td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn-upd-psi" style="padding:4px 8px; font-size:0.75rem; background:#0e7490;">Guardar</button>
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll(".btn-upd-psi").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tr = btn.closest("tr");
      const id = Number(tr?.getAttribute("data-psi-id"));
      const est = tr.querySelector(".sel-psi-est")?.value || "ABIERTO";
      btn.disabled = true;
      const { error } = await supabase
        .from("oac_casos_psicosociales")
        .update({ estatus: est, updated_at: new Date().toISOString() })
        .eq("id", id);
      btn.disabled = false;
      if (error) alert("Error actualizando ficha: " + error.message);
      else await cargarDatosOAC();
    });
  });
}

function renderizarResumenOAC() {
  const cont = document.getElementById("oacResumenTablas");
  if (!cont) return;

  const porTipo = {};
  for (const s of solicitudesOacCache) {
    const k = TIPOS_ATENCION_OAC[s.tipo_atencion] || s.tipo_atencion || "Otro";
    porTipo[k] = (porTipo[k] || 0) + 1;
  }

  const porEst = {};
  for (const s of solicitudesOacCache) {
    const e = VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(s.estado_geografico)] || s.estado_geografico || "Sin Estado";
    if (!porEst[e]) porEst[e] = { sol: 0, res: 0, act: 0, ayudas: 0 };
    porEst[e].sol += 1;
    if (["RESUELTA", "CERRADA"].includes(s.estatus)) porEst[e].res += 1;
  }
  for (const a of actividadesOacCache) {
    const e = VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(a.estado_geografico)] || a.estado_geografico || "Sin Estado";
    if (!porEst[e]) porEst[e] = { sol: 0, res: 0, act: 0, ayudas: 0 };
    porEst[e].act += 1;
    porEst[e].ayudas += Number(a.cantidad_ayudas) || 0;
  }

  const filasTipo = Object.entries(porTipo).sort((a, b) => b[1] - a[1]);
  const filasEst = Object.entries(porEst).sort((a, b) => (b[1].sol + b[1].act) - (a[1].sol + a[1].act));

  cont.innerHTML = `
    <div class="kpi-box">
      <strong style="display:block; margin-bottom:8px; font-size:0.88rem;">Solicitudes por Tipo de Atención</strong>
      ${filasTipo.length
        ? filasTipo.map(([k, v]) => `<div style="display:flex; justify-content:space-between; padding:5px 0; border-bottom:1px solid var(--borde); font-size:0.82rem;"><span>${escaparHtml(k)}</span><strong>${v}</strong></div>`).join("")
        : `<small style="color:var(--texto-suave);">Sin solicitudes registradas aún.</small>`}
    </div>
    <div class="kpi-box">
      <strong style="display:block; margin-bottom:8px; font-size:0.88rem;">Actividad OAC por Entidad Federal</strong>
      ${filasEst.length
        ? filasEst.map(([k, v]) => `<div style="display:flex; justify-content:space-between; padding:5px 0; border-bottom:1px solid var(--borde); font-size:0.82rem;"><span><strong>${escaparHtml(k)}</strong></span><span>${v.sol} sol. (${v.res} res.) · ${v.act} jorn. · ${v.ayudas} ayudas</span></div>`).join("")
        : `<small style="color:var(--texto-suave);">Sin actividad registrada aún.</small>`}
    </div>
  `;
}

function iniciarModuloOAC() {
  crearInterfazOAC();
  window.FVR_PERMISOS?.reaplicar?.();

  window.addEventListener("fvr:datos-cargados", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    if (obtenerAuth().sesion) cargarDatosOAC();
  });

  window.addEventListener("fvr:auth-cambio", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const panel = document.getElementById("panelOACFVR");
    if (panel && !panel.classList.contains("oculto") && obtenerAuth().sesion) {
      cargarDatosOAC();
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloOAC);
} else {
  iniciarModuloOAC();
}
