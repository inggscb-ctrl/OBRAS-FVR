// mod-bloques.js — Edificios/Torres/Bloques (Aptos + Módulos) y Casas, Certificados CPH/FVR, Botón Mapa y Viviendas Culminadas vs. Entregadas
import { supabase, calcularEmisorEtiqueta, esTextoPlaceholderComunitario } from "./supabase-api.js";

const ETIQUETAS_PERMITIDAS = new Set(["ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS", "NEGRO"]);

let bloqueEditandoId = null;
let pasarAlSiguienteDespuesDeGuardar = false;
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
  if (["ROJO", "AMARILLO", "VERDE"].includes(c)) return "Emisor: Comisión Presidencial de Habitabilidad";
  return "Sin etiqueta — Pendiente evaluación por la Comisión Presidencial de Habitabilidad";
}

function puedeEditarBloquesEnObra(auth, obra) {
  if (!obra) return false;
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  if (rol === "SUPER_ADMIN") return true;
  if (rol === "INGENIERO_SUPERVISOR" || rol === "DIRECTOR_GENERAL") {
    return Boolean(window.FVR_APP?.esUsuarioSupervisorDeObra?.(obra, auth));
  }
  return false;
}

function puedeEliminarBloquesEnObra(auth, obra) {
  return puedeEditarBloquesEnObra(auth, obra);
}

// Sincroniza automáticamente la sumatoria exacta de edificios/casas hacia la tabla obras para coincidir 100% con la Ficha
async function sincronizarSumatoriaBloquesEnObra(obraId) {
  const [{ data: blqs, error }, { data: obraRow }] = await Promise.all([
    supabase
      .from("seguimiento_edificaciones_bloques")
      .select("tipo_unidad, n_modulos, unidades_total, familias, personas")
      .eq("id_obra", Number(obraId)),
    supabase
      .from("obras")
      .select("n_edificios, n_apartamentos, n_casas")
      .eq("id", Number(obraId))
      .maybeSingle()
  ]);
  if (error || !Array.isArray(blqs) || blqs.length === 0) return;

  let nEdif = 0;
  let nEdifConUnidades = 0;
  let nMod = 0;
  let nAptos = 0;
  let nCasas = 0;
  let nFam = 0;
  let nPers = 0;
  for (const b of blqs) {
    const esCasa = String(b.tipo_unidad || "Edificio").toLowerCase().includes("casa");
    const tot = enteroPositivo(b.unidades_total);
    if (esCasa) {
      nCasas += tot > 0 ? tot : 1;
    } else {
      nEdif += 1;
      if (tot > 0) nEdifConUnidades += 1;
      nAptos += tot;
    }
    nMod += enteroPositivo(b.n_modulos);
    nFam += enteroPositivo(b.familias);
    nPers += enteroPositivo(b.personas);
  }

  const aptosPrev = enteroPositivo(obraRow?.n_apartamentos);
  const todosEdifsCompletos = nEdif === 0 || nEdifConUnidades === nEdif;
  const cambios = {
    n_edificios: nEdif,
    n_modulos: nMod,
    n_apartamentos: todosEdifsCompletos ? nAptos : Math.max(aptosPrev, nAptos),
    n_casas: nCasas
  };
  if (nFam > 0) cambios.familias_beneficiadas = nFam;
  if (nPers > 0) cambios.habitantes_beneficiados = nPers;
  await supabase.from("obras").update(cambios).eq("id", Number(obraId));
}

function esBloquePendienteDetalle(b) {
  const esCasa = String(b.tipo_unidad || "Edificio").toLowerCase().includes("casa");
  const h = String(b.hallazgos_tecnicos || "").trim();
  if (h === "Pendiente por cargar detalle técnico.") return true;
  if (!esCasa && enteroPositivo(b.unidades_total) === 0) return true;
  return false;
}

