// mod-bloques.js — Módulo 2: Gestión de Edificaciones, Casas, Certificados y Entregas Parciales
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

function enteroPositivo(valor) {
  const n = parseInt(valor, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function recalcularCamposUnidades() {
  const total = enteroPositivo(document.getElementById("blqUnidadesTotal")?.value);
  const sinInterv = enteroPositivo(document.getElementById("blqUnidadesSinIntervenir")?.value);
  const porInterv = enteroPositivo(document.getElementById("blqUnidadesPorIntervenir")?.value);
  const enEjec = enteroPositivo(document.getElementById("blqUnidadesEjecucion")?.value);
  const culm = enteroPositivo(document.getElementById("blqUnidadesCulminadas")?.value);

  const intervenidas = enEjec + culm;
  const sumaDistribuida = sinInterv + porInterv + enEjec + culm;

  const inputInterv = document.getElementById("blqUnidadesIntervenidas");
  const aviso = document.getElementById("blqAvisoUnidades");

  if (inputInterv) inputInterv.value = String(intervenidas);

  if (aviso) {
    if (total === 0 && sumaDistribuida === 0) {
      aviso.textContent = "Intervenidos = En Ejecución + Culminados. Total = Sin Intervenir + Por Intervenir + En Ejecución + Culminados.";
      aviso.style.color = "var(--texto-suave)";
    } else if (sumaDistribuida === total) {
      aviso.textContent = `Cuadre exacto: ${sinInterv} sin intervenir + ${porInterv} por intervenir + ${enEjec} en ejecución + ${culm} culminados = ${total} total.`;
      aviso.style.color = "#0d9488";
    } else if (sumaDistribuida < total) {
      const faltan = total - sumaDistribuida;
      aviso.textContent = `Distribuido: ${sumaDistribuida} de ${total} (faltan ${faltan} unidades entre Sin Intervenir y Por Intervenir).`;
      aviso.style.color = "var(--texto-suave)";
    } else {
      aviso.textContent = `Aviso: La suma (${sumaDistribuida}) supera el Total (${total}) por ${sumaDistribuida - total} unidades.`;
      aviso.style.color = "#dc2626";
    }
  }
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
            <h3 style="margin:0;">Gestión de Edificaciones, Casas y Entregas Parciales</h3>
            <small id="blqSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <button type="button" id="btnCerrarBloques" class="secundario">Cerrar</button>
        </div>

        <div id="blqResumenObra" class="kpis-fila" style="margin-top:12px;"></div>
        <div id="blqResumenPoblacion" class="kpis-fila" style="margin-top:8px;"></div>

        <form id="formBloqueObra" style="margin-top:14px; padding:12px; border:1px solid var(--borde); border-radius:8px;">
          <div class="grid-2">
            <div>
              <label for="blqTipoUnidad">Tipo de Unidad *</label>
              <select id="blqTipoUnidad" required style="width:100%;">
                <option value="Edificio">Edificio / Torre / Bloque</option>
                <option value="Casa">Casa Individual</option>
                <option value="Grupo de Casas">Grupo de Casas / Manzana / Terraza</option>
              </select>
            </div>
            <div>
              <label for="blqNombre">Nombre (Bloque / Torre / Casa) *</label>
              <input id="blqNombre" type="text" required placeholder="Ej. Torre 1, Bloque 03 o Casa 01" style="width:100%;" />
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
              <label for="blqCertificado">N° Certificado de Etiqueta</label>
              <input id="blqCertificado" type="text" placeholder="Ej. CERT-2026-00145" style="width:100%;" />
            </div>
            <div>
              <label for="blqAvance">% Avance Físico de esta Unidad</label>
              <input id="blqAvance" type="text" placeholder="Ej. 45,00%" style="width:100%;" />
            </div>
            <div>
              <label for="blqSector">Sector / Zona Interna</label>
              <input id="blqSector" type="text" placeholder="Ej. Sector A / Zona Casas" style="width:100%;" />
            </div>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <strong style="font-size:0.92rem;">Desglose de Apartamentos / Casas (para Entregas Parciales)</strong>
            <div class="kpis-fila" style="margin-top:8px;">
              <div>
                <label for="blqUnidadesTotal">Total Aptos / Casas</label>
                <input id="blqUnidadesTotal" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesSinIntervenir">Sin Intervenir</label>
                <input id="blqUnidadesSinIntervenir" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesPorIntervenir">Por Intervenir</label>
                <input id="blqUnidadesPorIntervenir" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesEjecucion">En Ejecución</label>
                <input id="blqUnidadesEjecucion" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesCulminadas">Culminados (Entrega)</label>
                <input id="blqUnidadesCulminadas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesIntervenidas">Intervenidos (Auto)</label>
                <input id="blqUnidadesIntervenidas" type="number" readonly value="0" style="width:100%; background:#f1f5f9;" />
              </div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:6px;">
              <small id="blqAvisoUnidades" style="color:var(--texto-suave);">
                Intervenidos = En Ejecución + Culminados. Total = Sin Intervenir + Por Intervenir + En Ejecución + Culminados.
              </small>
              <button type="button" id="btnAutoPorIntervenir" class="secundario" style="padding:3px 8px; font-size:0.78rem;">
                Completar Por Intervenir
              </button>
            </div>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <strong style="font-size:0.92rem;">Población Beneficiada en este Edificio o Casa</strong>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="blqFamilias">Cantidad de Familias</label>
                <input id="blqFamilias" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqPersonas">Cantidad de Personas / Habitantes</label>
                <input id="blqPersonas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="blqClasificacion">Clasificación Detallada</label>
                <input id="blqClasificacion" type="text" placeholder="Ej. Daño leve, habitable con observación" style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="margin-top:10px;">
            <label for="blqHallazgos">Hallazgos Técnicos y Observaciones</label>
            <textarea id="blqHallazgos" rows="2" placeholder="Describe estado estructural, filtraciones, servicios, entregas parciales, etc." style="width:100%;"></textarea>
          </div>

          <div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarBloque" style="background:#0d9488;">Guardar Registro</button>
            <button type="button" id="btnCancelarEdicionBloque" class="secundario oculto">Cancelar Edición</button>
          </div>
        </form>

        <div style="margin-top:16px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Unidad</th>
                <th>Etiqueta / Certificado</th>
                <th>Total</th>
                <th>Sin Interv.</th>
                <th>Por Interv.</th>
                <th>Interv.</th>
                <th>En Ejec.</th>
                <th>Culm.</th>
                <th>Familias</th>
                <th>Personas</th>
                <th>Avance</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="blqTablaListado">
              <tr><td colspan="12">Abre este panel con una obra seleccionada para ver sus edificaciones y casas.</td></tr>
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

    [
      "blqUnidadesTotal",
      "blqUnidadesSinIntervenir",
      "blqUnidadesPorIntervenir",
      "blqUnidadesEjecucion",
      "blqUnidadesCulminadas"
    ].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", recalcularCamposUnidades);
    });

    document.getElementById("btnAutoPorIntervenir")?.addEventListener("click", () => {
      const total = enteroPositivo(document.getElementById("blqUnidadesTotal")?.value);
      const sinInterv = enteroPositivo(document.getElementById("blqUnidadesSinIntervenir")?.value);
      const enEjec = enteroPositivo(document.getElementById("blqUnidadesEjecucion")?.value);
      const culm = enteroPositivo(document.getElementById("blqUnidadesCulminadas")?.value);
      const resto = Math.max(0, total - sinInterv - enEjec - culm);
      const inputPorInterv = document.getElementById("blqUnidadesPorIntervenir");
      if (inputPorInterv) inputPorInterv.value = String(resto);
      recalcularCamposUnidades();
    });

    document.getElementById("formBloqueObra").addEventListener("submit", guardarBloqueFormulario);
  }
}

