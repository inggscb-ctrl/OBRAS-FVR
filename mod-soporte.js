// mod-soporte.js — Canal discreto de Soporte Técnico (Fallas, Sugerencias y Dudas de la Plataforma)
import { supabase } from "./supabase-api.js";

let tabSoporteActiva = "enviar"; // "enviar" | "mis_tickets"

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatearFechaHora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function detectarModuloActivo() {
  const candidatos = [
    ["panelSalaSituacional", "CCO (Centro de Control de Operaciones)"],
    ["panelAsignarSupervisoresFVR", "Asignar Obras (Supervisores)"],
    ["panelListaNegraFVR", "Lista Negra (Sin Atender)"],
    ["panelOACFVR", "Atención Ciudadano (OAC)"],
    ["panelPsicosocialFVR", "Atención Psicosocial (Privado)"],
    ["panelEntesProcuraFVR", "Entes Adscritos / Procura"],
    ["panelPartidasFVR", "Partidas / Obras Extras"],
    ["panelExpedientesFVR", "Expedientes"],
    ["panelAvancesSemanales", "Avances Semanales"],
    ["panelReportesRapidosFVR", "Reportes Rápidos / Contingencias"],
    ["panelGestionBloques", "Edificios / Casas"],
    ["panelGestionFotos", "Evidencias Fotográficas"],
    ["panelDashboardEstadal", "Dashboard General"],
    ["panelCronogramaAlertas", "Cronograma / Alertas"],
    ["panelDirectorioFVR", "Directorio"],
    ["panelSinEtiquetaGris", "Sin Etiqueta (Gris)"],
    ["panelSeguridadAdmin", "Usuarios y Seguridad"],
    ["panelPermisosSuperAdmin", "Atributos"],
    ["fichaEjecutiva", "Ficha Ejecutiva"],
    ["fichaTecnica", "Ficha Técnica"]
  ];
  for (const [id, nombre] of candidatos) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains("oculto")) return nombre;
  }
  return "Inicio / Mapa";
}

function inyectarEstilosSoporte() {
  if (document.getElementById("estilosModSoporteFVR")) return;
  const st = document.createElement("style");
  st.id = "estilosModSoporteFVR";
  st.textContent = `
    #btnSoporteFlotanteFVR {
      position: fixed;
      right: 14px;
      bottom: 14px;
      z-index: 940;
      padding: 8px 13px;
      border-radius: 999px;
      background: #0f2c59;
      color: #ffffff;
      border: 2px solid #d4a017;
      font-size: 0.78rem;
      font-weight: 800;
      box-shadow: 0 6px 18px rgba(15, 44, 89, 0.35);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    #btnSoporteFlotanteFVR:hover {
      background: #173d7a;
    }
    body.sin-sesion #btnSoporteFlotanteFVR {
      display: none !important;
    }
    @media print {
      #btnSoporteFlotanteFVR,
      #modalSoporteFVR {
        display: none !important;
      }
    }
    .modal-soporte-overlay {
      position: fixed;
      inset: 0;
      z-index: 2100;
      background: rgba(15, 23, 42, 0.58);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
    }
    .modal-soporte-card {
      width: 100%;
      max-width: 500px;
      max-height: 90vh;
      overflow-y: auto;
      background: var(--superficie, #ffffff);
      color: var(--texto, #0f172a);
      border-radius: 14px;
      border-top: 5px solid #d4a017;
      padding: 18px;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
    }
  `;
  document.head.appendChild(st);
}

