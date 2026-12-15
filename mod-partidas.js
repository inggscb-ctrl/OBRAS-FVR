// mod-partidas.js (v1.1) — Bloque 4: Solicitudes de Nuevas Partidas y Obras Extras (4 Niveles FVR)
// Flujo secuencial sin saltos: N1 (Contratista -> Inspección) -> N2 (Director Estadal + Notificación obligatoria Ing. Supervisor) -> N3 (DG -> Aprobación definitiva EXCLUSIVA Directora de Ejecución de Obras) -> Cierre Adendum (Unidad de Apoyo)
import { supabase } from "./supabase-api.js";

const TIPOS_MODIFICACION = {
  PARTIDA_NUEVA: "Partida Nueva",
  OBRA_EXTRA: "Obra Extra",
  AUMENTO_CANTIDAD: "Aumento de Cantidad",
  DISMINUCION_CANTIDAD: "Disminución de Cantidad",
  MODIFICACION_ALCANCE: "Modificación de Alcance Técnico"
};

const ESTATUS_INFO = {
  EN_REVISION_INSPECCION: { label: "1. En Revisión Inspección (N1)", badge: "badge-AMARILLO", paso: 1 },
  EN_REVISION_ESTADAL: { label: "2. En Revisión Estadal (N2)", badge: "badge-AMARILLO", paso: 2 },
  EN_REVISION_DG: { label: "3. En Revisión Seguimiento y Control (N3)", badge: "badge-AMARILLO", paso: 3 },
  EN_REVISION_EJECUCION_OBRAS: { label: "4. En Decisión Dir. Ejecución de Obras (N3)", badge: "badge-ROJO", paso: 4 },
  DEVUELTA: { label: "Devuelta para Corrección", badge: "badge-NEUTRO", paso: 0 },
  APROBADA_PENDIENTE_ADENDUM: { label: "5. Aprobada — Pendiente Adendum (N2)", badge: "badge-VERDE", paso: 5 },
  APROBADA_EN_CONTRATO: { label: "Aprobada en Contrato (Cerrada)", badge: "badge-VERDE", paso: 6 },
  RECHAZADA: { label: "Rechazada Definitivamente", badge: "badge-ROJO", paso: -1 }
};

