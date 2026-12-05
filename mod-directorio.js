// mod-directorio.js — Módulo 3: Directorio y Gestión de Contratistas y Gerencias Inspectoras
import { supabase } from "./supabase-api.js";

let tabActiva = "contratistas"; // "contratistas" | "inspectoras"
let editandoId = null;

let listaContratistas = [];
let listaInspectoras = [];
let listaObrasRel = [];

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizarTextoComparacion(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/gi, "")
    .toUpperCase();
}

function normalizarRif(valor) {
  const limpio = String(valor || "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[^A-Z0-9-]/g, "");
  if (!limpio) return "";
  const sinGuiones = limpio.replace(/-/g, "");
  if (/^[JVEGC]\d{8,9}$/.test(sinGuiones)) {
    const letra = sinGuiones[0];
    const cuerpo = sinGuiones.slice(1);
    return cuerpo.length === 9
      ? `${letra}-${cuerpo.slice(0, 8)}-${cuerpo.slice(8)}`
      : `${letra}-${cuerpo}`;
  }
  return limpio;
}

function inyectarEstilosDirectorio() {
  if (document.getElementById("estilosModDirectorioFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModDirectorioFVR";
  style.textContent = `
    #btnToggleDirectorio {
      border-bottom: 2.5px solid #f59e0b !important;
    }

    .tabs-directorio-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 14px 0 12px;
    }

    .tab-dir-btn {
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.84rem;
      font-weight: 700;
      cursor: pointer;
    }

    .tab-dir-btn.activa {
      background: var(--primario, #0f2c59);
      color: #ffffff;
      border-color: var(--primario, #0f2c59);
    }

    .dir-cartera-box {
      margin-top: 12px;
      padding: 12px 14px;
      border: 1px solid var(--borde, #dbe3ee);
      border-left: 4px solid var(--acento, #d4a017);
      border-radius: 10px;
      background: var(--superficie-suave, #f8fafc);
    }
  `;
  document.head.appendChild(style);
}

function obtenerMapaAvancesDesdeApp() {
  const mapa = {};
  const estado = window.FVR_APP?.obtenerEstado?.();
  const obrasApp = estado?.todas || estado?.obras || estado?.filtradas || [];
  for (const o of obrasApp) {
    if (o && o.id != null) {
      mapa[String(o.id)] = {
        avanceNum: Number(o.metricas?.avanceNum) || 0,
        avanceTexto: o.metricas?.avanceTexto || "0,00%",
        codigo: o.codigo || `OBR-${o.id}`,
        etiqueta: o.etiqueta || "SIN ETIQUETA",
        etiquetaClase: o.etiquetaClase || "NEUTRO"
      };
    }
  }
  return mapa;
}

function crearInterfazDirectorio() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleDirectorio")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleDirectorio";
    btn.textContent = "Directorio Empresas";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const seccion = document.getElementById("panelDirectorioEmpresas");
      if (!seccion) return;
      seccion.classList.toggle("oculto");
      if (!seccion.classList.contains("oculto")) {
        await cargarDatosDirectorio();
      }
    });
  }

  if (!document.getElementById("panelDirectorioEmpresas")) {
    const sec = document.createElement("section");
    sec.id = "panelDirectorioEmpresas";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #d4a017;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Directorio de Contratistas y Gerencias Técnicas de Inspección</h3>
            <small id="dirSubtituloObra" style="color:var(--texto-suave);">Gestión normalizada de empresas y vinculación directa a obras</small>
          </div>
          <button type="button" id="btnCerrarDirectorio" class="secundario">Cerrar</button>
        </div>

        <div id="dirKpisResumen" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="tabs-directorio-fvr">
          <button type="button" id="tabDirContratistas" class="tab-dir-btn activa">Contratistas</button>
          <button type="button" id="tabDirInspectoras" class="tab-dir-btn">Gerencias Técnicas de Inspección</button>
        </div>

        <form id="formDirectorioEmpresa" style="padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
          <div style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <strong id="dirTituloFormulario" style="font-size:0.94rem;">Registrar Nueva Contratista</strong>
            <small id="dirAvisoDuplicado" style="color:var(--texto-suave);"></small>
          </div>

          <div class="grid-2">
            <div>
              <label for="dirNombre">Razón Social / Nombre de Empresa *</label>
              <input id="dirNombre" type="text" required placeholder="Ej. CONSTRUCTORA EJEMPLO, C.A." style="width:100%;" />
            </div>
            <div>
              <label for="dirRif">RIF (Normalizado)</label>
              <input id="dirRif" type="text" placeholder="Ej. J-30079878-0" style="width:100%;" />
            </div>
            <div>
              <label id="lblDirContacto" for="dirContacto">Representante Legal</label>
              <input id="dirContacto" type="text" placeholder="Nombre y apellido" style="width:100%;" />
            </div>
            <div id="wrapDirProfesion" class="oculto">
              <label for="dirProfesion">Profesión / Especialidad del Inspector</label>
              <input id="dirProfesion" type="text" placeholder="Ej. Ingeniero Civil / Patólogo Estructural" style="width:100%;" />
            </div>
            <div>
              <label for="dirTelefonos">Teléfonos de Contacto</label>
              <input id="dirTelefonos" type="tel" placeholder="Ej. 0414-0000000" style="width:100%;" />
            </div>
            <div>
              <label for="dirCorreos">Correo Electrónico</label>
              <input id="dirCorreos" type="email" placeholder="correo@empresa.com" style="width:100%;" />
            </div>
          </div>

          <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <button type="submit" id="btnGuardarEmpresa">Guardar Contratista</button>
            <button type="button" id="btnCancelarEdicionEmpresa" class="secundario oculto">Cancelar Edición</button>
          </div>
        </form>

        <div style="margin-top:14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <input id="dirBuscarInput" type="search" placeholder="Buscar por razón social, RIF, representante o teléfono..." style="flex:1; min-width:240px;" />
          <label style="display:inline-flex; align-items:center; gap:6px; margin:0; cursor:pointer;">
            <input id="dirSoloConObras" type="checkbox" style="width:16px; height:16px;" />
            Solo empresas con obras asignadas
          </label>
        </div>

        <div id="dirCarteraDetalle" class="dir-cartera-box oculto"></div>

        <div style="margin-top:12px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Empresa / Razón Social</th>
                <th>RIF</th>
                <th id="thDirContacto">Representante</th>
                <th>Contacto</th>
                <th>Obras</th>
                <th>Avance Prom.</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="dirTablaListado">
              <tr><td colspan="7">Cargando directorio...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarDirectorio").addEventListener("click", () => {
      sec.classList.add("oculto");
      limpiarFormularioDirectorio();
    });

    document.getElementById("tabDirContratistas").addEventListener("click", () => cambiarTabDirectorio("contratistas"));
    document.getElementById("tabDirInspectoras").addEventListener("click", () => cambiarTabDirectorio("inspectoras"));

    document.getElementById("btnCancelarEdicionEmpresa").addEventListener("click", limpiarFormularioDirectorio);
    document.getElementById("formDirectorioEmpresa").addEventListener("submit", guardarEmpresaFormulario);

    document.getElementById("dirBuscarInput").addEventListener("input", renderizarTablaDirectorio);
    document.getElementById("dirSoloConObras").addEventListener("change", renderizarTablaDirectorio);

    ["dirNombre", "dirRif"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", verificarPosibleDuplicado);
    });
  }
}

