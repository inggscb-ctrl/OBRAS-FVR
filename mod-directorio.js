// mod-directorio.js — Directorio Unificado FVR: Contratistas, Inspectoras e Ingenieros Supervisores (con indicadores en vivo)
import { supabase, guardarSupervisoresObra, formatearNombreSupervisorIng, extraerPrefijoYNombreSupervisor, PREFIJOS_SUPERVISOR } from "./supabase-api.js";

const ROLES_ASIGNAR_SUPERVISOR = new Set([
  "SUPER_ADMIN",
  "PRESIDENCIA",
  "DIRECTORA_CONTRATACIONES",
  "UNIDAD_CONTRATACIONES",
  "DIRECTOR_GENERAL"
]);

let tabDirActiva = "contratistas"; // "contratistas" | "inspectoras" | "supervisores"
let listaContratistas = [];
let listaInspectoras = [];
let listaSupervisores = [];
let editandoId = null;

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function obtenerRolActual() {
  return String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
}

function puedeEditarDirectorio() {
  const rol = obtenerRolActual();
  return ["SUPER_ADMIN", "DIRECTORA_CONTRATACIONES", "UNIDAD_CONTRATACIONES", "PRESIDENCIA", "DIRECTOR_GENERAL"].includes(rol);
}

function puedeAsignarSupervisor() {
  return ROLES_ASIGNAR_SUPERVISOR.has(obtenerRolActual());
}

function inyectarEstilosDirectorio() {
  if (document.getElementById("estilosModDirectorioV2")) return;
  const style = document.createElement("style");
  style.id = "estilosModDirectorioV2";
  style.textContent = `
    #btnToggleDirectorio {
      border-bottom: 2.5px solid #d4a017 !important;
      font-weight: 700 !important;
    }
    .tabs-dir-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin: 12px 0;
    }
    .tab-dir-btn {
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.83rem;
      font-weight: 700;
      cursor: pointer;
    }
    .tab-dir-btn.activa {
      background: var(--primario, #0f2c59);
      color: #ffffff;
      border-color: var(--primario, #0f2c59);
    }
  `;
  document.head.appendChild(style);
}

function crearInterfazDirectorio() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleDirectorio")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleDirectorio";
    btn.textContent = "Directorio";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelDirectorioFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosDirectorio();
      }
    });
  } else {
    document.getElementById("btnToggleDirectorio").textContent = "Directorio";
  }

  if (!document.getElementById("panelDirectorioFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelDirectorioFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #d4a017;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Directorio Institucional FVR (Contratistas, Inspectoras e Ingenieros Supervisores)</h3>
            <small id="dirSubtituloObra" style="color:var(--texto-suave);">Indicadores en tiempo real y asignación a la obra seleccionada</small>
          </div>
          <button type="button" id="btnCerrarDirectorio" class="secundario">Cerrar</button>
        </div>

        <div id="dirKpisIndicadores" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="tabs-dir-fvr">
          <button type="button" id="tabDirContratistas" class="tab-dir-btn activa">Contratistas</button>
          <button type="button" id="tabDirInspectoras" class="tab-dir-btn">Inspectoras</button>
          <button type="button" id="tabDirSupervisores" class="tab-dir-btn">Supervisores</button>
          <input id="dirBuscarTexto" type="search" placeholder="Buscar por nombre, RIF, cédula, CIV o correo..." style="flex:1; min-width:210px;" />
        </div>

        <!-- Formulario Dinámico de Alta / Edición -->
        <form id="formDirectorioItem" style="padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
          <strong id="dirFormTitulo" style="display:block; margin-bottom:8px; font-size:0.9rem;">Registrar Nuevo Contratista</strong>
          <div id="dirFormCampos" class="grid-2"></div>
          <div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarDirItem" style="background:#0f2c59;">Guardar</button>
            <button type="button" id="btnCancelarDirEdit" class="secundario oculto">Cancelar Edición</button>
          </div>
        </form>

        <div style="overflow-x:auto;">
          <table>
            <thead id="dirTablaHead"></thead>
            <tbody id="dirTablaBody">
              <tr><td colspan="6">Cargando directorio...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarDirectorio").addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("tabDirContratistas").addEventListener("click", () => cambiarTabDirectorio("contratistas"));
    document.getElementById("tabDirInspectoras").addEventListener("click", () => cambiarTabDirectorio("inspectoras"));
    document.getElementById("tabDirSupervisores").addEventListener("click", () => cambiarTabDirectorio("supervisores"));
    document.getElementById("dirBuscarTexto").addEventListener("input", renderizarTablaDirectorio);
    document.getElementById("btnCancelarDirEdit").addEventListener("click", () => {
      editandoId = null;
      renderizarFormularioDirectorio();
    });
    document.getElementById("formDirectorioItem").addEventListener("submit", guardarRegistroDirectorio);
  }
}

