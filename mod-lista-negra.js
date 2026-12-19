// mod-lista-negra.js — Lista Negra de Obras Sin Atender / Canceladas por Motivos Técnicos
// Completamente aislada de public.obras: NO suma a KPIs, mapa ni altera correlativos SEG-XXX.
import {
  cargarListaNegra,
  guardarObraListaNegra,
  eliminarObraListaNegra
} from "./supabase-api.js";
import {
  VE_ESTADOS_ETIQUETAS,
  normalizarEstadoVE,
  poblarSelectEstadosVE
} from "./ve-geo.js";

const ROLES_EDITAR_LISTA_NEGRA = new Set([
  "SUPER_ADMIN",
  "DIRECTOR_GENERAL",
  "PRESIDENCIA",
  "DIRECTORA_CONTRATACIONES",
  "INGENIERO_SUPERVISOR"
]);

const ROLES_ELIMINAR_LISTA_NEGRA = new Set([
  "SUPER_ADMIN",
  "DIRECTOR_GENERAL"
]);

const ESTATUS_LISTA_NEGRA = {
  LISTA_NEGRA_PENDIENTE_JUSTIFICACION: {
    label: "Pendiente de Justificación Técnica",
    badge: "badge-AMARILLO"
  },
  EN_EVALUACION_DIRECCION: {
    label: "En Evaluación Directiva",
    badge: "badge-NEUTRO"
  },
  JUSTIFICADA_TECNICAMENTE: {
    label: "Justificada Técnicamente (Archivada)",
    badge: "badge-ROJO"
  },
  DESCARTADA_DEFINITIVA: {
    label: "Descartada Definitivamente",
    badge: "badge-NEGRO"
  }
};

let itemsListaNegra = [];
let editandoLnId = null;

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function obtenerAuth() {
  return window.FVR_AUTH || { sesion: null, perfil: null, rolEfectivo: "ANON", esSuperAdmin: false };
}

function puedeEditarLN() {
  return ROLES_EDITAR_LISTA_NEGRA.has(String(obtenerAuth().rolEfectivo || "").toUpperCase());
}

function puedeEliminarLN() {
  return ROLES_ELIMINAR_LISTA_NEGRA.has(String(obtenerAuth().rolEfectivo || "").toUpperCase());
}

