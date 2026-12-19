// mod-dashboard.js — Dashboard General Dinámico adaptado al Nivel y Rol del Usuario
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

function obtenerEncabezadoPorRol() {
  const auth = window.FVR_AUTH || {};
  const rol = String(auth.rolEfectivo || "ANON").toUpperCase();
  const est = String(auth.estadoEfectivo || "TODOS").toUpperCase();

  switch (rol) {
    case "PRESIDENCIA":
      return {
        titulo: "Dashboard General Presidencial",
        nivel: "Nivel 4 · Político · Alcance Nacional"
      };
    case "DIRECTOR_GENERAL":
      return {
        titulo: "Dashboard General — Seguimiento y Control",
        nivel: "Nivel 3 · Estratégico · Alcance Nacional"
      };
    case "DIRECTORA_CONTRATACIONES":
      return {
        titulo: "Dashboard General — Dirección de Ejecución de Obras",
        nivel: "Nivel 3 · Estratégico · Alcance Nacional"
      };
    case "DIRECTOR_MATERIALES":
      return {
        titulo: "Dashboard General — Procura y Logística de Materiales",
        nivel: "Nivel 3 · Estratégico · Alcance Nacional"
      };
    case "GESTION_SOCIAL":
      return {
        titulo: "Dashboard General — Oficina de Atención al Ciudadano (OAC)",
        nivel: est && est !== "TODOS" ? `Nivel 3 · Estratégico · Estado ${est}` : "Nivel 3 · Estratégico · Alcance Nacional"
      };
    case "DIRECTOR_ESTADAL":
      return {
        titulo: est && est !== "TODOS" ? `Dashboard General — Estado ${est}` : "Dashboard General Estadal",
        nivel: "Nivel 2 · Operacional · Alcance Estadal (+ Obras Supervisadas)"
      };
    case "INGENIERO_SUPERVISOR":
      return {
        titulo: "Dashboard General — Mi Cartera Supervisada",
        nivel: "Nivel 2 · Operacional · Obras Asignadas"
      };
    case "UNIDAD_CONTRATACIONES":
      return {
        titulo: "Dashboard General — Unidad de Apoyo de Ejecución de Obras",
        nivel: "Nivel 2 · Operacional · Alcance Nacional"
      };
    case "UNIDAD_MATERIALES":
      return {
        titulo: "Dashboard General — Unidad de Apoyo de Materiales",
        nivel: "Nivel 2 · Operacional · Alcance Nacional"
      };
    case "INSPECCION":
      return {
        titulo: "Dashboard General — Gerencia Inspectora",
        nivel: "Nivel 1 · Operativo · Obras en Inspección"
      };
    case "CONTRATISTA":
      return {
        titulo: "Dashboard General — Empresa Contratista",
        nivel: "Nivel 1 · Operativo · Obras Asignadas"
      };
    default:
      return {
        titulo: "Dashboard General Nacional",
        nivel: "Nivel 3 · Estratégico · Control General"
      };
  }
}