function cambiarTabDirectorio(tab) {
  tabDirActiva = tab;
  editandoId = null;
  document.getElementById("tabDirContratistas")?.classList.toggle("activa", tab === "contratistas");
  document.getElementById("tabDirInspectoras")?.classList.toggle("activa", tab === "inspectoras");
  document.getElementById("tabDirSupervisores")?.classList.toggle("activa", tab === "supervisores");
  renderizarFormularioDirectorio();
  renderizarTablaDirectorio();
}

function renderizarFormularioDirectorio(item = null) {
  const form = document.getElementById("formDirectorioItem");
  const campos = document.getElementById("dirFormCampos");
  const tit = document.getElementById("dirFormTitulo");
  const btnG = document.getElementById("btnGuardarDirItem");
  const btnC = document.getElementById("btnCancelarDirEdit");
  if (!form || !campos) return;

  const editable = puedeEditarDirectorio();
  form.classList.toggle("oculto", !editable);
  if (!editable) return;

  btnC?.classList.toggle("oculto", editandoId === null);
  btnG.textContent = editandoId !== null ? "Actualizar Registro" : "Guardar";

  if (tabDirActiva === "contratistas") {
    tit.textContent = editandoId !== null ? "Editar Empresa Contratista" : "Registrar Nueva Empresa Contratista";
    campos.innerHTML = `
      <div><label>Razón Social / Nombre *</label><input id="dirConNombre" type="text" required value="${escaparHtml(item?.nombre || "")}" style="width:100%;" /></div>
      <div><label>RIF</label><input id="dirConRif" type="text" value="${escaparHtml(item?.rif || "")}" placeholder="J-00000000-0" style="width:100%;" /></div>
      <div><label>Representante Legal</label><input id="dirConRep" type="text" value="${escaparHtml(item?.representante || "")}" style="width:100%;" /></div>
      <div><label>Teléfonos Empresa</label><input id="dirConTlf" type="text" value="${escaparHtml(item?.telefonos || "")}" style="width:100%;" /></div>
      <div style="grid-column:1/-1;"><label>Correo Electrónico</label><input id="dirConCorreo" type="email" value="${escaparHtml(item?.correos || "")}" style="width:100%;" /></div>
      <div><label>Ingeniero Residente (Referencia / Principal)</label><input id="dirConResidente" type="text" value="${escaparHtml(item?.ingeniero_residente || "")}" placeholder="Ej. ING. CARLOS PÉREZ" style="width:100%;" /></div>
      <div><label>CIV / Colegio Residente</label><input id="dirConResidenteCiv" type="text" value="${escaparHtml(item?.ingeniero_residente_civ || "")}" placeholder="Ej. CIV-123456" style="width:100%;" /></div>
      <div style="grid-column:1/-1;"><label>Teléfono del Ingeniero Residente</label><input id="dirConResidenteTlf" type="text" value="${escaparHtml(item?.ingeniero_residente_telefono || "")}" placeholder="Ej. 0414-0000000" style="width:100%;" /></div>
    `;
  } else if (tabDirActiva === "inspectoras") {
    tit.textContent = editandoId !== null ? "Editar Gerencia Técnica / Empresa Inspectora" : "Registrar Nueva Gerencia Técnica / Inspectora";
    campos.innerHTML = `
      <div><label>Nombre de la Gerencia Técnica o Empresa Inspectora *</label><input id="dirInspNombre" type="text" required value="${escaparHtml(item?.nombre || "")}" style="width:100%;" /></div>
      <div><label>RIF</label><input id="dirInspRif" type="text" value="${escaparHtml(item?.rif || "")}" placeholder="J-00000000-0" style="width:100%;" /></div>
      <div><label>Representante Legal</label><input id="dirInspRep" type="text" value="${escaparHtml(item?.representante || "")}" placeholder="Nombre y apellido del Representante Legal" style="width:100%;" /></div>
      <div><label>Teléfonos</label><input id="dirInspTlf" type="text" value="${escaparHtml(item?.telefonos || "")}" placeholder="Ej. 0414-0000000" style="width:100%;" /></div>
      <div style="grid-column:1/-1;"><label>Correo Electrónico</label><input id="dirInspCorreo" type="email" value="${escaparHtml(item?.correos || "")}" placeholder="correo@empresa.com" style="width:100%;" /></div>
    `;
  } else {
    const parsedSup = item?.nombre ? extraerPrefijoYNombreSupervisor(item.nombre) : { prefijo: "ING.", nombre: "" };
    const prefActual = parsedSup.prefijo || (editandoId !== null ? "" : "ING.");
    const opcionesPref = [
      ...PREFIJOS_SUPERVISOR.map((p) => `<option value="${p}" ${prefActual === p ? "selected" : ""}>${p}</option>`),
      `<option value="" ${prefActual === "" ? "selected" : ""}>(Sin prefijo)</option>`
    ].join("");
    tit.textContent = editandoId !== null ? "Editar Supervisor (ING. / ARQ. / TSU.)" : "Registrar Nuevo Supervisor (ING. / ARQ. / TSU.)";
    campos.innerHTML = `
      <div>
        <label for="dirSupPrefijo">Título / Prefijo *</label>
        <select id="dirSupPrefijo" style="width:100%;">${opcionesPref}</select>
      </div>
      <div>
        <label for="dirSupNombre">Nombre y Apellido (se guarda en MAYÚSCULAS) *</label>
        <input id="dirSupNombre" type="text" required value="${escaparHtml(parsedSup.nombre || "")}" placeholder="Ej. IVANI VALSINT" style="width:100%; text-transform:uppercase;" />
      </div>
      <div><label>Cédula *</label><input id="dirSupCedula" type="text" required value="${escaparHtml(item?.cedula || "")}" placeholder="Ej. V-12345678" style="width:100%;" /></div>
      <div><label>Teléfono *</label><input id="dirSupTlf" type="text" required value="${escaparHtml(item?.telefono || "")}" placeholder="Ej. 0414-0000000" style="width:100%;" /></div>
      <div><label>Número CIV / Colegio</label><input id="dirSupCiv" type="text" value="${escaparHtml(item?.civ || "")}" placeholder="Ej. CIV-145230 o CAV-12345" style="width:100%;" /></div>
      <div><label>Correo Electrónico</label><input id="dirSupCorreo" type="email" value="${escaparHtml(item?.correo || "")}" placeholder="nombre@fvr.gob.ve" style="width:100%;" /></div>
    `;
  }
}

