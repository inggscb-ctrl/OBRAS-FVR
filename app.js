// app.js — Controlador Principal FVR (24 Estados/335 Municipios, Supervisores restringidos, Tipo/Uso de Obra, Certificados CPH/FVR, Botón Mapa, Popups sin ceros, Sin "Autoridad Única", Vista Ejecutiva CARTO + Satélite/Híbrido Esri + OSM opcionales)
import {
  cargarSistemaFVR,
  cargarCatalogosFVR,
  crearNuevaObra,
  actualizarObraGeneral,
  crearNuevoContratista,
  crearNuevaInspectora,
  crearNuevoSupervisor,
  registrarAvanceDiario,
  contarPendientesOffline,
  obtenerEstilos,
  guardarEstilos,
  ESTILOS_DEFECTO
} from "./supabase-api.js";
import {
  VE_COORDENADAS_ESTADOS,
  CATEGORIAS_TIPO_OBRA,
  USOS_OBRA_CATALOGO,
  normalizarEstadoVE,
  poblarSelectEstadosVE,
  poblarSelectMunicipiosVE
} from "./ve-geo.js";

const ETIQUETAS_VALIDAS = new Set(["ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS", "NEGRO", "NEUTRO"]);

// Solo estos 5 perfiles pueden asignar o cambiar al Ingeniero Supervisor:
// Super Admin, Presidenta, Directora de Contrataciones (Ing. Siboney Tineo),
// Unidad de Contrataciones y Director de Ejecución de Seguimiento y Control (Ing. Osmel Mejías)
const ROLES_ASIGNAR_SUPERVISOR = new Set([
  "SUPER_ADMIN",
  "PRESIDENCIA",
  "DIRECTORA_CONTRATACIONES",
  "UNIDAD_CONTRATACIONES",
  "DIRECTOR_GENERAL"
]);

const COLORES_ETIQUETA = {
  ROJO: { fill: "#dc2626", stroke: "#7f1d1d" },
  AMARILLO: { fill: "#eab308", stroke: "#854d0e" },
  VERDE: { fill: "#16a34a", stroke: "#14532d" },
  BLANCA: { fill: "#ffffff", stroke: "#0f172a" },
  GRIS: { fill: "#64748b", stroke: "#334155" },
  NEGRO: { fill: "#0f172a", stroke: "#475569" }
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
  puedeAsignarSupervisor: () => {
    const rol = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
    return ROLES_ASIGNAR_SUPERVISOR.has(rol);
  },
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

function textoEmisorPorColor(color) {
  const c = String(color || "GRIS").toUpperCase();
  if (c === "BLANCA") return "Emisor: Fundación Venezuela Renace (Certificado de Habitabilidad — Viviendas Intervenidas)";
  if (["ROJO", "AMARILLO", "VERDE"].includes(c)) return "Emisor: Comisión Presidencial de Habitabilidad (CPH)";
  return "Sin etiqueta asignada — Pendiente evaluación por la Comisión Presidencial de Habitabilidad";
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

// Capas cartográficas: Vista Ejecutiva Limpia (CARTO) por defecto + Satélite/Híbrido (Esri) y Vial Detallado (OSM)
function agregarCapasBaseMapa(instanciaMapa, { collapsed = false } = {}) {
  const capaEjecutiva = L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    attribution: "&copy; OpenStreetMap &copy; CARTO",
    subdomains: "abcd",
    maxNativeZoom: 19,
    maxZoom: 20
  });

  const capaHibrida = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; Esri, Maxar, Earthstar Geographics",
      maxNativeZoom: 18,
      maxZoom: 20,
      zIndex: 1
    }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 18,
      maxZoom: 20,
      zIndex: 2
    }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 18,
      maxZoom: 20,
      zIndex: 3
    })
  ]);

  const capaSatelitePuro = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    attribution: "&copy; Esri, Maxar, Earthstar Geographics",
    maxNativeZoom: 18,
    maxZoom: 20
  });

  const capaOSMDetallado = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap",
    maxNativeZoom: 19,
    maxZoom: 20
  });

  capaEjecutiva.addTo(instanciaMapa);
  L.control.layers(
    {
      "Vista Sencilla (Ejecutiva)": capaEjecutiva,
      "Híbrido (Satélite + Calles)": capaHibrida,
      "Satélite Puro": capaSatelitePuro,
      "Mapa Vial Detallado (OSM)": capaOSMDetallado
    },
    null,
    { position: "topright", collapsed }
  ).addTo(instanciaMapa);
}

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

    const estNorm = normalizarEstadoVE(estadoGeo);
    const [dLat, dLng] = VE_COORDENADAS_ESTADOS[estNorm] || [10.4806, -66.9036];
    const tiene =
      Number.isFinite(Number(latIni)) &&
      latIni !== null &&
      latIni !== "" &&
      Number.isFinite(Number(lngIni)) &&
      lngIni !== null &&
      lngIni !== "";

    if (!mapInst) {
      mapInst = L.map(mapElId, { maxZoom: 20 }).setView(tiene ? [Number(latIni), Number(lngIni)] : [dLat, dLng], tiene ? 15 : 10);
      agregarCapasBaseMapa(mapInst, { collapsed: true });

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
            const [sLat, sLng] = VE_COORDENADAS_ESTADOS[normalizarEstadoVE(ev.target.value)] || [10.4806, -66.9036];
            mapInst.setView([sLat, sLng], 10);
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
      mapInst.setView([dLat, dLng], 10);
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

// En la lista desplegable de Supervisores SOLO mostramos el nombre
function renderizarSelectSupervisores(lista, seleccionadoId = "") {
  ["newObraSupervisor", "editObraSupervisor"].forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = seleccionadoId !== "" ? String(seleccionadoId) : sel.value;
    sel.innerHTML =
      `<option value="">— Selecciona Ingeniero Supervisor —</option>` +
      (lista || [])
        .map(
          (s) =>
            `<option value="${escaparHtml(s.id)}" data-nombre="${escaparHtml(s.nombre)}" data-tlf="${escaparHtml(s.telefono || "")}" data-profile="${escaparHtml(s.profile_id || "")}">${escaparHtml(s.nombre)}</option>`
        )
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
    `<option value="ROJO">ROJA — Crítico / Daño severo (CPH)</option>`,
    `<option value="AMARILLO">AMARILLA — Alerta / Daño moderado (CPH)</option>`,
    `<option value="VERDE">VERDE — Habitable / Daño leve (CPH)</option>`,
    `<option value="BLANCA">BLANCA — Certificado de Habitabilidad FVR (Culminada y entregada)</option>`
  ];
  sel.innerHTML = opciones.join("");
  if (valPrev && Array.from(sel.options).some((o) => o.value === valPrev)) {
    sel.value = valPrev;
  } else if (!incluirTodos) {
    sel.value = "GRIS";
  }
}

