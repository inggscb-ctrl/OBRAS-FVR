// app.js — Controlador principal de la interfaz FVR (con filtro real por cartera de Contratista / Inspección)
import {
  cargarSistemaFVR,
  cargarCatalogosFVR,
  crearNuevaObra,
  crearNuevoContratista,
  crearNuevaInspectora,
  registrarAvanceDiario,
  contarPendientesOffline,
  obtenerEstilos,
  guardarEstilos,
  ESTILOS_DEFECTO
} from "./supabase-api.js";

const ETIQUETAS_VALIDAS = new Set(["BLANCA", "VERDE", "AMARILLO", "ROJO", "NEGRO", "NEUTRO"]);

let todas = [];
let filtradas = [];
let obraActual = null;
let estilos = obtenerEstilos();
let mapa = null;
let marcador = null;
let coordsGpsActuales = { lat: null, lng: null };
let catalogos = { contratistas: [], inspectoras: [] };
let ultimaFirmaAuth = "";

window.FVR_APP = {
  obtenerEstado: () => ({ todas, filtradas, obraActual, catalogos }),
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
  return ETIQUETAS_VALIDAS.has(lim) ? lim : "NEUTRO";
}

function urlImagenSegura(url) {
  if (!url || typeof url !== "string") return "";
  const lim = url.trim();
  if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|\.{1,2}\/)/i.test(lim)) {
    return lim;
  }
  return "";
}

function refrescarTamanoMapa() {
  if (mapa) {
    setTimeout(() => mapa.invalidateSize(), 150);
  }
}

function renderizarSelectContratistas(lista, seleccionadoId = "") {
  const sel = document.getElementById("newObraContratista");
  if (!sel) return;
  sel.innerHTML =
    `<option value="">Por asignar</option>` +
    (lista || [])
      .map((c) => {
        const rifTxt = c.rif ? ` (${escaparHtml(c.rif)})` : "";
        return `<option value="${escaparHtml(c.id)}">${escaparHtml(c.nombre)}${rifTxt}</option>`;
      })
      .join("");
  if (seleccionadoId !== "") sel.value = String(seleccionadoId);
}

