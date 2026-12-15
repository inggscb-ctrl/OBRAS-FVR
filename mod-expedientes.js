// mod-expedientes.js — Bloque 3: Expedientes Digitales (Unidad de Contrataciones), Checklist, Visor Modal y Matriz de Pertinencia
import { supabase } from "./supabase-api.js";

const BUCKET_DOCS = "documentos-fvr";
const MAX_MB_DOC = 20;

const CATEGORIAS_DOC = {
  CONTRACTUAL_PRESUPUESTARIO: {
    etiqueta: "Contractual / Presupuestario",
    desc: "Contrato, presupuesto aprobado, fianzas/pólizas, adendums y pagos.",
    badge: "badge-AMARILLO"
  },
  TECNICO_OBRA: {
    etiqueta: "Técnico de Obra",
    desc: "Memoria descriptiva, planos, estudios de suelo, informes patológicos, ensayos y actas de campo.",
    badge: "badge-VERDE"
  },
  DIAGNOSTICO_TERRITORIAL: {
    etiqueta: "Diagnóstico Territorial",
    desc: "Informe de Inspección Estadal, certificados de habitabilidad y soportes de entregas parciales.",
    badge: "badge-NEUTRO"
  },
  GESTION_SOCIAL: {
    etiqueta: "Gestión Social",
    desc: "Actas de jornadas comunitarias, casos sociales y soportes de ayudas entregadas.",
    badge: "badge-BLANCA"
  }
};

const CHECKLIST_ESTANDAR = [
  { tipo: "CONTRATO", nombre: "Contrato de Obra Firmado", categoria: "CONTRACTUAL_PRESUPUESTARIO", obligatorio: true },
  { tipo: "PRESUPUESTO_APROBADO", nombre: "Presupuesto Aprobado", categoria: "CONTRACTUAL_PRESUPUESTARIO", obligatorio: true },
  { tipo: "MEMORIA_DESCRIPTIVA", nombre: "Memoria Descriptiva Base", categoria: "TECNICO_OBRA", obligatorio: true },
  { tipo: "CRONOGRAMA_CONTRACTUAL", nombre: "Cronograma Contractual", categoria: "CONTRACTUAL_PRESUPUESTARIO", obligatorio: true },
  { tipo: "ACTA_INICIO", nombre: "Acta de Inicio de Obra", categoria: "CONTRACTUAL_PRESUPUESTARIO", obligatorio: true },
  { tipo: "POLIZAS_FIANZAS", nombre: "Pólizas y Fianzas Vigentes", categoria: "CONTRACTUAL_PRESUPUESTARIO", obligatorio: true },
  { tipo: "INFORME_ESTADAL", nombre: "Informe de Inspección Estadal", categoria: "DIAGNOSTICO_TERRITORIAL", obligatorio: true },
  { tipo: "ESTUDIOS_ESPECIALES", nombre: "Estudios Especiales / Patológicos", categoria: "TECNICO_OBRA", obligatorio: true }
];

const TIPOS_DOCUMENTO = [
  ...CHECKLIST_ESTANDAR.map((x) => ({ tipo: x.tipo, nombre: x.nombre, categoria: x.categoria })),
  { tipo: "CERTIFICADOS_HABITABILIDAD", nombre: "Certificados de Habitabilidad", categoria: "DIAGNOSTICO_TERRITORIAL" },
  { tipo: "ESTUDIO_SUELOS", nombre: "Estudio de Suelos / Geotecnia", categoria: "TECNICO_OBRA" },
  { tipo: "ENSAYOS_LABORATORIO", nombre: "Ensayos de Laboratorio / Esclerometría", categoria: "TECNICO_OBRA" },
  { tipo: "PLANOS_PROYECTO", nombre: "Planos de Proyecto / As-Built", categoria: "TECNICO_OBRA" },
  { tipo: "ACTA_CAMPO", nombre: "Acta de Campo (Paralización / Reinicio / Recepción)", categoria: "TECNICO_OBRA" },
  { tipo: "ACTA_ENTREGA", nombre: "Acta de Entrega de Viviendas", categoria: "DIAGNOSTICO_TERRITORIAL" },
  { tipo: "ADENDUM", nombre: "Adendum / Modificación Presupuestaria", categoria: "CONTRACTUAL_PRESUPUESTARIO" },
  { tipo: "SOPORTE_SOCIAL", nombre: "Acta / Soporte de Gestión Social", categoria: "GESTION_SOCIAL" },
  { tipo: "OTRO", nombre: "Otro Documento de Soporte", categoria: "TECNICO_OBRA" }
];

const ESTATUS_DOC = {
  FALTANTE: { etiqueta: "Faltante", badge: "badge-ROJO" },
  EN_GESTION: { etiqueta: "En Gestión", badge: "badge-AMARILLO" },
  OBSERVADO: { etiqueta: "Observado", badge: "badge-ROJO" },
  APROBADO: { etiqueta: "Aprobado / Cargado", badge: "badge-VERDE" }
};

let tabExpActiva = "checklist"; // "checklist" | "documentos" | "cargar" | "alertas" | "matriz"
let docsObraCache = [];
let docsGlobalCache = [];
let obrasMapaExp = {};
let docEditandoId = null;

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

