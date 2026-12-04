// mod-bloques.js — Módulo 2: Gestión de Edificaciones / Bloques y Habitabilidad
import { supabase } from "./supabase-api.js";

const ETIQUETAS_PERMITIDAS = new Set(["BLANCA", "VERDE", "AMARILLO", "ROJO", "NEGRO", "NEUTRO"]);

let bloqueEditandoId = null;
let bloquesActualesObra = [];

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function claseEtiqueta(texto) {
  const up = String(texto || "").toUpperCase();
  for (const tag of ["ROJO", "VERDE", "AMARILLO", "BLANCA", "NEGRO"]) {
    if (up.includes(tag)) return tag;
  }
  return ETIQUETAS_PERMITIDAS.has(up) ? up : "NEUTRO";
}

function crearInterfazBloques() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleBloques")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleBloques";
    btn.textContent = "Bloques / Habitabilidad";
    btn.style.background = "#0d9488";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const seccion = document.getElementById("panelGestionBloques");
      if (!seccion) return;
      seccion.classList.toggle("oculto");
      if (!seccion.classList.contains("oculto")) {
        await cargarBloquesDeObraActual();
      }
    });
  }

  if (!document.getElementById("panelGestionBloques")) {
    const sec = document.createElement("section");
    sec.id = "panelGestionBloques";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #0d9488;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Gestión de Edificaciones / Bloques y Habitabilidad</h3>
            <small id="blqSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <button type="button" id="btnCerrarBloques" class="secundario">Cerrar</button>
        </div>

        <form id="formBloqueObra" class="grid-2" style="margin-top:14px; padding:12px; border:1px solid var(--borde); border-radius:8px;">
          <div>
            <label for="blqNombre">Bloque / Torre / Edificación *</label>
            <input id="blqNombre" type="text" required placeholder="Ej. Torre 1 o Bloque 03" style="width:100%;" />
          </div>
          <div>
            <label for="blqEtiqueta">Etiqueta de Habitabilidad *</label>
            <select id="blqEtiqueta" required style="width:100%;">
              <option value="VERDE">VERDE (Habitable / Daño Leve)</option>
              <option value="AMARILLO">AMARILLO (Daño Moderado)</option>
              <option value="ROJO">ROJO (Inhabitable / Daño Severo)</option>
              <option value="BLANCA">BLANCA (Sin Daño / Culminada)</option>
              <option value="NEGRO">NEGRO (Colapso / Demolición)</option>
            </select>
          </div>
          <div>
            <label for="blqClasificacion">Clasificación Detallada</label>
            <input id="blqClasificacion" type="text" placeholder="Ej. Daño leve, habitable con observación" style="width:100%;" />
          </div>
          <div>
            <label for="blqSector">Sector / Ubicación Interna</label>
            <input id="blqSector" type="text" placeholder="Ej. Sector A" style="width:100%;" />
          </div>
          <div>
            <label for="blqAvance">% Avance Físico del Bloque</label>
            <input id="blqAvance" type="text" placeholder="Ej. 45,00%" style="width:100%;" />
          </div>
          <div style="grid-column: 1 / -1;">
            <label for="blqHallazgos">Hallazgos Técnicos y Observaciones</label>
            <textarea id="blqHallazgos" rows="2" placeholder="Describe estado estructural, filtraciones, servicios, etc." style="width:100%;"></textarea>
          </div>
          <div style="grid-column: 1 / -1; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarBloque" style="background:#0d9488;">Guardar Bloque</button>
            <button type="button" id="btnCancelarEdicionBloque" class="secundario oculto">Cancelar Edición</button>
          </div>
        </form>

        <div style="margin-top:16px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Bloque / Torre</th>
                <th>Etiqueta</th>
                <th>Clasificación</th>
                <th>Sector</th>
                <th>Avance</th>
                <th>Hallazgos</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="blqTablaListado">
              <tr><td colspan="7">Abre este panel con una obra seleccionada para ver sus bloques.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarBloques").addEventListener("click", () => {
      sec.classList.add("oculto");
      limpiarFormularioBloque();
    });

    document.getElementById("btnCancelarEdicionBloque").addEventListener("click", () => {
      limpiarFormularioBloque();
    });

    document.getElementById("formBloqueObra").addEventListener("submit", guardarBloqueFormulario);
  }
}

function limpiarFormularioBloque() {
  bloqueEditandoId = null;
  document.getElementById("formBloqueObra")?.reset();
  const btnGuardar = document.getElementById("btnGuardarBloque");
  const btnCancelar = document.getElementById("btnCancelarEdicionBloque");
  if (btnGuardar) btnGuardar.textContent = "Guardar Bloque";
  if (btnCancelar) btnCancelar.classList.add("oculto");
}