function pintarIndicadoresDirectorio() {
  const box = document.getElementById("dirKpisIndicadores");
  const sub = document.getElementById("dirSubtituloObra");
  if (!box) return;

  const { todas = [], obraActual = null } = window.FVR_APP?.obtenerEstado?.() || {};
  if (sub) {
    sub.textContent = obraActual
      ? `Obra seleccionada para asignación rápida: ${obraActual.codigo} — ${obraActual.nombre}`
      : "Indicadores en vivo del Directorio Institucional";
  }

  const obrasSinContratista = todas.filter((o) => !o.actores?.contratistaId).length;
  const obrasSinSupervisor = todas.filter((o) => !(o.actores?.supervisoresIds?.length) && !o.actores?.supervisorCatalogoId && (!o.actores?.ingenieroSupervisor || o.actores.ingenieroSupervisor === "Por asignar")).length;
  const supActivosSet = new Set();
  for (const o of todas) {
    const ids = Array.isArray(o.actores?.supervisoresIds) && o.actores.supervisoresIds.length
      ? o.actores.supervisoresIds
      : o.actores?.supervisorCatalogoId
      ? [o.actores.supervisorCatalogoId]
      : [];
    ids.forEach((id) => supActivosSet.add(Number(id)));
  }
  const supActivos = supActivosSet.size;

  box.innerHTML = `
    <div class="kpi-box"><small>Empresas Contratistas</small><div><strong>${listaContratistas.length}</strong></div></div>
    <div class="kpi-box"><small>Gerencias Inspectoras</small><div><strong>${listaInspectoras.length}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#0d9488;"><small>Ingenieros Supervisores</small><div><strong style="color:#0d9488;">${listaSupervisores.length}</strong><small style="text-transform:none;">${supActivos} con obra activa</small></div></div>
    <div class="kpi-box" style="${obrasSinContratista > 0 ? "border-top-color:#d97706;" : ""}"><small>Obras sin Contratista</small><div><strong>${obrasSinContratista}</strong></div></div>
    <div class="kpi-box" style="${obrasSinSupervisor > 0 ? "border-top-color:#dc2626;" : ""}"><small>Obras sin Supervisor</small><div><strong style="${obrasSinSupervisor > 0 ? "color:#dc2626;" : ""}">${obrasSinSupervisor}</strong></div></div>
  `;
}