function separarMunicipioParroquia(texto) {
  const s = String(texto || "").trim();
  if (!s || s === "—") return { municipio: "", parroquia: "" };
  const partes = s.split("/");
  return {
    municipio: (partes[0] || "").trim(),
    parroquia: partes.slice(1).join("/").trim()
  };
}

function actualizarLabelsPorRol() {
  const rol = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
  const esContrataciones = rol === "UNIDAD_CONTRATACIONES" || rol === "DIRECTORA_CONTRATACIONES";
  const textoCulm = esContrataciones ? "Fecha de Culminación" : "Fecha de Culminación Contractual";

  const lblNewCulm = document.getElementById("newObraCulminacion")?.closest("div")?.querySelector("label");
  if (lblNewCulm) lblNewCulm.textContent = textoCulm;
  const lblEditCulm = document.querySelector('label[for="editObraCulminacion"]');
  if (lblEditCulm) lblEditCulm.textContent = textoCulm;

  // Control de quién puede asignar Supervisor en Editar Obra
  const puedeSup = ROLES_ASIGNAR_SUPERVISOR.has(rol);
  const selEditSup = document.getElementById("editObraSupervisor");
  const notaSupEdit = document.getElementById("notaPermisoSupEdit");
  if (selEditSup) selEditSup.disabled = !puedeSup;
  if (notaSupEdit) {
    notaSupEdit.textContent = puedeSup
      ? "Autorizado para asignar Ingeniero Supervisor (Unidad/Directora de Contrataciones, Presidencia o Director de Ejecución de Seguimiento y Control)."
      : "Solo la Unidad de Contrataciones, la Presidenta, la Ing. Siboney Tineo (Directora de Contrataciones) o el Ing. Osmel Mejías (Director de Seguimiento y Control) pueden asignar al Ingeniero Supervisor.";
  }

  // Etiqueta del botón de ubicación (Opcional en Contrataciones, Obligatorio para Supervisor)
  const esSupervisor = rol === "INGENIERO_SUPERVISOR";
  const btnUbiEdit = document.getElementById("btnToggleMapaEditObra");
  if (btnUbiEdit) {
    btnUbiEdit.textContent = esSupervisor
      ? "Agregar / Seleccionar Ubicación en Mapa (Obligatorio para Supervisor)"
      : "Agregar / Seleccionar Ubicación en Mapa (Opcional)";
  }
}