function cambiarTabDirectorio(nuevaTab) {
  tabActiva = nuevaTab;
  limpiarFormularioDirectorio();
  document.getElementById("dirCarteraDetalle")?.classList.add("oculto");

  document.getElementById("tabDirContratistas")?.classList.toggle("activa", tabActiva === "contratistas");
  document.getElementById("tabDirInspectoras")?.classList.toggle("activa", tabActiva === "inspectoras");

  const esContr = tabActiva === "contratistas";
  document.getElementById("wrapDirProfesion")?.classList.toggle("oculto", esContr);
  document.getElementById("lblDirContacto").textContent = esContr
    ? "Representante Legal"
    : "Persona Contacto / Ing. Inspector";
  document.getElementById("thDirContacto").textContent = esContr
    ? "Representante"
    : "Contacto / Profesión";
  document.getElementById("dirTituloFormulario").textContent = esContr
    ? "Registrar Nueva Contratista"
    : "Registrar Nueva Gerencia Técnica de Inspección";
  document.getElementById("btnGuardarEmpresa").textContent = esContr
    ? "Guardar Contratista"
    : "Guardar Gerencia Inspectora";

  renderizarTablaDirectorio();
}

function limpiarFormularioDirectorio() {
  editandoId = null;
  document.getElementById("formDirectorioEmpresa")?.reset();
  const aviso = document.getElementById("dirAvisoDuplicado");
  if (aviso) aviso.textContent = "";

  const esContr = tabActiva === "contratistas";
  const titulo = document.getElementById("dirTituloFormulario");
  const btn = document.getElementById("btnGuardarEmpresa");
  const btnCancel = document.getElementById("btnCancelarEdicionEmpresa");

  if (titulo) {
    titulo.textContent = esContr
      ? "Registrar Nueva Contratista"
      : "Registrar Nueva Gerencia Técnica de Inspección";
  }
  if (btn) {
    btn.textContent = esContr ? "Guardar Contratista" : "Guardar Gerencia Inspectora";
  }
  if (btnCancel) btnCancel.classList.add("oculto");
}

