// mod-entes-procura.js — Fase 2 (Dominio 2): Obras por Entes Adscritos, Procura de Materiales y Nóminas
// Dir. Procura y Logística de Materiales (Ramón Narváez y Unidad de Apoyo) + Seguimiento FVR.
// Carga bajo demanda para mantener alto rendimiento del núcleo de Obras Contratadas.
import { supabase } from "./supabase-api.js";
import {
  VE_ESTADOS_ETIQUETAS,
  CATEGORIAS_TIPO_OBRA,
  USOS_OBRA_CATALOGO,
  normalizarEstadoVE,
  poblarSelectEstadosVE,
  poblarSelectMunicipiosVE,
  poblarSelectParroquiasVE
} from "./ve-geo.js";

const BUCKET_PROCURA = "documentos-fvr";
const MAX_MB_PROCURA = 20;

const CATEGORIAS_MATERIALES = {
  CEMENTO_AGREGADOS: "Cemento, Arena, Piedra y Agregados",
  ACERO_ESTRUCTURA: "Acero, Cabillas, Mallas y Perfiles",
  BLOQUES_ALBANILERIA: "Bloques, Friso y Albañilería",
  IMPERMEABILIZACION: "Impermeabilización (Manto, Primer, Pintura)",
  PINTURA_ACABADOS: "Pintura, Acabados y Revestimientos",
  ELECTRICIDAD: "Electricidad, Iluminación y Tableros",
  PLOMERIA_SANITARIO: "Plomería, Tuberías, Bombas e Hidroneumáticos",
  ASCENSORES_EQUIPOS: "Ascensores, Repuestos y Equipos Mayores",
  HERRAMIENTAS_EPP: "Herramientas, Equipos y Seguridad (EPP)",
  OTROS_INSUMOS: "Otros Materiales e Insumos"
};

const ESTATUS_PROCURA = {
  SOLICITADA: { label: "Solicitada", badge: "badge-AMARILLO" },
  EN_REVISION: { label: "En Revisión", badge: "badge-AMARILLO" },
  APROBADA: { label: "Aprobada (Por Despachar)", badge: "badge-VERDE" },
  DESPACHADA_PARCIAL: { label: "Despacho Parcial", badge: "badge-AMARILLO" },
  DESPACHADA_TOTAL: { label: "Despachada Total", badge: "badge-VERDE" },
  RECHAZADA: { label: "Rechazada", badge: "badge-ROJO" }
};

const ESTATUS_NOMINA = {
  SOLICITADA: { label: "Solicitada", badge: "badge-AMARILLO" },
  EN_REVISION: { label: "En Revisión", badge: "badge-AMARILLO" },
  APROBADA: { label: "Aprobada (Por Pagar)", badge: "badge-VERDE" },
  PAGADA: { label: "Pagada", badge: "badge-VERDE" },
  OBSERVADA: { label: "Observada", badge: "badge-ROJO" },
  RECHAZADA: { label: "Rechazada", badge: "badge-ROJO" }
};

const ESTATUS_OBRA_ENTE = {
  planificada: "Planificada",
  en_ejecucion: "En ejecución",
  paralizada: "Paralizada",
  culminada: "Culminada",
  entregada: "Entregada"
};

let tabEntesActiva = "obras"; // "obras" | "materiales" | "nominas" | "catalogo"
let entesCatCache = [];
let obrasEntesCache = [];
let procuraCache = [];
let nominasCache = [];
let obraEnteEditandoId = null;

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

