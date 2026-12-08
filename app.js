// app.js — Controlador Principal FVR (Ingeniero Supervisor, Viviendas/Módulos, Mapa Interactivo Obra + Bloques, Editar Obra y Etiquetas Roja/Amarilla/Verde/Blanca/Gris)
import {
  cargarSistemaFVR,
  cargarCatalogosFVR,
  crearNuevaObra,
  actualizarObraGeneral,
  crearNuevoContratista,
  crearNuevaInspectora,
  registrarAvanceDiario,
  contarPendientesOffline,
  obtenerEstilos,
  guardarEstilos,
  ESTILOS_DEFECTO
} from "./supabase-api.js";

const ETIQUETAS_VALIDAS = new Set(["ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS", "NEGRO", "NEUTRO"]);

const COLORES_ETIQUETA = {
  ROJO: { fill: "#dc2626", stroke: "#7f1d1d", texto: "Roja (Crítico / Daño severo)" },
  AMARILLO: { fill: "#eab308", stroke: "#854d0e", texto: "Amarilla (Alerta / Daño moderado)" },
  VERDE: { fill: "#16a34a", stroke: "#14532d", texto: "Verde (Habitable / Daño leve)" },
  BLANCA: { fill: "#ffffff", stroke: "#0f172a", texto: "Blanca (Culminada y entregada)" },
  GRIS: { fill: "#64748b", stroke: "#334155", texto: "Gris (Sin etiqueta — pendiente CPH)" },
  NEGRO: { fill: "#0f172a", stroke: "#475569", texto: "Negro (Colapso)" }
};

const COORDENADAS_ESTADOS = {
  CARACAS: [10.4806, -66.9036],
  "LA GUAIRA": [10.5945, -66.9520],
  MIRANDA: [10.4950, -66.8250],
  CARABOBO: [10.1620, -68.0077],
  FALCON: [11.4045, -69.6734]
};

let todas = [];
let filtradas = [];
let obraActual = null;
let estilos = obtenerEstilos();
let mapa = null;
let capaMarcadores = null;
let pickerNuevaObra = null;
let pickerEditarObra = null;
let coordsGpsActuales = { lat: null, lng: null };
let catalogos = { contratistas: [], inspectoras: [], supervisores: [] };
let ultimaFirmaAuth = "";

window.FVR_APP = {
  obtenerEstado: () => ({ todas, filtradas, obraActual, catalogos }),
  recargarCatalogos: async () => {
    catalogos = await cargarCatalogosFVR();
    renderizarSelectContratistas(catalogos.contratistas);
    renderizarSelectInspectoras(catalogos.inspectoras);
    renderizarSelectSupervisores(catalogos.supervisores);
    return catalogos;
  },
  recargarDatos: async () => {
    const res = await cargarSistemaFVR();
    todas = res.obras || [];
    aplicarFiltros(obraActual?.id ?? null);
    return todas;
  }
};

function emitirEvento(nombre, detalle) {
  window.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));
}

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function claseEtiquetaSegura(clase) {
  const lim = String(clase || "").toUpperCase().trim();
  if (lim === "NEUTRO" || !ETIQUETAS_VALIDAS.has(lim)) return "GRIS";
  return lim;
}

function urlImagenSegura(url) {
  if (!url || typeof url !== "string") return "";
  const lim = url.trim();
  if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|\.{1,2}\/)/i.test(lim)) {
    return lim;
  }
  return "";
}