let solicitudesCache = [];
let tabPartidasActiva = "pendientes"; // "pendientes" | "todas" | "nueva"
let filtroSoloObraActual = false;
let filtroEstatusTodas = "";

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatearFechaHora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatearMonto(monto, moneda = "USD") {
  const n = Number(monto) || 0;
  return `${moneda} ${n.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function obtenerAuth() {
  return window.FVR_AUTH || { sesion: null, perfil: null, rolEfectivo: "ANON", esSuperAdmin: false };
}

function obtenerEstadoApp() {
  return window.FVR_APP?.obtenerEstado?.() || { todas: [], filtradas: [], obraActual: null, catalogos: { supervisores: [] } };
}

function esSupervisorDeSolicitud(sol, obraObj) {
  const auth = obtenerAuth();
  if (!auth.sesion) return false;
  if (obraObj && window.FVR_APP?.esUsuarioSupervisorDeObra?.(obraObj, auth)) return true;
  const uid = auth.perfil?.id || auth.sesion?.user?.id || null;
  if (uid && sol.supervisor_profile_id && String(sol.supervisor_profile_id) === String(uid)) return true;
  if (auth.supervisorEfectivoId && sol.supervisor_catalogo_id && Number(sol.supervisor_catalogo_id) === Number(auth.supervisorEfectivoId)) return true;
  return false;
}

function esMiTurnoEnSolicitud(sol, obraObj) {
  const auth = obtenerAuth();
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  const est = sol.estatus;

  if (est === "EN_REVISION_INSPECCION" && ["INSPECCION", "SUPER_ADMIN"].includes(rol)) return true;
  if (est === "EN_REVISION_ESTADAL" && ["DIRECTOR_ESTADAL", "SUPER_ADMIN"].includes(rol)) return true;
  if (est === "EN_REVISION_DG" && ["DIRECTOR_GENERAL", "SUPER_ADMIN"].includes(rol)) return true;
  if (est === "EN_REVISION_EJECUCION_OBRAS" && ["DIRECTORA_CONTRATACIONES", "SUPER_ADMIN"].includes(rol)) return true;
  if (est === "APROBADA_PENDIENTE_ADENDUM" && ["UNIDAD_CONTRATACIONES", "DIRECTORA_CONTRATACIONES", "SUPER_ADMIN"].includes(rol)) return true;
  if (est === "DEVUELTA" && ["CONTRATISTA", "INSPECCION", "SUPER_ADMIN"].includes(rol)) return true;
  if (esSupervisorDeSolicitud(sol, obraObj) && !sol.supervisor_visto_at) return true;
  return false;
}

function inyectarEstilosPartidas() {
  if (document.getElementById("estilosModPartidasFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosModPartidasFVR";
  st.textContent = `
    #btnTogglePartidas {
      border-bottom: 2.5px solid #d4a017 !important;
      position: relative;
    }
    .partidas-tabs {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin: 12px 0;
    }
    .partidas-tab-btn {
      padding: 7px 13px;
      border-radius: 8px;
      border: 1px solid var(--borde);
      background: var(--superficie-suave);
      color: var(--texto);
      font-weight: 700;
      font-size: 0.82rem;
      cursor: pointer;
    }
    .partidas-tab-btn.activa {
      background: var(--primario);
      color: #ffffff;
      border-color: var(--primario);
    }
    .partida-card {
      border: 1px solid var(--borde);
      border-radius: 10px;
      padding: 14px;
      margin-bottom: 12px;
      background: var(--superficie);
    }
    .partida-pasos {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 4px;
      margin: 10px 0;
    }
    .partida-paso {
      font-size: 0.69rem;
      text-align: center;
      padding: 5px 4px;
      border-radius: 6px;
      background: var(--superficie-suave);
      color: var(--texto-suave);
      border: 1px solid var(--borde);
      font-weight: 600;
    }
    .partida-paso.hecho {
      background: rgba(22, 163, 74, 0.14);
      color: #15803d;
      border-color: #16a34a;
    }
    .partida-paso.actual {
      background: rgba(212, 160, 23, 0.2);
      color: #92400e;
      border-color: #d97706;
      font-weight: 800;
    }
    .alerta-sup-conocimiento {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid #0284c7;
      background: rgba(2, 132, 199, 0.08);
      font-size: 0.82rem;
    }
    .badge-pend-partidas {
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
    @media (max-width: 720px) {
      .partida-pasos {
        grid-template-columns: 1fr 1fr;
      }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazPartidas() {
  inyectarEstilosPartidas();
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnTogglePartidas")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnTogglePartidas";
    btn.textContent = "Partidas / Obras Extras";
    const refBtn = document.getElementById("btnToggleExpedientes");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btn, refBtn.nextSibling);
    } else {
      barra.appendChild(btn);
    }
    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelPartidasFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarSolicitudesPartidas();
      }
    });
  }

  if (!document.getElementById("panelPartidasFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelPartidasFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #d4a017;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Solicitudes de Nuevas Partidas y Obras Extras (4 Niveles)</h3>
            <small style="color:var(--texto-suave);">
              Flujo secuencial: N1 Inspección → N2 Estadal (Notificación obligatoria Ing. Supervisor) → N3 Seguimiento y Control → Aprobación Definitiva exclusiva Directora de Ejecución de Obras.
            </small>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" id="btnRecargarPartidas" class="secundario" style="padding:5px 10px; font-size:0.78rem;">Actualizar</button>
            <button type="button" id="btnCerrarPartidas" class="secundario">Cerrar</button>
          </div>
        </div>

        <div class="partidas-tabs">
          <button type="button" id="tabPartPendientes" class="partidas-tab-btn activa">Mi Turno / Notificaciones (0)</button>
          <button type="button" id="tabPartTodas" class="partidas-tab-btn">Todas las Solicitudes (0)</button>
          <button type="button" id="tabPartNueva" class="partidas-tab-btn">+ Nueva Solicitud</button>
        </div>

        <div id="vistaPartidasLista">
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
            <label id="lblPartSoloObraActual" style="display:inline-flex; align-items:center; gap:6px; margin:0; font-size:0.82rem; cursor:pointer;">
              <input type="checkbox" id="chkPartSoloObraActual" />
              <span>Solo obra seleccionada actualmente</span>
            </label>
            <select id="selPartFiltroEstatus" style="padding:5px 8px; font-size:0.8rem;">
              <option value="">Todos los estatus</option>
              ${Object.entries(ESTATUS_INFO).map(([k, v]) => `<option value="${k}">${escaparHtml(v.label)}</option>`).join("")}
            </select>
          </div>
          <div id="contenedorCardsPartidas"></div>
        </div>

        <form id="formNuevaSolicitudPartida" class="oculto" style="display:flex; flex-direction:column; gap:12px; padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
          <strong style="color:var(--primario); font-size:0.94rem;">Registrar Solicitud de Partida Nueva / Obra Extra</strong>
          <div class="grid-2">
            <div style="grid-column: 1 / -1;">
              <label for="partObraSel">Obra *</label>
              <select id="partObraSel" required style="width:100%;"></select>
              <small id="partSupervisorAutoInfo" style="display:block; margin-top:4px; color:#0369a1;"></small>
            </div>
            <div>
              <label for="partTipoSel">Tipo de Modificación Contractual *</label>
              <select id="partTipoSel" required style="width:100%;">
                <option value="">— Selecciona tipo de modificación —</option>
                ${Object.entries(TIPOS_MODIFICACION).map(([k, v]) => `<option value="${k}">${escaparHtml(v)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="partTituloInp">Título / Resumen de la Solicitud *</label>
              <input id="partTituloInp" type="text" required placeholder="Ej. Impermeabilización de azotea Bloque 3" style="width:100%;" />
            </div>
            <div style="grid-column: 1 / -1;">
              <label for="partJustificacionInp">Justificación Técnica / Patológica *</label>
              <textarea id="partJustificacionInp" rows="3" required placeholder="Describe el sustento técnico, necesidad en campo y alcance de las partidas..." style="width:100%;"></textarea>
            </div>
            <div>
              <label for="partUnidadInp">Unidad de Medida (opcional)</label>
              <input id="partUnidadInp" type="text" placeholder="Ej. m², m³, global, pza" style="width:100%;" />
            </div>
            <div>
              <label for="partCantidadInp">Cantidad / Metrado Estimado</label>
              <input id="partCantidadInp" type="number" step="0.01" min="0" placeholder="0.00" style="width:100%;" />
            </div>
            <div>
              <label for="partMonedaSel">Moneda *</label>
              <select id="partMonedaSel" required style="width:100%;">
                <option value="">— Selecciona moneda —</option>
                <option value="USD">USD ($)</option>
                <option value="VES">VES (Bs.)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>
            <div>
              <label for="partMontoInp">Monto Referencial Estimado</label>
              <input id="partMontoInp" type="number" step="0.01" min="0" value="0" style="width:100%;" />
            </div>
            <div>
              <label for="partPlazoInp">Impacto en Plazo (días adicionales)</label>
              <input id="partPlazoInp" type="number" min="0" value="0" style="width:100%;" />
            </div>
            <div>
              <label for="partArchivoSoporte">Soporte Técnico / Presupuesto (PDF, Excel, Word o Foto)</label>
              <input id="partArchivoSoporte" type="file" accept=".pdf,.xlsx,.xls,.doc,.docx,image/*" style="width:100%;" />
            </div>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="submit" id="btnEnviarSolicitudPartida" style="background:#0f2c59;">Enviar Solicitud a Inspección (N1)</button>
            <button type="button" id="btnCancelarSolicitudPartida" class="secundario">Cancelar</button>
          </div>
        </form>
      </div>
    `;
    contExtra.appendChild(sec);

    document.getElementById("btnCerrarPartidas")?.addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("btnRecargarPartidas")?.addEventListener("click", cargarSolicitudesPartidas);
    document.getElementById("tabPartPendientes")?.addEventListener("click", () => cambiarTabPartidas("pendientes"));
    document.getElementById("tabPartTodas")?.addEventListener("click", () => cambiarTabPartidas("todas"));
    document.getElementById("tabPartNueva")?.addEventListener("click", () => cambiarTabPartidas("nueva"));
    document.getElementById("btnCancelarSolicitudPartida")?.addEventListener("click", () => {
      document.getElementById("formNuevaSolicitudPartida")?.reset();
      const selO = document.getElementById("partObraSel");
      if (selO) selO.value = "";
      actualizarInfoSupervisorNueva();
      cambiarTabPartidas("pendientes");
    });
    document.getElementById("chkPartSoloObraActual")?.addEventListener("change", (e) => {
      filtroSoloObraActual = Boolean(e.target.checked);
      renderizarListaPartidas();
    });
    document.getElementById("selPartFiltroEstatus")?.addEventListener("change", (e) => {
      filtroEstatusTodas = e.target.value || "";
      renderizarListaPartidas();
    });
    document.getElementById("partObraSel")?.addEventListener("change", actualizarInfoSupervisorNueva);
    document.getElementById("formNuevaSolicitudPartida")?.addEventListener("submit", guardarNuevaSolicitud);
  }
}

function cambiarTabPartidas(tab) {
  tabPartidasActiva = tab;
  document.getElementById("tabPartPendientes")?.classList.toggle("activa", tab === "pendientes");
  document.getElementById("tabPartTodas")?.classList.toggle("activa", tab === "todas");
  document.getElementById("tabPartNueva")?.classList.toggle("activa", tab === "nueva");

  const vistaLista = document.getElementById("vistaPartidasLista");
  const formNueva = document.getElementById("formNuevaSolicitudPartida");
  if (vistaLista) vistaLista.classList.toggle("oculto", tab === "nueva");
  if (formNueva) formNueva.classList.toggle("oculto", tab !== "nueva");

  if (tab === "nueva") {
    poblarSelectObrasNuevaSolicitud();
  } else {
    renderizarListaPartidas();
  }
}

function poblarSelectObrasNuevaSolicitud() {
  const sel = document.getElementById("partObraSel");
  if (!sel) return;
  const { todas } = obtenerEstadoApp();
  const lista = todas || [];
  sel.innerHTML =
    `<option value="">— Selecciona una obra (${lista.length} disponibles) —</option>` +
    lista
      .map((o) => `<option value="${o.id}">${escaparHtml(o.codigo)} — ${escaparHtml(o.ubicacion?.estado || "")} — ${escaparHtml(o.nombre)}</option>`)
      .join("");
  sel.value = "";
  actualizarInfoSupervisorNueva();
}

function actualizarInfoSupervisorNueva() {
  const sel = document.getElementById("partObraSel");
  const infoEl = document.getElementById("partSupervisorAutoInfo");
  if (!sel || !infoEl) return;
  const { todas } = obtenerEstadoApp();
  const obra = (todas || []).find((o) => Number(o.id) === Number(sel.value));
  if (!obra) {
    infoEl.textContent = "";
    return;
  }
  const supNom = obra.actores?.ingenieroSupervisor || "Por asignar";
  infoEl.textContent = `Notificación automática al Ingeniero Supervisor responsable: ${supNom} (solo conocimiento; aprobación exclusiva de la Directora de Ejecución de Obras).`;
}

async function subirArchivoPartida(file, obraId, prefijo = "soporte") {
  if (!file) return null;
  const limpio = String(file.name || "archivo").replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `partidas/obra_${obraId}/${prefijo}_${Date.now()}_${limpio}`;
  const { error } = await supabase.storage.from("documentos-fvr").upload(path, file, { upsert: false });
  if (error) throw new Error("Error subiendo archivo: " + error.message);
  const { data } = supabase.storage.from("documentos-fvr").getPublicUrl(path);
  return {
    nombre: file.name,
    url: data?.publicUrl || "",
    path,
    mime: file.type || "",
    bytes: file.size || 0,
    subido_en: new Date().toISOString()
  };
}

async function guardarNuevaSolicitud(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  const obraVal = String(document.getElementById("partObraSel")?.value || "").trim();
  const obraId = obraVal ? Number(obraVal) : 0;
  const { todas } = obtenerEstadoApp();
  const obra = obraId ? (todas || []).find((o) => Number(o.id) === obraId) : null;
  if (!obra) {
    alert("Selecciona una obra válida.");
    document.getElementById("partObraSel")?.focus();
    return;
  }
  const tipoMod = document.getElementById("partTipoSel")?.value || "";
  if (!tipoMod) {
    alert("Selecciona el tipo de modificación contractual.");
    document.getElementById("partTipoSel")?.focus();
    return;
  }
  const monedaSel = document.getElementById("partMonedaSel")?.value || "";
  if (!monedaSel) {
    alert("Selecciona la moneda.");
    document.getElementById("partMonedaSel")?.focus();
    return;
  }

  const btn = document.getElementById("btnEnviarSolicitudPartida");
  if (btn) btn.disabled = true;

  try {
    const archivo = document.getElementById("partArchivoSoporte")?.files?.[0] || null;
    const soportes = [];
    if (archivo) {
      const subido = await subirArchivoPartida(archivo, obraId, "soporte");
      if (subido) soportes.push(subido);
    }

    const rol = String(auth.rolEfectivo || "CONTRATISTA").toUpperCase();
    const estatusInicial = rol === "INSPECCION" ? "EN_REVISION_ESTADAL" : "EN_REVISION_INSPECCION";
    const nombreUsr = auth.perfil?.nombre_completo || "Usuario FVR";

    const historialInicial = [
      {
        fecha: new Date().toISOString(),
        usuario: nombreUsr,
        rol,
        nivel: rol === "INSPECCION" ? "Nivel 1 · Operativo" : "Nivel 1 · Operativo",
        accion: "SOLICITUD_CREADA",
        observacion: `Solicitud creada y enviada a ${estatusInicial === "EN_REVISION_ESTADAL" ? "Director Estadal (N2)" : "Inspección (N1)"}. Notificación automática enviada al Ing. Supervisor (${obra.actores?.ingenieroSupervisor || "Por asignar"}).`
      }
    ];

    const payload = {
      obra_id: obraId,
      tipo_modificacion: tipoMod,
      titulo: document.getElementById("partTituloInp").value.trim(),
      justificacion_tecnica: document.getElementById("partJustificacionInp").value.trim(),
      unidad_medida: document.getElementById("partUnidadInp").value.trim() || null,
      cantidad_estimada: document.getElementById("partCantidadInp").value ? Number(document.getElementById("partCantidadInp").value) : null,
      moneda: monedaSel,
      monto_estimado: Number(document.getElementById("partMontoInp").value) || 0,
      impacto_plazo_dias: Number(document.getElementById("partPlazoInp").value) || 0,
      estatus: estatusInicial,
      solicitado_por_id: auth.sesion.user.id,
      solicitado_por_nombre: nombreUsr,
      solicitado_por_rol: rol,
      supervisor_catalogo_id: obra.actores?.supervisorCatalogoId || null,
      supervisor_profile_id: obra.actores?.ingenieroSupervisorId || null,
      supervisor_nombre: obra.actores?.ingenieroSupervisor || null,
      soportes,
      historial_dictamenes: historialInicial
    };

    const { error } = await supabase.from("obras_solicitudes_partidas").insert(payload);
    if (error) throw error;

    alert("Solicitud registrada exitosamente. Se envió notificación automática al Ingeniero Supervisor responsable.");
    e.target.reset();
    const selO = document.getElementById("partObraSel");
    if (selO) selO.value = "";
    actualizarInfoSupervisorNueva();
    await cargarSolicitudesPartidas();
    cambiarTabPartidas("pendientes");
  } catch (err) {
    alert("No se pudo guardar la solicitud: " + (err.message || "Error inesperado"));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function cargarSolicitudesPartidas() {
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  const { todas } = obtenerEstadoApp();
  const idsAutorizados = new Set((todas || []).map((o) => Number(o.id)));

  const { data, error } = await supabase
    .from("obras_solicitudes_partidas")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    const cont = document.getElementById("contenedorCardsPartidas");
    if (cont) cont.innerHTML = `<small style="color:#dc2626;">Error cargando solicitudes: ${escaparHtml(error.message)}</small>`;
    return;
  }

  solicitudesCache = (data || []).filter((s) => idsAutorizados.has(Number(s.obra_id)));
  actualizarBadgesPartidas();
  renderizarListaPartidas();
}

function actualizarBadgesPartidas() {
  const { todas } = obtenerEstadoApp();
  const mapaObras = new Map((todas || []).map((o) => [Number(o.id), o]));
  const pendientes = solicitudesCache.filter((s) => esMiTurnoEnSolicitud(s, mapaObras.get(Number(s.obra_id))));

  const btn = document.getElementById("btnTogglePartidas");
  if (btn) {
    btn.innerHTML = pendientes.length > 0
      ? `Partidas / Obras Extras <span class="badge-pend-partidas" title="${pendientes.length} pendientes / notificaciones">${pendientes.length}</span>`
      : `Partidas / Obras Extras`;
  }
  const tPend = document.getElementById("tabPartPendientes");
  const tTod = document.getElementById("tabPartTodas");
  if (tPend) tPend.textContent = `Mi Turno / Notificaciones (${pendientes.length})`;
  if (tTod) tTod.textContent = `Todas las Solicitudes (${solicitudesCache.length})`;
}

function construirBarraPasos(estatus) {
  const pasoActual = ESTATUS_INFO[estatus]?.paso ?? 0;
  const pasos = [
    { n: 1, t: "1. Inspección (N1)" },
    { n: 2, t: "2. Estadal (N2)" },
    { n: 3, t: "3. Seg. y Control (N3)" },
    { n: 4, t: "4. Dir. Ejec. Obras (N3)" },
    { n: 5, t: "5. Adendum (N2)" }
  ];
  return `
    <div class="partida-pasos">
      ${pasos.map((p) => {
        const cls = pasoActual > p.n ? "hecho" : pasoActual === p.n ? "actual" : "";
        return `<div class="partida-paso ${cls}">${p.t}</div>`;
      }).join("")}
    </div>
  `;
}

function renderizarListaPartidas() {
  const cont = document.getElementById("contenedorCardsPartidas");
  if (!cont) return;

  const auth = obtenerAuth();
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  const { todas, obraActual } = obtenerEstadoApp();
  const mapaObras = new Map((todas || []).map((o) => [Number(o.id), o]));

  const barraOculta = document.body.classList.contains("ocultar-barra-filtros");
  const mostrarChkObra = Boolean(!barraOculta && obraActual);
  const lblChk = document.getElementById("lblPartSoloObraActual");
  const inpChk = document.getElementById("chkPartSoloObraActual");
  if (lblChk) lblChk.classList.toggle("oculto", !mostrarChkObra);
  if (!mostrarChkObra && filtroSoloObraActual) {
    filtroSoloObraActual = false;
    if (inpChk) inpChk.checked = false;
  }

  let lista = solicitudesCache.slice();
  if (tabPartidasActiva === "pendientes") {
    lista = lista.filter((s) => esMiTurnoEnSolicitud(s, mapaObras.get(Number(s.obra_id))));
  }
  if (mostrarChkObra && filtroSoloObraActual && obraActual) {
    lista = lista.filter((s) => Number(s.obra_id) === Number(obraActual.id));
  }
  if (filtroEstatusTodas) {
    lista = lista.filter((s) => s.estatus === filtroEstatusTodas);
  }

  if (!lista.length) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">${
      tabPartidasActiva === "pendientes"
        ? "No tienes solicitudes ni notificaciones pendientes en este momento."
        : "No hay solicitudes de nuevas partidas / obras extras para los filtros actuales."
    }</small></div>`;
    return;
  }

  cont.innerHTML = lista.map((s) => {
    const obra = mapaObras.get(Number(s.obra_id));
    const estInfo = ESTATUS_INFO[s.estatus] || { label: s.estatus, badge: "badge-NEUTRO" };
    const esSup = esSupervisorDeSolicitud(s, obra);
    const soportes = Array.isArray(s.soportes) ? s.soportes : [];
    const historial = Array.isArray(s.historial_dictamenes) ? s.historial_dictamenes : [];

    // Botones de acción estrictamente según el turno y rol
    let bloqueAccion = "";
    if (s.estatus === "EN_REVISION_INSPECCION" && ["INSPECCION", "SUPER_ADMIN"].includes(rol)) {
      bloqueAccion = `
        <div class="kpi-box" style="margin-top:10px; border-top-color:#d97706;">
          <strong style="font-size:0.82rem;">Filtro 1 · Criterio Técnico de Campo (Inspección — N1)</strong>
          <textarea class="inp-obs-partida" rows="2" placeholder="Observaciones técnicas de campo (obligatorio)..." style="width:100%; margin:6px 0;"></textarea>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-avanzar-partida" data-destino="EN_REVISION_ESTADAL" data-etapa="INSPECCION" style="background:#15803d; padding:6px 11px; font-size:0.78rem;">Aval Técnico → Elevar a Estadal (N2)</button>
            <button type="button" class="secundario btn-devolver-partida" data-etapa="INSPECCION" style="color:#b45309; border-color:#b45309; padding:6px 11px; font-size:0.78rem;">Devolver para Corrección</button>
          </div>
        </div>`;
    } else if (s.estatus === "EN_REVISION_ESTADAL" && ["DIRECTOR_ESTADAL", "SUPER_ADMIN"].includes(rol)) {
      bloqueAccion = `
        <div class="kpi-box" style="margin-top:10px; border-top-color:#d97706;">
          <strong style="font-size:0.82rem;">Filtro 2 · Criterio Territorial (Director Estadal — N2)</strong>
          <textarea class="inp-obs-partida" rows="2" placeholder="Observaciones territoriales / pertinencia en estado (obligatorio)..." style="width:100%; margin:6px 0;"></textarea>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-avanzar-partida" data-destino="EN_REVISION_DG" data-etapa="ESTADAL" style="background:#15803d; padding:6px 11px; font-size:0.78rem;">Conforme Territorial → Elevar a Seguimiento y Control (N3)</button>
            <button type="button" class="secundario btn-devolver-partida" data-etapa="ESTADAL" style="color:#b45309; border-color:#b45309; padding:6px 11px; font-size:0.78rem;">Devolver para Corrección</button>
          </div>
        </div>`;
    } else if (s.estatus === "EN_REVISION_DG" && ["DIRECTOR_GENERAL", "SUPER_ADMIN"].includes(rol)) {
      bloqueAccion = `
        <div class="kpi-box" style="margin-top:10px; border-top-color:#d97706;">
          <strong style="font-size:0.82rem;">Filtro 3 · Criterio Estratégico (Dir. Ejecución de Seguimiento y Control — N3)</strong>
          <textarea class="inp-obs-partida" rows="2" placeholder="Criterio estratégico institucional (obligatorio)..." style="width:100%; margin:6px 0;"></textarea>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-avanzar-partida" data-destino="EN_REVISION_EJECUCION_OBRAS" data-etapa="DG" style="background:#0f2c59; padding:6px 11px; font-size:0.78rem;">Conforme Estratégico → Enviar a Directora de Ejecución de Obras</button>
            <button type="button" class="secundario btn-devolver-partida" data-etapa="DG" style="color:#b45309; border-color:#b45309; padding:6px 11px; font-size:0.78rem;">Devolver para Corrección</button>
          </div>
        </div>`;
    } else if (s.estatus === "EN_REVISION_EJECUCION_OBRAS" && ["DIRECTORA_CONTRATACIONES", "SUPER_ADMIN"].includes(rol)) {
      bloqueAccion = `
        <div class="kpi-box" style="margin-top:10px; border-top-color:#dc2626;">
          <strong style="font-size:0.84rem; color:#991b1b;">Decisión Contractual Definitiva — Directora de Ejecución de Obras (N3)</strong>
          <textarea class="inp-obs-partida" rows="2" placeholder="Fundamento de aprobación definitiva o rechazo contractual (obligatorio)..." style="width:100%; margin:6px 0;"></textarea>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-decision-final-partida" data-decision="APROBADA" style="background:#15803d; padding:7px 13px; font-size:0.8rem;">Aprobar Definitivamente</button>
            <button type="button" class="btn-decision-final-partida" data-decision="RECHAZADA" style="background:#dc2626; padding:7px 13px; font-size:0.8rem;">Rechazar Definitivamente</button>
            <button type="button" class="secundario btn-devolver-partida" data-etapa="EJECUCION_OBRAS" style="padding:7px 11px; font-size:0.78rem;">Devolver para Corrección</button>
          </div>
        </div>`;
    } else if (s.estatus === "APROBADA_PENDIENTE_ADENDUM" && ["UNIDAD_CONTRATACIONES", "DIRECTORA_CONTRATACIONES", "SUPER_ADMIN"].includes(rol)) {
      bloqueAccion = `
        <div class="kpi-box" style="margin-top:10px; border-top-color:#15803d;">
          <strong style="font-size:0.82rem; color:#15803d;">Cierre Documental — Unidad de Apoyo de Ejecución de Obras (N2)</strong>
          <div class="grid-2" style="margin-top:6px; gap:8px;">
            <input type="text" class="inp-adendum-nro" placeholder="N° de Adendum / Modificación *" style="width:100%;" />
            <input type="date" class="inp-adendum-fecha" style="width:100%;" />
            <div style="grid-column: 1 / -1;">
              <input type="file" class="inp-adendum-file" accept=".pdf,.xlsx,.xls,.doc,.docx,image/*" style="width:100%;" />
            </div>
          </div>
          <button type="button" class="btn-cerrar-adendum" style="margin-top:8px; background:#0f2c59; padding:6px 12px; font-size:0.78rem;">Cargar Adendum al Expediente y Cerrar Trámite</button>
        </div>`;
    } else if (s.estatus === "DEVUELTA" && ["CONTRATISTA", "INSPECCION", "SUPER_ADMIN"].includes(rol)) {
      bloqueAccion = `
        <div class="kpi-box" style="margin-top:10px; border-top-color:#64748b;">
          <strong style="font-size:0.82rem;">Solicitud Devuelta — Reenvío Corregido</strong>
          <textarea class="inp-obs-partida" rows="2" placeholder="Describe las correcciones o aclaratorias realizadas..." style="width:100%; margin:6px 0;"></textarea>
          <button type="button" class="btn-reenviar-partida" style="background:#0f2c59; padding:6px 12px; font-size:0.78rem;">Reenviar a Inspección (N1)</button>
        </div>`;
    }

    // Bloque informativo exclusivo para el Ingeniero Supervisor asignado (sin potestad de aprobar)
    const bloqueSupervisor = esSup ? `
      <div class="alerta-sup-conocimiento">
        <strong>Notificación al Ingeniero Supervisor Responsable (Solo Conocimiento):</strong>
        <span style="display:block; margin-top:2px; color:var(--texto-suave);">
          ${s.supervisor_visto_at ? `Acuse registrado el ${formatearFechaHora(s.supervisor_visto_at)}.` : "Pendiente tu acuse de recibo."}
          La aprobación definitiva corresponde exclusivamente a la Directora de Ejecución de Obras.
        </span>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px; align-items:center;">
          <input type="text" class="inp-sup-obs" value="${escaparHtml(s.supervisor_observacion || "")}" placeholder="Observación técnica informativa (opcional)..." style="flex:1; min-width:200px; padding:5px 8px; font-size:0.8rem;" />
          <button type="button" class="btn-acuse-supervisor" style="background:#0284c7; padding:5px 11px; font-size:0.77rem;">
            ${s.supervisor_visto_at ? "Actualizar Nota Informativa" : "Marcar Visto / Guardar Nota"}
          </button>
        </div>
      </div>
    ` : (s.supervisor_observacion ? `
      <div style="margin-top:8px; padding:7px 10px; border-left:3px solid #0284c7; background:var(--superficie-suave); font-size:0.79rem;">
        <strong>Nota informativa Ing. Supervisor (${escaparHtml(s.supervisor_nombre || "Asignado")}):</strong> ${escaparHtml(s.supervisor_observacion)}
      </div>` : "");

    return `
      <div class="partida-card" data-sol-id="${s.id}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
          <div>
            <strong>${escaparHtml(s.codigo_tramite || `SP-${s.id}`)}</strong> ·
            <span class="badge badge-NEUTRO" style="font-size:0.7rem;">${escaparHtml(TIPOS_MODIFICACION[s.tipo_modificacion] || s.tipo_modificacion)}</span>
            <h4 style="margin:4px 0 2px; font-size:0.96rem;">${escaparHtml(s.titulo)}</h4>
            <small style="color:var(--texto-suave);">
              Obra: <strong>${escaparHtml(obra ? `${obra.codigo} — ${obra.nombre}` : `#${s.obra_id}`)}</strong> ·
              Solicita: ${escaparHtml(s.solicitado_por_nombre)} (${escaparHtml(s.solicitado_por_rol)}) ·
              ${formatearFechaHora(s.created_at)}
            </small>
          </div>
          <span class="badge ${estInfo.badge}">${escaparHtml(estInfo.label)}</span>
        </div>

        ${construirBarraPasos(s.estatus)}

        <div style="font-size:0.83rem; margin-top:6px;">
          <strong>Justificación técnica:</strong> ${escaparHtml(s.justificacion_tecnica)}
        </div>

        <div style="display:flex; gap:14px; flex-wrap:wrap; margin-top:8px; font-size:0.8rem; color:var(--texto-suave);">
          <span>Monto estimado: <strong style="color:var(--texto);">${escaparHtml(formatearMonto(s.monto_estimado, s.moneda))}</strong></span>
          ${s.cantidad_estimada ? `<span>Metrado: <strong>${s.cantidad_estimada} ${escaparHtml(s.unidad_medida || "")}</strong></span>` : ""}
          ${Number(s.impacto_plazo_dias) > 0 ? `<span>Impacto en plazo: <strong>+${s.impacto_plazo_dias} días</strong></span>` : ""}
          <span>Ing. Supervisor notificado: <strong>${escaparHtml(s.supervisor_nombre || "Por asignar")}</strong> ${s.supervisor_visto_at ? "(Visto)" : "(Sin acuse)"}</span>
        </div>

        ${soportes.length ? `
          <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <strong style="font-size:0.78rem;">Soportes:</strong>
            ${soportes.map((a) => `<a href="${escaparHtml(a.url)}" target="_blank" rel="noopener" style="font-size:0.78rem; padding:3px 8px; border:1px solid var(--borde); border-radius:6px; text-decoration:none;">📎 ${escaparHtml(a.nombre || "Documento")}</a>`).join("")}
          </div>` : ""}

        ${s.adendum_url ? `
          <div style="margin-top:8px; font-size:0.8rem; color:#15803d;">
            <strong>Adendum formalizado (${escaparHtml(s.adendum_numero || "S/N")}):</strong>
            <a href="${escaparHtml(s.adendum_url)}" target="_blank" rel="noopener">Ver / Descargar ${escaparHtml(s.adendum_nombre || "Adendum")}</a>
          </div>` : ""}

        ${bloqueSupervisor}
        ${bloqueAccion}

        ${historial.length ? `
          <details style="margin-top:10px; font-size:0.78rem;">
            <summary style="cursor:pointer; font-weight:700; color:var(--primario);">Historial auditable (${historial.length} eventos)</summary>
            <div style="margin-top:6px; padding-left:10px; border-left:2px solid var(--borde);">
              ${historial.map((h) => `
                <div style="margin-bottom:5px;">
                  <strong>${formatearFechaHora(h.fecha)}</strong> · ${escaparHtml(h.usuario)} (${escaparHtml(h.rol)}) — <em>${escaparHtml(h.accion)}</em>: ${escaparHtml(h.observacion)}
                </div>
              `).join("")}
            </div>
          </details>` : ""}
      </div>
    `;
  }).join("");

  enlazarEventosCardsPartidas();
}

function enlazarEventosCardsPartidas() {
  const cont = document.getElementById("contenedorCardsPartidas");
  if (!cont) return;
  const auth = obtenerAuth();
  const nombreUsr = auth.perfil?.nombre_completo || "Usuario FVR";
  const rol = String(auth.rolEfectivo || "").toUpperCase();

  // Acuse / observación informativa del Ingeniero Supervisor
  cont.querySelectorAll(".btn-acuse-supervisor").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".partida-card");
      const id = Number(card?.getAttribute("data-sol-id"));
      const sol = solicitudesCache.find((x) => Number(x.id) === id);
      if (!sol) return;
      const obs = card.querySelector(".inp-sup-obs")?.value.trim() || null;
      const hist = Array.isArray(sol.historial_dictamenes) ? [...sol.historial_dictamenes] : [];
      hist.push({
        fecha: new Date().toISOString(),
        usuario: nombreUsr,
        rol,
        accion: "ACUSE_SUPERVISOR_INFORMATIVO",
        observacion: obs || "Acuse de recibo registrado (solo conocimiento)."
      });
      btn.disabled = true;
      const { error } = await supabase
        .from("obras_solicitudes_partidas")
        .update({
          supervisor_visto_at: new Date().toISOString(),
          supervisor_observacion: obs,
          historial_dictamenes: hist
        })
        .eq("id", id);
      btn.disabled = false;
      if (error) alert("Error guardando acuse: " + error.message);
      else await cargarSolicitudesPartidas();
    });
  });

  // Avanzar filtro (Inspección -> Estadal -> DG -> Directora Ejecución de Obras)
  cont.querySelectorAll(".btn-avanzar-partida").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".partida-card");
      const id = Number(card?.getAttribute("data-sol-id"));
      const sol = solicitudesCache.find((x) => Number(x.id) === id);
      if (!sol) return;
      const obs = card.querySelector(".inp-obs-partida")?.value.trim();
      if (!obs) {
        alert("Debes escribir tu criterio / observación antes de elevar la solicitud.");
        return;
      }
      const destino = btn.getAttribute("data-destino");
      const etapa = btn.getAttribute("data-etapa");
      const ahora = new Date().toISOString();
      const hist = Array.isArray(sol.historial_dictamenes) ? [...sol.historial_dictamenes] : [];
      hist.push({ fecha: ahora, usuario: nombreUsr, rol, accion: `CRITERIO_${etapa}`, observacion: obs });

      const upd = { estatus: destino, historial_dictamenes: hist };
      if (etapa === "INSPECCION") {
        upd.criterio_inspeccion = obs;
        upd.inspeccion_por_nombre = nombreUsr;
        upd.inspeccion_en = ahora;
      } else if (etapa === "ESTADAL") {
        upd.criterio_estadal = obs;
        upd.estadal_por_nombre = nombreUsr;
        upd.estadal_en = ahora;
      } else if (etapa === "DG") {
        upd.criterio_dg = obs;
        upd.dg_por_nombre = nombreUsr;
        upd.dg_en = ahora;
      }

      btn.disabled = true;
      const { error } = await supabase.from("obras_solicitudes_partidas").update(upd).eq("id", id);
      btn.disabled = false;
      if (error) alert("Error actualizando solicitud: " + error.message);
      else await cargarSolicitudesPartidas();
    });
  });

  // Devolver para corrección
  cont.querySelectorAll(".btn-devolver-partida").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".partida-card");
      const id = Number(card?.getAttribute("data-sol-id"));
      const sol = solicitudesCache.find((x) => Number(x.id) === id);
      if (!sol) return;
      const obs = card.querySelector(".inp-obs-partida")?.value.trim();
      if (!obs) {
        alert("Indica el motivo de devolución para que el solicitante pueda corregirlo.");
        return;
      }
      const etapa = btn.getAttribute("data-etapa");
      const hist = Array.isArray(sol.historial_dictamenes) ? [...sol.historial_dictamenes] : [];
      hist.push({ fecha: new Date().toISOString(), usuario: nombreUsr, rol, accion: `DEVUELTA_${etapa}`, observacion: obs });

      btn.disabled = true;
      const { error } = await supabase
        .from("obras_solicitudes_partidas")
        .update({ estatus: "DEVUELTA", historial_dictamenes: hist })
        .eq("id", id);
      btn.disabled = false;
      if (error) alert("Error devolviendo solicitud: " + error.message);
      else await cargarSolicitudesPartidas();
    });
  });

  // Decisión definitiva EXCLUSIVA: Directora de Ejecución de Obras
  cont.querySelectorAll(".btn-decision-final-partida").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!["DIRECTORA_CONTRATACIONES", "SUPER_ADMIN"].includes(rol)) {
        alert("Solo la Directora de Ejecución de Obras tiene potestad para aprobar o rechazar definitivamente.");
        return;
      }
      const card = btn.closest(".partida-card");
      const id = Number(card?.getAttribute("data-sol-id"));
      const sol = solicitudesCache.find((x) => Number(x.id) === id);
      if (!sol) return;
      const obs = card.querySelector(".inp-obs-partida")?.value.trim();
      if (!obs) {
        alert("Ingresa el fundamento de tu decisión definitiva.");
        return;
      }
      const decision = btn.getAttribute("data-decision");
      const nuevoEstatus = decision === "APROBADA" ? "APROBADA_PENDIENTE_ADENDUM" : "RECHAZADA";
      const ahora = new Date().toISOString();
      const hist = Array.isArray(sol.historial_dictamenes) ? [...sol.historial_dictamenes] : [];
      hist.push({ fecha: ahora, usuario: nombreUsr, rol, accion: `DECISION_FINAL_${decision}`, observacion: obs });

      btn.disabled = true;
      const { error } = await supabase
        .from("obras_solicitudes_partidas")
        .update({
          estatus: nuevoEstatus,
          decision_final: decision,
          decision_final_obs: obs,
          decidido_por_id: auth.sesion.user.id,
          decidido_por_nombre: nombreUsr,
          decidido_en: ahora,
          historial_dictamenes: hist
        })
        .eq("id", id);
      btn.disabled = false;
      if (error) alert("Error registrando decisión definitiva: " + error.message);
      else await cargarSolicitudesPartidas();
    });
  });

  // Cierre documental (Adendum al expediente)
  cont.querySelectorAll(".btn-cerrar-adendum").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".partida-card");
      const id = Number(card?.getAttribute("data-sol-id"));
      const sol = solicitudesCache.find((x) => Number(x.id) === id);
      if (!sol) return;
      const nro = card.querySelector(".inp-adendum-nro")?.value.trim();
      const fecha = card.querySelector(".inp-adendum-fecha")?.value || new Date().toISOString().slice(0, 10);
      const file = card.querySelector(".inp-adendum-file")?.files?.[0] || null;
      if (!nro) {
        alert("Ingresa el número de Adendum o Modificación Presupuestaria.");
        return;
      }

      btn.disabled = true;
      try {
        let adendumUrl = null;
        let adendumNombre = null;
        let adendumDocId = null;

        if (file) {
          const subido = await subirArchivoPartida(file, sol.obra_id, "adendum");
          adendumUrl = subido.url;
          adendumNombre = subido.nombre;

          const { data: docExp } = await supabase
            .from("obras_expediente_documentos")
            .insert({
              obra_id: sol.obra_id,
              categoria: "CONTRACTUAL_PRESUPUESTARIO",
              tipo_documento: "Adendum / Presupuesto Modificado",
              titulo: `Adendum ${nro} — ${sol.titulo}`,
              estatus: "APROBADO",
              observacion: `Cierre de solicitud ${sol.codigo_tramite || sol.id}`,
              archivo_url: subido.url,
              storage_path: subido.path,
              archivo_nombre: subido.nombre,
              archivo_mime: subido.mime,
              archivo_bytes: subido.bytes,
              subido_por_id: auth.sesion.user.id,
              subido_por_nombre: nombreUsr,
              subido_por_rol: rol,
              fecha_documento: fecha
            })
            .select("id")
            .maybeSingle();
          if (docExp?.id) adendumDocId = docExp.id;
        }

        const ahora = new Date().toISOString();
        const hist = Array.isArray(sol.historial_dictamenes) ? [...sol.historial_dictamenes] : [];
        hist.push({ fecha: ahora, usuario: nombreUsr, rol, accion: "ADENDUM_CARGADO", observacion: `Adendum ${nro} registrado en expediente.` });

        const { error } = await supabase
          .from("obras_solicitudes_partidas")
          .update({
            estatus: "APROBADA_EN_CONTRATO",
            adendum_numero: nro,
            adendum_fecha: fecha,
            adendum_documento_id: adendumDocId,
            adendum_url: adendumUrl,
            adendum_nombre: adendumNombre,
            cerrado_por_id: auth.sesion.user.id,
            cerrado_por_nombre: nombreUsr,
            cerrado_en: ahora,
            historial_dictamenes: hist
          })
          .eq("id", id);
        if (error) throw error;
        alert("Adendum registrado y trámite cerrado exitosamente.");
        await cargarSolicitudesPartidas();
      } catch (err) {
        alert("Error cerrando adendum: " + (err.message || "Revisa los datos"));
      } finally {
        btn.disabled = false;
      }
    });
  });

  // Reenvío de solicitud devuelta
  cont.querySelectorAll(".btn-reenviar-partida").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".partida-card");
      const id = Number(card?.getAttribute("data-sol-id"));
      const sol = solicitudesCache.find((x) => Number(x.id) === id);
      if (!sol) return;
      const obs = card.querySelector(".inp-obs-partida")?.value.trim();
      if (!obs) {
        alert("Describe brevemente las correcciones realizadas.");
        return;
      }
      const hist = Array.isArray(sol.historial_dictamenes) ? [...sol.historial_dictamenes] : [];
      hist.push({ fecha: new Date().toISOString(), usuario: nombreUsr, rol, accion: "REENVIO_CORREGIDO", observacion: obs });

      btn.disabled = true;
      const { error } = await supabase
        .from("obras_solicitudes_partidas")
        .update({
          estatus: "EN_REVISION_INSPECCION",
          numero_reintento: (Number(sol.numero_reintento) || 1) + 1,
          historial_dictamenes: hist
        })
        .eq("id", id);
      btn.disabled = false;
      if (error) alert("Error reenviando solicitud: " + error.message);
      else await cargarSolicitudesPartidas();
    });
  });
}

function iniciarModuloPartidas() {
  crearInterfazPartidas();
  window.addEventListener("fvr:datos-cargados", () => {
    cargarSolicitudesPartidas();
  });
  window.addEventListener("fvr:obra-seleccionada", () => {
    if (filtroSoloObraActual && !document.getElementById("panelPartidasFVR")?.classList.contains("oculto")) {
      renderizarListaPartidas();
    }
  });
  window.addEventListener("fvr:auth-cambio", () => {
    if (obtenerAuth().sesion) {
      cargarSolicitudesPartidas();
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloPartidas);
} else {
  iniciarModuloPartidas();
}