function calcularEstadisticasCartera(obrasDeItem) {
  const n = obrasDeItem.length;
  if (!n) return { n: 0, prom: "0,0%" };
  const suma = obrasDeItem.reduce((acc, o) => acc + (Number(o.metricas?.avanceNum) || 0), 0);
  return { n, prom: `${(suma / n).toFixed(1).replace(".", ",")}%` };
}

function renderizarTablaDirectorio() {
  const thead = document.getElementById("dirTablaHead");
  const tbody = document.getElementById("dirTablaBody");
  if (!thead || !tbody) return;

  const q = (document.getElementById("dirBuscarTexto")?.value || "").toLowerCase().trim();
  const { todas = [], obraActual = null } = window.FVR_APP?.obtenerEstado?.() || {};
  const editable = puedeEditarDirectorio();

  if (tabDirActiva === "contratistas") {
    thead.innerHTML = `<tr><th>Contratista / RIF</th><th>Representante / Ing. Residente</th><th>Obras / Avance Prom.</th><th>Acciones</th></tr>`;
    const filas = listaContratistas.filter((c) => !q || `${c.nombre || ""} ${c.rif || ""} ${c.representante || ""} ${c.ingeniero_residente || ""} ${c.correos || ""}`.toLowerCase().includes(q));
    if (!filas.length) {
      tbody.innerHTML = `<tr><td colspan="4">Sin contratistas encontrados.</td></tr>`;
      return;
    }
    tbody.innerHTML = filas.map((c) => {
      const cartera = todas.filter((o) => Number(o.actores?.contratistaId) === Number(c.id));
      const st = calcularEstadisticasCartera(cartera);
      const subFilasObras = cartera.map((o) => `
        <tr>
          <td style="font-size:0.76rem;"><strong>${escaparHtml(o.codigo)}</strong> · ${escaparHtml(o.nombre.slice(0, 46))}</td>
          <td><input type="text" class="inp-dir-obra-res" data-oid="${o.id}" value="${escaparHtml(o.actores?.residente && o.actores.residente !== "—" ? o.actores.residente : "")}" placeholder="Ingeniero Residente en esta obra" style="width:100%; padding:4px 6px; font-size:0.75rem;" ${editable ? "" : "disabled"} /></td>
          <td><input type="text" class="inp-dir-obra-res-civ" data-oid="${o.id}" value="${escaparHtml(o.actores?.residenteCiv && o.actores.residenteCiv !== "—" ? o.actores.residenteCiv : "")}" placeholder="CIV" style="width:95px; padding:4px 6px; font-size:0.75rem;" ${editable ? "" : "disabled"} /></td>
          <td><input type="text" class="inp-dir-obra-res-tlf" data-oid="${o.id}" value="${escaparHtml(o.actores?.residenteTelefono && o.actores.residenteTelefono !== "—" ? o.actores.residenteTelefono : "")}" placeholder="Teléfono" style="width:115px; padding:4px 6px; font-size:0.75rem;" ${editable ? "" : "disabled"} /></td>
          <td>${editable ? `<button type="button" class="btn-dir-guardar-res-obra" data-oid="${o.id}" style="background:#0f766e; padding:4px 8px; font-size:0.73rem;">Guardar</button>` : ""}</td>
        </tr>
      `).join("");

      return `
        <tr>
          <td><strong>${escaparHtml(c.nombre)}</strong><small style="display:block;color:var(--texto-suave);">${escaparHtml(c.rif || "Sin RIF")}</small></td>
          <td style="font-size:0.8rem;">
            <div><strong>Rep. Legal:</strong> ${escaparHtml(c.representante || "—")}</div>
            <small style="display:block;color:var(--texto-suave);">${escaparHtml(c.telefonos || "—")} · ${escaparHtml(c.correos || "—")}</small>
            ${c.ingeniero_residente ? `<small style="display:block;color:#0f2c59;font-weight:700;margin-top:2px;">Ing. Residente: ${escaparHtml(c.ingeniero_residente)}${c.ingeniero_residente_civ ? ` (${escaparHtml(c.ingeniero_residente_civ)})` : ""}${c.ingeniero_residente_telefono ? ` · ${escaparHtml(c.ingeniero_residente_telefono)}` : ""}</small>` : ""}
          </td>
          <td style="white-space:nowrap;"><strong>${st.n} obra(s)</strong><small style="display:block;color:var(--texto-suave);">Prom: ${st.prom}</small></td>
          <td style="white-space:nowrap;">
            ${editable ? `<button type="button" class="secundario btn-dir-edit" data-id="${c.id}" style="padding:4px 8px;font-size:0.76rem;">Editar</button>` : ""}
            ${cartera.length ? `<button type="button" class="secundario btn-dir-ver-personal" data-target="dirSubCon_${c.id}" style="padding:4px 8px;font-size:0.75rem;margin-left:4px;border-color:#0f766e;color:#0f766e;">Residentes por Obra (${cartera.length})</button>` : ""}
            ${editable && obraActual ? `<button type="button" class="btn-dir-asignar" data-id="${c.id}" style="padding:4px 8px;font-size:0.76rem;margin-left:4px;">Asignar a ${escaparHtml(obraActual.codigo)}</button>` : ""}
          </td>
        </tr>
        ${cartera.length ? `
          <tr id="dirSubCon_${c.id}" class="oculto" style="background:var(--superficie-suave);">
            <td colspan="4" style="padding:10px 14px;">
              <strong style="display:block; font-size:0.8rem; color:#0f2c59; margin-bottom:6px;">Ingeniero Residente asignado por cada obra de ${escaparHtml(c.nombre)}</strong>
              <table style="margin:0;">
                <thead><tr><th>Obra</th><th>Ingeniero Residente</th><th>CIV / Colegio</th><th>Teléfono</th><th>Guardar</th></tr></thead>
                <tbody>${subFilasObras}</tbody>
              </table>
            </td>
          </tr>
        ` : ""}
      `;
    }).join("");
  } else if (tabDirActiva === "inspectoras") {
    thead.innerHTML = `<tr><th>Gerencia Técnica / RIF</th><th>Representante Legal y Contacto</th><th>Obras / Avance Prom.</th><th>Acciones</th></tr>`;
    const filas = listaInspectoras.filter((i) => !q || `${i.nombre || ""} ${i.rif || ""} ${i.representante || ""} ${i.telefonos || ""} ${i.correos || ""}`.toLowerCase().includes(q));
    if (!filas.length) {
      tbody.innerHTML = `<tr><td colspan="4">Sin gerencias técnicas / inspectoras encontradas.</td></tr>`;
      return;
    }
    tbody.innerHTML = filas.map((i) => {
      const cartera = todas.filter((o) => Number(o.actores?.inspectoraId) === Number(i.id));
      const st = calcularEstadisticasCartera(cartera);
      const subFilasObras = cartera.map((o) => `
        <tr>
          <td style="font-size:0.76rem;"><strong>${escaparHtml(o.codigo)}</strong> · ${escaparHtml(o.nombre.slice(0, 42))}</td>
          <td><input type="text" class="inp-dir-obra-insp" data-oid="${o.id}" value="${escaparHtml(o.actores?.inspector && o.actores.inspector !== "—" ? o.actores.inspector : "")}" placeholder="Ing. Inspector Principal" style="width:100%; padding:4px 6px; font-size:0.75rem;" ${editable ? "" : "disabled"} /></td>
          <td><input type="text" class="inp-dir-obra-insp-tlf" data-oid="${o.id}" value="${escaparHtml(o.actores?.inspectorTelefono && o.actores.inspectorTelefono !== "—" ? o.actores.inspectorTelefono : "")}" placeholder="Teléfono" style="width:110px; padding:4px 6px; font-size:0.75rem;" ${editable ? "" : "disabled"} /></td>
          <td><input type="text" class="inp-dir-obra-pers-gt" data-oid="${o.id}" value="${escaparHtml(o.actores?.personalGerenciaTecnica && o.actores.personalGerenciaTecnica !== "—" ? o.actores.personalGerenciaTecnica : "")}" placeholder="Personal de la Gerencia en esta obra (nombres / cargos)" style="width:100%; min-width:210px; padding:4px 6px; font-size:0.75rem;" ${editable ? "" : "disabled"} /></td>
          <td>${editable ? `<button type="button" class="btn-dir-guardar-insp-obra" data-oid="${o.id}" style="background:#0f2c59; padding:4px 8px; font-size:0.73rem;">Guardar</button>` : ""}</td>
        </tr>
      `).join("");

      return `
        <tr>
          <td><strong>${escaparHtml(i.nombre)}</strong><small style="display:block;color:var(--texto-suave);">${escaparHtml(i.rif || "Sin RIF")}</small></td>
          <td style="font-size:0.8rem;">
            <div><strong>Rep. Legal:</strong> ${escaparHtml(i.representante || "—")}</div>
            <small style="display:block;color:var(--texto-suave);">${escaparHtml(i.telefonos || "—")} · ${escaparHtml(i.correos || "—")}</small>
          </td>
          <td style="white-space:nowrap;"><strong>${st.n} obra(s)</strong><small style="display:block;color:var(--texto-suave);">Prom: ${st.prom}</small></td>
          <td style="white-space:nowrap;">
            ${editable ? `<button type="button" class="secundario btn-dir-edit" data-id="${i.id}" style="padding:4px 8px;font-size:0.76rem;">Editar</button>` : ""}
            ${cartera.length ? `<button type="button" class="secundario btn-dir-ver-personal" data-target="dirSubInsp_${i.id}" style="padding:4px 8px;font-size:0.75rem;margin-left:4px;border-color:#0f2c59;color:#0f2c59;">Personal por Obra (${cartera.length})</button>` : ""}
            ${editable && obraActual ? `<button type="button" class="btn-dir-asignar" data-id="${i.id}" style="padding:4px 8px;font-size:0.76rem;margin-left:4px;">Asignar a ${escaparHtml(obraActual.codigo)}</button>` : ""}
          </td>
        </tr>
        ${cartera.length ? `
          <tr id="dirSubInsp_${i.id}" class="oculto" style="background:var(--superficie-suave);">
            <td colspan="4" style="padding:10px 14px;">
              <strong style="display:block; font-size:0.8rem; color:#0f2c59; margin-bottom:6px;">Inspector y Personal de la Gerencia Técnica asignado en cada obra de ${escaparHtml(i.nombre)}</strong>
              <table style="margin:0;">
                <thead><tr><th>Obra</th><th>Ingeniero Inspector</th><th>Teléfono</th><th>Personal de la Gerencia en Obra</th><th>Guardar</th></tr></thead>
                <tbody>${subFilasObras}</tbody>
              </table>
            </td>
          </tr>
        ` : ""}
      `;
    }).join("");
  } else {
    thead.innerHTML = `<tr><th>Nombre y Apellido</th><th>Cédula / CIV</th><th>Teléfono y Correo</th><th>Obras / Avance Prom.</th><th>Acciones</th></tr>`;
    const filas = listaSupervisores.filter((s) => !q || `${s.nombre || ""} ${s.cedula || ""} ${s.civ || ""} ${s.telefono || ""} ${s.correo || ""}`.toLowerCase().includes(q));
    if (!filas.length) {
      tbody.innerHTML = `<tr><td colspan="5">No hay Ingenieros Supervisores registrados todavía. Usa el formulario de arriba para agregar el primero.</td></tr>`;
      return;
    }
    const puedeAsigSup = puedeAsignarSupervisor();
    tbody.innerHTML = filas.map((s) => {
      const cartera = todas.filter((o) => {
        if (Array.isArray(o.actores?.supervisoresIds) && o.actores.supervisoresIds.length) {
          return o.actores.supervisoresIds.map(Number).includes(Number(s.id));
        }
        return Number(o.actores?.supervisorCatalogoId) === Number(s.id);
      });
      const st = calcularEstadisticasCartera(cartera);
      return `
        <tr>
          <td><strong>${escaparHtml(s.nombre)}</strong></td>
          <td style="font-size:0.8rem;">${escaparHtml(s.cedula || "—")}<small style="display:block;color:var(--texto-suave);">CIV: ${escaparHtml(s.civ || "—")}</small></td>
          <td style="font-size:0.8rem;">${escaparHtml(s.telefono || "—")}<small style="display:block;color:var(--texto-suave);">${escaparHtml(s.correo || "—")}</small></td>
          <td style="white-space:nowrap;"><strong>${st.n} obra(s)</strong><small style="display:block;color:var(--texto-suave);">Prom: ${st.prom}</small></td>
          <td style="white-space:nowrap;">
            ${editable ? `<button type="button" class="secundario btn-dir-edit" data-id="${s.id}" style="padding:4px 8px;font-size:0.76rem;">Editar</button>` : ""}
            ${puedeAsigSup && obraActual ? `<button type="button" class="btn-dir-asignar" data-id="${s.id}" style="padding:4px 8px;font-size:0.76rem;background:#0d9488;margin-left:4px;">Asignar a ${escaparHtml(obraActual.codigo)}</button>` : ""}
          </td>
        </tr>
      `;
    }).join("");
  }

  tbody.querySelectorAll(".btn-dir-ver-personal").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      if (targetId) document.getElementById(targetId)?.classList.toggle("oculto");
    });
  });

  tbody.querySelectorAll(".btn-dir-guardar-res-obra").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const oid = Number(btn.getAttribute("data-oid"));
      if (!oid) return;
      const nom = tbody.querySelector(`.inp-dir-obra-res[data-oid="${oid}"]`)?.value.trim() || null;
      const civ = tbody.querySelector(`.inp-dir-obra-res-civ[data-oid="${oid}"]`)?.value.trim().toUpperCase() || null;
      const tlf = tbody.querySelector(`.inp-dir-obra-res-tlf[data-oid="${oid}"]`)?.value.trim() || null;
      btn.disabled = true;
      const { error } = await supabase
        .from("obras")
        .update({ residente_nombre: nom, residente_civ: civ, residente_telefono: tlf })
        .eq("id", oid);
      btn.disabled = false;
      if (error) { alert("Error guardando Ingeniero Residente: " + error.message); return; }
      alert("Ingeniero Residente actualizado en la obra.");
      await window.FVR_APP?.recargarDatos?.();
    });
  });

  tbody.querySelectorAll(".btn-dir-guardar-insp-obra").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const oid = Number(btn.getAttribute("data-oid"));
      if (!oid) return;
      const insp = tbody.querySelector(`.inp-dir-obra-insp[data-oid="${oid}"]`)?.value.trim() || null;
      const tlf = tbody.querySelector(`.inp-dir-obra-insp-tlf[data-oid="${oid}"]`)?.value.trim() || null;
      const persGt = tbody.querySelector(`.inp-dir-obra-pers-gt[data-oid="${oid}"]`)?.value.trim() || null;
      btn.disabled = true;
      const { error } = await supabase
        .from("obras")
        .update({ inspector_contacto: insp, inspector_telefono: tlf, personal_gerencia_tecnica: persGt })
        .eq("id", oid);
      btn.disabled = false;
      if (error) { alert("Error guardando personal de Gerencia Técnica: " + error.message); return; }
      alert("Inspector y personal de Gerencia Técnica actualizados en la obra.");
      await window.FVR_APP?.recargarDatos?.();
    });
  });

  tbody.querySelectorAll(".btn-dir-edit").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const src = tabDirActiva === "contratistas" ? listaContratistas : tabDirActiva === "inspectoras" ? listaInspectoras : listaSupervisores;
      const item = src.find((x) => Number(x.id) === id);
      if (!item) return;
      editandoId = id;
      renderizarFormularioDirectorio(item);
      document.getElementById("formDirectorioItem")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });

  tbody.querySelectorAll(".btn-dir-asignar").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (!obraActual) return;
      let cambios = {};
      if (tabDirActiva === "contratistas") {
        cambios = { contratista_id: id };
      } else if (tabDirActiva === "inspectoras") {
        cambios = { empresa_inspeccion_id: id };
      } else {
        if (!puedeAsignarSupervisor()) {
          alert("No tienes permiso para asignar Ingeniero Supervisor.");
          return;
        }
        const idsPrev = Array.isArray(obraActual.actores?.supervisoresIds) && obraActual.actores.supervisoresIds.length
          ? obraActual.actores.supervisoresIds.map(Number)
          : obraActual.actores?.supervisorCatalogoId
          ? [Number(obraActual.actores.supervisorCatalogoId)]
          : [];
        let idsFinal = [id];
        if (idsPrev.length > 0 && !idsPrev.includes(id)) {
          const sumar = confirm(
            `${obraActual.codigo} ya tiene supervisor(es) asignado(s) (${obraActual.actores?.ingenieroSupervisor || ""}).

` +
            `Pulsa ACEPTAR para AGREGARLO como co-supervisor adicional, o CANCELAR para REEMPLAZAR al actual.`
          );
          idsFinal = sumar ? [...idsPrev, id] : [id];
        } else if (idsPrev.includes(id)) {
          idsFinal = idsPrev;
        }
        const autor = window.FVR_AUTH?.perfil?.nombre_completo || obtenerRolActual();
        const resSup = await guardarSupervisoresObra(obraActual.id, idsFinal, autor);
        if (!resSup.ok) {
          alert("Error al asignar supervisor(es): " + resSup.error);
          return;
        }
        alert(`Supervisor(es) actualizado(s) en ${obraActual.codigo}.`);
        await window.FVR_APP.recargarDatos();
        pintarIndicadoresDirectorio();
        renderizarTablaDirectorio();
        return;
      }

      const { error } = await supabase.from("obras").update(cambios).eq("id", Number(obraActual.id));
      if (error) {
        alert("Error al asignar: " + error.message);
        return;
      }
      alert(`Asignación actualizada en ${obraActual.codigo}.`);
      await window.FVR_APP.recargarDatos();
      pintarIndicadoresDirectorio();
      renderizarTablaDirectorio();
    });
  });
}