function crearIconoPinEtiqueta(claseEtq, esPrincipal = true) {
  const cls = claseEtiquetaSegura(claseEtq);
  const c = COLORES_ETIQUETA[cls] || COLORES_ETIQUETA.GRIS;
  const tam = esPrincipal ? 22 : 16;
  const borde = esPrincipal ? 3 : 2;
  return L.divIcon({
    className: "pin-etiqueta-fvr",
    html: `<div style="width:${tam}px;height:${tam}px;border-radius:50%;background:${c.fill};border:${borde}px solid ${c.stroke};box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
    iconSize: [tam, tam],
    iconAnchor: [tam / 2, tam / 2],
    popupAnchor: [0, -tam / 2]
  });
}

function refrescarTamanoMapa() {
  if (mapa) {
    setTimeout(() => mapa.invalidateSize(), 150);
  }
}

// Helper reutilizable de selector interactivo de punto en mapa (GPS / click / coordenadas manuales)
function crearControlMapaPicker({ mapElId, latInputId, lngInputId, estadoElId, limpiarBtnId }) {
  let mapInst = null;
  let markerInst = null;

  function actualizarPin(lat, lng, centrar = false, zoom = 15) {
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!mapInst) return;
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      if (markerInst) {
        mapInst.removeLayer(markerInst);
        markerInst = null;
      }
      return;
    }
    if (!markerInst) {
      markerInst = L.marker([latNum, lngNum], { draggable: true }).addTo(mapInst);
      markerInst.on("dragend", (ev) => {
        const p = ev.target.getLatLng();
        const iLat = document.getElementById(latInputId);
        const iLng = document.getElementById(lngInputId);
        if (iLat) iLat.value = p.lat.toFixed(6);
        if (iLng) iLng.value = p.lng.toFixed(6);
      });
    } else {
      markerInst.setLatLng([latNum, lngNum]);
    }
    if (centrar) mapInst.setView([latNum, lngNum], zoom);
  }

  function inicializar(latIni = null, lngIni = null, estadoGeo = "CARACAS") {
    if (!window.L) return;
    const cont = document.getElementById(mapElId);
    if (!cont) return;

    const [dLat, dLng] = COORDENADAS_ESTADOS[String(estadoGeo || "CARACAS").toUpperCase()] || [10.4806, -66.9036];
    const tiene = Number.isFinite(Number(latIni)) && latIni !== null && latIni !== "" && Number.isFinite(Number(lngIni)) && lngIni !== null && lngIni !== "";

    if (!mapInst) {
      mapInst = L.map(mapElId).setView(tiene ? [Number(latIni), Number(lngIni)] : [dLat, dLng], tiene ? 15 : 11);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap"
      }).addTo(mapInst);

      mapInst.on("click", (e) => {
        const iLat = document.getElementById(latInputId);
        const iLng = document.getElementById(lngInputId);
        if (iLat) iLat.value = e.latlng.lat.toFixed(6);
        if (iLng) iLng.value = e.latlng.lng.toFixed(6);
        actualizarPin(e.latlng.lat, e.latlng.lng, false);
      });

      const onInputCoord = () => {
        const vLat = document.getElementById(latInputId)?.value;
        const vLng = document.getElementById(lngInputId)?.value;
        if (vLat !== "" && vLng !== "") actualizarPin(vLat, vLng, true, 15);
      };
      document.getElementById(latInputId)?.addEventListener("change", onInputCoord);
      document.getElementById(lngInputId)?.addEventListener("change", onInputCoord);

      if (estadoElId) {
        document.getElementById(estadoElId)?.addEventListener("change", (ev) => {
          const vLat = document.getElementById(latInputId)?.value;
          const vLng = document.getElementById(lngInputId)?.value;
          if (!vLat && !vLng) {
            const [sLat, sLng] = COORDENADAS_ESTADOS[String(ev.target.value || "CARACAS").toUpperCase()] || [10.4806, -66.9036];
            mapInst.setView([sLat, sLng], 11);
          }
        });
      }

      if (limpiarBtnId) {
        document.getElementById(limpiarBtnId)?.addEventListener("click", () => {
          const iLat = document.getElementById(latInputId);
          const iLng = document.getElementById(lngInputId);
          if (iLat) iLat.value = "";
          if (iLng) iLng.value = "";
          actualizarPin(NaN, NaN, false);
        });
      }
    }

    if (tiene) {
      actualizarPin(latIni, lngIni, true, 15);
    } else {
      actualizarPin(NaN, NaN, false);
      mapInst.setView([dLat, dLng], 11);
    }
    setTimeout(() => mapInst.invalidateSize(), 180);
  }

  return { inicializar, actualizarPin };
}

window.FVR_MAP_PICKER = crearControlMapaPicker;

function renderizarSelectContratistas(lista, seleccionadoId = "") {
  ["newObraContratista", "editObraContratista"].forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = seleccionadoId !== "" ? String(seleccionadoId) : sel.value;
    sel.innerHTML =
      `<option value="">Por asignar</option>` +
      (lista || [])
        .map((c) => {
          const rifTxt = c.rif ? ` (${escaparHtml(c.rif)})` : "";
          return `<option value="${escaparHtml(c.id)}">${escaparHtml(c.nombre)}${rifTxt}</option>`;
        })
        .join("");
    if (prev) sel.value = prev;
  });
}

function renderizarSelectInspectoras(lista, seleccionadoId = "") {
  ["newObraInspectora", "editObraInspectora"].forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = seleccionadoId !== "" ? String(seleccionadoId) : sel.value;
    sel.innerHTML =
      `<option value="">Sin gerencia / inspectora asignada</option>` +
      (lista || [])
        .map((i) => `<option value="${escaparHtml(i.id)}">${escaparHtml(i.nombre)}</option>`)
        .join("");
    if (prev) sel.value = prev;
  });
}

function renderizarSelectSupervisores(lista, seleccionadoId = "") {
  ["newObraSupervisor", "editObraSupervisor"].forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = seleccionadoId !== "" ? String(seleccionadoId) : sel.value;
    sel.innerHTML =
      `<option value="">— Selecciona Ingeniero Supervisor responsable —</option>` +
      (lista || [])
        .map((s) => {
          const est = s.estado_asignado && s.estado_asignado !== "TODOS" ? ` · ${s.estado_asignado}` : "";
          const rolTxt = String(s.rol || "").replace(/_/g, " ");
          return `<option value="${escaparHtml(s.id)}" data-nombre="${escaparHtml(s.nombre_completo)}" data-tlf="${escaparHtml(s.telefono || "")}">${escaparHtml(s.nombre_completo)} (${escaparHtml(rolTxt)}${escaparHtml(est)})</option>`;
        })
        .join("");
    if (prev) sel.value = prev;
  });
}

function actualizarSelectEtiquetas(selectId, incluirTodos = false) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const valPrev = sel.value;
  const opciones = [
    ...(incluirTodos ? [`<option value="">Todos los Semáforos / Etiquetas</option>`] : []),
    `<option value="GRIS">GRIS — Sin etiqueta (Pendiente evaluación CPH)</option>`,
    `<option value="ROJO">ROJA — Crítico / Daño severo</option>`,
    `<option value="AMARILLO">AMARILLA — Alerta / Daño moderado</option>`,
    `<option value="VERDE">VERDE — Habitable / Daño leve</option>`,
    `<option value="BLANCA">BLANCA — Obra culminada y entregada</option>`
  ];
  sel.innerHTML = opciones.join("");
  if (valPrev && Array.from(sel.options).some((o) => o.value === valPrev)) {
    sel.value = valPrev;
  } else if (!incluirTodos) {
    sel.value = "GRIS";
  }
}

function adaptarInterfazAjustesIntegrales() {
  // 1. Actualizar opciones de etiqueta en filtros y en Nueva Obra (incluyendo GRIS y definición de BLANCA)
  actualizarSelectEtiquetas("filtroEtiqueta", true);
  actualizarSelectEtiquetas("newObraSemaforo", false);

  // 2. Ocultar Fecha de Entrega en el formulario + Nueva Obra y etiquetar Culminación Contractual
  const inpEntrega = document.getElementById("newObraEntrega");
  if (inpEntrega) {
    const wrap = inpEntrega.closest("div");
    if (wrap) wrap.classList.add("oculto");
  }
  const inpCulm = document.getElementById("newObraCulminacion");
  if (inpCulm) {
    const lbl = inpCulm.closest("div")?.querySelector("label");
    if (lbl) lbl.textContent = "Fecha de Culminación Contractual";
  }

  // 3. Inyectar selector de Ingeniero Supervisor en + Nueva Obra (sección Actores)
  const selInsp = document.getElementById("newObraInspectora");
  if (selInsp && !document.getElementById("newObraSupervisor")) {
    const colSupervisor = document.createElement("div");
    colSupervisor.style.gridColumn = "1 / -1";
    colSupervisor.style.padding = "10px 12px";
    colSupervisor.style.borderRadius = "8px";
    colSupervisor.style.background = "rgba(15, 44, 89, 0.05)";
    colSupervisor.style.border = "1px solid var(--borde)";
    colSupervisor.innerHTML = `
      <label for="newObraSupervisor" style="color:var(--primario); font-weight:700;">
        Ingeniero Supervisor Responsable de la Obra (Asignado por Unidad de Contrataciones) *
      </label>
      <div class="grid-2" style="gap:8px; margin-top:4px;">
        <div>
          <select id="newObraSupervisor" style="width:100%;">
            <option value="">— Selecciona Ingeniero Supervisor —</option>
          </select>
        </div>
        <div>
          <input id="newObraSupervisorManual" type="text" placeholder="O escribe nombre manual si aún no tiene usuario" style="width:100%;" />
        </div>
      </div>
      <small style="color:var(--texto-suave); display:block; margin-top:4px;">
        Puede ser el Director Estadal, el Director General o un Ingeniero del equipo de Seguimiento y Control de Obras.
      </small>
    `;
    const gridActores = selInsp.closest(".grid-2");
    if (gridActores) {
      gridActores.insertBefore(colSupervisor, gridActores.firstChild);
    }
  }

  // 4. Mejorar nomenclatura de Metas Físicas en + Nueva Obra (Edificios/Torres/Bloques, Módulos opcional, Apartamentos, Casas y Total Viviendas auto)
  const inpEdif = document.getElementById("newObraEdif");
  if (inpEdif && !document.getElementById("newObraModulos")) {
    const lblEdif = inpEdif.closest("div")?.querySelector("label");
    if (lblEdif) lblEdif.textContent = "Edificios / Torres / Bloques";
    const lblAptos = document.getElementById("newObraAptos")?.closest("div")?.querySelector("label");
    if (lblAptos) lblAptos.textContent = "Apartamentos (en edificios)";
    const lblCasas = document.getElementById("newObraCasas")?.closest("div")?.querySelector("label");
    if (lblCasas) lblCasas.textContent = "Casas a intervenir";

    const divMod = document.createElement("div");
    divMod.innerHTML = `
      <label for="newObraModulos">Módulos en Edificios (opcional)</label>
      <input id="newObraModulos" type="number" min="0" value="0" style="width:100%;" />
    `;
    inpEdif.closest("div")?.insertAdjacentElement("afterend", divMod);

    const divViv = document.createElement("div");
    divViv.innerHTML = `
      <label for="newObraViviendasAuto" style="color:var(--primario);">Total Viviendas (Aptos + Casas — Auto)</label>
      <input id="newObraViviendasAuto" type="number" readonly value="0" style="width:100%; background:#f1f5f9; font-weight:700;" />
    `;
    divMod.insertAdjacentElement("afterend", divViv);

    const recalcVivNueva = () => {
      const a = Number(document.getElementById("newObraAptos")?.value) || 0;
      const c = Number(document.getElementById("newObraCasas")?.value) || 0;
      const el = document.getElementById("newObraViviendasAuto");
      if (el) el.value = String(a + c);
    };
    document.getElementById("newObraAptos")?.addEventListener("input", recalcVivNueva);
    document.getElementById("newObraCasas")?.addEventListener("input", recalcVivNueva);
  }

  // 5. Agregar Mapa Interactivo Point-and-Click dentro de + Nueva Obra (coordenadas opcionales)
  const btnGps = document.getElementById("btnGpsNuevaObra");
  if (btnGps && !document.getElementById("mapaPickerNuevaObra")) {
    const btnLim = document.createElement("button");
    btnLim.type = "button";
    btnLim.id = "btnLimpiarGpsNuevaObra";
    btnLim.className = "secundario";
    btnLim.textContent = "Limpiar Coordenadas";
    btnLim.style.marginLeft = "6px";
    btnGps.insertAdjacentElement("afterend", btnLim);

    const wrapMap = document.createElement("div");
    wrapMap.style.marginTop = "10px";
    wrapMap.innerHTML = `
      <small style="display:block; color:var(--texto-suave); margin-bottom:4px;">
        <strong>Ubicación en Mapa (Opcional):</strong> Haz clic en el mapa para fijar el punto exacto de la obra, arrastra el marcador, usa GPS o ingresa coordenadas manualmente.
      </small>
      <div id="mapaPickerNuevaObra" class="mapa-picker-fvr"></div>
    `;
    btnGps.closest("div")?.insertAdjacentElement("afterend", wrapMap);
    pickerNuevaObra = crearControlMapaPicker({
      mapElId: "mapaPickerNuevaObra",
      latInputId: "newObraLat",
      lngInputId: "newObraLng",
      estadoElId: "newObraEstado",
      limpiarBtnId: "btnLimpiarGpsNuevaObra"
    });
  }

  // 6. Agregar Ingeniero Supervisor y Total Viviendas en la Ficha Ejecutiva y Ficha Técnica
  const ejContratista = document.getElementById("ejContratista");
  if (ejContratista && !document.getElementById("ejSupervisor")) {
    const pSup = document.createElement("div");
    pSup.style.fontSize = "0.84rem";
    pSup.style.marginTop = "4px";
    pSup.innerHTML = `Ing. Supervisor: <strong id="ejSupervisor">—</strong>`;
    ejContratista.parentElement?.insertAdjacentElement("afterend", pSup);
  }

  const ejAptos = document.getElementById("ejAptos");
  if (ejAptos && !document.getElementById("ejViviendasBox")) {
    const kpiCont = ejAptos.closest(".kpis-fila") || ejAptos.parentElement?.parentElement;
    if (kpiCont) {
      const boxViv = document.createElement("div");
      boxViv.id = "ejViviendasBox";
      boxViv.className = "kpi-box";
      boxViv.style.borderTopColor = "#d4a017";
      boxViv.innerHTML = `<small>Viviendas (Aptos + Casas)</small><div id="ejViviendasTotal"><strong>0</strong></div>`;
      kpiCont.insertBefore(boxViv, kpiCont.firstChild);
    }
  }

  const tecInspectora = document.getElementById("tecInspectora");
  if (tecInspectora && !document.getElementById("tecSupervisor")) {
    const pSupTec = document.createElement("div");
    pSupTec.style.marginTop = "4px";
    pSupTec.innerHTML = `<strong>Ingeniero Supervisor Responsable:</strong> <span id="tecSupervisor">—</span>`;
    tecInspectora.parentElement?.insertAdjacentElement("afterend", pSupTec);
  }

  // 7. Leyenda de colores de etiquetas debajo del mapa principal
  const infoCoord = document.getElementById("infoCoordenada");
  if (infoCoord && !document.getElementById("leyendaEtiquetasMapa")) {
    const ley = document.createElement("div");
    ley.id = "leyendaEtiquetasMapa";
    ley.className = "leyenda-etiquetas-mapa";
    ley.innerHTML = `
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#dc2626;border-color:#7f1d1d;"></span><strong>Roja:</strong> Crítico</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#eab308;border-color:#854d0e;"></span><strong>Amarilla:</strong> Alerta</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#16a34a;border-color:#14532d;"></span><strong>Verde:</strong> Habitable / Daño leve</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#ffffff;border-color:#0f172a;"></span><strong>Blanca:</strong> Culminada y entregada</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#64748b;border-color:#334155;"></span><strong>Gris:</strong> Sin etiqueta (Pendiente evaluación CPH)</span>
    `;
    infoCoord.insertAdjacentElement("afterend", ley);
  }

  // 8. Botón y Panel "Editar Obra / Mapa" (para editar obra general, supervisor, módulos y coordenadas)
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (barra && !document.getElementById("btnEditarObraGeneral")) {
    const btnEd = document.createElement("button");
    btnEd.type = "button";
    btnEd.id = "btnEditarObraGeneral";
    btnEd.textContent = "Editar Obra / Mapa";
    const refBtn = document.getElementById("btnToggleNuevaObra");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btnEd, refBtn.nextSibling);
    } else {
      barra.appendChild(btnEd);
    }

    btnEd.addEventListener("click", () => {
      const panel = document.getElementById("panelEditarObraGeneral");
      if (!panel) return;
      if (!obraActual) {
        alert("Selecciona primero una obra.");
        return;
      }
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        poblarFormularioEditarObra(obraActual);
      }
    });
  }

  if (contExtra && !document.getElementById("panelEditarObraGeneral")) {
    const secEd = document.createElement("section");
    secEd.id = "panelEditarObraGeneral";
    secEd.className = "contenedor oculto";
    secEd.innerHTML = `
      <div class="card" style="border-top: 5px solid #0f766e;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Editar Datos Generales, Ingeniero Supervisor y Ubicación en Mapa</h3>
            <small id="editObraSubtitulo" style="color:var(--texto-suave);">—</small>
          </div>
          <button type="button" id="btnCerrarEditarObra" class="secundario">Cerrar</button>
        </div>

        <form id="formEditarObraGeneral" style="margin-top:14px; display:flex; flex-direction:column; gap:14px;">
          <div class="grid-2">
            <div style="grid-column: 1 / -1;">
              <label for="editObraNombre">Nombre de la Obra *</label>
              <input id="editObraNombre" type="text" required style="width:100%;" />
            </div>
            <div>
              <label for="editObraEstado">Entidad Federal *</label>
              <select id="editObraEstado" required style="width:100%;">
                <option value="CARACAS">CARACAS</option>
                <option value="LA GUAIRA">LA GUAIRA</option>
                <option value="MIRANDA">MIRANDA</option>
                <option value="CARABOBO">CARABOBO</option>
                <option value="FALCON">FALCÓN</option>
              </select>
            </div>
            <div>
              <label for="editObraMuni">Municipio / Parroquia</label>
              <input id="editObraMuni" type="text" style="width:100%;" />
            </div>
            <div>
              <label for="editObraRef">Ubicación de Referencia</label>
              <input id="editObraRef" type="text" style="width:100%;" />
            </div>
            <div>
              <label for="editObraSemaforo">Etiqueta de Habitabilidad (Obra General)</label>
              <select id="editObraSemaforo" style="width:100%;"></select>
            </div>
            <div>
              <label for="editObraInicio">Fecha de Inicio</label>
              <input id="editObraInicio" type="date" style="width:100%;" />
            </div>
            <div>
              <label for="editObraCulminacion">Fecha de Culminación Contractual</label>
              <input id="editObraCulminacion" type="date" style="width:100%;" />
            </div>
          </div>

          <div style="padding:12px; border:1px solid var(--borde); border-radius:9px; background:var(--superficie-suave);">
            <strong style="font-size:0.88rem; display:block; margin-bottom:8px;">Responsables y Actores</strong>
            <div class="grid-2">
              <div>
                <label for="editObraSupervisor">Ingeniero Supervisor Responsable</label>
                <select id="editObraSupervisor" style="width:100%;">
                  <option value="">— Selecciona Ingeniero Supervisor —</option>
                </select>
              </div>
              <div>
                <label for="editObraSupervisorManual">Nombre Manual (si no está en lista)</label>
                <input id="editObraSupervisorManual" type="text" style="width:100%;" />
              </div>
              <div>
                <label for="editObraContratista">Empresa Contratista</label>
                <select id="editObraContratista" style="width:100%;"></select>
              </div>
              <div>
                <label for="editObraInspectora">Gerencia Técnica / Inspectora</label>
                <select id="editObraInspectora" style="width:100%;"></select>
              </div>
            </div>
          </div>

          <div style="padding:12px; border:1px solid var(--borde); border-radius:9px; background:var(--superficie-suave);">
            <strong style="font-size:0.88rem; display:block; margin-bottom:8px;">Metas Físicas (Viviendas = Apartamentos + Casas)</strong>
            <div class="kpis-fila">
              <div>
                <label for="editObraEdif">Edificios / Torres / Bloques</label>
                <input id="editObraEdif" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraModulos">Módulos (opcional)</label>
                <input id="editObraModulos" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraAptos">Apartamentos (en edificios)</label>
                <input id="editObraAptos" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraCasas">Casas</label>
                <input id="editObraCasas" type="number" min="0" value="0" style="width:100%;" />
              </div>
              <div>
                <label for="editObraViviendasAuto" style="color:var(--primario);">Total Viviendas (Auto)</label>
                <input id="editObraViviendasAuto" type="number" readonly value="0" style="width:100%; background:#f1f5f9; font-weight:700;" />
              </div>
              <div>
                <label for="editObraPersonal">Personal en Obra</label>
                <input id="editObraPersonal" type="number" min="0" value="0" style="width:100%;" />
              </div>
            </div>
          </div>

          <div style="padding:12px; border:1px solid var(--borde); border-radius:9px; background:var(--superficie-suave);">
            <strong style="font-size:0.88rem; display:block; margin-bottom:6px;">Coordenadas y Ubicación en Mapa (Opcional — Haz clic en el mapa para ubicar)</strong>
            <div class="grid-2">
              <div>
                <label for="editObraLat">Latitud GPS</label>
                <input id="editObraLat" type="number" step="any" placeholder="Opcional (ej. 10.4806)" style="width:100%;" />
              </div>
              <div>
                <label for="editObraLng">Longitud GPS</label>
                <input id="editObraLng" type="number" step="any" placeholder="Opcional (ej. -66.9036)" style="width:100%;" />
              </div>
            </div>
            <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <button type="button" id="btnGpsEditarObra" class="secundario">Usar mi GPS actual</button>
              <button type="button" id="btnLimpiarGpsEditarObra" class="secundario">Limpiar Coordenadas</button>
              <small id="estadoGpsEditarObra" style="color:var(--texto-suave);"></small>
            </div>
            <div id="mapaPickerEditarObra" class="mapa-picker-fvr"></div>
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarEditarObra" style="background:#0f766e;">Guardar Cambios de Obra</button>
            <button type="button" id="btnCancelarEditarObra" class="secundario">Cancelar</button>
          </div>
        </form>
      </div>
    `;
    contExtra.appendChild(secEd);

    actualizarSelectEtiquetas("editObraSemaforo", false);

    pickerEditarObra = crearControlMapaPicker({
      mapElId: "mapaPickerEditarObra",
      latInputId: "editObraLat",
      lngInputId: "editObraLng",
      estadoElId: "editObraEstado",
      limpiarBtnId: "btnLimpiarGpsEditarObra"
    });

    const recalcEditViv = () => {
      const a = Number(document.getElementById("editObraAptos")?.value) || 0;
      const c = Number(document.getElementById("editObraCasas")?.value) || 0;
      const el = document.getElementById("editObraViviendasAuto");
      if (el) el.value = String(a + c);
    };
    document.getElementById("editObraAptos")?.addEventListener("input", recalcEditViv);
    document.getElementById("editObraCasas")?.addEventListener("input", recalcEditViv);

    ["btnCerrarEditarObra", "btnCancelarEditarObra"].forEach((id) => {
      document.getElementById(id)?.addEventListener("click", () => {
        secEd.classList.add("oculto");
      });
    });

    document.getElementById("btnGpsEditarObra")?.addEventListener("click", () => {
      if (!navigator.geolocation) {
        document.getElementById("estadoGpsEditarObra").textContent = "GPS no disponible en este navegador.";
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          document.getElementById("editObraLat").value = pos.coords.latitude.toFixed(6);
          document.getElementById("editObraLng").value = pos.coords.longitude.toFixed(6);
          document.getElementById("estadoGpsEditarObra").textContent = "Coordenadas GPS capturadas.";
          pickerEditarObra?.actualizarPin(pos.coords.latitude, pos.coords.longitude, true, 16);
        },
        () => {
          document.getElementById("estadoGpsEditarObra").textContent = "No se pudo obtener ubicación GPS.";
        }
      );
    });

    document.getElementById("formEditarObraGeneral")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!obraActual) return;
      const selSup = document.getElementById("editObraSupervisor");
      const optSup = selSup?.selectedOptions?.[0];
      const supId = selSup?.value || null;
      const supNombre = supId
        ? (optSup?.getAttribute("data-nombre") || optSup?.textContent || "")
        : document.getElementById("editObraSupervisorManual").value.trim();
      const supTlf = supId ? (optSup?.getAttribute("data-tlf") || null) : null;

      const btn = document.getElementById("btnGuardarEditarObra");
      btn.disabled = true;
      const res = await actualizarObraGeneral(obraActual.id, {
        nombre: document.getElementById("editObraNombre").value,
        estado_geografico: document.getElementById("editObraEstado").value,
        municipio_parroquia: document.getElementById("editObraMuni").value,
        ubicacion_referencia: document.getElementById("editObraRef").value,
        semaforo: document.getElementById("editObraSemaforo").value,
        fecha_inicio: document.getElementById("editObraInicio").value || null,
        fecha_culminacion: document.getElementById("editObraCulminacion").value || null,
        ingeniero_supervisor_id: supId,
        ingeniero_supervisor_nombre: supNombre || null,
        ingeniero_supervisor_telefono: supTlf,
        contratista_id: document.getElementById("editObraContratista").value || null,
        empresa_inspeccion_id: document.getElementById("editObraInspectora").value || null,
        n_edificios: document.getElementById("editObraEdif").value,
        n_modulos: document.getElementById("editObraModulos").value,
        n_apartamentos: document.getElementById("editObraAptos").value,
        n_casas: document.getElementById("editObraCasas").value,
        cantidad_personal: document.getElementById("editObraPersonal").value,
        latitud: document.getElementById("editObraLat").value,
        longitud: document.getElementById("editObraLng").value
      });
      btn.disabled = false;

      if (!res.ok) {
        alert("Error al actualizar la obra: " + (res.error || "Revisa los datos"));
        return;
      }

      alert("Obra y ubicación en mapa actualizadas exitosamente.");
      secEd.classList.add("oculto");
      const idEditado = obraActual.id;
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(idEditado);
    });
  }
}

function poblarFormularioEditarObra(o) {
  if (!o) return;
  document.getElementById("editObraSubtitulo").textContent = `${o.codigo} — ${o.nombre}`;
  document.getElementById("editObraNombre").value = o.nombre || "";
  document.getElementById("editObraEstado").value = o.ubicacion?.estado || "CARACAS";
  document.getElementById("editObraMuni").value = o.ubicacion?.municipioParroquia === "—" ? "" : (o.ubicacion?.municipioParroquia || "");
  document.getElementById("editObraRef").value = o.ubicacion?.referencia === "—" ? "" : (o.ubicacion?.referencia || "");
  document.getElementById("editObraSemaforo").value = claseEtiquetaSegura(o.etiquetaClase);

  const fIni = String(o.cronograma?.inicio || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  const fCul = String(o.cronograma?.culminacion || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  document.getElementById("editObraInicio").value = fIni;
  document.getElementById("editObraCulminacion").value = fCul;

  renderizarSelectSupervisores(catalogos.supervisores, o.actores?.ingenieroSupervisorId || "");
  document.getElementById("editObraSupervisorManual").value = o.actores?.ingenieroSupervisorId
    ? ""
    : (o.actores?.ingenieroSupervisor === "Por asignar" ? "" : (o.actores?.ingenieroSupervisor || ""));
  renderizarSelectContratistas(catalogos.contratistas, o.actores?.contratistaId || "");
  renderizarSelectInspectoras(catalogos.inspectoras, o.actores?.inspectoraId || "");

  document.getElementById("editObraEdif").value = o.metricas?.edificios || 0;
  document.getElementById("editObraModulos").value = o.metricas?.modulos || 0;
  document.getElementById("editObraAptos").value = o.metricas?.apartamentos || 0;
  document.getElementById("editObraCasas").value = o.metricas?.casas || 0;
  document.getElementById("editObraViviendasAuto").value = (o.metricas?.apartamentos || 0) + (o.metricas?.casas || 0);
  document.getElementById("editObraPersonal").value = o.metricas?.personal || 0;

  const latEx = o.ubicacion?.latExacta ?? "";
  const lngEx = o.ubicacion?.lngExacta ?? "";
  document.getElementById("editObraLat").value = latEx !== null ? latEx : "";
  document.getElementById("editObraLng").value = lngEx !== null ? lngEx : "";
  document.getElementById("estadoGpsEditarObra").textContent = "";

  pickerEditarObra?.inicializar(latEx, lngEx, o.ubicacion?.estado || "CARACAS");
}

function aplicarEstilos() {
  document.documentElement.style.setProperty("--primario", estilos.colorPrimario);
  document.documentElement.style.setProperty("--acento", estilos.colorAcento);
  document.body.classList.toggle("tema-oscuro", estilos.tema === "oscuro");

  document.getElementById("topTitulo").textContent = estilos.tituloInstitucional;
  document.getElementById("ejTituloInst").textContent = estilos.tituloInstitucional;
  document.getElementById("ejLema").textContent = estilos.lema;

  document.getElementById("ejSeccionComponentes").classList.toggle("oculto", !estilos.secciones.componentes);
  document.getElementById("ejSeccionFotos").classList.toggle("oculto", !estilos.secciones.fotos);
  document.getElementById("ejSeccionImpacto").classList.toggle("oculto", !estilos.secciones.impacto);
  document.getElementById("tecSeccionBloques").classList.toggle("oculto", !estilos.secciones.bloques);

  document.getElementById("cfgTitulo").value = estilos.tituloInstitucional;
  document.getElementById("cfgLema").value = estilos.lema;
  document.getElementById("cfgColorPrimario").value = estilos.colorPrimario;
  document.getElementById("cfgColorAcento").value = estilos.colorAcento;
  document.getElementById("cfgTema").value = estilos.tema;
  document.getElementById("cfgSecComponentes").checked = estilos.secciones.componentes;
  document.getElementById("cfgSecFotos").checked = estilos.secciones.fotos;
  document.getElementById("cfgSecImpacto").checked = estilos.secciones.impacto;
  document.getElementById("cfgSecBloques").checked = estilos.secciones.bloques;
  refrescarTamanoMapa();
}

function actualizarMapa(o) {
  if (!window.L || !o?.ubicacion) return;
  const lat = Number(o.ubicacion.lat);
  const lng = Number(o.ubicacion.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return;

  if (!mapa) {
    mapa = L.map("mapa").setView([lat, lng], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap"
    }).addTo(mapa);
    capaMarcadores = L.layerGroup().addTo(mapa);
  }
  capaMarcadores.clearLayers();

  const puntosBounds = [[lat, lng]];

  const markerObra = L.marker([lat, lng], {
    icon: crearIconoPinEtiqueta(o.etiquetaClase, true)
  })
    .addTo(capaMarcadores)
    .bindPopup(
      `<strong>${escaparHtml(o.codigo)} — OBRA GENERAL</strong><br/>` +
        `${escaparHtml(o.nombre)}<br/>` +
        `Etiqueta: <strong>${escaparHtml(o.etiqueta)}</strong><br/>` +
        `Viviendas: ${escaparHtml(o.metricas.totalViviendas)} (Aptos: ${escaparHtml(o.metricas.apartamentos)} · Casas: ${escaparHtml(o.metricas.casas)})<br/>` +
        `Ing. Supervisor: ${escaparHtml(o.actores.ingenieroSupervisor)}<br/>` +
        `Avance: <strong>${escaparHtml(o.metricas.avanceTexto)}</strong>`
    );

  // Marcadores individuales por cada Edificio / Torre / Bloque o Casa con coordenadas
  let bloquesConGps = 0;
  for (const b of o.bloques || []) {
    if (b.tieneGps && Number.isFinite(b.lat) && Number.isFinite(b.lng)) {
      bloquesConGps += 1;
      puntosBounds.push([b.lat, b.lng]);
      const modInfo = b.modulos > 0 ? `<br/>Módulos: ${escaparHtml(b.modulos)}` : "";
      L.marker([b.lat, b.lng], {
        icon: crearIconoPinEtiqueta(b.etiquetaClase, false)
      })
        .addTo(capaMarcadores)
        .bindPopup(
          `<strong>${escaparHtml(b.bloque)}</strong> (${escaparHtml(b.tipoUnidad)})<br/>` +
            `Etiqueta: <strong>${escaparHtml(b.etiqueta)}</strong>${modInfo}<br/>` +
            `Viviendas: ${escaparHtml(b.unidadesTotal)} · Culm: ${escaparHtml(b.culminadas)} · Entr: ${escaparHtml(b.entregadas)}<br/>` +
            `Avance: ${escaparHtml(b.avanceTexto)}`
        );
    }
  }

  if (puntosBounds.length > 1) {
    mapa.fitBounds(puntosBounds, { padding: [36, 36], maxZoom: 17 });
  } else {
    mapa.setView([lat, lng], o.ubicacion.esCoordenadaExacta ? 15 : 11);
    markerObra.openPopup();
  }
  refrescarTamanoMapa();

  const extraBloques = bloquesConGps > 0 ? ` · +${bloquesConGps} edificio(s)/casa(s) geolocalizados` : "";
  document.getElementById("infoCoordenada").textContent = o.ubicacion.esCoordenadaExacta
    ? `GPS exacto obra: ${lat.toFixed(5)}, ${lng.toFixed(5)}${extraBloques}`
    : `Centro referencial (${o.ubicacion.estado})${extraBloques}`;
}

function poblarComponentesFormulario(o) {
  const sel = document.getElementById("repComponente");
  if (!sel) return;
  sel.innerHTML =
    `<option value="">General / Sin componente específico</option>` +
    (o.componentes || [])
      .map(
        (c) =>
          `<option value="${escaparHtml(c.id)}">${escaparHtml(c.nombre)} (${escaparHtml(c.porcentaje)}%)</option>`
      )
      .join("");
}

function renderizar(o) {
  if (!o) return;
  obraActual = o;
  poblarComponentesFormulario(o);

  document.getElementById("ejAvance").textContent = o.metricas.avanceTexto;
  const ejEtq = document.getElementById("ejEtiqueta");
  ejEtq.textContent = o.etiqueta;
  ejEtq.className = `badge badge-${claseEtiquetaSegura(o.etiquetaClase)}`;

  document.getElementById("ejId").textContent = o.codigo;
  document.getElementById("ejContratista").textContent = o.actores.contratista;
  const ejSup = document.getElementById("ejSupervisor");
  if (ejSup) ejSup.textContent = o.actores.ingenieroSupervisor;
  document.getElementById("ejEstatus").textContent = o.estatus;
  document.getElementById("ejNombreObra").textContent = o.nombre;
  document.getElementById("ejUbicacion").textContent = `${o.ubicacion.estado} — ${o.ubicacion.municipioParroquia}`;

  const ejViv = document.getElementById("ejViviendasTotal");
  if (ejViv) ejViv.innerHTML = `<strong>${escaparHtml(o.metricas.totalViviendas)}</strong>`;

  const modTxt = o.metricas.modulos > 0 ? ` <small style="display:inline;font-weight:600;color:var(--texto-suave);">(${o.metricas.modulos} mód.)</small>` : "";
  document.getElementById("ejAptos").innerHTML = `<strong>${escaparHtml(o.metricas.apartamentos)}</strong>`;
  document.getElementById("ejEdif").innerHTML = `<strong>${escaparHtml(o.metricas.edificios)}</strong>${modTxt}`;
  document.getElementById("ejCasas").innerHTML = `<strong>${escaparHtml(o.metricas.casas)}</strong>`;
  document.getElementById("ejPersonal").innerHTML = `<strong>${escaparHtml(o.metricas.personal)}</strong>`;

  const imgPrin = document.getElementById("ejFotoPrincipal");
  const urlPrin = urlImagenSegura(o.fotoPrincipal);
  if (urlPrin) {
    imgPrin.src = urlPrin;
    imgPrin.classList.remove("oculto");
  } else {
    imgPrin.removeAttribute("src");
    imgPrin.classList.add("oculto");
  }

  document.getElementById("ejSeccionComponentes").innerHTML = (o.componentes || []).length
    ? o.componentes
        .slice(0, 4)
        .map((c) => {
          const pct = Math.min(100, Math.max(0, Number(c.porcentaje) || 0));
          return `
            <div class="kpi-box">
              <div style="display:flex; justify-content:space-between; font-size:0.85rem;">
                <strong>${escaparHtml(c.nombre)}</strong><span>${escaparHtml(pct)}%</span>
              </div>
              <div class="barra-track"><div class="barra-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        })
        .join("")
    : `<small style="color:var(--texto-suave); grid-column:1/-1;">Sin componentes registrados aún para esta obra.</small>`;

  const fotosValidas = (o.galeriaFotos || []).filter((f) => urlImagenSegura(f.url));
  document.getElementById("ejGaleria").innerHTML = fotosValidas.length
    ? fotosValidas
        .map((f) => `<img src="${escaparHtml(urlImagenSegura(f.url))}" alt="${escaparHtml(f.leyenda || o.nombre)}" />`)
        .join("")
    : `<small style="color:var(--texto-suave); grid-column:1/-1;">Sin evidencias fotográficas adicionales.</small>`;

  document.getElementById("ejFamilias").textContent = o.metricas.familias;
  document.getElementById("ejHabitantes").textContent = o.metricas.habitantes;
  document.getElementById("ejTrabajadores").textContent = o.metricas.personal;

  document.getElementById("tecId").textContent = `${o.codigo} · ID ${o.id}`;
  document.getElementById("tecNombre").textContent = o.nombre;
  document.getElementById("tecUbicacion").textContent = `${o.ubicacion.estado} · ${o.ubicacion.municipioParroquia} · ${o.ubicacion.referencia}`;
  const tecEtq = document.getElementById("tecEtiqueta");
  tecEtq.textContent = o.etiqueta;
  tecEtq.className = `badge badge-${claseEtiquetaSegura(o.etiquetaClase)}`;
  document.getElementById("tecAvance").textContent = `Avance: ${o.metricas.avanceTexto}`;

  document.getElementById("tecContratista").textContent = o.actores.contratista;
  document.getElementById("tecRif").textContent = o.actores.rif;
  document.getElementById("tecInspectora").textContent = o.actores.inspectora;
  const tecSup = document.getElementById("tecSupervisor");
  if (tecSup) {
    tecSup.textContent = `${o.actores.ingenieroSupervisor}${o.actores.ingenieroSupervisorTelefono && o.actores.ingenieroSupervisorTelefono !== "—" ? ` (${o.actores.ingenieroSupervisorTelefono})` : ""}`;
  }
  document.getElementById("tecActoresDetalle").textContent =
    `Inspector: ${o.actores.inspector} (${o.actores.inspectorTelefono}) | Residente: ${o.actores.residente} (${o.actores.residenteTelefono})`;
  document.getElementById("tecVocera").textContent = `${o.actores.vocera} (${o.actores.telefonoVocera})`;

  document.getElementById("tecFechas").textContent =
    `${o.cronograma.inicio} / ${o.cronograma.culminacion} / ${o.cronograma.entrega}`;
  document.getElementById("tecEstatus").textContent = `${o.estatus} · Tipología: ${o.tipologia}`;
  const modTec = o.metricas.modulos > 0 ? `, Módulos: ${o.metricas.modulos}` : "";
  document.getElementById("tecMetas").textContent =
    `Viviendas: ${o.metricas.totalViviendas} (Aptos: ${o.metricas.apartamentos} + Casas: ${o.metricas.casas}) · Edif/Torres/Bloques: ${o.metricas.edificios}${modTec} · Inst: ${o.metricas.instituciones}, Aulas: ${o.metricas.aulas}`;
  document.getElementById("tecFrentes").textContent =
    `${o.tecnico.frentesTrabajo} (Último avance: ${o.cronograma.ultimoAvance})`;
  document.getElementById("tecObservaciones").textContent =
    `${o.objeto} — ${o.evaluacionTexto}`;

  document.getElementById("tecTablaBloques").innerHTML = (o.bloques || []).length
    ? o.bloques
        .map(
          (b) => `
        <tr>
          <td><strong>${escaparHtml(b.bloque)}</strong>${b.modulos > 0 ? `<small style="display:block;color:var(--texto-suave);">${b.modulos} módulo(s)</small>` : ""}</td>
          <td><span class="badge badge-${claseEtiquetaSegura(b.etiquetaClase)}">${escaparHtml(b.etiqueta)}</span></td>
          <td>${escaparHtml(b.clasificacion)}</td>
          <td>${escaparHtml(b.sector)}${b.tieneGps ? `<small style="display:block;color:var(--primario);">GPS: ${b.lat.toFixed(4)}, ${b.lng.toFixed(4)}</small>` : ""}</td>
          <td>${escaparHtml(b.avanceTexto)}</td>
          <td>${escaparHtml(b.hallazgos)}</td>
        </tr>
      `
        )
        .join("")
    : `<tr><td colspan="6">Sin desglose individual por edificio/torre/bloque o casa registrado para esta obra.</td></tr>`;

  actualizarMapa(o);
  emitirEvento("fvr:obra-seleccionada", { obraActual, filtradas, todas });
}

function aplicarFiltros(mantenerId = null) {
  const fEstado = document.getElementById("filtroEstado").value;
  const fEtq = document.getElementById("filtroEtiqueta").value;
  const q = document.getElementById("filtroTexto").value.toLowerCase().trim();

  const auth = window.FVR_AUTH || {};
  const rolEf = auth.rolEfectivo || "";

  filtradas = todas.filter((o) => {
    if (rolEf === "CONTRATISTA") {
      if (!auth.contratistaEfectivoId || Number(o.actores?.contratistaId) !== Number(auth.contratistaEfectivoId)) {
        return false;
      }
    } else if (rolEf === "INSPECCION") {
      if (!auth.inspectoraEfectivaId || Number(o.actores?.inspectoraId) !== Number(auth.inspectoraEfectivaId)) {
        return false;
      }
    }

    if (fEstado && o.ubicacion.estado !== fEstado) return false;
    if (fEtq && claseEtiquetaSegura(o.etiquetaClase) !== fEtq) return false;
    if (
      q &&
      !`${o.codigo} ${o.nombre} ${o.actores.contratista} ${o.actores.ingenieroSupervisor} ${o.ubicacion.municipioParroquia}`
        .toLowerCase()
        .includes(q)
    ) {
      return false;
    }
    return true;
  });

  const sel = document.getElementById("selectorObra");
  sel.innerHTML = filtradas.length
    ? filtradas
        .map(
          (o, i) =>
            `<option value="${i}">${escaparHtml(o.codigo)} — ${escaparHtml(o.ubicacion.estado)} — ${escaparHtml(String(o.nombre || "").slice(0, 75))}</option>`
        )
        .join("")
    : `<option value="">Sin obras en tu cartera / filtro actual</option>`;

  if (filtradas.length > 0) {
    let idxSeleccion = 0;
    if (mantenerId !== null) {
      const encontrado = filtradas.findIndex((x) => Number(x.id) === Number(mantenerId));
      if (encontrado >= 0) idxSeleccion = encontrado;
    }
    sel.value = String(idxSeleccion);
    renderizar(filtradas[idxSeleccion]);
  } else {
    obraActual = null;
    const msgVacio =
      rolEf === "CONTRATISTA" || rolEf === "INSPECCION"
        ? "Sin obras asignadas a tu empresa para el filtro actual"
        : "Sin resultados para el filtro actual";
    document.getElementById("ejNombreObra").textContent = msgVacio;
    document.getElementById("tecNombre").textContent = msgVacio;
    emitirEvento("fvr:obra-seleccionada", { obraActual: null, filtradas: [], todas });
  }
}

export function mostrarVistaPrincipal(vista) {
  const esEjecutiva = vista === "ejecutiva";
  const esTecnica = vista === "tecnica";
  document.getElementById("fichaEjecutiva").classList.toggle("oculto", !esEjecutiva);
  document.getElementById("fichaTecnica").classList.toggle("oculto", !esTecnica);
  document.getElementById("btnVistaEjecutiva").classList.toggle("activo", esEjecutiva);
  document.getElementById("btnVistaTecnica").classList.toggle("activo", esTecnica);
  emitirEvento("fvr:cambiar-vista", { vista });
  refrescarTamanoMapa();
}

function inicializarEventos() {
  ["filtroEstado", "filtroEtiqueta"].forEach((id) =>
    document.getElementById(id).addEventListener("change", () => aplicarFiltros())
  );
  document.getElementById("filtroTexto").addEventListener("input", () => aplicarFiltros());
  document.getElementById("selectorObra").addEventListener("change", (e) => {
    const idx = Number(e.target.value);
    if (!Number.isNaN(idx) && filtradas[idx]) renderizar(filtradas[idx]);
  });

  window.addEventListener("fvr:auth-cambio", (e) => {
    const a = e.detail || window.FVR_AUTH || {};
    const firma = `${a.rolEfectivo || ""}|${a.contratistaEfectivoId || ""}|${a.inspectoraEfectivaId || ""}`;
    if (firma !== ultimaFirmaAuth) {
      ultimaFirmaAuth = firma;
      if (todas.length > 0) {
        aplicarFiltros(obraActual?.id ?? null);
      }
    }
  });

  document.getElementById("btnVistaEjecutiva").addEventListener("click", () => mostrarVistaPrincipal("ejecutiva"));
  document.getElementById("btnVistaTecnica").addEventListener("click", () => mostrarVistaPrincipal("tecnica"));

  document.getElementById("btnTogglePersonalizar").addEventListener("click", () => {
    document.getElementById("panelPersonalizar").classList.toggle("oculto");
    refrescarTamanoMapa();
  });

  document.getElementById("btnToggleReporte").addEventListener("click", () => {
    document.getElementById("panelReporteCampo").classList.toggle("oculto");
    refrescarTamanoMapa();
  });

  const panelNuevaObra = document.getElementById("panelNuevaObra");
  document.getElementById("btnToggleNuevaObra").addEventListener("click", () => {
    panelNuevaObra.classList.toggle("oculto");
    if (!panelNuevaObra.classList.contains("oculto")) {
      const maxNro = todas.reduce((m, o) => {
        const n = Number(String(o.codigo).replace(/\D/g, "")) || 0;
        return n > m ? n : m;
      }, 0);
      document.getElementById("newObraNro").value = maxNro + 1;
      const sem = document.getElementById("newObraSemaforo");
      if (sem && !sem.value) sem.value = "GRIS";
      pickerNuevaObra?.inicializar(
        document.getElementById("newObraLat")?.value || null,
        document.getElementById("newObraLng")?.value || null,
        document.getElementById("newObraEstado")?.value || "CARACAS"
      );
    }
    refrescarTamanoMapa();
  });
  ["btnCerrarNuevaObra", "btnCancelarNuevaObra"].forEach((id) =>
    document.getElementById(id).addEventListener("click", () => {
      panelNuevaObra.classList.add("oculto");
      refrescarTamanoMapa();
    })
  );

  const boxNuevoCon = document.getElementById("boxNuevoContratista");
  document.getElementById("btnMostrarNuevoContratista").addEventListener("click", () =>
    boxNuevoCon.classList.toggle("oculto")
  );
  document.getElementById("btnCancelarNuevoContratista").addEventListener("click", () =>
    boxNuevoCon.classList.add("oculto")
  );

  document.getElementById("btnGuardarNuevoContratista").addEventListener("click", async () => {
    const nombreCon = document.getElementById("newConNombre").value.trim();
    if (!nombreCon) {
      alert("Ingresa el nombre o razón social del contratista.");
      return;
    }
    const res = await crearNuevoContratista({
      nombre: nombreCon,
      rif: document.getElementById("newConRif").value,
      representante: document.getElementById("newConRep").value,
      telefonos: document.getElementById("newConTlf").value,
      correos: document.getElementById("newConCorreo").value
    });
    if (!res.ok) {
      alert("Error creando contratista: " + (res.error || "Revisa los datos"));
      return;
    }
    catalogos.contratistas.push(res.contratista);
    catalogos.contratistas.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    renderizarSelectContratistas(catalogos.contratistas, res.contratista.id);
    ["newConNombre", "newConRif", "newConRep", "newConTlf", "newConCorreo"].forEach((id) => {
      document.getElementById(id).value = "";
    });
    boxNuevoCon.classList.add("oculto");
  });

  const boxNuevaInsp = document.getElementById("boxNuevaInspectora");
  document.getElementById("btnMostrarNuevaInspectora").addEventListener("click", () =>
    boxNuevaInsp.classList.toggle("oculto")
  );
  document.getElementById("btnCancelarNuevaInspectora").addEventListener("click", () =>
    boxNuevaInsp.classList.add("oculto")
  );

  document.getElementById("btnGuardarNuevaInspectora").addEventListener("click", async () => {
    const nombreInsp = document.getElementById("newInspNombre").value.trim();
    if (!nombreInsp) {
      alert("Ingresa el nombre de la Gerencia Técnica o Empresa Inspectora.");
      return;
    }
    const res = await crearNuevaInspectora({ nombre: nombreInsp });
    if (!res.ok) {
      alert("Error creando Gerencia / Inspectora: " + (res.error || "Revisa los datos"));
      return;
    }
    catalogos.inspectoras.push(res.inspectora);
    catalogos.inspectoras.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    renderizarSelectInspectoras(catalogos.inspectoras, res.inspectora.id);
    document.getElementById("newInspNombre").value = "";
    boxNuevaInsp.classList.add("oculto");
  });

  document.getElementById("btnGpsNuevaObra").addEventListener("click", () => {
    if (!navigator.geolocation) {
      document.getElementById("estadoGpsNuevaObra").textContent = "Geolocalización no soportada en este navegador.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        document.getElementById("newObraLat").value = pos.coords.latitude.toFixed(6);
        document.getElementById("newObraLng").value = pos.coords.longitude.toFixed(6);
        document.getElementById("estadoGpsNuevaObra").textContent = "Coordenadas capturadas.";
        pickerNuevaObra?.actualizarPin(pos.coords.latitude, pos.coords.longitude, true, 16);
      },
      () => {
        document.getElementById("estadoGpsNuevaObra").textContent = "No se pudo obtener ubicación GPS.";
      }
    );
  });

  document.getElementById("formNuevaObra").addEventListener("submit", async (e) => {
    e.preventDefault();
    const selSup = document.getElementById("newObraSupervisor");
    const optSup = selSup?.selectedOptions?.[0];
    const supId = selSup?.value || null;
    const supManual = document.getElementById("newObraSupervisorManual")?.value.trim() || "";
    const supNombre = supId ? (optSup?.getAttribute("data-nombre") || optSup?.textContent || "") : supManual;
    const supTlf = supId ? (optSup?.getAttribute("data-tlf") || null) : null;

    if (!supId && !supNombre) {
      alert("Debes asignar un Ingeniero Supervisor responsable de la obra (selecciónalo en la lista o escribe su nombre).");
      selSup?.focus();
      return;
    }

    const res = await crearNuevaObra({
      nro_seguimiento: document.getElementById("newObraNro").value,
      estado_geografico: document.getElementById("newObraEstado").value,
      nombre: document.getElementById("newObraNombre").value,
      municipio_parroquia: document.getElementById("newObraMuni").value,
      ubicacion_referencia: document.getElementById("newObraRef").value,
      objeto: document.getElementById("newObraObjeto").value,
      estado_obra: document.getElementById("newObraEstadoObra")?.value || null,
      semaforo: document.getElementById("newObraSemaforo").value || "GRIS",
      evaluacion_texto: document.getElementById("newObraEvaluacion").value,
      fecha_inicio: document.getElementById("newObraInicio").value || null,
      fecha_culminacion: document.getElementById("newObraCulminacion").value || null,
      frentes_trabajo: document.getElementById("newObraFrentes").value,
      contratista_id: document.getElementById("newObraContratista").value || null,
      empresa_inspeccion_id: document.getElementById("newObraInspectora").value || null,
      ingeniero_supervisor_id: supId,
      ingeniero_supervisor_nombre: supNombre || null,
      ingeniero_supervisor_telefono: supTlf,
      residente_nombre: document.getElementById("newObraResidente").value,
      residente_telefono: document.getElementById("newObraResidenteTlf").value,
      inspector_contacto: document.getElementById("newObraInspector").value,
      inspector_telefono: document.getElementById("newObraInspectorTlf").value,
      vocera_comunal: document.getElementById("newObraVocera").value,
      vocera_telefono: document.getElementById("newObraVoceraTlf").value,
      n_casas: document.getElementById("newObraCasas").value,
      n_apartamentos: document.getElementById("newObraAptos").value,
      n_edificios: document.getElementById("newObraEdif").value,
      n_modulos: document.getElementById("newObraModulos")?.value || 0,
      n_instituciones: document.getElementById("newObraInst").value,
      n_aulas: document.getElementById("newObraAulas").value,
      cantidad_personal: document.getElementById("newObraPersonal").value,
      familias_beneficiadas: document.getElementById("newObraFamilias").value,
      habitantes_beneficiados: document.getElementById("newObraHabitantes").value,
      latitud: document.getElementById("newObraLat").value,
      longitud: document.getElementById("newObraLng").value
    });

    if (!res.ok) {
      alert("Error al guardar la obra: " + (res.error || "Revisa los campos"));
      return;
    }

    alert(
      res.offline
        ? "Sin conexión: obra guardada en cola local."
        : "Obra creada exitosamente en Supabase con su Ingeniero Supervisor asignado."
    );

    e.target.reset();
    panelNuevaObra.classList.add("oculto");
    refrescarTamanoMapa();

    if (!res.offline) {
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(res.obra?.id ?? null);
    }
  });

  document.getElementById("btnUsarGps").addEventListener("click", () => {
    if (!navigator.geolocation) {
      document.getElementById("estadoGps").textContent = "Geolocalización no soportada en este navegador.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coordsGpsActuales = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        document.getElementById("estadoGps").textContent =
          `GPS listo: ${coordsGpsActuales.lat.toFixed(5)}, ${coordsGpsActuales.lng.toFixed(5)}`;
      },
      () => {
        document.getElementById("estadoGps").textContent = "No se pudo obtener GPS.";
      }
    );
  });

  document.getElementById("formReporteCampo").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!obraActual) {
      alert("Selecciona primero una obra válida.");
      return;
    }
    const idObraEditada = obraActual.id;
    const res = await registrarAvanceDiario({
      obra_id: idObraEditada,
      componente_id: document.getElementById("repComponente").value || null,
      avance_acumulado_pct: Number(document.getElementById("repAvance").value),
      descripcion: document.getElementById("repDescripcion").value,
      latitud: coordsGpsActuales.lat,
      longitud: coordsGpsActuales.lng
    });
    if (!res?.ok && !res?.offline) {
      alert("Error al guardar el avance: " + (res?.error || "Revisa los datos"));
      return;
    }
    alert(
      res.offline
        ? "Sin conexión: avance guardado en cola local y se enviará al recuperar señal."
        : "Avance registrado en Supabase."
    );
    e.target.reset();
    coordsGpsActuales = { lat: null, lng: null };
    document.getElementById("estadoGps").textContent = "";
    document.getElementById("panelReporteCampo").classList.add("oculto");
    refrescarTamanoMapa();

    if (!res.offline) {
      const recarga = await cargarSistemaFVR();
      todas = recarga.obras || [];
      aplicarFiltros(idObraEditada);
    }
  });

  document.getElementById("btnGuardarEstilo").addEventListener("click", () => {
    estilos = {
      tituloInstitucional: document.getElementById("cfgTitulo").value,
      lema: document.getElementById("cfgLema").value,
      colorPrimario: document.getElementById("cfgColorPrimario").value,
      colorAcento: document.getElementById("cfgColorAcento").value,
      tema: document.getElementById("cfgTema").value,
      secciones: {
        componentes: document.getElementById("cfgSecComponentes").checked,
        fotos: document.getElementById("cfgSecFotos").checked,
        impacto: document.getElementById("cfgSecImpacto").checked,
        bloques: document.getElementById("cfgSecBloques").checked
      }
    };
    guardarEstilos(estilos);
    aplicarEstilos();
  });

  document.getElementById("btnRestablecerEstilo").addEventListener("click", () => {
    estilos = { ...ESTILOS_DEFECTO, secciones: { ...ESTILOS_DEFECTO.secciones } };
    guardarEstilos(estilos);
    aplicarEstilos();
  });
}