async function cargarBloquesDeObraActual() {
  const subtitulo = document.getElementById("blqSubtituloObra");
  const tbody = document.getElementById("blqTablaListado");
  if (!subtitulo || !tbody || !window.FVR_APP) return;

  const { obraActual } = window.FVR_APP.obtenerEstado();
  if (!obraActual) {
    subtitulo.textContent = "No hay ninguna obra seleccionada";
    tbody.innerHTML = `<tr><td colspan="7">Selecciona primero una obra en el menú superior.</td></tr>`;
    return;
  }

  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  tbody.innerHTML = `<tr><td colspan="7">Cargando bloques de esta obra...</td></tr>`;

  const { data, error } = await supabase
    .from("seguimiento_edificaciones_bloques")
    .select("*")
    .eq("id_obra", obraActual.id)
    .order("id", { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="7">Error al cargar bloques: ${escaparHtml(error.message)}</td></tr>`;
    return;
  }

  bloquesActualesObra = data || [];
  if (!bloquesActualesObra.length) {
    tbody.innerHTML = `<tr><td colspan="7">Esta obra aún no tiene bloques registrados. Usa el formulario de arriba para agregar el primero.</td></tr>`;
    return;
  }

  tbody.innerHTML = bloquesActualesObra
    .map((b) => {
      const etq = claseEtiqueta(b.etiqueta_habitabilidad);
      return `
        <tr>
          <td><strong>${escaparHtml(b.bloque)}</strong></td>
          <td><span class="badge badge-${escaparHtml(etq)}">${escaparHtml(b.etiqueta_habitabilidad || etq)}</span></td>
          <td>${escaparHtml(b.clasificacion_detallada || "—")}</td>
          <td>${escaparHtml(b.sector_informe || "—")}</td>
          <td>${escaparHtml(b.avance_fisico_bloque || "—")}</td>
          <td>${escaparHtml(b.hallazgos_tecnicos || "—")}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="secundario btn-editar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.8rem;">Editar</button>
            <button type="button" class="secundario btn-borrar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.8rem; color:#dc2626;">Borrar</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-editar-blq").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = bloquesActualesObra.find((x) => Number(x.id) === id);
      if (!item) return;
      bloqueEditandoId = id;
      document.getElementById("blqNombre").value = item.bloque || "";
      document.getElementById("blqEtiqueta").value = claseEtiqueta(item.etiqueta_habitabilidad);
      document.getElementById("blqClasificacion").value = item.clasificacion_detallada || "";
      document.getElementById("blqSector").value = item.sector_informe || "";
      document.getElementById("blqAvance").value = item.avance_fisico_bloque || "";
      document.getElementById("blqHallazgos").value = item.hallazgos_tecnicos || "";
      document.getElementById("btnGuardarBloque").textContent = "Actualizar Bloque";
      document.getElementById("btnCancelarEdicionBloque").classList.remove("oculto");
    });
  });

  tbody.querySelectorAll(".btn-borrar-blq").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (!confirm("¿Seguro que deseas eliminar este bloque?")) return;
      const { error: errDel } = await supabase
        .from("seguimiento_edificaciones_bloques")
        .delete()
        .eq("id", id);
      if (errDel) {
        alert("No se pudo eliminar: " + errDel.message);
        return;
      }
      await cargarBloquesDeObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });
}

async function guardarBloqueFormulario(e) {
  e.preventDefault();
  const { obraActual } = window.FVR_APP.obtenerEstado();
  if (!obraActual) {
    alert("Selecciona primero una obra.");
    return;
  }

  const payload = {
    id_obra: Number(obraActual.id),
    bloque: document.getElementById("blqNombre").value.trim(),
    etiqueta_habitabilidad: document.getElementById("blqEtiqueta").value,
    clasificacion_detallada: document.getElementById("blqClasificacion").value.trim() || null,
    sector_informe: document.getElementById("blqSector").value.trim() || null,
    avance_fisico_bloque: document.getElementById("blqAvance").value.trim() || null,
    hallazgos_tecnicos: document.getElementById("blqHallazgos").value.trim() || null
  };

  let errorOp = null;
  if (bloqueEditandoId !== null) {
    const { error } = await supabase
      .from("seguimiento_edificaciones_bloques")
      .update(payload)
      .eq("id", bloqueEditandoId);
    errorOp = error;
  } else {
    const { error } = await supabase
      .from("seguimiento_edificaciones_bloques")
      .insert([payload]);
    errorOp = error;
  }

  if (errorOp) {
    alert("Error al guardar el bloque: " + errorOp.message);
    return;
  }

  alert(bloqueEditandoId !== null ? "Bloque actualizado." : "Bloque registrado exitosamente.");
  limpiarFormularioBloque();
  await cargarBloquesDeObraActual();
  await window.FVR_APP.recargarDatos();
}

crearInterfazBloques();
window.addEventListener("fvr:obra-seleccionada", () => {
  const seccion = document.getElementById("panelGestionBloques");
  if (seccion && !seccion.classList.contains("oculto")) {
    limpiarFormularioBloque();
    cargarBloquesDeObraActual();
  }
});