function fmtFecha(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function inyectarEstilosListaNegra() {
  if (document.getElementById("estilosModListaNegraFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosModListaNegraFVR";
  st.textContent = `
    #btnToggleListaNegra {
      border-bottom: 2.5px solid #334155 !important;
      font-weight: 700 !important;
    }
    .ln-aviso-aislamiento {
      margin-top: 10px;
      padding: 10px 14px;
      border-radius: 9px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 5px solid #0f172a;
      color: #1e293b;
      font-size: 0.82rem;
      line-height: 1.45;
    }
    .ln-badge-cnt {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      margin-left: 5px;
      border-radius: 999px;
      background: #0f172a;
      color: #f8fafc;
      font-size: 0.68rem;
      font-weight: 800;
    }
    @media print {
      #panelListaNegraFVR .no-print-ln { display: none !important; }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazListaNegra() {
  inyectarEstilosListaNegra();
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnToggleListaNegra")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleListaNegra";
    btn.textContent = "Lista Negra (Sin Atender)";
    btn.title = "Registro aislado de obras canceladas / sin atender por motivos técnicos (no suma a indicadores)";
    const refBtn = document.getElementById("btnToggleSinEtiqueta");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btn, refBtn.nextSibling);
    } else {
      barra.appendChild(btn);
    }

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelListaNegraFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await recargarListaNegra();
      }
    });
  }

  if (!document.getElementById("panelListaNegraFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelListaNegraFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #0f172a;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Lista Negra — Obras Sin Atender / Canceladas (Motivos Técnicos)</h3>
            <small style="color:var(--texto-suave);">Repositorio aislado para documentar razones técnicas de no ejecución sin afectar indicadores ni correlativos SEG-XXX.</small>
          </div>
          <div style="display:flex; gap:7px; flex-wrap:wrap;" class="no-print-ln">
            <button type="button" id="btnLnExportCsv" class="secundario" style="padding:5px 10px; font-size:0.78rem;">Exportar Excel (.csv)</button>
            <button type="button" id="btnLnRefrescar" class="secundario" style="padding:5px 10px; font-size:0.78rem;">Actualizar</button>
            <button type="button" id="btnCerrarListaNegra" class="secundario">Cerrar</button>
          </div>
        </div>

        <div class="ln-aviso-aislamiento">
          <strong>Aislamiento de Indicadores Garantizado:</strong> Las obras registradas aquí pertenecen exclusivamente a la tabla <code>public.obras_sin_atender</code>.
          <strong>No se suman</strong> al conteo nacional de obras, ni al avance promedio, ni al mapa operativo, ni consumen números correlativos <code>SEG-XXX</code>.
        </div>

        <div id="lnKpisResumen" class="kpis-fila" style="margin-top:12px;"></div>

        <div style="margin-top:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;" class="no-print-ln">
          <div style="display:flex; gap:8px; flex-wrap:wrap; flex:1;">
            <select id="lnFiltroEstado" style="min-width:170px;"></select>
            <select id="lnFiltroEstatus" style="min-width:210px;">
              <option value="">Todos los estatus de revisión</option>
              ${Object.entries(ESTATUS_LISTA_NEGRA)
                .map(([k, v]) => `<option value="${k}">${escaparHtml(v.label)}</option>`)
                .join("")}
            </select>
            <input id="lnBuscarTexto" type="search" placeholder="Buscar obra, código, motivo o justificación..." style="flex:1; min-width:190px;" />
          </div>
          <button type="button" id="btnLnToggleForm" style="background:#0f172a; padding:6px 12px; font-size:0.8rem;">+ Registrar Obra Sin Atender</button>
        </div>

        <form id="formListaNegraFVR" class="oculto no-print-ln" style="margin-top:12px; padding:14px; border:1px solid #334155; border-radius:10px; background:var(--superficie-suave);">
          <strong id="lnTituloForm" style="display:block; margin-bottom:10px; font-size:0.92rem; color:#0f172a;">Registrar Obra en Lista Negra (Sin Atender)</strong>
          <div class="grid-2">
            <div>
              <label for="lnCodigoInp">Código de Referencia (aislado, ej. LN-FVR-001) *</label>
              <input id="lnCodigoInp" type="text" required placeholder="Ej. LN-FVR-001" style="width:100%;" />
            </div>
            <div>
              <label for="lnEstadoSel">Entidad Federal *</label>
              <select id="lnEstadoSel" required style="width:100%;"></select>
            </div>
            <div style="grid-column: 1 / -1;">
              <label for="lnNombreInp">Nombre de la Obra / Urbanismo *</label>
              <input id="lnNombreInp" type="text" required placeholder="Ej. URBANISMO OPPPE 64" style="width:100%;" />
            </div>
            <div>
              <label for="lnEdifInp">Edificación / Referencia</label>
              <input id="lnEdifInp" type="text" placeholder="Ej. Torre / Bloque / Sector" style="width:100%;" />
            </div>
            <div>
              <label for="lnMuniParrInp">Municipio / Parroquia</label>
              <input id="lnMuniParrInp" type="text" placeholder="Ej. VARGAS / URIMARE" style="width:100%;" />
            </div>
            <div>
              <label for="lnEtiquetaSel">Etiqueta de Habitabilidad (si tenía)</label>
              <select id="lnEtiquetaSel" style="width:100%;">
                <option value="GRIS">SIN ETIQUETA (GRIS)</option>
                <option value="ROJO">ROJO</option>
                <option value="AMARILLO">AMARILLO</option>
                <option value="VERDE">VERDE</option>
                <option value="BLANCA">BLANCA</option>
                <option value="NEGRO">NEGRO</option>
              </select>
            </div>
            <div>
              <label for="lnEstatusSel">Estatus de Revisión *</label>
              <select id="lnEstatusSel" required style="width:100%;">
                ${Object.entries(ESTATUS_LISTA_NEGRA)
                  .map(([k, v]) => `<option value="${k}">${escaparHtml(v.label)}</option>`)
                  .join("")}
              </select>
            </div>
            <div style="grid-column: 1 / -1;">
              <label for="lnMotivoInp">Motivo Técnico Principal de No Ejecución *</label>
              <input id="lnMotivoInp" type="text" required placeholder="Ej. Daño estructural irreversible / Fuera de competencia técnica / Atendida por otro ente" style="width:100%;" />
            </div>
            <div style="grid-column: 1 / -1;">
              <label for="lnJustificacionInp">Justificación Técnica Detallada (Soporte de Decisión)</label>
              <textarea id="lnJustificacionInp" rows="3" placeholder="Describe los hallazgos técnicos, informe de inspección o razones por las cuales no se ejecutó esta obra..." style="width:100%;"></textarea>
            </div>
          </div>
          <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarLn" style="background:#0f172a;">Guardar en Lista Negra</button>
            <button type="button" id="btnCancelarLn" class="secundario">Cancelar</button>
          </div>
        </form>

        <div style="margin-top:14px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Referencia / Etiqueta</th>
                <th>Obra / Ubicación</th>
                <th>Estatus Revisión</th>
                <th>Motivo y Justificación Técnica</th>
                <th>Origen / Actualización</th>
                <th class="no-print-ln">Acciones</th>
              </tr>
            </thead>
            <tbody id="tbodyListaNegraFVR">
              <tr><td colspan="6">Cargando Lista Negra...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    poblarSelectEstadosVE(document.getElementById("lnFiltroEstado"), {
      incluirTodos: true,
      valorTodos: "",
      etiquetaTodos: "Todos los Estados"
    });
    poblarSelectEstadosVE(document.getElementById("lnEstadoSel"), {
      incluirTodos: false,
      valorActual: ""
    });

    document.getElementById("btnCerrarListaNegra")?.addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("btnLnRefrescar")?.addEventListener("click", recargarListaNegra);
    document.getElementById("btnLnExportCsv")?.addEventListener("click", exportarCsvListaNegra);
    document.getElementById("lnFiltroEstado")?.addEventListener("change", renderizarTablaListaNegra);
    document.getElementById("lnFiltroEstatus")?.addEventListener("change", renderizarTablaListaNegra);
    document.getElementById("lnBuscarTexto")?.addEventListener("input", renderizarTablaListaNegra);

    document.getElementById("btnLnToggleForm")?.addEventListener("click", () => {
      const f = document.getElementById("formListaNegraFVR");
      if (!f) return;
      if (f.classList.contains("oculto")) {
        limpiarFormListaNegra();
        f.classList.remove("oculto");
      } else {
        f.classList.add("oculto");
      }
    });

    document.getElementById("btnCancelarLn")?.addEventListener("click", () => {
      limpiarFormListaNegra();
      document.getElementById("formListaNegraFVR")?.classList.add("oculto");
    });

    document.getElementById("formListaNegraFVR")?.addEventListener("submit", guardarFormularioListaNegra);
  }
}

function limpiarFormListaNegra() {
  editandoLnId = null;
  document.getElementById("formListaNegraFVR")?.reset();
  const cod = document.getElementById("lnCodigoInp");
  if (cod) cod.value = `LN-FVR-${String(itemsListaNegra.length + 1).padStart(3, "0")}`;
  const tit = document.getElementById("lnTituloForm");
  if (tit) tit.textContent = "Registrar Obra en Lista Negra (Sin Atender)";
  const btnG = document.getElementById("btnGuardarLn");
  if (btnG) btnG.textContent = "Guardar en Lista Negra";
}

function cargarEnFormListaNegra(item) {
  if (!item) return;
  editandoLnId = Number(item.id);
  document.getElementById("lnCodigoInp").value = item.codigo_referencia || "";
  const estNorm = normalizarEstadoVE(item.estado_geografico || "LA GUAIRA");
  const selEst = document.getElementById("lnEstadoSel");
  if (selEst) {
    selEst.value = Array.from(selEst.options).some((o) => o.value === estNorm) ? estNorm : "";
  }
  document.getElementById("lnNombreInp").value = item.nombre || "";
  document.getElementById("lnEdifInp").value = item.edificacion || "";
  document.getElementById("lnMuniParrInp").value = item.municipio_parroquia || "";
  document.getElementById("lnEtiquetaSel").value = String(item.etiqueta_habitabilidad || "GRIS").toUpperCase();
  document.getElementById("lnEstatusSel").value = item.estatus_revision || "LISTA_NEGRA_PENDIENTE_JUSTIFICACION";
  document.getElementById("lnMotivoInp").value = item.motivo_tecnico || "";
  document.getElementById("lnJustificacionInp").value = item.justificacion_tecnica || "";

  document.getElementById("lnTituloForm").textContent = `Documentar Justificación Técnica: ${item.codigo_referencia}`;
  document.getElementById("btnGuardarLn").textContent = "Actualizar Justificación Técnica";
  const f = document.getElementById("formListaNegraFVR");
  f?.classList.remove("oculto");
  f?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function guardarFormularioListaNegra(e) {
  e.preventDefault();
  if (!puedeEditarLN()) {
    alert("Tu rol no tiene permiso para editar la Lista Negra.");
    return;
  }

  const estSel = document.getElementById("lnEstadoSel").value;
  const estadoParaBD = estSel === "CARACAS" ? "DISTRITO CAPITAL" : estSel;

  const btn = document.getElementById("btnGuardarLn");
  if (btn) btn.disabled = true;

  const existente = editandoLnId ? itemsListaNegra.find((x) => Number(x.id) === editandoLnId) : null;
  const res = await guardarObraListaNegra(
    {
      codigo_referencia: document.getElementById("lnCodigoInp").value,
      nombre: document.getElementById("lnNombreInp").value,
      edificacion: document.getElementById("lnEdifInp").value,
      estado_geografico: estadoParaBD,
      municipio_parroquia: document.getElementById("lnMuniParrInp").value,
      etiqueta_habitabilidad: document.getElementById("lnEtiquetaSel").value,
      estatus_revision: document.getElementById("lnEstatusSel").value,
      motivo_tecnico: document.getElementById("lnMotivoInp").value,
      justificacion_tecnica: document.getElementById("lnJustificacionInp").value,
      fuente_origen: existente?.fuente_origen || "Registro manual FVR",
      id_origen_externo: existente?.id_origen_externo || null
    },
    editandoLnId
  );

  if (btn) btn.disabled = false;
  if (!res.ok) {
    alert("Error guardando en Lista Negra: " + (res.error || "Verifica los datos"));
    return;
  }

  alert(editandoLnId ? "Justificación técnica actualizada correctamente." : "Obra agregada a la Lista Negra (aislada de indicadores).");
  limpiarFormListaNegra();
  document.getElementById("formListaNegraFVR")?.classList.add("oculto");
  await recargarListaNegra();
}

function pintarKpisListaNegra() {
  const box = document.getElementById("lnKpisResumen");
  if (!box) return;

  const total = itemsListaNegra.length;
  const pend = itemsListaNegra.filter((x) => x.estatus_revision === "LISTA_NEGRA_PENDIENTE_JUSTIFICACION").length;
  const justif = itemsListaNegra.filter((x) => x.estatus_revision === "JUSTIFICADA_TECNICAMENTE" || x.estatus_revision === "DESCARTADA_DEFINITIVA").length;
  const estados = new Set(itemsListaNegra.map((x) => normalizarEstadoVE(x.estado_geografico))).size;

  box.innerHTML = `
    <div class="kpi-box" style="border-top-color:#0f172a;"><small>Total en Lista Negra</small><div><strong>${total}</strong><small style="text-transform:none;">Fuera de KPIs y SEG-XXX</small></div></div>
    <div class="kpi-box" style="border-top-color:#d97706;"><small>Pendientes por Justificar</small><div><strong style="color:#b45309;">${pend}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#dc2626;"><small>Justificadas / Archivadas</small><div><strong>${justif}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#475569;"><small>Entidades Involucradas</small><div><strong>${estados}</strong></div></div>
  `;

  const btnMenu = document.getElementById("btnToggleListaNegra");
  if (btnMenu) {
    btnMenu.innerHTML =
      total > 0
        ? `Lista Negra (Sin Atender) <span class="ln-badge-cnt" title="${total} obra(s) en Lista Negra">${total}</span>`
        : "Lista Negra (Sin Atender)";
  }
}

function renderizarTablaListaNegra() {
  const tbody = document.getElementById("tbodyListaNegraFVR");
  if (!tbody) return;

  const fEst = document.getElementById("lnFiltroEstado")?.value || "";
  const fStatus = document.getElementById("lnFiltroEstatus")?.value || "";
  const q = (document.getElementById("lnBuscarTexto")?.value || "").toLowerCase().trim();
  const editable = puedeEditarLN();
  const eliminable = puedeEliminarLN();

  document.getElementById("btnLnToggleForm")?.classList.toggle("oculto", !editable);

  const filtrados = itemsListaNegra.filter((it) => {
    if (fEst && normalizarEstadoVE(it.estado_geografico) !== normalizarEstadoVE(fEst)) return false;
    if (fStatus && it.estatus_revision !== fStatus) return false;
    if (
      q &&
      !`${it.codigo_referencia || ""} ${it.nombre || ""} ${it.edificacion || ""} ${it.estado_geografico || ""} ${it.municipio_parroquia || ""} ${it.motivo_tecnico || ""} ${it.justificacion_tecnica || ""}`
        .toLowerCase()
        .includes(q)
    ) {
      return false;
    }
    return true;
  });

  if (!filtrados.length) {
    tbody.innerHTML = `<tr><td colspan="6">No hay obras en la Lista Negra bajo este filtro.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtrados
    .map((it) => {
      const stInfo = ESTATUS_LISTA_NEGRA[it.estatus_revision] || {
        label: it.estatus_revision || "En revisión",
        badge: "badge-NEUTRO"
      };
      const etq = String(it.etiqueta_habitabilidad || "GRIS").toUpperCase();
      const estVis = VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(it.estado_geografico)] || it.estado_geografico;
      return `
        <tr>
          <td style="white-space:nowrap;">
            <strong>${escaparHtml(it.codigo_referencia)}</strong>
            <div style="margin-top:4px;"><span class="badge badge-${escaparHtml(etq)}" style="font-size:0.68rem;">${etq === "GRIS" ? "SIN ETIQUETA (GRIS)" : escaparHtml(etq)}</span></div>
          </td>
          <td>
            <strong>${escaparHtml(it.nombre)}</strong>
            ${it.edificacion && it.edificacion !== it.nombre ? `<small style="display:block; color:var(--texto-suave);">Edif.: ${escaparHtml(it.edificacion)}</small>` : ""}
            <small style="display:block; color:var(--primario); font-weight:600; margin-top:2px;">${escaparHtml(estVis)}${it.municipio_parroquia ? ` · ${escaparHtml(it.municipio_parroquia)}` : ""}</small>
          </td>
          <td style="white-space:nowrap;">
            <span class="badge ${stInfo.badge}" style="font-size:0.7rem;">${escaparHtml(stInfo.label)}</span>
          </td>
          <td style="font-size:0.81rem; max-width:340px;">
            <div><strong>${escaparHtml(it.motivo_tecnico || "Por documentar")}</strong></div>
            ${it.justificacion_tecnica ? `<small style="display:block; color:var(--texto-suave); margin-top:3px;">${escaparHtml(it.justificacion_tecnica)}</small>` : `<small style="display:block; color:#b45309; margin-top:3px;">Pendiente redactar justificación técnica.</small>`}
          </td>
          <td style="font-size:0.76rem; white-space:nowrap;">
            <div>${escaparHtml(it.fuente_origen || "—")}</div>
            <small style="display:block; color:var(--texto-suave);">${fmtFecha(it.actualizado_en || it.creado_en)}</small>
          </td>
          <td class="no-print-ln" style="white-space:nowrap;">
            ${editable ? `<button type="button" class="secundario btn-ln-editar" data-id="${it.id}" style="padding:4px 8px; font-size:0.75rem;">Justificar / Editar</button>` : "<small style='color:var(--texto-suave);'>Solo lectura</small>"}
            ${eliminable ? `<button type="button" class="secundario btn-ln-borrar" data-id="${it.id}" style="padding:4px 8px; font-size:0.75rem; color:#dc2626; margin-left:4px;">Eliminar</button>` : ""}
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-ln-editar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = itemsListaNegra.find((x) => Number(x.id) === id);
      if (item) cargarEnFormListaNegra(item);
    });
  });

  tbody.querySelectorAll(".btn-ln-borrar").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = itemsListaNegra.find((x) => Number(x.id) === id);
      if (!item || !confirm(`¿Eliminar "${item.nombre}" (${item.codigo_referencia}) de la Lista Negra?`)) return;
      const res = await eliminarObraListaNegra(id);
      if (!res.ok) {
        alert("Error eliminando registro: " + res.error);
        return;
      }
      await recargarListaNegra();
    });
  });
}

function exportarCsvListaNegra() {
  if (!itemsListaNegra.length) {
    alert("No hay registros en la Lista Negra para exportar.");
    return;
  }
  const cols = [
    "Codigo_Referencia", "Nombre", "Edificacion", "Estado", "Municipio_Parroquia",
    "Etiqueta", "Estatus_Revision", "Motivo_Tecnico", "Justificacion_Tecnica", "Fuente_Origen"
  ];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = [cols.join(",")];
  for (const it of itemsListaNegra) {
    filas.push(
      [
        it.codigo_referencia, it.nombre, it.edificacion, it.estado_geografico,
        it.municipio_parroquia, it.etiqueta_habitabilidad, it.estatus_revision,
        it.motivo_tecnico, it.justificacion_tecnica, it.fuente_origen
      ].map(esc).join(",")
    );
  }
  const blob = new Blob(["\uFEFF" + filas.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `FVR_Lista_Negra_Obras_Sin_Atender_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function recargarListaNegra() {
  const res = await cargarListaNegra();
  if (!res.ok) {
    const tbody = document.getElementById("tbodyListaNegraFVR");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="6" style="color:#dc2626;">Error leyendo public.obras_sin_atender: ${escaparHtml(res.error)}</td></tr>`;
    }
    return;
  }
  itemsListaNegra = res.items || [];
  pintarKpisListaNegra();
  renderizarTablaListaNegra();
}

window.FVR_LISTA_NEGRA = {
  recargar: recargarListaNegra
};

function iniciarModuloListaNegra() {
  crearInterfazListaNegra();
  window.FVR_PERMISOS?.reaplicar?.();

  window.addEventListener("fvr:datos-cargados", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    if (obtenerAuth().sesion) recargarListaNegra();
  });

  window.addEventListener("fvr:auth-cambio", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const panel = document.getElementById("panelListaNegraFVR");
    if (panel && !panel.classList.contains("oculto") && obtenerAuth().sesion) {
      recargarListaNegra();
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloListaNegra);
} else {
  iniciarModuloListaNegra();
}