function renderizarSelectInspectoras(lista, seleccionadoId = "") {
  const sel = document.getElementById("newObraInspectora");
  if (!sel) return;
  sel.innerHTML =
    `<option value="">Sin gerencia / inspectora asignada</option>` +
    (lista || [])
      .map((i) => `<option value="${escaparHtml(i.id)}">${escaparHtml(i.nombre)}</option>`) .join(""); if (seleccionadoId !== "") sel.value = String(seleccionadoId); }  function aplicarEstilos() { document.documentElement.style.setProperty("--primario", estilos.colorPrimario); document.documentElement.style.setProperty("--acento", estilos.colorAcento); document.body.classList.toggle("tema-oscuro", estilos.tema === "oscuro");  document.getElementById("topTitulo").textContent = estilos.tituloInstitucional; document.getElementById("ejTituloInst").textContent = estilos.tituloInstitucional; document.getElementById("ejLema").textContent = estilos.lema;  document.getElementById("ejSeccionComponentes").classList.toggle("oculto", !estilos.secciones.componentes); document.getElementById("ejSeccionFotos").classList.toggle("oculto", !estilos.secciones.fotos); document.getElementById("ejSeccionImpacto").classList.toggle("oculto", !estilos.secciones.impacto); document.getElementById("tecSeccionBloques").classList.toggle("oculto", !estilos.secciones.bloques);  document.getElementById("cfgTitulo").value = estilos.tituloInstitucional; document.getElementById("cfgLema").value = estilos.lema; document.getElementById("cfgColorPrimario").value = estilos.colorPrimario; document.getElementById("cfgColorAcento").value = estilos.colorAcento; document.getElementById("cfgTema").value = estilos.tema; document.getElementById("cfgSecComponentes").checked = estilos.secciones.componentes; document.getElementById("cfgSecFotos").checked = estilos.secciones.fotos; document.getElementById("cfgSecImpacto").checked = estilos.secciones.impacto; document.getElementById("cfgSecBloques").checked = estilos.secciones.bloques; refrescarTamanoMapa(); }  function actualizarMapa(o) { if (!window.L \vert{}\vert{} !o?.ubicacion) return; const lat = Number(o.ubicacion.lat); const lng = Number(o.ubicacion.lng); if (Number.isNaN(lat) \vert{}\vert{} Number.isNaN(lng)) return;  if (!mapa) { mapa = L.map("mapa").setView([lat, lng], 12); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap" }).addTo(mapa); } if (marcador) mapa.removeLayer(marcador); marcador = L.marker([lat, lng]) .addTo(mapa) .bindPopup( `<strong>${escaparHtml(o.codigo)}</strong><br/>${escaparHtml(o.nombre)}<br/>Avance:${escaparHtml(o.metricas.avanceTexto)}`
    )
    .openPopup();
  mapa.setView([lat, lng], o.ubicacion.esCoordenadaExacta ? 15 : 11);
  refrescarTamanoMapa();

  document.getElementById("infoCoordenada").textContent = o.ubicacion.esCoordenadaExacta
    ? `GPS exacto: ${lat.toFixed(5)},${lng.toFixed(5)}`
    : `Centro referencial (${o.ubicacion.estado})`;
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
  document.getElementById("ejEstatus").textContent = o.estatus;
  document.getElementById("ejNombreObra").textContent = o.nombre;
  document.getElementById("ejUbicacion").textContent = `${o.ubicacion.estado} —${o.ubicacion.municipioParroquia}`;

  document.getElementById("ejAptos").innerHTML = `<strong>${escaparHtml(o.metricas.apartamentos)}</strong>`; document.getElementById("ejEdif").innerHTML = `<strong>${escaparHtml(o.metricas.edificios)}</strong>`;
  document.getElementById("ejCasas").innerHTML = `<strong>${escaparHtml(o.metricas.casas)}</strong>`; document.getElementById("ejPersonal").innerHTML = `<strong>${escaparHtml(o.metricas.personal)}</strong>`;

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

  document.getElementById("tecId").textContent = `${o.codigo} · ID ${o.id}`; document.getElementById("tecNombre").textContent = o.nombre; document.getElementById("tecUbicacion").textContent = `${o.ubicacion.estado} · ${o.ubicacion.municipioParroquia} ·${o.ubicacion.referencia}`;
  const tecEtq = document.getElementById("tecEtiqueta");
  tecEtq.textContent = o.etiqueta;
  tecEtq.className = `badge badge-${claseEtiquetaSegura(o.etiquetaClase)}`;
  document.getElementById("tecAvance").textContent = `Avance: ${o.metricas.avanceTexto}`;  document.getElementById("tecContratista").textContent = o.actores.contratista; document.getElementById("tecRif").textContent = o.actores.rif; document.getElementById("tecInspectora").textContent = o.actores.inspectora; document.getElementById("tecActoresDetalle").textContent = `Inspector: ${o.actores.inspector} (${o.actores.inspectorTelefono}) \vert{} Residente:${o.actores.residente} (${o.actores.residenteTelefono})`; document.getElementById("tecVocera").textContent = `${o.actores.vocera} (${o.actores.telefonoVocera})`;  document.getElementById("tecFechas").textContent = `${o.cronograma.inicio} / ${o.cronograma.culminacion} /${o.cronograma.entrega}`;
  document.getElementById("tecEstatus").textContent = `${o.estatus} · Tipología: ${o.tipologia}`;
  document.getElementById("tecMetas").textContent =
    `Casas: ${o.metricas.casas}, Aptos:${o.metricas.apartamentos}, Edif: ${o.metricas.edificios}, Inst:${o.metricas.instituciones}, Aulas: ${o.metricas.aulas}`; document.getElementById("tecFrentes").textContent = `${o.tecnico.frentesTrabajo} (Último avance: ${o.cronograma.ultimoAvance})`;
  document.getElementById("tecObservaciones").textContent =
    `${o.objeto} —${o.evaluacionTexto}`;

  document.getElementById("tecTablaBloques").innerHTML = (o.bloques || []).length
    ? o.bloques
        .map(
          (b) => `
        <tr>
          <td><strong>${escaparHtml(b.bloque)}</strong></td>
          <td><span class="badge badge-${claseEtiquetaSegura(b.etiquetaClase)}">${escaparHtml(b.etiqueta)}</span></td>
          <td>${escaparHtml(b.clasificacion)}</td>
          <td>${escaparHtml(b.sector)}</td>
          <td>${escaparHtml(b.avanceTexto)}</td>
          <td>${escaparHtml(b.hallazgos)}</td>
        </tr>
      `
        )
        .join("")
    : `<tr><td colspan="6">Sin desglose individual por bloque/edificación registrado para esta obra.</td></tr>`;

  actualizarMapa(o);
  emitirEvento("fvr:obra-seleccionada", { obraActual, filtradas, todas });
}

