// mod-ajustes-permisos.js — Inicio Neutral, Visibilidad Dinámica de Botones, Atributos Personalizados por Usuario y Gestión de Ingenieros Supervisores
import { supabase } from "./supabase-api.js";

const ATRIBUTOS_CATALOGO = [
  { clave: "dashboard", nombre: "Dashboard Estadal", btnIds: ["btnToggleDashboard"] },
  { clave: "crear_obra", nombre: "+ Nueva Obra", btnIds: ["btnToggleNuevaObra"] },
  { clave: "editar_obra", nombre: "Editar Obra / Mapa", btnIds: ["btnEditarObraGeneral"] },
  { clave: "bloques", nombre: "Edificios / Casas", btnIds: ["btnToggleBloques"] },
  { clave: "avances", nombre: "Avances y Validación", btnIds: ["btnToggleAvancesSemanales"] },
  { clave: "fotos", nombre: "Evidencias Fotográficas", btnIds: ["btnToggleFotos"] },
  { clave: "cronograma", nombre: "Cronograma / Alertas", btnIds: ["btnToggleCronograma"] },
  { clave: "expedientes", nombre: "Expedientes", btnIds: ["btnToggleExpedientes"] },
  { clave: "directorio", nombre: "Directorio Empresas", btnIds: ["btnToggleDirectorio"] },
  { clave: "personalizar", nombre: "Personalizar Diseño", btnIds: ["btnTogglePersonalizar"] },
  { clave: "imprimir", nombre: "Imprimir / PDF", btnIds: ["btnImprimir"] }
];

// Matriz base por defecto (cada usuario solo ve los botones que le corresponde editar/gestionar)
const MATRIZ_POR_DEFECTO = {
  SUPER_ADMIN: {
    dashboard: true, crear_obra: true, editar_obra: true, bloques: true,
    avances: true, fotos: true, cronograma: true, expedientes: true,
    directorio: true, personalizar: true, imprimir: true
  },
  PRESIDENCIA: {
    dashboard: true, crear_obra: false, editar_obra: false, bloques: false,
    avances: false, fotos: false, cronograma: false, expedientes: true,
    directorio: false, personalizar: false, imprimir: true
  },
  DIRECTOR_GENERAL: {
    dashboard: true, crear_obra: false, editar_obra: true, bloques: false,
    avances: true, fotos: false, cronograma: true, expedientes: true,
    directorio: false, personalizar: false, imprimir: true
  },
  DIRECTORA_CONTRATACIONES: {
    dashboard: true, crear_obra: true, editar_obra: true, bloques: false,
    avances: false, fotos: false, cronograma: true, expedientes: true,
    directorio: true, personalizar: false, imprimir: true
  },
  UNIDAD_CONTRATACIONES: {
    dashboard: false, crear_obra: true, editar_obra: true, bloques: false,
    avances: false, fotos: false, cronograma: false, expedientes: true,
    directorio: true, personalizar: false, imprimir: true
  },
  DIRECTOR_ESTADAL: {
    dashboard: true, crear_obra: false, editar_obra: true, bloques: true,
    avances: true, fotos: true, cronograma: true, expedientes: true,
    directorio: false, personalizar: false, imprimir: true
  },
  INGENIERO_SUPERVISOR: {
    dashboard: true, crear_obra: false, editar_obra: true, bloques: true,
    avances: true, fotos: true, cronograma: true, expedientes: true,
    directorio: false, personalizar: false, imprimir: true
  },
  GESTION_SOCIAL: {
    dashboard: true, crear_obra: false, editar_obra: false, bloques: false,
    avances: false, fotos: false, cronograma: true, expedientes: true,
    directorio: false, personalizar: false, imprimir: true
  },
  INSPECCION: {
    dashboard: false, crear_obra: false, editar_obra: false, bloques: true,
    avances: true, fotos: true, cronograma: true, expedientes: true,
    directorio: false, personalizar: false, imprimir: true
  },
  CONTRATISTA: {
    dashboard: false, crear_obra: false, editar_obra: false, bloques: false,
    avances: true, fotos: true, cronograma: true, expedientes: true,
    directorio: false, personalizar: false, imprimir: true
  },
  PENDIENTE: {
    dashboard: false, crear_obra: false, editar_obra: false, bloques: false,
    avances: false, fotos: false, cronograma: false, expedientes: false,
    directorio: false, personalizar: false, imprimir: false
  },
  ANON: {
    dashboard: true, crear_obra: false, editar_obra: false, bloques: false,
    avances: false, fotos: false, cronograma: false, expedientes: false,
    directorio: false, personalizar: false, imprimir: true
  }
};