async function asegurarItemsDesdeMetas(obraId, { cantEdificios = 0, cantCasas = 0, semaforoObra = "GRIS", comunaBase = "", consejoBase = "", condominioBase = "", fechaInspeccionBase = "" } = {}) {
  const oid = Number(obraId);
  if (!oid) return { ok: false, creados: 0, primerIdCreado: null };

  const targetEdif = Math.min(200, enteroPositivo(cantEdificios));
  const targetCasas = Math.min(200, enteroPositivo(cantCasas));
  if (targetEdif === 0 && targetCasas === 0) {
    return { ok: true, creados: 0, primerIdCreado: null };
  }

  const { data: existentes, error: errQ } = await supabase
    .from("seguimiento_edificaciones_bloques")
    .select("id, tipo_unidad, unidades_total, bloque")
    .eq("id_obra", oid)
    .order("id", { ascending: true });

  if (errQ) return { ok: false, creados: 0, error: errQ.message };

  const lista = existentes || [];
  let existEdif = 0;
  let existCasas = 0;
  for (const b of lista) {
    const tipoLow = String(b.tipo_unidad || "Edificio").toLowerCase();
    if (tipoLow.includes("casa")) {
      existCasas += tipoLow.includes("grupo") ? Math.max(1, enteroPositivo(b.unidades_total)) : 1;
    } else {
      existEdif += 1;
    }
  }

  const faltanEdif = Math.max(0, targetEdif - existEdif);
  const faltanCasas = Math.max(0, targetCasas - existCasas);
  if (faltanEdif === 0 && faltanCasas === 0) {
    return { ok: true, creados: 0, primerIdCreado: null };
  }

  const etqBase = claseEtiqueta(semaforoObra || "GRIS");
  const emisorBase = calcularEmisorEtiqueta(etqBase, "");
  const nuevos = [];

  for (let i = 1; i <= faltanEdif; i++) {
    const nro = existEdif + i;
    nuevos.push({
      id_obra: oid,
      tipo_unidad: "Edificio",
      bloque: `Edificio ${nro}`,
      etiqueta_habitabilidad: etqBase,
      emisor_etiqueta: emisorBase,
      n_modulos: 0,
      unidades_total: 0,
      unidades_sin_intervenir: 0,
      unidades_en_ejecucion: 0,
      unidades_culminadas: 0,
      unidades_entregadas: 0,
      unidades_intervenidas: 0,
      unidades_por_intervenir: 0,
      familias: 0,
      personas: 0,
      familias_en_viviendas: 0,
      comuna: String(comunaBase || "").trim() || null,
      consejo_comunal: String(consejoBase || "").trim() || null,
      condominio: String(condominioBase || "").trim() || null,
      fecha_inspeccion_habitabilidad: String(fechaInspeccionBase || "").trim() || null,
      hallazgos_tecnicos: "Pendiente por cargar detalle técnico."
    });
  }

  for (let j = 1; j <= faltanCasas; j++) {
    const nro = existCasas + j;
    nuevos.push({
      id_obra: oid,
      tipo_unidad: "Casa",
      bloque: `Casa ${nro}`,
      etiqueta_habitabilidad: etqBase,
      emisor_etiqueta: emisorBase,
      n_modulos: 0,
      unidades_total: 1,
      unidades_sin_intervenir: 0,
      unidades_en_ejecucion: 0,
      unidades_culminadas: 0,
      unidades_entregadas: 0,
      unidades_intervenidas: 0,
      unidades_por_intervenir: 1,
      familias: 1,
      personas: 0,
      familias_en_viviendas: 0,
      comuna: String(comunaBase || "").trim() || null,
      consejo_comunal: String(consejoBase || "").trim() || null,
      condominio: String(condominioBase || "").trim() || null,
      fecha_inspeccion_habitabilidad: String(fechaInspeccionBase || "").trim() || null,
      hallazgos_tecnicos: "Pendiente por cargar detalle técnico."
    });
  }

  const { data: insertados, error: errIns } = await supabase
    .from("seguimiento_edificaciones_bloques")
    .insert(nuevos)
    .select("id");

  if (errIns) {
    return { ok: false, creados: 0, error: errIns.message };
  }

  return {
    ok: true,
    creados: (insertados || nuevos).length,
    primerIdCreado: insertados?.[0]?.id ?? null
  };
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
    .blq-items-bar {
      margin-top: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--borde, #cbd5e1);
      background: var(--superficie, #ffffff);
    }
    .blq-items-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .blq-item-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 999px;
      border: 1.5px solid var(--borde, #cbd5e1);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.76rem;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.12s ease;
    }
    .blq-item-chip:hover {
      border-color: #0d9488;
      transform: translateY(-1px);
    }
    .blq-item-chip.activo {
      background: #0d9488 !important;
      color: #ffffff !important;
      border-color: #0d9488 !important;
      box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.22);
    }
    .blq-item-chip.pendiente {
      border-style: dashed;
      border-color: #d97706;
      background: #fffbeb;
      color: #92400e;
    }
    .blq-item-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      display: inline-block;
      border: 1px solid rgba(15, 23, 42, 0.35);
      flex-shrink: 0;
    }
    .blq-edit-banner {
      margin-bottom: 10px;
      padding: 8px 12px;
      border-radius: 8px;
      background: #ccfbf1;
      border: 1px solid #0d9488;
      color: #115e59;
      font-size: 0.82rem;
      font-weight: 700;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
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
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!contenedor) return;

  document.getElementById("btnToggleBloques")?.remove();

  const ejImpacto = document.getElementById("ejSeccionImpacto");
  if (ejImpacto && !document.getElementById("ejTiraViviendasEntregas")) {
    const divV = document.createElement("div");
    divV.id = "ejTiraViviendasEntregas";
    divV.className = "tira-viviendas-ficha oculto";
    ejImpacto.insertAdjacentElement("beforebegin", divV);
  }

  const slotIntegrado = document.getElementById("slotModBloques");
  const destinoMontaje = slotIntegrado || contenedor;

  if (!document.getElementById("panelGestionBloques")) {
    const sec = document.createElement(slotIntegrado ? "div" : "section");
    sec.id = "panelGestionBloques";
    sec.className = slotIntegrado ? "" : "contenedor oculto";
    sec.innerHTML = `
      <div class="${slotIntegrado ? "" : "card"}" style="${slotIntegrado ? "" : "border-top: 5px solid #0d9488;"}">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h4 style="margin:0; font-size:0.98rem; color:var(--primario);">Edificios / Torres / Bloques y Casas — Detalle Poblacional, Resguardo y Comunitario</h4>
            <small id="blqSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" id="btnBlqIrArmarEntrega" style="background:#0f2c59; padding:5px 11px; font-size:0.77rem;">Armar Ficha de Entrega Presidencial →</button>
            ${slotIntegrado ? "" : `<button type="button" id="btnCerrarBloques" class="secundario">Cerrar</button>`}
          </div>
        </div>

        <div id="blqResumenObra" class="kpis-fila" style="margin-top:12px;"></div>
        <div id="blqResumenPoblacion" class="kpis-fila" style="margin-top:8px;"></div>

        <div id="blqAvisoSoloLectura" class="oculto" style="margin-top:12px; padding:10px 12px; border-radius:8px; background:#fef9c3; border:1px solid #fde047; color:#854d0e; font-size:0.82rem;"></div>

        <div id="blqAvisoFaltantesMetas" class="oculto" style="margin-top:12px; padding:10px 14px; border-radius:9px; background:#eff6ff; border:1.5px solid #2563eb; color:#1e3a8a; font-size:0.82rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;"></div>

        <div id="blqBarraItemsRapidos" class="blq-items-bar oculto"></div>

        <form id="formBloqueObra" style="margin-top:14px; padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
          <div id="blqEditandoBanner" class="blq-edit-banner oculto"></div>
          <strong style="display:block; font-size:0.9rem; color:var(--primario); margin-bottom:8px;">1. Identificación, Etiqueta de Habitabilidad e Inspección</strong>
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
                <option value="GRIS">GRIS — Sin etiqueta (Pendiente evaluación)</option>
                <option value="ROJO">ROJA — Crítico / Daño severo</option>
                <option value="AMARILLO">AMARILLA — Alerta / Daño moderado</option>
                <option value="VERDE">VERDE — Habitable / Daño leve</option>
                <option value="BLANCA">BLANCA — Certificado de Habitabilidad FVR (Culminada y entregada)</option>
              </select>
            </div>
            <div>
              <label for="blqCertificado">N° de Certificado de Etiqueta</label>
              <input id="blqCertificado" type="text" placeholder="Ej. HAB-2026-014 o FVR-HAB-009" style="width:100%;" />
              <small id="blqEmisorHint" style="display:block; margin-top:3px; color:var(--texto-suave);">${textoEmisorBloque("")}</small>
            </div>
            <div>
              <label for="blqFechaInspeccion">Fecha de Inspección de Habitabilidad <span id="blqFechaInspReq" style="color:#dc2626; display:none;">*</span></label>
              <input id="blqFechaInspeccion" type="date" style="width:100%;" />
              <small style="display:block; margin-top:3px; color:var(--texto-suave);">Obligatoria al registrar un N° de Certificado.</small>
            </div>
            <div id="wrapBlqModulos">
              <label for="blqModulos">Cantidad de Módulos del Edificio (opcional)</label>
              <input id="blqModulos" type="number" min="0" value="0" placeholder="Ej. 2" style="width:100%;" />
            </div>
            <div>
              <label for="blqSector">Sector / Zona Interna</label>
              <input id="blqSector" type="text" placeholder="Ej. Guaracarumbo / Sector A" style="width:100%;" />
            </div>
            <div>
              <label for="blqFechaEntrega">Fecha Última Entrega de Viviendas (opcional)</label>
              <input id="blqFechaEntrega" type="date" style="width:100%;" />
            </div>
            <div class="oculto">
              <label for="blqAvance">% Avance Físico de este Edificio / Casa</label>
              <input id="blqAvance" type="text" placeholder="Ej. 45,00%" style="width:100%;" />
            </div>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <strong id="titBlqContadorViv" style="font-size:0.9rem; color:var(--primario);">2. Contador de Apartamentos de este Edificio / Torre / Bloque (Viviendas)</strong>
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
            <strong style="font-size:0.9rem; color:var(--primario);">3. Población Beneficiada y Situación de Resguardo (Alimenta Ficha de Entrega)</strong>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="blqFamilias"><strong>Total Familias *</strong></label>
                <input id="blqFamilias" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqPersonas">Total Personas / Habitantes (opcional)</label>
                <input id="blqPersonas" type="number" min="0" value="0" style="width:100%;" />
              </div>
            </div>
            <div class="kpis-fila" style="margin-top:8px;">
              <div>
                <label for="blqFamCarpas"><strong>Familias en Carpas</strong></label>
                <input id="blqFamCarpas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqPersCarpas">Personas en Carpas (opc.)</label>
                <input id="blqPersCarpas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqFamRefugio"><strong>Familias en Refugio Solidario</strong></label>
                <input id="blqFamRefugio" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqPersRefugio">Personas en Refugio (opc.)</label>
                <input id="blqPersRefugio" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqFamCampamento"><strong>Familias en Campamento Transitorio</strong></label>
                <input id="blqFamCampamento" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqPersCampamento">Personas en Campamento (opc.)</label>
                <input id="blqPersCampamento" type="number" min="0" value="0" style="width:100%;" />
              </div>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="blqFamiliasEnViviendas"><strong>Familias en sus Viviendas</strong> (durante la intervención)</label>
                <input id="blqFamiliasEnViviendas" type="number" min="0" value="0" style="width:100%;" />
                <small style="color:var(--texto-suave); font-size:0.74rem;">Cantidad de familias que permanecen habitando sus viviendas mientras se ejecuta la obra.</small>
              </div>
              <div>
                <label for="blqSituacionFamilias">Observación de Resguardo (opcional)</label>
                <input id="blqSituacionFamilias" type="text" placeholder="Ej. Permanecen en planta baja / Traslado parcial" style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <strong style="font-size:0.9rem; color:var(--primario);">4. Organización Comunitaria y Economía Local (Por Edificio / Casa)</strong>
            <small id="blqPrecargaOrgHint" style="display:block; color:#0f766e; font-size:0.75rem; margin-top:2px;">Si ya cargaste Comuna, Consejo Comunal o Condominio en <strong>1. Datos Generales</strong>, se precargan aquí automáticamente (puedes editarlos si este edificio/casa tiene una organización distinta).</small>
            <div class="kpis-fila" style="margin-top:8px;">
              <div>
                <label for="blqEmprendimientos">Emprendimientos</label>
                <input id="blqEmprendimientos" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqComites">Comités</label>
                <input id="blqComites" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="blqLocales">Locales Comerciales</label>
                <input id="blqLocales" type="number" min="0" value="0" style="width:100%;" />
              </div>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="blqComuna">Nombre de la Comuna / Circuito Comunal</label>
                <input id="blqComuna" type="text" placeholder="Ej. Circuito Darío Vivas Las Vegas" style="width:100%;" />
              </div>
              <div>
                <label for="blqConsejoComunal">Nombre del Consejo Comunal</label>
                <input id="blqConsejoComunal" type="text" placeholder="Ej. Guaracarumbo II / Solidaridad" style="width:100%;" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label for="blqCondominio">Nombre del Condominio / Junta de Condominio (si aplica)</label>
                <input id="blqCondominio" type="text" placeholder="Ej. Condominio Res. Terrazas del Aeropuerto (o dejar vacío)" style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--borde);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong style="font-size:0.9rem; color:var(--primario);">5. Ubicación Exacta en Mapa (GPS) y Observaciones Técnicas</strong>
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
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="blqClasificacion">Clasificación Detallada</label>
                <input id="blqClasificacion" type="text" placeholder="Ej. Daño moderado / Uso restringido" style="width:100%;" />
              </div>
              <div>
                <label for="blqHallazgos">Hallazgos Técnicos y Observaciones</label>
                <input id="blqHallazgos" type="text" placeholder="Estado estructural, filtraciones, actas de entrega..." style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarBloque" style="background:#0d9488;">Guardar Edificio / Casa</button>
            <button type="button" id="btnGuardarYSiguienteBloque" class="oculto" style="background:#0f2c59;">Guardar y pasar al siguiente →</button>
            <button type="button" id="btnCancelarEdicionBloque" class="secundario oculto">Cancelar / Nuevo Adicional</button>
          </div>
        </form>

        <div style="margin-top:16px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Edificio / Casa · Mód.</th>
                <th>Etiqueta / Insp.</th>
                <th>Viviendas</th>
                <th>En Ejec.</th>
                <th>Culm. / Entr.</th>
                <th>Familias / Resguardo</th>
                <th>Comunitario</th>
                <th>GPS</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="blqTablaListado">
              <tr><td colspan="9">Selecciona una obra para ver o registrar sus edificios y casas.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    destinoMontaje.appendChild(sec);

    document.getElementById("btnCerrarBloques")?.addEventListener("click", () => {
      sec.classList.add("oculto");
      limpiarFormularioBloque();
    });

    document.getElementById("btnBlqIrArmarEntrega")?.addEventListener("click", () => {
      window.FVR_APP?.abrirEditarObra?.("entrega");
    });

    document.getElementById("btnCancelarEdicionBloque").addEventListener("click", () => limpiarFormularioBloque());
    document.getElementById("blqTipoUnidad").addEventListener("change", actualizarEtiquetasTipoUnidad);
    document.getElementById("blqCertificado")?.addEventListener("input", (ev) => {
      const tiene = Boolean(ev.target.value.trim());
      const reqStar = document.getElementById("blqFechaInspReq");
      const inpF = document.getElementById("blqFechaInspeccion");
      if (reqStar) reqStar.style.display = tiene ? "inline" : "none";
      if (inpF) inpF.required = tiene;
    });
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

    document.getElementById("btnGuardarYSiguienteBloque")?.addEventListener("click", () => {
      pasarAlSiguienteDespuesDeGuardar = true;
      document.getElementById("formBloqueObra")?.requestSubmit();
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
  const reqStarBlq = document.getElementById("blqFechaInspReq");
  const inpFBlq = document.getElementById("blqFechaInspeccion");
  if (reqStarBlq) reqStarBlq.style.display = "none";
  if (inpFBlq) inpFBlq.required = false;
  document.getElementById("wrapMapaBloque")?.classList.add("oculto");
  actualizarEtiquetasTipoUnidad();
  recalcularCamposUnidades();
  const btnGuardar = document.getElementById("btnGuardarBloque");
  const btnCancelar = document.getElementById("btnCancelarEdicionBloque");
  if (btnGuardar) btnGuardar.textContent = "Guardar Edificio / Casa";
  if (btnCancelar) btnCancelar.classList.add("oculto");
  document.getElementById("btnGuardarYSiguienteBloque")?.classList.add("oculto");
  document.getElementById("blqEditandoBanner")?.classList.add("oculto");
  document.querySelectorAll(".blq-item-chip").forEach((ch) => ch.classList.remove("activo"));

  // Precargar datos comunes desde la obra principal para evitar doble carga
  const obraBase = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (obraBase?.comunitario) {
    const c = obraBase.comunitario;
    if (c.comuna && !esTextoPlaceholderComunitario(c.comuna)) {
      const el = document.getElementById("blqComuna");
      if (el) el.value = c.comuna;
    }
    if (c.consejoComunal && !esTextoPlaceholderComunitario(c.consejoComunal)) {
      const el = document.getElementById("blqConsejoComunal");
      if (el) el.value = c.consejoComunal;
    }
    if (c.condominio && !esTextoPlaceholderComunitario(c.condominio)) {
      const el = document.getElementById("blqCondominio");
      if (el) el.value = c.condominio;
    }
    if (c.fechaInspeccion) {
      const el = document.getElementById("blqFechaInspeccion");
      if (el) el.value = String(c.fechaInspeccion).slice(0, 10);
    }
  }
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
  let famCarpas = 0;
  let famRefugio = 0;
  let famCampamento = 0;
  let sumEmprend = 0;
  let sumComites = 0;
  let sumLocales = 0;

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
    famCarpas += enteroPositivo(b.familias_carpas);
    famRefugio += enteroPositivo(b.familias_refugio_solidario);
    famCampamento += enteroPositivo(b.familias_campamento);
    sumEmprend += enteroPositivo(b.emprendimientos);
    sumComites += enteroPositivo(b.comites);
    sumLocales += enteroPositivo(b.locales_comerciales);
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
    <div class="kpi-box"><small>Familias / Personas</small><div><strong>${totalFamilias.toLocaleString("es-VE")} fam.</strong>${totalPersonas > 0 ? `<small style="text-transform:none;">${totalPersonas.toLocaleString("es-VE")} personas</small>` : ""}</div></div>
    <div class="kpi-box" style="border-top-color:#d97706;"><small>Familias en Resguardo</small><div><strong>${(famCarpas + famRefugio + famCampamento).toLocaleString("es-VE")}</strong><small style="text-transform:none;">Carpas: ${famCarpas} · Refugio: ${famRefugio} · Camp.: ${famCampamento}</small></div></div>
    <div class="kpi-box" style="border-top-color:#0369a1;"><small>Organización Comunitaria</small><div><strong>${sumEmprend} Empr. · ${sumComites} Com. · ${sumLocales} Loc.</strong></div></div>
  `;
}