async function guardarRegistroDirectorio(e) {
  e.preventDefault();
  if (!puedeEditarDirectorio()) return;

  let tabla = "contratistas";
  let payload = {};

  if (tabDirActiva === "contratistas") {
    tabla = "contratistas";
    payload = {
      nombre: document.getElementById("dirConNombre").value.trim().toUpperCase(),
      rif: document.getElementById("dirConRif").value.trim().toUpperCase() || null,
      representante: document.getElementById("dirConRep").value.trim() || null,
      telefonos: document.getElementById("dirConTlf").value.trim() || null,
      correos: document.getElementById("dirConCorreo").value.trim() || null,
      ingeniero_residente: document.getElementById("dirConResidente")?.value.trim() || null,
      ingeniero_residente_civ: document.getElementById("dirConResidenteCiv")?.value.trim().toUpperCase() || null,
      ingeniero_residente_telefono: document.getElementById("dirConResidenteTlf")?.value.trim() || null
    };
  } else if (tabDirActiva === "inspectoras") {
    tabla = "empresas_inspeccion";
    payload = {
      nombre: document.getElementById("dirInspNombre").value.trim().toUpperCase(),
      rif: document.getElementById("dirInspRif")?.value.trim().toUpperCase() || null,
      representante: document.getElementById("dirInspRep")?.value.trim() || null,
      telefonos: document.getElementById("dirInspTlf")?.value.trim() || null,
      correos: document.getElementById("dirInspCorreo")?.value.trim() || null
    };
  } else {
    tabla = "supervisores";
    payload = {
      nombre: formatearNombreSupervisorIng(document.getElementById("dirSupNombre").value, document.getElementById("dirSupPrefijo")?.value ?? "ING."),
      cedula: document.getElementById("dirSupCedula").value.trim().toUpperCase() || null,
      telefono: document.getElementById("dirSupTlf").value.trim() || null,
      civ: document.getElementById("dirSupCiv").value.trim().toUpperCase() || null,
      correo: document.getElementById("dirSupCorreo").value.trim().toLowerCase() || null,
      activo: true
    };
  }

  let errOp = null;
  if (editandoId !== null) {
    const { error } = await supabase.from(tabla).update(payload).eq("id", editandoId);
    errOp = error;
  } else {
    const { error } = await supabase.from(tabla).insert([payload]);
    errOp = error;
  }

  if (errOp) {
    alert("Error al guardar en el Directorio: " + errOp.message);
    return;
  }

  alert(editandoId !== null ? "Registro actualizado en el Directorio." : "Registro agregado al Directorio.");
  editandoId = null;
  await cargarDatosDirectorio();
  await window.FVR_APP?.recargarCatalogos?.();
}

