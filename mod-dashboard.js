// mod-dashboard.js — Tablero Estadístico Estadal + Consolidado de Viviendas (sincronizado con 24 Estados y 335 Municipios)
function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const NOMBRES_ESTATUS = {
  en_ejecucion: "En ejecución",
  culminada: "Culminada",
  paralizada: "Paralizada",
  planificada: "Planificada",
  entregada: "Entregada",
  "SIN REPORTE": "Sin reporte"
};

function formatearEstatus(raw) {
  const clave = String(raw || "SIN REPORTE").trim();
  return NOMBRES_ESTATUS[clave] || NOMBRES_ESTATUS[clave.toLowerCase()] || clave;
}

function crearInterfazDashboard() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleDashboard")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleDashboard";
    btn.textContent = "Dashboard Estadal";
    btn.style.background = "#7c3aed";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", () => {
      const seccion = document.getElementById("panelDashboardEstadal");
      if (!seccion) return;
      seccion.classList.toggle("oculto");
      if (!seccion.classList.contains("oculto")) {
        pintarResumen();
      }
    });
  }

  if (!document.getElementById("panelDashboardEstadal")) {
    const sec = document.createElement("section");
    sec.id = "panelDashboardEstadal";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #7c3aed;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Resumen Estadístico Estadal y Control de Viviendas</h3>
            <small id="dashSubtituloFiltro" style="color:var(--texto-suave);">Mostrando todas las obras cargadas</small>
          </div>
          <button type="button" id="btnCerrarDashboard" class="secundario">Cerrar</button>
        </div>

        <div id="dashKpisGenerales" class="kpis-fila" style="margin-top:12px;"></div>
        <div id="dashKpisViviendas" class="kpis-fila" style="margin-top:10px;"></div>
        <div id="dashKpisMetas" class="kpis-fila" style="margin-top:10px;"></div>

        <div class="grid-2" style="margin-top:14px;">
          <div class="kpi-box">
            <strong>Obras y Avance Promedio por Estado</strong>
            <div id="dashPorEstado" style="margin-top:8px; font-size:0.9rem;"></div>
          </div>
          <div class="kpi-box">
            <strong>Obras por Estatus de Ejecución</strong>
            <div id="dashPorEstatus" style="margin-top:8px; font-size:0.9rem;"></div>
          </div>
        </div>

        <div class="kpi-box" style="margin-top:14px;">
          <strong>Distribución por Semáforo / Etiqueta de Habitabilidad</strong>
          <div id="dashPorEtiqueta" style="margin-top:8px; font-size:0.9rem;"></div>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarDashboard").addEventListener("click", () => {
      sec.classList.add("oculto");
    });
  }
}

