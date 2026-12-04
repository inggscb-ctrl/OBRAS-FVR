// mod-dashboard.js — Módulo independiente: Tablero Estadístico Estadal
function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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
          <h3 style="margin:0;">Resumen Estadístico Estadal</h3>
          <button type="button" id="btnCerrarDashboard" class="secundario">Cerrar</button>
        </div>
        <div id="dashKpisGenerales" class="kpis-fila" style="margin-top:12px;"></div>
        <div class="grid-2" style="margin-top:14px;">
          <div class="kpi-box">
            <strong>Obras por Estado</strong>
            <div id="dashPorEstado" style="margin-top:8px; font-size:0.9rem;"></div>
          </div>
          <div class="kpi-box">
            <strong>Obras por Semáforo / Etiqueta</strong>
            <div id="dashPorEtiqueta" style="margin-top:8px; font-size:0.9rem;"></div>
          </div>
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
  const destinoEstados = document.getElementById("dashPorEstado");
  const destinoEtiquetas = document.getElementById("dashPorEtiqueta");
  if (!destinoKpis || !destinoEstados || !destinoEtiquetas || !window.FVR_APP) return;

  const { filtradas, todas } = window.FVR_APP.obtenerEstado();
  const lista = (filtradas && filtradas.length) ? filtradas : (todas || []);

  let totalFamilias = 0;
  let totalHabitantes = 0;
  let totalPersonal = 0;
  const porEstado = {};
  const porEtiqueta = {};

  for (const o of lista) {
    totalFamilias += Number(o.metricas?.familias) || 0;
    totalHabitantes += Number(o.metricas?.habitantes) || 0;
    totalPersonal += Number(o.metricas?.personal) || 0;

    const est = String(o.ubicacion?.estado || "SIN ESTADO").toUpperCase();
    porEstado[est] = (porEstado[est] || 0) + 1;

    const etq = String(o.etiquetaClase || "NEUTRO").toUpperCase();
    porEtiqueta[etq] = (porEtiqueta[etq] || 0) + 1;
  }

  destinoKpis.innerHTML = `
    <div class="kpi-box"><small>Obras Mostradas</small><div><strong>${lista.length}</strong></div></div>
    <div class="kpi-box"><small>Familias Beneficiadas</small><div><strong>${totalFamilias.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Habitantes Beneficiados</small><div><strong>${totalHabitantes.toLocaleString("es-VE")}</strong></div></div>
    <div class="kpi-box"><small>Personal en Obra</small><div><strong>${totalPersonal.toLocaleString("es-VE")}</strong></div></div>
  `;

  const filasEstado = Object.entries(porEstado).sort((a, b) => b[1] - a[1]);
  destinoEstados.innerHTML = filasEstado.length
    ? filasEstado
        .map(([k, v]) => `<div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid var(--borde);"><span>${escaparHtml(k)}</span><strong>${v}</strong></div>`)
        .join("")
    : `<small style="color:var(--texto-suave);">Sin datos para mostrar.</small>`;

  const filasEtq = Object.entries(porEtiqueta).sort((a, b) => b[1] - a[1]);
  destinoEtiquetas.innerHTML = filasEtq.length
    ? filasEtq
        .map(([k, v]) => `<div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid var(--borde);"><span class="badge badge-${escaparHtml(k)}">${escaparHtml(k)}</span><strong>${v}</strong></div>`)
        .join("")
    : `<small style="color:var(--texto-suave);">Sin datos para mostrar.</small>`;
}

crearInterfazDashboard();
window.addEventListener("fvr:datos-cargados", pintarResumen);
window.addEventListener("fvr:obra-seleccionada", pintarResumen);