function crearInterfazDashboard() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleDashboard")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleDashboard";
    btn.textContent = "Dashboard General";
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
  } else {
    document.getElementById("btnToggleDashboard").textContent = "Dashboard General";
  }

  if (!document.getElementById("panelDashboardEstadal")) {
    const sec = document.createElement("section");
    sec.id = "panelDashboardEstadal";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #7c3aed;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 id="dashTituloPrincipal" style="margin:0;">Dashboard General</h3>
            <small id="dashSubtituloFiltro" style="color:var(--texto-suave);">Mostrando resumen de tu cartera autorizada</small>
          </div>
          <button type="button" id="btnCerrarDashboard" class="secundario">Cerrar</button>
        </div>

        <div id="dashKpisGenerales" class="kpis-fila" style="margin-top:12px;"></div>
        <div id="dashKpisMetas" class="kpis-fila" style="margin-top:10px;"></div>

        <div class="grid-2" style="margin-top:14px;">
          <div class="kpi-box">
            <strong>Obras y Avance Promedio por Entidad</strong>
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
  const tituloEl = document.getElementById("dashTituloPrincipal");
  const destinoKpis = document.getElementById("dashKpisGenerales");
  const destinoMetas = document.getElementById("dashKpisMetas");
  const destinoEstados = document.getElementById("dashPorEstado");
  const destinoEstatus = document.getElementById("dashPorEstatus");
  const destinoEtiquetas = document.getElementById("dashPorEtiqueta");
  const subtitulo = document.getElementById("dashSubtituloFiltro");
  if (!destinoKpis || !destinoEstados || !destinoEtiquetas || !window.FVR_APP) return;

  const enc = obtenerEncabezadoPorRol();
  if (tituloEl) tituloEl.textContent = enc.titulo;

  const { filtradas, todas } = window.FVR_APP.obtenerEstado();
  const hayFiltroActivo =
    Boolean(document.getElementById("filtroEstado")?.value) ||
    Boolean(document.getElementById("filtroMunicipio")?.value) ||
    Boolean(document.getElementById("filtroParroquia")?.value) ||
    Boolean(document.getElementById("filtroEtiqueta")?.value) ||
    Boolean(document.getElementById("filtroTexto")?.value.trim());

  const lista = hayFiltroActivo ? (filtradas || []) : (todas || []);

  if (subtitulo) {
    subtitulo.textContent = hayFiltroActivo
      ? `${enc.nivel} · Filtro activo: ${lista.length} de ${(todas || []).length} obras`
      : `${enc.nivel} · ${lista.length} obra(s) en tu alcance`;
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

    const est = String(o.ubicacion?.estado || "SIN ESTADO").toUpperCase();
    if (!porEstado[est]) porEstado[est] = { count: 0, sumaPct: 0 };
    porEstado[est].count += 1;
    porEstado[est].sumaPct += pct;

    const st = formatearEstatus(o.estatus);
    porEstatus[st] = (porEstatus[st] || 0) + 1;

    const etqs = Array.isArray(o.etiquetasClase) && o.etiquetasClase.length > 0
      ? o.etiquetasClase.map((x) => String(x || "GRIS").toUpperCase())
      : [String(o.etiquetaClase || "GRIS").toUpperCase()];
    const claveEtq = etqs.length > 1 ? etqs.join(" / ") : etqs[0];
    porEtiqueta[claveEtq] = (porEtiqueta[claveEtq] || 0) + 1;
  }

  const totalViviendas = totalAptos + totalCasas;
  const promGeneral = lista.length ? sumaAvance / lista.length : 0;
  const promActivas = obrasIniciadas ? sumaAvanceIniciadas / obrasIniciadas : 0;

  destinoKpis.innerHTML = `
    <div class="kpi-box"><small>Obras en Alcance</small><div><strong>${lista.length}</strong></div></div>
    <div class="kpi-box"><small>Avance Promedio General</small><div><strong>${promGeneral.toFixed(2).replace(".", ",")}%</strong></div></div>
    <div class="kpi-box"><small>Avance Prom. (${obrasIniciadas} con reporte)</small><div><strong>${promActivas.toFixed(2).replace(".", ",")}%</strong></div></div>
    <div class="kpi-box"><small>Familias / Habitantes</small><div><strong>${totalFamilias.toLocaleString("es-VE")} / ${totalHabitantes.toLocaleString("es-VE")}</strong></div></div>
  `;

  if (destinoMetas) {
    destinoMetas.innerHTML = `
      <div class="kpi-box" style="border-top-color:#d4a017;"><small>Total Viviendas (Aptos + Casas)</small><div><strong>${totalViviendas.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box"><small>Apartamentos / Casas</small><div><strong>${totalAptos.toLocaleString("es-VE")} / ${totalCasas.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box"><small>Edificios / Torres</small><div><strong>${totalEdif.toLocaleString("es-VE")}</strong></div></div>
      <div class="kpi-box"><small>Aulas / Personal</small><div><strong>${totalAulas.toLocaleString("es-VE")} / ${totalPersonal.toLocaleString("es-VE")}</strong></div></div>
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
          const partes = k.split(" / ");
          const badgesHtml = partes.length > 1
            ? `<span style="display:inline-flex; gap:4px; flex-wrap:wrap;">${partes.map((p) => `<span class="badge badge-${escaparHtml(p)}">${escaparHtml(p)}</span>`).join("")}</span>`
            : `<span class="badge badge-${escaparHtml(k)}">${escaparHtml(k === "GRIS" ? "SIN ETIQUETA (GRIS)" : k)}</span>`;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px solid var(--borde);">
              ${badgesHtml}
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
  document.getElementById(id)?.addEventListener("change", () => setTimeout(pintarResumen, 60));
});
document.getElementById("filtroTexto")?.addEventListener("input", () => setTimeout(pintarResumen, 60));