function pintarResumen() {
  const destinoKpis = document.getElementById("dashKpisGenerales");
  const destinoViv = document.getElementById("dashKpisViviendas");
  const destinoMetas = document.getElementById("dashKpisMetas");
  const destinoEstados = document.getElementById("dashPorEstado");
  const destinoEstatus = document.getElementById("dashPorEstatus");
  const destinoEtiquetas = document.getElementById("dashPorEtiqueta");
  const subtitulo = document.getElementById("dashSubtituloFiltro");
  if (!destinoKpis || !destinoEstados || !destinoEtiquetas || !window.FVR_APP) return;

  const { filtradas, todas } = window.FVR_APP.obtenerEstado();
  const auth = window.FVR_AUTH || {};
  const esCarteraRestringida = ["CONTRATISTA", "INSPECCION", "INGENIERO_SUPERVISOR", "DIRECTOR_ESTADAL"].includes(auth.rolEfectivo);
  const hayFiltroActivo =
    esCarteraRestringida ||
    Boolean(document.getElementById("filtroEstado")?.value) ||
    Boolean(document.getElementById("filtroMunicipio")?.value) ||
    Boolean(document.getElementById("filtroParroquia")?.value) ||
    Boolean(document.getElementById("filtroEtiqueta")?.value) ||
    Boolean(document.getElementById("filtroTexto")?.value.trim());

  const lista = hayFiltroActivo ? (filtradas || []) : (todas || []);

  if (subtitulo) {
    subtitulo.textContent = hayFiltroActivo
      ? `Filtro / cartera activa: ${lista.length} de ${(todas || []).length} obras`
      : `Consolidado general: ${lista.length} obras registradas`;
  }

  let sumaAvance = 0;
  let obrasIniciadas = 0;
  let sumaAvanceIniciadas = 0;

  let totalFamilias = 0;
  let totalHabitantes = 0;
  let totalPersonal = 0;

  let totalAptos = 0;
  let totalCasas = 0;
  let totalEdif = 0;
  let totalAulas = 0;

  let vivEnEjec = 0;
  let vivCulminadas = 0;
  let vivEntregadas = 0;
  let vivPendEntregar = 0;

  const porEstado = {};
  const porEstatus = {};
  const porEtiqueta = {};

  for (const o of lista) {
    const pct = Number(o.metricas?.avanceNum) || 0;
    sumaAvance += pct;
    if (pct > 0) {
      obrasIniciadas += 1;
      sumaAvanceIniciadas += pct;
    }

    totalFamilias += Number(o.metricas?.familias) || 0;
    totalHabitantes += Number(o.metricas?.habitantes) || 0;
    totalPersonal += Number(o.metricas?.personal) || 0;

    totalAptos += Number(o.metricas?.apartamentos) || 0;
    totalCasas += Number(o.metricas?.casas) || 0;
    totalEdif += Number(o.metricas?.edificios) || 0;
    totalAulas += Number(o.metricas?.aulas) || 0;

    const v = o.metricas?.viviendas;
    if (v) {
      vivEnEjec += Number(v.enEjecucion) || 0;
      vivCulminadas += Number(v.culminadas) || 0;
      vivEntregadas += Number(v.entregadas) || 0;
      vivPendEntregar += Number(v.pendientesEntregar) || 0;
    }

    const est = String(o.ubicacion?.estado || "SIN ESTADO").toUpperCase();
    if (!porEstado[est]) porEstado[est] = { count: 0, sumaPct: 0 };
    porEstado[est].count += 1;
    porEstado[est].sumaPct += pct;

    const st = formatearEstatus(o.estatus);
    porEstatus[st] = (porEstatus[st] || 0) + 1;

    const etq = String(o.etiquetaClase || "GRIS").toUpperCase();
    porEtiqueta[etq] = (porEtiqueta[etq] || 0) + 1;
  }

  const promGeneral = lista.length ? (sumaAvance / lista.length) : 0;
  const promActivas = obrasIniciadas ? (sumaAvanceIniciadas / obrasIniciadas) : 0;

  destinoKpis.innerHTML = `
    <div class="kpi-box"><small>Obras Mostradas</small><div><strong>${lista.length}</strong></div></div>
    <div class="kpi-box"><small>Avance Promedio General</small><div><strong>${promGeneral.toFixed(2).replace(".", ",")}%</strong></div></div>
    <div class="kpi-box"><small>Avance Prom. (${obrasIniciadas} con reporte)</small><div><strong>${promActivas.toFixed(2).replace(".", ",")}%</strong></div></div>
    <div class="kpi-box"><small>Familias / Habitantes</small><div><strong>${totalFamilias.toLocaleString("es-VE")} / ${totalHabitantes.toLocaleString("es-VE")}</strong></div></div>
  `;

  if (destinoViv) {
    const pctEntr = vivCulminadas > 0 ? Math.round((vivEntregadas / vivCulminadas) * 100) : 0;
    destinoViv.innerHTML = `
      <div class="kpi-box" style="border-top-color:#0369a1;"><small>Viviendas En Ejecución (Bloques)</small><div><strong>${vivEnEjec.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#0d9488;"><small>Viviendas Culminadas</small><div><strong style="color:#0d9488;">${vivCulminadas.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#15803d;"><small>Viviendas Entregadas (${pctEntr}%)</small><div><strong style="color:#15803d;">${vivEntregadas.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box" style="border-top-color:${vivPendEntregar > 0 ? "#d97706" : "#15803d"};"><small>Culminadas Pend. por Entregar</small><div><strong style="color:${vivPendEntregar > 0 ? "#b45309" : "#15803d"};">${vivPendEntregar.toLocaleString("es-VE")}</strong></div></div>
    `;
  }

  if (destinoMetas) {
    const totVivMeta = totalAptos + totalCasas;
    destinoMetas.innerHTML = `
      <div class="kpi-box"><small>Viviendas (Aptos + Casas)</small><div><strong>${totVivMeta.toLocaleString("es-VE")}</strong><small style="text-transform:none;">${totalAptos.toLocaleString("es-VE")} Aptos · ${totalCasas.toLocaleString("es-VE")} Casas</small></div></div>
      <div class="kpi-box"><small>Edificios / Torres / Bloques</small><div><strong>${totalEdif.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box"><small>Aulas</small><div><strong>${totalAulas.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box"><small>Personal en Obra</small><div><strong>${totalPersonal.toLocaleString("es-VE")}</strong></div></div>
    `;
  }

  const filasEstado = Object.entries(porEstado).sort((a, b) => b[1].count - a[1].count);
  destinoEstados.innerHTML = filasEstado.length
    ? filasEstado
        .map(([k, info]) => {
          const promEst = info.count ? (info.sumaPct / info.count).toFixed(1).replace(".", ",") : "0,0";
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px solid var(--borde);">
              <span>${escaparHtml(k)}</span>
              <span><small style="color:var(--texto-suave); margin-right:8px;">Avance prom: ${promEst}%</small><strong>${info.count}</strong></span>
            </div>
          `;
        })
        .join("")
    : `<small style="color:var(--texto-suave);">Sin datos para mostrar.</small>`;

  if (destinoEstatus) {
    const filasSt = Object.entries(porEstatus).sort((a, b) => b[1] - a[1]);
    destinoEstatus.innerHTML = filasSt.length
      ? filasSt
          .map(([k, v]) => {
            const pctBarra = lista.length ? Math.round((v / lista.length) * 100) : 0;
            return `
              <div style="padding:5px 0; border-bottom:1px solid var(--borde);">
                <div style="display:flex; justify-content:space-between;">
                  <span>${escaparHtml(k)}</span>
                  <strong>${v} (${pctBarra}%)</strong>
                </div>
                <div class="barra-track"><div class="barra-fill" style="width:${pctBarra}%"></div></div>
              </div>
            `;
          })
          .join("")
      : `<small style="color:var(--texto-suave);">Sin datos para mostrar.</small>`;
  }

  const filasEtq = Object.entries(porEtiqueta).sort((a, b) => b[1] - a[1]);
  destinoEtiquetas.innerHTML = filasEtq.length
    ? filasEtq
        .map(([k, v]) => {
          const pctBarra = lista.length ? Math.round((v / lista.length) * 100) : 0;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px solid var(--borde);">
              <span class="badge badge-${escaparHtml(k)}">${escaparHtml(k)}</span>
              <span><small style="color:var(--texto-suave); margin-right:8px;">${pctBarra}% del total</small><strong>${v}</strong></span>
            </div>
          `;
        })
        .join("")
    : `<small style="color:var(--texto-suave);">Sin datos para mostrar.</small>`;
}

crearInterfazDashboard();
window.addEventListener("fvr:datos-cargados", pintarResumen);
window.addEventListener("fvr:obra-seleccionada", pintarResumen);
window.addEventListener("fvr:auth-cambio", pintarResumen);
["filtroEstado", "filtroMunicipio", "filtroParroquia", "filtroEtiqueta"].forEach((id) => {
  document.getElementById(id)?.addEventListener("change", () => setTimeout(pintarResumen, 50));
});
document.getElementById("filtroTexto")?.addEventListener("input", () => setTimeout(pintarResumen, 50));
