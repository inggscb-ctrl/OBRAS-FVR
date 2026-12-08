// mod-bloques.js — Bloque 3: Gestión de Edificaciones, Certificados y Contador de Viviendas Culminadas vs. Entregadas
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

function puedeEditarBloquesEnObra(auth, obra) {
  if (!obra) return false;
  const rol = auth.rolEfectivo;
  if (rol === "SUPER_ADMIN") return true;
  if (rol === "DIRECTOR_ESTADAL") {
    const estObra = String(obra.ubicacion?.estado || "").toUpperCase();
    return auth.estadoEfectivo === "TODOS" || estObra === auth.estadoEfectivo;
  }
  if (rol === "INSPECCION") {
    return Boolean(auth.inspectoraEfectivaId && Number(obra.actores?.inspectoraId) === Number(auth.inspectoraEfectivaId));
  }
  return false;
}

function puedeEliminarBloquesEnObra(auth, obra) {
  if (!obra) return false;
  if (auth.rolEfectivo === "SUPER_ADMIN") return true;
  if (auth.rolEfectivo === "DIRECTOR_ESTADAL") {
    const estObra = String(obra.ubicacion?.estado || "").toUpperCase();
    return auth.estadoEfectivo === "TODOS" || estObra === auth.estadoEfectivo;
  }
  return false;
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

function inyectarEstilosBloques() {
  if (document.getElementById("estilosModBloquesV3")) return;
  const style = document.createElement("style");
  style.id = "estilosModBloquesV3";
  style.textContent = `
    .tira-viviendas-ficha {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      margin-top: 8px;
      padding: 10px 12px;
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #dbe3ee);
      border-left: 4px solid #0d9488;
      border-radius: 10px;
      font-size: 0.78rem;
    }

    .tira-viviendas-ficha small {
      display: block;
      font-size: 0.67rem;
      font-weight: 800;
      text-transform: uppercase;
      color: var(--texto-suave, #475569);
    }

    .tira-viviendas-ficha strong {
      font-size: 1rem;
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 720px) {
      .tira-viviendas-ficha {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `;
  document.head.appendChild(style);
}

function recalcularCamposUnidades() {
  const total = enteroPositivo(document.getElementById("blqUnidadesTotal")?.value);
  const sinInterv = enteroPositivo(document.getElementById("blqUnidadesSinIntervenir")?.value);
  const enEjec = enteroPositivo(document.getElementById("blqUnidadesEjecucion")?.value);
  const culm = enteroPositivo(document.getElementById("blqUnidadesCulminadas")?.value);
  const entr = enteroPositivo(document.getElementById("blqUnidadesEntregadas")?.value);

  const intervenidas = enEjec + culm;
  const porIntervenir = Math.max(0, total - sinInterv - intervenidas);
  const pendEntregar = Math.max(0, culm - entr);

  const inputInterv = document.getElementById("blqUnidadesIntervenidas");
  const inputPorInterv = document.getElementById("blqUnidadesPorIntervenir");
  const inputPendEnt = document.getElementById("blqUnidadesPendEntregar");
  const aviso = document.getElementById("blqAvisoUnidades");

  if (inputInterv) inputInterv.value = String(intervenidas);
  if (inputPorInterv) inputPorInterv.value = String(porIntervenir);
  if (inputPendEnt) inputPendEnt.value = String(pendEntregar);

  if (aviso) {
    if (entr > culm) {
      aviso.textContent = `Aviso: Las viviendas Entregadas (${entr}) no pueden superar las Culminadas (${culm}).`;
      aviso.style.color = "#dc2626";
    } else if (total > 0 && sinInterv + intervenidas > total) {
      aviso.textContent = `Aviso: Sin Intervenir (${sinInterv}) + En Ejecución (${enEjec}) + Culminadas (${culm}) = ${sinInterv + intervenidas}, supera el Total (${total}).`;
      aviso.style.color = "#dc2626";
    } else {
      aviso.textContent = `Cálculo automático: Intervenidas = En Ejecución + Culminadas | Por Intervenir = Total - Sin Intervenir - Intervenidas | Pend. por Entregar = Culminadas - Entregadas (${pendEntregar}).`;
      aviso.style.color = "var(--texto-suave)";
    }
  }
}

function pintarTiraViviendasEnFicha() {
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const tira = document.getElementById("ejTiraViviendasEntregas");
  if (!tira) return;

  const v = obra?.metricas?.viviendas;
  if (!obra || !v || !v.tieneDetalleBloques) {
    tira.classList.add("oculto");
    tira.innerHTML = "";
    return;
  }

  tira.classList.remove("oculto");
  tira.innerHTML = `
    <div>
      <small>Viviendas en Obra / Meta</small>
      <strong>${v.totalBloques.toLocaleString("es-VE")}</strong>
      <span style="display:block; font-size:0.7rem; color:var(--texto-suave);">En ejec: ${v.enEjecucion} · Por int: ${v.porIntervenir}</span>
    </div>
    <div>
      <small>Viviendas Culminadas</small>
      <strong style="color:#0d9488;">${v.culminadas.toLocaleString("es-VE")}</strong>
    </div>
    <div>
      <small>Viviendas Entregadas</small>
      <strong style="color:#15803d;">${v.entregadas.toLocaleString("es-VE")}</strong>
    </div>
    <div>
      <small>Culminadas Pend. Entregar</small>
      <strong style="color:${v.pendientesEntregar > 0 ? "#b45309" : "#15803d"};">${v.pendientesEntregar.toLocaleString("es-VE")}</strong>
    </div>
  `;
}

function crearInterfazBloques() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleBloques")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleBloques";
    btn.textContent = "Bloques / Viviendas";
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
  } else {
    document.getElementById("btnToggleBloques").textContent = "Bloques / Viviendas";
  }

  // Mini-resumen de viviendas Culminadas vs Entregadas en la Ficha Ejecutiva
  const ejImpacto = document.getElementById("ejSeccionImpacto");
  if (ejImpacto && !document.getElementById("ejTiraViviendasEntregas")) {
    const divV = document.createElement("div");
    divV.id = "ejTiraViviendasEntregas";
    divV.className = "tira-viviendas-ficha oculto";
    ejImpacto.insertAdjacentElement("beforebegin", divV);
  }

  if (!document.getElementById("panelGestionBloques")) {
    const sec = document.createElement("section");
    sec.id = "panelGestionBloques";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #0d9488;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Gestión de Edificaciones, Certificados y Viviendas (Culminadas vs. Entregadas)</h3>
            <small id="blqSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <button type="button" id="btnCerrarBloques" class="secundario">Cerrar</button>
        </div>

        <div id="blqResumenObra" class="kpis-fila" style="margin-top:12px;"></div>
        <div id="blqResumenPoblacion" class="kpis-fila" style="margin-top:8px;"></div>

        <div id="blqAvisoSoloLectura" class="oculto" style="margin-top:12px; padding:10px 12px; border-radius:8px; background:#f1f5f9; color:#475569; font-size:0.84rem;"></div>

        <form id="formBloqueObra" style="margin-top:14px; padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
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
              <label for="blqCertificado">N° de Certificado de Etiqueta</label>
              <input id="blqCertificado" type="text" placeholder="Ej. CERT-LG-2026-014" style="width:100%;" />
            </div>
            <div>
              <label for="blqAvance">% Avance Físico de esta Unidad</label>
              <input id="blqAvance" type="text" placeholder="Ej. 45,00%" style="width:100%;" />
            </div>
            <div>
              <label for="blqFechaEntrega">Fecha Última Entrega de Viviendas (opcional)</label>
              <input id="blqFechaEntrega" type="date" style="width:100%;" />
            </div>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <strong style="font-size:0.9rem;">Contador Integral de Viviendas (Apartamentos / Casas)</strong>
            <div class="kpis-fila" style="margin-top:8px;">
              <div>
                <label for="blqUnidadesTotal">Total Viviendas</label>
                <input id="blqUnidadesTotal" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesSinIntervenir">Sin Intervenir (Sanas)</label>
                <input id="blqUnidadesSinIntervenir" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesEjecucion">En Ejecución</label>
                <input id="blqUnidadesEjecucion" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesCulminadas">Culminadas</label>
                <input id="blqUnidadesCulminadas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqUnidadesEntregadas" style="color:#15803d;">Entregadas (Llaves/Actas)</label>
                <input id="blqUnidadesEntregadas" type="number" min="0" value="0" style="width:100%; border-color:#86efac;" />
              </div>
              <div>
                <label for="blqUnidadesPendEntregar" style="color:#b45309;">Culm. Pend. Entregar (Auto)</label>
                <input id="blqUnidadesPendEntregar" type="number" readonly value="0" style="width:100%; background:#fef9c3; font-weight:700; color:#854d0e;" />
              </div>
              <div>
                <label for="blqUnidadesIntervenidas">Intervenidas (Auto)</label>
                <input id="blqUnidadesIntervenidas" type="number" readonly value="0" style="width:100%; background:#f1f5f9;" />
              </div>
              <div>
                <label for="blqUnidadesPorIntervenir">Por Intervenir (Auto)</label>
                <input id="blqUnidadesPorIntervenir" type="number" readonly value="0" style="width:100%; background:#f1f5f9;" />
              </div>
            </div>
            <small id="blqAvisoUnidades" style="color:var(--texto-suave); display:block; margin-top:5px;">
              Intervenidas, Por Intervenir y Culminadas Pendientes por Entregar se calculan automáticamente.
            </small>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <strong style="font-size:0.9rem;">Población Beneficiada y Detalle Técnico</strong>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="blqFamilias">Cantidad de Familias</label>
                <input id="blqFamilias" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqPersonas">Cantidad de Personas / Habitantes</label>
                <input id="blqPersonas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqSector">Sector / Zona Interna</label>
                <input id="blqSector" type="text" placeholder="Ej. Sector A / Zona Casas" style="width:100%;" />
              </div>
              <div>
                <label for="blqClasificacion">Clasificación Detallada</label>
                <input id="blqClasificacion" type="text" placeholder="Ej. Daño leve, habitable" style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="margin-top:10px;">
            <label for="blqHallazgos">Hallazgos Técnicos y Observaciones de Entrega</label>
            <textarea id="blqHallazgos" rows="2" placeholder="Describe estado estructural, filtraciones, servicios, actas de entrega parcial, etc." style="width:100%;"></textarea>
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
                <th>Unidad / Cert.</th>
                <th>Etiqueta</th>
                <th>Total</th>
                <th>Sin Int.</th>
                <th>Por Int.</th>
                <th>En Ejec.</th>
                <th>Culm.</th>
                <th>Entreg.</th>
                <th>Pend. Entr.</th>
                <th>Fam / Pers</th>
                <th>Avance</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="blqTablaListado">
              <tr><td colspan="12">Abre este panel con una obra seleccionada para ver sus edificaciones y viviendas.</td></tr>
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
      "blqUnidadesEjecucion",
      "blqUnidadesCulminadas",
      "blqUnidadesEntregadas"
    ].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", recalcularCamposUnidades);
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
  let sumSinInt = 0;
  let sumInterv = 0;
  let sumEjec = 0;
  let sumCulm = 0;
  let sumEntr = 0;
  let sumPorInterv = 0;

  let totalFamilias = 0;
  let totalPersonas = 0;
  let familiasEntregadas = 0;
  let personasEntregadas = 0;

  for (const b of lista) {
    const tipo = String(b.tipo_unidad || "Edificio").toLowerCase();
    if (tipo.includes("casa")) cantCasas += 1;
    else cantEdif += 1;

    const tot = enteroPositivo(b.unidades_total);
    const sinInt = enteroPositivo(b.unidades_sin_intervenir);
    const ejec = enteroPositivo(b.unidades_en_ejecucion);
    const culm = enteroPositivo(b.unidades_culminadas);
    const entr = Math.min(culm, enteroPositivo(b.unidades_entregadas));
    const interv = ejec + culm;
    const porInterv = Math.max(0, tot - sinInt - interv);

    sumTotal += tot;
    sumSinInt += sinInt;
    sumInterv += interv;
    sumEjec += ejec;
    sumCulm += culm;
    sumEntr += entr;
    sumPorInterv += porInterv;

    const fam = enteroPositivo(b.familias);
    const pers = enteroPositivo(b.personas);
    totalFamilias += fam;
    totalPersonas += pers;

    const baseInterv = Math.max(0, tot - sinInt) || tot;
    const ratioEntrega = baseInterv > 0 ? Math.min(1, entr / baseInterv) : 0;
    familiasEntregadas += Math.round(fam * ratioEntrega);
    personasEntregadas += Math.round(pers * ratioEntrega);
  }

  const pendEntregar = Math.max(0, sumCulm - sumEntr);
  const pctEntregadasSobreCulm = sumCulm > 0 ? ((sumEntr / sumCulm) * 100).toFixed(1).replace(".", ",") : "0,0";

  boxUnidades.innerHTML = `
    <div class="kpi-box"><small>Total Viviendas (${cantEdif} Edif / ${cantCasas} Casas)</small><div><strong>${sumTotal.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Sin Intervenir / Por Intervenir</small><div><strong>${sumSinInt.toLocaleString("es-VE")} / ${sumPorInterv.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Intervenidas (En Ejecución)</small><div><strong>${sumInterv.toLocaleString("es-VE")} (${sumEjec.toLocaleString("es-VE")})</strong></div></div>
    <div class="kpi-box" style="border-top-color:#0d9488;"><small>Viviendas Culminadas</small><div><strong style="color:#0d9488;">${sumCulm.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#15803d;"><small>Viviendas Entregadas</small><div><strong style="color:#15803d;">${sumEntr.toLocaleString("es-VE")} (${pctEntregadasSobreCulm}%)</strong></div></div>
    <div class="kpi-box" style="border-top-color:${pendEntregar > 0 ? "#d97706" : "#15803d"};"><small>Culminadas Pend. por Entregar</small><div><strong style="color:${pendEntregar > 0 ? "#b45309" : "#15803d"};">${pendEntregar.toLocaleString("es-VE")}</strong></div></div>
  `;

  boxPoblacion.innerHTML = `
    <div class="kpi-box"><small>Familias Totales (Bloques)</small><div><strong>${totalFamilias.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#15803d;"><small>Familias con Vivienda Entregada (Est.)</small><div><strong style="color:#15803d;">${familiasEntregadas.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Personas Totales (Bloques)</small><div><strong>${totalPersonas.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#15803d;"><small>Personas con Vivienda Entregada (Est.)</small><div><strong style="color:#15803d;">${personasEntregadas.toLocaleString("es-VE")}</strong></div></div>
  `;
}