const ROLES_DISPONIBLES = [
  "SUPER_ADMIN",
  "PRESIDENCIA",
  "DIRECTOR_GENERAL",
  "DIRECTORA_CONTRATACIONES",
  "UNIDAD_CONTRATACIONES",
  "DIRECTOR_ESTADAL",
  "INGENIERO_SUPERVISOR",
  "GESTION_SOCIAL",
  "INSPECCION",
  "CONTRATISTA",
  "PENDIENTE"
];

let usuariosListaCache = [];
let usuarioEditandoPerms = null;
let permisosUsuarioActual = {};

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
      esSuperAdmin: false
    }
  );
}

function calcularPermisosEfectivos() {
  const auth = obtenerAuth();
  const rolEf = String(auth.rolEfectivo || "ANON").toUpperCase();
  const base = { ...(MATRIZ_POR_DEFECTO[rolEf] || MATRIZ_POR_DEFECTO.ANON) };

  // Si es Super Admin en modo normal (sin simular otro rol), tiene todos los atributos
  if (auth.esSuperAdmin && rolEf === "SUPER_ADMIN") {
    ATRIBUTOS_CATALOGO.forEach((a) => {
      base[a.clave] = true;
    });
    return { mapa: base, overrides: {} };
  }

  // Si Super Admin está simulando otro rol, aplica exactamente la matriz limpia de ese rol
  if (auth.esSuperAdmin && rolEf !== "SUPER_ADMIN") {
    return { mapa: base, overrides: {} };
  }

  // Para un usuario real: aplica overrides personalizados que le asignó Super Admin
  const custom =
    permisosUsuarioActual && typeof permisosUsuarioActual === "object"
      ? permisosUsuarioActual
      : {};

  for (const attr of ATRIBUTOS_CATALOGO) {
    if (typeof custom[attr.clave] === "boolean") {
      base[attr.clave] = custom[attr.clave];
    }
  }
  return { mapa: base, overrides: custom };
}

window.FVR_PERMISOS = {
  puede: (clave) => {
    const { mapa } = calcularPermisosEfectivos();
    return Boolean(mapa[clave]);
  },
  tieneOverride: (clave) => {
    const { overrides } = calcularPermisosEfectivos();
    return overrides[clave] === true;
  },
  reaplicar: () => aplicarVisibilidadDinamicaBotones()
};

function aplicarPantallaInicioNeutral() {
  // Pantalla de inicio neutral para todos: arranca en Ficha Ejecutiva limpia y cierra paneles operativos
  const fichaEj = document.getElementById("fichaEjecutiva");
  const fichaTec = document.getElementById("fichaTecnica");
  if (fichaEj && fichaTec && fichaEj.classList.contains("oculto") && fichaTec.classList.contains("oculto")) {
    fichaEj.classList.remove("oculto");
  }
  [
    "panelDashboardEstadal",
    "panelGestionBloques",
    "panelFotosObra",
    "panelDirectorioFVR",
    "panelCronogramaAlertas",
    "panelAvancesSemanales",
    "panelExpedientesFVR",
    "panelNuevaObra",
    "panelEditarObraGeneral",
    "panelPersonalizar",
    "panelReporteCampo",
    "panelPermisosSuperAdmin"
  ].forEach((id) => {
    document.getElementById(id)?.classList.add("oculto");
  });
}

function aplicarVisibilidadDinamicaBotones() {
  const auth = obtenerAuth();
  const { mapa } = calcularPermisosEfectivos();

  for (const attr of ATRIBUTOS_CATALOGO) {
    const permitido = Boolean(mapa[attr.clave]);
    for (const btnId of attr.btnIds) {
      const el = document.getElementById(btnId);
      if (el) {
        el.style.display = permitido ? "" : "none";
      }
    }
  }

  // Botón exclusivo de Super Admin para gestionar atributos granulares e Ingenieros Supervisores
  const btnAtrib = document.getElementById("btnTogglePermisosAdmin");
  if (btnAtrib) {
    btnAtrib.style.display = auth.esSuperAdmin ? "" : "none";
  }

  // Ocultar siempre el botón antiguo de "+ Avance Diario" si existe el módulo de Avances Semanales
  const btnOldRep = document.getElementById("btnToggleReporte");
  if (btnOldRep && document.getElementById("btnToggleAvancesSemanales")) {
    btnOldRep.style.display = "none";
  }
}