function verificarPosibleDuplicado() {
  const aviso = document.getElementById("dirAvisoDuplicado");
  if (!aviso) return;

  const nombreNorm = normalizarTextoComparacion(document.getElementById("dirNombre")?.value);
  const rifNorm = normalizarTextoComparacion(document.getElementById("dirRif")?.value);
  const lista = tabActiva === "contratistas" ? listaContratistas : listaInspectoras;

  const match = lista.find((item) => {
    if (editandoId !== null && Number(item.id) === Number(editandoId)) return false;
    const mismoNombre = nombreNorm.length >= 4 && normalizarTextoComparacion(item.nombre) === nombreNorm;
    const mismoRif = rifNorm.length >= 6 && normalizarTextoComparacion(item.rif) === rifNorm;
    return mismoNombre || mismoRif;
  });

  if (match) {
    aviso.textContent = `Posible duplicado detectado: "${match.nombre}"${match.rif ? ` (${match.rif})` : ""}.`;
    aviso.style.color = "#dc2626";
  } else {
    aviso.textContent = "";
    aviso.style.color = "var(--texto-suave)";
  }
}

function actualizarSubtituloObraActual() {
  const sub = document.getElementById("dirSubtituloObra");
  if (!sub) return;
  const obraActual = window.FVR_APP?.obtenerEstado?.()?.obraActual;
  sub.textContent = obraActual
    ? `Obra activa para asignación rápida: ${obraActual.codigo} — ${obraActual.nombre}`
    : "Gestión normalizada de empresas y vinculación directa a obras";
}

function pintarKpisDirectorio() {
  const box = document.getElementById("dirKpisResumen");
  if (!box) return;

  const idsContrActivos = new Set(
    listaObrasRel.map((o) => o.contratista_id).filter((id) => id != null).map(String)
  );
  const idsInspActivos = new Set(
    listaObrasRel.map((o) => o.empresa_inspeccion_id).filter((id) => id != null).map(String)
  );

  const obrasSinContr = listaObrasRel.filter((o) => o.contratista_id == null).length;
  const obrasSinInsp = listaObrasRel.filter((o) => o.empresa_inspeccion_id == null).length;

  box.innerHTML = `
    <div class="kpi-box">
      <small>Contratistas Registradas</small>
      <div><strong>${listaContratistas.length}</strong></div>
    </div>
    <div class="kpi-box">
      <small>Contratistas con Obra</small>
      <div><strong>${idsContrActivos.size}</strong></div>
    </div>
    <div class="kpi-box">
      <small>Gerencias Inspectoras</small>
      <div><strong>${listaInspectoras.length}</strong></div>
    </div>
    <div class="kpi-box">
      <small>Inspectoras Activas</small>
      <div><strong>${idsInspActivos.size}</strong></div>
    </div>
    <div class="kpi-box" style="${obrasSinContr > 0 ? "border-top-color:#d4a017;" : ""}">
      <small>Obras sin Contratista</small>
      <div><strong>${obrasSinContr}</strong></div>
    </div>
    <div class="kpi-box" style="${obrasSinInsp > 0 ? "border-top-color:#d4a017;" : ""}">
      <small>Obras sin Inspectora</small>
      <div><strong>${obrasSinInsp}</strong></div>
    </div>
  `;

  document.getElementById("tabDirContratistas").textContent = `Contratistas (${listaContratistas.length})`;
  document.getElementById("tabDirInspectoras").textContent = `Gerencias Técnicas de Inspección (${listaInspectoras.length})`;
}