function limpiarFormularioBloque() {
  bloqueEditandoId = null;
  document.getElementById("formBloqueObra")?.reset();
  recalcularCamposUnidades();
  const btnGuardar = document.getElementById("btnGuardarBloque");
  const btnCancelar = document.getElementById("btnCancelarEdicionBloque");
  if (btnGuardar) btnGuardar.textContent = "Guardar Registro";
  if (btnCancelar) btnCancelar.classList.add("oculto");
}

function pintarResumenEntregasObra(lista) {
  const boxUnidades = document.getElementById("blqResumenObra");
  const boxPoblacion = document.getElementById("blqResumenPoblacion");
  if (!boxUnidades || !boxPoblacion) return;

  let cantEdif = 0;
  let cantCasas = 0;
  let sumTotal = 0;
  let sumSinInterv = 0;
  let sumPorInterv = 0;
  let sumInterv = 0;
  let sumEjec = 0;
  let sumCulm = 0;

  let totalFamilias = 0;
  let totalPersonas = 0;
  let familiasCulminadas = 0;
  let personasCulminadas = 0;

  for (const b of lista) {
    const tipo = String(b.tipo_unidad || "Edificio").toLowerCase();
    if (tipo.includes("casa")) cantCasas += 1;
    else cantEdif += 1;

    const tot = enteroPositivo(b.unidades_total);
    const sinInterv = enteroPositivo(b.unidades_sin_intervenir);
    const ejec = enteroPositivo(b.unidades_en_ejecucion);
    const culm = enteroPositivo(b.unidades_culminadas);
    const interv = b.unidades_intervenidas != null ? enteroPositivo(b.unidades_intervenidas) : (ejec + culm);
    const porInterv = b.unidades_por_intervenir != null
      ? enteroPositivo(b.unidades_por_intervenir)
      : Math.max(0, tot - sinInterv - interv);

    sumTotal += tot;
    sumSinInterv += sinInterv;
    sumPorInterv += porInterv;
    sumInterv += interv;
    sumEjec += ejec;
    sumCulm += culm;

    const fam = enteroPositivo(b.familias);
    const pers = enteroPositivo(b.personas);
    totalFamilias += fam;
    totalPersonas += pers;

    const ratioEntrega = tot > 0 ? Math.min(1, culm / tot) : 0;
    familiasCulminadas += Math.round(fam * ratioEntrega);
    personasCulminadas += Math.round(pers * ratioEntrega);
  }

  const pctCulm = sumTotal > 0 ? ((sumCulm / sumTotal) * 100).toFixed(1).replace(".", ",") : "0,0";

  boxUnidades.innerHTML = `
    <div class="kpi-box"><small>Edificios / Casas Reg.</small><div><strong>${cantEdif} Edif. / ${cantCasas} Casas</strong></div></div>
    <div class="kpi-box"><small>Total Aptos / Viviendas</small><div><strong>${sumTotal.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Sin Intervenir</small><div><strong>${sumSinInterv.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Por Intervenir</small><div><strong>${sumPorInterv.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Intervenidos</small><div><strong>${sumInterv.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>En Ejecución</small><div><strong>${sumEjec.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-color:#0d9488;"><small>Culminados (Entrega Parcial)</small><div><strong style="color:#0d9488;">${sumCulm.toLocaleString("es-VE")} (${pctCulm}%)</strong></div></div>
  `;

  boxPoblacion.innerHTML = `
    <div class="kpi-box"><small>Familias Totales (Bloques/Casas)</small><div><strong>${totalFamilias.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-color:#0d9488;"><small>Familias en Entrega Parcial</small><div><strong style="color:#0d9488;">${familiasCulminadas.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Personas Totales (Bloques/Casas)</small><div><strong>${totalPersonas.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-color:#0d9488;"><small>Personas en Entrega Parcial</small><div><strong style="color:#0d9488;">${personasCulminadas.toLocaleString("es-VE")}</strong></div></div>
  `;
}

