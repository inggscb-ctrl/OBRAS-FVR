// mod-sin-etiqueta.js — Obras, Edificios y Casas Sin Etiqueta (Gris) + Filtros de 24 Estados y 335 Municipios + Instrucciones CPH
import { supabase } from "./supabase-api.js";
import {
  poblarSelectEstadosVE,
  poblarSelectMunicipiosVE,
  poblarSelectParroquiasVE,
  coincideMunicipioObra,
  coincideParroquiaObra,
  normalizarEstadoVE
} from "./ve-geo.js";

const ROLES_EMITIR_INSTRUCCION = new Set([
  "SUPER_ADMIN",
  "PRESIDENCIA",
  "DIRECTOR_GENERAL",
  "DIRECTOR_ESTADAL",
  "DIRECTORA_CONTRATACIONES"
]);

let tabGrisActiva = "pendientes";
let instruccionesCache = [];

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function obtenerAuth() {
  return window.FVR_AUTH || { rolEfectivo: "ANON", perfil: null, sesion: null };
}

function puedeEmitirInstruccion() {
  return ROLES_EMITIR_INSTRUCCION.has(String(obtenerAuth().rolEfectivo || "").toUpperCase());
}

function inyectarEstilosSinEtiqueta() {
  if (document.getElementById("estilosModSinEtiquetaFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModSinEtiquetaFVR";
  style.textContent = `
    #btnToggleSinEtiqueta {
      border-bottom: 2.5px solid #94a3b8 !important;
      font-weight: 700 !important;
    }
    .tabs-gris-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin: 12px 0;
    }
    .tab-gris-btn {
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.83rem;
      font-weight: 700;
      cursor: pointer;
    }
    .tab-gris-btn.activa {
      background: #475569;
      color: #ffffff;
      border-color: #475569;
    }
  `;
  document.head.appendChild(style);
}

function crearInterfazSinEtiqueta() {
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnToggleSinEtiqueta")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleSinEtiqueta";
    btn.textContent = "Sin Etiqueta (Gris)";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelSinEtiquetaGris");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosSinEtiqueta();
      }
    });
  }

  if (!document.getElementById("panelSinEtiquetaGris")) {
    const sec = document.createElement("section");
    sec.id = "panelSinEtiquetaGris";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #64748b;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0;">Obras, Edificios y Casas Sin Etiqueta (Gris) — Inspección de Habitabilidad</h3>
            <small style="color:var(--texto-suave);">Listado de registros pendientes de evaluación por la Comisión Presidencial de Habitabilidad para asignar instrucción a un Ingeniero Supervisor.</small>
          </div>
          <button type="button" id="btnCerrarSinEtiqueta" class="secundario">Cerrar</button>
        </div>

        <div id="grisKpisResumen" class="kpis-fila" style="margin-top:12px;"></div>

        <div class="tabs-gris-fvr">
          <button type="button" id="tabGrisPendientes" class="tab-gris-btn activa">Listado en Gris (Sin Etiqueta)</button>
          <button type="button" id="tabGrisInstrucciones" class="tab-gris-btn">Instrucciones de Inspección Asignadas</button>
        </div>

        <!-- TAB 1: LISTADO EN GRIS -->
        <div id="vistaGrisPendientes">
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <select id="grisFiltroNivel" style="min-width:170px;">
              <option value="TODOS">Obras + Edificios y Casas</option>
              <option value="OBRAS">Solo Obras Generales en Gris</option>
              <option value="BLOQUES">Solo Edificios y Casas en Gris</option>
            </select>
            <select id="grisFiltroEstado" style="min-width:165px;"></select>
            <select id="grisFiltroMunicipio" style="min-width:175px;"></select>
            <select id="grisFiltroParroquia" style="min-width:175px;"></select>
            <input id="grisBuscarTexto" type="search" placeholder="Buscar obra, edificio o casa..." style="flex:1; min-width:170px;" />
          </div>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Tipo / Obra</th>
                  <th>Elemento Sin Etiqueta</th>
                  <th>Estado / Municipio</th>
                  <th>Asignar Instrucción a Supervisor</th>
                </tr>
              </thead>
              <tbody id="tbodyListadoGris">
                <tr><td colspan="4">Cargando registros en gris...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- TAB 2: INSTRUCCIONES EMITIDAS -->
        <div id="vistaGrisInstrucciones" class="oculto">
          <div style="margin-bottom:10px; display:flex; gap:8px; flex-wrap:wrap;">
            <select id="grisFiltroInstEstatus" style="min-width:180px;">
              <option value="PENDIENTE">Solo Pendientes</option>
              <option value="ATENDIDA">Solo Atendidas</option>
              <option value="TODAS">Todas</option>
            </select>
          </div>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Fecha / Estatus</th>
                  <th>Obra / Elemento</th>
                  <th>Supervisor Designado</th>
                  <th>Instrucción del Director</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody id="tbodyInstruccionesGris">
                <tr><td colspan="5">Cargando instrucciones...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    const selGEst = document.getElementById("grisFiltroEstado");
    const selGMun = document.getElementById("grisFiltroMunicipio");
    const selGPar = document.getElementById("grisFiltroParroquia");

    const refrescarCascadaGris = (mantenerMun = false, mantenerPar = false) => {
      poblarSelectMunicipiosVE(selGMun, selGEst?.value || "", mantenerMun ? selGMun?.value || "" : "", {
        incluirTodos: true,
        valorTodos: "",
        etiquetaTodos: "Todos los Municipios",
        etiquetaSinEstado: "Municipio (elige un estado)",
        deshabilitarSinEstado: true
      });
      poblarSelectParroquiasVE(selGPar, selGEst?.value || "", selGMun?.value || "", mantenerPar ? selGPar?.value || "" : "", {
        incluirTodos: true,
        valorTodos: "",
        etiquetaTodos: "Todas las Parroquias",
        etiquetaSinMunicipio: "Parroquia (elige un municipio)",
        deshabilitarSinMunicipio: true
      });
    };

    poblarSelectEstadosVE(selGEst, { incluirTodos: true, valorTodos: "", etiquetaTodos: "Todos los Estados" });
    refrescarCascadaGris(false, false);

    selGEst?.addEventListener("change", () => {
      refrescarCascadaGris(false, false);
      renderizarListadoGris();
    });

    selGMun?.addEventListener("change", () => {
      poblarSelectParroquiasVE(selGPar, selGEst?.value || "", selGMun?.value || "", "", {
        incluirTodos: true,
        valorTodos: "",
        etiquetaTodos: "Todas las Parroquias",
        etiquetaSinMunicipio: "Parroquia (elige un municipio)",
        deshabilitarSinMunicipio: true
      });
      renderizarListadoGris();
    });

    selGPar?.addEventListener("change", () => renderizarListadoGris());

    window.addEventListener("fvr:geo-parroquias-listas", () => {
      poblarSelectParroquiasVE(selGPar, selGEst?.value || "", selGMun?.value || "", selGPar?.value || "", {
        incluirTodos: true,
        valorTodos: "",
        etiquetaTodos: "Todas las Parroquias",
        etiquetaSinMunicipio: "Parroquia (elige un municipio)",
        deshabilitarSinMunicipio: true
      });
    });

    document.getElementById("btnCerrarSinEtiqueta").addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("tabGrisPendientes").addEventListener("click", () => cambiarTabGris("pendientes"));
    document.getElementById("tabGrisInstrucciones").addEventListener("click", () => cambiarTabGris("instrucciones"));
    document.getElementById("grisFiltroNivel").addEventListener("change", renderizarListadoGris);
    document.getElementById("grisBuscarTexto").addEventListener("input", renderizarListadoGris);
    document.getElementById("grisFiltroInstEstatus").addEventListener("change", renderizarInstruccionesGris);
  }
}