async function iniciarAplicacion() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("No se pudo registrar el Service Worker:", err);
    });
  }

  adaptarInterfazAjustesIntegrales();
  aplicarEstilos();
  inicializarEventos();

  try {
    catalogos = await cargarCatalogosFVR();
    renderizarSelectContratistas(catalogos.contratistas);
    renderizarSelectInspectoras(catalogos.inspectoras);
    renderizarSelectSupervisores(catalogos.supervisores);
  } catch (err) {
    console.warn("Error cargando catálogos:", err);
  }

  try {
    const { obras, desdeCache } = await cargarSistemaFVR();
    todas = obras || [];
    const pendientes = contarPendientesOffline();
    document.getElementById("estadoConexion").textContent = desdeCache
      ? `Modo offline (${todas.length} obras en caché · ${pendientes} pendientes por sincronizar)`
      : `Conectado a Supabase (${todas.length} obras cargadas)`;
  } catch (err) {
    console.warn("Error cargando obras:", err);
    todas = [];
    document.getElementById("estadoConexion").textContent = "Error al conectar con Supabase";
  }

  const authIni = window.FVR_AUTH || {};
  ultimaFirmaAuth = `${authIni.rolEfectivo || ""}|${authIni.contratistaEfectivoId || ""}|${authIni.inspectoraEfectivaId || ""}`;
  aplicarFiltros();
  emitirEvento("fvr:datos-cargados", { todas, filtradas, obraActual, catalogos });
}

iniciarAplicacion();