async function cargarBloquesDeObraActual() {
  const subtitulo = document.getElementById("blqSubtituloObra");
  const tbody = document.getElementById("blqTablaListado");
  if (!subtitulo || !tbody || !window.FVR_APP) return;

  const { obraActual } = window.FVR_APP.obtenerEstado();
  if (!obraActual) {
    subtitulo.textContent = "No hay ninguna obra seleccionada";
    tbody.innerHTML = `<tr><td colspan="12">Selecciona primero una obra en el menú superior.</td></tr>`;
    pintarResumenEntregasObra([]);
    return;
  }

  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  tbody.innerHTML = `<tr><td colspan="12">Cargando edificaciones y casas de esta obra...</td></tr>`;

  const { data, error } = await supabase
    .from("seguimiento_edificaciones_bloques")
    .select("*")
    .eq("id_obra", obraActual.id)
    .order("id", { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="12">Error al cargar registros: ${escaparHtml(error.message)}</td></tr>`;
    pintarResumenEntregasObra([]);
    return;
  }

  bloquesActualesObra = data || [];
  pintarResumenEntregasObra(bloquesActualesObra);

  if (!bloquesActualesObra.length) {
    tbody.innerHTML = `<tr><td colspan="12">Esta obra aún no tiene edificios ni casas cargados. Usa el formulario de arriba para registrar el primero.</td></tr>`;
    return;
  }

  tbody.innerHTML = bloquesActualesObra
    .map((b) => {
      const etq = claseEtiqueta(b.etiqueta_habitabilidad);
      const tipo = escaparHtml(b.tipo_unidad || "Edificio");
      const tot = enteroPositivo(b.unidades_total);
      const sinInterv = enteroPositivo(b.unidades_sin_intervenir);
      const ejec = enteroPositivo(b.unidades_en_ejecucion);
      const culm = enteroPositivo(b.unidades_culminadas);
      const interv = b.unidades_intervenidas != null ? enteroPositivo(b.unidades_intervenidas) : (ejec + culm);
      const porInterv = b.unidades_por_intervenir != null
        ? enteroPositivo(b.unidades_por_intervenir)
        : Math.max(0, tot - sinInterv - interv);
      const fam = enteroPositivo(b.familias);
      const pers = enteroPositivo(b.personas);

      return `
        <tr>
          <td>
            <small style="color:var(--texto-suave); display:block;">${tipo}${b.sector_informe ? " · " + escaparHtml(b.sector_informe) : ""}</small>
            <strong>${escaparHtml(b.bloque)}</strong>
          </td>
          <td>
            <span class="badge badge-${escaparHtml(etq)}">${escaparHtml(b.etiqueta_habitabilidad || etq)}</span>
            ${b.numero_certificado ? `<small style="display:block; margin-top:3px; color:var(--texto-suave); font-weight:600;">Cert: ${escaparHtml(b.numero_certificado)}</small>` : ""}
          </td>
          <td><strong>${tot}</strong></td>
          <td>${sinInterv}</td>
          <td>${porInterv}</td>
          <td>${interv}</td>
          <td>${ejec}</td>
          <td><strong style="color:#0d9488;">${culm}</strong></td>
          <td>${fam}</td>
          <td>${pers}</td>
          <td>${escaparHtml(b.avance_fisico_bloque || "—")}</td>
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
      document.getElementById("blqTipoUnidad").value = item.tipo_unidad || "Edificio";
      document.getElementById("blqNombre").value = item.bloque || "";
      document.getElementById("blqEtiqueta").value = claseEtiqueta(item.etiqueta_habitabilidad);
      document.getElementById("blqCertificado").value = item.numero_certificado || "";
      document.getElementById("blqAvance").value = item.avance_fisico_bloque || "";
      document.getElementById("blqSector").value = item.sector_informe || "";
      document.getElementById("blqUnidadesTotal").value = enteroPositivo(item.unidades_total);
      document.getElementById("blqUnidadesSinIntervenir").value = enteroPositivo(item.unidades_sin_intervenir);
      document.getElementById("blqUnidadesPorIntervenir").value = enteroPositivo(item.unidades_por_intervenir);
      document.getElementById("blqUnidadesEjecucion").value = enteroPositivo(item.unidades_en_ejecucion);
      document.getElementById("blqUnidadesCulminadas").value = enteroPositivo(item.unidades_culminadas);
      recalcularCamposUnidades();

      document.getElementById("blqFamilias").value = enteroPositivo(item.familias);
      document.getElementById("blqPersonas").value = enteroPositivo(item.personas);
      document.getElementById("blqClasificacion").value = item.clasificacion_detallada || "";
      document.getElementById("blqHallazgos").value = item.hallazgos_tecnicos || "";

      document.getElementById("btnGuardarBloque").textContent = "Actualizar Registro";
      document.getElementById("btnCancelarEdicionBloque").classList.remove("oculto");
      document.getElementById("formBloqueObra").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });

  tbody.querySelectorAll(".btn-borrar-blq").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (!confirm("¿Seguro que deseas eliminar este registro?")) return;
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

  const total = enteroPositivo(document.getElementById("blqUnidadesTotal").value);
  const sinInterv = enteroPositivo(document.getElementById("blqUnidadesSinIntervenir").value);
  const porInterv = enteroPositivo(document.getElementById("blqUnidadesPorIntervenir").value);
  const enEjec = enteroPositivo(document.getElementById("blqUnidadesEjecucion").value);
  const culm = enteroPositivo(document.getElementById("blqUnidadesCulminadas").value);
  const interv = enEjec + culm;

  const payload = {
    id_obra: Number(obraActual.id),
    tipo_unidad: document.getElementById("blqTipoUnidad").value,
    bloque: document.getElementById("blqNombre").value.trim(),
    etiqueta_habitabilidad: document.getElementById("blqEtiqueta").value,
    numero_certificado: document.getElementById("blqCertificado").value.trim() || null,
    avance_fisico_bloque: document.getElementById("blqAvance").value.trim() || null,
    sector_informe: document.getElementById("blqSector").value.trim() || null,
    unidades_total: total,
    unidades_sin_intervenir: sinInterv,
    unidades_por_intervenir: porInterv,
    unidades_en_ejecucion: enEjec,
    unidades_culminadas: culm,
    unidades_intervenidas: interv,
    familias: enteroPositivo(document.getElementById("blqFamilias").value),
    personas: enteroPositivo(document.getElementById("blqPersonas").value),
    clasificacion_detallada: document.getElementById("blqClasificacion").value.trim() || null,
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
    alert("Error al guardar: " + errorOp.message);
    return;
  }

  alert(bloqueEditandoId !== null ? "Registro actualizado." : "Registro guardado exitosamente.");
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