function asegurarMontajeBloquesEnSlot() {
  if (!document.getElementById("panelGestionBloques")) {
    crearInterfazBloques();
  }
  const panel = document.getElementById("panelGestionBloques");
  const slot = document.getElementById("slotModBloques");
  if (!panel) return;
  if (slot) {
    if (panel.parentElement !== slot) {
      slot.appendChild(panel);
      panel.classList.remove("contenedor");
      const innerCard = panel.firstElementChild;
      if (innerCard && innerCard.classList.contains("card")) {
        innerCard.classList.remove("card");
        innerCard.style.borderTop = "";
      }
      document.getElementById("btnCerrarBloques")?.remove();
    }
    panel.classList.remove("oculto");
  }
}

async function cargarBloquesDeObraActual() {
  asegurarMontajeBloquesEnSlot();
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
    tbody.innerHTML = `<tr><td colspan="9">Selecciona primero una obra en el menú superior para consultar o registrar edificios y casas.</td></tr>`;
    const boxU = document.getElementById("blqResumenObra");
    const boxP = document.getElementById("blqResumenPoblacion");
    if (boxU) boxU.innerHTML = "";
    if (boxP) boxP.innerHTML = "";
    form?.classList.add("oculto");
    avisoLect?.classList.add("oculto");
    document.getElementById("blqAvisoFaltantesMetas")?.classList.add("oculto");
    document.getElementById("blqBarraItemsRapidos")?.classList.add("oculto");
    return;
  }

  const puedeEditar = puedeEditarBloquesEnObra(auth, obraActual);
  const puedeBorrar = puedeEliminarBloquesEnObra(auth, obraActual);
  form?.classList.toggle("oculto", !puedeEditar);
  if (avisoLect) {
    avisoLect.classList.toggle("oculto", puedeEditar);
    const supAsig = obraActual.actores?.ingenieroSupervisor || "Por asignar";
    avisoLect.innerHTML = `<strong>Modo solo lectura (${escaparHtml(auth.rolEfectivo)}):</strong> La carga y edición de edificios/casas, etiquetas, población, resguardo y organización comunitaria es competencia exclusiva del <strong>Ingeniero Supervisor asignado a esta obra (${escaparHtml(supAsig)})</strong>.`;
  }

  const btnMapBlq = document.getElementById("btnToggleMapaBloque");
  if (btnMapBlq) {
    btnMapBlq.textContent = auth.rolEfectivo === "INGENIERO_SUPERVISOR"
      ? "Agregar / Seleccionar Ubicación en Mapa (Obligatorio)"
      : "Agregar / Seleccionar Ubicación en Mapa (Opcional)";
  }

  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  tbody.innerHTML = `<tr><td colspan="9">Cargando edificios, casas y datos comunitarios...</td></tr>`;

  const { data, error } = await supabase
    .from("seguimiento_edificaciones_bloques")
    .select("*")
    .eq("id_obra", obraActual.id)
    .order("id", { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="9">Error al cargar registros: ${escaparHtml(error.message)}</td></tr>`;
    pintarResumenEntregasObra([]);
    return;
  }

  bloquesActualesObra = data || [];
  pintarResumenEntregasObra(bloquesActualesObra);
  renderizarAvisoFaltantesYBarraItems(obraActual, bloquesActualesObra, puedeEditar);

  if (!bloquesActualesObra.length) {
    tbody.innerHTML = `<tr><td colspan="9">Esta obra aún no tiene edificios ni casas cargados.</td></tr>`;
    return;
  }

  tbody.innerHTML = bloquesActualesObra
    .map((b) => {
      const etq = claseEtiqueta(b.etiqueta_habitabilidad);
      const tipo = escaparHtml(b.tipo_unidad || "Edificio");
      const cert = String(b.numero_certificado || "").trim();
      const emisor = etq === "BLANCA" ? "FVR" : etq === "GRIS" ? "Pendiente" : "Habitabilidad";
      const nMod = enteroPositivo(b.n_modulos);
      const tot = enteroPositivo(b.unidades_total);
      const ejec = enteroPositivo(b.unidades_en_ejecucion);
      const culm = enteroPositivo(b.unidades_culminadas);
      const entr = Math.min(culm, enteroPositivo(b.unidades_entregadas));
      const fInsp = b.fecha_inspeccion_habitabilidad ? String(b.fecha_inspeccion_habitabilidad).slice(0, 10) : "";
      const fam = enteroPositivo(b.familias);
      const pers = enteroPositivo(b.personas);
      const fViv = enteroPositivo(b.familias_en_viviendas);
      const fCarp = enteroPositivo(b.familias_carpas);
      const fRef = enteroPositivo(b.familias_refugio_solidario);
      const fCamp = enteroPositivo(b.familias_campamento);
      const resgParts = [];
      if (fViv > 0) resgParts.push(`En viv.: ${fViv}`);
      if (fCarp > 0) resgParts.push(`Carpas: ${fCarp}`);
      if (fRef > 0) resgParts.push(`Ref.: ${fRef}`);
      if (fCamp > 0) resgParts.push(`Camp.: ${fCamp}`);

      const comParts = [];
      if (b.comuna) comParts.push(`Comuna: ${b.comuna}`);
      if (b.consejo_comunal) comParts.push(`CC: ${b.consejo_comunal}`);
      if (b.condominio) comParts.push(`Cond.: ${b.condominio}`);
      const empTot = enteroPositivo(b.emprendimientos);
      const comTot = enteroPositivo(b.comites);
      const locTot = enteroPositivo(b.locales_comerciales);
      const orgNums = `Empr: ${empTot} · Com: ${comTot} · Loc: ${locTot}`;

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
            ${fInsp ? `<small style="display:block; color:var(--texto-suave); margin-top:2px;">Insp: ${escaparHtml(fInsp)}</small>` : ""}
          </td>
          <td><strong>${tot}</strong></td>
          <td>${ejec}</td>
          <td style="white-space:nowrap;"><strong style="color:#0d9488;">${culm}</strong> / <strong style="color:#15803d;">${entr}</strong></td>
          <td style="font-size:0.76rem;">
            <strong>${fam} fam.</strong>${pers > 0 ? ` · ${pers} pers.` : ""}
            ${resgParts.length ? `<small style="display:block; color:#b45309;">${escaparHtml(resgParts.join(" · "))}</small>` : ""}
          </td>
          <td style="font-size:0.74rem; max-width:200px;">
            <div>${escaparHtml(orgNums)}</div>
            ${comParts.length ? `<small style="display:block; color:var(--texto-suave);">${escaparHtml(comParts.join(" · "))}</small>` : ""}
          </td>
          <td style="font-size:0.73rem; white-space:nowrap;">${escaparHtml(gpsTxt)}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn-ficha-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 7px; font-size:0.73rem; background:#0f2c59;" title="Ver Ficha Ejecutiva de este edificio/casa">Ficha</button>
            ${puedeEditar ? `<button type="button" class="secundario btn-editar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 7px; font-size:0.73rem; margin-left:3px;">Editar</button>` : ""}
            ${puedeBorrar ? `<button type="button" class="secundario btn-borrar-blq" data-id="${escaparHtml(b.id)}" style="padding:4px 7px; font-size:0.73rem; color:#dc2626; margin-left:3px;">Borrar</button>` : ""}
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
      cargarItemBloqueEnFormulario(Number(btn.getAttribute("data-id")));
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


const COLORES_DOT_BLQ = {
  ROJO: "#dc2626",
  AMARILLO: "#eab308",
  VERDE: "#16a34a",
  BLANCA: "#ffffff",
  GRIS: "#64748b",
  NEGRO: "#0f172a"
};

function cargarItemBloqueEnFormulario(id, { hacerScroll = true } = {}) {
  const idx = bloquesActualesObra.findIndex((x) => Number(x.id) === Number(id));
  if (idx < 0) return;
  const item = bloquesActualesObra[idx];

  bloqueEditandoId = Number(item.id);
  document.getElementById("blqTipoUnidad").value = item.tipo_unidad || "Edificio";
  actualizarEtiquetasTipoUnidad();
  document.getElementById("blqNombre").value = item.bloque || "";
  const clsEtq = claseEtiqueta(item.etiqueta_habitabilidad);
  document.getElementById("blqEtiqueta").value = clsEtq;
  const inpBlqCertEl = document.getElementById("blqCertificado");
  inpBlqCertEl.value = item.numero_certificado || "";
  const tieneCertBlq = Boolean(inpBlqCertEl.value.trim());
  const reqStarEdBlq = document.getElementById("blqFechaInspReq");
  const inpFEdBlq = document.getElementById("blqFechaInspeccion");
  if (reqStarEdBlq) reqStarEdBlq.style.display = tieneCertBlq ? "inline" : "none";
  if (inpFEdBlq) inpFEdBlq.required = tieneCertBlq;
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

  const obraBaseItem = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const comBaseItem = obraBaseItem?.comunitario || {};
  const fInspItem = item.fecha_inspeccion_habitabilidad
    ? String(item.fecha_inspeccion_habitabilidad).slice(0, 10)
    : comBaseItem.fechaInspeccion
    ? String(comBaseItem.fechaInspeccion).slice(0, 10)
    : "";
  document.getElementById("blqFechaInspeccion").value = fInspItem;
  document.getElementById("blqFamilias").value = enteroPositivo(item.familias);
  document.getElementById("blqPersonas").value = enteroPositivo(item.personas);
  document.getElementById("blqFamCarpas").value = enteroPositivo(item.familias_carpas);
  document.getElementById("blqPersCarpas").value = enteroPositivo(item.personas_carpas);
  document.getElementById("blqFamRefugio").value = enteroPositivo(item.familias_refugio_solidario);
  document.getElementById("blqPersRefugio").value = enteroPositivo(item.personas_refugio_solidario);
  document.getElementById("blqFamCampamento").value = enteroPositivo(item.familias_campamento);
  document.getElementById("blqPersCampamento").value = enteroPositivo(item.personas_campamento);
  const elFamViv = document.getElementById("blqFamiliasEnViviendas");
  if (elFamViv) {
    const fvVal = item.familias_en_viviendas !== undefined && item.familias_en_viviendas !== null
      ? enteroPositivo(item.familias_en_viviendas)
      : /^\d+$/.test(String(item.situacion_familias || "").trim())
      ? enteroPositivo(item.situacion_familias)
      : 0;
    elFamViv.value = fvVal;
  }
  const sitRaw = String(item.situacion_familias || "").trim();
  document.getElementById("blqSituacionFamilias").value = /^\d+$/.test(sitRaw) ? "" : sitRaw;
  document.getElementById("blqEmprendimientos").value = enteroPositivo(item.emprendimientos);
  document.getElementById("blqComites").value = enteroPositivo(item.comites);
  document.getElementById("blqLocales").value = enteroPositivo(item.locales_comerciales);
  document.getElementById("blqComuna").value = !esTextoPlaceholderComunitario(item.comuna)
    ? item.comuna
    : (!esTextoPlaceholderComunitario(comBaseItem.comuna) ? comBaseItem.comuna : (item.comuna || ""));
  document.getElementById("blqConsejoComunal").value = !esTextoPlaceholderComunitario(item.consejo_comunal)
    ? item.consejo_comunal
    : (!esTextoPlaceholderComunitario(comBaseItem.consejoComunal) ? comBaseItem.consejoComunal : (item.consejo_comunal || ""));
  document.getElementById("blqCondominio").value = !esTextoPlaceholderComunitario(item.condominio)
    ? item.condominio
    : (!esTextoPlaceholderComunitario(comBaseItem.condominio) ? comBaseItem.condominio : (item.condominio || ""));
  document.getElementById("blqSector").value = item.sector_informe || "";
  document.getElementById("blqClasificacion").value = item.clasificacion_detallada || "";
  const hRaw = String(item.hallazgos_tecnicos || "").trim();
  document.getElementById("blqHallazgos").value = hRaw === "Pendiente por cargar detalle técnico." ? "" : hRaw;

  const btnGuardar = document.getElementById("btnGuardarBloque");
  if (btnGuardar) btnGuardar.textContent = "Guardar Cambios de este Ítem";
  document.getElementById("btnCancelarEdicionBloque")?.classList.remove("oculto");

  const haySiguiente = idx + 1 < bloquesActualesObra.length;
  const btnSig = document.getElementById("btnGuardarYSiguienteBloque");
  if (btnSig) {
    btnSig.classList.toggle("oculto", !haySiguiente);
    if (haySiguiente) {
      btnSig.textContent = `Guardar y pasar a "${bloquesActualesObra[idx + 1].bloque}" →`;
    }
  }

  const banner = document.getElementById("blqEditandoBanner");
  if (banner) {
    banner.classList.remove("oculto");
    banner.innerHTML = `
      <span>Cargando ítem ${idx + 1} de ${bloquesActualesObra.length}: <strong>${escaparHtml(item.bloque)}</strong> (${escaparHtml(item.tipo_unidad || "Edificio")})</span>
      <span style="font-weight:600; font-size:0.76rem;">Completa sus datos y pulsa Guardar</span>
    `;
  }

  document.querySelectorAll(".blq-item-chip").forEach((ch) => {
    ch.classList.toggle("activo", Number(ch.getAttribute("data-id")) === Number(item.id));
  });

  if (hacerScroll) {
    document.getElementById("formBloqueObra")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function renderizarAvisoFaltantesYBarraItems(obraActual, lista, puedeEditar) {
  const boxFalt = document.getElementById("blqAvisoFaltantesMetas");
  const boxChips = document.getElementById("blqBarraItemsRapidos");

  const metaEdif = enteroPositivo(obraActual?.metricas?.edificios);
  const metaCasas = enteroPositivo(obraActual?.metricas?.casas);
  let existEdif = 0;
  let existCasas = 0;
  for (const b of lista || []) {
    const tipoLow = String(b.tipo_unidad || "Edificio").toLowerCase();
    if (tipoLow.includes("casa")) {
      existCasas += tipoLow.includes("grupo") ? Math.max(1, enteroPositivo(b.unidades_total)) : 1;
    } else {
      existEdif += 1;
    }
  }
  const faltanEdif = Math.max(0, metaEdif - existEdif);
  const faltanCasas = Math.max(0, metaCasas - existCasas);
  const totalFaltan = faltanEdif + faltanCasas;

  if (boxFalt) {
    if (puedeEditar && totalFaltan > 0) {
      const partes = [];
      if (faltanEdif > 0) partes.push(`${faltanEdif} edificio(s)`);
      if (faltanCasas > 0) partes.push(`${faltanCasas} casa(s)`);
      boxFalt.classList.remove("oculto");
      boxFalt.innerHTML = `
        <div>
          <strong>Faltan ${totalFaltan} ítem(s) por crear según Datos Generales (${partes.join(" y ")}).</strong>
          <small style="display:block; color:#1e40af;">Genera todos los ítems en 1 clic para ir completando la información de cada uno.</small>
        </div>
        <button type="button" id="btnGenerarItemsDesdeMetas" style="background:#1d4ed8; padding:6px 13px; font-size:0.78rem;">
          + Generar ${totalFaltan} ítem(s) automáticamente
        </button>
      `;
      document.getElementById("btnGenerarItemsDesdeMetas")?.addEventListener("click", async () => {
        const bGen = document.getElementById("btnGenerarItemsDesdeMetas");
        if (bGen) bGen.disabled = true;
        const r = await asegurarItemsDesdeMetas(obraActual.id, {
          cantEdificios: metaEdif,
          cantCasas: metaCasas,
          semaforoObra: obraActual.etiquetaClase || "GRIS",
          comunaBase: obraActual.comunitario?.comuna || "",
          consejoBase: obraActual.comunitario?.consejoComunal || "",
          condominioBase: obraActual.comunitario?.condominio || "",
          fechaInspeccionBase: obraActual.comunitario?.fechaInspeccion || ""
        });
        if (bGen) bGen.disabled = false;
        if (!r.ok) {
          alert("No se pudieron generar los ítems: " + (r.error || "Error"));
          return;
        }
        await cargarBloquesDeObraActual();
        await window.FVR_APP?.recargarDatos?.();
        if (r.primerIdCreado) {
          cargarItemBloqueEnFormulario(r.primerIdCreado, { hacerScroll: true });
        }
      });
    } else {
      boxFalt.classList.add("oculto");
      boxFalt.innerHTML = "";
    }
  }

  if (boxChips) {
    if (lista && lista.length > 0) {
      const nPend = lista.filter((b) => esBloquePendienteDetalle(b)).length;
      const nComp = lista.length - nPend;
      boxChips.classList.remove("oculto");
      boxChips.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <strong style="font-size:0.84rem; color:var(--primario);">Ítems de esta Obra (${lista.length}) — Haz clic en cualquiera para cargar o editar su información:</strong>
          <small style="color:var(--texto-suave); font-weight:700;">Completos: <span style="color:#15803d;">${nComp}</span> · Pendientes: <span style="color:#d97706;">${nPend}</span></small>
        </div>
        <div class="blq-items-grid">
          ${lista
            .map((b, idx) => {
              const pend = esBloquePendienteDetalle(b);
              const clsE = claseEtiqueta(b.etiqueta_habitabilidad);
              const dotColor = COLORES_DOT_BLQ[clsE] || "#64748b";
              const activo = Number(bloqueEditandoId) === Number(b.id);
              const totU = enteroPositivo(b.unidades_total);
              const esCasa = String(b.tipo_unidad || "Edificio").toLowerCase().includes("casa");
              const subTxt = pend ? "Pendiente" : `✓ ${totU} ${esCasa ? (totU === 1 ? "casa" : "casas") : "aptos"}`;
              return `
                <button type="button" class="blq-item-chip ${pend ? "pendiente" : ""} ${activo ? "activo" : ""}" data-id="${b.id}" title="Haz clic para cargar/editar ${escaparHtml(b.bloque)}">
                  <span class="blq-item-dot" style="background:${dotColor};"></span>
                  <span>${idx + 1}. ${escaparHtml(b.bloque)}</span>
                  <span style="font-size:0.68rem; opacity:0.88;">(${subTxt})</span>
                </button>
              `;
            })
            .join("")}
        </div>
      `;

      if (puedeEditar) {
        boxChips.querySelectorAll(".blq-item-chip").forEach((chip) => {
          chip.addEventListener("click", () => {
            cargarItemBloqueEnFormulario(Number(chip.getAttribute("data-id")), { hacerScroll: true });
          });
        });
      }
    } else {
      boxChips.classList.add("oculto");
      boxChips.innerHTML = "";
    }
  }
}