async function cargarDatosDirectorio() {
  const tbody = document.getElementById("dirTablaListado");
  if (tbody) tbody.innerHTML = `<tr><td colspan="7">Cargando directorio y cartera de obras...</td></tr>`;
  actualizarSubtituloObraActual();

  const [
    { data: contratistas, error: errC },
    { data: inspectoras, error: errI },
    { data: obrasRel, error: errO }
  ] = await Promise.all([
    supabase.from("contratistas").select("*").order("nombre", { ascending: true }),
    supabase.from("empresas_inspeccion").select("*").order("nombre", { ascending: true }),
    supabase
      .from("obras")
      .select("id, nro_seguimiento, nombre, estado_geografico, estado_obra, contratista_id, empresa_inspeccion_id")
  ]);

  if (errC || errI || errO) {
    const msg = errC?.message || errI?.message || errO?.message || "Error consultando Supabase";
    if (tbody) tbody.innerHTML = `<tr><td colspan="7">Error al cargar directorio: ${escaparHtml(msg)}</td></tr>`;
    return;
  }

  listaContratistas = contratistas || [];
  listaInspectoras = inspectoras || [];
  listaObrasRel = obrasRel || [];

  pintarKpisDirectorio();
  renderizarTablaDirectorio();
}

function mostrarCarteraEmpresa(empresa, obrasEmpresa, mapaAvances) {
  const box = document.getElementById("dirCarteraDetalle");
  if (!box) return;

  if (!obrasEmpresa.length) {
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <strong>${escaparHtml(empresa.nombre)}</strong>
        <button type="button" id="btnCerrarCarteraDir" class="secundario" style="padding:3px 8px; font-size:0.78rem;">Ocultar</button>
      </div>
      <small style="display:block; margin-top:6px; color:var(--texto-suave);">Esta empresa no tiene obras vinculadas actualmente.</small>
    `;
  } else {
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <strong>Cartera de Obras — ${escaparHtml(empresa.nombre)} (${obrasEmpresa.length})</strong>
        <button type="button" id="btnCerrarCarteraDir" class="secundario" style="padding:3px 8px; font-size:0.78rem;">Ocultar</button>
      </div>
      <div style="margin-top:8px; overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Código</th>
              <th>Obra</th>
              <th>Estado</th>
              <th>Estatus</th>
              <th>Avance</th>
            </tr>
          </thead>
          <tbody>
            ${obrasEmpresa
              .map((o) => {
                const info = mapaAvances[String(o.id)];
                const cod = info?.codigo || (o.nro_seguimiento ? `SEG-${String(o.nro_seguimiento).padStart(3, "0")}` : `OBR-${o.id}`);
                const av = info?.avanceTexto || "0,00%";
                return `
                  <tr>
                    <td><strong>${escaparHtml(cod)}</strong></td>
                    <td>${escaparHtml(o.nombre || "Sin nombre")}</td>
                    <td>${escaparHtml(o.estado_geografico || "—")}</td>
                    <td>${escaparHtml(o.estado_obra || "SIN REPORTE")}</td>
                    <td><strong>${escaparHtml(av)}</strong></td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  box.classList.remove("oculto");
  document.getElementById("btnCerrarCarteraDir")?.addEventListener("click", () => {
    box.classList.add("oculto");
  });
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderizarTablaDirectorio() {
  const tbody = document.getElementById("dirTablaListado");
  if (!tbody) return;

  const esContr = tabActiva === "contratistas";
  const base = esContr ? listaContratistas : listaInspectoras;
  const campoFk = esContr ? "contratista_id" : "empresa_inspeccion_id";
  const q = (document.getElementById("dirBuscarInput")?.value || "").toLowerCase().trim();
  const soloConObras = Boolean(document.getElementById("dirSoloConObras")?.checked);

  const mapaAvances = obtenerMapaAvancesDesdeApp();
  const obraActual = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;

  const enriquecidas = base.map((emp) => {
    const obrasEmp = listaObrasRel.filter((o) => String(o[campoFk]) === String(emp.id));
    const sumaAv = obrasEmp.reduce((acc, o) => acc + (mapaAvances[String(o.id)]?.avanceNum || 0), 0);
    const promAv = obrasEmp.length > 0 ? sumaAv / obrasEmp.length : 0;
    return { emp, obrasEmp, promAv };
  });

  const filtradas = enriquecidas.filter(({ emp, obrasEmp }) => {
    if (soloConObras && obrasEmp.length === 0) return false;
    if (!q) return true;
    const blob = [
      emp.nombre,
      emp.rif,
      emp.representante,
      emp.contacto_principal,
      emp.profesion,
      emp.telefonos,
      emp.correos
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return blob.includes(q);
  });

  if (!filtradas.length) {
    tbody.innerHTML = `<tr><td colspan="7">No se encontraron empresas con el filtro actual.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtradas
    .map(({ emp, obrasEmp, promAv }) => {
      const contactoPrincipal = esContr
        ? escaparHtml(emp.representante || "—")
        : `${escaparHtml(emp.contacto_principal || "—")}${emp.profesion ? `<small style="display:block; color:var(--texto-suave);">${escaparHtml(emp.profesion)}</small>` : ""}`;

      const contactoInfo = [emp.telefonos, emp.correos].filter(Boolean).map(escaparHtml).join("<br/>") || "—";
      const promTxt = obrasEmp.length > 0 ? `${promAv.toFixed(1).replace(".", ",")}%` : "—";

      return `
        <tr>
          <td><strong>${escaparHtml(emp.nombre)}</strong></td>
          <td style="white-space:nowrap;">${escaparHtml(emp.rif || "—")}</td>
          <td>${contactoPrincipal}</td>
          <td style="font-size:0.8rem;">${contactoInfo}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="secundario btn-ver-cartera" data-id="${escaparHtml(emp.id)}" style="padding:3px 9px; font-size:0.78rem;">
              ${obrasEmp.length} ${obrasEmp.length === 1 ? "obra" : "obras"}
            </button>
          </td>
          <td><strong>${promTxt}</strong></td>
          <td style="white-space:nowrap;">
            ${obraActual ? `<button type="button" class="btn-asignar-obra" data-id="${escaparHtml(emp.id)}" style="padding:4px 8px; font-size:0.76rem; background:#0d9488;">Asignar a ${escaparHtml(obraActual.codigo)}</button>` : ""}
            <button type="button" class="secundario btn-editar-emp" data-id="${escaparHtml(emp.id)}" style="padding:4px 8px; font-size:0.76rem;">Editar</button>
            <button type="button" class="secundario btn-borrar-emp" data-id="${escaparHtml(emp.id)}" style="padding:4px 8px; font-size:0.76rem; color:#dc2626;">Borrar</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-ver-cartera").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = enriquecidas.find((x) => Number(x.emp.id) === id);
      if (item) mostrarCarteraEmpresa(item.emp, item.obrasEmp, mapaAvances);
    });
  });

  tbody.querySelectorAll(".btn-asignar-obra").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idEmp = Number(btn.getAttribute("data-id"));
      const item = enriquecidas.find((x) => Number(x.emp.id) === idEmp);
      const obraAct = window.FVR_APP?.obtenerEstado?.()?.obraActual;
      if (!item || !obraAct) return;

      const rolTxt = esContr ? "contratista" : "gerencia inspectora";
      if (!confirm(`¿Asignar "${item.emp.nombre}" como ${rolTxt} de la obra ${obraAct.codigo}?`)) return;

      const cambio = esContr
        ? { contratista_id: idEmp }
        : { empresa_inspeccion_id: idEmp };

      const { error } = await supabase
        .from("obras")
        .update(cambio)
        .eq("id", Number(obraAct.id));

      if (error) {
        alert("No se pudo asignar la empresa a la obra: " + error.message);
        return;
      }

      alert(`Empresa asignada exitosamente a ${obraAct.codigo}.`);
      await window.FVR_APP.recargarDatos();
      await cargarDatosDirectorio();
    });
  });

  tbody.querySelectorAll(".btn-editar-emp").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idEmp = Number(btn.getAttribute("data-id"));
      const item = base.find((x) => Number(x.id) === idEmp);
      if (!item) return;

      editandoId = idEmp;
      document.getElementById("dirNombre").value = item.nombre || "";
      document.getElementById("dirRif").value = item.rif || "";
      document.getElementById("dirContacto").value = esContr
        ? (item.representante || "")
        : (item.contacto_principal || "");
      document.getElementById("dirProfesion").value = item.profesion || "";
      document.getElementById("dirTelefonos").value = item.telefonos || "";
      document.getElementById("dirCorreos").value = item.correos || "";

      document.getElementById("dirTituloFormulario").textContent = esContr
        ? `Editando Contratista: ${item.nombre}`
        : `Editando Gerencia Inspectora: ${item.nombre}`;
      document.getElementById("btnGuardarEmpresa").textContent = "Actualizar Empresa";
      document.getElementById("btnCancelarEdicionEmpresa").classList.remove("oculto");
      document.getElementById("formDirectorioEmpresa").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });

  tbody.querySelectorAll(".btn-borrar-emp").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idEmp = Number(btn.getAttribute("data-id"));
      const item = enriquecidas.find((x) => Number(x.emp.id) === idEmp);
      if (!item) return;

      if (item.obrasEmp.length > 0) {
        alert(
          `No se puede eliminar "${item.emp.nombre}" porque tiene ${item.obrasEmp.length} obra(s) asignada(s). Reasigna primero esas obras o pulsa en el botón de obras para ver cuáles son.`
        );
        return;
      }

      if (!confirm(`¿Seguro que deseas eliminar "${item.emp.nombre}" del directorio?`)) return;

      const tabla = esContr ? "contratistas" : "empresas_inspeccion";
      const { error } = await supabase.from(tabla).delete().eq("id", idEmp);
      if (error) {
        alert("No se pudo eliminar: " + error.message);
        return;
      }

      await cargarDatosDirectorio();
      await window.FVR_APP.recargarDatos();
    });
  });
}