function cambiarTabGris(tab) {
  tabGrisActiva = tab;
  document.getElementById("tabGrisPendientes")?.classList.toggle("activa", tab === "pendientes");
  document.getElementById("tabGrisInstrucciones")?.classList.toggle("activa", tab === "instrucciones");
  document.getElementById("vistaGrisPendientes")?.classList.toggle("oculto", tab !== "pendientes");
  document.getElementById("vistaGrisInstrucciones")?.classList.toggle("oculto", tab !== "instrucciones");
}

function obtenerElementosEnGris() {
  const { todas = [] } = window.FVR_APP?.obtenerEstado?.() || {};
  const items = [];

  for (const o of todas) {
    if (String(o.etiquetaClase || "GRIS").toUpperCase() === "GRIS") {
      items.push({
        nivel: "OBRA",
        obraId: o.id,
        bloqueId: null,
        codigo: o.codigo,
        obraNombre: o.nombre,
        elementoNombre: "Obra General",
        estado: o.ubicacion?.estado || "",
        ubicacion: o.ubicacion?.municipioParroquia || "—",
        supervisorActualId: o.actores?.supervisorCatalogoId || ""
      });
    }
    for (const b of o.bloques || []) {
      if (String(b.etiquetaClase || "GRIS").toUpperCase() === "GRIS") {
        items.push({
          nivel: "BLOQUE",
          obraId: o.id,
          bloqueId: b.id,
          codigo: o.codigo,
          obraNombre: o.nombre,
          elementoNombre: `${b.bloque} (${b.tipoUnidad})`,
          estado: o.ubicacion?.estado || "",
          ubicacion: o.ubicacion?.municipioParroquia || "—",
          supervisorActualId: o.actores?.supervisorCatalogoId || ""
        });
      }
    }
  }
  return items;
}