function crearInterfazSoporte() {
  inyectarEstilosSoporte();

  if (!document.getElementById("btnSoporteFlotanteFVR")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnSoporteFlotanteFVR";
    btn.title = "Reportar falla técnica o enviar sugerencia de la plataforma";
    btn.innerHTML = `<span aria-hidden="true">🛠</span><span>Soporte</span>`;
    document.body.appendChild(btn);
    btn.addEventListener("click", () => {
      document.getElementById("modalSoporteFVR")?.classList.remove("oculto");
      if (tabSoporteActiva === "mis_tickets") cargarMisTicketsSoporte();
    });
  }

  if (!document.getElementById("modalSoporteFVR")) {
    const modal = document.createElement("div");
    modal.id = "modalSoporteFVR";
    modal.className = "modal-soporte-overlay oculto";
    modal.innerHTML = `
      <div class="modal-soporte-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
          <div>
            <h3 style="margin:0; font-size:1.02rem; color:var(--primario);">Soporte Técnico de la Plataforma</h3>
            <small style="color:var(--texto-suave);">Reporta fallas técnicas, dudas de uso o sugerencias de mejora</small>
          </div>
          <button type="button" id="btnCerrarModalSoporte" class="secundario" style="padding:4px 9px;">✕</button>
        </div>

        <div style="display:flex; gap:6px; margin-bottom:12px;">
          <button type="button" id="tabSopEnviar" class="partidas-tab-btn activa" style="flex:1;">Enviar Reporte</button>
          <button type="button" id="tabSopHistorial" class="partidas-tab-btn" style="flex:1;">Mis Tickets</button>
        </div>

        <form id="formEnviarSoporte" style="display:flex; flex-direction:column; gap:10px;">
          <div>
            <label for="sopTipoSel">Tipo de Novedad *</label>
            <select id="sopTipoSel" required style="width:100%;">
              <option value="">— Selecciona tipo de novedad —</option>
              <option value="FALLA">Falla / Error técnico en la plataforma</option>
              <option value="SUGERENCIA">Sugerencia de mejora</option>
              <option value="DUDA">Duda sobre cómo usar un módulo</option>
            </select>
          </div>
          <div>
            <label for="sopAsuntoInp">Asunto breve *</label>
            <input id="sopAsuntoInp" type="text" required placeholder="Ej. No me carga la foto en el módulo de avances" style="width:100%;" />
          </div>
          <div>
            <label for="sopDescInp">Descripción detallada *</label>
            <textarea id="sopDescInp" rows="3" required placeholder="Explica qué ocurrió o qué mejora sugieres..." style="width:100%;"></textarea>
          </div>
          <div>
            <label for="sopCapturaInp">Captura de pantalla (opcional)</label>
            <input id="sopCapturaInp" type="file" accept="image/*" style="width:100%;" />
          </div>
          <button type="submit" id="btnSubmitSoporte" style="background:#0f2c59; padding:10px;">Enviar al Soporte Técnico</button>
        </form>

        <div id="vistaMisTicketsSoporte" class="oculto"></div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("btnCerrarModalSoporte")?.addEventListener("click", () => modal.classList.add("oculto"));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.add("oculto");
    });

    document.getElementById("tabSopEnviar")?.addEventListener("click", () => {
      tabSoporteActiva = "enviar";
      document.getElementById("tabSopEnviar")?.classList.add("activa");
      document.getElementById("tabSopHistorial")?.classList.remove("activa");
      document.getElementById("formEnviarSoporte")?.classList.remove("oculto");
      document.getElementById("vistaMisTicketsSoporte")?.classList.add("oculto");
    });

    document.getElementById("tabSopHistorial")?.addEventListener("click", () => {
      tabSoporteActiva = "mis_tickets";
      document.getElementById("tabSopHistorial")?.classList.add("activa");
      document.getElementById("tabSopEnviar")?.classList.remove("activa");
      document.getElementById("formEnviarSoporte")?.classList.add("oculto");
      document.getElementById("vistaMisTicketsSoporte")?.classList.remove("oculto");
      cargarMisTicketsSoporte();
    });

    document.getElementById("formEnviarSoporte")?.addEventListener("submit", enviarTicketSoporte);
  }
}

async function enviarTicketSoporte(e) {
  e.preventDefault();
  const auth = window.FVR_AUTH || {};
  if (!auth.sesion?.user?.id) {
    alert("Debes iniciar sesión para enviar un reporte de soporte.");
    return;
  }

  const tipoSop = document.getElementById("sopTipoSel")?.value || "";
  if (!tipoSop) {
    alert("Selecciona el tipo de novedad.");
    document.getElementById("sopTipoSel")?.focus();
    return;
  }

  const btn = document.getElementById("btnSubmitSoporte");
  if (btn) btn.disabled = true;

  try {
    let capturaUrl = null;
    let capturaNombre = null;
    const file = document.getElementById("sopCapturaInp")?.files?.[0] || null;
    if (file) {
      const limpio = String(file.name || "captura.png").replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `soporte/${auth.sesion.user.id}/${Date.now()}_${limpio}`;
      const { error: errUp } = await supabase.storage.from("documentos-fvr").upload(path, file, { upsert: false });
      if (errUp) throw new Error("Error subiendo captura: " + errUp.message);
      const { data: pub } = supabase.storage.from("documentos-fvr").getPublicUrl(path);
      capturaUrl = pub?.publicUrl || null;
      capturaNombre = file.name;
    }

    const obraActual = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
    const dispInfo = `${window.innerWidth}x${window.innerHeight} · ${navigator.userAgent.slice(0, 120)}`;

    const payload = {
      usuario_id: auth.sesion.user.id,
      usuario_nombre: auth.perfil?.nombre_completo || "Usuario FVR",
      usuario_cedula: auth.perfil?.cedula || null,
      usuario_telefono: auth.perfil?.telefono || null,
      usuario_rol: auth.rolEfectivo || auth.perfil?.rol || "USUARIO",
      tipo: document.getElementById("sopTipoSel").value,
      asunto: document.getElementById("sopAsuntoInp").value.trim(),
      descripcion: document.getElementById("sopDescInp").value.trim(),
      modulo_activo: detectarModuloActivo(),
      obra_codigo: obraActual?.codigo || null,
      dispositivo_info: dispInfo,
      captura_url: capturaUrl,
      captura_nombre: capturaNombre
    };

    const { error } = await supabase.from("plataforma_soporte_tickets").insert(payload);
    if (error) throw error;

    e.target.reset();
    alert("¡Gracias! Tu reporte fue enviado al Administrador de la plataforma.");
    window.FVR_SEGURIDAD?.recargarNotificacionesAdmin?.();
    document.getElementById("tabSopHistorial")?.click();
  } catch (err) {
    alert("No se pudo enviar el reporte: " + (err.message || "Intenta de nuevo."));
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function cargarMisTicketsSoporte() {
  const cont = document.getElementById("vistaMisTicketsSoporte");
  const auth = window.FVR_AUTH || {};
  if (!cont || !auth.sesion?.user?.id) return;

  cont.innerHTML = `<small style="color:var(--texto-suave);">Cargando tus tickets...</small>`;
  const { data, error } = await supabase
    .from("plataforma_soporte_tickets")
    .select("*")
    .eq("usuario_id", auth.sesion.user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    cont.innerHTML = `<small style="color:#dc2626;">Error: ${escaparHtml(error.message)}</small>`;
    return;
  }

  if (!data?.length) {
    cont.innerHTML = `<small style="color:var(--texto-suave);">Aún no has enviado reportes de soporte.</small>`;
    return;
  }

  cont.innerHTML = data.map((t) => {
    const bEst = t.estatus === "RESUELTO" ? "badge-VERDE" : t.estatus === "EN_REVISION" ? "badge-AMARILLO" : "badge-NEUTRO";
    return `
      <div style="border:1px solid var(--borde); border-radius:8px; padding:10px; margin-bottom:8px; font-size:0.8rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong>${escaparHtml(t.codigo_ticket || `SOP-${t.id}`)} · ${escaparHtml(t.tipo)}</strong>
          <span class="badge ${bEst}" style="font-size:0.68rem;">${escaparHtml(t.estatus)}</span>
        </div>
        <div style="font-weight:700; margin-top:4px;">${escaparHtml(t.asunto)}</div>
        <div style="color:var(--texto-suave); margin-top:2px;">${escaparHtml(t.descripcion)}</div>
        <small style="display:block; color:var(--texto-suave); margin-top:4px;">${formatearFechaHora(t.created_at)}</small>
        ${t.respuesta_admin ? `<div style="margin-top:6px; padding:6px 8px; border-left:3px solid #15803d; background:var(--superficie-suave);"><strong>Respuesta Soporte:</strong> ${escaparHtml(t.respuesta_admin)}</div>` : ""}
      </div>
    `;
  }).join("");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", crearInterfazSoporte);
} else {
  crearInterfazSoporte();
}