async function guardarEmpresaFormulario(e) {
  e.preventDefault();
  const esContr = tabActiva === "contratistas";
  const tabla = esContr ? "contratistas" : "empresas_inspeccion";

  const nombre = document.getElementById("dirNombre").value.trim().toUpperCase();
  const rif = normalizarRif(document.getElementById("dirRif").value);
  const contacto = document.getElementById("dirContacto").value.trim() || null;
  const profesion = document.getElementById("dirProfesion").value.trim() || null;
  const telefonos = document.getElementById("dirTelefonos").value.trim() || null;
  const correos = document.getElementById("dirCorreos").value.trim().toLowerCase() || null;

  if (!nombre) {
    alert("Debes indicar la razón social o nombre de la empresa.");
    return;
  }

  const lista = esContr ? listaContratistas : listaInspectoras;
  const nombreNorm = normalizarTextoComparacion(nombre);
  const rifNorm = normalizarTextoComparacion(rif);

  const duplicado = lista.find((item) => {
    if (editandoId !== null && Number(item.id) === Number(editandoId)) return false;
    return (
      (nombreNorm.length >= 4 && normalizarTextoComparacion(item.nombre) === nombreNorm) ||
      (rifNorm.length >= 6 && normalizarTextoComparacion(item.rif) === rifNorm)
    );
  });

  if (duplicado) {
    const continuar = confirm(
      `Ya existe un registro similar: "${duplicado.nombre}"${duplicado.rif ? ` (${duplicado.rif})` : ""}. ¿Deseas guardarlo de todas formas?`
    );
    if (!continuar) return;
  }

  const payload = esContr
    ? {
        nombre,
        rif: rif || null,
        representante: contacto,
        telefonos,
        correos
      }
    : {
        nombre,
        rif: rif || null,
        contacto_principal: contacto,
        profesion,
        telefonos,
        correos
      };

  let errorOp = null;
  if (editandoId !== null) {
    const { error } = await supabase.from(tabla).update(payload).eq("id", editandoId);
    errorOp = error;
  } else {
    const { error } = await supabase.from(tabla).insert([payload]);
    errorOp = error;
  }

  if (errorOp) {
    alert("Error al guardar la empresa: " + errorOp.message);
    return;
  }

  alert(editandoId !== null ? "Empresa actualizada correctamente." : "Empresa registrada en el directorio.");
  limpiarFormularioDirectorio();
  await cargarDatosDirectorio();
  await window.FVR_APP.recargarDatos();
}

inyectarEstilosDirectorio();
crearInterfazDirectorio();

window.addEventListener("fvr:obra-seleccionada", () => {
  const seccion = document.getElementById("panelDirectorioEmpresas");
  if (seccion && !seccion.classList.contains("oculto")) {
    actualizarSubtituloObraActual();
    renderizarTablaDirectorio();
  }
});