function pintarKpisGris(itemsGris) {
  const box = document.getElementById("grisKpisResumen");
  if (!box) return;
  const cantObras = itemsGris.filter((i) => i.nivel === "OBRA").length;
  const cantBloques = itemsGris.filter((i) => i.nivel === "BLOQUE").length;
  const instPend = instruccionesCache.filter((x) => x.estatus === "PENDIENTE").length;
  const instAtend = instruccionesCache.filter((x) => x.estatus === "ATENDIDA").length;

  box.innerHTML = `
    <div class="kpi-box" style="border-top-color:#64748b;"><small>Obras Generales en Gris</small><div><strong>${cantObras}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#64748b;"><small>Edificios / Casas en Gris</small><div><strong>${cantBloques}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#d97706;"><small>Instrucciones Pendientes</small><div><strong style="color:#b45309;">${instPend}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#15803d;"><small>Evaluaciones Atendidas</small><div><strong style="color:#15803d;">${instAtend}</strong></div></div>
  `;
}

function renderizarListadoGris() {
  const tbody = document.getElementById("tbodyListadoGris");
  if (!tbody) return;

  const nivelFiltro = document.getElementById("grisFiltroNivel")?.value || "TODOS";
  const estFiltro = document.getElementById("grisFiltroEstado")?.value || "";
  const munFiltro = document.getElementById("grisFiltroMunicipio")?.value || "";
  const parFiltro = document.getElementById("grisFiltroParroquia")?.value || "";
  const q = (document.getElementById("grisBuscarTexto")?.value || "").toLowerCase().trim();
  const { catalogos = {} } = window.FVR_APP?.obtenerEstado?.() || {};
  const supervisores = catalogos.supervisores || [];
  const puedeDir = puedeEmitirInstruccion();

  const todosGris = obtenerElementosEnGris();
  pintarKpisGris(todosGris);

  const filtrados = todosGris.filter((it) => {
    if (nivelFiltro === "OBRAS" && it.nivel !== "OBRA") return false;
    if (nivelFiltro === "BLOQUES" && it.nivel !== "BLOQUE") return false;
    if (estFiltro && normalizarEstadoVE(it.estado) !== normalizarEstadoVE(estFiltro)) return false;
    if (munFiltro && !coincideMunicipioObra(it.ubicacion, munFiltro, it.estado)) return false;
    if (parFiltro && !coincideParroquiaObra(it.ubicacion, parFiltro)) return false;
    if (q && !`${it.codigo} ${it.obraNombre} ${it.elementoNombre} ${it.estado} ${it.ubicacion}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  if (!filtrados.length) {
    tbody.innerHTML = `<tr><td colspan="4">No hay obras, edificios ni casas en etiqueta GRIS bajo este filtro.</td></tr>`;
    return;
  }

  const opcionesSup =
    `<option value="">— Selecciona Supervisor —</option>` +
    supervisores.map((s) => `<option value="${escaparHtml(s.id)}">${escaparHtml(s.nombre)}</option>`).join("");

  tbody.innerHTML = filtrados
    .slice(0, 100)
    .map((it, idx) => {
      const claveFila = `g_${it.obraId}_${it.bloqueId || "0"}_${idx}`;
      const instActiva = instruccionesCache.find(
        (x) =>
          x.estatus === "PENDIENTE" &&
          Number(x.obra_id) === Number(it.obraId) &&
          String(x.bloque_id || "") === String(it.bloqueId || "")
      );

      return `
        <tr>
          <td>
            <span class="badge badge-GRIS">${it.nivel === "OBRA" ? "OBRA" : "EDIF / CASA"}</span>
            <strong style="display:block; margin-top:3px;">${escaparHtml(it.codigo)}</strong>
            <small style="color:var(--texto-suave);">${escaparHtml(it.obraNombre.slice(0, 52))}</small>
          </td>
          <td>
            <strong>${escaparHtml(it.elementoNombre)}</strong>
            ${instActiva ? `<small style="display:block; color:#b45309; font-weight:600; margin-top:3px;">Instrucción pendiente a: ${escaparHtml(instActiva.supervisor_nombre)}</small>` : ""}
          </td>
          <td style="font-size:0.8rem;">
            <strong>${escaparHtml(it.estado)}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(it.ubicacion)}</small>
          </td>
          <td style="min-width:250px;">
            ${
              puedeDir
                ? `
                  <div style="display:flex; flex-direction:column; gap:5px;">
                    <select class="sel-sup-gris" data-key="${claveFila}" style="width:100%; padding:5px 8px; font-size:0.8rem;">${opcionesSup}</select>
                    <input type="text" class="inp-nota-gris" data-key="${claveFila}" value="Realizar inspección técnica para categorización en el semáforo de habitabilidad." style="width:100%; padding:5px 8px; font-size:0.78rem;" />
                    <button type="button" class="btn-asignar-inst-gris"
                      data-key="${claveFila}"
                      data-obra="${it.obraId}"
                      data-bloque="${it.bloqueId || ""}"
                      data-elem="${escaparHtml(it.elementoNombre)}"
                      style="background:#0f2c59; padding:5px 9px; font-size:0.76rem;">
                      Asignar Instrucción de Inspección
                    </button>
                  </div>
                `
                : `<small style="color:var(--texto-suave);">Solo lectura (Directores asignan instrucciones)</small>`
            }
          </td>
        </tr>
      `;
    })
    .join("");

  filtrados.slice(0, 100).forEach((it, idx) => {
    if (it.supervisorActualId) {
      const claveFila = `g_${it.obraId}_${it.bloqueId || "0"}_${idx}`;
      const sel = tbody.querySelector(`.sel-sup-gris[data-key="${claveFila}"]`);
      if (sel) sel.value = String(it.supervisorActualId);
    }
  });

  tbody.querySelectorAll(".btn-asignar-inst-gris").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const key = btn.getAttribute("data-key");
      const obraId = Number(btn.getAttribute("data-obra"));
      const bloqueRaw = btn.getAttribute("data-bloque");
      const bloqueId = bloqueRaw ? Number(bloqueRaw) : null;
      const elemNombre = btn.getAttribute("data-elem") || "Obra General";

      const sel = tbody.querySelector(`.sel-sup-gris[data-key="${key}"]`);
      const nota = tbody.querySelector(`.inp-nota-gris[data-key="${key}"]`)?.value.trim() || "";
      const supId = sel?.value ? Number(sel.value) : null;
      const supNombre = sel?.selectedOptions?.[0]?.textContent || "";

      if (!supId) {
        alert("Selecciona primero el Ingeniero Supervisor de la lista desplegable.");
        sel?.focus();
        return;
      }

      const auth = obtenerAuth();
      btn.disabled = true;
      const { error } = await supabase.from("obras_instrucciones_etiqueta").insert([
        {
          obra_id: obraId,
          bloque_id: bloqueId,
          elemento_nombre: elemNombre,
          supervisor_catalogo_id: supId,
          supervisor_nombre: supNombre,
          instruccion: nota || "Realizar inspección para categorización en el semáforo de habitabilidad.",
          asignado_por_id: auth.sesion?.user?.id || null,
          asignado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo,
          asignado_por_rol: auth.rolEfectivo,
          estatus: "PENDIENTE"
        }
      ]);
      btn.disabled = false;

      if (error) {
        alert("Error al asignar instrucción: " + error.message);
        return;
      }

      alert(`Instrucción de inspección de habitabilidad asignada a ${supNombre}.`);
      await cargarDatosSinEtiqueta();
    });
  });
}

function renderizarInstruccionesGris() {
  const tbody = document.getElementById("tbodyInstruccionesGris");
  if (!tbody) return;

  const estFiltro = document.getElementById("grisFiltroInstEstatus")?.value || "PENDIENTE";
  const { todas = [] } = window.FVR_APP?.obtenerEstado?.() || {};
  const mapaObras = Object.fromEntries(todas.map((o) => [String(o.id), o]));
  const puedeDir = puedeEmitirInstruccion();

  const filas = instruccionesCache.filter((x) => estFiltro === "TODAS" || x.estatus === estFiltro);
  if (!filas.length) {
    tbody.innerHTML = `<tr><td colspan="5">Sin instrucciones registradas con este filtro.</td></tr>`;
    return;
  }

  tbody.innerHTML = filas
    .map((x) => {
      const o = mapaObras[String(x.obra_id)];
      const cls = x.estatus === "ATENDIDA" ? "badge-VERDE" : x.estatus === "CANCELADA" ? "badge-GRIS" : "badge-AMARILLO";
      return `
        <tr>
          <td style="white-space:nowrap; font-size:0.79rem;">
            <span class="badge ${cls}">${escaparHtml(x.estatus)}</span>
            <small style="display:block; color:var(--texto-suave); margin-top:2px;">${new Date(x.created_at).toLocaleString("es-VE")}</small>
          </td>
          <td>
            <strong>${escaparHtml(o?.codigo || `OBR-${x.obra_id}`)} — ${escaparHtml(x.elemento_nombre || "Obra General")}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml((o?.nombre || "").slice(0, 56))}</small>
          </td>
          <td><strong>${escaparHtml(x.supervisor_nombre || "—")}</strong></td>
          <td style="font-size:0.81rem;">
            <div>${escaparHtml(x.instruccion)}</div>
            <small style="display:block; color:var(--texto-suave);">Por: ${escaparHtml(x.asignado_por_nombre || "—")}</small>
            ${x.etiqueta_asignada ? `<small style="display:block; color:#15803d; font-weight:700;">Categorizada: ${escaparHtml(x.etiqueta_asignada)}${x.certificado_asignado ? ` · Cert. ${escaparHtml(x.certificado_asignado)}` : ""}</small>` : ""}
          </td>
          <td style="white-space:nowrap;">
            ${x.estatus === "PENDIENTE" && puedeDir ? `<button type="button" class="secundario btn-cancelar-inst" data-id="${x.id}" style="padding:4px 8px; font-size:0.75rem; color:#dc2626;">Cancelar</button>` : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-cancelar-inst").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (!confirm("¿Cancelar esta instrucción de inspección?")) return;
      await supabase.from("obras_instrucciones_etiqueta").update({ estatus: "CANCELADA" }).eq("id", id);
      await cargarDatosSinEtiqueta();
    });
  });
}

async function cargarDatosSinEtiqueta() {
  const { data, error } = await supabase
    .from("obras_instrucciones_etiqueta")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    document.getElementById("tbodyListadoGris").innerHTML = `<tr><td colspan="4">Error: ${escaparHtml(error.message)}. Ejecuta el SQL de ajustes en Supabase.</td></tr>`;
    return;
  }

  instruccionesCache = data || [];
  renderizarListadoGris();
  renderizarInstruccionesGris();
}

inyectarEstilosSinEtiqueta();
crearInterfazSinEtiqueta();

window.addEventListener("fvr:datos-cargados", () => {
  const panel = document.getElementById("panelSinEtiquetaGris");
  if (panel && !panel.classList.contains("oculto")) {
    cargarDatosSinEtiqueta();
  }
});