function aplicarFiltros(mantenerId = null) {
  const fEstado = document.getElementById("filtroEstado").value;
  const fEtq = document.getElementById("filtroEtiqueta").value;
  const q = document.getElementById("filtroTexto").value.toLowerCase().trim();

  // Filtro automático de cartera para Contratistas y Gerencias Inspectoras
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
    if (q && !`${o.codigo}${o.nombre} ${o.actores.contratista}${o.ubicacion.municipioParroquia}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const sel = document.getElementById("selectorObra");
  sel.innerHTML = filtradas.length
    ? filtradas
        .map(
          (o, i) =>
            `<option value="${i}">${escaparHtml(o.codigo)} — ${escaparHtml(o.ubicacion.estado)} —${escaparHtml(String(o.nombre || "").slice(0, 75))}</option>`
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

  // Reaplicar filtro de cartera solo cuando cambia el rol o la empresa simulada/activa
  window.addEventListener("fvr:auth-cambio", (e) => {
    const a = e.detail || window.FVR_AUTH || {};
    const firma = `${a.rolEfectivo || ""}|${a.contratistaEfectivoId \vert{}\vert{} ""}\vert{}${a.inspectoraEfectivaId || ""}`;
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
      },
      () => {
        document.getElementById("estadoGpsNuevaObra").textContent = "No se pudo obtener ubicación GPS.";
      }
    );
  });

  document.getElementById("formNuevaObra").addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await crearNuevaObra({
      nro_seguimiento: document.getElementById("newObraNro").value,
      estado_geografico: document.getElementById("newObraEstado").value,
      nombre: document.getElementById("newObraNombre").value,
      municipio_parroquia: document.getElementById("newObraMuni").value,
      ubicacion_referencia: document.getElementById("newObraRef").value,
      objeto: document.getElementById("newObraObjeto").value,
      estado_obra: document.getElementById("newObraEstadoObra").value || null,
      semaforo: document.getElementById("newObraSemaforo").value || null,
      evaluacion_texto: document.getElementById("newObraEvaluacion").value,
      fecha_inicio: document.getElementById("newObraInicio").value || null,
      fecha_culminacion: document.getElementById("newObraCulminacion").value || null,
      fecha_entrega: document.getElementById("newObraEntrega").value || null,
      frentes_trabajo: document.getElementById("newObraFrentes").value,
      contratista_id: document.getElementById("newObraContratista").value || null,
      empresa_inspeccion_id: document.getElementById("newObraInspectora").value || null,
      residente_nombre: document.getElementById("newObraResidente").value,
      residente_telefono: document.getElementById("newObraResidenteTlf").value,
      inspector_contacto: document.getElementById("newObraInspector").value,
      inspector_telefono: document.getElementById("newObraInspectorTlf").value,
      vocera_comunal: document.getElementById("newObraVocera").value,
      vocera_telefono: document.getElementById("newObraVoceraTlf").value,
      n_casas: document.getElementById("newObraCasas").value,
      n_apartamentos: document.getElementById("newObraAptos").value,
      n_edificios: document.getElementById("newObraEdif").value,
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
        : "Obra guardada exitosamente en Supabase."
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
          `GPS listo: ${coordsGpsActuales.lat.toFixed(5)},${coordsGpsActuales.lng.toFixed(5)}`;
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
        : "Avance diario registrado en Supabase."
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

  aplicarEstilos();
  inicializarEventos();

  try {
    catalogos = await cargarCatalogosFVR();
    renderizarSelectContratistas(catalogos.contratistas);
    renderizarSelectInspectoras(catalogos.inspectoras);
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
  ultimaFirmaAuth = `${authIni.rolEfectivo || ""}|${authIni.contratistaEfectivoId \vert{}\vert{} ""}\vert{}${authIni.inspectoraEfectivaId || ""}`;
  aplicarFiltros();
  emitirEvento("fvr:datos-cargados", { todas, filtradas, obraActual, catalogos });
}

iniciarAplicacion();
