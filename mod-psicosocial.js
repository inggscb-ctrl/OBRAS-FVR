// mod-psicosocial.js — Módulo Independiente de Atención Psicosocial (Privacidad Clínica Estricta)
// Separado de la OAC general: accesible EXCLUSIVAMENTE por PSICOLOGIA_OAC y SUPER_ADMIN.
// Recibe casos remitidos desde campo/OAC con tipo ATENCION_PSICOSOCIAL y lleva expediente reservado.
import { supabase } from "./supabase-api.js";
import { VE_ESTADOS_ETIQUETAS, normalizarEstadoVE, poblarSelectEstadosVE } from "./ve-geo.js";

let tabPsiActiva = "expedientes"; // "expedientes" | "remitidos"
let casosPsicoCache = [];
let remitidosPsicoCache = [];

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtFecha(iso) {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

function obtenerAuth() {
  return window.FVR_AUTH || { sesion: null, perfil: null, rolEfectivo: "ANON", esSuperAdmin: false };
}

function esAutorizadoPsico(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "").toUpperCase();
  return rol === "SUPER_ADMIN" || rol === "PSICOLOGIA_OAC";
}

function obtenerObrasApp() {
  return window.FVR_APP?.obtenerEstado?.()?.todas || [];
}

function inyectarEstilosPsico() {
  if (document.getElementById("estilosModPsicoFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosModPsicoFVR";
  st.textContent = `
    #btnTogglePsicosocial {
      border-bottom: 2.5px solid #06b6d4 !important;
      position: relative;
    }
    .psi-tabs {
      display: flex;
      gap: 7px;
      flex-wrap: wrap;
      margin: 12px 0;
    }
    .psi-tab-btn {
      padding: 7px 13px;
      border-radius: 999px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie-suave, #f8fafc);
      color: var(--texto, #0f172a);
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
    }
    .psi-tab-btn.activa {
      background: #0e7490;
      color: #ffffff;
      border-color: #0e7490;
    }
    @media print {
      #panelPsicosocialFVR { display: none !important; }
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazPsicosocial() {
  inyectarEstilosPsico();
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnTogglePsicosocial")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnTogglePsicosocial";
    btn.textContent = "Atención Psicosocial";
    btn.title = "Módulo reservado y confidencial — Psicología OAC";
    const refBtn = document.getElementById("btnToggleOAC");
    if (refBtn && refBtn.nextSibling) {
      barra.insertBefore(btn, refBtn.nextSibling);
    } else {
      barra.appendChild(btn);
    }

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelPsicosocialFVR");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarDatosPsicosocial();
      }
    });
  }

  if (!document.getElementById("panelPsicosocialFVR")) {
    const sec = document.createElement("section");
    sec.id = "panelPsicosocialFVR";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #0891b2;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Atención Psicosocial — Expediente Clínico Reservado</h3>
            <small style="color:var(--texto-suave);">
              Módulo independiente y confidencial. Solo visible para el especialista en Psicología y el Super Admin.
            </small>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" id="btnRecargarPsico" class="secundario" style="padding:5px 10px; font-size:0.78rem;">Actualizar</button>
            <button type="button" id="btnCerrarPsico" class="secundario">Cerrar</button>
          </div>
        </div>

        <div id="psiAvisoPrivado" class="oculto" style="margin-top:12px; padding:14px; border-radius:9px; background:#fef2f2; border:1px solid #fecaca; color:#991b1b; font-size:0.84rem;">
          Acceso restringido: este módulo está reservado exclusivamente para el perfil <strong>Atención Psicosocial (Psicólogo)</strong> y <strong>Super Admin</strong>.
        </div>

        <div id="psiContenidoPrivado">
          <div id="psiKpisBarra" class="kpis-fila" style="margin-top:12px;"></div>

          <div class="psi-tabs">
            <button type="button" id="tabPsiExpedientes" class="psi-tab-btn activa">Expedientes Confidenciales (0)</button>
            <button type="button" id="tabPsiRemitidos" class="psi-tab-btn">Casos Remitidos desde Campo / OAC (0)</button>
          </div>

          <!-- TAB 1: EXPEDIENTES CONFIDENCIALES -->
          <div id="vistaPsiExpedientes">
            <form id="formIndepPsico" style="padding:14px; border:1px solid #0891b2; border-radius:10px; background:var(--superficie-suave); margin-bottom:14px;">
              <strong style="display:block; margin-bottom:10px; color:#0e7490; font-size:0.93rem;">Registrar Nueva Ficha Confidencial de Atención Psicosocial</strong>
              <div class="grid-2">
                <div>
                  <label for="psiIndNombre">Nombre del Atendido *</label>
                  <input id="psiIndNombre" type="text" required style="width:100%;" />
                </div>
                <div>
                  <label for="psiIndCedula">Cédula / Teléfono</label>
                  <input id="psiIndCedula" type="text" placeholder="Ej. V-12345678 · 0414-0000000" style="width:100%;" />
                </div>
                <div>
                  <label for="psiIndObra">Obra / Urbanismo (opcional)</label>
                  <select id="psiIndObra" style="width:100%;"></select>
                </div>
                <div>
                  <label for="psiIndEstado">Entidad Federal *</label>
                  <select id="psiIndEstado" required style="width:100%;"></select>
                </div>
                <div>
                  <label for="psiIndRiesgo">Nivel de Riesgo Psicosocial *</label>
                  <select id="psiIndRiesgo" required style="width:100%;">
                    <option value="">— Selecciona nivel de riesgo —</option>
                    <option value="BAJO">BAJO</option>
                    <option value="MODERADO">MODERADO</option>
                    <option value="ALTO">ALTO</option>
                    <option value="CRITICO">CRÍTICO (Atención prioritaria)</option>
                  </select>
                </div>
                <div>
                  <label for="psiIndEstatus">Estatus del Seguimiento *</label>
                  <select id="psiIndEstatus" required style="width:100%;">
                    <option value="">— Selecciona estatus —</option>
                    <option value="ABIERTO">Abierto / Ingreso</option>
                    <option value="EN_SEGUIMIENTO">En Seguimiento</option>
                    <option value="DERIVADO">Derivado a Red de Salud</option>
                    <option value="CERRADO">Cerrado / Alta</option>
                  </select>
                </div>
                <div>
                  <label for="psiIndEdad">Edad (opcional)</label>
                  <input id="psiIndEdad" type="number" min="0" max="120" style="width:100%;" />
                </div>
                <div>
                  <label for="psiIndProxima">Próxima Sesión / Visita</label>
                  <input id="psiIndProxima" type="date" style="width:100%;" />
                </div>
                <div style="grid-column: 1 / -1;">
                  <label for="psiIndMotivo">Motivo de Atención / Situación Detectada *</label>
                  <input id="psiIndMotivo" type="text" required placeholder="Ej. Acompañamiento emocional a grupo familiar / ansiedad post-evento" style="width:100%;" />
                </div>
                <div style="grid-column: 1 / -1;">
                  <label for="psiIndNotas">Notas Confidenciales de Intervención (Solo Psicología)</label>
                  <textarea id="psiIndNotas" rows="2" placeholder="Observaciones reservadas, orientación aplicada o derivación..." style="width:100%;"></textarea>
                </div>
              </div>
              <div style="margin-top:10px;">
                <button type="submit" id="btnGuardarIndPsico" style="background:#0e7490;">Guardar Ficha Confidencial</button>
              </div>
            </form>

            <div style="overflow-x:auto;">
              <table>
                <thead>
                  <tr>
                    <th>Código / Fecha</th>
                    <th>Beneficiario / Estado</th>
                    <th>Riesgo / Estatus</th>
                    <th>Motivo y Seguimiento</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody id="tbodyIndPsico">
                  <tr><td colspan="5">Cargando expedientes confidenciales...</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- TAB 2: CASOS REMITIDOS DESDE CAMPO / OAC -->
          <div id="vistaPsiRemitidos" class="oculto">
            <div style="padding:9px 12px; border-radius:8px; background:#ecfeff; border:1px solid #a5f3fc; color:#155e75; font-size:0.8rem; margin-bottom:10px;">
              Aquí llegan las solicitudes levantadas por Supervisores, Estadales u OAC con tipo <strong>Atención Psicosocial</strong> para que las conviertas en ficha confidencial en 1 clic.
            </div>
            <div id="contPsiRemitidos"></div>
          </div>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    document.getElementById("btnCerrarPsico")?.addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("btnRecargarPsico")?.addEventListener("click", cargarDatosPsicosocial);
    document.getElementById("tabPsiExpedientes")?.addEventListener("click", () => cambiarTabPsi("expedientes"));
    document.getElementById("tabPsiRemitidos")?.addEventListener("click", () => cambiarTabPsi("remitidos"));
    document.getElementById("formIndepPsico")?.addEventListener("submit", guardarFichaIndepPsico);
  }
}

function cambiarTabPsi(tab) {
  tabPsiActiva = tab;
  document.getElementById("tabPsiExpedientes")?.classList.toggle("activa", tab === "expedientes");
  document.getElementById("tabPsiRemitidos")?.classList.toggle("activa", tab === "remitidos");
  document.getElementById("vistaPsiExpedientes")?.classList.toggle("oculto", tab !== "expedientes");
  document.getElementById("vistaPsiRemitidos")?.classList.toggle("oculto", tab !== "remitidos");
}

function poblarSelectsPsico() {
  const obras = obtenerObrasApp();
  const selO = document.getElementById("psiIndObra");
  if (selO) {
    const prev = selO.value;
    selO.innerHTML =
      `<option value="">— Obra / Urbanismo (opcional) —</option>` +
      obras.map((o) => `<option value="${o.id}">${escaparHtml(o.codigo)} — ${escaparHtml(o.ubicacion?.estado || "")} — ${escaparHtml(o.nombre.slice(0, 62))}</option>`).join("");
    selO.value = prev;
  }
  const selE = document.getElementById("psiIndEstado");
  if (selE && selE.options.length < 24) {
    poblarSelectEstadosVE(selE, { incluirTodos: false, valorActual: "" });
  }
}

async function guardarFichaIndepPsico(e) {
  e.preventDefault();
  const auth = obtenerAuth();
  if (!auth.sesion || !esAutorizadoPsico(auth)) return;

  const est = document.getElementById("psiIndEstado")?.value || "";
  const riesgo = document.getElementById("psiIndRiesgo")?.value || "";
  const estatus = document.getElementById("psiIndEstatus")?.value || "";
  if (!est || !riesgo || !estatus) {
    alert("Selecciona Entidad Federal, Nivel de Riesgo y Estatus.");
    return;
  }

  const btn = document.getElementById("btnGuardarIndPsico");
  if (btn) btn.disabled = true;
  const obraVal = document.getElementById("psiIndObra")?.value || "";
  const { error } = await supabase.from("oac_casos_psicosociales").insert({
    obra_id: obraVal ? Number(obraVal) : null,
    estado_geografico: est,
    beneficiario_nombre: document.getElementById("psiIndNombre").value.trim(),
    beneficiario_cedula: document.getElementById("psiIndCedula").value.trim() || null,
    edad: document.getElementById("psiIndEdad").value ? Number(document.getElementById("psiIndEdad").value) : null,
    nivel_riesgo: riesgo,
    estatus,
    proxima_sesion: document.getElementById("psiIndProxima").value || null,
    motivo_consulta: document.getElementById("psiIndMotivo").value.trim(),
    notas_confidenciales: document.getElementById("psiIndNotas").value.trim() || null,
    registrado_por_id: auth.sesion.user.id,
    registrado_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo
  });
  if (btn) btn.disabled = false;

  if (error) {
    alert("Error guardando ficha confidencial: " + error.message);
    return;
  }

  alert("Ficha confidencial guardada.");
  e.target.reset();
  await cargarDatosPsicosocial();
}

async function cargarDatosPsicosocial() {
  const auth = obtenerAuth();
  if (!auth.sesion) return;

  const aut = esAutorizadoPsico(auth);
  document.getElementById("psiAvisoPrivado")?.classList.toggle("oculto", aut);
  document.getElementById("psiContenidoPrivado")?.classList.toggle("oculto", !aut);
  if (!aut) return;

  poblarSelectsPsico();

  const [rCasos, rRem] = await Promise.all([
    supabase.from("oac_casos_psicosociales").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("oac_solicitudes").select("*").eq("tipo_atencion", "ATENCION_PSICOSOCIAL").order("created_at", { ascending: false }).limit(100)
  ]);

  casosPsicoCache = rCasos?.error ? [] : (rCasos?.data || []);
  remitidosPsicoCache = rRem?.error ? [] : (rRem?.data || []);

  const abiertos = casosPsicoCache.filter((c) => ["ABIERTO", "EN_SEGUIMIENTO"].includes(c.estatus)).length;
  const criticos = casosPsicoCache.filter((c) => ["ALTO", "CRITICO"].includes(c.nivel_riesgo) && ["ABIERTO", "EN_SEGUIMIENTO"].includes(c.estatus)).length;
  const remPend = remitidosPsicoCache.filter((r) => ["ABIERTA", "EN_ATENCION"].includes(r.estatus)).length;

  document.getElementById("tabPsiExpedientes").textContent = `Expedientes Confidenciales (${casosPsicoCache.length})`;
  document.getElementById("tabPsiRemitidos").textContent = `Casos Remitidos (${remitidosPsicoCache.length})`;

  const kpiEl = document.getElementById("psiKpisBarra");
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="kpi-box" style="border-top-color:#0891b2;"><small>Total Expedientes</small><div><strong>${casosPsicoCache.length}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#d97706;"><small>En Seguimiento Activo</small><div><strong>${abiertos}</strong></div></div>
      <div class="kpi-box" style="${criticos > 0 ? "border-top-color:#dc2626;" : "border-top-color:#15803d;"}"><small>Riesgo Alto / Crítico</small><div><strong style="color:${criticos > 0 ? "#dc2626" : "#15803d"};">${criticos}</strong></div></div>
      <div class="kpi-box" style="border-top-color:#0f2c59;"><small>Remitidos Pendientes</small><div><strong>${remPend}</strong></div></div>
    `;
  }

  renderizarTablaPsicoIndep();
  renderizarRemitidosPsico();
}

function renderizarTablaPsicoIndep() {
  const tbody = document.getElementById("tbodyIndPsico");
  if (!tbody) return;
  if (!casosPsicoCache.length) {
    tbody.innerHTML = `<tr><td colspan="5">Sin expedientes confidenciales registrados aún.</td></tr>`;
    return;
  }

  tbody.innerHTML = casosPsicoCache
    .map((p) => {
      const rCls = p.nivel_riesgo === "CRITICO" || p.nivel_riesgo === "ALTO" ? "badge-ROJO" : p.nivel_riesgo === "MODERADO" ? "badge-AMARILLO" : "badge-VERDE";
      return `
        <tr data-psi-ind-id="${p.id}">
          <td style="white-space:nowrap; font-size:0.79rem;">
            <strong>${escaparHtml(p.codigo_reserva || `PSI-${p.id}`)}</strong>
            <small style="display:block; color:var(--texto-suave);">${fmtFecha(p.created_at)}</small>
          </td>
          <td style="font-size:0.81rem;">
            <strong>${escaparHtml(p.beneficiario_nombre)}</strong>${p.edad ? ` (${p.edad} años)` : ""}
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(p.beneficiario_cedula || "—")} · ${escaparHtml(VE_ESTADOS_ETIQUETAS[normalizarEstadoVE(p.estado_geografico)] || p.estado_geografico)}</small>
          </td>
          <td style="white-space:nowrap;">
            <span class="badge ${rCls}">${escaparHtml(p.nivel_riesgo)}</span>
            <div style="margin-top:4px;">
              <select class="sel-psi-ind-est" style="padding:3px 6px; font-size:0.75rem;">
                <option value="ABIERTO" ${p.estatus === "ABIERTO" ? "selected" : ""}>Abierto</option>
                <option value="EN_SEGUIMIENTO" ${p.estatus === "EN_SEGUIMIENTO" ? "selected" : ""}>En Seguimiento</option>
                <option value="DERIVADO" ${p.estatus === "DERIVADO" ? "selected" : ""}>Derivado</option>
                <option value="CERRADO" ${p.estatus === "CERRADO" ? "selected" : ""}>Cerrado</option>
              </select>
            </div>
          </td>
          <td style="font-size:0.8rem;">
            <strong>${escaparHtml(p.motivo_consulta)}</strong>
            ${p.notas_confidenciales ? `<small style="display:block; color:var(--texto-suave); margin-top:2px;">${escaparHtml(p.notas_confidenciales)}</small>` : ""}
            ${p.proxima_sesion ? `<small style="display:block; color:#0e7490;">Próxima sesión: ${fmtFecha(p.proxima_sesion)}</small>` : ""}
          </td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn-upd-psi-ind" style="padding:4px 8px; font-size:0.75rem; background:#0e7490;">Guardar</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-upd-psi-ind").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tr = btn.closest("tr");
      const id = Number(tr?.getAttribute("data-psi-ind-id"));
      const est = tr.querySelector(".sel-psi-ind-est")?.value || "ABIERTO";
      btn.disabled = true;
      const { error } = await supabase
        .from("oac_casos_psicosociales")
        .update({ estatus: est, updated_at: new Date().toISOString() })
        .eq("id", id);
      btn.disabled = false;
      if (error) alert("Error actualizando ficha: " + error.message);
      else await cargarDatosPsicosocial();
    });
  });
}

function renderizarRemitidosPsico() {
  const cont = document.getElementById("contPsiRemitidos");
  if (!cont) return;
  if (!remitidosPsicoCache.length) {
    cont.innerHTML = `<div class="kpi-box"><small style="color:var(--texto-suave); text-transform:none;">No hay casos remitidos de atención psicosocial pendientes.</small></div>`;
    return;
  }

  cont.innerHTML = remitidosPsicoCache
    .map((r) => `
      <div style="border:1px solid var(--borde); border-left:4px solid #0891b2; border-radius:9px; padding:11px 13px; margin-bottom:9px; background:var(--superficie);">
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
          <div>
            <strong>${escaparHtml(r.codigo_caso || `OAC-${r.id}`)}</strong> ·
            <strong>${escaparHtml(r.beneficiario_nombre)}</strong>
            <small style="color:var(--texto-suave); margin-left:6px;">${escaparHtml(r.estado_geografico)} ${r.beneficiario_telefono ? `· ${escaparHtml(r.beneficiario_telefono)}` : ""}</small>
          </div>
          <span class="badge ${r.estatus === "RESUELTA" ? "badge-VERDE" : "badge-AMARILLO"}">${escaparHtml(r.estatus)}</span>
        </div>
        <div style="margin-top:5px; font-size:0.82rem;">${escaparHtml(r.descripcion)}</div>
        <div style="margin-top:7px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <small style="color:var(--texto-suave);">Remitió: ${escaparHtml(r.solicitado_por_nombre || "—")} · ${fmtFecha(r.created_at)}</small>
          <button type="button" class="btn-ingresar-psi" data-rem-id="${r.id}" style="background:#0e7490; padding:4px 10px; font-size:0.75rem;">Abrir como Ficha Confidencial →</button>
        </div>
      </div>
    `)
    .join("");

  cont.querySelectorAll(".btn-ingresar-psi").forEach((b) => {
    b.addEventListener("click", () => {
      const id = Number(b.getAttribute("data-rem-id"));
      const r = remitidosPsicoCache.find((x) => Number(x.id) === id);
      if (!r) return;
      cambiarTabPsi("expedientes");
      document.getElementById("psiIndNombre").value = r.beneficiario_nombre || "";
      document.getElementById("psiIndCedula").value = [r.beneficiario_cedula, r.beneficiario_telefono].filter(Boolean).join(" · ");
      const selE = document.getElementById("psiIndEstado");
      if (selE) selE.value = normalizarEstadoVE(r.estado_geografico || "CARACAS");
      if (r.obra_id) {
        const selO = document.getElementById("psiIndObra");
        if (selO) selO.value = String(r.obra_id);
      }
      document.getElementById("psiIndMotivo").value = (r.descripcion || "").slice(0, 140);
      document.getElementById("psiIndRiesgo")?.focus();
    });
  });
}

function iniciarModuloPsicosocial() {
  crearInterfazPsicosocial();
  window.FVR_PERMISOS?.reaplicar?.();
  window.addEventListener("fvr:auth-cambio", () => {
    window.FVR_PERMISOS?.reaplicar?.();
    const p = document.getElementById("panelPsicosocialFVR");
    if (p && !p.classList.contains("oculto") && obtenerAuth().sesion) cargarDatosPsicosocial();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarModuloPsicosocial);
} else {
  iniciarModuloPsicosocial();
}
