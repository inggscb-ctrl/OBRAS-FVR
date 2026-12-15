// mod-bloques.js — Edificios/Torres/Bloques (Aptos + Módulos) y Casas, Certificados CPH/FVR, Botón Mapa y Viviendas Culminadas vs. Entregadas
import { supabase, calcularEmisorEtiqueta } from "./supabase-api.js";

const ETIQUETAS_PERMITIDAS = new Set(["ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS", "NEGRO"]);

let bloqueEditandoId = null;
let bloquesActualesObra = [];
let pickerBloque = null;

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

function textoEmisorBloque(color) {
  const c = String(color || "").toUpperCase().trim();
  if (!c) return "Selecciona una etiqueta de habitabilidad para ver su emisor correspondiente.";
  if (c === "BLANCA") return "Emisor: Fundación Venezuela Renace (Certificado de Habitabilidad — Viviendas Intervenidas)";
  if (["ROJO", "AMARILLO", "VERDE"].includes(c)) return "Emisor: Comisión Presidencial de Habitabilidad (CPH)";
  return "Sin etiqueta — Pendiente evaluación por la Comisión Presidencial de Habitabilidad";
}

function puedeEditarBloquesEnObra(auth, obra) {
  if (!obra) return false;
  if (window.FVR_PERMISOS?.puede && !window.FVR_PERMISOS.puede("bloques")) return false;
  const rol = auth.rolEfectivo;
  if (["SUPER_ADMIN", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR"].includes(rol)) return true;
  return Boolean(window.FVR_PERMISOS?.tieneOverride?.("bloques"));
}

function puedeEliminarBloquesEnObra(auth, obra) {
  if (!obra) return false;
  return ["SUPER_ADMIN", "DIRECTOR_GENERAL", "INGENIERO_SUPERVISOR"].includes(auth.rolEfectivo);
}

// Sincroniza automáticamente la sumatoria exacta de edificios/casas hacia la tabla obras para coincidir 100% con la Ficha
async function sincronizarSumatoriaBloquesEnObra(obraId) {
  const { data: blqs, error } = await supabase
    .from("seguimiento_edificaciones_bloques")
    .select("tipo_unidad, n_modulos, unidades_total, familias, personas")
    .eq("id_obra", Number(obraId));
  if (error || !Array.isArray(blqs) || blqs.length === 0) return;

  let nEdif = 0;
  let nMod = 0;
  let nAptos = 0;
  let nCasas = 0;
  let nFam = 0;
  let nPers = 0;
  for (const b of blqs) {
    const esCasa = String(b.tipo_unidad || "Edificio").toLowerCase().includes("casa");
    const tot = enteroPositivo(b.unidades_total);
    if (esCasa) nCasas += tot;
    else {
      nEdif += 1;
      nAptos += tot;
    }
    nMod += enteroPositivo(b.n_modulos);
    nFam += enteroPositivo(b.familias);
    nPers += enteroPositivo(b.personas);
  }
  const cambios = {
    n_edificios: nEdif,
    n_modulos: nMod,
    n_apartamentos: nAptos,
    n_casas: nCasas
  };
  if (nFam > 0) cambios.familias_beneficiadas = nFam;
  if (nPers > 0) cambios.habitantes_beneficiados = nPers;
  await supabase.from("obras").update(cambios).eq("id", Number(obraId));
}

function claseEtiqueta(texto) {
  const up = String(texto || "").toUpperCase();
  if (up.includes("ROJ")) return "ROJO";
  if (up.includes("AMARILL")) return "AMARILLO";
  if (up.includes("VERD")) return "VERDE";
  if (up.includes("BLANC")) return "BLANCA";
  if (up.includes("NEGR")) return "NEGRO";
  if (up.includes("GRIS") || !up || up === "NEUTRO") return "GRIS";
  return ETIQUETAS_PERMITIDAS.has(up) ? up : "GRIS";
}

function enteroPositivo(valor) {
  const n = parseInt(valor, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function coordOpcional(valor) {
  if (valor === "" || valor === null || valor === undefined) return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

function inyectarEstilosBloques() {
  if (document.getElementById("estilosModBloquesV5")) return;
  const style = document.createElement("style");
  style.id = "estilosModBloquesV5";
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

function actualizarEtiquetasTipoUnidad() {
  const tipo = String(document.getElementById("blqTipoUnidad")?.value || "").toLowerCase();
  const esCasa = tipo.includes("casa");
  const wrapMod = document.getElementById("wrapBlqModulos");
  const lblTot = document.getElementById("lblBlqUnidadesTotal");
  const titCont = document.getElementById("titBlqContadorViv");

  if (wrapMod) wrapMod.classList.toggle("oculto", esCasa);
  if (lblTot) {
    lblTot.textContent = !tipo ? "Total Viviendas (Aptos / Casas)" : esCasa ? "Total Casas" : "Total Apartamentos";
  }
  if (titCont) {
    titCont.textContent = !tipo
      ? "Contador de Viviendas de esta Estructura"
      : esCasa
      ? "Contador de Casas a Intervenir (Viviendas)"
      : "Contador de Apartamentos de este Edificio / Torre / Bloque (Viviendas)";
  }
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
      <small>Viviendas (Aptos + Casas)</small>
      <strong>${v.totalBloques.toLocaleString("es-VE")}</strong>
      <span style="display:block; font-size:0.7rem; color:var(--texto-suave);">Aptos: ${v.aptosEnBloques} · Casas: ${v.casasEnBloques}</span>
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

function inicializarPickerBloque(lat = null, lng = null) {
  const obra = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!window.FVR_MAP_PICKER) return;
  if (!pickerBloque) {
    pickerBloque = window.FVR_MAP_PICKER({
      mapElId: "mapaPickerBloque",
      latInputId: "blqLat",
      lngInputId: "blqLng",
      limpiarBtnId: "btnLimpiarGpsBloque"
    });
  }
  const latRef = lat !== null && lat !== "" ? lat : (obra?.ubicacion?.latExacta ?? null);
  const lngRef = lng !== null && lng !== "" ? lng : (obra?.ubicacion?.lngExacta ?? null);
  pickerBloque.inicializar(latRef, lngRef, obra?.ubicacion?.estado || "CARACAS");
  if (lat === null || lat === "") {
    pickerBloque.actualizarPin(NaN, NaN, false);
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
    btn.textContent = "Edificios / Casas";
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
    document.getElementById("btnToggleBloques").textContent = "Edificios / Casas";
  }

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
            <h3 style="margin:0;">Edificios / Torres / Bloques (Apartamentos y Módulos) y Casas — Viviendas</h3>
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
              <label for="blqTipoUnidad">Tipo de Estructura *</label>
              <select id="blqTipoUnidad" required style="width:100%;">
                <option value="">— Selecciona tipo de estructura —</option>
                <option value="Edificio">Edificio / Torre / Bloque (Apartamentos)</option>
                <option value="Casa">Casa Individual</option>
                <option value="Grupo de Casas">Grupo de Casas / Manzana / Terraza</option>
              </select>
            </div>
            <div>
              <label for="blqNombre">Nombre (Edificio / Torre / Bloque / Casa) *</label>
              <input id="blqNombre" type="text" required placeholder="Ej. Torre 1, Bloque 03 o Casa 01" style="width:100%;" />
            </div>
            <div>
              <label for="blqEtiqueta">Etiqueta de Habitabilidad *</label>
              <select id="blqEtiqueta" required style="width:100%;">
                <option value="">— Selecciona etiqueta de habitabilidad —</option>
                <option value="GRIS">GRIS — Sin etiqueta (Pendiente evaluación CPH)</option>
                <option value="ROJO">ROJA — Crítico / Daño severo (CPH)</option>
                <option value="AMARILLO">AMARILLA — Alerta / Daño moderado (CPH)</option>
                <option value="VERDE">VERDE — Habitable / Daño leve (CPH)</option>
                <option value="BLANCA">BLANCA — Certificado de Habitabilidad FVR (Culminada y entregada)</option>
              </select>
            </div>
            <div>
              <label for="blqCertificado">N° de Certificado de Etiqueta (actualiza color y mapa)</label>
              <input id="blqCertificado" type="text" placeholder="Ej. CPH-2026-014 o FVR-HAB-009" style="width:100%;" />
              <small id="blqEmisorHint" style="display:block; margin-top:3px; color:var(--texto-suave);">${textoEmisorBloque("")}</small>
            </div>
            <div id="wrapBlqModulos">
              <label for="blqModulos">Cantidad de Módulos del Edificio (opcional)</label>
              <input id="blqModulos" type="number" min="0" value="0" placeholder="Ej. 2" style="width:100%;" />
            </div>
            <div>
              <label for="blqAvance">% Avance Físico de este Edificio / Casa</label>
              <input id="blqAvance" type="text" placeholder="Ej. 45,00%" style="width:100%;" />
            </div>
            <div>
              <label for="blqFechaEntrega">Fecha Última Entrega de Viviendas (opcional)</label>
              <input id="blqFechaEntrega" type="date" style="width:100%;" />
            </div>
            <div>
              <label for="blqSector">Sector / Zona Interna</label>
              <input id="blqSector" type="text" placeholder="Ej. Sector A / Zona Casas" style="width:100%;" />
            </div>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <strong id="titBlqContadorViv" style="font-size:0.9rem;">Contador de Apartamentos de este Edificio / Torre / Bloque (Viviendas)</strong>
            <div class="kpis-fila" style="margin-top:8px;">
              <div>
                <label id="lblBlqUnidadesTotal" for="blqUnidadesTotal">Total Apartamentos</label>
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
                <label for="blqUnidadesEntregadas" style="color:#15803d;">Entregadas (Actas/Llaves)</label>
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
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong style="font-size:0.9rem;">Ubicación Exacta de este Edificio o Casa en Mapa</strong>
              <button type="button" id="btnToggleMapaBloque" class="secundario" style="border-color:#0d9488; color:#0d9488;">
                Agregar / Seleccionar Ubicación en Mapa
              </button>
            </div>
            <div class="grid-2" style="margin-top:6px;">
              <div>
                <label for="blqLat">Latitud GPS</label>
                <input id="blqLat" type="number" step="any" placeholder="Ej. 10.5945" style="width:100%;" />
              </div>
              <div>
                <label for="blqLng">Longitud GPS</label>
                <input id="blqLng" type="number" step="any" placeholder="Ej. -66.9520" style="width:100%;" />
              </div>
            </div>
            <div id="wrapMapaBloque" class="oculto" style="margin-top:8px;">
              <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <button type="button" id="btnGpsBloque" class="secundario">Capturar GPS actual</button>
                <button type="button" id="btnLimpiarGpsBloque" class="secundario">Limpiar punto</button>
                <small id="txtGpsBloque" style="color:var(--texto-suave);">Haz clic en el mapa para ubicar este edificio o casa.</small>
              </div>
              <div id="mapaPickerBloque" class="mapa-picker-fvr"></div>
            </div>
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
              <div style="grid-column: 1 / -1;">
                <label for="blqClasificacion">Clasificación Detallada</label>
                <input id="blqClasificacion" type="text" placeholder="Ej. Daño leve, habitable / Pendiente inspección CPH" style="width:100%;" />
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
                <th>Edificio / Casa · Mód.</th>
                <th>Etiqueta / Emisor</th>
                <th>Viviendas</th>
                <th>Sin Int.</th>
                <th>Por Int.</th>
                <th>En Ejec.</th>
                <th>Culm.</th>
                <th>Entreg.</th>
                <th>Pend. Entr.</th>
                <th>GPS</th>
                <th>Avance</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="blqTablaListado">
              <tr><td colspan="12">Abre este panel con una obra seleccionada para ver sus edificios y casas.</td></tr>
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

    document.getElementById("btnCancelarEdicionBloque").addEventListener("click", () => limpiarFormularioBloque());
    document.getElementById("blqTipoUnidad").addEventListener("change", actualizarEtiquetasTipoUnidad);
    document.getElementById("blqEtiqueta").addEventListener("change", (ev) => {
      const hint = document.getElementById("blqEmisorHint");
      if (hint) hint.textContent = textoEmisorBloque(ev.target.value);
    });

    document.getElementById("btnToggleMapaBloque").addEventListener("click", () => {
      const wrap = document.getElementById("wrapMapaBloque");
      if (!wrap) return;
      wrap.classList.toggle("oculto");
      if (!wrap.classList.contains("oculto")) {
        inicializarPickerBloque(
          document.getElementById("blqLat")?.value || null,
          document.getElementById("blqLng")?.value || null
        );
      }
    });

    document.getElementById("btnGpsBloque").addEventListener("click", () => {
      const txt = document.getElementById("txtGpsBloque");
      if (!navigator.geolocation) {
        if (txt) txt.textContent = "GPS no disponible en este navegador.";
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          document.getElementById("blqLat").value = pos.coords.latitude.toFixed(6);
          document.getElementById("blqLng").value = pos.coords.longitude.toFixed(6);
          if (txt) txt.textContent = `GPS capturado: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
          pickerBloque?.actualizarPin(pos.coords.latitude, pos.coords.longitude, true, 17);
        },
        () => {
          if (txt) txt.textContent = "No se pudo obtener ubicación GPS.";
        }
      );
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
    actualizarEtiquetasTipoUnidad();
  }
}

function limpiarFormularioBloque() {
  bloqueEditandoId = null;
  document.getElementById("formBloqueObra")?.reset();
  const selTipo = document.getElementById("blqTipoUnidad");
  if (selTipo) selTipo.value = "";
  const selEtq = document.getElementById("blqEtiqueta");
  if (selEtq) selEtq.value = "";
  const hint = document.getElementById("blqEmisorHint");
  if (hint) hint.textContent = textoEmisorBloque("");
  document.getElementById("wrapMapaBloque")?.classList.add("oculto");
  actualizarEtiquetasTipoUnidad();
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
  let cantCasasReg = 0;
  let sumModulos = 0;
  let sumAptos = 0;
  let sumCasasViv = 0;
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
    const tot = enteroPositivo(b.unidades_total);
    if (tipo.includes("casa")) {
      cantCasasReg += 1;
      sumCasasViv += tot;
    } else {
      cantEdif += 1;
      sumAptos += tot;
    }

    sumModulos += enteroPositivo(b.n_modulos);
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
  const modTxt = sumModulos > 0 ? ` · ${sumModulos} Mód.` : "";

  boxUnidades.innerHTML = `
    <div class="kpi-box"><small>Viviendas (Aptos + Casas)</small><div><strong>${sumTotal.toLocaleString("es-VE")}</strong><small style="text-transform:none;">${sumAptos} Aptos + ${sumCasasViv} Casas (${cantEdif} Edif.${modTxt} / ${cantCasasReg} Reg. Casas)</small></div></div>
    <div class="kpi-box"><small>Sin Intervenir / Por Intervenir</small><div><strong>${sumSinInt.toLocaleString("es-VE")} / ${sumPorInterv.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Intervenidas (En Ejecución)</small><div><strong>${sumInterv.toLocaleString("es-VE")} (${sumEjec.toLocaleString("es-VE")})</strong></div></div>
    <div class="kpi-box" style="border-top-color:#0d9488;"><small>Viviendas Culminadas</small><div><strong style="color:#0d9488;">${sumCulm.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#15803d;"><small>Viviendas Entregadas</small><div><strong style="color:#15803d;">${sumEntr.toLocaleString("es-VE")} (${pctEntregadasSobreCulm}%)</strong></div></div>
    <div class="kpi-box" style="border-top-color:${pendEntregar > 0 ? "#d97706" : "#15803d"};"><small>Culminadas Pend. Entregar</small><div><strong style="color:${pendEntregar > 0 ? "#b45309" : "#15803d"};">${pendEntregar.toLocaleString("es-VE")}</strong></div></div>
  `;

  boxPoblacion.innerHTML = `
    <div class="kpi-box"><small>Familias Totales (Edif./Casas)</small><div><strong>${totalFamilias.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box" style="border-top-color:#15803d;"><small>Familias con Vivienda Entregada (Est.)</small><div><strong style="color:#15803d;">${familiasEntregadas.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Personas Totales (Edif./Casas)</small><div><strong>${totalPersonas.toLocaleString("es-VE")}</strong></div></div>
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
    bloquesActualesObra = [];
    subtitulo.textContent = "Selecciona primero una obra en el menú superior.";
    tbody.innerHTML = `<tr><td colspan="12">Selecciona primero una obra en el menú superior para consultar o registrar edificios y casas.</td></tr>`;
    const boxU = document.getElementById("blqResumenObra");
    const boxP = document.getElementById("blqResumenPoblacion");
    if (boxU) boxU.innerHTML = "";
    if (boxP) boxP.innerHTML = "";
    form?.classList.add("oculto");
    avisoLect?.classList.add("oculto");
    return;
  }

  const puedeEditar = puedeEditarBloquesEnObra(auth, obraActual);
  const puedeBorrar = puedeEliminarBloquesEnObra(auth, obraActual);
  form?.classList.toggle("oculto", !puedeEditar);
  if (avisoLect) {
    avisoLect.classList.toggle("oculto", puedeEditar);
    avisoLect.textContent = `Modo consulta de Edificios y Casas (${auth.rolEfectivo}). La carga de edificios, módulos, apartamentos, casas, etiquetas y coordenadas está habilitada para el Ingeniero Supervisor, Director General y Super Admin.`;
  }

  const btnMapBlq = document.getElementById("btnToggleMapaBloque");
  if (btnMapBlq) {
    btnMapBlq.textContent = auth.rolEfectivo === "INGENIERO_SUPERVISOR"
      ? "Agregar / Seleccionar Ubicación en Mapa (Obligatorio)"
      : "Agregar / Seleccionar Ubicación en Mapa (Opcional)";
  }

  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  tbody.innerHTML = `<tr><td colspan="12">Cargando edificios, casas y contador de viviendas...</td></tr>`;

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
      const emisor = etq === "BLANCA" ? "FVR" : etq === "GRIS" ? "Pend. CPH" : "CPH";
      const nMod = enteroPositivo(b.n_modulos);
      const tot = enteroPositivo(b.unidades_total);
      const sinInt = enteroPositivo(b.unidades_sin_intervenir);
      const ejec = enteroPositivo(b.unidades_en_ejecucion);
      const culm = enteroPositivo(b.unidades_culminadas);
      const entr = Math.min(culm, enteroPositivo(b.unidades_entregadas));
      const pendEnt = Math.max(0, culm - entr);
      const porInterv = Math.max(0, tot - sinInt - (ejec + culm));
      const bLat = coordOpcional(b.latitud);
      const bLng = coordOpcional(b.longitud);
      const gpsTxt = bLat !== null && bLng !== null ? `${bLat.toFixed(4)}, ${bLng.toFixed(4)}` : "—";

      return `
        <tr>
          <td>
            <small style="color:var(--texto-suave); display:block;">${tipo}${nMod > 0 ? ` · ${nMod} mód.` : ""}${b.sector_informe ? " · " + escaparHtml(b.sector_informe) : ""}</small>
            <strong>${escaparHtml(b.bloque)}</strong>
            ${cert ? `<small style="display:block; color:var(--primario); font-weight:600;">Cert: ${escaparHtml(cert)}</small>` : ""}
          </td>
          <td>
            <span class="badge badge-${escaparHtml(etq)}">${escaparHtml(etq)} (${emisor})</span>
          </td>
          <td><strong>${tot}</strong></td>
          <td>${sinInt}</td>
          <td>${porInterv}</td>
          <td>${ejec}</td>
          <td><strong style="color:#0d9488;">${culm}</strong></td>
          <td><strong style="color:#15803d;">${entr}</strong></td>
          <td><strong style="color:${pendEnt > 0 ? "#b45309" : "#15803d"};">${pendEnt}</strong></td>
          <td style="font-size:0.75rem; white-space:nowrap;">${escaparHtml(gpsTxt)}</td>
          <td>${escaparHtml(b.avance_fisico_bloque || "—")}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn-ficha-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.75rem; background:#0f2c59;" title="Generar Ficha Maestra 16:9 de este edificio/casa">Ficha</button>
            <button type="button" class="secundario btn-frentes-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.75rem; margin-left:3px; border-color:#15803d; color:#15803d;" title="Actualizar avance por frentes de trabajo">Frentes</button>
            ${puedeEditar ? `<button type="button" class="secundario btn-editar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.75rem; margin-left:3px;">Editar</button>` : ""}
            ${puedeBorrar ? `<button type="button" class="secundario btn-borrar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 8px; font-size:0.75rem; color:#dc2626; margin-left:3px;">Borrar</button>` : ""}
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-ficha-blq").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      window.FVR_FICHA_MAESTRA?.abrirFichaDeBloque?.(id);
    });
  });

  tbody.querySelectorAll(".btn-frentes-blq").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      window.FVR_FICHA_MAESTRA?.abrirCargadorDeBloque?.(id);
    });
  });

  tbody.querySelectorAll(".btn-editar-blq").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = bloquesActualesObra.find((x) => Number(x.id) === id);
      if (!item) return;

      bloqueEditandoId = id;
      document.getElementById("blqTipoUnidad").value = item.tipo_unidad || "Edificio";
      actualizarEtiquetasTipoUnidad();
      document.getElementById("blqNombre").value = item.bloque || "";
      const clsEtq = claseEtiqueta(item.etiqueta_habitabilidad);
      document.getElementById("blqEtiqueta").value = clsEtq;
      document.getElementById("blqCertificado").value = item.numero_certificado || "";
      document.getElementById("blqEmisorHint").textContent = textoEmisorBloque(clsEtq);
      document.getElementById("blqModulos").value = enteroPositivo(item.n_modulos);
      document.getElementById("blqAvance").value = item.avance_fisico_bloque || "";
      document.getElementById("blqFechaEntrega").value = item.fecha_ultima_entrega ? String(item.fecha_ultima_entrega).slice(0, 10) : "";

      document.getElementById("blqUnidadesTotal").value = enteroPositivo(item.unidades_total);
      document.getElementById("blqUnidadesSinIntervenir").value = enteroPositivo(item.unidades_sin_intervenir);
      document.getElementById("blqUnidadesEjecucion").value = enteroPositivo(item.unidades_en_ejecucion);
      document.getElementById("blqUnidadesCulminadas").value = enteroPositivo(item.unidades_culminadas);
      document.getElementById("blqUnidadesEntregadas").value = enteroPositivo(item.unidades_entregadas);
      recalcularCamposUnidades();

      const latV = coordOpcional(item.latitud);
      const lngV = coordOpcional(item.longitud);
      document.getElementById("blqLat").value = latV !== null ? latV : "";
      document.getElementById("blqLng").value = lngV !== null ? lngV : "";
      document.getElementById("wrapMapaBloque")?.classList.add("oculto");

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
      if (!confirm("¿Seguro que deseas eliminar este edificio o casa?")) return;
      const { error: errDel } = await supabase
        .from("seguimiento_edificaciones_bloques")
        .delete()
        .eq("id", id);
      if (errDel) {
        alert("No se pudo eliminar: " + errDel.message);
        return;
      }
      await sincronizarSumatoriaBloquesEnObra(obraActual.id);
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
    alert("No tienes permisos para modificar edificios o casas en esta obra.");
    return;
  }

  const latVal = document.getElementById("blqLat").value.trim();
  const lngVal = document.getElementById("blqLng").value.trim();
  if (auth.rolEfectivo === "INGENIERO_SUPERVISOR" && (!latVal || !lngVal)) {
    alert("Como Ingeniero Supervisor responsable, la ubicación exacta en el mapa es obligatoria para este edificio o casa.");
    document.getElementById("wrapMapaBloque")?.classList.remove("oculto");
    inicializarPickerBloque(null, null);
    return;
  }

  const tipoValCheck = document.getElementById("blqTipoUnidad").value;
  if (!tipoValCheck) {
    alert("Selecciona el tipo de estructura (Edificio, Casa o Grupo de Casas).");
    document.getElementById("blqTipoUnidad")?.focus();
    return;
  }
  const etqVal = document.getElementById("blqEtiqueta").value;
  if (!etqVal) {
    alert("Selecciona la etiqueta de habitabilidad.");
    document.getElementById("blqEtiqueta")?.focus();
    return;
  }
  const certVal = document.getElementById("blqCertificado").value.trim();
  if (certVal && etqVal === "GRIS") {
    alert("Ingresaste un N° de Certificado de Etiqueta. Selecciona el color correspondiente (Roja, Amarilla, Verde o Blanca) para actualizar automáticamente el registro y el mapa.");
    document.getElementById("blqEtiqueta")?.focus();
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

  const tipoUnidad = document.getElementById("blqTipoUnidad").value;
  const esCasa = tipoUnidad.toLowerCase().includes("casa");
  const interv = enEjec + culm;
  const porInterv = Math.max(0, total - sinInterv - interv);

  const payload = {
    id_obra: Number(obraActual.id),
    tipo_unidad: tipoUnidad,
    bloque: document.getElementById("blqNombre").value.trim(),
    etiqueta_habitabilidad: etqVal,
    numero_certificado: certVal || null,
    emisor_etiqueta: calcularEmisorEtiqueta(etqVal, certVal),
    n_modulos: esCasa ? 0 : enteroPositivo(document.getElementById("blqModulos").value),
    avance_fisico_bloque: document.getElementById("blqAvance").value.trim() || null,
    fecha_ultima_entrega: document.getElementById("blqFechaEntrega").value || null,
    unidades_total: total,
    unidades_sin_intervenir: sinInterv,
    unidades_en_ejecucion: enEjec,
    unidades_culminadas: culm,
    unidades_entregadas: entr,
    unidades_intervenidas: interv,
    unidades_por_intervenir: porInterv,
    latitud: coordOpcional(latVal),
    longitud: coordOpcional(lngVal),
    familias: enteroPositivo(document.getElementById("blqFamilias").value),
    personas: enteroPositivo(document.getElementById("blqPersonas").value),
    sector_informe: document.getElementById("blqSector").value.trim() || null,
    clasificacion_detallada: document.getElementById("blqClasificacion").value.trim() || null,
    hallazgos_tecnicos: document.getElementById("blqHallazgos").value.trim() || null
  };

  let errorOp = null;
  let idGuardado = bloqueEditandoId;
  if (bloqueEditandoId !== null) {
    const { error } = await supabase
      .from("seguimiento_edificaciones_bloques")
      .update(payload)
      .eq("id", bloqueEditandoId);
    errorOp = error;
  } else {
    const { data: creado, error } = await supabase
      .from("seguimiento_edificaciones_bloques")
      .insert([payload])
      .select("id")
      .single();
    errorOp = error;
    if (creado?.id) idGuardado = creado.id;
  }

  if (errorOp) {
    alert("Error al guardar: " + errorOp.message);
    return;
  }

  // Si se asignó etiqueta oficial (Roja/Amarilla/Verde/Blanca), marcar automáticamente como atendida cualquier instrucción pendiente
  if (etqVal !== "GRIS" && idGuardado) {
    await supabase
      .from("obras_instrucciones_etiqueta")
      .update({
        estatus: "ATENDIDA",
        etiqueta_asignada: etqVal,
        certificado_asignado: certVal || null,
        atendida_en: new Date().toISOString()
      })
      .eq("bloque_id", Number(idGuardado))
      .eq("estatus", "PENDIENTE");
  }

  await sincronizarSumatoriaBloquesEnObra(obraActual.id);
  alert(bloqueEditandoId !== null ? "Registro actualizado (sumatoria de ficha, etiqueta y mapa sincronizados)." : "Edificio / Casa guardado y sumatoria de ficha sincronizada.");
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