async function cargarDatosDirectorio() {
  const [{ data: cons }, { data: insps }, { data: sups }] = await Promise.all([
    supabase.from("contratistas").select("*").order("nombre"),
    supabase.from("empresas_inspeccion").select("*").order("nombre"),
    supabase.from("supervisores").select("*").order("nombre")
  ]);

  listaContratistas = cons || [];
  listaInspectoras = insps || [];
  listaSupervisores = (sups || []).filter((s) => s.activo !== false).map((s) => ({ ...s, nombre: formatearNombreSupervisorIng(s.nombre) }));

  pintarIndicadoresDirectorio();
  renderizarFormularioDirectorio();
  renderizarTablaDirectorio();
}

inyectarEstilosDirectorio();
crearInterfazDirectorio();

window.addEventListener("fvr:obra-seleccionada", () => {
  const panel = document.getElementById("panelDirectorioFVR");
  if (panel && !panel.classList.contains("oculto")) {
    pintarIndicadoresDirectorio();
    renderizarTablaDirectorio();
  }
});

window.addEventListener("fvr:auth-cambio", () => {
  const panel = document.getElementById("panelDirectorioFVR");
  if (panel && !panel.classList.contains("oculto")) {
    renderizarFormularioDirectorio();
    renderizarTablaDirectorio();
  }
});