async function cargarPermisosPropiosUsuario() {
  const auth = obtenerAuth();
  const uid = auth.sesion?.user?.id || null;
  if (!uid) {
    permisosUsuarioActual = {};
    aplicarVisibilidadDinamicaBotones();
    return;
  }

  const { data } = await supabase
    .from("usuarios_fvr")
    .select("permisos_personalizados, es_ingeniero_supervisor")
    .eq("id", uid)
    .maybeSingle();

  permisosUsuarioActual = data?.permisos_personalizados || {};
  aplicarVisibilidadDinamicaBotones();
}

function inyectarEstilosPermisos() {
  if (document.getElementById("estilosModPermisosFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosModPermisosFVR";
  style.textContent = `
    #btnTogglePermisosAdmin {
      border-bottom: 2.5px solid #f43f5e !important;
      font-weight: 700 !important;
    }

    .grid-atributos-perm {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
      gap: 8px;
      margin-top: 10px;
    }

    .item-perm-check {
      display: flex !important;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--borde, #dbe3ee);
      background: var(--superficie, #ffffff);
      cursor: pointer;
      font-size: 0.8rem !important;
      font-weight: 600 !important;
      color: var(--texto, #0f172a) !important;
      margin: 0 !important;
    }

    .item-perm-check input {
      width: 16px;
      height: 16px;
      margin: 0;
    }
  `;
  document.head.appendChild(style);
}

function crearInterfazPermisosAdmin() {
  const barra = document.getElementById("barraBotonesHeader");
  const contExtra = document.getElementById("contenedorModulosExtra");
  if (!barra || !contExtra) return;

  if (!document.getElementById("btnTogglePermisosAdmin")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnTogglePermisosAdmin";
    btn.textContent = "Atributos y Supervisores";
    btn.style.display = "none";
    barra.appendChild(btn);

    btn.addEventListener("click", async () => {
      const panel = document.getElementById("panelPermisosSuperAdmin");
      if (!panel) return;
      panel.classList.toggle("oculto");
      if (!panel.classList.contains("oculto")) {
        await cargarListaUsuariosPermisos();
      }
    });
  }

  if (!document.getElementById("panelPermisosSuperAdmin")) {
    const sec = document.createElement("section");
    sec.id = "panelPermisosSuperAdmin";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #e11d48;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Control de Atributos por Usuario e Ingenieros Supervisores (Super Admin)</h3>
            <small style="color:var(--texto-suave);">Decide qué botones y módulos puede ver/editar cada usuario y designa a los Ingenieros Supervisores de obras.</small>
          </div>
          <button type="button" id="btnCerrarPermisosAdmin" class="secundario">Cerrar</button>
        </div>

        <div style="margin-top:14px; overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Usuario / Cédula</th>
                <th>Rol Actual</th>
                <th>Estado / Cargo</th>
                <th>Ing. Supervisor</th>
                <th>Atributos Personalizados</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="tbodyUsuariosPermisos">
              <tr><td colspan="6">Cargando usuarios...</td></tr>
            </tbody>
          </table>
        </div>

        <div id="boxEditorAtributosUsuario" class="oculto" style="margin-top:16px; padding:14px; border:1px solid var(--primario); border-radius:10px; background:var(--superficie-suave);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <strong id="titEditorAtributos" style="font-size:0.95rem; color:var(--primario);">Editar Atributos</strong>
            <button type="button" id="btnCerrarEditorAtrib" class="secundario" style="padding:4px 10px;">Cerrar editor</button>
          </div>

          <div class="grid-2" style="margin-top:10px;">
            <div>
              <label for="permEditRol">Rol del Usuario</label>
              <select id="permEditRol" style="width:100%;">
                ${ROLES_DISPONIBLES.map((r) => `<option value="${r}">${r.replace(/_/g, " ")}</option>`).join("")}
              </select>
            </div>
            <div style="display:flex; align-items:flex-end;">
              <label class="item-perm-check" style="width:100%;">
                <input id="permEditEsSupervisor" type="checkbox" />
                <span>Habilitar como <strong>Ingeniero Supervisor de Obras</strong></span>
              </label>
            </div>
          </div>

          <div style="margin-top:12px;">
            <strong style="font-size:0.84rem;">Botones y Módulos Autorizados para este Usuario:</strong>
            <div id="gridChecksAtributos" class="grid-atributos-perm"></div>
          </div>

          <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnGuardarAtributosUser" style="background:#0f2c59;">Guardar Atributos del Usuario</button>
            <button type="button" id="btnRestablecerRolDefecto" class="secundario">Restablecer Atributos por Defecto del Rol</button>
          </div>
        </div>
      </div>
    `;
    contExtra.appendChild(sec);

    document.getElementById("btnCerrarPermisosAdmin").addEventListener("click", () => sec.classList.add("oculto"));
    document.getElementById("btnCerrarEditorAtrib").addEventListener("click", () => {
      document.getElementById("boxEditorAtributosUsuario")?.classList.add("oculto");
      usuarioEditandoPerms = null;
    });

    document.getElementById("permEditRol").addEventListener("change", (e) => {
      const nuevoRol = e.target.value;
      const def = MATRIZ_POR_DEFECTO[nuevoRol] || MATRIZ_POR_DEFECTO.ANON;
      pintarCheckboxesAtributos(def);
      if (["SUPER_ADMIN", "DIRECTOR_GENERAL", "DIRECTOR_ESTADAL", "INGENIERO_SUPERVISOR"].includes(nuevoRol)) {
        document.getElementById("permEditEsSupervisor").checked = true;
      }
    });

    document.getElementById("btnRestablecerRolDefecto").addEventListener("click", () => {
      const rolSel = document.getElementById("permEditRol").value;
      pintarCheckboxesAtributos(MATRIZ_POR_DEFECTO[rolSel] || MATRIZ_POR_DEFECTO.ANON);
    });

    document.getElementById("btnGuardarAtributosUser").addEventListener("click", guardarAtributosUsuarioEditado);
  }
}

function pintarCheckboxesAtributos(valores) {
  const grid = document.getElementById("gridChecksAtributos");
  if (!grid) return;
  grid.innerHTML = ATRIBUTOS_CATALOGO.map((a) => {
    const checked = Boolean(valores[a.clave]);
    return `
      <label class="item-perm-check">
        <input type="checkbox" class="chk-attr-fvr" data-clave="${escaparHtml(a.clave)}" ${checked ? "checked" : ""} />
        <span>${escaparHtml(a.nombre)}</span>
      </label>
    `;
  }).join("");
}

async function cargarListaUsuariosPermisos() {
  const tbody = document.getElementById("tbodyUsuariosPermisos");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="6">Cargando usuarios registrados...</td></tr>`;

  const { data, error } = await supabase
    .from("usuarios_fvr")
    .select("id, nombre_completo, cedula, telefono, rol, estado_asignado, cargo, es_ingeniero_supervisor, permisos_personalizados, activo")
    .order("nombre_completo");

  if (error) {
    tbody.innerHTML = `<tr><td colspan="6">Error cargando usuarios: ${escaparHtml(error.message)}</td></tr>`;
    return;
  }

  usuariosListaCache = data || [];
  if (!usuariosListaCache.length) {
    tbody.innerHTML = `<tr><td colspan="6">No hay usuarios registrados aún.</td></tr>`;
    return;
  }

  tbody.innerHTML = usuariosListaCache
    .map((u) => {
      const custom = u.permisos_personalizados && typeof u.permisos_personalizados === "object" ? u.permisos_personalizados : {};
      const cantCustom = Object.keys(custom).length;
      const esSup = Boolean(u.es_ingeniero_supervisor) || ["SUPER_ADMIN", "DIRECTOR_GENERAL", "DIRECTOR_ESTADAL", "INGENIERO_SUPERVISOR"].includes(u.rol);
      return `
        <tr>
          <td>
            <strong>${escaparHtml(u.nombre_completo || "Sin nombre")}</strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(u.cedula || "—")} · ${escaparHtml(u.telefono || "—")}</small>
          </td>
          <td><span class="badge badge-NEUTRO">${escaparHtml(String(u.rol || "").replace(/_/g, " "))}</span></td>
          <td style="font-size:0.8rem;">${escaparHtml(u.estado_asignado || "TODOS")}${u.cargo ? `<small style="display:block;color:var(--texto-suave);">${escaparHtml(u.cargo)}</small>` : ""}</td>
          <td><span class="badge ${esSup ? "badge-VERDE" : "badge-GRIS"}">${esSup ? "SÍ" : "NO"}</span></td>
          <td style="font-size:0.79rem;">${cantCustom > 0 ? `<strong>${cantCustom} atributo(s) a medida</strong>` : `<span style="color:var(--texto-suave);">Por defecto del rol</span>`}</td>
          <td>
            <button type="button" class="btn-abrir-edit-perm" data-id="${escaparHtml(u.id)}" style="padding:4px 9px; font-size:0.76rem;">Configurar Atributos</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-abrir-edit-perm").forEach((btn) => {
    btn.addEventListener("click", () => {
      const uid = btn.getAttribute("data-id");
      const u = usuariosListaCache.find((x) => x.id === uid);
      if (!u) return;

      usuarioEditandoPerms = u;
      document.getElementById("titEditorAtributos").textContent = `Atributos de: ${u.nombre_completo} (${u.cedula || "sin cédula"})`;
      document.getElementById("permEditRol").value = u.rol || "PENDIENTE";
      const esSup = Boolean(u.es_ingeniero_supervisor) || ["SUPER_ADMIN", "DIRECTOR_GENERAL", "DIRECTOR_ESTADAL", "INGENIERO_SUPERVISOR"].includes(u.rol);
      document.getElementById("permEditEsSupervisor").checked = esSup;

      const base = { ...(MATRIZ_POR_DEFECTO[u.rol] || MATRIZ_POR_DEFECTO.ANON) };
      const custom = u.permisos_personalizados && typeof u.permisos_personalizados === "object" ? u.permisos_personalizados : {};
      for (const a of ATRIBUTOS_CATALOGO) {
        if (typeof custom[a.clave] === "boolean") base[a.clave] = custom[a.clave];
      }
      pintarCheckboxesAtributos(base);
      document.getElementById("boxEditorAtributosUsuario").classList.remove("oculto");
      document.getElementById("boxEditorAtributosUsuario").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });
}

async function guardarAtributosUsuarioEditado() {
  if (!usuarioEditandoPerms) return;
  const nuevoRol = document.getElementById("permEditRol").value;
  const esSup = Boolean(document.getElementById("permEditEsSupervisor").checked);

  const permisosObj = {};
  document.querySelectorAll("#gridChecksAtributos .chk-attr-fvr").forEach((chk) => {
    const clave = chk.getAttribute("data-clave");
    if (clave) permisosObj[clave] = Boolean(chk.checked);
  });

  const btn = document.getElementById("btnGuardarAtributosUser");
  btn.disabled = true;
  const { error } = await supabase
    .from("usuarios_fvr")
    .update({
      rol: nuevoRol,
      es_ingeniero_supervisor: esSup,
      permisos_personalizados: permisosObj,
      updated_at: new Date().toISOString()
    })
    .eq("id", usuarioEditandoPerms.id);
  btn.disabled = false;

  if (error) {
    alert("Error guardando atributos del usuario: " + error.message);
    return;
  }

  alert(`Atributos y estado de Ingeniero Supervisor guardados para ${usuarioEditandoPerms.nombre_completo}.`);
  document.getElementById("boxEditorAtributosUsuario")?.classList.add("oculto");
  usuarioEditandoPerms = null;
  await cargarListaUsuariosPermisos();
  await window.FVR_APP?.recargarCatalogos?.();
  await cargarPermisosPropiosUsuario();
}

inyectarEstilosPermisos();
crearInterfazPermisosAdmin();
aplicarPantallaInicioNeutral();

// Observar la barra superior por si algún módulo termina de inyectar su botón milisegundos después
const barraObs = document.getElementById("barraBotonesHeader");
if (barraObs && typeof MutationObserver !== "undefined") {
  const obs = new MutationObserver(() => aplicarVisibilidadDinamicaBotones());
  obs.observe(barraObs, { childList: true });
}

window.addEventListener("fvr:auth-cambio", async () => {
  await cargarPermisosPropiosUsuario();
});

window.addEventListener("fvr:datos-cargados", async () => {
  await cargarPermisosPropiosUsuario();
});

setTimeout(cargarPermisosPropiosUsuario, 400);