function adaptarInterfazAjustesIntegrales() {
  // 1. Actualizar filtro superior de estados y selects de estados con los 24 estados de Venezuela
  poblarSelectEstadosVE(document.getElementById("filtroEstado"), { incluirTodos: true });
  poblarSelectEstadosVE(document.getElementById("newObraEstado"), { incluirTodos: false, valorActual: "CARACAS" });

  // 2. Convertir Municipio / Parroquia de + Nueva Obra en Desplegable de Municipios (335) + Parroquia opcional
  const inpMuniOld = document.getElementById("newObraMuni");
  if (inpMuniOld && !document.getElementById("newObraMunicipioSel")) {
    const wrapMuni = inpMuniOld.closest("div");
    if (wrapMuni) {
      wrapMuni.innerHTML = `
        <label for="newObraMunicipioSel">Municipio *</label>
        <select id="newObraMunicipioSel" required style="width:100%;"></select>
        <input id="newObraParroquia" type="text" placeholder="Parroquia / Sector (opcional)" style="width:100%; margin-top:6px;" />
      `;
      const selEst = document.getElementById("newObraEstado");
      const selMun = document.getElementById("newObraMunicipioSel");
      poblarSelectMunicipiosVE(selMun, selEst?.value || "CARACAS");
      selEst?.addEventListener("change", () => poblarSelectMunicipiosVE(selMun, selEst.value));
    }
  }

  // 3. Actualizar etiquetas (Roja, Amarilla, Verde, Blanca, Gris) y agregar N° de Certificado en + Nueva Obra
  actualizarSelectEtiquetas("filtroEtiqueta", true);
  actualizarSelectEtiquetas("newObraSemaforo", false);

  const selNewSem = document.getElementById("newObraSemaforo");
  if (selNewSem && !document.getElementById("newObraCertificado")) {
    const divCert = document.createElement("div");
    divCert.innerHTML = `
      <label for="newObraCertificado">N° de Certificado de Etiqueta (opcional)</label>
      <input id="newObraCertificado" type="text" placeholder="Ej. CPH-2026-014 o FVR-HAB-009" style="width:100%;" />
      <small id="newObraEmisorHint" style="display:block; margin-top:3px; color:var(--texto-suave);">${textoEmisorPorColor("GRIS")}</small>
    `;
    selNewSem.closest("div")?.insertAdjacentElement("afterend", divCert);

    selNewSem.addEventListener("change", () => {
      const hint = document.getElementById("newObraEmisorHint");
      if (hint) hint.textContent = textoEmisorPorColor(selNewSem.value);
    });
  }

  // 4. Agregar Tipo de Obra (Habitabilidad / Servicios / etc.) y Uso de Edificación en + Nueva Obra
  const inpNombreNueva = document.getElementById("newObraNombre");
  if (inpNombreNueva && !document.getElementById("newObraCategoria")) {
    const divTipo = document.createElement("div");
    divTipo.innerHTML = `
      <label for="newObraCategoria">Tipo de Obra *</label>
      <select id="newObraCategoria" required style="width:100%;">
        ${CATEGORIAS_TIPO_OBRA.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join("")}
      </select>
    `;
    const divUso = document.createElement("div");
    divUso.innerHTML = `
      <label for="newObraUso">Uso / Destino de la Obra *</label>
      <select id="newObraUso" required style="width:100%;">
        ${USOS_OBRA_CATALOGO.map((u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`).join("")}
      </select>
    `;
    const wrapNom = inpNombreNueva.closest("div");
    wrapNom?.insertAdjacentElement("afterend", divUso);
    wrapNom?.insertAdjacentElement("afterend", divTipo);
  }

  // 5. Ocultar Fecha de Entrega en + Nueva Obra (solo Inicio y Culminación)
  const inpEntrega = document.getElementById("newObraEntrega");
  if (inpEntrega) {
    inpEntrega.closest("div")?.classList.add("oculto");
  }

  // 6. Inyectar selector de Ingeniero Supervisor + botón "+ Nuevo Supervisor" en + Nueva Obra
  const selInsp = document.getElementById("newObraInspectora");
  if (selInsp && !document.getElementById("newObraSupervisor")) {
    const colSupervisor = document.createElement("div");
    colSupervisor.style.gridColumn = "1 / -1";
    colSupervisor.style.padding = "10px 12px";
    colSupervisor.style.borderRadius = "8px";
    colSupervisor.style.background = "rgba(15, 44, 89, 0.05)";
    colSupervisor.style.border = "1px solid var(--borde)";
    colSupervisor.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:5px;">
        <label for="newObraSupervisor" style="color:var(--primario); font-weight:700; margin:0;">
          Ingeniero Supervisor Responsable de la Obra *
        </label>
        <button type="button" id="btnMostrarNuevoSupervisor" class="secundario" style="padding:3px 9px; font-size:0.78rem;">
          + Nuevo Supervisor
        </button>
      </div>
      <select id="newObraSupervisor" required style="width:100%;">
        <option value="">— Selecciona Ingeniero Supervisor —</option>
      </select>
      <small style="color:var(--texto-suave); display:block; margin-top:4px;">
        Asignación autorizada solo a: Unidad de Contrataciones, Presidencia, Directora de Contrataciones (Ing. Siboney Tineo) y Director de Seguimiento y Control (Ing. Osmel Mejías).
      </small>

      <div id="boxNuevoSupervisor" class="oculto" style="margin-top:10px; padding:12px; border:1px dashed var(--primario); border-radius:8px; background:var(--superficie);">
        <strong style="display:block; font-size:0.86rem; margin-bottom:8px; color:var(--primario);">Registrar Nuevo Ingeniero Supervisor en el Directorio</strong>
        <div class="grid-2" style="gap:8px;">
          <div>
            <label for="newSupNombre">Nombre y Apellido *</label>
            <input id="newSupNombre" type="text" placeholder="Ej. Ing. Carlos Pérez" style="width:100%;" />
          </div>
          <div>
            <label for="newSupCedula">Cédula *</label>
            <input id="newSupCedula" type="text" placeholder="Ej. V-12345678" style="width:100%;" />
          </div>
          <div>
            <label for="newSupTlf">Teléfono *</label>
            <input id="newSupTlf" type="text" placeholder="Ej. 0414-0000000" style="width:100%;" />
          </div>
          <div>
            <label for="newSupCiv">Número CIV</label>
            <input id="newSupCiv" type="text" placeholder="Ej. CIV-145230" style="width:100%;" />
          </div>
          <div style="grid-column: 1 / -1;">
            <label for="newSupCorreo">Correo Electrónico</label>
            <input id="newSupCorreo" type="email" placeholder="supervisor@fvr.gob.ve" style="width:100%;" />
          </div>
        </div>
        <div style="margin-top:10px; display:flex; gap:8px;">
          <button type="button" id="btnGuardarNuevoSupervisor" style="background:#16a34a; padding:6px 12px;">Guardar Supervisor</button>
          <button type="button" id="btnCancelarNuevoSupervisor" class="secundario" style="padding:6px 12px;">Cancelar</button>
        </div>
      </div>
    `;
    const gridActores = selInsp.closest(".grid-2");
    if (gridActores) {
      gridActores.insertBefore(colSupervisor, gridActores.firstChild);
    }

    const boxSup = document.getElementById("boxNuevoSupervisor");
    document.getElementById("btnMostrarNuevoSupervisor")?.addEventListener("click", () => boxSup?.classList.toggle("oculto"));
    document.getElementById("btnCancelarNuevoSupervisor")?.addEventListener("click", () => boxSup?.classList.add("oculto"));
    document.getElementById("btnGuardarNuevoSupervisor")?.addEventListener("click", async () => {
      const nom = document.getElementById("newSupNombre").value.trim();
      if (!nom) {
        alert("Ingresa el Nombre y Apellido del Ingeniero Supervisor.");
        return;
      }
      const res = await crearNuevoSupervisor({
        nombre: nom,
        cedula: document.getElementById("newSupCedula").value,
        telefono: document.getElementById("newSupTlf").value,
        civ: document.getElementById("newSupCiv").value,
        correo: document.getElementById("newSupCorreo").value
      });
      if (!res.ok) {
        alert("Error creando supervisor: " + (res.error || "Verifica los datos"));
        return;
      }
      catalogos.supervisores.push(res.supervisor);
      catalogos.supervisores.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
      renderizarSelectSupervisores(catalogos.supervisores, res.supervisor.id);
      ["newSupNombre", "newSupCedula", "newSupTlf", "newSupCiv", "newSupCorreo"].forEach((id) => {
        document.getElementById(id).value = "";
      });
      boxSup?.classList.add("oculto");
      alert("Ingeniero Supervisor registrado y seleccionado.");
    });
  }

  // 7. Metas Físicas en + Nueva Obra (Edificios/Torres/Bloques, Módulos, Apartamentos, Casas y Total Viviendas auto)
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

  // 8. Botón "Agregar Ubicación en Mapa (Opcional)" dentro de + Nueva Obra
  const btnGps = document.getElementById("btnGpsNuevaObra");
  if (btnGps && !document.getElementById("btnToggleMapaNuevaObra")) {
    const btnToggleMap = document.createElement("button");
    btnToggleMap.type = "button";
    btnToggleMap.id = "btnToggleMapaNuevaObra";
    btnToggleMap.className = "secundario";
    btnToggleMap.style.borderColor = "#0284c7";
    btnToggleMap.style.color = "#0369a1";
    btnToggleMap.textContent = "Agregar Ubicación en Mapa (Opcional)";
    btnGps.insertAdjacentElement("beforebegin", btnToggleMap);

    const btnLim = document.createElement("button");
    btnLim.type = "button";
    btnLim.id = "btnLimpiarGpsNuevaObra";
    btnLim.className = "secundario";
    btnLim.textContent = "Limpiar Coordenadas";
    btnLim.style.marginLeft = "6px";
    btnGps.insertAdjacentElement("afterend", btnLim);

    const wrapMap = document.createElement("div");
    wrapMap.id = "wrapMapaNuevaObra";
    wrapMap.className = "oculto";
    wrapMap.style.marginTop = "10px";
    wrapMap.innerHTML = `
      <small style="display:block; color:var(--texto-suave); margin-bottom:4px;">
        Haz clic en el mapa para fijar el punto exacto de la obra, arrastra el pin o usa tu GPS actual.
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

    btnToggleMap.addEventListener("click", () => {
      wrapMap.classList.toggle("oculto");
      if (!wrapMap.classList.contains("oculto")) {
        pickerNuevaObra.inicializar(
          document.getElementById("newObraLat")?.value || null,
          document.getElementById("newObraLng")?.value || null,
          document.getElementById("newObraEstado")?.value || "CARACAS"
        );
      }
    });
  }

  // 9. Agregar Ingeniero Supervisor, Tipo/Uso y Total Viviendas en Ficha Ejecutiva y Técnica
  const ejContratista = document.getElementById("ejContratista");
  if (ejContratista && !document.getElementById("ejSupervisor")) {
    const pSup = document.createElement("div");
    pSup.style.fontSize = "0.84rem";
    pSup.style.marginTop = "4px";
    pSup.innerHTML = `Ing. Supervisor: <strong id="ejSupervisor">—</strong>`;
    ejContratista.parentElement?.insertAdjacentElement("afterend", pSup);

    const pTipo = document.createElement("div");
    pTipo.style.fontSize = "0.8rem";
    pTipo.style.marginTop = "4px";
    pTipo.style.opacity = "0.92";
    pTipo.innerHTML = `Tipo / Uso: <strong id="ejTipoUso">—</strong>`;
    pSup.insertAdjacentElement("afterend", pTipo);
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

  // 10. Leyenda de colores de etiquetas debajo del mapa principal
  const infoCoord = document.getElementById("infoCoordenada");
  if (infoCoord && !document.getElementById("leyendaEtiquetasMapa")) {
    const ley = document.createElement("div");
    ley.id = "leyendaEtiquetasMapa";
    ley.className = "leyenda-etiquetas-mapa";
    ley.innerHTML = `
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#dc2626;border-color:#7f1d1d;"></span><strong>Roja (CPH):</strong> Crítico</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#eab308;border-color:#854d0e;"></span><strong>Amarilla (CPH):</strong> Alerta</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#16a34a;border-color:#14532d;"></span><strong>Verde (CPH):</strong> Habitable</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#ffffff;border-color:#0f172a;"></span><strong>Blanca (Cert. FVR):</strong> Culminada y entregada</span>
      <span class="leyenda-etq-item"><span class="punto-etq" style="background:#64748b;border-color:#334155;"></span><strong>Gris:</strong> Pendiente evaluación CPH</span>
    `;
    infoCoord.insertAdjacentElement("afterend", ley);
  }

  // 11. Botón y Panel "Editar Obra / Mapa"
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
            <h3 style="margin:0;">Editar Datos Generales, Certificado de Etiqueta, Supervisor y Ubicación</h3>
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
              <label for="editObraCategoria">Tipo de Obra *</label>
              <select id="editObraCategoria" required style="width:100%;">
                ${CATEGORIAS_TIPO_OBRA.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="editObraUso">Uso / Destino de la Obra *</label>
              <select id="editObraUso" required style="width:100%;">
                ${USOS_OBRA_CATALOGO.map((u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="editObraEstado">Entidad Federal *</label>
              <select id="editObraEstado" required style="width:100%;"></select>
            </div>
            <div>
              <label for="editObraMunicipioSel">Municipio *</label>
              <select id="editObraMunicipioSel" required style="width:100%;"></select>
            </div>
            <div>
              <label for="editObraParroquia">Parroquia / Sector</label>
              <input id="editObraParroquia" type="text" style="width:100%;" />
            </div>
            <div>
              <label for="editObraRef">Ubicación de Referencia</label>
              <input id="editObraRef" type="text" style="width:100%;" />
            </div>
            <div>
              <label for="editObraSemaforo">Etiqueta de Habitabilidad (Color)</label>
              <select id="editObraSemaforo" style="width:100%;"></select>
            </div>
            <div>
              <label for="editObraCertificado">N° de Certificado de Etiqueta</label>
              <input id="editObraCertificado" type="text" placeholder="Ej. CPH-2026-014 o FVR-HAB-009" style="width:100%;" />
              <small id="editObraEmisorHint" style="display:block; margin-top:3px; color:var(--texto-suave);"></small>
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
              <div style="grid-column: 1 / -1;">
                <label for="editObraSupervisor">Ingeniero Supervisor Responsable</label>
                <select id="editObraSupervisor" style="width:100%;">
                  <option value="">— Selecciona Ingeniero Supervisor —</option>
                </select>
                <small id="notaPermisoSupEdit" style="display:block; margin-top:4px; color:var(--texto-suave);"></small>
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
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong style="font-size:0.88rem;">Coordenadas y Ubicación en Mapa</strong>
              <button type="button" id="btnToggleMapaEditObra" class="secundario" style="border-color:#0f766e; color:#0f766e;">
                Agregar / Seleccionar Ubicación en Mapa
              </button>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="editObraLat">Latitud GPS</label>
                <input id="editObraLat" type="number" step="any" placeholder="Ej. 10.4806" style="width:100%;" />
              </div>
              <div>
                <label for="editObraLng">Longitud GPS</label>
                <input id="editObraLng" type="number" step="any" placeholder="Ej. -66.9036" style="width:100%;" />
              </div>
            </div>
            <div id="wrapMapaEditObra" class="oculto" style="margin-top:8px;">
              <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <button type="button" id="btnGpsEditarObra" class="secundario">Usar mi GPS actual</button>
                <button type="button" id="btnLimpiarGpsEditarObra" class="secundario">Limpiar Coordenadas</button>
                <small id="estadoGpsEditarObra" style="color:var(--texto-suave);"></small>
              </div>
              <div id="mapaPickerEditarObra" class="mapa-picker-fvr"></div>
            </div>
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarEditarObra" style="background:#0f766e;">Guardar Cambios de Obra</button>
            <button type="button" id="btnCancelarEditarObra" class="secundario">Cancelar</button>
          </div>
        </form>
      </div>
    `;
    contExtra.appendChild(secEd);

    poblarSelectEstadosVE(document.getElementById("editObraEstado"), { incluirTodos: false });
    actualizarSelectEtiquetas("editObraSemaforo", false);

    document.getElementById("editObraEstado")?.addEventListener("change", (ev) => {
      poblarSelectMunicipiosVE(document.getElementById("editObraMunicipioSel"), ev.target.value);
    });

    document.getElementById("editObraSemaforo")?.addEventListener("change", (ev) => {
      const hint = document.getElementById("editObraEmisorHint");
      if (hint) hint.textContent = textoEmisorPorColor(ev.target.value);
    });

    pickerEditarObra = crearControlMapaPicker({
      mapElId: "mapaPickerEditarObra",
      latInputId: "editObraLat",
      lngInputId: "editObraLng",
      estadoElId: "editObraEstado",
      limpiarBtnId: "btnLimpiarGpsEditarObra"
    });

    document.getElementById("btnToggleMapaEditObra")?.addEventListener("click", () => {
      const wrap = document.getElementById("wrapMapaEditObra");
      if (!wrap) return;
      wrap.classList.toggle("oculto");
      if (!wrap.classList.contains("oculto")) {
        pickerEditarObra.inicializar(
          document.getElementById("editObraLat")?.value || null,
          document.getElementById("editObraLng")?.value || null,
          document.getElementById("editObraEstado")?.value || "CARACAS"
        );
      }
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
      document.getElementById(id)?.addEventListener("click", () => secEd.classList.add("oculto"));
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

      const rolEf = String(window.FVR_AUTH?.rolEfectivo || "").toUpperCase();
      const latVal = document.getElementById("editObraLat").value.trim();
      const lngVal = document.getElementById("editObraLng").value.trim();

      // Ubicación obligatoria para el Ingeniero Supervisor responsable
      if (rolEf === "INGENIERO_SUPERVISOR" && (!latVal || !lngVal)) {
        alert("Como Ingeniero Supervisor responsable, la ubicación en el mapa (Latitud y Longitud) es obligatoria para guardar los detalles de la obra.");
        document.getElementById("wrapMapaEditObra")?.classList.remove("oculto");
        pickerEditarObra?.inicializar(null, null, document.getElementById("editObraEstado")?.value || "CARACAS");
        return;
      }

      const semVal = document.getElementById("editObraSemaforo").value || "GRIS";
      const certVal = document.getElementById("editObraCertificado").value.trim();
      if (certVal && semVal === "GRIS") {
        alert("Ingresaste un N° de Certificado de Etiqueta. Selecciona el color correspondiente (Roja, Amarilla, Verde o Blanca) para actualizar el registro y el mapa automáticamente.");
        document.getElementById("editObraSemaforo")?.focus();
        return;
      }

      const muniSel = document.getElementById("editObraMunicipioSel").value.trim();
      const parroq = document.getElementById("editObraParroquia").value.trim();
      const muniParroq = parroq ? `${muniSel} / ${parroq}` : muniSel;

      const cambios = {
        nombre: document.getElementById("editObraNombre").value,
        categoria_obra: document.getElementById("editObraCategoria").value,
        uso_edificacion: document.getElementById("editObraUso").value,
        estado_geografico: document.getElementById("editObraEstado").value,
        municipio_parroquia: muniParroq,
        ubicacion_referencia: document.getElementById("editObraRef").value,
        semaforo: semVal,
        numero_certificado_etiqueta: certVal || null,
        fecha_inicio: document.getElementById("editObraInicio").value || null,
        fecha_culminacion: document.getElementById("editObraCulminacion").value || null,
        contratista_id: document.getElementById("editObraContratista").value || null,
        empresa_inspeccion_id: document.getElementById("editObraInspectora").value || null,
        n_edificios: document.getElementById("editObraEdif").value,
        n_modulos: document.getElementById("editObraModulos").value,
        n_apartamentos: document.getElementById("editObraAptos").value,
        n_casas: document.getElementById("editObraCasas").value,
        cantidad_personal: document.getElementById("editObraPersonal").value,
        latitud: latVal,
        longitud: lngVal
      };

      // Solo los 5 roles autorizados pueden modificar al Ingeniero Supervisor
      if (ROLES_ASIGNAR_SUPERVISOR.has(rolEf)) {
        const selSup = document.getElementById("editObraSupervisor");
        const optSup = selSup?.selectedOptions?.[0];
        cambios.supervisor_catalogo_id = selSup?.value || null;
        cambios.ingeniero_supervisor_nombre = selSup?.value ? (optSup?.getAttribute("data-nombre") || optSup?.textContent || "") : null;
        cambios.ingeniero_supervisor_telefono = selSup?.value ? (optSup?.getAttribute("data-tlf") || null) : null;
        cambios.ingeniero_supervisor_id = selSup?.value ? (optSup?.getAttribute("data-profile") || null) : null;
      }

      const btn = document.getElementById("btnGuardarEditarObra");
      btn.disabled = true;
      const res = await actualizarObraGeneral(obraActual.id, cambios);
      btn.disabled = false;

      if (!res.ok) {
        alert("Error al actualizar la obra: " + (res.error || "Revisa los datos"));
        return;
      }

      alert("Obra, etiqueta y ubicación en mapa actualizadas exitosamente.");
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
  document.getElementById("editObraCategoria").value = CATEGORIAS_TIPO_OBRA.includes(o.categoriaObra)
    ? o.categoriaObra
    : "Habitabilidad";
  document.getElementById("editObraUso").value = USOS_OBRA_CATALOGO.includes(o.usoEdificacion)
    ? o.usoEdificacion
    : "— Sin uso —";

  const est = normalizarEstadoVE(o.ubicacion?.estado || "CARACAS");
  poblarSelectEstadosVE(document.getElementById("editObraEstado"), { incluirTodos: false, valorActual: est });
  const { municipio, parroquia } = separarMunicipioParroquia(o.ubicacion?.municipioParroquia);
  poblarSelectMunicipiosVE(document.getElementById("editObraMunicipioSel"), est, municipio);
  document.getElementById("editObraParroquia").value = parroquia;
  document.getElementById("editObraRef").value = o.ubicacion?.referencia === "—" ? "" : (o.ubicacion?.referencia || "");

  const clsSem = claseEtiquetaSegura(o.etiquetaClase);
  document.getElementById("editObraSemaforo").value = clsSem;
  document.getElementById("editObraCertificado").value = o.numeroCertificadoEtiqueta || "";
  document.getElementById("editObraEmisorHint").textContent = textoEmisorPorColor(clsSem);

  const fIni = String(o.cronograma?.inicio || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  const fCul = String(o.cronograma?.culminacion || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  document.getElementById("editObraInicio").value = fIni;
  document.getElementById("editObraCulminacion").value = fCul;

  renderizarSelectSupervisores(catalogos.supervisores, o.actores?.supervisorCatalogoId || "");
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
  document.getElementById("wrapMapaEditObra")?.classList.add("oculto");

  actualizarLabelsPorRol();
}

function aplicarEstilos() {
  // Asegurar que nunca aparezca "AUTORIDAD ÚNICA" en ningún título
  if (/autoridad\s+[uú]nica/i.test(String(estilos.tituloInstitucional || ""))) {
    estilos.tituloInstitucional = "FUNDACIÓN VENEZUELA RENACE";
  }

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

// Construir líneas del popup del mapa reflejando SOLO lo que aplica (> 0, nunca ceros)
function construirLineasMetasPopup(o) {
  const m = o.metricas || {};
  const edif = Number(m.edificios) || 0;
  const mod = Number(m.modulos) || 0;
  const aptos = Number(m.apartamentos) || 0;
  const casas = Number(m.casas) || 0;
  const totalViv = aptos + casas;

  const partes = [];
  if (edif > 0) partes.push(`Edificios: <strong>${edif}</strong>${mod > 0 ? ` (${mod} mód.)` : ""}`);
  if (aptos > 0) partes.push(`Apartamentos: <strong>${aptos}</strong>`);
  if (casas > 0) partes.push(`Casas: <strong>${casas}</strong>`);

  let html = "";
  if (partes.length > 0) {
    html += `<br/>${partes.join(" · ")}`;
  }
  if (totalViv > 0) {
    html += `<br/>Total Viviendas: <strong>${totalViv}</strong>`;
  }
  return html;
}

function actualizarMapa(o) {
  if (!window.L || !o?.ubicacion) return;
  const lat = Number(o.ubicacion.lat);
  const lng = Number(o.ubicacion.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return;

  if (!mapa) {
    mapa = L.map("mapa", { maxZoom: 20 }).setView([lat, lng], 12);
    agregarCapasBaseMapa(mapa, { collapsed: false });
    capaMarcadores = L.layerGroup().addTo(mapa);
  }
  capaMarcadores.clearLayers();

  const puntosBounds = [[lat, lng]];

  const metasHtml = construirLineasMetasPopup(o);
  const markerObra = L.marker([lat, lng], {
    icon: crearIconoPinEtiqueta(o.etiquetaClase, true)
  })
    .addTo(capaMarcadores)
    .bindPopup(
      `<strong>${escaparHtml(o.codigo)} — OBRA GENERAL</strong><br/>` +
        `${escaparHtml(o.nombre)}<br/>` +
        `Tipo / Uso: ${escaparHtml(o.tipologia)}<br/>` +
        `Etiqueta: <strong>${escaparHtml(o.etiqueta)}</strong>` +
        metasHtml +
        `<br/>Ing. Supervisor: ${escaparHtml(o.actores.ingenieroSupervisor)}<br/>` +
        `Avance: <strong>${escaparHtml(o.metricas.avanceTexto)}</strong>`
    );

  // Marcadores individuales por cada Edificio / Torre / Bloque o Casa con coordenadas
  let bloquesConGps = 0;
  for (const b of o.bloques || []) {
    if (b.tieneGps && Number.isFinite(b.lat) && Number.isFinite(b.lng)) {
      bloquesConGps += 1;
      puntosBounds.push([b.lat, b.lng]);
      const esCasa = String(b.tipoUnidad || "").toLowerCase().includes("casa");
      const detallesB = [];
      if (b.modulos > 0) detallesB.push(`Módulos: <strong>${b.modulos}</strong>`);
      if (b.unidadesTotal > 0) {
        detallesB.push(`${esCasa ? "Casas" : "Apartamentos"}: <strong>${b.unidadesTotal}</strong>`);
      }
      if (b.culminadas > 0) detallesB.push(`Culminadas: <strong>${b.culminadas}</strong>`);
      if (b.entregadas > 0) detallesB.push(`Entregadas: <strong>${b.entregadas}</strong>`);

      L.marker([b.lat, b.lng], {
        icon: crearIconoPinEtiqueta(b.etiquetaClase, false)
      })
        .addTo(capaMarcadores)
        .bindPopup(
          `<strong>${escaparHtml(b.bloque)}</strong> (${escaparHtml(b.tipoUnidad)})<br/>` +
            `Etiqueta: <strong>${escaparHtml(b.etiqueta)}</strong>` +
            (detallesB.length ? `<br/>${detallesB.join(" · ")}` : "") +
            `<br/>Avance: ${escaparHtml(b.avanceTexto)}`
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
  const ejTipo = document.getElementById("ejTipoUso");
  if (ejTipo) ejTipo.textContent = o.tipologia;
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
    const civ = o.actores.ingenieroSupervisorCiv && o.actores.ingenieroSupervisorCiv !== "—" ? ` · CIV ${o.actores.ingenieroSupervisorCiv}` : "";
    const tlf = o.actores.ingenieroSupervisorTelefono && o.actores.ingenieroSupervisorTelefono !== "—" ? ` (${o.actores.ingenieroSupervisorTelefono})` : "";
    tecSup.textContent = `${o.actores.ingenieroSupervisor}${civ}${tlf}`;
  }
  document.getElementById("tecActoresDetalle").textContent =
    `Inspector: ${o.actores.inspector} (${o.actores.inspectorTelefono}) | Residente: ${o.actores.residente} (${o.actores.residenteTelefono})`;
  document.getElementById("tecVocera").textContent = `${o.actores.vocera} (${o.actores.telefonoVocera})`;

  document.getElementById("tecFechas").textContent =
    `${o.cronograma.inicio} / ${o.cronograma.culminacion} / ${o.cronograma.entrega}`;
  document.getElementById("tecEstatus").textContent = `${o.estatus} · ${o.tipologia}`;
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
      !`${o.codigo} ${o.nombre} ${o.actores.contratista} ${o.actores.ingenieroSupervisor} ${o.ubicacion.municipioParroquia} ${o.tipologia}`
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
    actualizarLabelsPorRol();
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
      document.getElementById("wrapMapaNuevaObra")?.classList.add("oculto");
      actualizarLabelsPorRol();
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
    const supCatId = selSup?.value || null;
    if (!supCatId) {
      alert("Debes seleccionar al Ingeniero Supervisor responsable de la obra (o registrarlo con '+ Nuevo Supervisor').");
      selSup?.focus();
      return;
    }

    const semVal = document.getElementById("newObraSemaforo").value || "GRIS";
    const certVal = document.getElementById("newObraCertificado")?.value.trim() || "";
    if (certVal && semVal === "GRIS") {
      alert("Ingresaste un N° de Certificado de Etiqueta. Selecciona el color correspondiente (Roja, Amarilla, Verde o Blanca).");
      document.getElementById("newObraSemaforo")?.focus();
      return;
    }

    const muniSel = document.getElementById("newObraMunicipioSel")?.value.trim() || "";
    const parroq = document.getElementById("newObraParroquia")?.value.trim() || "";
    const muniParroq = parroq ? `${muniSel} / ${parroq}` : muniSel;

    const res = await crearNuevaObra({
      nro_seguimiento: document.getElementById("newObraNro").value,
      estado_geografico: document.getElementById("newObraEstado").value,
      nombre: document.getElementById("newObraNombre").value,
      categoria_obra: document.getElementById("newObraCategoria")?.value || "Habitabilidad",
      uso_edificacion: document.getElementById("newObraUso")?.value || "— Sin uso —",
      municipio_parroquia: muniParroq,
      ubicacion_referencia: document.getElementById("newObraRef").value,
      objeto: document.getElementById("newObraObjeto").value,
      estado_obra: document.getElementById("newObraEstadoObra")?.value || null,
      semaforo: semVal,
      numero_certificado_etiqueta: certVal || null,
      evaluacion_texto: document.getElementById("newObraEvaluacion").value,
      fecha_inicio: document.getElementById("newObraInicio").value || null,
      fecha_culminacion: document.getElementById("newObraCulminacion").value || null,
      frentes_trabajo: document.getElementById("newObraFrentes").value,
      contratista_id: document.getElementById("newObraContratista").value || null,
      empresa_inspeccion_id: document.getElementById("newObraInspectora").value || null,
      supervisor_catalogo_id: supCatId,
      ingeniero_supervisor_id: optSup?.getAttribute("data-profile") || null,
      ingeniero_supervisor_nombre: optSup?.getAttribute("data-nombre") || optSup?.textContent || null,
      ingeniero_supervisor_telefono: optSup?.getAttribute("data-tlf") || null,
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
    estilos = obtenerEstilos();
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

  actualizarLabelsPorRol();
  const authIni = window.FVR_AUTH || {};
  ultimaFirmaAuth = `${authIni.rolEfectivo || ""}|${authIni.contratistaEfectivoId || ""}|${authIni.inspectoraEfectivaId || ""}`;
  aplicarFiltros();
  emitirEvento("fvr:datos-cargados", { todas, filtradas, obraActual, catalogos });
}

iniciarAplicacion();