async function cargarBloquesDeObraActual() {
  const subtitulo = document.getElementById("blqSubtituloObra");
  const tbody = document.getElementById("blqTablaListado");
  const form = document.getElementById("formBloqueObra");
  const avisoLect = document.getElementById("blqAvisoSoloLectura");
  if (!subtitulo || !tbody || !window.FVR_APP) return;

  const { obraActual } = window.FVR_APP.obtenerEstado();
  const auth = obtenerAuth();

  if (!obraActual) {
    subtitulo.textContent = "No hay ninguna obra seleccionada";
    tbody.innerHTML = `<tr><td colspan="12">Selecciona primero una obra en el menú superior.</td></tr>`;
    pintarResumenEntregasObra([]);
    form?.classList.add("oculto");
    return;
  }

  const puedeEditar = puedeEditarBloquesEnObra(auth, obraActual);
  const puedeBorrar = puedeEliminarBloquesEnObra(auth, obraActual);
  form?.classList.toggle("oculto", !puedeEditar);
  if (avisoLect) {
    avisoLect.classList.toggle("oculto", puedeEditar);
    avisoLect.textContent = `Modo consulta de Bloques y Viviendas (${auth.rolEfectivo}). La carga y edición está habilitada para el Director Estadal de ${obraActual.ubicacion?.estado || "esta entidad"}, la Gerencia Inspectora asignada y Super Admin.`;
  }

  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  tbody.innerHTML = `<tr><td colspan="12">Cargando edificaciones y contador de viviendas...</td></tr>`;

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
    tbody.innerHTML = `<tr><td colspan="12">Esta obra aún no tiene edificios ni casas cargados.</td></tr>`;
    return;
  }

  tbody.innerHTML = bloquesActualesObra
    .map((b) => {
      const etq = claseEtiqueta(b.etiqueta_habitabilidad);
      const tipo = escaparHtml(b.tipo_unidad || "Edificio");
      const cert = String(b.numero_certificado || "").trim();
      const tot = enteroPositivo(b.unidades_total);
      const sinInt = enteroPositivo(b.unidades_sin_intervenir);
      const ejec = enteroPositivo(b.unidades_en_ejecucion);
      const culm = enteroPositivo(b.unidades_culminadas);
      const entr = Math.min(culm, enteroPositivo(b.unidades_entregadas));
      const pendEnt = Math.max(0, culm - entr);
      const porInterv = Math.max(0, tot - sinInt - (ejec + culm));
      const fam = enteroPositivo(b.familias);
      const pers = enteroPositivo(b.personas);

      return `
        <tr>
          <td>
            <small style="color:var(--texto-suave); display:block;">${tipo}${b.sector_informe ? " · " + escaparHtml(b.sector_informe) : ""}</small>
            <strong>${escaparHtml(b.bloque)}</strong>
            ${cert ? `<small style="display:block; color:var(--primario); font-weight:600;">Cert: ${escaparHtml(cert)}</small>` : ""}
          </td>
          <td><span class="badge badge-${escaparHtml(etq)}">${escaparHtml(b.etiqueta_habitabilidad || etq)}</span></td>
          <td><strong>${tot}</strong></td>
          <td>${sinInt}</td>
          <td>${porInterv}</td>
          <td>${ejec}</td>
          <td><strong style="color:#0d9488;">${culm}</strong></td>
          <td><strong style="color:#15803d;">${entr}</strong></td>
          <td><strong style="color:${pendEnt > 0 ? "#b45309" : "#15803d"};">${pendEnt}</strong></td>
          <td style="white-space:nowrap;">${fam} / ${pers}</td>
          <td>${escaparHtml(b.avance_fisico_bloque || "—")}</td>
          <td style="white-space:nowrap;">
            ${puedeEditar ? `<button type="button" class="secundario btn-editar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.78rem;">Editar</button>` : `<small style="color:var(--texto-suave);">Solo lectura</small>`}
            ${puedeBorrar ? `<button type="button" class="secundario btn-borrar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.78rem; color:#dc2626; margin-left:4px;">Borrar</button>` : ""}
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
      document.getElementById("blqFechaEntrega").value = item.fecha_ultima_entrega ? String(item.fecha_ultima_entrega).slice(0, 10) : "";

      document.getElementById("blqUnidadesTotal").value = enteroPositivo(item.unidades_total);
      document.getElementById("blqUnidadesSinIntervenir").value = enteroPositivo(item.unidades_sin_intervenir);
      document.getElementById("blqUnidadesEjecucion").value = enteroPositivo(item.unidades_en_ejecucion);
      document.getElementById("blqUnidadesCulminadas").value = enteroPositivo(item.unidades_culminadas);
      document.getElementById("blqUnidadesEntregadas").value = enteroPositivo(item.unidades_entregadas);
      recalcularCamposUnidades();

      document.getElementById("blqFamilias").value = enteroPositivo(item.familias);
      document.getElementById("blqPersonas").value = enteroPositivo(item.personas);
      document.getElementById("blqSector").value = item.sector_informe || "";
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
      if (!confirm("¿Seguro que deseas eliminar este registro de edificación/viviendas?")) return;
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
  const auth = obtenerAuth();
  if (!obraActual || !puedeEditarBloquesEnObra(auth, obraActual)) {
    alert("No tienes permisos para modificar bloques en esta obra.");
    return;
  }

  const total = enteroPositivo(document.getElementById("blqUnidadesTotal").value);
  const sinInterv = enteroPositivo(document.getElementById("blqUnidadesSinIntervenir").value);
  const enEjec = enteroPositivo(document.getElementById("blqUnidadesEjecucion").value);
  const culm = enteroPositivo(document.getElementById("blqUnidadesCulminadas").value);
  const entr = enteroPositivo(document.getElementById("blqUnidadesEntregadas").value);

  if (entr > culm) {
    alert(`Las viviendas Entregadas (${entr}) no pueden ser mayores a las Culminadas (${culm}).`);
    document.getElementById("blqUnidadesEntregadas")?.focus();
    return;
  }

  const interv = enEjec + culm;
  const porInterv = Math.max(0, total - sinInterv - interv);

  const payload = {
    id_obra: Number(obraActual.id),
    tipo_unidad: document.getElementById("blqTipoUnidad").value,
    bloque: document.getElementById("blqNombre").value.trim(),
    etiqueta_habitabilidad: document.getElementById("blqEtiqueta").value,
    numero_certificado: document.getElementById("blqCertificado").value.trim() || null,
    avance_fisico_bloque: document.getElementById("blqAvance").value.trim() || null,
    fecha_ultima_entrega: document.getElementById("blqFechaEntrega").value || null,
    unidades_total: total,
    unidades_sin_intervenir: sinInterv,
    unidades_en_ejecucion: enEjec,
    unidades_culminadas: culm,
    unidades_entregadas: entr,
    unidades_intervenidas: interv,
    unidades_por_intervenir: porInterv,
    familias: enteroPositivo(document.getElementById("blqFamilias").value),
    personas: enteroPositivo(document.getElementById("blqPersonas").value),
    sector_informe: document.getElementById("blqSector").value.trim() || null,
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

inyectarEstilosBloques();
crearInterfazBloques();

window.addEventListener("fvr:obra-seleccionada", () => {
  pintarTiraViviendasEnFicha();
  const seccion = document.getElementById("panelGestionBloques");
  if (seccion && !seccion.classList.contains("oculto")) {
    limpiarFormularioBloque();
    cargarBloquesDeObraActual();
  }
});

window.addEventListener("fvr:auth-cambio", () => {
  pintarTiraViviendasEnFicha();
  const seccion = document.getElementById("panelGestionBloques");
  if (seccion && !seccion.classList.contains("oculto")) {
    cargarBloquesDeObraActual();
  }
});