function fmtMonto(monto, moneda = "USD") {
  const n = Number(monto) || 0;
  return `${moneda} ${n.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtFecha(iso) {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

function obtenerAuth() {
  return window.FVR_AUTH || { sesion: null, perfil: null, rolEfectivo: "ANON", esSuperAdmin: false };
}

// Obras de Entes Adscritos las cargan los Supervisores asignados (+ DG y Super Admin)
function puedeCargarObrasEntes(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR"].includes(rol);
}

// Avances de Obras de Entes Adscritos los cargan los Responsables del Ente (+ Supervisores, DG y Super Admin)
function puedeCargarAvanceEntes(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR", "RESPONSABLE_ENTE"].includes(rol);
}

// Relación de Nómina y Materiales solicitados/entregados la carga la Dirección de Insumos / Materiales (+ Super Admin)
function puedeCargarInsumosYNomina(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "DIRECTOR_MATERIALES", "UNIDAD_MATERIALES"].includes(rol);
}

function puedeRegistrarEnEntes(auth = obtenerAuth()) {
  return puedeCargarObrasEntes(auth) || puedeCargarInsumosYNomina(auth);
}

function puedeAprobarProcuraYNomina(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "DIRECTOR_MATERIALES", "UNIDAD_MATERIALES", "DIRECTOR_GENERAL", "PRESIDENCIA"].includes(rol);
}

function puedeGestionarCatalogoEntes(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return ["SUPER_ADMIN", "DIRECTOR_MATERIALES", "UNIDAD_MATERIALES", "DIRECTOR_GENERAL"].includes(rol);
}

function convertirObraEnteAFichaMaestra(o, ente) {
  const aptos = Number(o.n_apartamentos) || 0;
  const casas = Number(o.n_casas) || 0;
  const edifs = Number(o.n_edificios) || 0;
  const culm = Number(o.viviendas_culminadas) || 0;
  const entr = Number(o.viviendas_entregadas) || 0;
  const totViv = aptos + casas;
  const sem = String(o.semaforo || "GRIS").toUpperCase();
  const av = Number(o.avance_fisico_pct) || 0;
  const muniParr = [o.municipio, o.parroquia].filter(Boolean).join(" / ") || "—";

  return {
    id: `ENTE_${o.id}`,
    esEnteAdscrito: true,
    codigo: o.codigo_obra || `ENT-${o.id}`,
    nombre: o.nombre || "Obra Ente Adscrito",
    estatus: o.estatus_obra || "en_ejecucion",
    categoriaObra: o.categoria_obra || "Habitabilidad",
    etiqueta: sem,
    etiquetaClase: sem,
    ubicacion: {
      estado: o.estado_geografico || "CARACAS",
      municipioParroquia: muniParr,
      referencia: o.ubicacion_referencia || "—",
      lat: o.latitud ? Number(o.latitud) : null,
      lng: o.longitud ? Number(o.longitud) : null,
      esCoordenadaExacta: Boolean(o.latitud && o.longitud)
    },
    actores: {
      contratista: ente?.nombre || ente?.siglas || "Ente Adscrito",
      inspectora: o.responsable_ente ? `Resp. Ente: ${o.responsable_ente}` : "Dirección de Insumos / Ente",
      ingenieroSupervisor: o.supervisor_fvr_nombre || "Por asignar"
    },
    cronograma: {
      inicio: o.fecha_inicio || "Por definir",
      culminacion: o.fecha_culminacion || "Por definir",
      entrega: "Por definir"
    },
    metricas: {
      avanceNum: av,
      avanceTexto: `${av.toFixed(2).replace(".", ",")}%`,
      edificios: edifs,
      apartamentos: aptos,
      casas,
      totalViviendas: totViv,
      personal: Number(o.cantidad_personal) || 0,
      familias: Number(o.familias_beneficiadas) || 0,
      habitantes: Number(o.habitantes_beneficiados) || 0,
      viviendas: {
        tieneDetalleBloques: totViv > 0,
        total: totViv,
        aptosEnBloques: aptos,
        casasEnBloques: casas,
        sinIntervenir: 0,
        enEjecucion: Math.max(0, totViv - culm),
        culminadas: culm,
        entregadas: entr
      }
    },
    bloques: [],
    fotoPrincipal: "",
    galeriaFotos: []
  };
}

function inyectarEstilosEntesProcura() {
  if (document.getElementById("estilosModEntesProcuraFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosModEntesProcuraFVR";
  st.textContent = `
    #btnToggleEntesProcura {
      border-bottom: 2.5px solid #8b5cf6 !important;
      position: relative;
    }
    .entes-tabs {
      display: flex;
      gap: 7px;
      flex-wrap: wrap;
      margin: 12px 0;
    }
    .entes-tab-btn {
      padding: 7px 13px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
    }
    .entes-tab-btn.activa {
      background: #6d28d9;
      color: #ffffff;
      border-color: #6d28d9;
    }
    .entes-card {
      border: 1px solid var(--borde, #dbe3ee);
      border-radius: 10px;
      padding: 13px 14px;
      margin-bottom: 10px;
      background: var(--superficie, #ffffff);
    }
    .badge-pend-entes {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      margin-left: 6px;
      border-radius: 999px;
      background: #7c3aed;
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 800;
    }
    @media print {
      #panelEntesProcuraFVR { display: none !important; }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazEntesProcura() {
  inyectarEstilosEntesProcura();
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnToggleEntesProcura")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleEntesProcura";
    btn.textContent = "Entes Adscritos / Procura";
    const refBtn = document.getElementById("btnToggleOAC") || document.getElementById("btnTogglePartidas");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btn, refBtn.nextSibling);
    } else {
      barra.appendChild(btn);
    }

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelEntesProcuraFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosEntesProcura();
      }
    });
  }

  if (!document.getElementById("panelEntesProcuraFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelEntesProcuraFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #7c3aed;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Entes Adscritos · Procura de Materiales y Control de Nóminas (Dominio 2)</h3>
            <small style="color:var(--texto-suave);">
              Dir. Procura y Logística de Materiales — Obras ejecutadas por Entes Adscritos (JTEP, GMBNBT, GMVB y otros), aprobación/despacho de materiales y nóminas.
            </small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnRecargarEntesProcura" class="secundario" style="padding:5px 10px; font-size:0.78rem;">Actualizar</button>
            <button type="button" id="btnCerrarEntesProcura" class="secundario">Cerrar</button>
          </div>
        </div>

        <div id="entesKpisBarra" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="entes-tabs">
          <button type="button" id="tabEntesObras" class="entes-tab-btn activa">Obras Entes Adscritos (0)</button>
          <button type="button" id="tabEntesMateriales" class="entes-tab-btn">Procura de Materiales (0)</button>
          <button type="button" id="tabEntesNominas" class="entes-tab-btn">Nóminas Mano de Obra (0)</button>
          <button type="button" id="tabEntesCatalogo" class="entes-tab-btn">Catálogo de Entes (0)</button>
        </div>

        <!-- TAB 1: OBRAS DE ENTES ADSCRITOS -->
        <div id="vistaEntesObras">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <button type="button" id="btnToggleFormObraEnte" style="background:#6d28d9;">+ Registrar Obra de Ente Adscrito</button>
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              <select id="entFiltroEnte" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los Entes Adscritos</option>
              </select>
              <select id="entFiltroEstado" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los Estados</option>
              </select>
              <select id="entFiltroEstatus" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los Estatus</option>
                ${Object.entries(ESTATUS_OBRA_ENTE).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
              </select>
            </div>
          </div>

          <form id="formObraEnteAdscrito" class="oculto" style="padding:14px; border:1px solid #7c3aed; border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
            <strong id="titFormObraEnte" style="display:block; margin-bottom:10px; color:#5b21b6; font-size:0.93rem;">Registrar Obra Ejecutada por Ente Adscrito</strong>
            <div class="grid-2">
              <div>
                <label for="oeEnteSel">Ente Adscrito Ejecutor *</label>
                <select id="oeEnteSel" required style="width:100%;"></select>
              </div>
              <div>
                <label for="oeNombreInp">Nombre de la Obra / Urbanismo *</label>
                <input id="oeNombreInp" type="text" required placeholder="Ej. Rehabilitación Integral Bloque 5 — Urb. ..." style="width:100%;" />
              </div>
              <div>
                <label for="oeCategoriaSel">Tipo de Obra *</label>
                <select id="oeCategoriaSel" required style="width:100%;">
                  <option value="">— Selecciona tipo de obra —</option>
                  ${CATEGORIAS_TIPO_OBRA.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="oeUsoSel">Uso / Destino *</label>
                <select id="oeUsoSel" required style="width:100%;">
                  <option value="">— Selecciona uso / destino —</option>
                  ${USOS_OBRA_CATALOGO.map((u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="oeEstadoSel">Entidad Federal *</label>
                <select id="oeEstadoSel" required style="width:100%;"></select>
              </div>
              <div>
                <label for="oeMuniSel">Municipio *</label>
                <select id="oeMuniSel" required style="width:100%;"></select>
              </div>
              <div>
                <label for="oeParrSel">Parroquia (opcional)</label>
                <select id="oeParrSel" style="width:100%;"></select>
              </div>
              <div>
                <label for="oeRefInp">Dirección / Referencia</label>
                <input id="oeRefInp" type="text" placeholder="Sector / Av. / Punto de referencia" style="width:100%;" />
              </div>
              <div>
                <label for="oeEstatusSel">Estatus Operativo *</label>
                <select id="oeEstatusSel" required style="width:100%;">
                  <option value="">— Selecciona estatus —</option>
                  ${Object.entries(ESTATUS_OBRA_ENTE).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="oeSemaforoSel">Etiqueta de Habitabilidad *</label>
                <select id="oeSemaforoSel" required style="width:100%;">
                  <option value="">— Selecciona etiqueta —</option>
                  <option value="GRIS">GRIS — Pendiente CPH</option>
                  <option value="ROJO">ROJA — Crítico (CPH)</option>
                  <option value="AMARILLO">AMARILLA — Alerta (CPH)</option>
                  <option value="VERDE">VERDE — Habitable (CPH)</option>
                  <option value="BLANCA">BLANCA — Cert. Habitabilidad FVR</option>
                </select>
              </div>
              <div>
                <label for="oeAvanceInp">% Avance Físico (0 a 100)</label>
                <input id="oeAvanceInp" type="number" min="0" max="100" step="0.01" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oePersonalInp">Personal en Obra</label>
                <input id="oePersonalInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeEdifInp">Edificios / Bloques</label>
                <input id="oeEdifInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeAptosInp">Apartamentos</label>
                <input id="oeAptosInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeCasasInp">Casas</label>
                <input id="oeCasasInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeVivCulmInp">Viviendas Culminadas</label>
                <input id="oeVivCulmInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeVivEntrInp">Viviendas Entregadas</label>
                <input id="oeVivEntrInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeFamiliasInp">Familias Beneficiadas</label>
                <input id="oeFamiliasInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeHabitantesInp">Habitantes Beneficiados</label>
                <input id="oeHabitantesInp" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="oeRespNombreInp">Responsable del Ente</label>
                <input id="oeRespNombreInp" type="text" placeholder="Nombre del coordinador en obra" style="width:100%;" />
              </div>
              <div>
                <label for="oeRespTlfInp">Teléfono del Responsable</label>
                <input id="oeRespTlfInp" type="tel" placeholder="0414-0000000" style="width:100%;" />
              </div>
              <div>
                <label for="oeSupFvrInp">Ingeniero Supervisor FVR</label>
                <input id="oeSupFvrInp" type="text" placeholder="Nombre del supervisor FVR asignado" style="width:100%;" />
              </div>
              <div>
                <label for="oeInicioInp">Fecha de Inicio</label>
                <input id="oeInicioInp" type="date" style="width:100%;" />
              </div>
              <div>
                <label for="oeCulmInp">Fecha Estimada de Culminación</label>
                <input id="oeCulmInp" type="date" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="oeObsInp">Observaciones / Alcance Técnico</label>
                <textarea id="oeObsInp" rows="2" placeholder="Alcance, frentes activos y requerimientos..." style="width:100%;"></textarea>
              </div>
            </div>
            <div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
              <button type="submit" id="btnGuardarObraEnte" style="background:#6d28d9;">Guardar Obra de Ente Adscrito</button>
              <button type="button" id="btnCancelarObraEnte" class="secundario">Cancelar</button>
            </div>
          </form>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Código / Ente</th>
                  <th>Obra y Ubicación</th>
                  <th>Etiqueta / Estatus</th>
                  <th>Avance</th>
                  <th>Viviendas (Culm./Entr.)</th>
                  <th>Personal / Fam.</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyObrasEntes">
                <tr><td colspan="7">Cargando obras de Entes Adscritos...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 2: PROCURA DE MATERIALES E INSUMOS -->
        <div id="vistaEntesMateriales" class="oculto">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <button type="button" id="btnToggleFormProcura" style="background:#0f2c59;">+ Nueva Solicitud de Material / Insumo</button>
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              <select id="matFiltroEnte" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los Entes Adscritos</option>
              </select>
              <select id="matFiltroEstatus" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los Estatus</option>
                ${Object.entries(ESTATUS_PROCURA).map(([k, v]) => `<option value="${k}">${escaparHtml(v.label)}</option>`).join("")}
              </select>
            </div>
          </div>

          <form id="formNuevaProcura" class="oculto" style="padding:14px; border:1px solid var(--primario); border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
            <strong style="display:block; margin-bottom:10px; color:var(--primario); font-size:0.93rem;">Solicitar Procura de Materiales / Insumos para Obra de Ente Adscrito</strong>
            <div class="grid-2">
              <div style="grid-column: 1 / -1;">
                <label for="matObraEnteSel">Obra de Ente Adscrito *</label>
                <select id="matObraEnteSel" required style="width:100%;"></select>
              </div>
              <div>
                <label for="matCatSel">Categoría del Material *</label>
                <select id="matCatSel" required style="width:100%;">
                  <option value="">— Selecciona categoría —</option>
                  ${Object.entries(CATEGORIAS_MATERIALES).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="matDescInp">Descripción del Material / Insumo *</label>
                <input id="matDescInp" type="text" required placeholder="Ej. Cemento Gris Portland Tipo I 42.5 kg" style="width:100%;" />
              </div>
              <div>
                <label for="matUnidadInp">Unidad de Medida *</label>
                <input id="matUnidadInp" type="text" required placeholder="Ej. Sacos, m³, Galones, Rollos, Piezas" style="width:100%;" />
              </div>
              <div>
                <label for="matCantSolInp">Cantidad Solicitada *</label>
                <input id="matCantSolInp" type="number" step="0.01" min="0.01" required style="width:100%;" />
              </div>
              <div>
                <label for="matMonedaSel">Moneda *</label>
                <select id="matMonedaSel" required style="width:100%;">
                  <option value="">— Selecciona moneda —</option>
                  <option value="USD">USD ($)</option>
                  <option value="VES">VES (Bs.)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              <div>
                <label for="matMontoInp">Monto Referencial Estimado</label>
                <input id="matMontoInp" type="number" step="0.01" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="matSoporteInp">Requisición / Presupuesto (PDF, Excel o Foto, opcional)</label>
                <input id="matSoporteInp" type="file" accept=".pdf,.xls,.xlsx,.doc,.docx,image/*" style="width:100%;" />
              </div>
              <div>
                <label for="matObsInp">Observaciones / Frente de Uso</label>
                <input id="matObsInp" type="text" placeholder="Ej. Para friso Torre 2 y reparación de losas" style="width:100%;" />
              </div>
            </div>
            <div style="margin-top:10px; display:flex; gap:8px;">
              <button type="submit" id="btnGuardarProcura" style="background:#0f2c59;">Registrar Solicitud de Material</button>
              <button type="button" id="btnCancelarProcura" class="secundario">Cancelar</button>
            </div>
          </form>

          <div id="contenedorProcuraLista"></div>
        </div>

        <!-- TAB 3: NÓMINAS DE MANO DE OBRA -->
        <div id="vistaEntesNominas" class="oculto">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <button type="button" id="btnToggleFormNomina" style="background:#0d9488;">+ Registrar Solicitud de Nómina</button>
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              <select id="nomFiltroEnte" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los Entes Adscritos</option>
              </select>
              <select id="nomFiltroEstatus" style="padding:5px 8px; font-size:0.8rem;">
                <option value="">Todos los Estatus</option>
                ${Object.entries(ESTATUS_NOMINA).map(([k, v]) => `<option value="${k}">${escaparHtml(v.label)}</option>`).join("")}
              </select>
            </div>
          </div>

          <form id="formNuevaNomina" class="oculto" style="padding:14px; border:1px solid #0d9488; border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
            <strong style="display:block; margin-bottom:10px; color:#0f766e; font-size:0.93rem;">Registrar Nómina de Mano de Obra para Aprobación FVR</strong>
            <div class="grid-2">
              <div style="grid-column: 1 / -1;">
                <label for="nomObraEnteSel">Obra de Ente Adscrito *</label>
                <select id="nomObraEnteSel" required style="width:100%;"></select>
              </div>
              <div>
                <label for="nomPeriodoTipoSel">Periodicidad *</label>
                <select id="nomPeriodoTipoSel" required style="width:100%;">
                  <option value="">— Selecciona periodicidad —</option>
                  <option value="SEMANAL">Semanal</option>
                  <option value="QUINCENAL">Quincenal</option>
                  <option value="MENSUAL">Mensual</option>
                  <option value="BONO_ESPECIAL">Bono / Pago Especial</option>
                </select>
              </div>
              <div>
                <label for="nomPeriodoEtiqInp">Identificador del Período *</label>
                <input id="nomPeriodoEtiqInp" type="text" required placeholder="Ej. Semana 50 (08/12 al 14/12/2026)" style="width:100%;" />
              </div>
              <div>
                <label for="nomDesdeInp">Desde</label>
                <input id="nomDesdeInp" type="date" style="width:100%;" />
              </div>
              <div>
                <label for="nomHastaInp">Hasta</label>
                <input id="nomHastaInp" type="date" style="width:100%;" />
              </div>
              <div>
                <label for="nomTrabajadoresInp">Cantidad de Trabajadores *</label>
                <input id="nomTrabajadoresInp" type="number" min="1" required style="width:100%;" />
              </div>
              <div>
                <label for="nomMonedaSel">Moneda *</label>
                <select id="nomMonedaSel" required style="width:100%;">
                  <option value="">— Selecciona moneda —</option>
                  <option value="VES">VES (Bs.)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div>
                <label for="nomMontoSolInp">Monto Solicitado *</label>
                <input id="nomMontoSolInp" type="number" step="0.01" min="0" required style="width:100%;" />
              </div>
              <div>
                <label for="nomSoporteInp">Relación de Nómina / Asistencia (PDF o Excel, opcional)</label>
                <input id="nomSoporteInp" type="file" accept=".pdf,.xls,.xlsx,.doc,.docx,image/*" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="nomObsInp">Observaciones / Cuadrillas Incluidas</label>
                <input id="nomObsInp" type="text" placeholder="Ej. Cuadrilla albañilería, electricistas y ayudantes" style="width:100%;" />
              </div>
            </div>
            <div style="margin-top:10px; display:flex; gap:8px;">
              <button type="submit" id="btnGuardarNomina" style="background:#0d9488;">Registrar Nómina para Aprobación</button>
              <button type="button" id="btnCancelarNomina" class="secundario">Cancelar</button>
            </div>
          </form>

          <div id="contenedorNominasLista"></div>
        </div>

        <!-- TAB 4: CATÁLOGO DINÁMICO DE ENTES ADSCRITOS -->
        <div id="vistaEntesCatalogo" class="oculto">
          <form id="formNuevoEnteCat" class="oculto" style="padding:14px; border:1px solid #7c3aed; border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
            <strong style="display:block; margin-bottom:10px; color:#5b21b6; font-size:0.92rem;">Agregar Nuevo Ente Adscrito u Organismo al Catálogo</strong>
            <div class="grid-2">
              <div>
                <label for="catEnteNombreInp">Nombre del Ente / Organismo *</label>
                <input id="catEnteNombreInp" type="text" required placeholder="Ej. Ministerio / Corporación / Misión" style="width:100%;" />
              </div>
              <div>
                <label for="catEnteSiglasInp">Siglas</label>
                <input id="catEnteSiglasInp" type="text" placeholder="Ej. GMBNBT / JTEP" style="width:100%;" />
              </div>
              <div>
                <label for="catEnteEnlaceInp">Enlace / Coordinador Principal</label>
                <input id="catEnteEnlaceInp" type="text" placeholder="Nombre y Apellido" style="width:100%;" />
              </div>
              <div>
                <label for="catEnteTlfInp">Teléfono de Enlace</label>
                <input id="catEnteTlfInp" type="tel" placeholder="0414-0000000" style="width:100%;" />
              </div>
            </div>
            <div style="margin-top:10px;">
              <button type="submit" id="btnGuardarCatEnte" style="background:#6d28d9;">Agregar al Catálogo</button>
            </div>
          </form>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Ente Adscrito / Siglas</th>
                  <th>Enlace / Contacto</th>
                  <th>Obras Registradas</th>
                  <th>Procuras / Nóminas</th>
                  <th>Estatus</th>
                </tr>
              </thead>
              <tbody id="tbodyCatalogoEntes">
                <tr><td colspan="5">Cargando catálogo de entes...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    enlazarEventosEntesProcura();
  }
}

function enlazarEventosEntesProcura() {
  document.getElementById("btnCerrarEntesProcura")?.addEventListener("click", () => {
    document.getElementById("panelEntesProcuraFVR")?.classList.add("oculto");
  });
  document.getElementById("btnRecargarEntesProcura")?.addEventListener("click", cargarDatosEntesProcura);

  document.getElementById("tabEntesObras")?.addEventListener("click", () => cambiarTabEntes("obras"));
  document.getElementById("tabEntesMateriales")?.addEventListener("click", () => cambiarTabEntes("materiales"));
  document.getElementById("tabEntesNominas")?.addEventListener("click", () => cambiarTabEntes("nominas"));
  document.getElementById("tabEntesCatalogo")?.addEventListener("click", () => cambiarTabEntes("catalogo"));

  document.getElementById("btnToggleFormObraEnte")?.addEventListener("click", () => {
    const f = document.getElementById("formObraEnteAdscrito");
    if (!f) return;
    if (f.classList.contains("oculto")) {
      limpiarFormObraEnte();
      f.classList.remove("oculto");
    } else {
      f.classList.add("oculto");
    }
  });
  document.getElementById("btnCancelarObraEnte")?.addEventListener("click", () => {
    limpiarFormObraEnte();
    document.getElementById("formObraEnteAdscrito")?.classList.add("oculto");
  });

  document.getElementById("oeEstadoSel")?.addEventListener("change", (e) => {
    const selM = document.getElementById("oeMuniSel");
    const selP = document.getElementById("oeParrSel");
    poblarSelectMunicipiosVE(selM, e.target.value, "");
    poblarSelectParroquiasVE(selP, e.target.value, selM?.value || "", "", { opcional: true });
  });
  document.getElementById("oeMuniSel")?.addEventListener("change", (e) => {
    const est = document.getElementById("oeEstadoSel")?.value || "";
    poblarSelectParroquiasVE(document.getElementById("oeParrSel"), est, e.target.value, "", { opcional: true });
  });

  ["entFiltroEnte", "entFiltroEstado", "entFiltroEstatus"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", renderizarTablaObrasEntes);
  });
  document.getElementById("formObraEnteAdscrito")?.addEventListener("submit", guardarObraEnte);

  document.getElementById("btnToggleFormProcura")?.addEventListener("click", () => {
    const f = document.getElementById("formNuevaProcura");
    if (!f) return;
    f.classList.toggle("oculto");
    if (!f.classList.contains("oculto")) poblarSelectsObrasEntesEnFormularios();
  });
  document.getElementById("btnCancelarProcura")?.addEventListener("click", () => {
    document.getElementById("formNuevaProcura")?.reset();
    document.getElementById("formNuevaProcura")?.classList.add("oculto");
  });
  ["matFiltroEnte", "matFiltroEstatus"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", renderizarListaProcura);
  });
  document.getElementById("formNuevaProcura")?.addEventListener("submit", guardarNuevaProcura);

  document.getElementById("btnToggleFormNomina")?.addEventListener("click", () => {
    const f = document.getElementById("formNuevaNomina");
    if (!f) return;
    f.classList.toggle("oculto");
    if (!f.classList.contains("oculto")) poblarSelectsObrasEntesEnFormularios();
  });
  document.getElementById("btnCancelarNomina")?.addEventListener("click", () => {
    document.getElementById("formNuevaNomina")?.reset();
    document.getElementById("formNuevaNomina")?.classList.add("oculto");
  });
  ["nomFiltroEnte", "nomFiltroEstatus"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", renderizarListaNominas);
  });
  document.getElementById("formNuevaNomina")?.addEventListener("submit", guardarNuevaNomina);

  document.getElementById("formNuevoEnteCat")?.addEventListener("submit", guardarNuevoEnteCatalogo);
}

function cambiarTabEntes(tab) {
  tabEntesActiva = tab;
  const mapa = {
    obras: ["tabEntesObras", "vistaEntesObras"],
    materiales: ["tabEntesMateriales", "vistaEntesMateriales"],
    nominas: ["tabEntesNominas", "vistaEntesNominas"],
    catalogo: ["tabEntesCatalogo", "vistaEntesCatalogo"]
  };
  Object.entries(mapa).forEach(([k, [bId, vId]]) => {
    document.getElementById(bId)?.classList.toggle("activa", k === tab);
    document.getElementById(vId)?.classList.toggle("oculto", k !== tab);
  });
}

function poblarSelectsEntesYGeo() {
  const activos = entesCatCache.filter((e) => e.activo !== false);
  const optsEnteForm =
    `<option value="">— Selecciona un Ente Adscrito —</option>` +
    activos.map((e) => `<option value="${e.id}">${escaparHtml(e.nombre)}${e.siglas ? ` (${escaparHtml(e.siglas)})` : ""}</option>`).join("");

  const optsEnteFiltro =
    `<option value="">Todos los Entes Adscritos</option>` +
    entesCatCache.map((e) => `<option value="${e.id}">${escaparHtml(e.nombre)}</option>`).join("");

  const selOe = document.getElementById("oeEnteSel");
  if (selOe) {
    const prev = selOe.value;
    selOe.innerHTML = optsEnteForm;
    selOe.value = prev && activos.some((e) => String(e.id) === prev) ? prev : "";
  }

  ["entFiltroEnte", "matFiltroEnte", "nomFiltroEnte"].forEach((id) => {
    const s = document.getElementById(id);
    if (s) {
      const prev = s.value;
      s.innerHTML = optsEnteFiltro;
      s.value = prev;
    }
  });

  const selFiltroEst = document.getElementById("entFiltroEstado");
  if (selFiltroEst && selFiltroEst.options.length < 24) {
    poblarSelectEstadosVE(selFiltroEst, { incluirTodos: true, valorTodos: "", etiquetaTodos: "Todos los Estados" });
  }

  const selOeEst = document.getElementById("oeEstadoSel");
  if (selOeEst && selOeEst.options.length < 24) {
    poblarSelectEstadosVE(selOeEst, { incluirTodos: false, valorActual: "" });
  }
  const selOeMun = document.getElementById("oeMuniSel");
  const selOePar = document.getElementById("oeParrSel");
  if (selOeMun && !selOeMun.options.length) {
    poblarSelectMunicipiosVE(selOeMun, selOeEst?.value || "", "");
    poblarSelectParroquiasVE(selOePar, selOeEst?.value || "", selOeMun?.value || "", "", { opcional: true });
  }

  poblarSelectsObrasEntesEnFormularios();
}

function poblarSelectsObrasEntesEnFormularios() {
  const mapaEntes = new Map(entesCatCache.map((e) => [Number(e.id), e]));
  const opts =
    `<option value="">— Selecciona una obra de Ente Adscrito (${obrasEntesCache.length} disponibles) —</option>` +
    obrasEntesCache
      .map((o) => {
        const ente = mapaEntes.get(Number(o.ente_id));
        const siglas = ente?.siglas || ente?.nombre || "Ente";
        return `<option value="${o.id}">${escaparHtml(o.codigo_obra || `ENT-${o.id}`)} · ${escaparHtml(siglas)} — ${escaparHtml(o.estado_geografico)} — ${escaparHtml(o.nombre.slice(0, 62))}</option>`;
      })
      .join("");

  ["matObraEnteSel", "nomObraEnteSel"].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = opts;
      sel.value = prev && obrasEntesCache.some((o) => String(o.id) === prev) ? prev : "";
    }
  });
}

function limpiarFormObraEnte() {
  obraEnteEditandoId = null;
  document.getElementById("formObraEnteAdscrito")?.reset();
  ["oeEnteSel", "oeCategoriaSel", "oeUsoSel", "oeEstadoSel", "oeEstatusSel", "oeSemaforoSel"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  poblarSelectMunicipiosVE(document.getElementById("oeMuniSel"), "", "");
  poblarSelectParroquiasVE(document.getElementById("oeParrSel"), "", "", "", { opcional: true });
  const tit = document.getElementById("titFormObraEnte");
  const btn = document.getElementById("btnGuardarObraEnte");
  if (tit) tit.textContent = "Registrar Obra Ejecutada por Ente Adscrito";
  if (btn) btn.textContent = "Guardar Obra de Ente Adscrito";
}

async function subirArchivoProcura(file, subcarpeta) {
  if (!file) return null;
  if (file.size > MAX_MB_PROCURA * 1024 * 1024) {
    throw new Error(`El archivo supera el límite de ${MAX_MB_PROCURA} MB.`);
  }
  const limpio = String(file.name || "soporte").replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `entes_procura/${subcarpeta}/${Date.now()}_${limpio}`;
  const { error } = await supabase.storage.from(BUCKET_PROCURA).upload(path, file, { upsert: false });
  if (error) throw new Error("Error subiendo archivo: " + error.message);
  const { data } = supabase.storage.from(BUCKET_PROCURA).getPublicUrl(path);
  return { url: data?.publicUrl || "", nombre: file.name };
}

async function guardarObraEnte(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  const enteId = Number(document.getElementById("oeEnteSel")?.value || 0);
  const cat = document.getElementById("oeCategoriaSel")?.value || "";
  const uso = document.getElementById("oeUsoSel")?.value || "";
  const est = document.getElementById("oeEstadoSel")?.value || "";
  const mun = document.getElementById("oeMuniSel")?.value || "";
  const estatus = document.getElementById("oeEstatusSel")?.value || "";
  const sem = document.getElementById("oeSemaforoSel")?.value || "";

  if (!enteId || !cat || !uso || !est || !mun || !estatus || !sem) {
    alert("Completa todos los desplegables obligatorios (Ente, Tipo, Uso, Estado, Municipio, Estatus y Etiqueta).");
    return;
  }

  const culm = Number(document.getElementById("oeVivCulmInp").value) || 0;
  const entr = Number(document.getElementById("oeVivEntrInp").value) || 0;
  if (entr > culm) {
    alert("Las viviendas entregadas no pueden superar a las viviendas culminadas.");
    return;
  }

  const payload = {
    ente_id: enteId,
    nombre: document.getElementById("oeNombreInp").value.trim(),
    categoria_obra: cat,
    uso_edificacion: uso,
    estado_geografico: est,
    municipio: mun,
    parroquia: document.getElementById("oeParrSel")?.value || null,
    ubicacion_referencia: document.getElementById("oeRefInp").value.trim() || null,
    estatus_obra: estatus,
    semaforo: sem,
    avance_fisico_pct: Math.min(100, Math.max(0, Number(document.getElementById("oeAvanceInp").value) || 0)),
    n_edificios: Number(document.getElementById("oeEdifInp").value) || 0,
    n_apartamentos: Number(document.getElementById("oeAptosInp").value) || 0,
    n_casas: Number(document.getElementById("oeCasasInp").value) || 0,
    viviendas_culminadas: culm,
    viviendas_entregadas: entr,
    familias_beneficiadas: Number(document.getElementById("oeFamiliasInp").value) || 0,
    habitantes_beneficiados: Number(document.getElementById("oeHabitantesInp").value) || 0,
    cantidad_personal: Number(document.getElementById("oePersonalInp").value) || 0,
    responsable_ente: document.getElementById("oeRespNombreInp").value.trim() || null,
    responsable_telefono: document.getElementById("oeRespTlfInp").value.trim() || null,
    supervisor_fvr_nombre: document.getElementById("oeSupFvrInp").value.trim() || null,
    fecha_inicio: document.getElementById("oeInicioInp").value || null,
    fecha_culminacion: document.getElementById("oeCulmInp").value || null,
    observaciones: document.getElementById("oeObsInp").value.trim() || null,
    updated_at: new Date().toISOString()
  };

  if (obraEnteEditandoId === null) {
    payload.registrado_por_id = auth.sesion.user.id;
    payload.registrado_por_nombre = auth.perfil?.nombre_completo || auth.rolEfectivo;
  }

  const btn = document.getElementById("btnGuardarObraEnte");
  if (btn) btn.disabled = true;
  const { error } = obraEnteEditandoId !== null
    ? await supabase.from("obras_entes_adscritos").update(payload).eq("id", obraEnteEditandoId)
    : await supabase.from("obras_entes_adscritos").insert(payload);
  if (btn) btn.disabled = false;

  if (error) {
    alert("Error guardando obra de ente adscrito: " + error.message);
    return;
  }

  alert(obraEnteEditandoId !== null ? "Obra actualizada." : "Obra de Ente Adscrito registrada exitosamente.");
  limpiarFormObraEnte();
  document.getElementById("formObraEnteAdscrito")?.classList.add("oculto");
  await cargarDatosEntesProcura();
}

async function guardarNuevaProcura(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  const obraEnteId = Number(document.getElementById("matObraEnteSel")?.value || 0);
  const cat = document.getElementById("matCatSel")?.value || "";
  const moneda = document.getElementById("matMonedaSel")?.value || "";
  const obraObj = obrasEntesCache.find((o) => Number(o.id) === obraEnteId);

  if (!obraObj || !cat || !moneda) {
    alert("Selecciona la Obra de Ente Adscrito, la Categoría del Material y la Moneda.");
    return;
  }

  const btn = document.getElementById("btnGuardarProcura");
  if (btn) btn.disabled = true;
  try {
    const file = document.getElementById("matSoporteInp")?.files?.[0] || null;
    const sub = file ? await subirArchivoProcura(file, "materiales") : null;

    const payload = {
      obra_ente_id: obraEnteId,
      ente_id: Number(obraObj.ente_id),
      categoria_material: cat,
      descripcion_material: document.getElementById("matDescInp").value.trim(),
      unidad_medida: document.getElementById("matUnidadInp").value.trim(),
      cantidad_solicitada: Number(document.getElementById("matCantSolInp").value) || 0,
      moneda,
      monto_estimado: Number(document.getElementById("matMontoInp").value) || 0,
      estatus: "SOLICITADA",
      observaciones: document.getElementById("matObsInp").value.trim() || null,
      soporte_url: sub?.url || null,
      soporte_nombre: sub?.nombre || null,
      solicitado_por_id: auth.sesion.user.id,
      solicitado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      solicitado_por_rol: auth.rolEfectivo
    };

    const { error } = await supabase.from("entes_procura_materiales").insert(payload);
    if (error) throw error;

    alert("Solicitud de procura de material registrada.");
    e.target.reset();
    e.target.classList.add("oculto");
    await cargarDatosEntesProcura();
  } catch (err) {
    alert("Error registrando solicitud de material: " + (err.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function guardarNuevaNomina(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  const obraEnteId = Number(document.getElementById("nomObraEnteSel")?.value || 0);
  const perTipo = document.getElementById("nomPeriodoTipoSel")?.value || "";
  const moneda = document.getElementById("nomMonedaSel")?.value || "";
  const obraObj = obrasEntesCache.find((o) => Number(o.id) === obraEnteId);

  if (!obraObj || !perTipo || !moneda) {
    alert("Selecciona la Obra de Ente Adscrito, la Periodicidad y la Moneda.");
    return;
  }

  const btn = document.getElementById("btnGuardarNomina");
  if (btn) btn.disabled = true;
  try {
    const file = document.getElementById("nomSoporteInp")?.files?.[0] || null;
    const sub = file ? await subirArchivoProcura(file, "nominas") : null;

    const payload = {
      obra_ente_id: obraEnteId,
      ente_id: Number(obraObj.ente_id),
      periodo_tipo: perTipo,
      periodo_etiqueta: document.getElementById("nomPeriodoEtiqInp").value.trim(),
      fecha_desde: document.getElementById("nomDesdeInp").value || null,
      fecha_hasta: document.getElementById("nomHastaInp").value || null,
      cantidad_trabajadores: Number(document.getElementById("nomTrabajadoresInp").value) || 0,
      moneda,
      monto_solicitado: Number(document.getElementById("nomMontoSolInp").value) || 0,
      estatus: "SOLICITADA",
      observaciones: document.getElementById("nomObsInp").value.trim() || null,
      soporte_url: sub?.url || null,
      soporte_nombre: sub?.nombre || null,
      registrado_por_id: auth.sesion.user.id,
      registrado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
      registrado_por_rol: auth.rolEfectivo
    };

    const { error } = await supabase.from("entes_nominas").insert(payload);
    if (error) throw error;

    alert("Solicitud de nómina registrada para aprobación de FVR.");
    e.target.reset();
    e.target.classList.add("oculto");
    await cargarDatosEntesProcura();
  } catch (err) {
    alert("Error registrando nómina: " + (err.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function guardarNuevoEnteCatalogo(e) {
  e.preventDefault();
  if (!puedeGestionarCatalogoEntes()) return;

  const nombre = document.getElementById("catEnteNombreInp").value.trim();
  if (!nombre) return;

  const btn = document.getElementById("btnGuardarCatEnte");
  if (btn) btn.disabled = true;
  const { error } = await supabase.from("entes_adscritos").insert({
    nombre,
    siglas: document.getElementById("catEnteSiglasInp").value.trim().toUpperCase() || null,
    enlace_nombre: document.getElementById("catEnteEnlaceInp").value.trim() || null,
    enlace_telefono: document.getElementById("catEnteTlfInp").value.trim() || null,
    activo: true
  });
  if (btn) btn.disabled = false;

  if (error) {
    alert("Error agregando ente: " + error.message);
    return;
  }

  alert(`Ente "${nombre}" agregado al catálogo dinámico.`);
  e.target.reset();
  await cargarDatosEntesProcura();
}

async function cargarDatosEntesProcura() {
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  document.getElementById("btnToggleFormObraEnte")?.classList.toggle("oculto", !puedeCargarObrasEntes(auth));
  document.getElementById("btnToggleFormProcura")?.classList.toggle("oculto", !puedeCargarInsumosYNomina(auth));
  document.getElementById("btnToggleFormNomina")?.classList.toggle("oculto", !puedeCargarInsumosYNomina(auth));
  document.getElementById("formNuevoEnteCat")?.classList.toggle("oculto", !puedeGestionarCatalogoEntes(auth));

  const [rEntes, rObras, rMat, rNom] = await Promise.all([
    supabase.from("entes_adscritos").select("*").order("nombre", { ascending: true }),
    supabase.from("obras_entes_adscritos").select("*").order("id", { ascending: false }).limit(300),
    supabase.from("entes_procura_materiales").select("*").order("created_at", { ascending: false }).limit(300),
    supabase.from("entes_nominas").select("*").order("created_at", { ascending: false }).limit(300)
  ]);

  if (rEntes?.error) {
    const tb = document.getElementById("tbodyObrasEntes");
    if (tb) {
      tb.innerHTML = `<tr><td colspan="7" style="color:#dc2626;">Error cargando Dominio 2 (${escaparHtml(rEntes.error.message)}). Verifica haber ejecutado <strong>sql-fase2-entes-procura.sql</strong> en Supabase.</td></tr>`;
    }
    return;
  }

  entesCatCache = rEntes?.data || [];
  obrasEntesCache = rObras?.data || [];
  procuraCache = rMat?.data || [];
  nominasCache = rNom?.data || [];

  poblarSelectsEntesYGeo();
  pintarKpisYBadgesEntes();
  renderizarTablaObrasEntes();
  renderizarListaProcura();
  renderizarListaNominas();
  renderizarCatalogoEntes();
}

function pintarKpisYBadgesEntes() {
  const pendMat = procuraCache.filter((p) => ["SOLICITADA", "EN_REVISION"].includes(p.estatus)).length;
  const pendNom = nominasCache.filter((n) => ["SOLICITADA", "EN_REVISION"].includes(n.estatus)).length;
  const totalPend = pendMat + pendNom;

  const btn = document.getElementById("btnToggleEntesProcura");
  if (btn) {
    btn.innerHTML = totalPend > 0
      ? `Entes Adscritos / Procura <span class="badge-pend-entes" title="${totalPend} solicitudes pendientes de materiales/nómina">${totalPend}</span>`
      : `Entes Adscritos / Procura`;
  }

  const tO = document.getElementById("tabEntesObras");
  const tM = document.getElementById("tabEntesMateriales");
  const tN = document.getElementById("tabEntesNominas");
  const tC = document.getElementById("tabEntesCatalogo");
  if (tO) tO.textContent = `Obras Entes Adscritos (${obrasEntesCache.length})`;
  if (tM) tM.textContent = `Procura de Materiales (${procuraCache.length})`;
  if (tN) tN.textContent = `Nóminas Mano de Obra (${nominasCache.length})`;
  if (tC) tC.textContent = `Catálogo de Entes (${entesCatCache.length})`;

  const avProm = obrasEntesCache.length
    ? obrasEntesCache.reduce((a, o) => a + (Number(o.avance_fisico_pct) || 0), 0) / obrasEntesCache.length
    : 0;
  const vivTot = obrasEntesCache.reduce((a, o) => a + (Number(o.n_apartamentos) || 0) + (Number(o.n_casas) || 0), 0);
  const vivCulm = obrasEntesCache.reduce((a, o) => a + (Number(o.viviendas_culminadas) || 0), 0);
  const vivEntr = obrasEntesCache.reduce((a, o) => a + (Number(o.viviendas_entregadas) || 0), 0);
  const matDesp = procuraCache.filter((p) => ["DESPACHADA_PARCIAL", "DESPACHADA_TOTAL"].includes(p.estatus)).length;
  const nomAprob = nominasCache.filter((n) => ["APROBADA", "PAGADA"].includes(n.estatus)).length;

  const box = document.getElementById("entesKpisBarra");
  if (box) {
    box.innerHTML = `
      <div class="kpi-box" style="border-top-color:#7c3aed;"><small>Obras Entes Adscritos</small><div><strong>${fmtNum(obrasEntesCache.length)}</strong><small style="text-transform:none;">${entesCatCache.filter((e) => e.activo !== false).length} entes activos</small></div></div>
      <div class="kpi-box" style="border-top-color:#0f2c59;"><small>Avance Promedio D2</small><div><strong>${avProm.toFixed(2).replace(".", ",")}%</strong></div></div>
      <div class="kpi-box" style="border-top-color:#0d9488;"><small>Viviendas (Culm. / Entr.)</small><div><strong>${fmtNum(vivTot)}</strong><small style="text-transform:none;">Culm: ${fmtNum(vivCulm)} · Entr: ${fmtNum(vivEntr)}</small></div></div>
      <div class="kpi-box" style="${pendMat > 0 ? "border-top-color:#d97706;" : "border-top-color:#15803d;"}"><small>Procura Materiales</small><div><strong>${pendMat} pend.</strong><small style="text-transform:none;">${matDesp} despachadas</small></div></div>
      <div class="kpi-box" style="${pendNom > 0 ? "border-top-color:#d97706;" : "border-top-color:#15803d;"}"><small>Nóminas Mano de Obra</small><div><strong>${pendNom} pend.</strong><small style="text-transform:none;">${nomAprob} aprobadas/pagadas</small></div></div>
    `;
  }
}

function renderizarTablaObrasEntes() {
  const tbody = document.getElementById("tbodyObrasEntes");
  if (!tbody) return;

  const fEnte = document.getElementById("entFiltroEnte")?.value || "";
  const fEst = document.getElementById("entFiltroEstado")?.value || "";
  const fSt = document.getElementById("entFiltroEstatus")?.value || "";
  const mapaEntes = new Map(entesCatCache.map((e) => [Number(e.id), e]));
  const puedeEdObra = puedeCargarObrasEntes();
  const puedeAv = puedeCargarAvanceEntes();

  const lista = obrasEntesCache.filter((o) => {
    if (fEnte && String(o.ente_id) !== fEnte) return false;
    if (fEst && normalizarEstadoVE(o.estado_geografico) !== normalizarEstadoVE(fEst)) return false;
    if (fSt && o.estatus_obra !== fSt) return false;
    return true;
  });

  if (!lista.length) {
    tbody.innerHTML = `<tr><td colspan="7">No hay obras de Entes Adscritos registradas con el filtro actual.</td></tr>`;
    return;
  }

  tbody.innerHTML = lista.map((o) => {
    const ente = mapaEntes.get(Number(o.ente_id));
    const totViv = (Number(o.n_apartamentos) || 0) + (Number(o.n_casas) || 0);
    const sem = String(o.semaforo || "GRIS").toUpperCase();
    return `
      <tr>
        <td>
          <strong>${escaparHtml(o.codigo_obra || `ENT-${o.id}`)}</strong>
          <small style="display:block; color:#6d28d9; font-weight:700;">${escaparHtml(ente?.siglas || ente?.nombre || "Ente")}</small>
        </td>
        <td>
          <strong>${escaparHtml(o.nombre)}</strong>
          <small style="display:block; color:var(--texto-suave);">${escaparHtml(VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(o.estado_geografico)] || o.estado_geografico)}${o.municipio ? ` · ${escaparHtml(o.municipio)}` : ""}</small>
          ${o.supervisor_fvr_nombre ? `<small style="display:block; color:var(--texto-suave);">Sup. FVR: ${escaparHtml(o.supervisor_fvr_nombre)}</small>` : ""}
        </td>
        <td style="white-space:nowrap;">
          <span class="badge badge-${escaparHtml(sem)}" style="font-size:0.68rem;">${escaparHtml(sem)}</span>
          <div style="font-size:0.77rem; margin-top:3px;">${escaparHtml(ESTATUS_OBRA_ENTE[o.estatus_obra] || o.estatus_obra)}</div>
        </td>
        <td><strong>${(Number(o.avance_fisico_pct) || 0).toFixed(2).replace(".", ",")}%</strong></td>
        <td style="white-space:nowrap; font-size:0.8rem;">
          <strong>${fmtNum(totViv)}</strong>
          <small style="display:block; color:var(--texto-suave);">C: ${fmtNum(o.viviendas_culminadas)} / E: ${fmtNum(o.viviendas_entregadas)}</small>
        </td>
        <td style="white-space:nowrap; font-size:0.8rem;">
          ${fmtNum(o.cantidad_personal)} pers.<br/>
          <small style="color:var(--texto-suave);">${fmtNum(o.familias_beneficiadas)} fam.</small>
        </td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn-ficha-obra-ente" data-id="${o.id}" style="padding:4px 8px; font-size:0.74rem; background:#0f2c59;">Ficha 16:9</button>
          ${puedeAv ? `<button type="button" class="btn-av-obra-ente" data-id="${o.id}" style="padding:4px 8px; font-size:0.74rem; background:#15803d; margin-left:3px;">% Avance</button>` : ""}
          ${puedeEdObra ? `<button type="button" class="secundario btn-edit-obra-ente" data-id="${o.id}" style="padding:4px 8px; font-size:0.74rem; margin-left:3px;">Editar</button>` : ""}
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll(".btn-ficha-obra-ente").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const o = obrasEntesCache.find((x) => Number(x.id) === id);
      if (!o) return;
      const ente = mapaEntes.get(Number(o.ente_id));
      const adaptada = convertirObraEnteAFichaMaestra(o, ente);
      window.FVR_FICHA_MAESTRA?.abrirFichaObraEnteAdscrito?.(adaptada);
    });
  });

  tbody.querySelectorAll(".btn-av-obra-ente").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const o = obrasEntesCache.find((x) => Number(x.id) === id);
      if (!o) return;
      const nuevo = prompt(`Actualizar % de avance físico para "${o.nombre}" (actual: ${Number(o.avance_fisico_pct || 0)}%):`, String(Number(o.avance_fisico_pct || 0)));
      if (nuevo === null) return;
      const pct = Number(String(nuevo).replace(",", ".").replace("%", "").trim());
      if (Number.isNaN(pct) || pct < 0 || pct > 100) {
        alert("Ingresa un porcentaje válido entre 0 y 100.");
        return;
      }
      const { error } = await supabase
        .from("obras_entes_adscritos")
        .update({ avance_fisico_pct: pct, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) {
        alert("Error actualizando avance: " + error.message);
        return;
      }
      await cargarDatosEntesProcura();
    });
  });

  tbody.querySelectorAll(".btn-edit-obra-ente").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const o = obrasEntesCache.find((x) => Number(x.id) === id);
      if (!o) return;
      obraEnteEditandoId = id;
      document.getElementById("oeEnteSel").value = String(o.ente_id);
      document.getElementById("oeNombreInp").value = o.nombre || "";
      document.getElementById("oeCategoriaSel").value = o.categoria_obra || "Habitabilidad";
      document.getElementById("oeUsoSel").value = o.uso_edificacion || "Vivienda Edificio";
      const est = normalizarEstadoVE(o.estado_geografico || "CARACAS");
      document.getElementById("oeEstadoSel").value = est;
      poblarSelectMunicipiosVE(document.getElementById("oeMuniSel"), est, o.municipio || "");
      poblarSelectParroquiasVE(document.getElementById("oeParrSel"), est, o.municipio || "", o.parroquia || "", { opcional: true });
      document.getElementById("oeRefInp").value = o.ubicacion_referencia || "";
      document.getElementById("oeEstatusSel").value = o.estatus_obra || "en_ejecucion";
      document.getElementById("oeSemaforoSel").value = o.semaforo || "GRIS";
      document.getElementById("oeAvanceInp").value = Number(o.avance_fisico_pct) || 0;
      document.getElementById("oePersonalInp").value = Number(o.cantidad_personal) || 0;
      document.getElementById("oeEdifInp").value = Number(o.n_edificios) || 0;
      document.getElementById("oeAptosInp").value = Number(o.n_apartamentos) || 0;
      document.getElementById("oeCasasInp").value = Number(o.n_casas) || 0;
      document.getElementById("oeVivCulmInp").value = Number(o.viviendas_culminadas) || 0;
      document.getElementById("oeVivEntrInp").value = Number(o.viviendas_entregadas) || 0;
      document.getElementById("oeFamiliasInp").value = Number(o.familias_beneficiadas) || 0;
      document.getElementById("oeHabitantesInp").value = Number(o.habitantes_beneficiados) || 0;
      document.getElementById("oeRespNombreInp").value = o.responsable_ente || "";
      document.getElementById("oeRespTlfInp").value = o.responsable_telefono || "";
      document.getElementById("oeSupFvrInp").value = o.supervisor_fvr_nombre || "";
      document.getElementById("oeInicioInp").value = o.fecha_inicio ? String(o.fecha_inicio).slice(0, 10) : "";
      document.getElementById("oeCulmInp").value = o.fecha_culminacion ? String(o.fecha_culminacion).slice(0, 10) : "";
      document.getElementById("oeObsInp").value = o.observaciones || "";

      document.getElementById("titFormObraEnte").textContent = `Editando Obra: ${o.codigo_obra || `ENT-${o.id}`}`;
      document.getElementById("btnGuardarObraEnte").textContent = "Actualizar Obra";
      const form = document.getElementById("formObraEnteAdscrito");
      form?.classList.remove("oculto");
      form?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });
}

function renderizarListaProcura() {
  const cont = document.getElementById("contenedorProcuraLista");
  if (!cont) return;

  const fEnte = document.getElementById("matFiltroEnte")?.value || "";
  const fEst = document.getElementById("matFiltroEstatus")?.value || "";
  const mapaEntes = new Map(entesCatCache.map((e) => [Number(e.id), e]));
  const mapaObras = new Map(obrasEntesCache.map((o) => [Number(o.id), o]));
  const aprobador = puedeAprobarProcuraYNomina();
  const auth = obtenerAuth();

  const lista = procuraCache.filter((p) => {
    if (fEnte && String(p.ente_id) !== fEnte) return false;
    if (fEst && p.estatus !== fEst) return false;
    return true;
  });

  if (!lista.length) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">Sin solicitudes de procura de materiales para el filtro actual.</small></div>`;
    return;
  }

  cont.innerHTML = lista.map((p) => {
    const ente = mapaEntes.get(Number(p.ente_id));
    const obra = mapaObras.get(Number(p.obra_ente_id));
    const estInfo = ESTATUS_PROCURA[p.estatus] || ESTATUS_PROCURA.SOLICITADA;

    const bloqueGestion = aprobador ? `
      <div style="margin-top:9px; padding:9px; border-radius:8px; background:var(--superficie-suave); border:1px solid var(--borde);">
        <strong style="font-size:0.78rem; color:var(--primario); display:block; margin-bottom:6px;">Aprobación y Despacho (Dir. Procura y Logística de Materiales)</strong>
        <div class="grid-2" style="gap:7px;">
          <select class="sel-mat-est" style="padding:5px 7px; font-size:0.78rem;">
            ${Object.entries(ESTATUS_PROCURA).map(([k, v]) => `<option value="${k}" ${p.estatus === k ? "selected" : ""}>${escaparHtml(v.label)}</option>`).join("")}
          </select>
          <input type="number" step="0.01" min="0" class="inp-mat-aprob" value="${Number(p.cantidad_aprobada || p.cantidad_solicitada || 0)}" placeholder="Cant. aprobada" style="padding:5px 7px; font-size:0.78rem;" title="Cantidad aprobada" />
          <input type="number" step="0.01" min="0" class="inp-mat-desp" value="${Number(p.cantidad_despachada || 0)}" placeholder="Cant. despachada" style="padding:5px 7px; font-size:0.78rem;" title="Cantidad despachada" />
          <input type="text" class="inp-mat-nota" value="${escaparHtml(p.nota_aprobacion || "")}" placeholder="Nota de aprobación / guía de despacho..." style="padding:5px 7px; font-size:0.78rem;" />
        </div>
        <button type="button" class="btn-upd-procura" style="margin-top:7px; background:#0f2c59; padding:5px 11px; font-size:0.76rem;">Guardar Dictamen / Despacho</button>
      </div>
    ` : (p.nota_aprobacion ? `<div style="margin-top:6px; font-size:0.78rem; color:#15803d;"><strong>Nota Procura:</strong> ${escaparHtml(p.nota_aprobacion)}</div>` : "");

    return `
      <div class="entes-card" data-mat-id="${p.id}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
          <div>
            <strong>${escaparHtml(p.codigo_procura || `MAT-${p.id}`)}</strong> ·
            <span class="badge badge-NEUTRO" style="font-size:0.69rem;">${escaparHtml(CATEGORIAS_MATERIALES[p.categoria_material] || p.categoria_material)}</span>
            <h4 style="margin:4px 0 2px; font-size:0.93rem;">${escaparHtml(p.descripcion_material)}</h4>
            <small style="color:var(--texto-suave);">
              ${escaparHtml(ente?.nombre || "Ente")} · Obra: <strong>${escaparHtml(obra ? `${obra.codigo_obra} — ${obra.nombre}` : `#${p.obra_ente_id}`)}</strong>
            </small>
          </div>
          <span class="badge ${estInfo.badge}">${escaparHtml(estInfo.label)}</span>
        </div>

        <div style="display:flex; gap:14px; flex-wrap:wrap; margin-top:7px; font-size:0.8rem;">
          <span>Solicitado: <strong>${p.cantidad_solicitada} ${escaparHtml(p.unidad_medida)}</strong></span>
          <span>Aprobado: <strong>${Number(p.cantidad_aprobada || 0)} ${escaparHtml(p.unidad_medida)}</strong></span>
          <span>Despachado: <strong style="color:#15803d;">${Number(p.cantidad_despachada || 0)} ${escaparHtml(p.unidad_medida)}</strong></span>
          <span>Monto est.: <strong>${escaparHtml(fmtMonto(p.monto_estimado, p.moneda))}</strong></span>
        </div>

        <div style="margin-top:5px; font-size:0.76rem; color:var(--texto-suave); display:flex; gap:12px; flex-wrap:wrap;">
          <span>Fecha: ${fmtFecha(p.fecha_solicitud)} · Solicitó: ${escaparHtml(p.solicitado_por_nombre || "—")}</span>
          ${p.observaciones ? `<span>Obs.: ${escaparHtml(p.observaciones)}</span>` : ""}
          ${p.soporte_url ? `<a href="${escaparHtml(p.soporte_url)}" target="_blank" rel="noopener">📎 ${escaparHtml(p.soporte_nombre || "Soporte")}</a>` : ""}
        </div>

        ${bloqueGestion}
      </div>
    `;
  }).join("");

  cont.querySelectorAll(".btn-upd-procura").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".entes-card");
      const id = Number(card?.getAttribute("data-mat-id"));
      const est = card.querySelector(".sel-mat-est")?.value || "SOLICITADA";
      const cantAp = Number(card.querySelector(".inp-mat-aprob")?.value) || 0;
      const cantDe = Number(card.querySelector(".inp-mat-desp")?.value) || 0;
      const nota = card.querySelector(".inp-mat-nota")?.value.trim() || null;

      btn.disabled = true;
      const { error } = await supabase
        .from("entes_procura_materiales")
        .update({
          estatus: est,
          cantidad_aprobada: cantAp,
          cantidad_despachada: cantDe,
          nota_aprobacion: nota,
          fecha_despacho: ["DESPACHADA_PARCIAL", "DESPACHADA_TOTAL"].includes(est) ? new Date().toISOString().slice(0, 10) : null,
          aprobado_por_id: auth.sesion?.user?.id || null,
          aprobado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
          aprobado_en: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("id", id);
      btn.disabled = false;

      if (error) alert("Error actualizando procura: " + error.message);
      else await cargarDatosEntesProcura();
    });
  });
}

function renderizarListaNominas() {
  const cont = document.getElementById("contenedorNominasLista");
  if (!cont) return;

  const fEnte = document.getElementById("nomFiltroEnte")?.value || "";
  const fEst = document.getElementById("nomFiltroEstatus")?.value || "";
  const mapaEntes = new Map(entesCatCache.map((e) => [Number(e.id), e]));
  const mapaObras = new Map(obrasEntesCache.map((o) => [Number(o.id), o]));
  const aprobador = puedeAprobarProcuraYNomina();
  const auth = obtenerAuth();

  const lista = nominasCache.filter((n) => {
    if (fEnte && String(n.ente_id) !== fEnte) return false;
    if (fEst && n.estatus !== fEst) return false;
    return true;
  });

  if (!lista.length) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">Sin nóminas registradas para el filtro actual.</small></div>`;
    return;
  }

  cont.innerHTML = lista.map((n) => {
    const ente = mapaEntes.get(Number(n.ente_id));
    const obra = mapaObras.get(Number(n.obra_ente_id));
    const estInfo = ESTATUS_NOMINA[n.estatus] || ESTATUS_NOMINA.SOLICITADA;

    const bloqueGestion = aprobador ? `
      <div style="margin-top:9px; padding:9px; border-radius:8px; background:var(--superficie-suave); border:1px solid var(--borde);">
        <strong style="font-size:0.78rem; color:#0f766e; display:block; margin-bottom:6px;">Aprobación y Pago de Nómina (FVR)</strong>
        <div class="grid-2" style="gap:7px;">
          <select class="sel-nom-est" style="padding:5px 7px; font-size:0.78rem;">
            ${Object.entries(ESTATUS_NOMINA).map(([k, v]) => `<option value="${k}" ${n.estatus === k ? "selected" : ""}>${escaparHtml(v.label)}</option>`).join("")}
          </select>
          <input type="number" step="0.01" min="0" class="inp-nom-aprob" value="${Number(n.monto_aprobado || n.monto_solicitado || 0)}" placeholder="Monto aprobado" style="padding:5px 7px; font-size:0.78rem;" />
          <input type="text" class="inp-nom-nota" value="${escaparHtml(n.nota_aprobacion || "")}" placeholder="Observación de aprobación / referencia de pago..." style="grid-column:1/-1; padding:5px 7px; font-size:0.78rem;" />
        </div>
        <button type="button" class="btn-upd-nomina" style="margin-top:7px; background:#0d9488; padding:5px 11px; font-size:0.76rem;">Guardar Dictamen de Nómina</button>
      </div>
    ` : (n.nota_aprobacion ? `<div style="margin-top:6px; font-size:0.78rem; color:#15803d;"><strong>Nota FVR:</strong> ${escaparHtml(n.nota_aprobacion)}</div>` : "");

    return `
      <div class="entes-card" data-nom-id="${n.id}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
          <div>
            <strong>${escaparHtml(n.codigo_nomina || `NOM-${n.id}`)}</strong> ·
            <span class="badge badge-NEUTRO" style="font-size:0.69rem;">${escaparHtml(n.periodo_tipo)}</span>
            <h4 style="margin:4px 0 2px; font-size:0.93rem;">${escaparHtml(n.periodo_etiqueta)}</h4>
            <small style="color:var(--texto-suave);">
              ${escaparHtml(ente?.nombre || "Ente")} · Obra: <strong>${escaparHtml(obra ? `${obra.codigo_obra} — ${obra.nombre}` : `#${n.obra_ente_id}`)}</strong>
            </small>
          </div>
          <span class="badge ${estInfo.badge}">${escaparHtml(estInfo.label)}</span>
        </div>

        <div style="display:flex; gap:14px; flex-wrap:wrap; margin-top:7px; font-size:0.8rem;">
          <span>Trabajadores: <strong>${fmtNum(n.cantidad_trabajadores)}</strong></span>
          <span>Solicitado: <strong>${escaparHtml(fmtMonto(n.monto_solicitado, n.moneda))}</strong></span>
          <span>Aprobado: <strong style="color:#15803d;">${escaparHtml(fmtMonto(n.monto_aprobado || 0, n.moneda))}</strong></span>
          ${n.fecha_desde || n.fecha_hasta ? `<span>Rango: ${fmtFecha(n.fecha_desde)} al ${fmtFecha(n.fecha_hasta)}</span>` : ""}
        </div>

        <div style="margin-top:5px; font-size:0.76rem; color:var(--texto-suave); display:flex; gap:12px; flex-wrap:wrap;">
          <span>Registró: ${escaparHtml(n.registrado_por_nombre || "—")}</span>
          ${n.observaciones ? `<span>Obs.: ${escaparHtml(n.observaciones)}</span>` : ""}
          ${n.soporte_url ? `<a href="${escaparHtml(n.soporte_url)}" target="_blank" rel="noopener">📎 ${escaparHtml(n.soporte_nombre || "Soporte nómina")}</a>` : ""}
        </div>

        ${bloqueGestion}
      </div>
    `;
  }).join("");

  cont.querySelectorAll(".btn-upd-nomina").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".entes-card");
      const id = Number(card?.getAttribute("data-nom-id"));
      const est = card.querySelector(".sel-nom-est")?.value || "SOLICITADA";
      const montoAp = Number(card.querySelector(".inp-nom-aprob")?.value) || 0;
      const nota = card.querySelector(".inp-nom-nota")?.value.trim() || null;

      btn.disabled = true;
      const { error } = await supabase
        .from("entes_nominas")
        .update({
          estatus: est,
          monto_aprobado: montoAp,
          nota_aprobacion: nota,
          aprobado_por_id: auth.sesion?.user?.id || null,
          aprobado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
          aprobado_en: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("id", id);
      btn.disabled = false;

      if (error) alert("Error actualizando nómina: " + error.message);
      else await cargarDatosEntesProcura();
    });
  });
}

function renderizarCatalogoEntes() {
  const tbody = document.getElementById("tbodyCatalogoEntes");
  if (!tbody) return;

  if (!entesCatCache.length) {
    tbody.innerHTML = `<tr><td colspan="5">No hay entes adscritos en el catálogo.</td></tr>`;
    return;
  }

  tbody.innerHTML = entesCatCache.map((e) => {
    const nObras = obrasEntesCache.filter((o) => Number(o.ente_id) === Number(e.id)).length;
    const nMat = procuraCache.filter((p) => Number(p.ente_id) === Number(e.id)).length;
    const nNom = nominasCache.filter((n) => Number(n.ente_id) === Number(e.id)).length;
    return `
      <tr>
        <td>
          <strong>${escaparHtml(e.nombre)}</strong>
          ${e.siglas ? `<span class="badge badge-NEUTRO" style="margin-left:6px; font-size:0.68rem;">${escaparHtml(e.siglas)}</span>` : ""}
        </td>
        <td style="font-size:0.8rem;">${escaparHtml(e.enlace_nombre || "—")}${e.enlace_telefono ? `<br/><small style="color:var(--texto-suave);">${escaparHtml(e.enlace_telefono)}</small>` : ""}</td>
        <td><strong>${nObras}</strong></td>
        <td style="font-size:0.8rem;">${nMat} proc. · ${nNom} nóm.</td>
        <td><span class="badge ${e.activo !== false ? "badge-VERDE" : "badge-ROJO"}">${e.activo !== false ? "Activo" : "Inactivo"}</span></td>
      </tr>
    `;
  }).join("");
}

window.FVR_ENTES_PROCURA = {
  recargar: cargarDatosEntesProcura
};

function iniciarModuloEntesProcura() {
  crearInterfazEntesProcura();
  window.FVR_PERMISOS?.reaplicar?.();

  window.addEventListener("fvr:auth-cambio", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const panel = document.getElementById("panelEntesProcuraFVR");
    if (panel && !panel.classList.contains("oculto") && obtenerAuth().sesion) {
      cargarDatosEntesProcura();
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloEntesProcura);
} else {
  iniciarModuloEntesProcura();
}