async function guardarBloqueFormulario(e) {
  e.preventDefault();
  const { obraActual } = window.FVR_APP.obtenerEstado();
  const auth = obtenerAuth();
  if (!obraActual || !puedeEditarBloquesEnObra(auth, obraActual)) {
    pasarAlSiguienteDespuesDeGuardar = false;
    alert("No tienes permisos para modificar edificios o casas en esta obra.");
    return;
  }

  const latVal = document.getElementById("blqLat").value.trim();
  const lngVal = document.getElementById("blqLng").value.trim();
  if (auth.rolEfectivo === "INGENIERO_SUPERVISOR" && (!latVal || !lngVal)) {
    pasarAlSiguienteDespuesDeGuardar = false;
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
  const fechaInspBlqVal = document.getElementById("blqFechaInspeccion")?.value.trim() || "";
  if (certVal && etqVal === "GRIS") {
    alert("Ingresaste un N° de Certificado de Etiqueta. Selecciona el color correspondiente (Roja, Amarilla, Verde o Blanca) para actualizar automáticamente el registro y el mapa.");
    document.getElementById("blqEtiqueta")?.focus();
    return;
  }
  if (certVal && !fechaInspBlqVal) {
    alert("Ingresaste un N° de Certificado de Etiqueta. Debes indicar también la Fecha de Inspección de Habitabilidad correspondiente.");
    document.getElementById("blqFechaInspeccion")?.focus();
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
    fecha_inspeccion_habitabilidad: document.getElementById("blqFechaInspeccion")?.value || null,
    familias: enteroPositivo(document.getElementById("blqFamilias").value),
    personas: enteroPositivo(document.getElementById("blqPersonas").value),
    familias_carpas: enteroPositivo(document.getElementById("blqFamCarpas")?.value),
    personas_carpas: enteroPositivo(document.getElementById("blqPersCarpas")?.value),
    familias_refugio_solidario: enteroPositivo(document.getElementById("blqFamRefugio")?.value),
    personas_refugio_solidario: enteroPositivo(document.getElementById("blqPersRefugio")?.value),
    familias_campamento: enteroPositivo(document.getElementById("blqFamCampamento")?.value),
    personas_campamento: enteroPositivo(document.getElementById("blqPersCampamento")?.value),
    familias_en_viviendas: enteroPositivo(document.getElementById("blqFamiliasEnViviendas")?.value),
    situacion_familias: document.getElementById("blqSituacionFamilias")?.value.trim() || null,
    emprendimientos: enteroPositivo(document.getElementById("blqEmprendimientos")?.value),
    comites: enteroPositivo(document.getElementById("blqComites")?.value),
    locales_comerciales: enteroPositivo(document.getElementById("blqLocales")?.value),
    comuna: document.getElementById("blqComuna")?.value.trim() || null,
    consejo_comunal: document.getElementById("blqConsejoComunal")?.value.trim() || null,
    condominio: document.getElementById("blqCondominio")?.value.trim() || null,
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

  const irAlSiguiente = pasarAlSiguienteDespuesDeGuardar;
  pasarAlSiguienteDespuesDeGuardar = false;

  let siguienteId = null;
  if (irAlSiguiente && bloqueEditandoId !== null) {
    const idxAct = bloquesActualesObra.findIndex((x) => Number(x.id) === Number(bloqueEditandoId));
    if (idxAct >= 0 && idxAct + 1 < bloquesActualesObra.length) {
      siguienteId = Number(bloquesActualesObra[idxAct + 1].id);
    }
  }

  await sincronizarSumatoriaBloquesEnObra(obraActual.id);
  const eraEdicion = bloqueEditandoId !== null;
  limpiarFormularioBloque();
  await cargarBloquesDeObraActual();
  await window.FVR_APP.recargarDatos();

  if (siguienteId) {
    cargarItemBloqueEnFormulario(siguienteId, { hacerScroll: true });
  } else {
    alert(eraEdicion ? "Registro actualizado (sumatoria de ficha, etiqueta y mapa sincronizados)." : "Edificio / Casa guardado y sumatoria de ficha sincronizada.");
  }
}

window.FVR_BLOQUES = {
  cargar: cargarBloquesDeObraActual,
  limpiar: limpiarFormularioBloque,
  asegurarItemsDesdeMetas,
  editarPorId: (id) => cargarItemBloqueEnFormulario(id, { hacerScroll: true }),
  abrirEnEditarObra: () => window.FVR_APP?.abrirEditarObra?.("edificios")
};

function iniciarModuloBloques() {
  inyectarEstilosBloques();
  crearInterfazBloques();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloBloques);
} else {
  iniciarModuloBloques();
}

window.addEventListener("fvr:obra-seleccionada", () => {
  pintarTiraViviendasEnFicha();
  const panelEd = document.getElementById("panelEditarObraGeneral");
  const tabEdif = document.getElementById("vistaEditObraEdificios");
  if (panelEd && !panelEd.classList.contains("oculto") && tabEdif && !tabEdif.classList.contains("oculto")) {
    limpiarFormularioBloque();
    cargarBloquesDeObraActual();
  }
});

window.addEventListener("fvr:auth-cambio", () => {
  pintarTiraViviendasEnFicha();
  const panelEd = document.getElementById("panelEditarObraGeneral");
  const tabEdif = document.getElementById("vistaEditObraEdificios");
  if (panelEd && !panelEd.classList.contains("oculto") && tabEdif && !tabEdif.classList.contains("oculto")) {
    cargarBloquesDeObraActual();
  }
});
