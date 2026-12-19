// mod-seguridad.js — Bloque 1 (v3): Acceso en 2 Pasos (Cédula+Tel -> PIN -> 2FA), 10 Roles (incl. Ingeniero Supervisor), 24 Estados VE, Simulador y Log Público
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { supabase, formatearNombreSupervisorIng } from "./supabase-api.js";
import { VE_ESTADOS_ETIQUETAS, normalizarEstadoVE } from "./ve-geo.js";

const DOMINIO_INTERNO = "fvr-sistema.org";

const ROLES_CATALOGO = {
  SUPER_ADMIN: {
    nivel: "Nivel 3 · Estratégico (Admin)",
    etiqueta: "Super Admin",
    badge: "badge-ROJO",
    desc: "Control absoluto nacional, gestión de usuarios/2FA, soporte técnico y simulador de roles."
  },
  PRESIDENCIA: {
    nivel: "Nivel 4 · Político",
    etiqueta: "Presidencia FVR (Ing. Jacquelin Farías)",
    badge: "badge-AMARILLO",
    desc: "Comando superior, CCO (Centro de Control de Operaciones) y consolidado nacional."
  },
  DIRECTOR_GENERAL: {
    nivel: "Nivel 3 · Estratégico",
    etiqueta: "Dir. Ejecución de Seguimiento y Control (DG)",
    badge: "badge-AMARILLO",
    desc: "Ing. Osmel Mejías — Seguimiento integral nacional, validación suprema, fecha de entrega y asignación exclusiva de supervisores."
  },
  DIRECTORA_CONTRATACIONES: {
    nivel: "Nivel 3 · Estratégico",
    etiqueta: "Directora de Ejecución de Obras",
    badge: "badge-ROJO",
    desc: "Ing. Siboney Tineo — Autoridad única de aprobación definitiva de nuevas partidas/obras extras y expedientes."
  },
  DIRECTOR_MATERIALES: {
    nivel: "Nivel 3 · Estratégico",
    etiqueta: "Dir. Procura y Logística de Materiales",
    badge: "badge-AMARILLO",
    desc: "Ramón Narváez — Procura, logística de materiales, nóminas y catálogo de Entes Adscritos."
  },
  GESTION_SOCIAL: {
    nivel: "Nivel 3 · Estratégico",
    etiqueta: "Oficina de Atención al Ciudadano (OAC)",
    badge: "badge-VERDE",
    desc: "Atención ciudadana, casos sociales, jornadas comunitarias y entregas de ayudas."
  },
  PSICOLOGIA_OAC: {
    nivel: "Nivel 3 · Especialista Reservado",
    etiqueta: "Atención Psicosocial (Psicólogo)",
    badge: "badge-VERDE",
    desc: "Módulo clínico independiente y confidencial para atención psicosocial."
  },
  RESPONSABLE_ENTE: {
    nivel: "Nivel 1 · Operativo Ente",
    etiqueta: "Responsable de Ente Adscrito",
    badge: "badge-NEUTRO",
    desc: "Carga los avances de ejecución de las obras asignadas a su Ente Adscrito."
  },
  INGENIERO_SUPERVISOR: {
    nivel: "Nivel 2 · Operacional",
    etiqueta: "Ingeniero Supervisor",
    badge: "badge-VERDE",
    desc: "Apoyo técnico de Seguimiento y Control: supervisión de obras contratadas y entes adscritos."
  },
  UNIDAD_CONTRATACIONES: {
    nivel: "Nivel 2 · Operacional",
    etiqueta: "Unidad de Apoyo de Ejecución de Obras",
    badge: "badge-VERDE",
    desc: "Alta de obras nuevas (sin asignar supervisor), directorio, expedientes y cierre de adendums."
  },
  UNIDAD_MATERIALES: {
    nivel: "Nivel 2 · Operacional",
    etiqueta: "Unidad de Apoyo / Ingenieros de Materiales",
    badge: "badge-VERDE",
    desc: "Apoyo técnico-logístico de la Dirección de Procura y Logística de Materiales."
  },
  INSPECCION: {
    nivel: "Nivel 1 · Operativo",
    etiqueta: "Inspección (Gerencia Inspectora)",
    badge: "badge-NEUTRO",
    desc: "Primera validación técnica de avances, hallazgos patológicos y criterio técnico en partidas."
  },
  CONTRATISTA: {
    nivel: "Nivel 1 · Operativo",
    etiqueta: "Contratista (Empresa Ejecutora)",
    badge: "badge-NEUTRO",
    desc: "Carga de avances semanales, evidencias fotográficas, alertas y solicitud de nuevas partidas."
  },
  PENDIENTE: {
    nivel: "En espera de aprobación",
    etiqueta: "Pendiente de Activación",
    badge: "badge-NEUTRO",
    desc: "Cuenta registrada esperando aprobación y asignación de rol por el Super Admin."
  }
};

const CLAVES_24_ESTADOS = Object.keys(VE_ESTADOS_ETIQUETAS).sort((a, b) =>
  VE_ESTADOS_ETIQUETAS[a].localeCompare(VE_ESTADOS_ETIQUETAS[b], "es")
);
const ESTADOS_FVR = ["TODOS", ...CLAVES_24_ESTADOS];

function etiquetaEstadoSeg(clave) {
  if (clave === "TODOS") return "TODOS (Alcance Nacional)";
  return VE_ESTADOS_ETIQUETAS[clave] || clave;
}

let sesionActual = null;
let perfilReal = null;
let configSeguridad = { exigir_login: false, permitir_autoregistro: true };

// Estado del Simulador exclusivo para SUPER_ADMIN
let rolSimulado = null;
let estadoSimulado = "LA GUAIRA";
let empresaSimuladaId = null;

// Estado temporal del flujo en 2 pasos y 2FA
let loginTemp = { cedulaVis: "", emailInterno: "", telefonoNorm: "" };
let factor2faEnProceso = null;
let modoModalAuth = "login_p1"; // "login_p1" | "login_p2" | "registro" | "mfa_verify" | "mfa_enroll"
let aplicarSesionUnicaTrasLogin = false;

// Cachés ligeras
let usuariosCache = [];
let resetsPinCache = [];
let ticketsSoporteCache = [];
let tabBandejaAdmin = "registros"; // "registros" | "resets" | "soporte"
let contratistasCat = [];
let inspectorasCat = [];
let supervisoresCat = [];
let mapaRelacionObras = {};

function construirUrlWhatsAppVE(telefono, mensaje) {
  let tel = String(telefono || "").replace(/\D/g, "");
  if (!tel) return "";
  if (tel.startsWith("0")) tel = "58" + tel.slice(1);
  else if (!tel.startsWith("58") && tel.length === 10) tel = "58" + tel;
  return `https://wa.me/${tel}?text=${encodeURIComponent(mensaje || "")}`;
}

function generarPinTemporal6() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizarCedula(raw) {
  const limpio = String(raw || "").toUpperCase().replace(/[^VEJPG0-9]/g, "");
  if (!limpio) return { visible: "", emailInterno: "" };
  const tienePrefijo = /^[VEJPG]/.test(limpio);
  const letra = tienePrefijo ? limpio[0] : "V";
  const digitos = (tienePrefijo ? limpio.slice(1) : limpio).replace(/\D/g, "");
  if (!digitos) return { visible: "", emailInterno: "" };
  return {
    visible: `${letra}-${digitos}`,
    emailInterno: `${letra.toLowerCase()}${digitos}@${DOMINIO_INTERNO}`
  };
}

function normalizarTelefono(raw) {
  return String(raw || "").replace(/\D/g, "");
}