function formatearFechaCorta(iso) {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

function formatearTamano(bytes) {
  const b = Number(bytes) || 0;
  if (!b) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
}

function urlSeguraDocumento(url) {
  const s = String(url || "").trim();
  return /^https?:\/\//i.test(s) ? s : "";
}

function diasHastaVencimiento(fechaIso) {
  if (!fechaIso) return null;
  const m = String(fechaIso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const hoy = new Date();
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((target.getTime() - base.getTime()) / 86400000);
}

// ============================================================================
// MATRIZ DE PERTINENCIA Y ACCESO (Plan Maestro v2.1)
// ============================================================================
function estaVinculadoAObra(auth, obra) {
  if (!obra) return false;
  const rol = auth.rolEfectivo;
  if (rol === "CONTRATISTA") {
    return Boolean(auth.contratistaEfectivoId && Number(obra.actores?.contratistaId) === Number(auth.contratistaEfectivoId));
  }
  if (rol === "INSPECCION") {
    return Boolean(auth.inspectoraEfectivaId && Number(obra.actores?.inspectoraId) === Number(auth.inspectoraEfectivaId));
  }
  return rol !== "ANON" && rol !== "PENDIENTE";
}

function puedeVerDocumento(auth, obra, doc) {
  if (!doc) return false;
  const rol = auth.rolEfectivo;
  if (rol === "SUPER_ADMIN") return true;
  if (rol === "ANON" || rol === "PENDIENTE") return false;

  const cat = String(doc.categoria || "TECNICO_OBRA").toUpperCase();
  // Categoría 4: Gestión Social visible para todos los usuarios autenticados
  if (cat === "GESTION_SOCIAL") return true;

  // Verificar relación con la obra para Contratista e Inspección
  if (!estaVinculadoAObra(auth, obra)) return false;

  if (["PRESIDENCIA", "DIRECTOR_GENERAL", "DIRECTORA_CONTRATACIONES", "UNIDAD_CONTRATACIONES", "DIRECTOR_ESTADAL"].includes(rol)) {
    return true;
  }

  if (cat === "TECNICO_OBRA") {
    return ["INSPECCION", "CONTRATISTA"].includes(rol);
  }

  if (cat === "DIAGNOSTICO_TERRITORIAL") {
    if (rol === "INSPECCION") return true;
    if (rol === "CONTRATISTA") return Boolean(doc.compartido_contratista);
    return false;
  }

  if (cat === "CONTRACTUAL_PRESUPUESTARIO") {
    // Contratista e Inspección solo ven documentos contractuales marcados como pertinentes/compartidos para su obra
    if (["CONTRATISTA", "INSPECCION"].includes(rol)) {
      return Boolean(doc.compartido_contratista);
    }
    return false;
  }

  return false;
}

function categoriasPermitidasParaSubir(auth, obra) {
  if (!obra) return [];
  const rol = auth.rolEfectivo;
  if (rol === "SUPER_ADMIN") {
    return ["CONTRACTUAL_PRESUPUESTARIO", "TECNICO_OBRA", "DIAGNOSTICO_TERRITORIAL", "GESTION_SOCIAL"];
  }
  if (["DIRECTORA_CONTRATACIONES", "UNIDAD_CONTRATACIONES"].includes(rol)) {
    return ["CONTRACTUAL_PRESUPUESTARIO", "TECNICO_OBRA"];
  }
  if (rol === "DIRECTOR_ESTADAL") {
    const estObra = String(obra.ubicacion?.estado || "").toUpperCase();
    const esSuEstado = auth.estadoEfectivo === "TODOS" || estObra === auth.estadoEfectivo;
    return esSuEstado ? ["DIAGNOSTICO_TERRITORIAL", "TECNICO_OBRA"] : [];
  }
  if (rol === "INGENIERO_SUPERVISOR") {
    return ["DIAGNOSTICO_TERRITORIAL", "TECNICO_OBRA"];
  }
  if (rol === "INSPECCION") {
    return estaVinculadoAObra(auth, obra) ? ["TECNICO_OBRA"] : [];
  }
  if (rol === "CONTRATISTA") {
    return estaVinculadoAObra(auth, obra) ? ["TECNICO_OBRA"] : [];
  }
  if (rol === "GESTION_SOCIAL") {
    return ["GESTION_SOCIAL"];
  }
  return [];
}

function puedeGestionarEstatusChecklist(auth) {
  return ["SUPER_ADMIN", "DIRECTORA_CONTRATACIONES", "UNIDAD_CONTRATACIONES"].includes(auth.rolEfectivo);
}

function inyectarEstilosExpedientes() {
  if (document.getElementById("estilosModExpedientesFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModExpedientesFVR";
  style.textContent = `
    #btnToggleExpedientes {
      border-bottom: 2.5px solid #f59e0b !important;
      font-weight: 700 !important;
    }

    .tabs-exp-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin: 14px 0 12px;
    }

    .tab-exp-btn {
      padding: 7px 13px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.83rem;
      font-weight: 700;
      cursor: pointer;
    }

    .tab-exp-btn.activa {
      background: var(--primario, #0f2c59);
      color: #ffffff;
      border-color: var(--primario, #0f2c59);
    }

    /* Visor Modal Integrado de Documentos */
    .modal-visor-doc-fvr {
      position: fixed;
      inset: 0;
      background: rgba(9, 29, 60, 0.88);
      backdrop-filter: blur(4px);
      z-index: 10500;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .modal-visor-doc-fvr.oculto {
      display: none !important;
    }

    .visor-doc-caja {
      width: 100%;
      max-width: 1060px;
      height: 88vh;
      background: #ffffff;
      color: #0f172a;
      border-radius: 14px;
      border-top: 5px solid #d4a017;
      box-shadow: 0 26px 65px rgba(0, 0, 0, 0.45);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .visor-doc-topbar {
      padding: 12px 16px;
      background: #f8fafc;
      border-bottom: 1px solid #dbe3ee;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .visor-doc-cuerpo {
      flex: 1;
      background: #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: auto;
      position: relative;
    }

    .visor-doc-cuerpo iframe {
      width: 100%;
      height: 100%;
      border: none;
      background: #ffffff;
    }

    .visor-doc-cuerpo img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
    }

    .visor-doc-fallback {
      background: #ffffff;
      padding: 26px;
      border-radius: 12px;
      text-align: center;
      max-width: 480px;
      box-shadow: 0 10px 28px rgba(15, 44, 89, 0.14);
    }

    .badge-naranja-fvr {
      background: #ffedd5;
      color: #9a3412;
      border-color: #fdba74;
    }

    @media print {
      #panelExpedientesFVR,
      #modalVisorDocFVR {
        display: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function crearInterfazExpedientes() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleExpedientes")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleExpedientes";
    btn.textContent = "Expedientes";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelExpedientesFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarExpedientesBloque3();
      }
    });
  }

  // Modal de Previsualización Integrada antes de Descargar
  if (!document.getElementById("modalVisorDocFVR")) {
    const modal = document.createElement("div");
    modal.id = "modalVisorDocFVR";
    modal.className = "modal-visor-doc-fvr oculto";
    modal.innerHTML = `
      <div class="visor-doc-caja">
        <div class="visor-doc-topbar">
          <div>
            <strong id="visorDocTitulo" style="font-size:1rem; color:#0f2c59;">Documento</strong>
            <div id="visorDocMeta" style="font-size:0.77rem; color:#475569;">—</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <a id="visorDocAbrirNueva" href="#" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
              <button type="button" class="secundario">Abrir en pestaña</button>
            </a>
            <a id="visorDocDescargar" href="#" download style="text-decoration:none;">
              <button type="button" style="background:#0f2c59;">Descargar</button>
            </a>
            <button type="button" id="btnCerrarVisorDoc" class="secundario">✕ Cerrar</button>
          </div>
        </div>
        <div id="visorDocCuerpo" class="visor-doc-cuerpo"></div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("btnCerrarVisorDoc").addEventListener("click", cerrarVisorDocumento);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) cerrarVisorDocumento();
    });
  }

  // Panel Principal de Expedientes
  if (!document.getElementById("panelExpedientesFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelExpedientesFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #d97706;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Control de Expedientes Digitales y Matriz de Pertinencia</h3>
            <small id="expSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <button type="button" id="btnCerrarExpedientes" class="secundario">Cerrar</button>
        </div>

        <div id="expKpisResumen" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="tabs-exp-fvr">
          <button type="button" id="tabExpChecklist" class="tab-exp-btn activa">Checklist Obligatorio</button>
          <button type="button" id="tabExpDocumentos" class="tab-exp-btn">Documentos de la Obra</button>
          <button type="button" id="tabExpCargar" class="tab-exp-btn">Subir / Gestionar Documento</button>
          <button type="button" id="tabExpAlertas" class="tab-exp-btn">Alertas Documentales (Global)</button>
          <button type="button" id="tabExpMatriz" class="tab-exp-btn">Matriz de Pertinencia</button>
        </div>

        <!-- TAB 1: CHECKLIST ESTÁNDAR DE LA OBRA -->
        <div id="vistaExpChecklist">
          <div style="margin-bottom:10px; font-size:0.83rem; color:var(--texto-suave);">
            Lista de chequeo estándar por obra (8 documentos base). Haz clic en <strong>Previsualizar</strong> para revisar antes de descargar, o en <strong>Cargar / Actualizar</strong> según tu rol.
          </div>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Documento Obligatorio</th>
                  <th>Categoría</th>
                  <th>Estatus</th>
                  <th>Archivo / Vencimiento</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyExpChecklist">
                <tr><td colspan="5">Selecciona primero una obra en el menú superior.</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 2: REPOSITORIO FILTRADO POR PERTINENCIA -->
        <div id="vistaExpDocumentos" class="oculto">
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <select id="expFiltroCategoria" style="min-width:210px;">
              <option value="">Todas las categorías permitidas</option>
              ${Object.entries(CATEGORIAS_DOC)
                .map(([k, v]) => `<option value="${k}">${escaparHtml(v.etiqueta)}</option>`)
                .join("")}
            </select>
            <select id="expFiltroEstatus" style="min-width:170px;">
              <option value="">Todos los estatus</option>
              ${Object.entries(ESTATUS_DOC)
                .map(([k, v]) => `<option value="${k}">${escaparHtml(v.etiqueta)}</option>`)
                .join("")}
            </select>
            <input id="expBuscarTexto" type="search" placeholder="Buscar por título, tipo u observación..." style="flex:1; min-width:200px;" />
          </div>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Documento / Tipo</th>
                  <th>Categoría</th>
                  <th>Estatus</th>
                  <th>Subido Por / Fecha</th>
                  <th>Pertinencia / Venc.</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyExpDocumentos">
                <tr><td colspan="6">Selecciona primero una obra en el menú superior.</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 3: FORMULARIO DE CARGA Y GESTIÓN DE ESTATUS -->
        <div id="vistaExpCargar" class="oculto">
          <div id="expAvisoNoCarga" class="oculto" style="padding:12px; border-radius:8px; background:#f1f5f9; color:#475569; font-size:0.86rem;"></div>
          <form id="formExpedienteDoc" style="padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
            <strong id="expFormTitulo" style="display:block; margin-bottom:10px; font-size:0.93rem;">Registrar / Subir Documento al Expediente</strong>
            <div class="grid-2">
              <div>
                <label for="expCategoriaInput">Categoría de Pertinencia *</label>
                <select id="expCategoriaInput" required style="width:100%;"></select>
              </div>
              <div>
                <label for="expTipoInput">Tipo de Documento *</label>
                <select id="expTipoInput" required style="width:100%;">
                  <option value="">— Selecciona tipo de documento —</option>
                  ${TIPOS_DOCUMENTO.map((t) => `<option value="${t.tipo}" data-cat="${t.categoria}">${escaparHtml(t.nombre)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="expTituloInput">Título / Referencia del Documento *</label>
                <input id="expTituloInput" type="text" required placeholder="Ej. Contrato FVR-2026-045 o Estudio de Suelos Torre 2" style="width:100%;" />
              </div>
              <div>
                <label for="expEstatusInput">Estatus Documental *</label>
                <select id="expEstatusInput" required style="width:100%;">
                  <option value="">— Selecciona estatus documental —</option>
                  <option value="APROBADO">Aprobado / Cargado</option>
                  <option value="EN_GESTION">En Gestión (en trámite)</option>
                  <option value="OBSERVADO">Observado (requiere subsanación)</option>
                  <option value="FALTANTE">Faltante (alerta roja)</option>
                </select>
              </div>
              <div>
                <label for="expFechaDocInput">Fecha del Documento</label>
                <input id="expFechaDocInput" type="date" style="width:100%;" />
              </div>
              <div>
                <label for="expFechaVencInput">Fecha de Vencimiento (ej. Pólizas / Fianzas)</label>
                <input id="expFechaVencInput" type="date" style="width:100%;" />
              </div>
              <div>
                <label for="expArchivoInput">Archivo Digital (PDF, Imagen, Word, Excel — máx. ${MAX_MB_DOC} MB)</label>
                <input id="expArchivoInput" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx" style="width:100%; padding:6px;" />
                <small id="expArchivoActualTxt" style="display:block; margin-top:3px; color:var(--texto-suave);">Opcional si registras el estatus "En Gestión" o "Faltante".</small>
              </div>
              <div>
                <label for="expUrlExternaInput">O Enlace URL Alternativo (Drive / Repositorio HTTPS)</label>
                <input id="expUrlExternaInput" type="url" placeholder="https://..." style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="expObservacionInput">Observación / Nota de Control</label>
                <textarea id="expObservacionInput" rows="2" placeholder="Detalles, N° de oficio, requisitos pendientes o motivo de observación..." style="width:100%;"></textarea>
              </div>
            </div>

            <div id="wrapCompartirContratista" style="margin-top:10px;">
              <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-weight:600; color:var(--texto);">
                <input id="expCompartirContratista" type="checkbox" style="width:16px; height:16px;" />
                <span>Habilitar visualización para la Contratista / Inspección asignada a esta obra (si les concierne)</span>
              </label>
            </div>

            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button type="submit" id="btnGuardarDocExp" style="background:#b45309;">Guardar en Expediente</button>
              <button type="button" id="btnCancelarEditDoc" class="secundario oculto">Cancelar Edición</button>
            </div>
          </form>
        </div>

        <!-- TAB 4: TABLERO GLOBAL DE ALERTAS DOCUMENTALES -->
        <div id="vistaExpAlertas" class="oculto">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <select id="expFiltroAlertaGlobal" style="min-width:230px;">
              <option value="TODAS_ALERTAS">Todas las alertas (Faltantes, En Gestión, Observados, Vencidos)</option>
              <option value="VENCIDOS">Solo Pólizas/Documentos Vencidos o por Vencer (≤ 30 días)</option>
              <option value="OBSERVADOS">Solo Observados</option>
              <option value="EN_GESTION">Solo En Gestión</option>
              <option value="FALTANTES">Obras sin documentos cargados aún</option>
            </select>
            <small style="color:var(--texto-suave);">Tablero de control para la Unidad y Dirección de Contrataciones.</small>
          </div>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Obra / Estado</th>
                  <th>Documento / Categoría</th>
                  <th>Alerta / Estatus</th>
                  <th>Vencimiento / Observación</th>
                </tr>
              </thead>
              <tbody id="tbodyExpAlertasGlobal">
                <tr><td colspan="4">Cargando alertas documentales...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 5: MATRIZ DE PERTINENCIA VISUAL -->
        <div id="vistaExpMatriz" class="oculto">
          <p style="font-size:0.84rem; margin:0 0 10px; color:var(--texto-suave);">
            Regla oficial del Plan Maestro v2.1: cada documento se valida combinando <strong>relación directa con la obra</strong> + <strong>pertinencia de categoría</strong>, con previsualización modal previa a la descarga.
          </p>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Categoría Documental</th>
                  <th>Documentos Incluidos</th>
                  <th>Quién Puede Subir</th>
                  <th>Quién Puede Consultar / Previsualizar</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><span class="badge badge-VERDE">1. Técnico de Obra</span></td>
                  <td>Memoria descriptiva, planos, estudios de suelo, patología, ensayos y actas de campo.</td>
                  <td>Contrataciones, Inspección y Contratista asignadas, Director Estadal (su estado) y Super Admin.</td>
                  <td>Todos los vinculados a la obra (incluye Contratista e Inspección asignadas).</td>
                </tr>
                <tr>
                  <td><span class="badge badge-NEUTRO">2. Diagnóstico Territorial</span></td>
                  <td>Informe de Inspección Estadal, certificados de habitabilidad y actas de entregas parciales.</td>
                  <td>Director Estadal (su estado) y Super Admin.</td>
                  <td>Director Estadal, Inspección asignada, Dirección General, Contrataciones, Presidencia y Super Admin <em>(Contratista solo si se marca compartido)</em>.</td>
                </tr>
                <tr>
                  <td><span class="badge badge-AMARILLO">3. Contractual / Presupuestario</span></td>
                  <td>Contrato, presupuesto aprobado, pólizas/fianzas, cronograma contractual, acta de inicio y adendums.</td>
                  <td>Directora de Contrataciones, Unidad de Contrataciones y Super Admin.</td>
                  <td>Contrataciones, Dirección General, Director Estadal, Presidencia y Super Admin <em>(Contratista/Inspección solo si se marca pertinente a su ejecución)</em>.</td>
                </tr>
                <tr>
                  <td><span class="badge badge-BLANCA">4. Gestión Social</span></td>
                  <td>Actas de jornadas comunitarias, casos sociales y soportes de ayudas entregadas.</td>
                  <td>Dirección de Gestión Social y Super Admin.</td>
                  <td><strong>Visible para todos los usuarios autenticados.</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarExpedientes").addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("tabExpChecklist").addEventListener("click", () => cambiarTabExpedientes("checklist"));
    document.getElementById("tabExpDocumentos").addEventListener("click", () => cambiarTabExpedientes("documentos"));
    document.getElementById("tabExpCargar").addEventListener("click", () => cambiarTabExpedientes("cargar"));
    document.getElementById("tabExpAlertas").addEventListener("click", () => cambiarTabExpedientes("alertas"));
    document.getElementById("tabExpMatriz").addEventListener("click", () => cambiarTabExpedientes("matriz"));

    ["expFiltroCategoria", "expFiltroEstatus"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", renderizarTablaDocumentosObra);
    });
    document.getElementById("expBuscarTexto")?.addEventListener("input", renderizarTablaDocumentosObra);
    document.getElementById("expFiltroAlertaGlobal")?.addEventListener("change", renderizarAlertasGlobales);

    document.getElementById("expTipoInput")?.addEventListener("change", (e) => {
      if (!e.target.value) return;
      const opt = e.target.selectedOptions?.[0];
      const catSug = opt?.getAttribute("data-cat");
      const selCat = document.getElementById("expCategoriaInput");
      if (catSug && selCat && Array.from(selCat.options).some((o) => o.value === catSug)) {
        selCat.value = catSug;
      }
      const tit = document.getElementById("expTituloInput");
      if (tit && !tit.value.trim() && opt) {
        tit.value = opt.textContent;
      }
    });

    document.getElementById("formExpedienteDoc").addEventListener("submit", guardarDocumentoExpediente);
    document.getElementById("btnCancelarEditDoc").addEventListener("click", resetearFormularioDoc);
  }
}

function cambiarTabExpedientes(tab) {
  tabExpActiva = tab;
  const mapa = {
    checklist: ["tabExpChecklist", "vistaExpChecklist"],
    documentos: ["tabExpDocumentos", "vistaExpDocumentos"],
    cargar: ["tabExpCargar", "vistaExpCargar"],
    alertas: ["tabExpAlertas", "vistaExpAlertas"],
    matriz: ["tabExpMatriz", "vistaExpMatriz"]
  };
  Object.entries(mapa).forEach(([k, [btnId, vistaId]]) => {
    document.getElementById(btnId)?.classList.toggle("activa", k === tab);
    document.getElementById(vistaId)?.classList.toggle("oculto", k !== tab);
  });
}

function abrirVisorDocumento(doc) {
  const modal = document.getElementById("modalVisorDocFVR");
  const cuerpo = document.getElementById("visorDocCuerpo");
  if (!modal || !cuerpo || !doc) return;

  const url = urlSeguraDocumento(doc.archivo_url);
  if (!url) {
    alert("Este registro no tiene un archivo digital adjunto todavía (estatus: " + doc.estatus + ").");
    return;
  }

  document.getElementById("visorDocTitulo").textContent = doc.titulo || doc.archivo_nombre || "Documento";
  const catInfo = CATEGORIAS_DOC[doc.categoria]?.etiqueta || doc.categoria;
  const estInfo = ESTATUS_DOC[doc.estatus]?.etiqueta || doc.estatus;
  document.getElementById("visorDocMeta").textContent =
    `${catInfo} · ${estInfo} · Subido por: ${doc.subido_por_nombre || "—"} (${formatearFechaCorta(doc.fecha_documento || doc.created_at)}) · ${formatearTamano(doc.archivo_bytes)}`;

  const aNueva = document.getElementById("visorDocAbrirNueva");
  const aDesc = document.getElementById("visorDocDescargar");
  if (aNueva) aNueva.href = url;
  if (aDesc) {
    aDesc.href = url;
    aDesc.setAttribute("download", doc.archivo_nombre || "documento");
  }

  const mime = String(doc.archivo_mime || "").toLowerCase();
  const ext = String(doc.archivo_nombre || url).toLowerCase().split("?")[0];

  if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(ext)) {
    cuerpo.innerHTML = `<img src="${escaparHtml(url)}" alt="${escaparHtml(doc.titulo || "Documento")}" />`;
  } else if (mime.includes("pdf") || /\.pdf$/i.test(ext)) {
    cuerpo.innerHTML = `<iframe src="${escaparHtml(url)}" title="${escaparHtml(doc.titulo || "PDF")}"></iframe>`;
  } else if (/\.(docx?|xlsx?|pptx?)$/i.test(ext)) {
    const officeViewer = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`;
    cuerpo.innerHTML = `<iframe src="${escaparHtml(officeViewer)}" title="${escaparHtml(doc.titulo || "Documento Office")}"></iframe>`;
  } else {
    cuerpo.innerHTML = `
      <div class="visor-doc-fallback">
        <strong style="font-size:1rem; color:#0f2c59;">Vista previa no disponible para este formato</strong>
        <p style="font-size:0.85rem; color:#475569; margin:10px 0 16px;">
          Archivo: <strong>${escaparHtml(doc.archivo_nombre || doc.titulo)}</strong> (${escaparHtml(formatearTamano(doc.archivo_bytes))}).
        </p>
        <a href="${escaparHtml(url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
          <button type="button" style="background:#0f2c59;">Abrir / Descargar Archivo</button>
        </a>
      </div>
    `;
  }

  modal.classList.remove("oculto");
}

function cerrarVisorDocumento() {
  const modal = document.getElementById("modalVisorDocFVR");
  const cuerpo = document.getElementById("visorDocCuerpo");
  if (cuerpo) cuerpo.innerHTML = "";
  modal?.classList.add("oculto");
}

function pintarKpisExpediente(obra, docsVisibles) {
  const box = document.getElementById("expKpisResumen");
  if (!box || !obra) return;

  let aprobadosCheck = 0;
  let enGestionCheck = 0;
  let observadosCheck = 0;
  let faltantesCheck = 0;

  for (const item of CHECKLIST_ESTANDAR) {
    const reg = docsObraCache.find((d) => d.tipo_documento === item.tipo);
    if (!reg || reg.estatus === "FALTANTE") faltantesCheck += 1;
    else if (reg.estatus === "APROBADO") aprobadosCheck += 1;
    else if (reg.estatus === "EN_GESTION") enGestionCheck += 1;
    else if (reg.estatus === "OBSERVADO") observadosCheck += 1;
  }

  const pctComp = Math.round((aprobadosCheck / CHECKLIST_ESTANDAR.length) * 100);
  const vencidos = docsVisibles.filter((d) => {
    const dv = diasHastaVencimiento(d.fecha_vencimiento);
    return dv !== null && dv <= 30;
  }).length;

  box.innerHTML = `
    <div class="kpi-box" style="border-top-color:${pctComp >= 80 ? "#15803d" : pctComp >= 40 ? "#d97706" : "#dc2626"};">
      <small>Completitud Checklist Base</small>
      <div><strong>${aprobadosCheck} / ${CHECKLIST_ESTANDAR.length} (${pctComp}%)</strong></div>
    </div>
    <div class="kpi-box"><small>Docs Visibles (tu Rol)</small><div><strong>${docsVisibles.length}</strong></div></div>
    <div class="kpi-box" style="${faltantesCheck > 0 ? "border-top-color:#dc2626;" : ""}"><small>Faltantes Obligatorios</small><div><strong style="color:${faltantesCheck > 0 ? "#dc2626" : "#15803d"};">${faltantesCheck}</strong></div></div>
    <div class="kpi-box" style="${enGestionCheck + observadosCheck > 0 ? "border-top-color:#d97706;" : ""}"><small>En Gestión / Observados</small><div><strong>${enGestionCheck} / ${observadosCheck}</strong></div></div>
    <div class="kpi-box" style="${vencidos > 0 ? "border-top-color:#dc2626;" : ""}"><small>Pólizas/Docs ≤30d o Venc.</small><div><strong style="color:${vencidos > 0 ? "#dc2626" : "var(--texto)"};">${vencidos}</strong></div></div>
  `;
}

function renderizarChecklistObra(obra) {
  const tbody = document.getElementById("tbodyExpChecklist");
  if (!tbody || !obra) return;

  const auth = obtenerAuth();
  const catsSubida = categoriasPermitidasParaSubir(auth, obra);
  const esGestorCheck = puedeGestionarEstatusChecklist(auth);

  tbody.innerHTML = CHECKLIST_ESTANDAR.map((item) => {
    const doc = docsObraCache.find((d) => d.tipo_documento === item.tipo) || null;
    const est = doc ? doc.estatus : "FALTANTE";
    const estInfo = ESTATUS_DOC[est] || ESTATUS_DOC.FALTANTE;
    const catInfo = CATEGORIAS_DOC[item.categoria] || { etiqueta: item.categoria, badge: "badge-NEUTRO" };
    const visible = doc ? puedeVerDocumento(auth, obra, doc) : true;
    const puedeSubirItem = catsSubida.includes(item.categoria) || esGestorCheck;

    const dv = doc ? diasHastaVencimiento(doc.fecha_vencimiento) : null;
    let vencHtml = "";
    if (dv !== null) {
      if (dv < 0) vencHtml = `<span class="badge badge-ROJO" style="margin-left:4px;">VENCIDO (${Math.abs(dv)} d)</span>`;
      else if (dv <= 30) vencHtml = `<span class="badge badge-AMARILLO" style="margin-left:4px;">Vence en ${dv} d</span>`;
    }

    const badgeCls = est === "OBSERVADO" ? "badge-naranja-fvr" : estInfo.badge;

    return `
      <tr>
        <td>
          <strong>${escaparHtml(item.nombre)}</strong>
          ${doc?.observacion ? `<small style="display:block; color:var(--texto-suave);">${escaparHtml(doc.observacion)}</small>` : ""}
        </td>
        <td><span class="badge ${catInfo.badge}">${escaparHtml(catInfo.etiqueta)}</span></td>
        <td><span class="badge ${badgeCls}">${escaparHtml(estInfo.etiqueta)}</span></td>
        <td style="font-size:0.8rem;">
          ${
            doc && doc.archivo_url
              ? visible
                ? `<strong>${escaparHtml(doc.archivo_nombre || "Archivo adjunto")}</strong>${vencHtml}<small style="display:block; color:var(--texto-suave);">${formatearFechaCorta(doc.fecha_documento || doc.created_at)} · ${formatearTamano(doc.archivo_bytes)}</small>`
                : `<em style="color:var(--texto-suave);">Restringido por Matriz de Pertinencia</em>`
              : `<span style="color:var(--texto-suave);">Sin archivo digital</span>${vencHtml}`
          }
        </td>
        <td style="white-space:nowrap;">
          ${doc && doc.archivo_url && visible ? `<button type="button" class="btn-prev-doc" data-id="${escaparHtml(doc.id)}" style="padding:4px 9px; font-size:0.76rem;">Previsualizar</button>` : ""}
          ${puedeSubirItem ? `<button type="button" class="secundario btn-cargar-check" data-tipo="${escaparHtml(item.tipo)}" data-cat="${escaparHtml(item.categoria)}" data-nombre="${escaparHtml(item.nombre)}" data-docid="${doc ? escaparHtml(doc.id) : ""}" style="padding:4px 8px; font-size:0.76rem; margin-left:4px;">${doc ? "Actualizar" : "Cargar"}</button>` : ""}
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll(".btn-prev-doc").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const doc = docsObraCache.find((d) => Number(d.id) === id);
      if (doc) abrirVisorDocumento(doc);
    });
  });

  tbody.querySelectorAll(".btn-cargar-check").forEach((btn) => {
    btn.addEventListener("click", () => {
      const docId = btn.getAttribute("data-docid");
      if (docId) {
        const doc = docsObraCache.find((d) => Number(d.id) === Number(docId));
        if (doc) {
          cargarDocEnFormularioEdicion(doc);
          cambiarTabExpedientes("cargar");
          return;
        }
      }
      resetearFormularioDoc();
      const tipo = btn.getAttribute("data-tipo");
      const cat = btn.getAttribute("data-cat");
      const nom = btn.getAttribute("data-nombre");
      const selCat = document.getElementById("expCategoriaInput");
      if (selCat && Array.from(selCat.options).some((o) => o.value === cat)) selCat.value = cat;
      document.getElementById("expTipoInput").value = tipo;
      document.getElementById("expTituloInput").value = nom;
      cambiarTabExpedientes("cargar");
    });
  });
}

function renderizarTablaDocumentosObra() {
  const tbody = document.getElementById("tbodyExpDocumentos");
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!tbody || !obra) return;

  const auth = obtenerAuth();
  const fCat = document.getElementById("expFiltroCategoria")?.value || "";
  const fEst = document.getElementById("expFiltroEstatus")?.value || "";
  const q = (document.getElementById("expBuscarTexto")?.value || "").toLowerCase().trim();
  const catsSubida = categoriasPermitidasParaSubir(auth, obra);

  const visibles = docsObraCache.filter((d) => {
    if (!puedeVerDocumento(auth, obra, d)) return false;
    if (fCat && d.categoria !== fCat) return false;
    if (fEst && d.estatus !== fEst) return false;
    if (q && !`${d.titulo || ""} ${d.tipo_documento || ""} ${d.observacion || ""} ${d.archivo_nombre || ""}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  if (!visibles.length) {
    tbody.innerHTML = `<tr><td colspan="6">No hay documentos visibles para tu rol con el filtro actual.</td></tr>`;
    return;
  }

  tbody.innerHTML = visibles
    .map((d) => {
      const catInfo = CATEGORIAS_DOC[d.categoria] || { etiqueta: d.categoria, badge: "badge-NEUTRO" };
      const estInfo = ESTATUS_DOC[d.estatus] || ESTATUS_DOC.APROBADO;
      const badgeCls = d.estatus === "OBSERVADO" ? "badge-naranja-fvr" : estInfo.badge;
      const dv = diasHastaVencimiento(d.fecha_vencimiento);
      const vencTxt =
        dv === null
          ? "Sin vencimiento"
          : dv < 0
          ? `<span style="color:#dc2626; font-weight:700;">Vencido hace ${Math.abs(dv)} d</span>`
          : dv <= 30
          ? `<span style="color:#b45309; font-weight:700;">Vence en ${dv} d</span>`
          : formatearFechaCorta(d.fecha_vencimiento);

      const puedeEditarDoc = auth.rolEfectivo === "SUPER_ADMIN" || catsSubida.includes(d.categoria);
      const puedeEliminarDoc = auth.rolEfectivo === "SUPER_ADMIN";

      return `
        <tr>
          <td>
            <strong>${escaparHtml(d.titulo)}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(d.archivo_nombre || d.tipo_documento)} · ${formatearTamano(d.archivo_bytes)}</small>
            ${d.observacion ? `<small style="display:block; color:#475569; margin-top:2px;">${escaparHtml(d.observacion)}</small>` : ""}
          </td>
          <td><span class="badge ${catInfo.badge}">${escaparHtml(catInfo.etiqueta)}</span></td>
          <td><span class="badge ${badgeCls}">${escaparHtml(estInfo.etiqueta)}</span></td>
          <td style="font-size:0.79rem;">
            <strong>${escaparHtml(d.subido_por_nombre || "—")}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(d.subido_por_rol || "")} · ${formatearFechaCorta(d.fecha_documento || d.created_at)}</small>
          </td>
          <td style="font-size:0.78rem;">
            <div>${d.compartido_contratista ? "Compartido con empresa" : "Uso pertinente por rol"}</div>
            <small style="display:block; color:var(--texto-suave);">${vencTxt}</small>
          </td>
          <td style="white-space:nowrap;">
            ${d.archivo_url ? `<button type="button" class="btn-prev-doc-list" data-id="${escaparHtml(d.id)}" style="padding:4px 8px; font-size:0.75rem;">Previsualizar</button>` : ""}
            ${puedeEditarDoc ? `<button type="button" class="secundario btn-edit-doc-list" data-id="${escaparHtml(d.id)}" style="padding:4px 7px; font-size:0.75rem; margin-left:4px;">Editar</button>` : ""}
            ${puedeEliminarDoc ? `<button type="button" class="secundario btn-del-doc-list" data-id="${escaparHtml(d.id)}" style="padding:4px 7px; font-size:0.75rem; color:#dc2626; margin-left:4px;">Borrar</button>` : ""}
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-prev-doc-list").forEach((btn) => {
    btn.addEventListener("click", () => {
      const doc = docsObraCache.find((d) => Number(d.id) === Number(btn.getAttribute("data-id")));
      if (doc) abrirVisorDocumento(doc);
    });
  });

  tbody.querySelectorAll(".btn-edit-doc-list").forEach((btn) => {
    btn.addEventListener("click", () => {
      const doc = docsObraCache.find((d) => Number(d.id) === Number(btn.getAttribute("data-id")));
      if (doc) {
        cargarDocEnFormularioEdicion(doc);
        cambiarTabExpedientes("cargar");
      }
    });
  });

  tbody.querySelectorAll(".btn-del-doc-list").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const doc = docsObraCache.find((d) => Number(d.id) === id);
      if (!doc || !confirm(`¿Eliminar definitivamente "${doc.titulo}" del expediente?`)) return;
      if (doc.storage_path) {
        await supabase.storage.from(BUCKET_DOCS).remove([doc.storage_path]);
      }
      const { error } = await supabase.from("obras_expediente_documentos").delete().eq("id", id);
      if (error) {
        alert("Error al eliminar: " + error.message);
        return;
      }
      await cargarExpedientesBloque3();
    });
  });
}

function prepararFormularioExpediente(obra) {
  const auth = obtenerAuth();
  const cats = categoriasPermitidasParaSubir(auth, obra);
  const form = document.getElementById("formExpedienteDoc");
  const aviso = document.getElementById("expAvisoNoCarga");
  const selCat = document.getElementById("expCategoriaInput");

  if (!form || !aviso || !selCat) return;

  const puede = cats.length > 0;
  form.classList.toggle("oculto", !puede);
  aviso.classList.toggle("oculto", puede);

  if (!puede) {
    aviso.textContent = `Tu perfil actual (${auth.rolEfectivo}) tiene acceso de consulta y previsualización en esta obra, sin permisos de carga documental.`;
    return;
  }

  const valActual = selCat.value;
  selCat.innerHTML =
    `<option value="">— Selecciona categoría —</option>` +
    cats
      .map((k) => `<option value="${k}">${escaparHtml(CATEGORIAS_DOC[k]?.etiqueta || k)}</option>`)
      .join("");
  selCat.value = valActual && cats.includes(valActual) ? valActual : "";

  const wrapComp = document.getElementById("wrapCompartirContratista");
  if (wrapComp) {
    wrapComp.classList.toggle("oculto", ["CONTRATISTA", "INSPECCION"].includes(auth.rolEfectivo));
  }
}

function resetearFormularioDoc() {
  docEditandoId = null;
  document.getElementById("formExpedienteDoc")?.reset();
  ["expCategoriaInput", "expTipoInput", "expEstatusInput"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  document.getElementById("expFormTitulo").textContent = "Registrar / Subir Documento al Expediente";
  document.getElementById("expArchivoActualTxt").textContent = "Opcional si registras el estatus 'En Gestión' o 'Faltante'.";
  document.getElementById("btnGuardarDocExp").textContent = "Guardar en Expediente";
  document.getElementById("btnCancelarEditDoc")?.classList.add("oculto");
}

function cargarDocEnFormularioEdicion(doc) {
  docEditandoId = Number(doc.id);
  document.getElementById("expFormTitulo").textContent = `Actualizar Documento: ${doc.titulo}`;
  const selCat = document.getElementById("expCategoriaInput");
  if (selCat && Array.from(selCat.options).some((o) => o.value === doc.categoria)) {
    selCat.value = doc.categoria;
  }
  document.getElementById("expTipoInput").value = doc.tipo_documento || "OTRO";
  document.getElementById("expTituloInput").value = doc.titulo || "";
  document.getElementById("expEstatusInput").value = doc.estatus || "APROBADO";
  document.getElementById("expFechaDocInput").value = doc.fecha_documento ? String(doc.fecha_documento).slice(0, 10) : "";
  document.getElementById("expFechaVencInput").value = doc.fecha_vencimiento ? String(doc.fecha_vencimiento).slice(0, 10) : "";
  document.getElementById("expUrlExternaInput").value = doc.storage_path ? "" : (doc.archivo_url || "");
  document.getElementById("expObservacionInput").value = doc.observacion || "";
  document.getElementById("expCompartirContratista").checked = Boolean(doc.compartido_contratista);
  document.getElementById("expArchivoActualTxt").textContent = doc.archivo_nombre
    ? `Archivo actual: ${doc.archivo_nombre} (selecciona otro solo si deseas reemplazarlo).`
    : "Sin archivo digital aún; selecciona un archivo para cargarlo.";
  document.getElementById("btnGuardarDocExp").textContent = "Actualizar Documento";
  document.getElementById("btnCancelarEditDoc")?.classList.remove("oculto");
}

async function guardarDocumentoExpediente(e) {
  e.preventDefault();
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const auth = obtenerAuth();
  const cats = categoriasPermitidasParaSubir(auth, obra);
  if (!obra || !cats.length) {
    alert("No tienes permisos para subir documentos en esta obra.");
    return;
  }

  const categoria = document.getElementById("expCategoriaInput").value;
  const tipoDoc = document.getElementById("expTipoInput").value;
  const estatusDoc = document.getElementById("expEstatusInput").value;
  if (!categoria) {
    alert("Selecciona la categoría de pertinencia.");
    document.getElementById("expCategoriaInput")?.focus();
    return;
  }
  if (!cats.includes(categoria)) {
    alert("Tu rol no está autorizado para subir documentos en esa categoría.");
    return;
  }
  if (!tipoDoc || !estatusDoc) {
    alert("Selecciona el tipo de documento y el estatus documental.");
    return;
  }

  const archivo = document.getElementById("expArchivoInput").files?.[0] || null;
  const urlExterna = document.getElementById("expUrlExternaInput").value.trim();
  const btn = document.getElementById("btnGuardarDocExp");

  if (archivo && archivo.size > MAX_MB_DOC * 1024 * 1024) {
    alert(`El archivo supera el límite de ${MAX_MB_DOC} MB.`);
    return;
  }

  btn.disabled = true;
  try {
    let archivo_url = urlExterna || null;
    let storage_path = null;
    let archivo_nombre = null;
    let archivo_mime = null;
    let archivo_bytes = null;

    if (docEditandoId !== null) {
      const prev = docsObraCache.find((d) => Number(d.id) === docEditandoId);
      if (prev) {
        archivo_url = urlExterna || prev.archivo_url || null;
        storage_path = urlExterna ? null : (prev.storage_path || null);
        archivo_nombre = prev.archivo_nombre || null;
        archivo_mime = prev.archivo_mime || null;
        archivo_bytes = prev.archivo_bytes || null;
      }
    }

    if (archivo) {
      const limpio = archivo.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const ruta = `obra_${obra.id}/${Date.now()}_${limpio}`;
      const { error: errUp } = await supabase.storage
        .from(BUCKET_DOCS)
        .upload(ruta, archivo, { cacheControl: "3600", upsert: false, contentType: archivo.type || undefined });

      if (errUp) {
        throw new Error(`Error subiendo archivo al bucket '${BUCKET_DOCS}': ${errUp.message}`);
      }

      const { data: pub } = supabase.storage.from(BUCKET_DOCS).getPublicUrl(ruta);
      archivo_url = pub?.publicUrl || null;
      storage_path = ruta;
      archivo_nombre = archivo.name;
      archivo_mime = archivo.type || null;
      archivo_bytes = archivo.size || null;
    }

    const payload = {
      obra_id: Number(obra.id),
      categoria,
      tipo_documento: document.getElementById("expTipoInput").value,
      titulo: document.getElementById("expTituloInput").value.trim(),
      estatus: document.getElementById("expEstatusInput").value,
      fecha_documento: document.getElementById("expFechaDocInput").value || null,
      fecha_vencimiento: document.getElementById("expFechaVencInput").value || null,
      observacion: document.getElementById("expObservacionInput").value.trim() || null,
      compartido_contratista: Boolean(document.getElementById("expCompartirContratista").checked),
      archivo_url,
      storage_path,
      archivo_nombre,
      archivo_mime,
      archivo_bytes,
      subido_por_id: auth.sesion?.user?.id || null,
      subido_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      subido_por_rol: auth.rolEfectivo,
      updated_at: new Date().toISOString()
    };

    let errDb = null;
    if (docEditandoId !== null) {
      const { error } = await supabase.from("obras_expediente_documentos").update(payload).eq("id", docEditandoId);
      errDb = error;
    } else {
      const { error } = await supabase.from("obras_expediente_documentos").insert([payload]);
      errDb = error;
    }

    if (errDb) throw new Error(errDb.message);

    alert(docEditandoId !== null ? "Documento actualizado en el expediente." : "Documento guardado en el expediente.");
    resetearFormularioDoc();
    await cargarExpedientesBloque3();
    cambiarTabExpedientes("checklist");
  } catch (err) {
    alert(err.message || "Error guardando documento.");
  } finally {
    btn.disabled = false;
  }
}

function renderizarAlertasGlobales() {
  const tbody = document.getElementById("tbodyExpAlertasGlobal");
  if (!tbody) return;

  const modo = document.getElementById("expFiltroAlertaGlobal")?.value || "TODAS_ALERTAS";
  const auth = obtenerAuth();
  const todasObras = Object.values(obrasMapaExp);

  // Filtrar obras permitidas para este usuario
  const obrasPermitidas = todasObras.filter((o) => estaVinculadoAObra(auth, o));

  if (modo === "FALTANTES") {
    const obrasConDoc = new Set(docsGlobalCache.filter((d) => d.estatus === "APROBADO").map((d) => String(d.obra_id)));
    const sinDocs = obrasPermitidas.filter((o) => !obrasConDoc.has(String(o.id)));
    if (!sinDocs.length) {
      tbody.innerHTML = `<tr><td colspan="4">Todas las obras visibles cuentan al menos con un documento aprobado.</td></tr>`;
      return;
    }
    tbody.innerHTML = sinDocs
      .slice(0, 80)
      .map(
        (o) => `
        <tr>
          <td><strong>${escaparHtml(o.codigo)}</strong> · ${escaparHtml(o.ubicacion?.estado)}<small style="display:block; color:var(--texto-suave);">${escaparHtml(o.nombre.slice(0, 62))}</small></td>
          <td>Expediente Contractual / Técnico Base</td>
          <td><span class="badge badge-ROJO">SIN DOCUMENTOS</span></td>
          <td>Requiere carga de los 8 documentos obligatorios del checklist.</td>
        </tr>
      `
      )
      .join("");
    return;
  }

  const alertas = docsGlobalCache.filter((d) => {
    const obraRef = obrasMapaExp[String(d.obra_id)];
    if (!obraRef || !puedeVerDocumento(auth, obraRef, d)) return false;

    const dv = diasHastaVencimiento(d.fecha_vencimiento);
    const porVencerOVenc = dv !== null && dv <= 30;

    if (modo === "VENCIDOS") return porVencerOVenc;
    if (modo === "OBSERVADOS") return d.estatus === "OBSERVADO";
    if (modo === "EN_GESTION") return d.estatus === "EN_GESTION";
    return d.estatus !== "APROBADO" || porVencerOVenc;
  });

  if (!alertas.length) {
    tbody.innerHTML = `<tr><td colspan="4">Sin alertas documentales registradas bajo este filtro (usa "Obras sin documentos cargados aún" para ver expedientes vacíos).</td></tr>`;
    return;
  }

  tbody.innerHTML = alertas
    .slice(0, 80)
    .map((d) => {
      const o = obrasMapaExp[String(d.obra_id)];
      const estInfo = ESTATUS_DOC[d.estatus] || ESTATUS_DOC.FALTANTE;
      const badgeCls = d.estatus === "OBSERVADO" ? "badge-naranja-fvr" : estInfo.badge;
      const dv = diasHastaVencimiento(d.fecha_vencimiento);
      const vencBadge =
        dv !== null && dv < 0
          ? `<span class="badge badge-ROJO" style="margin-left:4px;">VENCIDO</span>`
          : dv !== null && dv <= 30
          ? `<span class="badge badge-AMARILLO" style="margin-left:4px;">Vence en ${dv} d</span>`
          : "";
      return `
        <tr>
          <td><strong>${escaparHtml(o?.codigo || `OBR-${d.obra_id}`)}</strong> · ${escaparHtml(o?.ubicacion?.estado || "")}<small style="display:block; color:var(--texto-suave);">${escaparHtml((o?.nombre || "").slice(0, 56))}</small></td>
          <td><strong>${escaparHtml(d.titulo)}</strong><small style="display:block; color:var(--texto-suave);">${escaparHtml(CATEGORIAS_DOC[d.categoria]?.etiqueta || d.categoria)}</small></td>
          <td style="white-space:nowrap;"><span class="badge ${badgeCls}">${escaparHtml(estInfo.etiqueta)}</span>${vencBadge}</td>
          <td style="font-size:0.8rem;">${d.fecha_vencimiento ? `Vence: ${formatearFechaCorta(d.fecha_vencimiento)} · ` : ""}${escaparHtml(d.observacion || "—")}</td>
        </tr>
      `;
    })
    .join("");
}

function limpiarPanelExpedientesSinObra() {
  docsObraCache = [];
  resetearFormularioDoc();

  const sub = document.getElementById("expSubtituloObra");
  if (sub) sub.textContent = "Selecciona primero una obra en el menú superior.";

  const kpis = document.getElementById("expKpisResumen");
  if (kpis) kpis.innerHTML = "";

  const tbChk = document.getElementById("tbodyExpChecklist");
  if (tbChk) {
    tbChk.innerHTML = `<tr><td colspan="5">Selecciona primero una obra en el menú superior para consultar su checklist documental.</td></tr>`;
  }

  const tbDocs = document.getElementById("tbodyExpDocumentos");
  if (tbDocs) {
    tbDocs.innerHTML = `<tr><td colspan="6">Selecciona primero una obra en el menú superior para consultar sus documentos.</td></tr>`;
  }

  document.getElementById("formExpedienteDoc")?.classList.add("oculto");
  const aviso = document.getElementById("expAvisoNoCarga");
  if (aviso) {
    aviso.textContent = "Selecciona primero una obra en el menú superior para subir o gestionar documentos en su expediente.";
    aviso.classList.remove("oculto");
  }
}

async function cargarExpedientesBloque3() {
  const estado = window.FVR_APP?.obtenerEstado?.() || {};
  const obra = estado.obraActual || null;
  const todasObras = estado.todas || [];
  obrasMapaExp = Object.fromEntries(todasObras.map((o) => [String(o.id), o]));

  const sub = document.getElementById("expSubtituloObra");
  if (!obra) {
    limpiarPanelExpedientesSinObra();
    const { data: docsGlobal } = await supabase
      .from("obras_expediente_documentos")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(200);
    docsGlobalCache = docsGlobal || [];
    renderizarAlertasGlobales();
    return;
  }

  if (sub) sub.textContent = `Obra seleccionada: ${obra.codigo} — ${obra.nombre}`;

  const [{ data: docsObra, error: errO }, { data: docsGlobal }] = await Promise.all([
    supabase
      .from("obras_expediente_documentos")
      .select("*")
      .eq("obra_id", Number(obra.id))
      .order("created_at", { ascending: false }),
    supabase
      .from("obras_expediente_documentos")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(200)
  ]);

  if (errO) {
    document.getElementById("tbodyExpChecklist").innerHTML = `<tr><td colspan="5">Error cargando expediente: ${escaparHtml(errO.message)}. Verifica haber ejecutado el SQL del Bloque 3.</td></tr>`;
    return;
  }

  docsObraCache = docsObra || [];
  docsGlobalCache = docsGlobal || [];

  const auth = obtenerAuth();
  const docsVisibles = docsObraCache.filter((d) => puedeVerDocumento(auth, obra, d));

  pintarKpisExpediente(obra, docsVisibles);
  renderizarChecklistObra(obra);
  renderizarTablaDocumentosObra();
  prepararFormularioExpediente(obra);
  renderizarAlertasGlobales();
}

inyectarEstilosExpedientes();
crearInterfazExpedientes();

window.addEventListener("fvr:obra-seleccionada", async () => {
  const panel = document.getElementById("panelExpedientesFVR");
  if (panel && !panel.classList.contains("oculto")) {
    resetearFormularioDoc();
    await cargarExpedientesBloque3();
  }
});

window.addEventListener("fvr:auth-cambio", async () => {
  const panel = document.getElementById("panelExpedientesFVR");
  if (panel && !panel.classList.contains("oculto")) {
    await cargarExpedientesBloque3();
  }
});