function formatearFechaHora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function inyectarEstilosSeguridad() {
  if (document.getElementById("estilosModSeguridadFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModSeguridadFVR";
  style.textContent = `
    /* En la portada (sin sesión), solo queda visible el botón amarillo central */
    body.sin-sesion #btnAccesoSeguridad {
      display: none !important;
    }

    #btnAccesoSeguridad {
      border-bottom: 2.5px solid #38bdf8 !important;
      font-weight: 700 !important;
    }

    #btnPanelUsuariosAdmin {
      border-bottom: 2.5px solid #ef4444 !important;
      position: relative;
    }

    .badge-alerta-admin-fvr {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      margin-left: 6px;
      border-radius: 999px;
      background: #dc2626;
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 800;
    }

    .pin-eye-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .pin-eye-wrap input {
      width: 100% !important;
      padding-right: 42px !important;
    }

    .btn-toggle-pin-eye {
      position: absolute;
      right: 6px;
      top: 50%;
      transform: translateY(-50%);
      background: transparent !important;
      border: none !important;
      color: #475569 !important;
      padding: 4px 7px !important;
      font-size: 1rem !important;
      cursor: pointer;
      line-height: 1;
      box-shadow: none !important;
    }

    .btn-toggle-pin-eye:hover {
      color: #0f2c59 !important;
    }

    .btn-link-olvide-pin {
      background: transparent !important;
      border: none !important;
      color: #0369a1 !important;
      text-decoration: underline;
      font-size: 0.8rem !important;
      font-weight: 600 !important;
      padding: 4px 0 !important;
      cursor: pointer;
      display: inline-block;
      box-shadow: none !important;
    }

    .bandeja-admin-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }

    .bandeja-admin-tab {
      padding: 6px 12px;
      font-size: 0.8rem;
      border-radius: 8px;
      border: 1px solid var(--borde);
      background: var(--superficie);
      color: var(--texto);
      cursor: pointer;
      font-weight: 700;
    }

    .bandeja-admin-tab.activa {
      background: var(--primario);
      color: #ffffff;
      border-color: var(--primario);
    }

    /* Corrección global para inputs de contraseña/PIN */
    input[type="password"],
    .modal-auth-card input[type="text"],
    .modal-auth-card input[type="tel"],
    .modal-auth-card input[type="password"] {
      font-family: inherit;
      font-size: 0.94rem;
      padding: 10px 12px;
      border-radius: 9px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .modal-auth-card input:focus {
      border-color: #0f2c59;
      box-shadow: 0 0 0 3px rgba(15, 44, 89, 0.14);
    }

    .barra-simulador-fvr {
      background: linear-gradient(90deg, #7c2d12 0%, #b45309 100%);
      color: #ffffff;
      padding: 8px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 0.83rem;
      border-bottom: 2px solid #facc15;
    }

    .barra-simulador-fvr select {
      padding: 4px 8px;
      font-size: 0.8rem;
      border-radius: 6px;
      background: #ffffff;
      color: #0f172a;
      font-weight: 700;
      max-width: 240px;
    }

    .aviso-alcance-rol {
      max-width: 1380px;
      margin: 10px auto 0;
      padding: 9px 14px;
      background: #fef9c3;
      color: #854d0e;
      border: 1px solid #fde047;
      border-left: 5px solid #d97706;
      border-radius: 8px;
      font-size: 0.84rem;
      font-weight: 600;
    }

    .aviso-alcance-rol.alerta-roja {
      background: #fee2e2;
      color: #991b1b;
      border-color: #fca5a5;
      border-left-color: #dc2626;
    }

    /* === CONTROL VISUAL POR ROL (RBAC) ===
       Los módulos del menú se controlan 100% dinámicamente desde Atributos (Super Admin).
       Aquí solo se protegen acciones destructivas de Contratista/Inspección y paneles fuera de alcance. */
    body.obra-fuera-alcance #panelGestionBloques,
    body.obra-fuera-alcance #panelGestionFotos,
    body.obra-fuera-alcance #panelReporteCampo {
      display: none !important;
    }

    body.rol-contratista .btn-borrar-blq,
    body.rol-contratista .btn-borrar-foto,
    body.rol-contratista .btn-borrar-alerta,
    body.rol-inspeccion .btn-borrar-blq,
    body.rol-inspeccion .btn-borrar-foto,
    body.rol-inspeccion .btn-borrar-alerta {
      display: none !important;
    }

    /* Modal Institucional Minimalista */
    .modal-auth-fvr {
      position: fixed;
      inset: 0;
      background: rgba(9, 29, 60, 0.84);
      backdrop-filter: blur(5px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      padding: 16px;
      overflow-y: auto;
    }

    .modal-auth-fvr.oculto {
      display: none !important;
    }

    .modal-auth-card {
      position: relative;
      width: 100%;
      max-width: 410px;
      background: #ffffff;
      color: #0f172a;
      border-radius: 16px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.42);
      padding: 26px 28px 24px;
      overflow: hidden;
    }

    .auth-cintillo-tricolor {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 6px;
      background: linear-gradient(90deg, #facc15 0%, #facc15 33.3%, #1e3a8a 33.3%, #1e3a8a 66.6%, #dc2626 66.6%, #dc2626 100%);
    }

    .auth-header-centrado {
      text-align: center;
      margin-bottom: 16px;
    }

    .auth-logo-circulo {
      width: 68px;
      height: 68px;
      margin: 8px auto 10px;
      border-radius: 50%;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      padding: 6px;
    }

    .auth-logo-circulo img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .auth-btn-cerrar {
      position: absolute;
      top: 14px;
      right: 14px;
      padding: 4px 9px !important;
      font-size: 0.82rem !important;
    }

    .auth-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin: 0 0 16px;
      background: #f1f5f9;
      padding: 4px;
      border-radius: 10px;
    }

    .auth-tab-btn {
      background: transparent !important;
      color: #475569 !important;
      border: none !important;
      box-shadow: none !important;
      padding: 7px 10px;
      border-radius: 7px;
      font-weight: 700;
      font-size: 0.82rem;
    }

    .auth-tab-btn.activa {
      background: #0f2c59 !important;
      color: #ffffff !important;
    }

    .auth-resumen-paso {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      background: #f8fafc;
      border: 1px solid #dbe3ee;
      border-radius: 9px;
      padding: 8px 11px;
      margin-bottom: 12px;
      font-size: 0.82rem;
    }

    .auth-msg-box {
      font-size: 0.82rem;
      padding: 9px 11px;
      border-radius: 8px;
      margin-top: 12px;
      display: none;
    }

    .auth-msg-box.error {
      display: block;
      background: #fee2e2;
      color: #991b1b;
      border: 1px solid #fca5a5;
    }

    .auth-msg-box.ok {
      display: block;
      background: #dcfce7;
      color: #166534;
      border: 1px solid #86efac;
    }

    .qr-box-fvr {
      text-align: center;
      background: #ffffff;
      border: 1px solid #dbe3ee;
      border-radius: 10px;
      padding: 12px;
      margin: 10px 0;
    }

    .qr-box-fvr img {
      width: 185px;
      height: 185px;
      display: block;
      margin: 0 auto;
    }

    .codigo-totp-input {
      font-size: 1.4rem !important;
      letter-spacing: 6px;
      text-align: center;
      font-weight: 800;
    }

    /* === BITÁCORA DISCRETA DE OBRA === */
    #panelLogPublicoObra {
      margin-top: 8px;
      margin-bottom: 10px;
    }

    #panelLogPublicoObra .log-card-discreta {
      background: var(--superficie-suave, #f8fafc);
      border: 1px solid var(--borde, #e2e8f0);
      border-left: 2.5px solid #94a3b8;
      border-radius: 8px;
      padding: 8px 12px;
      box-shadow: none;
    }

    #panelLogPublicoObra .log-cabecera-discreta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 12px;
    }

    #panelLogPublicoObra #logTituloObra {
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.35px;
      text-transform: uppercase;
      color: var(--texto-suave, #64748b);
    }

    #panelLogPublicoObra #logUltimoResumen {
      font-size: 0.72rem;
      color: var(--texto-suave, #64748b);
      margin-top: 2px;
      line-height: 1.35;
    }

    #panelLogPublicoObra #logUltimoResumen strong {
      font-weight: 600;
      color: var(--texto, #475569);
    }

    #panelLogPublicoObra #btnToggleTablaLogs {
      padding: 3px 9px !important;
      font-size: 0.7rem !important;
      font-weight: 600 !important;
      color: var(--texto-suave, #64748b) !important;
      background: transparent !important;
      border: 1px solid var(--borde, #cbd5e1) !important;
      border-radius: 6px !important;
      box-shadow: none !important;
      min-height: auto !important;
    }

    #panelLogPublicoObra #btnToggleTablaLogs:hover {
      background: rgba(148, 163, 184, 0.14) !important;
      color: var(--texto, #334155) !important;
    }

    #panelLogPublicoObra #wrapTablaLogsObra {
      margin-top: 8px;
      max-height: 240px;
      overflow: auto;
      border: 1px solid var(--borde, #e2e8f0);
      border-radius: 6px;
      background: var(--superficie, #ffffff);
    }

    #panelLogPublicoObra table {
      margin: 0;
      border-collapse: collapse;
      width: 100%;
    }

    #panelLogPublicoObra thead th {
      position: sticky;
      top: 0;
      z-index: 1;
      background: var(--superficie-suave, #f1f5f9) !important;
      color: var(--texto-suave, #64748b) !important;
      font-size: 0.64rem !important;
      font-weight: 700 !important;
      letter-spacing: 0.4px;
      padding: 5px 8px !important;
      border-bottom: 1px solid var(--borde, #e2e8f0) !important;
    }

    #panelLogPublicoObra tbody td {
      font-size: 0.71rem !important;
      padding: 4px 8px !important;
      color: var(--texto-suave, #475569);
      line-height: 1.3;
      border-bottom: 1px solid var(--borde, #f1f5f9);
      vertical-align: top;
    }

    #panelLogPublicoObra tbody td strong {
      font-weight: 600;
      color: var(--texto, #334155);
    }

    #panelLogPublicoObra tbody .badge {
      font-size: 0.61rem !important;
      padding: 1px 6px !important;
      font-weight: 600 !important;
      letter-spacing: 0.2px;
      opacity: 0.88;
    }

    @media print {
      .barra-simulador-fvr,
      .aviso-alcance-rol,
      #panelLogPublicoObra,
      #panelSeguridadAdmin,
      #modalAuthFVR {
        display: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function obtenerLogoInstitucionalSrc() {
  return "./Logo%20Vzla%20Renace.png";
}

function crearInterfazSeguridad() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnPanelUsuariosAdmin")) {
    const btnAdmin = document.createElement("button");
    btnAdmin.type = "button";
    btnAdmin.id = "btnPanelUsuariosAdmin";
    btnAdmin.className = "oculto";
    btnAdmin.textContent = "Usuarios y Seguridad";
    barra.appendChild(btnAdmin);

    btnAdmin.addEventListener("click", async () => {
      const panel = document.getElementById("panelSeguridadAdmin");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarPanelAdministracion();
      }
    });
  }

  if (!document.getElementById("btnAccesoSeguridad")) {
    const btnAuth = document.createElement("button");
    btnAuth.type = "button";
    btnAuth.id = "btnAccesoSeguridad";
    btnAuth.textContent = "Ingresar";
    barra.appendChild(btnAuth);

    btnAuth.addEventListener("click", () => {
      if (sesionActual) abrirModalPerfilSesion();
      else abrirModalAuth("login_p1");
    });
  }

  // Barra del Simulador Completo para Super Admin
  if (!document.getElementById("barraSimuladorRoles")) {
    const topbar = document.querySelector(".topbar");
    const sim = document.createElement("div");
    sim.id = "barraSimuladorRoles";
    sim.className = "barra-simulador-fvr oculto";
    sim.innerHTML = `
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <strong>AUDITORÍA SUPER ADMIN — Ver como:</strong>
        <select id="simRolSelect">
          ${Object.entries(ROLES_CATALOGO)
            .filter(([k]) => k !== "PENDIENTE")
            .map(([k, v]) => `<option value="${k}">${escaparHtml(v.etiqueta)}</option>`)
            .join("")}
        </select>
        <select id="simEstadoSelect" class="oculto" data-ve-estados-ok="24">
          ${CLAVES_24_ESTADOS
            .map((e) => `<option value="${e}" ${e === estadoSimulado ? "selected" : ""}>Estado: ${escaparHtml(etiquetaEstadoSeg(e))}</option>`)
            .join("")}
        </select>
        <select id="simEmpresaSelect" class="oculto"></select>
        <small id="simDescripcionRol" style="opacity:0.93;"></small>
      </div>
      <button type="button" id="btnRestaurarSuperAdmin" class="oculto" style="background:#ffffff; color:#7c2d12; padding:4px 10px; font-size:0.78rem;">
        Volver a Super Admin
      </button>
    `;
    if (topbar && topbar.parentNode) {
      topbar.parentNode.insertBefore(sim, topbar.nextSibling);
    }

    document.getElementById("simRolSelect").addEventListener("change", async (e) => {
      const val = e.target.value;
      rolSimulado = val === "SUPER_ADMIN" ? null : val;
      empresaSimuladaId = null;
      await poblarSelectorEmpresaSimulador();
      aplicarPermisosInterfaz();
    });

    document.getElementById("simEstadoSelect").addEventListener("change", (e) => {
      estadoSimulado = e.target.value;
      aplicarPermisosInterfaz();
    });

    document.getElementById("simEmpresaSelect").addEventListener("change", (e) => {
      empresaSimuladaId = e.target.value ? Number(e.target.value) : null;
      aplicarPermisosInterfaz();
    });

    document.getElementById("btnRestaurarSuperAdmin").addEventListener("click", () => {
      rolSimulado = null;
      empresaSimuladaId = null;
      document.getElementById("simRolSelect").value = "SUPER_ADMIN";
      aplicarPermisosInterfaz();
    });
  }

  // Banner informativo de alcance
  if (!document.getElementById("avisoAlcanceRol")) {
    const aviso = document.createElement("div");
    aviso.id = "avisoAlcanceRol";
    aviso.className = "aviso-alcance-rol oculto";
    const barraFiltros = document.querySelector(".controles-barra");
    if (barraFiltros && barraFiltros.parentNode) {
      barraFiltros.parentNode.insertBefore(aviso, barraFiltros.nextSibling);
    }
  }

  // Modal de Acceso Minimalista en 2 Pasos
  if (!document.getElementById("modalAuthFVR")) {
    const logoSrc = obtenerLogoInstitucionalSrc();
    const modal = document.createElement("div");
    modal.id = "modalAuthFVR";
    modal.className = "modal-auth-fvr oculto";
    modal.innerHTML = `
      <div class="modal-auth-card">
        <div class="auth-cintillo-tricolor"></div>
        <button type="button" id="btnCerrarModalAuth" class="secundario auth-btn-cerrar">✕</button>

        <div class="auth-header-centrado">
          <div style="font-size:0.74rem; font-weight:800; letter-spacing:0.6px; color:#0f2c59; text-transform:uppercase;">
            Fundación Venezuela Renace
          </div>
          <div class="auth-logo-circulo">
            ${logoSrc ? `<img src="${escaparHtml(logoSrc)}" alt="FVR" />` : `<strong style="color:#0f2c59; font-size:1.1rem;">FVR</strong>`}
          </div>
          <h3 id="authModalTitulo" style="margin:0; font-size:1.22rem; font-weight:800; color:#0f2c59;">CONTROL DE OBRAS FVR</h3>
        </div>

        <div class="auth-tabs" id="authTabsWrap">
          <button type="button" id="tabAuthLogin" class="auth-tab-btn activa">Iniciar Sesión</button>
          <button type="button" id="tabAuthRegistro" class="auth-tab-btn">Registrar</button>
        </div>

        <!-- PASO 1 DE INICIO DE SESIÓN: CÉDULA + TELÉFONO -->
        <form id="formLoginPaso1">
          <div style="margin-bottom:12px;">
            <label for="loginCedulaInput" style="color:#0f2c59; font-weight:700;">Cédula</label>
            <input id="loginCedulaInput" type="text" required placeholder="12345678" style="width:100%;" />
          </div>

          <div style="margin-bottom:16px;">
            <label for="loginTelefonoInput" style="color:#0f2c59; font-weight:700;">Teléfono</label>
            <input id="loginTelefonoInput" type="tel" required placeholder="04141234567" style="width:100%;" />
          </div>

          <button type="submit" style="width:100%; padding:11px; font-size:0.94rem;">Continuar</button>
        </form>

        <!-- PASO 2 DE INICIO DE SESIÓN: PIN PRIVADO -->
        <form id="formLoginPaso2" class="oculto">
          <div class="auth-resumen-paso">
            <div>
              <strong id="lblResumenCedula" style="color:#0f2c59;">—</strong>
              <span id="lblResumenTelefono" style="display:block; color:#64748b; font-size:0.78rem;">—</span>
            </div>
            <button type="button" id="btnVolverPaso1" class="secundario" style="padding:4px 8px; font-size:0.76rem;">← Cambiar</button>
          </div>

          <div style="margin-bottom:10px;">
            <label for="loginPinInput" style="color:#0f2c59; font-weight:700;">PIN Privado</label>
            <div class="pin-eye-wrap">
              <input id="loginPinInput" type="password" required minlength="6" placeholder="Ingresa tu PIN privado" />
              <button type="button" class="btn-toggle-pin-eye" data-target="loginPinInput" title="Mostrar / ocultar PIN" aria-label="Mostrar u ocultar PIN">👁</button>
            </div>
          </div>

          <div style="text-align:right; margin-bottom:14px;">
            <button type="button" id="btnOlvidePin" class="btn-link-olvide-pin">¿Olvidaste tu PIN?</button>
          </div>

          <button type="submit" id="btnConfirmarLoginPin" style="width:100%; padding:11px; font-size:0.94rem;">Ingresar</button>
        </form>

        <!-- FORMULARIO DE REGISTRO -->
        <form id="formRegistroFVR" class="oculto">
          <div style="margin-bottom:10px;">
            <label for="regNombreInput" style="color:#0f2c59; font-weight:700;">Nombre y Apellido *</label>
            <input id="regNombreInput" type="text" required placeholder="Ej. Gloria Contreras" style="width:100%;" />
          </div>
          <div style="margin-bottom:10px;">
            <label for="regCedulaInput" style="color:#0f2c59; font-weight:700;">Cédula *</label>
            <input id="regCedulaInput" type="text" required placeholder="12345678" style="width:100%;" />
          </div>
          <div style="margin-bottom:10px;">
            <label for="regTelefonoInput" style="color:#0f2c59; font-weight:700;">Teléfono *</label>
            <input id="regTelefonoInput" type="tel" required placeholder="04141234567" style="width:100%;" />
          </div>
          <div style="margin-bottom:14px;">
            <label for="regPinInput" style="color:#0f2c59; font-weight:700;">Crear PIN Privado (mínimo 6 caracteres) *</label>
            <div class="pin-eye-wrap">
              <input id="regPinInput" type="password" required minlength="6" placeholder="••••••" />
              <button type="button" class="btn-toggle-pin-eye" data-target="regPinInput" title="Mostrar / ocultar PIN" aria-label="Mostrar u ocultar PIN">👁</button>
            </div>
          </div>
          <button type="submit" id="btnSubmitRegistro" style="width:100%; padding:11px; font-size:0.94rem;">Enviar Solicitud de Registro</button>
          <small style="display:block; margin-top:8px; text-align:center; color:#64748b; font-size:0.75rem;">
            Tu solicitud será revisada por el Administrador. Recibirás notificación por WhatsApp al ser aprobada.
          </small>
        </form>

        <!-- CAMBIO OBLIGATORIO DE PIN TEMPORAL -->
        <div id="vistaCambioPinObligatorio" class="oculto">
          <p style="font-size:0.84rem; margin:0 0 12px; color:#0f2c59; background:#fef3c7; border:1px solid #f59e0b; padding:9px 11px; border-radius:8px;">
            Ingresaste con un <strong>PIN temporal</strong>. Por seguridad, crea ahora tu nuevo PIN privado definitivo para continuar.
          </p>
          <form id="formPinObligatorio">
            <div style="margin-bottom:10px;">
              <label for="inpPinOblig1" style="color:#0f2c59; font-weight:700;">Nuevo PIN Privado (mín. 6 caracteres)</label>
              <div class="pin-eye-wrap">
                <input id="inpPinOblig1" type="password" required minlength="6" placeholder="••••••" />
                <button type="button" class="btn-toggle-pin-eye" data-target="inpPinOblig1" title="Mostrar / ocultar PIN" aria-label="Mostrar u ocultar PIN">👁</button>
              </div>
            </div>
            <div style="margin-bottom:14px;">
              <label for="inpPinOblig2" style="color:#0f2c59; font-weight:700;">Confirmar Nuevo PIN</label>
              <div class="pin-eye-wrap">
                <input id="inpPinOblig2" type="password" required minlength="6" placeholder="••••••" />
                <button type="button" class="btn-toggle-pin-eye" data-target="inpPinOblig2" title="Mostrar / ocultar PIN" aria-label="Mostrar u ocultar PIN">👁</button>
              </div>
            </div>
            <button type="submit" id="btnGuardarPinOblig" style="width:100%; padding:11px; background:#15803d;">Guardar Mi Nuevo PIN y Entrar</button>
          </form>
        </div>

        <!-- VERIFICACIÓN 2FA (APP AUTENTICADORA) -->
        <div id="vistaAuth2FA" class="oculto">
          <p style="font-size:0.85rem; margin:0 0 12px; text-align:center;">
            Ingresa el <strong>código de 6 dígitos</strong> de tu App Autenticadora:
          </p>
          <form id="formVerificar2FA">
            <input id="inputCodigo2FA" class="codigo-totp-input" type="text" inputmode="numeric" maxlength="6" required placeholder="000000" style="width:100%; margin-bottom:12px;" />
            <div style="display:flex; gap:8px;">
              <button type="submit" id="btnConfirmar2FA" style="flex:1; padding:10px;">Validar Código</button>
              <button type="button" id="btnCancelar2FA" class="secundario">Salir</button>
            </div>
          </form>
        </div>

        <!-- ACTIVAR 2FA (QR) -->
        <div id="vistaEnroll2FA" class="oculto">
          <p style="font-size:0.83rem; margin:0 0 8px; text-align:center;">
            Escanea este código QR con <strong>Google Authenticator</strong> o <strong>Microsoft Authenticator</strong> e ingresa el código de 6 dígitos:
          </p>
          <div class="qr-box-fvr">
            <img id="imgQr2FA" src="" alt="QR Autenticador FVR" />
            <small style="display:block; margin-top:6px; color:#475569;">Clave manual alternativa:</small>
            <code id="txtSecret2FA" style="font-size:0.8rem; font-weight:700; word-break:break-all; color:#0f2c59;">—</code>
          </div>
          <form id="formActivar2FA">
            <input id="inputCodigoEnroll2FA" class="codigo-totp-input" type="text" inputmode="numeric" maxlength="6" required placeholder="000000" style="width:100%; margin-bottom:10px;" />
            <div style="display:flex; gap:8px;">
              <button type="submit" id="btnGuardarEnroll2FA" style="flex:1; padding:10px; background:#15803d;">Activar 2FA</button>
              <button type="button" id="btnCerrarEnroll2FA" class="secundario">Cancelar</button>
            </div>
          </form>
        </div>

        <!-- PERFIL DE SESIÓN ACTIVA + CAMBIO DE PIN -->
        <div id="vistaAuthSesionActiva" class="oculto">
          <div class="kpi-box" style="margin-bottom:12px;">
            <small>Credencial Institucional Activa</small>
            <div id="sesionNombreTxt" style="font-weight:800; font-size:1.05rem;">—</div>
            <div id="sesionDatosTxt" style="font-size:0.82rem; color:#475569; margin-top:2px;">—</div>
            <div style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              <span id="sesionNivelBadge" class="badge badge-NEUTRO" style="font-size:0.7rem;">—</span>
              <span id="sesionRolBadge" class="badge badge-NEUTRO">—</span>
              <span id="sesion2faBadge" class="badge badge-NEUTRO">2FA</span>
            </div>
            <small id="sesionRolDesc" style="display:block; margin-top:8px; color:#475569;"></small>
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnActivarMi2FA" style="flex:1; background:#0d9488;">Configurar App 2FA</button>
            <button type="button" id="btnToggleCambiarPin" class="secundario" style="flex:1;">Cambiar mi PIN</button>
            <button type="button" id="btnAbrirAdminDesdeModal" class="oculto" style="flex:1;">Panel Usuarios</button>
          </div>

          <form id="formCambiarPinPropio" class="oculto" style="margin-top:12px; padding:10px; border:1px solid #dbe3ee; border-radius:9px; background:#f8fafc;">
            <strong style="display:block; font-size:0.84rem; margin-bottom:8px;">Actualizar PIN Privado</strong>
            <div style="margin-bottom:8px;">
              <label for="inpNuevoPinPropio">Nuevo PIN (mínimo 6 caracteres)</label>
              <div class="pin-eye-wrap">
                <input id="inpNuevoPinPropio" type="password" minlength="6" required placeholder="••••••" />
                <button type="button" class="btn-toggle-pin-eye" data-target="inpNuevoPinPropio" title="Mostrar / ocultar PIN" aria-label="Mostrar u ocultar PIN">👁</button>
              </div>
            </div>
            <div style="margin-bottom:8px;">
              <label for="inpConfirmaPinPropio">Confirmar Nuevo PIN</label>
              <div class="pin-eye-wrap">
                <input id="inpConfirmaPinPropio" type="password" minlength="6" required placeholder="••••••" />
                <button type="button" class="btn-toggle-pin-eye" data-target="inpConfirmaPinPropio" title="Mostrar / ocultar PIN" aria-label="Mostrar u ocultar PIN">👁</button>
              </div>
            </div>
            <button type="submit" style="width:100%; background:#0f2c59;">Guardar Nuevo PIN</button>
          </form>

          <button type="button" id="btnCerrarSesionFVR" style="width:100%; background:#dc2626; margin-top:10px;">Cerrar Sesión</button>
        </div>

        <div id="authMensajeBox" class="auth-msg-box"></div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("btnCerrarModalAuth").addEventListener("click", () => {
      if (modoModalAuth === "mfa_verify" || modoModalAuth === "pin_obligatorio") return;
      modal.classList.add("oculto");
    });

    modal.querySelectorAll(".btn-toggle-pin-eye").forEach((btnEye) => {
      btnEye.addEventListener("click", () => {
        const targetId = btnEye.getAttribute("data-target");
        const inp = document.getElementById(targetId);
        if (!inp) return;
        const mostrar = inp.type === "password";
        inp.type = mostrar ? "text" : "password";
        btnEye.textContent = mostrar ? "🙈" : "👁";
      });
    });

    document.getElementById("tabAuthLogin").addEventListener("click", () => cambiarModoAuth("login_p1"));
    document.getElementById("tabAuthRegistro").addEventListener("click", () => cambiarModoAuth("registro"));
    document.getElementById("formLoginPaso1").addEventListener("submit", procesarLoginPaso1);
    document.getElementById("btnVolverPaso1").addEventListener("click", () => cambiarModoAuth("login_p1"));
    document.getElementById("formLoginPaso2").addEventListener("submit", procesarLoginPaso2);
    document.getElementById("btnOlvidePin").addEventListener("click", procesarOlvidoPin);
    document.getElementById("formRegistroFVR").addEventListener("submit", procesarRegistroNuevo);
    document.getElementById("formPinObligatorio").addEventListener("submit", procesarPinObligatorio);

    document.getElementById("formVerificar2FA").addEventListener("submit", procesarVerificacion2FA);
    document.getElementById("btnCancelar2FA").addEventListener("click", async () => {
      aplicarSesionUnicaTrasLogin = false;
      await supabase.auth.signOut({ scope: "local" });
      modal.classList.add("oculto");
    });
    document.getElementById("formActivar2FA").addEventListener("submit", confirmarActivacion2FA);
    document.getElementById("btnCerrarEnroll2FA").addEventListener("click", async () => {
      if (perfilReal?.requiere_2fa) await supabase.auth.signOut({ scope: "local" });
      modal.classList.add("oculto");
    });
    document.getElementById("btnActivarMi2FA").addEventListener("click", iniciarEnrolamiento2FA);
    document.getElementById("btnToggleCambiarPin").addEventListener("click", () => {
      document.getElementById("formCambiarPinPropio")?.classList.toggle("oculto");
    });
    document.getElementById("formCambiarPinPropio").addEventListener("submit", procesarCambioPinPropio);
    document.getElementById("btnAbrirAdminDesdeModal").addEventListener("click", async () => {
      modal.classList.add("oculto");
      const panel = document.getElementById("panelSeguridadAdmin");
      if (panel) {
        panel.classList.remove("oculto");
        await cargarPanelAdministracion();
      }
    });
    document.getElementById("btnCerrarSesionFVR").addEventListener("click", async () => {
      aplicarSesionUnicaTrasLogin = false;
      rolSimulado = null;
      empresaSimuladaId = null;
      await supabase.auth.signOut({ scope: "local" });
      modal.classList.add("oculto");
    });
  }

  // Panel de Administración de Usuarios y Seguridad (solo SUPER_ADMIN)
  if (!document.getElementById("panelSeguridadAdmin")) {
    const sec = document.createElement("section");
    sec.id = "panelSeguridadAdmin";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #dc2626;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Centro de Seguridad, Usuarios, 4 Niveles / Roles, Soporte y 2FA (Super Admin)</h3>
            <small style="color:var(--texto-suave);">Alta controlada por Cédula/Teléfono/PIN, vinculación territorial/empresarial y política de acceso</small>
          </div>
          <button type="button" id="btnCerrarPanelAdmin" class="secundario">Cerrar</button>
        </div>

        <div id="segKpisResumen" class="kpis-fila" style="margin-top:12px;"></div>

        <!-- BANDEJA DE SOLICITUDES PENDIENTES Y SOPORTE TÉCNICO (SUPER ADMIN) -->
        <div id="boxBandejaSolicitudesAdmin" style="margin-top:14px; padding:14px; border:1px solid #f59e0b; border-radius:10px; background:var(--superficie-suave);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <strong style="font-size:0.94rem; color:var(--primario);">Bandeja de Solicitudes y Soporte Técnico</strong>
            <button type="button" id="btnRefrescarBandejaAdmin" class="secundario" style="padding:4px 10px; font-size:0.76rem;">Actualizar Bandeja</button>
          </div>
          <div class="bandeja-admin-tabs">
            <button type="button" id="tabAdmRegistros" class="bandeja-admin-tab activa">Nuevos Registros (0)</button>
            <button type="button" id="tabAdmResets" class="bandeja-admin-tab">Recuperación de PIN (0)</button>
            <button type="button" id="tabAdmSoporte" class="bandeja-admin-tab">Soporte Técnico (0)</button>
          </div>
          <div id="contenidoBandejaAdmin" style="overflow-x:auto;"></div>
        </div>

        <div style="margin-top:14px; padding:12px 14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
          <strong style="display:block; margin-bottom:8px; font-size:0.9rem;">Política Global de Acceso</strong>
          <div style="display:flex; gap:18px; flex-wrap:wrap; align-items:center;">
            <label style="display:inline-flex; align-items:center; gap:8px; margin:0; cursor:pointer;">
              <input id="chkExigirLogin" type="checkbox" style="width:17px; height:17px;" />
              <span><strong>Exigir inicio de sesión obligatorio</strong> al abrir la aplicación</span>
            </label>
            <label style="display:inline-flex; align-items:center; gap:8px; margin:0; cursor:pointer;">
              <input id="chkPermitirRegistro" type="checkbox" style="width:17px; height:17px;" />
              <span>Permitir registro de nuevos usuarios (quedan en espera hasta tu aprobación)</span>
            </label>
            <button type="button" id="btnGuardarPoliticaSeg" style="padding:6px 12px;">Guardar Política</button>
          </div>
        </div>

        <form id="formCrearUsuarioAdmin" style="margin-top:14px; padding:14px; border:1px solid var(--borde); border-radius:10px; background:var(--superficie-suave);">
          <strong style="display:block; margin-bottom:10px; font-size:0.92rem;">Crear Nuevo Usuario Institucional</strong>
          <div class="grid-2">
            <div>
              <label for="admNuevoNombre">Nombre y Apellido *</label>
              <input id="admNuevoNombre" type="text" required placeholder="Ej. Ing. Jacquelin Farías" style="width:100%;" />
            </div>
            <div>
              <label for="admNuevoCargo">Cargo / Departamento</label>
              <input id="admNuevoCargo" type="text" placeholder="Ej. Directora de Contrataciones" style="width:100%;" />
            </div>
            <div>
              <label for="admNuevaCedula">Cédula *</label>
              <input id="admNuevaCedula" type="text" required placeholder="Ej. 12345678" style="width:100%;" />
            </div>
            <div>
              <label for="admNuevoTelefono">Teléfono *</label>
              <input id="admNuevoTelefono" type="tel" required placeholder="Ej. 04141234567" style="width:100%;" />
            </div>
            <div>
              <label for="admNuevoPin">PIN Inicial Privado (mín. 6 caracteres) *</label>
              <input id="admNuevoPin" type="text" required minlength="6" placeholder="Ej. 482910" style="width:100%;" />
            </div>
            <div>
              <label for="admNuevoRol">Rol en el Sistema *</label>
              <select id="admNuevoRol" required style="width:100%;">
                <option value="">— Selecciona un rol —</option>
                ${Object.entries(ROLES_CATALOGO)
                  .filter(([k]) => k !== "PENDIENTE")
                  .map(([k, v]) => `<option value="${k}">${escaparHtml(v.etiqueta)}</option>`)
                  .join("")}
              </select>
            </div>
            <div>
              <label for="admNuevoEstado">Entidad Federal Asignada (24 Estados) *</label>
              <select id="admNuevoEstado" required data-ve-estados-ok="24" style="width:100%;">
                <option value="">— Selecciona alcance / estado —</option>
                ${ESTADOS_FVR.map((e) => `<option value="${e}">${escaparHtml(etiquetaEstadoSeg(e))}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="admNuevaEmpresa">Empresa Contratista / Inspectora (si aplica)</label>
              <select id="admNuevaEmpresa" style="width:100%;">
                <option value="">— No aplica / Nacional —</option>
              </select>
            </div>
          </div>
          <div style="margin-top:10px; display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
            <label style="display:inline-flex; align-items:center; gap:7px; margin:0; cursor:pointer;">
              <input id="admNuevo2FA" type="checkbox" checked style="width:17px; height:17px;" />
              <span>Exigir App Autenticadora (2FA) obligatoria</span>
            </label>
            <button type="submit" id="btnCrearUsuarioAdmin" style="background:#0f2c59;">Registrar Usuario</button>
          </div>
        </form>

        <div style="margin-top:14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <input id="segBuscarUsuario" type="search" placeholder="Buscar por nombre, cédula, teléfono, cargo o rol..." style="flex:1; min-width:230px;" />
          <button type="button" id="btnRecargarUsuarios" class="secundario">Actualizar Lista</button>
        </div>

        <div style="margin-top:12px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Usuario / Cédula</th>
                <th>Teléfono / Cargo</th>
                <th>Rol</th>
                <th>Estado / Empresa</th>
                <th>2FA / Estatus</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="segTablaUsuarios">
              <tr><td colspan="6">Cargando usuarios registrados...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarPanelAdmin").addEventListener("click", () => {
      sec.classList.add("oculto");
    });
    document.getElementById("btnGuardarPoliticaSeg").addEventListener("click", guardarPoliticaGlobal);
    document.getElementById("admNuevoRol").addEventListener("change", actualizarSelectorEmpresaNuevo);
    document.getElementById("formCrearUsuarioAdmin").addEventListener("submit", crearUsuarioDesdeAdmin);
    document.getElementById("segBuscarUsuario").addEventListener("input", renderizarTablaUsuarios);
    document.getElementById("btnRecargarUsuarios").addEventListener("click", cargarPanelAdministracion);
    document.getElementById("btnRefrescarBandejaAdmin")?.addEventListener("click", cargarPanelAdministracion);
    document.getElementById("tabAdmRegistros")?.addEventListener("click", () => { tabBandejaAdmin = "registros"; renderizarBandejaAdmin(); });
    document.getElementById("tabAdmResets")?.addEventListener("click", () => { tabBandejaAdmin = "resets"; renderizarBandejaAdmin(); });
    document.getElementById("tabAdmSoporte")?.addEventListener("click", () => { tabBandejaAdmin = "soporte"; renderizarBandejaAdmin(); });
  }

  // Bitácora de Auditoría exclusivamente ligada a la obra en consulta (oculta en Inicio / Mapa general)
  if (!document.getElementById("panelLogPublicoObra")) {
    const logSec = document.createElement("section");
    logSec.id = "panelLogPublicoObra";
    logSec.className = "contenedor oculto";
    logSec.innerHTML = `
      <div class="log-card-discreta">
        <div class="log-cabecera-discreta">
          <div style="min-width:0; flex:1;">
            <span id="logTituloObra">Bitácora de la obra</span>
            <div id="logUltimoResumen">Consulta una obra para ver su historial de cambios.</div>
          </div>
          <button type="button" id="btnToggleTablaLogs" class="secundario">
            Ver historial
          </button>
        </div>

        <div id="wrapTablaLogsObra" class="oculto">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Usuario</th>
                <th>Rol</th>
                <th>Módulo</th>
                <th>Acción</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody id="tbodyLogsPublicosObra">
              <tr><td colspan="6">Sin registros de auditoría aún.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    const mapaSec = document.getElementById("seccionMapa");
    if (mapaSec && mapaSec.parentNode) {
      mapaSec.parentNode.insertBefore(logSec, mapaSec.nextSibling);
    } else {
      document.body.appendChild(logSec);
    }

    document.getElementById("btnToggleTablaLogs").addEventListener("click", () => {
      const wrap = document.getElementById("wrapTablaLogsObra");
      const btn = document.getElementById("btnToggleTablaLogs");
      if (!wrap || !btn) return;
      wrap.classList.toggle("oculto");
      const n = btn.dataset.count ? ` (${btn.dataset.count})` : "";
      btn.textContent = wrap.classList.contains("oculto") ? `Ver historial${n}` : `Ocultar historial${n}`;
    });
  }
}

function mostrarMensajeAuth(texto, tipo = "error") {
  const box = document.getElementById("authMensajeBox");
  if (!box) return;
  if (!texto) {
    box.className = "auth-msg-box";
    box.textContent = "";
    return;
  }
  box.className = `auth-msg-box ${tipo}`;
  box.textContent = texto;
}

function mostrarSoloVistaModal(vistaId, mostrarTabs = false) {
  ["formLoginPaso1", "formLoginPaso2", "formRegistroFVR", "vistaCambioPinObligatorio", "vistaAuth2FA", "vistaEnroll2FA", "vistaAuthSesionActiva"].forEach((id) => {
    document.getElementById(id)?.classList.toggle("oculto", id !== vistaId);
  });
  document.getElementById("authTabsWrap")?.classList.toggle("oculto", !mostrarTabs || !configSeguridad.permitir_autoregistro);
}

function cambiarModoAuth(modo) {
  modoModalAuth = modo;
  mostrarMensajeAuth("");

  if (modo === "login_p1") {
    document.getElementById("tabAuthLogin")?.classList.add("activa");
    document.getElementById("tabAuthRegistro")?.classList.remove("activa");
    mostrarSoloVistaModal("formLoginPaso1", true);
    document.getElementById("loginCedulaInput")?.focus();
  } else if (modo === "login_p2") {
    document.getElementById("lblResumenCedula").textContent = `Cédula: ${loginTemp.cedulaVis}`;
    document.getElementById("lblResumenTelefono").textContent = `Teléfono: ${loginTemp.telefonoNorm}`;
    document.getElementById("loginPinInput").value = "";
    mostrarSoloVistaModal("formLoginPaso2", false);
    document.getElementById("loginPinInput")?.focus();
  } else if (modo === "registro") {
    document.getElementById("tabAuthLogin")?.classList.remove("activa");
    document.getElementById("tabAuthRegistro")?.classList.add("activa");
    mostrarSoloVistaModal("formRegistroFVR", true);
    document.getElementById("regNombreInput")?.focus();
  }
}

function abrirModalAuth(modo = "login_p1") {
  const modal = document.getElementById("modalAuthFVR");
  if (!modal) return;
  document.getElementById("authModalTitulo").textContent = "CONTROL DE OBRAS FVR";
  cambiarModoAuth(modo === "registro" && !configSeguridad.permitir_autoregistro ? "login_p1" : modo);
  document.getElementById("btnCerrarModalAuth")?.classList.remove("oculto");
  modal.classList.remove("oculto");
}

async function abrirModalPerfilSesion() {
  const modal = document.getElementById("modalAuthFVR");
  if (!modal || !sesionActual) return;
  mostrarMensajeAuth("");
  mostrarSoloVistaModal("vistaAuthSesionActiva", false);
  document.getElementById("formCambiarPinPropio")?.classList.add("oculto");

  const rol = perfilReal?.rol || "PENDIENTE";
  const info = ROLES_CATALOGO[rol] || ROLES_CATALOGO.PENDIENTE;
  const { data: facData } = await supabase.auth.mfa.listFactors();
  const tiene2fa = (facData?.totp || []).some((f) => f.status === "verified");

  document.getElementById("authModalTitulo").textContent = "SESIÓN ACTIVA";
  document.getElementById("btnCerrarModalAuth")?.classList.remove("oculto");
  document.getElementById("sesionNombreTxt").textContent = perfilReal?.nombre_completo || "Usuario FVR";
  document.getElementById("sesionDatosTxt").textContent = `Cédula: ${perfilReal?.cedula || "—"} · Tel: ${perfilReal?.telefono || "—"}`;

  const bNivel = document.getElementById("sesionNivelBadge");
  if (bNivel) bNivel.textContent = info.nivel || "Nivel Operativo";
  const badge = document.getElementById("sesionRolBadge");
  badge.textContent = info.etiqueta;
  badge.className = `badge ${info.badge}`;

  const b2 = document.getElementById("sesion2faBadge");
  b2.textContent = tiene2fa ? "2FA ACTIVO" : "2FA SIN ACTIVAR";
  b2.className = `badge ${tiene2fa ? "badge-VERDE" : "badge-AMARILLO"}`;

  document.getElementById("sesionRolDesc").textContent = info.desc;
  document.getElementById("btnActivarMi2FA").classList.toggle("oculto", tiene2fa);
  const esSuperSinSimular = rol === "SUPER_ADMIN" && !rolSimulado;
  document.getElementById("btnAbrirAdminDesdeModal").classList.toggle("oculto", !esSuperSinSimular);
  modal.classList.remove("oculto");
}

function procesarLoginPaso1(e) {
  e.preventDefault();
  mostrarMensajeAuth("");
  const { visible: cedulaVis, emailInterno } = normalizarCedula(document.getElementById("loginCedulaInput").value);
  const telefonoNorm = normalizarTelefono(document.getElementById("loginTelefonoInput").value);

  if (!cedulaVis || !emailInterno) {
    mostrarMensajeAuth("Ingresa una cédula válida (ej. 12345678).");
    return;
  }
  if (telefonoNorm.length < 10) {
    mostrarMensajeAuth("Ingresa un número de teléfono válido (ej. 04141234567).");
    return;
  }

  loginTemp = { cedulaVis, emailInterno, telefonoNorm };
  cambiarModoAuth("login_p2");
}

async function procesarLoginPaso2(e) {
  e.preventDefault();
  mostrarMensajeAuth("");
  const pin = document.getElementById("loginPinInput").value.trim();
  const btn = document.getElementById("btnConfirmarLoginPin");
  if (btn) btn.disabled = true;

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: loginTemp.emailInterno,
      password: pin
    });
    if (error) throw new Error("Cédula o PIN incorrectos.");

    const { data: perf, error: errPerf } = await supabase
      .from("usuarios_fvr")
      .select("*")
      .eq("id", data.user.id)
      .maybeSingle();

    if (errPerf || !perf) {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("No se encontró el perfil asociado a esta cédula.");
    }

    const telGuardado = normalizarTelefono(perf.telefono);
    if (telGuardado && telGuardado !== loginTemp.telefonoNorm) {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("El número de teléfono no coincide con el registrado para esta cédula.");
    }

    if (perf.activo === false) {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("Esta cuenta se encuentra desactivada. Contacta al Super Admin.");
    }

    document.getElementById("formLoginPaso1").reset();
    document.getElementById("formLoginPaso2").reset();
    aplicarSesionUnicaTrasLogin = true;
    await sincronizarSesionY2FA();
  } catch (err) {
    mostrarMensajeAuth(err.message || "Error al verificar credenciales.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function procesarRegistroNuevo(e) {
  e.preventDefault();
  mostrarMensajeAuth("");

  const nombre = document.getElementById("regNombreInput").value.trim();
  const { visible: cedulaVis, emailInterno } = normalizarCedula(document.getElementById("regCedulaInput").value);
  const telefonoNorm = normalizarTelefono(document.getElementById("regTelefonoInput").value);
  const pin = document.getElementById("regPinInput").value.trim();
  const btn = document.getElementById("btnSubmitRegistro");

  if (!cedulaVis || telefonoNorm.length < 10 || pin.length < 6) {
    mostrarMensajeAuth("Verifica tu cédula, teléfono (mín. 10 dígitos) y PIN (mín. 6 caracteres).");
    return;
  }

  if (btn) btn.disabled = true;
  try {
    if (!configSeguridad.permitir_autoregistro) {
      throw new Error("El registro abierto está desactivado. Solicita tu alta al Super Admin.");
    }

    const { data, error } = await supabase.auth.signUp({
      email: emailInterno,
      password: pin,
      options: {
        data: { nombre_completo: nombre || cedulaVis, cedula: cedulaVis, telefono: telefonoNorm }
      }
    });

    if (error) {
      if (/signups are disabled/i.test(error.message)) {
        throw new Error("En Supabase debes activar 'Enable Email provider' (Authentication > Providers > Email) y 'Allow new users to sign up', manteniendo apagado solo 'Confirm email'.");
      }
      throw error;
    }

    if (!data.session) {
      throw new Error("Apaga el interruptor 'Confirm email' en Supabase > Authentication > Providers > Email y haz clic en Save.");
    }

    e.target.reset();
    await sincronizarSesionY2FA();
  } catch (err) {
    mostrarMensajeAuth(err.message || "No se pudo completar el registro.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function procesarCambioPinPropio(e) {
  e.preventDefault();
  mostrarMensajeAuth("");
  const p1 = document.getElementById("inpNuevoPinPropio").value.trim();
  const p2 = document.getElementById("inpConfirmaPinPropio").value.trim();

  if (p1.length < 6) {
    mostrarMensajeAuth("El nuevo PIN debe tener al menos 6 caracteres.");
    return;
  }
  if (p1 !== p2) {
    mostrarMensajeAuth("Los dos campos de PIN no coinciden.");
    return;
  }

  const { error } = await supabase.auth.updateUser({ password: p1 });
  if (error) {
    mostrarMensajeAuth("No se pudo actualizar el PIN: " + error.message);
    return;
  }

  await supabase.rpc("marcar_pin_actualizado_propio").catch(() => {});
  if (perfilReal) perfilReal.debe_cambiar_pin = false;
  e.target.reset();
  e.target.classList.add("oculto");
  mostrarMensajeAuth("PIN privado actualizado correctamente.", "ok");
}

async function procesarOlvidoPin() {
  mostrarMensajeAuth("");
  if (!loginTemp.cedulaVis || !loginTemp.telefonoNorm) {
    mostrarMensajeAuth("Vuelve al paso anterior e ingresa tu cédula y teléfono registrado.");
    return;
  }
  const btn = document.getElementById("btnOlvidePin");
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await supabase.rpc("solicitar_reset_pin_fvr", {
      p_cedula: loginTemp.cedulaVis,
      p_telefono: loginTemp.telefonoNorm
    });
    if (error) throw error;
    if (!data?.ok) {
      mostrarMensajeAuth(data?.error || "No se pudo enviar la solicitud de restablecimiento.", "error");
    } else {
      mostrarMensajeAuth(data.mensaje || "Solicitud enviada al Administrador. Recibirás tu PIN temporal por WhatsApp.", "ok");
    }
  } catch (err) {
    mostrarMensajeAuth("Error enviando solicitud: " + (err.message || "Intenta de nuevo."), "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function procesarPinObligatorio(e) {
  e.preventDefault();
  mostrarMensajeAuth("");
  const p1 = document.getElementById("inpPinOblig1").value.trim();
  const p2 = document.getElementById("inpPinOblig2").value.trim();
  const btn = document.getElementById("btnGuardarPinOblig");

  if (p1.length < 6) {
    mostrarMensajeAuth("El nuevo PIN debe tener al menos 6 caracteres.");
    return;
  }
  if (p1 !== p2) {
    mostrarMensajeAuth("Los dos campos de PIN no coinciden.");
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const { error } = await supabase.auth.updateUser({ password: p1 });
    if (error) throw error;
    await supabase.rpc("marcar_pin_actualizado_propio");
    if (perfilReal) perfilReal.debe_cambiar_pin = false;
    e.target.reset();
    await sincronizarSesionY2FA();
  } catch (err) {
    mostrarMensajeAuth("No se pudo guardar el nuevo PIN: " + (err.message || "Intenta de nuevo."), "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function iniciarEnrolamiento2FA() {
  mostrarMensajeAuth("");
  modoModalAuth = "mfa_enroll";
  const modal = document.getElementById("modalAuthFVR");

  const { data: existentes } = await supabase.auth.mfa.listFactors();
  for (const f of existentes?.totp || []) {
    if (f.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }

  const { data, error } = await supabase.auth.mfa.enroll({
  factorType: "totp",
  issuer: "FVR",
  friendlyName: "FVR"
  });

  if (error || !data?.totp) {
    mostrarMensajeAuth("No se pudo generar el código QR 2FA: " + (error?.message || ""), "error");
    return;
  }

  factor2faEnProceso = data.id;
  document.getElementById("authModalTitulo").textContent = "ACTIVAR APP 2FA";
  document.getElementById("imgQr2FA").src = data.totp.qr_code;
  document.getElementById("txtSecret2FA").textContent = data.totp.secret;
  document.getElementById("inputCodigoEnroll2FA").value = "";
  mostrarSoloVistaModal("vistaEnroll2FA", false);
  modal?.classList.remove("oculto");
}

async function confirmarActivacion2FA(e) {
  e.preventDefault();
  mostrarMensajeAuth("");
  const code = document.getElementById("inputCodigoEnroll2FA").value.replace(/\D/g, "");
  if (code.length !== 6 || !factor2faEnProceso) {
    mostrarMensajeAuth("Ingresa el código exacto de 6 dígitos.");
    return;
  }

  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor2faEnProceso,
    code
  });

  if (error) {
    mostrarMensajeAuth("Código incorrecto o expirado. Intenta con el código vigente.", "error");
    return;
  }

  factor2faEnProceso = null;
  await aplicarPoliticaSesionUnicaSiCorresponde();
  mostrarMensajeAuth("App Autenticadora (2FA) activada correctamente.", "ok");
  setTimeout(() => {
    document.getElementById("modalAuthFVR")?.classList.add("oculto");
    aplicarPermisosInterfaz();
  }, 800);
}

async function procesarVerificacion2FA(e) {
  e.preventDefault();
  mostrarMensajeAuth("");
  const code = document.getElementById("inputCodigo2FA").value.replace(/\D/g, "");
  if (code.length !== 6 || !factor2faEnProceso) {
    mostrarMensajeAuth("Ingresa el código de 6 dígitos.");
    return;
  }

  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor2faEnProceso,
    code
  });

  if (error) {
    mostrarMensajeAuth("Código 2FA inválido o vencido. Intenta de nuevo.", "error");
    return;
  }

  factor2faEnProceso = null;
  modoModalAuth = "login_p1";
  document.getElementById("modalAuthFVR")?.classList.add("oculto");
  await sincronizarSesionY2FA();
}

async function cargarRelacionesObrasYCatalogos() {
  try {
    const [{ data: rel }, { data: contr }, { data: insp }, { data: sups }] = await Promise.all([
      supabase.from("obras").select("id, contratista_id, empresa_inspeccion_id, supervisor_catalogo_id"),
      supabase.from("contratistas").select("id, nombre").order("nombre"),
      supabase.from("empresas_inspeccion").select("id, nombre").order("nombre"),
      supabase.from("supervisores").select("id, nombre, activo").order("nombre")
    ]);
    if (rel) mapaRelacionObras = Object.fromEntries(rel.map((r) => [String(r.id), r]));
    if (contr) contratistasCat = contr;
    if (insp) inspectorasCat = insp;
    if (sups) supervisoresCat = sups.filter((s) => s.activo !== false).map((s) => ({ ...s, nombre: formatearNombreSupervisorIng(s.nombre) }));
  } catch {
    // Offline
  }
}

async function poblarSelectorEmpresaSimulador() {
  const sel = document.getElementById("simEmpresaSelect");
  if (!sel) return;

  if (!["CONTRATISTA", "INSPECCION", "INGENIERO_SUPERVISOR"].includes(rolSimulado)) {
    sel.classList.add("oculto");
    return;
  }

  if (!contratistasCat.length && !inspectorasCat.length && !supervisoresCat.length) {
    await cargarRelacionesObrasYCatalogos();
  }

  const lista =
    rolSimulado === "CONTRATISTA"
      ? contratistasCat
      : rolSimulado === "INSPECCION"
      ? inspectorasCat
      : supervisoresCat;
  const etiqueta =
    rolSimulado === "CONTRATISTA"
      ? "Contratista"
      : rolSimulado === "INSPECCION"
      ? "Inspectora"
      : "Ingeniero Supervisor";
  sel.innerHTML =
    `<option value="">— Elige ${etiqueta} a simular —</option>` +
    lista.map((x) => `<option value="${x.id}">${escaparHtml(x.nombre.slice(0, 42))}</option>`).join("");
  if (lista.length > 0 && !empresaSimuladaId) {
    empresaSimuladaId = Number(lista[0].id);
    sel.value = String(empresaSimuladaId);
  }
  sel.classList.remove("oculto");
}

async function sincronizarSesionY2FA() {
  const { data } = await supabase.auth.getSession();
  sesionActual = data?.session || null;

  if (!sesionActual) {
    perfilReal = null;
    rolSimulado = null;
    empresaSimuladaId = null;
    aplicarPermisosInterfaz();
    return;
  }

  const { data: perf } = await supabase
    .from("usuarios_fvr")
    .select("*")
    .eq("id", sesionActual.user.id)
    .maybeSingle();

  perfilReal = perf || {
    id: sesionActual.user.id,
    nombre_completo: sesionActual.user.email,
    rol: "PENDIENTE",
    estado_asignado: "TODOS",
    requiere_2fa: false,
    activo: true
  };

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const { data: factores } = await supabase.auth.mfa.listFactors();
  const factorVerificado = (factores?.totp || []).find((f) => f.status === "verified");

  if (factorVerificado && aal?.currentLevel !== "aal2") {
    factor2faEnProceso = factorVerificado.id;
    modoModalAuth = "mfa_verify";
    document.getElementById("authModalTitulo").textContent = "VERIFICACIÓN 2FA";
    document.getElementById("inputCodigo2FA").value = "";
    document.getElementById("btnCerrarModalAuth")?.classList.add("oculto");
    mostrarSoloVistaModal("vistaAuth2FA", false);
    document.getElementById("modalAuthFVR")?.classList.remove("oculto");
    return;
  }

  if (!factorVerificado && perfilReal.requiere_2fa) {
    await iniciarEnrolamiento2FA();
    return;
  }

  if (perfilReal.debe_cambiar_pin) {
    modoModalAuth = "pin_obligatorio";
    document.getElementById("authModalTitulo").textContent = "CREA TU PIN PRIVADO";
    document.getElementById("btnCerrarModalAuth")?.classList.add("oculto");
    mostrarSoloVistaModal("vistaCambioPinObligatorio", false);
    document.getElementById("modalAuthFVR")?.classList.remove("oculto");
    return;
  }

  await aplicarPoliticaSesionUnicaSiCorresponde();
  document.getElementById("modalAuthFVR")?.classList.add("oculto");
  await cargarRelacionesObrasYCatalogos();
  aplicarPermisosInterfaz();
}

async function verificarSesionUnicaActivaParaPerfil(perf) {
  if (!perf) return false;
  const custom = perf.permisos_personalizados;
  if (custom && typeof custom === "object" && typeof custom.sesion_unica === "boolean") {
    return custom.sesion_unica;
  }

  const rol = String(perf.rol || "PENDIENTE").toUpperCase();
  try {
    const { data, error } = await supabase
      .from("configuracion_roles_fvr")
      .select("permisos")
      .eq("rol", rol)
      .maybeSingle();
    if (!error && data?.permisos && typeof data.permisos.sesion_unica === "boolean") {
      return data.permisos.sesion_unica;
    }
  } catch {
    // fallback a caché local
  }

  try {
    const cache = JSON.parse(localStorage.getItem("fvr_plantillas_roles_v2") || "{}") || {};
    if (typeof cache?.[rol]?.sesion_unica === "boolean") {
      return cache[rol].sesion_unica;
    }
  } catch {
    // ignorar
  }

  return false;
}

async function aplicarPoliticaSesionUnicaSiCorresponde() {
  if (!aplicarSesionUnicaTrasLogin || !sesionActual || !perfilReal) return;
  aplicarSesionUnicaTrasLogin = false;

  const exigirUnica = await verificarSesionUnicaActivaParaPerfil(perfilReal);
  if (!exigirUnica) return;

  try {
    await supabase.auth.signOut({ scope: "others" });
  } catch (err) {
    console.warn("No se pudo cerrar sesiones previas en otros dispositivos:", err);
  }
}

function aplicarPermisosInterfaz() {
  const todasClasesRol = Object.keys(ROLES_CATALOGO).map((r) => `rol-${r.toLowerCase()}`);
  document.body.classList.remove(...todasClasesRol, "obra-fuera-alcance");

  const btnAuth = document.getElementById("btnAccesoSeguridad");
  const btnAdmin = document.getElementById("btnPanelUsuariosAdmin");
  const panelAdmin = document.getElementById("panelSeguridadAdmin");
  const barraSim = document.getElementById("barraSimuladorRoles");
  const aviso = document.getElementById("avisoAlcanceRol");

  const btnPortada = document.getElementById("btnIngresarPortada");
  const avisoPendPortada = document.getElementById("portadaAvisoPendiente");

  if (!sesionActual || !perfilReal) {
    document.body.classList.add("sin-sesion");
    if (btnAuth) btnAuth.textContent = "Ingresar";
    if (btnPortada) btnPortada.textContent = "Ingresar al Sistema";
    avisoPendPortada?.classList.add("oculto");
    btnAdmin?.classList.add("oculto");
    panelAdmin?.classList.add("oculto");
    barraSim?.classList.add("oculto");
    aviso?.classList.add("oculto");

    window.FVR_AUTH = { sesion: null, perfil: null, rolReal: "ANON", rolEfectivo: "ANON", esSuperAdmin: false };
    window.dispatchEvent(new CustomEvent("fvr:auth-cambio", { detail: window.FVR_AUTH }));
    return;
  }

  const esSuperAdmin = perfilReal.rol === "SUPER_ADMIN";
  const rolEfectivo = esSuperAdmin && rolSimulado ? rolSimulado : perfilReal.rol;
  const estadoEfectivo =
    esSuperAdmin && rolSimulado === "DIRECTOR_ESTADAL"
      ? estadoSimulado
      : String(perfilReal.estado_asignado || "TODOS").toUpperCase();

  const contratistaEfectivoId =
    esSuperAdmin && rolSimulado === "CONTRATISTA"
      ? empresaSimuladaId
      : perfilReal.contratista_id;

  const inspectoraEfectivaId =
    esSuperAdmin && rolSimulado === "INSPECCION"
      ? empresaSimuladaId
      : perfilReal.empresa_inspeccion_id;

  const supervisorEfectivoId =
    esSuperAdmin && rolSimulado === "INGENIERO_SUPERVISOR"
      ? empresaSimuladaId
      : null;

  document.body.classList.add(`rol-${rolEfectivo.toLowerCase()}`);
  if (rolEfectivo === "PENDIENTE") {
    document.body.classList.add("sin-sesion");
    avisoPendPortada?.classList.remove("oculto");
    if (btnPortada) btnPortada.textContent = "Ver Estado de Mi Cuenta";
  } else {
    document.body.classList.remove("sin-sesion");
    avisoPendPortada?.classList.add("oculto");
    if (btnPortada) btnPortada.textContent = "Ingresar al Sistema";
  }

  const primerNombre = String(perfilReal.nombre_completo || "Usuario").split(" ")[0];
  const etqCorta = ROLES_CATALOGO[rolEfectivo]?.etiqueta?.split(" ")[0] || rolEfectivo;
  if (btnAuth) btnAuth.textContent = `${primerNombre} (${etqCorta})`;

  const enModoSuperAdmin = esSuperAdmin && rolEfectivo === "SUPER_ADMIN";
  btnAdmin?.classList.toggle("oculto", !enModoSuperAdmin);
  if (enModoSuperAdmin) {
    actualizarContadorNotificacionesAdmin();
  }
  if (!enModoSuperAdmin) panelAdmin?.classList.add("oculto");

  if (barraSim) {
    barraSim.classList.toggle("oculto", !esSuperAdmin);
    if (esSuperAdmin) {
      document.getElementById("simEstadoSelect")?.classList.toggle("oculto", rolEfectivo !== "DIRECTOR_ESTADAL");
      document.getElementById("simEmpresaSelect")?.classList.toggle("oculto", !["CONTRATISTA", "INSPECCION", "INGENIERO_SUPERVISOR"].includes(rolEfectivo));
      document.getElementById("btnRestaurarSuperAdmin")?.classList.toggle("oculto", !rolSimulado);
      document.getElementById("simDescripcionRol").textContent = ROLES_CATALOGO[rolEfectivo]?.desc || "";
    }
  }

  window.FVR_AUTH = {
    sesion: sesionActual,
    perfil: perfilReal,
    rolReal: perfilReal.rol,
    rolEfectivo,
    estadoEfectivo,
    contratistaEfectivoId,
    inspectoraEfectivaId,
    supervisorEfectivoId,
    esSuperAdmin,
    puedeEditarObraActual: rolEfectivo === "SUPER_ADMIN"
  };

  actualizarAlcanceObraActual();
  window.dispatchEvent(new CustomEvent("fvr:auth-cambio", { detail: window.FVR_AUTH }));
}

function actualizarAlcanceObraActual() {
  const aviso = document.getElementById("avisoAlcanceRol");
  document.body.classList.remove("obra-fuera-alcance");

  if (!sesionActual || !perfilReal || !window.FVR_AUTH) {
    aviso?.classList.add("oculto");
    return;
  }

  const {
    rolEfectivo,
    estadoEfectivo,
    contratistaEfectivoId,
    inspectoraEfectivaId
  } = window.FVR_AUTH;

  const obraActual = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const relObra = obraActual ? mapaRelacionObras[String(obraActual.id)] : null;
  let puedeEditarObraActual = rolEfectivo === "SUPER_ADMIN";
  let mensajeAviso = "";
  let esAvisoRojo = false;

  if (rolEfectivo === "DIRECTOR_ESTADAL") {
    const estadoObra = String(obraActual?.ubicacion?.estado || "").toUpperCase().trim();
    const esSuEstado = estadoEfectivo === "TODOS" || (estadoObra && estadoObra === estadoEfectivo);
    puedeEditarObraActual = esSuEstado;
    if (!esSuEstado && obraActual) {
      document.body.classList.add("obra-fuera-alcance");
      mensajeAviso = `Alcance territorial: tus permisos aplican exclusivamente a obras del estado ${estadoEfectivo}.`;
    }
  } else if (rolEfectivo === "CONTRATISTA") {
    const coincide = Boolean(contratistaEfectivoId && relObra && Number(relObra.contratista_id) === Number(contratistaEfectivoId));
    puedeEditarObraActual = coincide;
    if (!coincide && obraActual) {
      document.body.classList.add("obra-fuera-alcance");
      esAvisoRojo = true;
      mensajeAviso = "Obra fuera de tu cartera asignada: como Contratista solo puedes reportar avances, fotos y alertas en obras asignadas a tu empresa.";
    }
  } else if (rolEfectivo === "INSPECCION") {
    const coincide = Boolean(inspectoraEfectivaId && relObra && Number(relObra.empresa_inspeccion_id) === Number(inspectoraEfectivaId));
    puedeEditarObraActual = coincide;
    if (!coincide && obraActual) {
      document.body.classList.add("obra-fuera-alcance");
      esAvisoRojo = true;
      mensajeAviso = "Obra fuera de tu gerencia inspectora: solo puedes validar avances y cargar informes técnicos en obras asignadas a tu inspectora.";
    }
  } else {
    puedeEditarObraActual = ["SUPER_ADMIN", "UNIDAD_CONTRATACIONES", "DIRECTORA_CONTRATACIONES", "INGENIERO_SUPERVISOR"].includes(rolEfectivo);
  }

  window.FVR_AUTH.puedeEditarObraActual = puedeEditarObraActual;

  if (aviso) {
    if (mensajeAviso) {
      aviso.textContent = mensajeAviso;
      aviso.classList.toggle("alerta-roja", esAvisoRojo);
      aviso.classList.remove("oculto");
    } else {
      aviso.classList.add("oculto");
    }
  }
}

function actualizarSelectorEmpresaNuevo() {
  const rol = document.getElementById("admNuevoRol")?.value;
  const sel = document.getElementById("admNuevaEmpresa");
  if (!sel) return;

  if (rol === "CONTRATISTA") {
    sel.innerHTML = `<option value="">— Selecciona Contratista —</option>` +
      contratistasCat.map((c) => `<option value="C:${c.id}">${escaparHtml(c.nombre)}</option>`).join("");
  } else if (rol === "INSPECCION") {
    sel.innerHTML = `<option value="">— Selecciona Gerencia Inspectora —</option>` +
      inspectorasCat.map((i) => `<option value="I:${i.id}">${escaparHtml(i.nombre)}</option>`).join("");
  } else {
    sel.innerHTML = `<option value="">— No aplica para este rol —</option>`;
  }

  const chk2fa = document.getElementById("admNuevo2FA");
  if (chk2fa) chk2fa.checked = !["CONTRATISTA", "INSPECCION"].includes(rol);
}

async function actualizarContadorNotificacionesAdmin() {
  if (perfilReal?.rol !== "SUPER_ADMIN") return;
  const btnAdmin = document.getElementById("btnPanelUsuariosAdmin");
  if (!btnAdmin) return;
  try {
    const [rPend, rPin, rSop] = await Promise.all([
      supabase.from("usuarios_fvr").select("id", { count: "exact", head: true }).eq("rol", "PENDIENTE"),
      supabase.from("solicitudes_reset_pin").select("id", { count: "exact", head: true }).eq("estatus", "PENDIENTE"),
      supabase.from("plataforma_soporte_tickets").select("id", { count: "exact", head: true }).neq("estatus", "RESUELTO")
    ]);
    const total = (rPend.count || 0) + (rPin.count || 0) + (rSop.count || 0);
    btnAdmin.innerHTML = total > 0
      ? `Usuarios y Seguridad <span class="badge-alerta-admin-fvr" title="${total} pendientes por atender">${total}</span>`
      : `Usuarios y Seguridad`;
  } catch {
    // ignorar si alguna tabla aún no está lista
  }
}

async function cargarPanelAdministracion() {
  if (perfilReal?.rol !== "SUPER_ADMIN") return;

  await cargarConfiguracionSeguridad();
  document.getElementById("chkExigirLogin").checked = configSeguridad.exigir_login;
  document.getElementById("chkPermitirRegistro").checked = configSeguridad.permitir_autoregistro;

  const [{ data: usrs, error: errU }, resPins, resTickets] = await Promise.all([
    supabase.from("usuarios_fvr").select("*").order("created_at", { ascending: true }),
    supabase.from("solicitudes_reset_pin").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("plataforma_soporte_tickets").select("*").order("created_at", { ascending: false }).limit(60),
    cargarRelacionesObrasYCatalogos()
  ]);

  if (errU) {
    document.getElementById("segTablaUsuarios").innerHTML = `<tr><td colspan="6">Error: ${escaparHtml(errU.message)}</td></tr>`;
    return;
  }

  usuariosCache = usrs || [];
  resetsPinCache = resPins?.data || [];
  ticketsSoporteCache = resTickets?.data || [];
  actualizarSelectorEmpresaNuevo();
  pintarKpisSeguridad();
  renderizarBandejaAdmin();
  renderizarTablaUsuarios();
  actualizarContadorNotificacionesAdmin();
}

function renderizarBandejaAdmin() {
  const cont = document.getElementById("contenidoBandejaAdmin");
  if (!cont) return;

  const pendientesReg = usuariosCache.filter((u) => u.rol === "PENDIENTE");
  const pendientesReset = resetsPinCache.filter((r) => r.estatus === "PENDIENTE");
  const ticketsAbiertos = ticketsSoporteCache.filter((t) => t.estatus !== "RESUELTO");

  const tReg = document.getElementById("tabAdmRegistros");
  const tRes = document.getElementById("tabAdmResets");
  const tSop = document.getElementById("tabAdmSoporte");
  if (tReg) {
    tReg.textContent = `Nuevos Registros (${pendientesReg.length})`;
    tReg.classList.toggle("activa", tabBandejaAdmin === "registros");
  }
  if (tRes) {
    tRes.textContent = `Recuperación de PIN (${pendientesReset.length})`;
    tRes.classList.toggle("activa", tabBandejaAdmin === "resets");
  }
  if (tSop) {
    tSop.textContent = `Soporte Técnico (${ticketsAbiertos.length})`;
    tSop.classList.toggle("activa", tabBandejaAdmin === "soporte");
  }

  if (tabBandejaAdmin === "registros") {
    if (!pendientesReg.length) {
      cont.innerHTML = `<small style="color:var(--texto-suave);">No hay solicitudes de nuevos registros pendientes por aprobar.</small>`;
      return;
    }
    cont.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Solicitante</th>
            <th>Cédula / Teléfono</th>
            <th>Asignar Rol (Nivel)</th>
            <th>Estado</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          ${pendientesReg.map((u) => `
            <tr data-pend-uid="${escaparHtml(u.id)}">
              <td><strong>${escaparHtml(u.nombre_completo || "Sin nombre")}</strong><small style="display:block;color:var(--texto-suave);">${formatearFechaHora(u.created_at)}</small></td>
              <td>CI: ${escaparHtml(u.cedula || "—")}<br/><small>${escaparHtml(u.telefono || "—")}</small></td>
              <td>
                <select class="sel-aprob-rol" style="padding:4px 6px; font-size:0.78rem; max-width:200px;">
                  <option value="">— Selecciona rol —</option>
                  ${Object.entries(ROLES_CATALOGO)
                    .filter(([k]) => k !== "PENDIENTE")
                    .map(([k, v]) => `<option value="${k}">${escaparHtml(v.etiqueta)}</option>`)
                    .join("")}
                </select>
              </td>
              <td>
                <select class="sel-aprob-est" data-ve-estados-ok="24" style="padding:4px 6px; font-size:0.78rem; max-width:150px;">
                  <option value="">— Selecciona estado —</option>
                  ${ESTADOS_FVR.map((e) => `<option value="${e}">${escaparHtml(etiquetaEstadoSeg(e))}</option>`).join("")}
                </select>
              </td>
              <td style="white-space:nowrap;">
                <button type="button" class="btn-aprobar-reg" style="background:#15803d; padding:5px 10px; font-size:0.76rem;">Aprobar</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    cont.querySelectorAll(".btn-aprobar-reg").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tr = btn.closest("tr");
        const uid = tr?.getAttribute("data-pend-uid");
        const usr = pendientesReg.find((x) => x.id === uid);
        if (!uid || !usr) return;
        const selRolEl = tr.querySelector(".sel-aprob-rol");
        const selEstEl = tr.querySelector(".sel-aprob-est");
        const rolAsig = selRolEl?.value || "";
        const estAsig = selEstEl?.value || "";
        if (!rolAsig) {
          alert("Selecciona primero el Rol que deseas asignar a este usuario.");
          selRolEl?.focus();
          return;
        }
        if (!estAsig) {
          alert("Selecciona primero el alcance territorial (TODOS o un Estado).");
          selEstEl?.focus();
          return;
        }

        btn.disabled = true;
        const { error } = await supabase
          .from("usuarios_fvr")
          .update({
            rol: rolAsig,
            estado_asignado: estAsig,
            activo: true,
            updated_at: new Date().toISOString()
          })
          .eq("id", uid);
        btn.disabled = false;

        if (error) {
          alert("Error aprobando registro: " + error.message);
          return;
        }

        const etqRol = ROLES_CATALOGO[rolAsig]?.etiqueta || rolAsig;
        const msgWa = `Hola ${usr.nombre_completo || ""}, tu acceso al Sistema de Control de Obras FVR fue APROBADO con el perfil: ${etqRol}. Ya puedes ingresar con tu cédula (${usr.cedula || ""}), teléfono y el PIN que registraste.`;
        const waUrl = construirUrlWhatsAppVE(usr.telefono, msgWa);
        if (waUrl && confirm(`Cuenta de ${usr.nombre_completo} aprobada como ${etqRol}.

¿Deseas abrir WhatsApp para notificarle ahora mismo?`)) {
          window.open(waUrl, "_blank", "noopener");
        }
        await cargarPanelAdministracion();
      });
    });
    return;
  }

  if (tabBandejaAdmin === "resets") {
    if (!pendientesReset.length) {
      cont.innerHTML = `<small style="color:var(--texto-suave);">No hay solicitudes pendientes de recuperación de PIN.</small>`;
      return;
    }
    cont.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Usuario</th>
            <th>Cédula / Teléfono</th>
            <th>Solicitado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${pendientesReset.map((r) => `
            <tr data-reset-id="${r.id}">
              <td><strong>${escaparHtml(r.nombre_completo || "Usuario FVR")}</strong></td>
              <td>CI: ${escaparHtml(r.cedula)}<br/><small>${escaparHtml(r.telefono)}</small></td>
              <td style="font-size:0.78rem;">${formatearFechaHora(r.created_at)}</td>
              <td style="white-space:nowrap; display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="btn-generar-pin-temp" style="background:#0f2c59; padding:5px 10px; font-size:0.76rem;">Generar PIN Temporal</button>
                <button type="button" class="secundario btn-descartar-reset" style="padding:5px 9px; font-size:0.75rem;">Descartar</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    cont.querySelectorAll(".btn-generar-pin-temp").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = Number(btn.closest("tr")?.getAttribute("data-reset-id"));
        const sol = pendientesReset.find((x) => Number(x.id) === rid);
        if (!sol?.usuario_id) return;
        const pinTemp = generarPinTemporal6();

        btn.disabled = true;
        const { error } = await supabase.rpc("admin_asignar_pin_temporal", {
          p_target_uid: sol.usuario_id,
          p_nuevo_pin: pinTemp,
          p_solicitud_id: sol.id
        });
        btn.disabled = false;

        if (error) {
          alert("Error asignando PIN temporal: " + error.message);
          return;
        }

        const msgWa = `Hola ${sol.nombre_completo || ""}, se restableció tu acceso al Sistema de Control de Obras FVR. Tu PIN temporal es: ${pinTemp}. Al ingresar con tu cédula y teléfono, el sistema te pedirá crear un nuevo PIN privado.`;
        const waUrl = construirUrlWhatsAppVE(sol.telefono, msgWa);
        if (waUrl && confirm(`PIN temporal asignado: ${pinTemp}

El sistema obligará al usuario a cambiarlo al entrar.
¿Abrir WhatsApp para enviárselo ahora?`)) {
          window.open(waUrl, "_blank", "noopener");
        } else {
          alert(`PIN temporal asignado correctamente: ${pinTemp}`);
        }
        await cargarPanelAdministracion();
      });
    });

    cont.querySelectorAll(".btn-descartar-reset").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = Number(btn.closest("tr")?.getAttribute("data-reset-id"));
        if (!rid || !confirm("¿Descartar esta solicitud de restablecimiento?")) return;
        await supabase.from("solicitudes_reset_pin").update({ estatus: "DESCARTADA", atendido_en: new Date().toISOString() }).eq("id", rid);
        await cargarPanelAdministracion();
      });
    });
    return;
  }

  // Tab Soporte Técnico
  if (!ticketsSoporteCache.length) {
    cont.innerHTML = `<small style="color:var(--texto-suave);">No hay reportes ni sugerencias de soporte técnico registrados aún.</small>`;
    return;
  }

  cont.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Ticket / Tipo</th>
          <th>Usuario y Diagnóstico</th>
          <th>Detalle</th>
          <th>Estatus y Respuesta</th>
          <th>Acciones</th>
        </tr>
      </thead>
      <tbody>
        ${ticketsSoporteCache.map((t) => {
          const badgeTipo = t.tipo === "FALLA" ? "badge-ROJO" : t.tipo === "SUGERENCIA" ? "badge-VERDE" : "badge-AMARILLO";
          return `
            <tr data-ticket-id="${t.id}">
              <td>
                <strong>${escaparHtml(t.codigo_ticket || `SOP-${t.id}`)}</strong><br/>
                <span class="badge ${badgeTipo}" style="font-size:0.68rem;">${escaparHtml(t.tipo)}</span>
                <small style="display:block; color:var(--texto-suave); margin-top:3px;">${formatearFechaHora(t.created_at)}</small>
              </td>
              <td style="font-size:0.78rem;">
                <strong>${escaparHtml(t.usuario_nombre)}</strong><br/>
                <small>${escaparHtml(t.usuario_rol || "")} · ${escaparHtml(t.usuario_telefono || "—")}</small><br/>
                <small style="color:var(--texto-suave);">Módulo: ${escaparHtml(t.modulo_activo || "—")} · Obra: ${escaparHtml(t.obra_codigo || "—")}</small>
              </td>
              <td style="font-size:0.8rem; max-width:260px;">
                <strong>${escaparHtml(t.asunto)}</strong>
                <div style="margin-top:3px; white-space:pre-wrap;">${escaparHtml(t.descripcion)}</div>
                ${t.captura_url ? `<a href="${escaparHtml(t.captura_url)}" target="_blank" rel="noopener" style="display:inline-block; margin-top:4px; font-size:0.76rem;">Ver captura adjunta</a>` : ""}
              </td>
              <td>
                <select class="sel-est-ticket" style="padding:4px 6px; font-size:0.76rem; margin-bottom:4px; width:100%;">
                  <option value="PENDIENTE" ${t.estatus === "PENDIENTE" ? "selected" : ""}>Pendiente</option>
                  <option value="EN_REVISION" ${t.estatus === "EN_REVISION" ? "selected" : ""}>En revisión</option>
                  <option value="RESUELTO" ${t.estatus === "RESUELTO" ? "selected" : ""}>Resuelto</option>
                </select>
                <input type="text" class="inp-resp-ticket" value="${escaparHtml(t.respuesta_admin || "")}" placeholder="Nota de solución..." style="width:100%; padding:4px 6px; font-size:0.76rem;" />
              </td>
              <td style="white-space:nowrap;">
                <button type="button" class="btn-guardar-ticket" style="padding:4px 9px; font-size:0.75rem; display:block; margin-bottom:4px;">Guardar</button>
                ${t.usuario_telefono ? `<button type="button" class="secundario btn-wa-ticket" style="padding:4px 8px; font-size:0.74rem; color:#15803d; border-color:#15803d;">WhatsApp</button>` : ""}
              </td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;

  cont.querySelectorAll(".btn-guardar-ticket").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tr = btn.closest("tr");
      const tid = Number(tr?.getAttribute("data-ticket-id"));
      const est = tr.querySelector(".sel-est-ticket")?.value || "PENDIENTE";
      const resp = tr.querySelector(".inp-resp-ticket")?.value.trim() || null;
      btn.disabled = true;
      const { error } = await supabase
        .from("plataforma_soporte_tickets")
        .update({
          estatus: est,
          respuesta_admin: resp,
          resuelto_en: est === "RESUELTO" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString()
        })
        .eq("id", tid);
      btn.disabled = false;
      if (error) alert("Error guardando ticket: " + error.message);
      else await cargarPanelAdministracion();
    });
  });

  cont.querySelectorAll(".btn-wa-ticket").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tr = btn.closest("tr");
      const tid = Number(tr?.getAttribute("data-ticket-id"));
      const t = ticketsSoporteCache.find((x) => Number(x.id) === tid);
      if (!t?.usuario_telefono) return;
      const resp = tr.querySelector(".inp-resp-ticket")?.value.trim() || t.respuesta_admin || "Tu reporte fue revisado y atendido.";
      const url = construirUrlWhatsAppVE(t.usuario_telefono, `Hola ${t.usuario_nombre}, sobre tu ticket ${t.codigo_ticket || ""} ("${t.asunto}") en Control de Obras FVR: ${resp}`);
      if (url) window.open(url, "_blank", "noopener");
    });
  });
}

function pintarKpisSeguridad() {
  const box = document.getElementById("segKpisResumen");
  if (!box) return;
  const total = usuariosCache.length;
  const directivos = usuariosCache.filter((u) => ["SUPER_ADMIN", "PRESIDENCIA", "DIRECTOR_GENERAL", "DIRECTORA_CONTRATACIONES", "DIRECTOR_MATERIALES"].includes(u.rol)).length;
  const operativos = usuariosCache.filter((u) => ["UNIDAD_CONTRATACIONES", "GESTION_SOCIAL"].includes(u.rol)).length;
  const campo = usuariosCache.filter((u) => ["INGENIERO_SUPERVISOR", "INSPECCION", "CONTRATISTA"].includes(u.rol)).length;
  const pendientes = usuariosCache.filter((u) => u.rol === "PENDIENTE").length;
  const con2fa = usuariosCache.filter((u) => u.requiere_2fa).length;

  box.innerHTML = `
    <div class="kpi-box"><small>Total Usuarios</small><div><strong>${total}</strong></div></div>
    <div class="kpi-box"><small>Nivel Directivo</small><div><strong>${directivos}</strong></div></div>
    <div class="kpi-box"><small>Contratac. / Social</small><div><strong>${operativos}</strong></div></div>
    <div class="kpi-box"><small>Supervisores / Insp. / Contr.</small><div><strong>${campo}</strong></div></div>
    <div class="kpi-box"><small>Con 2FA Obligatorio</small><div><strong>${con2fa}</strong></div></div>
    <div class="kpi-box" style="${pendientes > 0 ? "border-top-color:#d97706;" : ""}"><small>Pendientes Activar</small><div><strong>${pendientes}</strong></div></div>
  `;
}

async function crearUsuarioDesdeAdmin(e) {
  e.preventDefault();
  if (perfilReal?.rol !== "SUPER_ADMIN") return;

  const nombre = document.getElementById("admNuevoNombre").value.trim();
  const cargo = document.getElementById("admNuevoCargo").value.trim() || null;
  const { visible: cedulaVis, emailInterno } = normalizarCedula(document.getElementById("admNuevaCedula").value);
  const telefonoNorm = normalizarTelefono(document.getElementById("admNuevoTelefono").value);
  const pin = document.getElementById("admNuevoPin").value.trim();
  const rol = document.getElementById("admNuevoRol").value;
  const estado = document.getElementById("admNuevoEstado").value;
  const empVal = document.getElementById("admNuevaEmpresa").value;
  const req2fa = Boolean(document.getElementById("admNuevo2FA").checked);
  const btn = document.getElementById("btnCrearUsuarioAdmin");

  if (!rol) {
    alert("Selecciona el rol del usuario.");
    document.getElementById("admNuevoRol")?.focus();
    return;
  }
  if (!estado) {
    alert("Selecciona la Entidad Federal asignada (o TODOS para alcance nacional).");
    document.getElementById("admNuevoEstado")?.focus();
    return;
  }
  if (!cedulaVis || telefonoNorm.length < 10 || pin.length < 6) {
    alert("Verifica cédula, teléfono (mín. 10 dígitos) y PIN (mín. 6 caracteres).");
    return;
  }

  btn.disabled = true;
  try {
    const cliTemp = createClient(supabase.supabaseUrl, supabase.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });

    const { data: reg, error: errReg } = await cliTemp.auth.signUp({
      email: emailInterno,
      password: pin,
      options: { data: { nombre_completo: nombre, cedula: cedulaVis, telefono: telefonoNorm } }
    });

    if (errReg || !reg?.user?.id) {
      throw new Error(errReg?.message || "No se pudo registrar. Verifica que la cédula no exista ya.");
    }

    const contratista_id = empVal.startsWith("C:") ? Number(empVal.slice(2)) : null;
    const empresa_inspeccion_id = empVal.startsWith("I:") ? Number(empVal.slice(2)) : null;

    const { error: errUpd } = await supabase
      .from("usuarios_fvr")
      .update({
        nombre_completo: nombre,
        cargo,
        cedula: cedulaVis,
        telefono: telefonoNorm,
        rol,
        estado_asignado: estado,
        contratista_id,
        empresa_inspeccion_id,
        requiere_2fa: req2fa,
        activo: true,
        updated_at: new Date().toISOString()
      })
      .eq("id", reg.user.id);

    if (errUpd) throw new Error("Usuario creado, pero error asignando rol: " + errUpd.message);

    alert(`Usuario "${nombre}" (${cedulaVis}) creado exitosamente con rol ${ROLES_CATALOGO[rol]?.etiqueta}.`);
    e.target.reset();
    await cargarPanelAdministracion();
  } catch (err) {
    alert(err.message || "Error al crear usuario.");
  } finally {
    btn.disabled = false;
  }
}

function renderizarTablaUsuarios() {
  const tbody = document.getElementById("segTablaUsuarios");
  if (!tbody) return;

  const q = (document.getElementById("segBuscarUsuario")?.value || "").toLowerCase().trim();
  const filtrados = usuariosCache.filter((u) => {
    if (!q) return true;
    const blob = `${u.nombre_completo || ""} ${u.cedula || ""} ${u.telefono || ""} ${u.cargo || ""} ${u.rol || ""} ${u.estado_asignado || ""}`.toLowerCase();
    return blob.includes(q);
  });

  if (!filtrados.length) {
    tbody.innerHTML = `<tr><td colspan="6">No se encontraron usuarios.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtrados
    .map((u) => {
      const esPropio = u.id === sesionActual?.user?.id;
      return `
        <tr data-uid="${escaparHtml(u.id)}">
          <td>
            <strong>${escaparHtml(u.nombre_completo || "Sin nombre")}</strong>
            ${esPropio ? `<span class="badge badge-VERDE" style="margin-left:4px;">TÚ</span>` : ""}
            <small style="display:block; color:var(--texto-suave);">CI: ${escaparHtml(u.cedula || "—")}</small>
          </td>
          <td>
            <input type="tel" class="inp-tel-usr" value="${escaparHtml(u.telefono || "")}" placeholder="Teléfono" style="width:125px; padding:4px 6px; font-size:0.78rem; margin-bottom:4px; display:block;" />
            <input type="text" class="inp-cargo-usr" value="${escaparHtml(u.cargo || "")}" placeholder="Cargo" style="width:125px; padding:4px 6px; font-size:0.78rem;" />
          </td>
          <td>
            <select class="sel-rol-usr" ${esPropio ? "disabled" : ""} style="padding:4px 6px; font-size:0.78rem; max-width:170px;">
              ${Object.entries(ROLES_CATALOGO)
                .map(([k, v]) => `<option value="${k}" ${u.rol === k ? "selected" : ""}>${escaparHtml(v.etiqueta)}</option>`)
                .join("")}
            </select>
          </td>
          <td>
            <select class="sel-estado-usr" data-ve-estados-ok="24" style="padding:4px 6px; font-size:0.78rem; display:block; margin-bottom:4px; max-width:165px;">
              ${ESTADOS_FVR.map((e) => {
                const estUserNorm = normalizarEstadoVE(u.estado_asignado || "TODOS") || "TODOS";
                return `<option value="${e}" ${estUserNorm === e ? "selected" : ""}>${escaparHtml(etiquetaEstadoSeg(e))}</option>`;
              }).join("")}
            </select>
            <select class="sel-emp-usr" style="padding:4px 6px; font-size:0.75rem; max-width:165px;">
              <option value="">Sin empresa vinculada</option>
              <optgroup label="Contratistas">
                ${contratistasCat.map((c) => `<option value="C:${c.id}" ${Number(u.contratista_id) === Number(c.id) ? "selected" : ""}>${escaparHtml(c.nombre.slice(0, 32))}</option>`).join("")}
              </optgroup>
              <optgroup label="Inspectoras">
                ${inspectorasCat.map((i) => `<option value="I:${i.id}" ${Number(u.empresa_inspeccion_id) === Number(i.id) ? "selected" : ""}>${escaparHtml(i.nombre.slice(0, 32))}</option>`).join("")}
              </optgroup>
            </select>
          </td>
          <td>
            <label style="display:flex; align-items:center; gap:5px; font-size:0.76rem; margin-bottom:4px; cursor:pointer;">
              <input type="checkbox" class="chk-2fa-usr" ${u.requiere_2fa ? "checked" : ""} /> 2FA Oblig.
            </label>
            <select class="sel-activo-usr" ${esPropio ? "disabled" : ""} style="padding:3px 6px; font-size:0.76rem;">
              <option value="true" ${u.activo ? "selected" : ""}>Activo</option>
              <option value="false" ${!u.activo ? "selected" : ""}>Bloqueado</option>
            </select>
          </td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn-guardar-usr" style="padding:4px 9px; font-size:0.76rem;">Guardar</button>
            <button type="button" class="secundario btn-reset-2fa-usr" style="padding:4px 7px; font-size:0.74rem; margin-top:4px; display:block;">Reset 2FA</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-guardar-usr").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tr = btn.closest("tr");
      const uid = tr?.getAttribute("data-uid");
      if (!uid) return;

      const empVal = tr.querySelector(".sel-emp-usr")?.value || "";
      const payload = {
        telefono: normalizarTelefono(tr.querySelector(".inp-tel-usr")?.value) || null,
        cargo: tr.querySelector(".inp-cargo-usr")?.value.trim() || null,
        rol: tr.querySelector(".sel-rol-usr")?.value || "PENDIENTE",
        estado_asignado: tr.querySelector(".sel-estado-usr")?.value || "TODOS",
        contratista_id: empVal.startsWith("C:") ? Number(empVal.slice(2)) : null,
        empresa_inspeccion_id: empVal.startsWith("I:") ? Number(empVal.slice(2)) : null,
        requiere_2fa: Boolean(tr.querySelector(".chk-2fa-usr")?.checked),
        activo: tr.querySelector(".sel-activo-usr")?.value === "true",
        updated_at: new Date().toISOString()
      };

      btn.disabled = true;
      const { error } = await supabase.from("usuarios_fvr").update(payload).eq("id", uid);
      btn.disabled = false;

      if (error) {
        alert("Error actualizando usuario: " + error.message);
        return;
      }
      alert("Usuario actualizado correctamente.");
      await cargarPanelAdministracion();
    });
  });

  tbody.querySelectorAll(".btn-reset-2fa-usr").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const uid = btn.closest("tr")?.getAttribute("data-uid");
      if (!uid || !confirm("¿Reiniciar la App Autenticadora (2FA) de este usuario?")) return;
      const { error } = await supabase.rpc("admin_reset_mfa_usuario", { target_uid: uid });
      if (error) alert(error.message);
      else alert("2FA reiniciado. En el próximo acceso podrá vincular su nuevo teléfono.");
    });
  });
}

async function guardarPoliticaGlobal() {
  if (perfilReal?.rol !== "SUPER_ADMIN") return;
  const exigir = Boolean(document.getElementById("chkExigirLogin")?.checked);
  const permitir = Boolean(document.getElementById("chkPermitirRegistro")?.checked);

  const { error } = await supabase
    .from("configuracion_seguridad_fvr")
    .update({ exigir_login: exigir, permitir_autoregistro: permitir, updated_at: new Date().toISOString() })
    .eq("id", 1);

  if (error) {
    alert("Error al guardar la política: " + error.message);
    return;
  }
  configSeguridad = { exigir_login: exigir, permitir_autoregistro: permitir };
  alert("Política global actualizada.");
}

async function cargarConfiguracionSeguridad() {
  try {
    const { data, error } = await supabase.from("configuracion_seguridad_fvr").select("*").eq("id", 1).maybeSingle();
    if (!error && data) {
      configSeguridad = {
        exigir_login: Boolean(data.exigir_login),
        permitir_autoregistro: data.permitir_autoregistro !== false
      };
    }
  } catch {
    // Offline
  }
}

const PANELES_DETALLE_OBRA_LOG = [
  "fichaEjecutiva",
  "fichaTecnica",
  "panelEditarObraGeneral",
  "panelGestionBloques",
  "panelAvancesSemanales",
  "panelGestionFotos",
  "panelFotosObra",
  "panelExpedientesFVR"
];

let ultimoLogObraIdCargado = null;

function debeMostrarBitacoraObra() {
  const obraActual = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  const selObra = document.getElementById("selectorObra");
  const selectorTieneObra = Boolean(selObra && String(selObra.value ?? "").trim() !== "");
  const barraOculta = document.body.classList.contains("ocultar-barra-filtros");
  const sesionOk = Boolean(sesionActual && perfilReal && perfilReal.rol !== "PENDIENTE");
  const hayVistaObraAbierta = PANELES_DETALLE_OBRA_LOG.some((id) => {
    const el = document.getElementById(id);
    return Boolean(el && !el.classList.contains("oculto"));
  });
  return {
    mostrar: Boolean(sesionOk && obraActual && selectorTieneObra && !barraOculta && hayVistaObraAbierta),
    obraActual
  };
}

function sincronizarVisibilidadBitacoraObra() {
  const sec = document.getElementById("panelLogPublicoObra");
  if (!sec) return;
  const { mostrar, obraActual } = debeMostrarBitacoraObra();
  sec.classList.toggle("oculto", !mostrar);
  if (!mostrar) {
    document.getElementById("wrapTablaLogsObra")?.classList.add("oculto");
    if (!obraActual) {
      ultimoLogObraIdCargado = null;
    }
  } else if (obraActual && Number(obraActual.id) !== Number(ultimoLogObraIdCargado)) {
    cargarLogPublicoObraActual();
  }
}

async function cargarLogPublicoObraActual() {
  const titEl = document.getElementById("logTituloObra");
  const resumenEl = document.getElementById("logUltimoResumen");
  const tbody = document.getElementById("tbodyLogsPublicosObra");
  const btnToggle = document.getElementById("btnToggleTablaLogs");
  if (!resumenEl || !tbody) return;

  const { mostrar, obraActual } = debeMostrarBitacoraObra();
  const sec = document.getElementById("panelLogPublicoObra");
  if (sec) sec.classList.toggle("oculto", !mostrar);

  if (!mostrar || !obraActual) {
    ultimoLogObraIdCargado = null;
    if (titEl) {
      titEl.textContent = "Bitácora de la obra";
      titEl.title = "";
    }
    resumenEl.textContent = "";
    tbody.innerHTML = "";
    document.getElementById("wrapTablaLogsObra")?.classList.add("oculto");
    return;
  }

  ultimoLogObraIdCargado = Number(obraActual.id);

  if (titEl) {
    const nombreCorto = String(obraActual.nombre || "").slice(0, 68);
    const sufijo = String(obraActual.nombre || "").length > 68 ? "…" : "";
    titEl.textContent = `Bitácora · ${obraActual.codigo} — ${nombreCorto}${sufijo}`;
    titEl.title = `${obraActual.codigo} — ${obraActual.nombre || ""}`;
  }

  const { data, error } = await supabase
    .from("obras_logs_auditoria")
    .select("*")
    .eq("obra_id", Number(obraActual.id))
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    resumenEl.textContent = "No se pudo consultar la bitácora: " + error.message;
    return;
  }

  const logs = data || [];
  if (btnToggle) {
    btnToggle.dataset.count = String(logs.length);
    const abierto = !document.getElementById("wrapTablaLogsObra")?.classList.contains("oculto");
    btnToggle.textContent = abierto ? `Ocultar historial (${logs.length})` : `Ver historial (${logs.length})`;
  }

  if (!logs.length) {
    resumenEl.textContent = `Obra ${obraActual.codigo}: sin modificaciones registradas desde la activación de la bitácora.`;
    tbody.innerHTML = `<tr><td colspan="6">Aún no hay movimientos auditados en esta obra.</td></tr>`;
    return;
  }

  const ult = logs[0];
  const rolEtq = ROLES_CATALOGO[ult.usuario_rol]?.etiqueta || ult.usuario_rol;
  resumenEl.innerHTML = `
    <strong>Última actualización (${escaparHtml(obraActual.codigo)}):</strong>
    ${escaparHtml(ult.usuario_nombre)} (<em>${escaparHtml(rolEtq)}</em>) ·
    ${escaparHtml(formatearFechaHora(ult.created_at))} — ${escaparHtml(ult.resumen)}
  `;

  tbody.innerHTML = logs
    .map((l) => {
      const etq = ROLES_CATALOGO[l.usuario_rol]?.etiqueta || l.usuario_rol;
      const badgeCls = l.accion === "ELIMINACION" ? "badge-ROJO" : l.accion === "CREACION" ? "badge-VERDE" : "badge-AMARILLO";
      return `
        <tr>
          <td style="white-space:nowrap;">${escaparHtml(formatearFechaHora(l.created_at))}</td>
          <td style="white-space:nowrap;"><strong>${escaparHtml(l.usuario_nombre)}</strong></td>
          <td>${escaparHtml(etq)}</td>
          <td style="white-space:nowrap;">${escaparHtml(l.modulo)}</td>
          <td style="white-space:nowrap;"><span class="badge ${badgeCls}">${escaparHtml(l.accion)}</span></td>
          <td>${escaparHtml(l.resumen)}</td>
        </tr>
      `;
    })
    .join("");
}

window.FVR_SEGURIDAD = {
  abrirLogin: () => abrirModalAuth("login_p1"),
  recargarNotificacionesAdmin: () => actualizarContadorNotificacionesAdmin(),
  abrirPerfil: () => abrirModalPerfilSesion()
};

async function inicializarBloque1() {
  inyectarEstilosSeguridad();
  crearInterfazSeguridad();
  await cargarConfiguracionSeguridad();
  await sincronizarSesionY2FA();
  await cargarLogPublicoObraActual();

  supabase.auth.onAuthStateChange(async (event) => {
    if (event === "SIGNED_OUT") {
      sesionActual = null;
      perfilReal = null;
      rolSimulado = null;
      empresaSimuladaId = null;
      aplicarPermisosInterfaz();
    }
  });
}

window.addEventListener("fvr:obra-seleccionada", () => {
  actualizarAlcanceObraActual();
  cargarLogPublicoObraActual();
});

window.addEventListener("fvr:cambiar-vista", () => {
  sincronizarVisibilidadBitacoraObra();
});

window.addEventListener("fvr:auth-cambio", () => {
  sincronizarVisibilidadBitacoraObra();
});

if (typeof MutationObserver !== "undefined" && document.body) {
  let timerLogVis = null;
  const setPanelesLog = new Set(PANELES_DETALLE_OBRA_LOG);
  const obsLog = new MutationObserver((muts) => {
    const relevante = muts.some((m) => m.target === document.body || (m.target?.id && setPanelesLog.has(m.target.id)));
    if (!relevante) return;
    if (timerLogVis) clearTimeout(timerLogVis);
    timerLogVis = setTimeout(sincronizarVisibilidadBitacoraObra, 80);
  });
  obsLog.observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: true });
}

inicializarBloque1();
