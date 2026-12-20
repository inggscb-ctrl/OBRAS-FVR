// mod-fotos.js — Banco de Imágenes por Obra (Filtro por Edificio/Casa, Etapa y Descripción de Actividad)
// + Curaduría Fotográfica Compartida para Ficha Ejecutiva y Ficha de Entrega Presidencial + Registro Automático en Bitácora
import { supabase } from "./supabase-api.js";

const BUCKET_FOTOS = "evidencias-fvr";

const ETAPAS_INFO = {
  antes: { etiqueta: "ANTES", color: "#b45309", fondo: "#fef3c7" },
  durante: { etiqueta: "DURANTE", color: "#1d4ed8", fondo: "#dbeafe" },
  despues: { etiqueta: "DESPUÉS", color: "#15803d", fondo: "#dcfce7" }
};

const CATEGORIAS_FOTO = [
  "General",
  "Fachada",
  "Interiores",
  "Estructura",
  "Techos / Impermeabilización",
  "Instalaciones",
  "Áreas Comunes",
  "Comunidad"
];

let archivosSeleccionados = []; // [{ file, descripcion }]
let fotosObraCache = [];
let idsAvanceObraCache = [];
let filtroEtapaActivo = "todas";
let filtroBloqueActivo = "TODOS"; // "TODOS" | "GENERAL" | String(bloqueId)
let filtroBusquedaTexto = "";

const configFichaCache = new Map(); // key: `${obraId}|${tipoFicha}|${claveAmbito}` -> row|null

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function esUrlSegura(url) {
  const txt = String(url || "").trim();
  return txt.startsWith("http://") || txt.startsWith("https://");
}

function normalizarEtapa(valor) {
  const txt = String(valor || "durante").toLowerCase().trim();
  return ETAPAS_INFO[txt] ? txt : "durante";
}

function obtenerAuth() {
  return (
    window.FVR_AUTH || {
      sesion: null,
      perfil: null,
      rolEfectivo: "ANON",
      esSuperAdmin: false
    }
  );
}

function puedeModificarBanco(auth = obtenerAuth()) {
  const rol = String(auth.rolEfectivo || "ANON").toUpperCase();
  return Boolean(auth.sesion && rol !== "ANON" && rol !== "PENDIENTE");
}

function nombreBloqueEnObra(obra, bloqueId) {
  if (!bloqueId) return "Obra General / Áreas Comunes";
  const blq = (obra?.bloques || []).find((b) => Number(b.id) === Number(bloqueId));
  return blq ? `${blq.bloque}` : `Edificación #${bloqueId}`;
}

async function registrarLogBanco(obraId, modulo, accion, resumen) {
  if (!obraId) return;
  const auth = obtenerAuth();
  try {
    await supabase.rpc("registrar_log_banco_fotos", {
      p_obra_id: Number(obraId),
      p_modulo: modulo || "Banco de Imágenes",
      p_accion: accion || "ACTUALIZACION",
      p_resumen: resumen || "Actualizó el banco fotográfico de la obra.",
      p_fallback_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo || "Usuario FVR",
      p_fallback_rol: auth.rolEfectivo || "SISTEMA"
    });
  } catch (err) {
    console.warn("No se pudo escribir en bitácora de fotos:", err);
  }
}

function inyectarEstilosAdaptables() {
  if (document.getElementById("estilosAdaptablesFotosFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosAdaptablesFotosFVR";
  style.textContent = `
    .foto-principal-img {
      width: 100% !important;
      height: 215px !important;
      max-height: 215px !important;
      object-fit: cover !important;
      border-radius: 8px;
      padding: 0 !important;
      display: block;
      cursor: zoom-in;
      transition: transform 0.15s ease;
    }

    .galeria-tira {
      display: grid !important;
      grid-template-columns: repeat(auto-fill, minmax(135px, 1fr)) !important;
      gap: 8px !important;
      align-items: stretch;
    }

    .galeria-tira img {
      width: 100% !important;
      height: 115px !important;
      object-fit: cover !important;
      border: 1px solid var(--borde, #cbd5e1);
      border-radius: 6px;
      padding: 0 !important;
      display: block;
      cursor: zoom-in;
      transition: transform 0.15s ease;
    }

    .galeria-tira img:hover,
    .foto-principal-img:hover {
      transform: scale(1.02);
    }

    .tabs-fotos-fvr {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 10px 0;
    }

    .tab-foto-btn {
      padding: 5px 12px;
      border-radius: 20px;
      border: 1px solid var(--borde, #cbd5e1);
      background: #f8fafc;
      color: #0f172a;
      font-size: 0.8rem;
      font-weight: 700;
      cursor: pointer;
    }

    .tab-foto-btn.activa {
      background: #0f2c59;
      color: #ffffff;
      border-color: #0f2c59;
    }

    .banco-filtros-barra {
      display: grid;
      grid-template-columns: minmax(190px, 1fr) minmax(210px, 1.4fr);
      gap: 8px;
      margin-top: 10px;
      align-items: center;
    }

    .banco-card-foto {
      display: flex;
      flex-direction: column;
      gap: 7px;
      background: var(--superficie, #ffffff);
      border: 1px solid var(--borde, #cbd5e1);
      border-radius: 10px;
      padding: 10px;
    }

    .banco-card-foto img {
      width: 100%;
      height: 175px;
      object-fit: cover;
      border-radius: 6px;
      background: #f1f5f9;
      cursor: zoom-in;
    }

    .banco-desc-edit-row {
      display: flex;
      gap: 5px;
      align-items: center;
    }

    .banco-desc-edit-row input {
      flex: 1;
      padding: 4px 7px;
      font-size: 0.79rem;
    }

    /* === MODAL SELECTOR DEL BANCO DE IMÁGENES PARA FICHAS === */
    .bf-modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 9950;
      background: rgba(9, 29, 60, 0.78);
      backdrop-filter: blur(3px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
      overflow-y: auto;
    }

    .bf-modal-overlay.oculto {
      display: none !important;
    }

    .bf-modal-card {
      width: 100%;
      max-width: 1060px;
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      background: var(--superficie, #ffffff);
      color: var(--texto, #0f172a);
      border-radius: 14px;
      border-top: 5px solid #e11d48;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.48);
      overflow: hidden;
    }

    .bf-modal-hdr {
      padding: 13px 16px;
      border-bottom: 1px solid var(--borde, #cbd5e1);
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      background: var(--superficie-suave, #f8fafc);
    }

    .bf-modal-body {
      padding: 12px 16px;
      overflow-y: auto;
      flex: 1;
    }

    .bf-modal-ftr {
      padding: 11px 16px;
      border-top: 1px solid var(--borde, #cbd5e1);
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      background: var(--superficie-suave, #f8fafc);
    }

    .bf-slot-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 10px;
    }

    .bf-slot-tab {
      padding: 6px 12px;
      border-radius: 999px;
      border: 1.5px solid var(--borde, #cbd5e1);
      background: var(--superficie, #ffffff);
      color: var(--texto, #0f172a);
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;
    }

    .bf-slot-tab.activa {
      background: #0f2c59;
      color: #ffffff;
      border-color: #0f2c59;
    }

    .bf-modal-filtros {
      display: grid;
      grid-template-columns: minmax(170px, 1fr) minmax(140px, 0.8fr) minmax(180px, 1.3fr);
      gap: 8px;
      margin-bottom: 10px;
      align-items: center;
    }

    .bf-grid-selector {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
      gap: 10px;
    }

    .bf-pick-card {
      position: relative;
      border: 2px solid var(--borde, #cbd5e1);
      border-radius: 9px;
      overflow: hidden;
      background: var(--superficie, #ffffff);
      cursor: pointer;
      transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
      display: flex;
      flex-direction: column;
    }

    .bf-pick-card:hover {
      transform: translateY(-2px);
      border-color: #0f2c59;
    }

    .bf-pick-card.seleccionada {
      border-color: #e11d48;
      box-shadow: 0 0 0 3px rgba(225, 29, 72, 0.24);
    }

    .bf-pick-card img {
      width: 100%;
      height: 130px;
      object-fit: cover;
      display: block;
      background: #e2e8f0;
    }

    .bf-pick-badge-orden {
      position: absolute;
      top: 6px;
      right: 6px;
      min-width: 26px;
      height: 26px;
      padding: 0 7px;
      border-radius: 999px;
      background: #e11d48;
      color: #ffffff;
      font-size: 0.74rem;
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 6px rgba(0,0,0,0.38);
    }

    .bf-pick-badge-etapa {
      position: absolute;
      top: 6px;
      left: 6px;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 0.62rem;
      font-weight: 800;
    }

    .bf-pick-meta {
      padding: 7px 8px;
      font-size: 0.74rem;
      line-height: 1.3;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 4px;
    }

    .visor-foto-modal {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.9);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      padding: 16px;
    }

    .visor-foto-modal.oculto {
      display: none !important;
    }

    .visor-foto-modal img {
      width: auto !important;
      height: auto !important;
      max-width: 94vw !important;
      max-height: 80vh !important;
      object-fit: contain !important;
      border-radius: 8px;
      background: #ffffff;
      padding: 4px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
    }

    @media (max-width: 760px) {
      .banco-filtros-barra,
      .bf-modal-filtros {
        grid-template-columns: 1fr;
      }
    }
  `;
  document.head.appendChild(style);
}

async function descargarImagenNormal(url, nombreArchivo) {
  const nombreLimpio = (nombreArchivo || "evidencia_obra")
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "evidencia_obra";

  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error("No se pudo obtener el archivo");
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = blobUrl;
    enlace.download = `${nombreLimpio}.jpg`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

function crearVisorAmpliado() {
  if (document.getElementById("visorFotoAmpliada")) return;
  const modal = document.createElement("div");
  modal.id = "visorFotoAmpliada";
  modal.className = "visor-foto-modal oculto";
  modal.innerHTML = `
    <img id="visorFotoImg" src="" alt="Vista ampliada en proporción original" />
    <div id="visorFotoPie" style="color:#f8fafc; margin-top:10px; font-size:0.95rem; text-align:center;"></div>
    <div style="margin-top:12px; display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
      <button type="button" id="btnDescargarVisorFoto" style="background:#16a34a;">Descargar Foto</button>
      <button type="button" id="btnCerrarVisorFoto" style="background:#e11d48;">Cerrar Vista</button>
    </div>
  `;
  document.body.appendChild(modal);

  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.id === "btnCerrarVisorFoto") {
      modal.classList.add("oculto");
    }
  });

  document.getElementById("btnDescargarVisorFoto").addEventListener("click", async () => {
    const imgEl = document.getElementById("visorFotoImg");
    const pieEl = document.getElementById("visorFotoPie");
    if (!imgEl?.src) return;
    await descargarImagenNormal(imgEl.src, pieEl?.textContent || "evidencia_obra");
  });

  document.addEventListener("click", (e) => {
    const img = e.target.closest("#ejFotoPrincipal, #ejGaleria img, #fotoGridListado img, #fotoPanelComparativa img");
    if (!img || !img.src) return;
    document.getElementById("visorFotoImg").src = img.src;
    document.getElementById("visorFotoPie").textContent = img.alt || "Evidencia fotográfica";
    modal.classList.remove("oculto");
  });
}

function comprimirImagen(archivo, maxLado = 1280, calidad = 0.78) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        let ancho = img.width;
        let alto = img.height;
        if (ancho > maxLado || alto > maxLado) {
          if (ancho > alto) {
            alto = Math.round((alto * maxLado) / ancho);
            ancho = maxLado;
          } else {
            ancho = Math.round((ancho * maxLado) / alto);
            alto = maxLado;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = ancho;
        canvas.height = alto;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, ancho, alto);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error("No se pudo procesar la imagen."));
          },
          "image/jpeg",
          calidad
        );
      };
      img.onerror = () => reject(new Error(`El archivo "${archivo.name}" no es una imagen válida.`));
      img.src = ev.target.result;
    };
    lector.onerror = () => reject(new Error(`No se pudo leer "${archivo.name}".`));
    lector.readAsDataURL(archivo);
  });
}

async function obtenerOCrearAvanceAncla(obraActual) {
  const { data: existentes, error: errBusca } = await supabase
    .from("avances_diarios")
    .select("id")
    .eq("obra_id", Number(obraActual.id))
    .order("fecha", { ascending: false })
    .order("id", { ascending: false })
    .limit(1);

  if (errBusca) throw new Error(errBusca.message);
  if (existentes && existentes.length > 0) {
    return existentes[0].id;
  }

  const { data: creado, error: errCrea } = await supabase
    .from("avances_diarios")
    .insert([
      {
        client_uuid: crypto.randomUUID(),
        obra_id: Number(obraActual.id),
        fecha: new Date().toISOString().slice(0, 10),
        tipo_reporte: "ANCLA_FOTO",
        descripcion: "Registro de evidencia fotográfica",
        avance_acumulado_pct: Number(obraActual.metricas?.avanceNum) || 0,
        capturado_en: new Date().toISOString()
      }
    ])
    .select("id")
    .single();

  if (errCrea) throw new Error(errCrea.message);
  return creado.id;
}

// ==============================================================================
// API COMPARTIDA DE CURADURÍA FOTOGRÁFICA (VISIBLE PARA TODOS + BITÁCORA AUTO)
// ==============================================================================
async function obtenerConfigFicha(obraId, tipoFicha, claveAmbito = "CONSOLIDADO", forzar = false) {
  const oid = Number(obraId);
  if (!oid) return null;
  const tipo = String(tipoFicha || "EJECUTIVA").toUpperCase();
  const ambito = String(claveAmbito || "CONSOLIDADO");
  const key = `${oid}|${tipo}|${ambito}`;
  if (!forzar && configFichaCache.has(key)) {
    return configFichaCache.get(key);
  }

  try {
    const { data, error } = await supabase
      .from("obras_fichas_fotos_config")
      .select("*")
      .eq("obra_id", oid)
      .eq("tipo_ficha", tipo)
      .eq("clave_ambito", ambito)
      .maybeSingle();

    if (error) {
      return null;
    }
    configFichaCache.set(key, data || null);
    return data || null;
  } catch {
    return null;
  }
}

async function obtenerFotosBancoDeObra(obraId) {
  const oid = Number(obraId);
  if (!oid) return [];
  const { data: avs, error: e1 } = await supabase
    .from("avances_diarios")
    .select("id")
    .eq("obra_id", oid);
  if (e1 || !avs?.length) return [];

  const avIds = avs.map((a) => a.id);
  const { data: fotos, error: e2 } = await supabase
    .from("avance_adjuntos")
    .select("*")
    .in("avance_id", avIds)
    .order("id", { ascending: false });
  if (e2 || !fotos) return [];

  return fotos
    .filter((f) => esUrlSegura(f.storage_path))
    .map((f) => ({
      id: Number(f.id),
      avanceId: Number(f.avance_id),
      url: f.storage_path,
      leyenda: f.nombre || "Evidencia de obra",
      etapa: normalizarEtapa(f.etapa),
      bloqueId: f.bloque_id ? Number(f.bloque_id) : null,
      categoria: f.categoria_foto || "General",
      subidoPor: f.subido_por_nombre || "",
      subidoRol: f.subido_por_rol || "",
      createdAt: f.created_at || null,
      esPrincipal: Boolean(f.es_principal),
      mostrarEnFicha: f.mostrar_en_ficha !== false
    }));
}

async function guardarConfigFicha({
  obraId,
  tipoFicha,
  claveAmbito = "CONSOLIDADO",
  fotoFachadaId = null,
  fotosEjecutivaIds = [],
  fotosAntesIds = [],
  fotosDuranteIds = [],
  fotosDespuesIds = [],
  resumenCambio = ""
}) {
  const auth = obtenerAuth();
  const oid = Number(obraId);
  const tipo = String(tipoFicha || "EJECUTIVA").toUpperCase();
  const ambito = String(claveAmbito || "CONSOLIDADO");

  const payload = {
    obra_id: oid,
    tipo_ficha: tipo,
    clave_ambito: ambito,
    foto_fachada_id: fotoFachadaId ? Number(fotoFachadaId) : null,
    fotos_ejecutiva_ids: (fotosEjecutivaIds || []).map(Number).filter(Boolean),
    fotos_antes_ids: (fotosAntesIds || []).map(Number).filter(Boolean),
    fotos_durante_ids: (fotosDuranteIds || []).map(Number).filter(Boolean),
    fotos_despues_ids: (fotosDespuesIds || []).map(Number).filter(Boolean),
    resumen_cambio: resumenCambio || null,
    updated_by: auth.sesion?.user?.id || null,
    updated_by_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo || "Usuario FVR",
    updated_by_rol: auth.rolEfectivo || "SISTEMA",
    updated_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from("obras_fichas_fotos_config")
    .upsert(payload, { onConflict: "obra_id,tipo_ficha,clave_ambito" })
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  configFichaCache.set(`${oid}|${tipo}|${ambito}`, data);
  window.dispatchEvent(
    new CustomEvent("fvr:ficha-fotos-actualizada", {
      detail: { obraId: oid, tipoFicha: tipo, claveAmbito: ambito, config: data }
    })
  );
  // Recargar datos para refrescar también la Bitácora Pública de la obra con el nuevo registro de auditoría
  window.FVR_APP?.recargarDatos?.();
  return { ok: true, config: data };
}

function asegurarModalSelectorBanco() {
  let modal = document.getElementById("modalSelectorBancoFotosFVR");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modalSelectorBancoFotosFVR";
    modal.className = "bf-modal-overlay oculto";
    document.body.appendChild(modal);
  }
  return modal;
}

async function abrirSelectorParaFicha({
  obra = null,
  tipoFicha = "EJECUTIVA",
  claveAmbito = "CONSOLIDADO",
  ambitoLabel = "Obra Consolidada",
  bloqueIdsPreferidos = [],
  slotInicial = null,
  onGuardado = null
} = {}) {
  const o = obra || window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
  if (!o) {
    alert("Selecciona primero una obra en el menú superior.");
    return;
  }

  const modal = asegurarModalSelectorBanco();
  const tipo = String(tipoFicha || "EJECUTIVA").toUpperCase();
  const esEntrega = tipo === "ENTREGA";
  const bloques = o.bloques || [];

  modal.innerHTML = `
    <div class="bf-modal-card">
      <div class="bf-modal-hdr">
        <div>
          <strong style="font-size:1rem; color:var(--primario);">Cargando Banco de Imágenes de ${escaparHtml(o.codigo)}...</strong>
        </div>
        <button type="button" id="btnCerrarBfLoading" class="secundario" style="padding:4px 10px;">✕</button>
      </div>
      <div class="bf-modal-body"><small style="color:var(--texto-suave);">Consultando fotografías y selección actual compartida...</small></div>
    </div>
  `;
  modal.classList.remove("oculto");
  document.getElementById("btnCerrarBfLoading")?.addEventListener("click", () => modal.classList.add("oculto"));

  const [fotosBanco, cfgExistente] = await Promise.all([
    obtenerFotosBancoDeObra(o.id),
    obtenerConfigFicha(o.id, tipo, claveAmbito, true)
  ]);

  const idsValidos = new Set(fotosBanco.map((f) => f.id));
  const limpiarIds = (arr, max) =>
    (Array.isArray(arr) ? arr : [])
      .map(Number)
      .filter((id) => idsValidos.has(id))
      .slice(0, max);

  let selFachadaId = cfgExistente?.foto_fachada_id && idsValidos.has(Number(cfgExistente.foto_fachada_id))
    ? Number(cfgExistente.foto_fachada_id)
    : null;
  let selEjecutivaIds = limpiarIds(cfgExistente?.fotos_ejecutiva_ids, 6);
  let selAntesIds = limpiarIds(cfgExistente?.fotos_antes_ids, 8);
  let selDuranteIds = limpiarIds(cfgExistente?.fotos_durante_ids, 8);
  let selDespuesIds = limpiarIds(cfgExistente?.fotos_despues_ids, 8);

  // Si aún no existe curaduría guardada, precargar inteligentemente las fotos actuales para que el usuario solo ajuste
  if (!cfgExistente && fotosBanco.length) {
    const fachCat = fotosBanco.find((f) => String(f.categoria || "").toLowerCase() === "fachada");
    const prin = fachCat || fotosBanco.find((f) => f.esPrincipal) || fotosBanco[0];
    selFachadaId = prin ? prin.id : null;
    if (!esEntrega) {
      selEjecutivaIds = fotosBanco
        .filter((f) => f.mostrarEnFicha && f.id !== selFachadaId)
        .slice(0, 6)
        .map((f) => f.id);
    } else {
      selAntesIds = fotosBanco.filter((f) => f.etapa === "antes").slice(0, 8).map((f) => f.id);
      selDuranteIds = fotosBanco.filter((f) => f.etapa === "durante").slice(0, 8).map((f) => f.id);
      selDespuesIds = fotosBanco.filter((f) => f.etapa === "despues").slice(0, 8).map((f) => f.id);
    }
  }

  let slotActivo = slotInicial || (esEntrega ? "fachada" : "fachada");
  let modFiltroBloque = "TODOS";
  if (claveAmbito.startsWith("BLOQUE_")) {
    const bid = Number(claveAmbito.replace("BLOQUE_", ""));
    if (bid && fotosBanco.some((f) => f.bloqueId === bid)) {
      modFiltroBloque = String(bid);
    }
  }
  let soloBloquesEntrega = false;
  let modFiltroEtapa =
    slotActivo === "antes" || slotActivo === "durante" || slotActivo === "despues" ? slotActivo : "todas";
  let modFiltroTexto = "";
  const setBloquesPref = new Set((bloqueIdsPreferidos || []).map(Number).filter(Boolean));
  const tieneEntregaParcial = esEntrega && setBloquesPref.size > 0 && setBloquesPref.size < bloques.length;

  function renderModal() {
    const fotosFiltradas = fotosBanco.filter((f) => {
      if (soloBloquesEntrega && setBloquesPref.size > 0) {
        if (f.bloqueId && !setBloquesPref.has(f.bloqueId)) return false;
      } else if (modFiltroBloque === "GENERAL") {
        if (f.bloqueId !== null) return false;
      } else if (modFiltroBloque !== "TODOS") {
        if (Number(f.bloqueId) !== Number(modFiltroBloque)) return false;
      }
      if (modFiltroEtapa !== "todas" && f.etapa !== modFiltroEtapa) return false;
      if (modFiltroTexto.trim()) {
        const q = modFiltroTexto.toLowerCase().trim();
        const nomBlq = nombreBloqueEnObra(o, f.bloqueId).toLowerCase();
        const blob = `${f.leyenda} ${f.categoria} ${f.etapa} ${nomBlq}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });

    const slotsTabs = esEntrega
      ? [
          { id: "fachada", label: `Foto de Fachada (${selFachadaId ? "1/1" : "0/1"})` },
          { id: "antes", label: `Lámina Antes (${selAntesIds.length}/8)` },
          { id: "durante", label: `Lámina Durante (${selDuranteIds.length}/8)` },
          { id: "despues", label: `Lámina Después (${selDespuesIds.length}/8)` }
        ]
      : [
          { id: "fachada", label: `Foto de Fachada (${selFachadaId ? "1/1" : "0/1"})` },
          { id: "ejecutiva", label: `Registro Fotográfico del Avance (${selEjecutivaIds.length}/6)` }
        ];

    const instruccionSlot = {
      fachada: "Haz clic sobre 1 fotografía del banco para fijarla como Foto de Fachada del urbanismo, edificio o casa (según aplique).",
      ejecutiva: "Haz clic sobre hasta 6 fotografías para el Registro Fotográfico del Avance (se muestran en el orden #1 a #6).",
      antes: "Haz clic sobre hasta 8 fotografías para la lámina FOTOS ANTES (mosaico 4×2, orden #1 a #8).",
      durante: "Haz clic sobre hasta 8 fotografías para la lámina FOTOS DURANTE (mosaico 4×2, orden #1 a #8).",
      despues: "Haz clic sobre hasta 8 fotografías para la lámina FOTOS DESPUÉS (mosaico 4×2, orden #1 a #8)."
    }[slotActivo] || "";

    const ultimaEdicionTxt = cfgExistente?.updated_by_nombre
      ? `Última modificación compartida: ${cfgExistente.updated_by_nombre} (${cfgExistente.updated_by_rol || ""}) · ${new Date(cfgExistente.updated_at).toLocaleString("es-VE")}`
      : "Aún sin selección personalizada guardada (mostrando fotos por defecto del banco).";

    const obtenerEstadoEnSlot = (fotoId) => {
      if (slotActivo === "fachada") return selFachadaId === fotoId ? "★" : "";
      const arr =
        slotActivo === "ejecutiva"
          ? selEjecutivaIds
          : slotActivo === "antes"
          ? selAntesIds
          : slotActivo === "durante"
          ? selDuranteIds
          : selDespuesIds;
      const idx = arr.indexOf(fotoId);
      return idx >= 0 ? `#${idx + 1}` : "";
    };

    modal.innerHTML = `
      <div class="bf-modal-card">
        <div class="bf-modal-hdr">
          <div>
            <strong style="font-size:1rem; color:var(--primario);">
              Banco de Imágenes · ${esEntrega ? "Ficha de Entrega Presidencial" : "Ficha Ejecutiva"} (${escaparHtml(ambitoLabel)})
            </strong>
            <small style="display:block; color:var(--texto-suave);">${escaparHtml(o.codigo)} — ${escaparHtml(o.nombre)} · ${fotosBanco.length} foto(s) en banco</small>
            <small style="display:block; color:#0369a1; font-size:0.72rem; margin-top:2px;">${escaparHtml(ultimaEdicionTxt)}</small>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" id="btnBfIrSubirMas" class="secundario" style="padding:5px 10px; font-size:0.76rem; border-color:#e11d48; color:#e11d48;">+ Subir Fotos al Banco</button>
            <button type="button" id="btnBfCerrarModal" class="secundario" style="padding:5px 10px; font-size:0.78rem;">✕</button>
          </div>
        </div>

        <div class="bf-modal-body">
          <div class="bf-slot-tabs">
            ${slotsTabs
              .map(
                (t) =>
                  `<button type="button" class="bf-slot-tab ${slotActivo === t.id ? "activa" : ""}" data-bf-slot="${t.id}">${escaparHtml(t.label)}</button>`
              )
              .join("")}
          </div>

          <div style="font-size:0.78rem; color:var(--texto-suave); margin-bottom:8px;">
            <strong>Instrucción:</strong> ${escaparHtml(instruccionSlot)}
          </div>

          <div class="bf-modal-filtros">
            <select id="bfModSelBloque" style="padding:6px 8px; font-size:0.79rem;">
              <option value="TODOS" ${modFiltroBloque === "TODOS" ? "selected" : ""}>Todos los Edificios / Casas (${fotosBanco.length})</option>
              <option value="GENERAL" ${modFiltroBloque === "GENERAL" ? "selected" : ""}>Obra General / Áreas Comunes (${fotosBanco.filter((f) => !f.bloqueId).length})</option>
              ${bloques
                .map((b) => {
                  const cnt = fotosBanco.filter((f) => Number(f.bloqueId) === Number(b.id)).length;
                  return `<option value="${b.id}" ${String(modFiltroBloque) === String(b.id) ? "selected" : ""}>${escaparHtml(b.bloque)} (${cnt})</option>`;
                })
                .join("")}
            </select>

            <select id="bfModSelEtapa" style="padding:6px 8px; font-size:0.79rem;">
              <option value="todas" ${modFiltroEtapa === "todas" ? "selected" : ""}>Todas las Etapas</option>
              <option value="antes" ${modFiltroEtapa === "antes" ? "selected" : ""}>Etapa: Antes</option>
              <option value="durante" ${modFiltroEtapa === "durante" ? "selected" : ""}>Etapa: Durante</option>
              <option value="despues" ${modFiltroEtapa === "despues" ? "selected" : ""}>Etapa: Después</option>
            </select>

            <input id="bfModInpBuscar" type="search" value="${escaparHtml(modFiltroTexto)}" placeholder="Buscar por descripción o actividad (ej. impermeabilización, friso...)" style="padding:6px 9px; font-size:0.79rem;" />
          </div>

          ${tieneEntregaParcial
            ? `<label style="display:inline-flex; align-items:center; gap:6px; font-size:0.76rem; color:#0369a1; margin-bottom:8px; cursor:pointer;">
                 <input type="checkbox" id="bfChkSoloEntrega" ${soloBloquesEntrega ? "checked" : ""} />
                 Mostrar solo fotos de los ${setBloquesPref.size} edificio(s)/casa(s) seleccionados para esta entrega parcial (y áreas comunes)
               </label>`
            : ""}

          ${fotosFiltradas.length
            ? `<div class="bf-grid-selector">
                ${fotosFiltradas
                  .map((f) => {
                    const marca = obtenerEstadoEnSlot(f.id);
                    const infoE = ETAPAS_INFO[f.etapa] || ETAPAS_INFO.durante;
                    const nomBlq = nombreBloqueEnObra(o, f.bloqueId);
                    return `
                      <div class="bf-pick-card ${marca ? "seleccionada" : ""}" data-bf-fid="${f.id}">
                        <span class="bf-pick-badge-etapa" style="background:${infoE.fondo}; color:${infoE.color};">${infoE.etiqueta}</span>
                        ${marca ? `<span class="bf-pick-badge-orden">${marca}</span>` : ""}
                        <img src="${escaparHtml(f.url)}" alt="${escaparHtml(f.leyenda)}" />
                        <div class="bf-pick-meta">
                          <div>
                            <strong style="display:block; color:var(--primario);">${escaparHtml(f.leyenda)}</strong>
                            <small style="display:block; color:var(--texto-suave); margin-top:2px;">${escaparHtml(nomBlq)} · ${escaparHtml(f.categoria)}</small>
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
            : `<div style="padding:28px; text-align:center; border:1px dashed var(--borde); border-radius:10px; color:var(--texto-suave); font-size:0.84rem;">
                 ${fotosBanco.length
                   ? "No hay fotografías que coincidan con el filtro de edificio, etapa o descripción."
                   : "Esta obra aún no tiene fotografías cargadas en el Banco de Imágenes. Pulsa <strong>+ Subir Fotos al Banco</strong> para agregarlas."}
               </div>`}
        </div>

        <div class="bf-modal-ftr">
          <div style="font-size:0.75rem; color:var(--texto-suave);">
            Los cambios se guardan para <strong>todos los usuarios por igual</strong> y quedan registrados en la <strong>Bitácora de la obra</strong>.
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnBfLimpiarSlot" class="secundario" style="padding:6px 11px; font-size:0.78rem;">Limpiar esta pestaña</button>
            <button type="button" id="btnBfGuardarSeleccion" style="background:#15803d; padding:7px 16px; font-size:0.82rem;">Guardar Selección para Todos</button>
          </div>
        </div>
      </div>
    `;

    // Bindings del modal
    document.getElementById("btnBfCerrarModal")?.addEventListener("click", () => modal.classList.add("oculto"));

    document.getElementById("btnBfIrSubirMas")?.addEventListener("click", () => {
      modal.classList.add("oculto");
      const sec = document.getElementById("panelGestionFotos");
      const btn = document.getElementById("btnToggleFotos");
      if (sec && sec.classList.contains("oculto")) {
        if (btn) btn.click();
        else {
          sec.classList.remove("oculto");
          cargarFotosObraActual();
        }
      } else {
        cargarFotosObraActual();
      }
      sec?.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    modal.querySelectorAll("[data-bf-slot]").forEach((b) => {
      b.addEventListener("click", () => {
        slotActivo = b.getAttribute("data-bf-slot") || "fachada";
        if (slotActivo === "antes" || slotActivo === "durante" || slotActivo === "despues") {
          modFiltroEtapa = slotActivo;
        } else {
          modFiltroEtapa = "todas";
        }
        renderModal();
      });
    });

    document.getElementById("bfModSelBloque")?.addEventListener("change", (e) => {
      modFiltroBloque = e.target.value || "TODOS";
      renderModal();
    });

    document.getElementById("bfModSelEtapa")?.addEventListener("change", (e) => {
      modFiltroEtapa = e.target.value || "todas";
      renderModal();
    });

    document.getElementById("bfModInpBuscar")?.addEventListener("input", (e) => {
      modFiltroTexto = e.target.value || "";
      const pos = e.target.selectionStart || modFiltroTexto.length;
      renderModal();
      const inp = document.getElementById("bfModInpBuscar");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
    });

    document.getElementById("bfChkSoloEntrega")?.addEventListener("change", (e) => {
      soloBloquesEntrega = Boolean(e.target.checked);
      renderModal();
    });

    modal.querySelectorAll(".bf-pick-card").forEach((card) => {
      card.addEventListener("click", () => {
        const fid = Number(card.getAttribute("data-bf-fid"));
        if (!fid) return;

        if (slotActivo === "fachada") {
          selFachadaId = selFachadaId === fid ? null : fid;
        } else {
          const max = slotActivo === "ejecutiva" ? 6 : 8;
          const arr =
            slotActivo === "ejecutiva"
              ? selEjecutivaIds
              : slotActivo === "antes"
              ? selAntesIds
              : slotActivo === "durante"
              ? selDuranteIds
              : selDespuesIds;
          const idx = arr.indexOf(fid);
          if (idx >= 0) {
            arr.splice(idx, 1);
          } else {
            if (arr.length >= max) {
              alert(`Esta sección admite máximo ${max} fotografías. Desmarca una primero para agregar otra.`);
              return;
            }
            arr.push(fid);
          }
        }
        renderModal();
      });
    });

    document.getElementById("btnBfLimpiarSlot")?.addEventListener("click", () => {
      if (slotActivo === "fachada") selFachadaId = null;
      else if (slotActivo === "ejecutiva") selEjecutivaIds = [];
      else if (slotActivo === "antes") selAntesIds = [];
      else if (slotActivo === "durante") selDuranteIds = [];
      else if (slotActivo === "despues") selDespuesIds = [];
      renderModal();
    });

    document.getElementById("btnBfGuardarSeleccion")?.addEventListener("click", async () => {
      const btnG = document.getElementById("btnBfGuardarSeleccion");
      if (btnG) btnG.disabled = true;

      const resumen = esEntrega
        ? `Actualizó fotos de Ficha Entrega Presidencial (${ambitoLabel}): Fachada ${selFachadaId ? "sí" : "no"} · Antes (${selAntesIds.length}/8) · Durante (${selDuranteIds.length}/8) · Después (${selDespuesIds.length}/8).`
        : `Actualizó fotos de Ficha Ejecutiva (${ambitoLabel}): Fachada ${selFachadaId ? "sí" : "no"} · Avance (${selEjecutivaIds.length}/6).`;

      const res = await guardarConfigFicha({
        obraId: o.id,
        tipoFicha: tipo,
        claveAmbito,
        fotoFachadaId: selFachadaId,
        fotosEjecutivaIds: selEjecutivaIds,
        fotosAntesIds: selAntesIds,
        fotosDuranteIds: selDuranteIds,
        fotosDespuesIds: selDespuesIds,
        resumenCambio: resumen
      });

      if (btnG) btnG.disabled = false;

      if (!res.ok) {
        alert("No se pudo guardar la selección de fotos: " + (res.error || "Error desconocido"));
        return;
      }

      modal.classList.add("oculto");
      if (typeof onGuardado === "function") {
        await onGuardado(res.config);
      }
    });
  }

  renderModal();
}

// ==============================================================================
// INTERFAZ PRINCIPAL DEL BANCO DE IMÁGENES (Evidencias Fotográficas)
// ==============================================================================
function renderizarPreviaSeleccion() {
  const cont = document.getElementById("fotoPreviaSeleccion");
  if (!cont) return;

  if (!archivosSeleccionados.length) {
    cont.innerHTML = "";
    return;
  }

  cont.innerHTML = `
    <div style="margin-top:10px; font-size:0.84rem; font-weight:700; color:var(--primario);">
      Fotos listas para subir (${archivosSeleccionados.length}) — puedes colocar una descripción / actividad específica a cada foto (opcional):
    </div>
    <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(185px, 1fr)); gap:8px; margin-top:6px;">
      ${archivosSeleccionados
        .map((item, idx) => {
          const urlTemp = URL.createObjectURL(item.file);
          return `
            <div class="kpi-box" style="padding:7px; position:relative; display:flex; flex-direction:column; gap:5px;">
              <button type="button" class="secundario btn-quitar-previa" data-idx="${idx}" style="position:absolute; top:4px; right:4px; padding:2px 6px; font-size:0.72rem; color:#dc2626;">✕</button>
              <img src="${urlTemp}" alt="${escaparHtml(item.file.name)}" style="width:100%; height:96px; object-fit:cover; background:#f8fafc; border-radius:4px;" />
              <small style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:0.7rem;" title="${escaparHtml(item.file.name)}">${escaparHtml(item.file.name)}</small>
              <input type="text" class="inp-desc-previa" data-idx="${idx}" value="${escaparHtml(item.descripcion || "")}" placeholder="Actividad / descripción individual..." style="width:100%; padding:4px 6px; font-size:0.74rem;" />
            </div>
          `;
        })
        .join("")}
    </div>
  `;

  cont.querySelectorAll(".btn-quitar-previa").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-idx"));
      archivosSeleccionados.splice(idx, 1);
      renderizarPreviaSeleccion();
    });
  });

  cont.querySelectorAll(".inp-desc-previa").forEach((inp) => {
    inp.addEventListener("input", () => {
      const idx = Number(inp.getAttribute("data-idx"));
      if (archivosSeleccionados[idx]) {
        archivosSeleccionados[idx].descripcion = inp.value;
      }
    });
  });
}

function poblarSelectoresBloquesEnBanco(obraActual) {
  const bloques = obraActual?.bloques || [];
  const selSubir = document.getElementById("fotoBloqueInput");
  if (selSubir) {
    const prev = selSubir.value;
    selSubir.innerHTML =
      `<option value="">Obra General / Áreas Comunes</option>` +
      bloques.map((b) => `<option value="${b.id}">${escaparHtml(b.bloque)} (${escaparHtml(b.tipoUnidad || "Edificio")})</option>`).join("");
    if (prev && Array.from(selSubir.options).some((op) => op.value === prev)) {
      selSubir.value = prev;
    }
  }

  const selFiltro = document.getElementById("fotoFiltroBloque");
  if (selFiltro) {
    const cntGen = fotosObraCache.filter((f) => !f.bloque_id).length;
    selFiltro.innerHTML =
      `<option value="TODOS">Todos los Edificios / Casas (${fotosObraCache.length})</option>` +
      `<option value="GENERAL">Obra General / Áreas Comunes (${cntGen})</option>` +
      bloques
        .map((b) => {
          const cnt = fotosObraCache.filter((f) => Number(f.bloque_id) === Number(b.id)).length;
          return `<option value="${b.id}">${escaparHtml(b.bloque)} (${cnt})</option>`;
        })
        .join("");
    if (Array.from(selFiltro.options).some((op) => op.value === filtroBloqueActivo)) {
      selFiltro.value = filtroBloqueActivo;
    } else {
      filtroBloqueActivo = "TODOS";
      selFiltro.value = "TODOS";
    }
  }
}

function crearInterfazFotos() {
  const barra = document.getElementById("barraBotonesHeader");
  const contenedor = document.getElementById("contenedorModulosExtra");
  if (!barra || !contenedor) return;

  if (!document.getElementById("btnToggleFotos")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnToggleFotos";
    btn.textContent = "Evidencias Fotográficas";
    btn.style.background = "#e11d48";
    barra.insertBefore(btn, document.getElementById("btnToggleNuevaObra"));

    btn.addEventListener("click", async () => {
      const seccion = document.getElementById("panelGestionFotos");
      if (!seccion) return;
      seccion.classList.toggle("oculto");
      if (!seccion.classList.contains("oculto")) {
        await cargarFotosObraActual();
      }
    });
  }

  if (!document.getElementById("panelGestionFotos")) {
    const sec = document.createElement("section");
    sec.id = "panelGestionFotos";
    sec.className = "contenedor oculto";
    sec.innerHTML = `
      <div class="card" style="border-top: 5px solid #e11d48;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="margin:0;">Banco de Imágenes de la Obra (Por Edificio / Casa, Etapa y Actividad)</h3>
            <small id="fotoSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" id="btnBancoElegirEjecutiva" style="background:#0f2c59; padding:6px 11px; font-size:0.78rem;">Elegir Fotos Ficha Ejecutiva</button>
            <button type="button" id="btnBancoElegirEntrega" style="background:#b45309; padding:6px 11px; font-size:0.78rem;">Elegir Fotos Ficha Entrega</button>
            <button type="button" id="btnToggleComparativa" class="secundario" style="padding:6px 10px; font-size:0.78rem;">Comparar Antes vs. Después</button>
            <button type="button" id="btnCerrarFotos" class="secundario" style="padding:6px 10px; font-size:0.78rem;">Cerrar</button>
          </div>
        </div>

        <div id="fotoPanelComparativa" class="oculto" style="margin-top:14px; padding:12px; border:2px solid #0f2c59; border-radius:8px; background:#f8fafc;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
            <strong>Comparativa Visual: Antes vs. Después</strong>
            <button type="button" id="btnCerrarComparativa" class="secundario" style="padding:3px 8px; font-size:0.8rem;">Ocultar Comparativa</button>
          </div>
          <div id="fotoComparativaContenido" class="grid-2"></div>
        </div>

        <form id="formSubirFotoObra" style="margin-top:14px; padding:12px; border:1px solid var(--borde); border-radius:9px; background:var(--superficie-suave);">
          <strong style="display:block; font-size:0.88rem; color:var(--primario); margin-bottom:8px;">Subir Nuevas Imágenes al Banco de esta Obra</strong>
          <div class="grid-2">
            <div>
              <label for="fotoEtapaInput">Etapa de la Obra *</label>
              <select id="fotoEtapaInput" required style="width:100%;">
                <option value="">— Selecciona etapa de la obra —</option>
                <option value="antes">Antes (Estado Inicial / Diagnóstico)</option>
                <option value="durante">Durante (En Ejecución / Avance)</option>
                <option value="despues">Después (Obra Culminada / Entrega)</option>
              </select>
            </div>
            <div>
              <label for="fotoBloqueInput">Edificio / Casa al que pertenece</label>
              <select id="fotoBloqueInput" style="width:100%;">
                <option value="">Obra General / Áreas Comunes</option>
              </select>
            </div>
            <div>
              <label for="fotoCategoriaInput">Categoría / Tipo de Evidencia</label>
              <select id="fotoCategoriaInput" style="width:100%;">
                ${CATEGORIAS_FOTO.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="fotoLeyendaInput">Descripción / Actividad Identificada *</label>
              <input id="fotoLeyendaInput" type="text" required placeholder="Ej. Impermeabilización de techo Torre 2 — colocación de manto asfáltico" style="width:100%;" />
            </div>
            <div>
              <label for="fotoArchivoInput">Seleccionar Una o Varias Fotos *</label>
              <input id="fotoArchivoInput" type="file" accept="image/*" multiple style="width:100%;" />
              <small style="color:var(--texto-suave);">Puedes marcar varias fotos y personalizar la descripción de cada una en la vista previa.</small>
            </div>
            <div>
              <label for="fotoUrlInput">O Pegar Enlaces Directos (uno por línea, opcional)</label>
              <textarea id="fotoUrlInput" rows="2" placeholder="https://..." style="width:100%;"></textarea>
            </div>
          </div>

          <div id="fotoPreviaSeleccion"></div>

          <div style="margin-top:12px; display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarFoto" style="background:#e11d48;">Subir al Banco de Imágenes</button>
            <button type="button" id="btnLimpiarSeleccionFotos" class="secundario">Limpiar Selección</button>
            <small id="fotoEstadoSubida" style="color:var(--texto-suave); font-weight:600;"></small>
          </div>
        </form>

        <div style="margin-top:16px;">
          <strong style="display:block;">Archivo del Banco de Imágenes</strong>
          <small style="color:var(--texto-suave);">Filtra por edificio/casa, etapa o actividad. Puedes editar la descripción o reasignar edificio/etapa directamente; todo queda registrado en la bitácora.</small>

          <div class="banco-filtros-barra">
            <select id="fotoFiltroBloque" style="padding:6px 9px; font-size:0.82rem;">
              <option value="TODOS">Todos los Edificios / Casas</option>
            </select>
            <input id="fotoFiltroTexto" type="search" placeholder="Buscar por descripción, actividad o categoría..." style="padding:6px 10px; font-size:0.82rem;" />
          </div>

          <div id="fotoTabsEtapas" class="tabs-fotos-fvr"></div>
          <div id="fotoGridListado" class="grid-2"></div>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarFotos").addEventListener("click", () => {
      sec.classList.add("oculto");
    });

    document.getElementById("btnBancoElegirEjecutiva")?.addEventListener("click", () => {
      const o = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
      abrirSelectorParaFicha({
        obra: o,
        tipoFicha: "EJECUTIVA",
        claveAmbito: "CONSOLIDADO",
        ambitoLabel: "Obra Consolidada"
      });
    });

    document.getElementById("btnBancoElegirEntrega")?.addEventListener("click", () => {
      const o = window.FVR_APP?.obtenerEstado?.()?.obraActual || null;
      abrirSelectorParaFicha({
        obra: o,
        tipoFicha: "ENTREGA",
        claveAmbito: "CONSOLIDADO",
        ambitoLabel: "Ficha de Entrega Presidencial"
      });
    });

    document.getElementById("btnToggleComparativa").addEventListener("click", () => {
      const panelComp = document.getElementById("fotoPanelComparativa");
      if (!panelComp) return;
      panelComp.classList.toggle("oculto");
      if (!panelComp.classList.contains("oculto")) {
        renderizarComparativa();
      }
    });

    document.getElementById("btnCerrarComparativa").addEventListener("click", () => {
      document.getElementById("fotoPanelComparativa")?.classList.add("oculto");
    });

    document.getElementById("fotoArchivoInput").addEventListener("change", (e) => {
      const nuevos = Array.from(e.target.files || []).map((file) => ({ file, descripcion: "" }));
      archivosSeleccionados = [...archivosSeleccionados, ...nuevos];
      e.target.value = "";
      renderizarPreviaSeleccion();
    });

    document.getElementById("btnLimpiarSeleccionFotos").addEventListener("click", () => {
      archivosSeleccionados = [];
      document.getElementById("fotoArchivoInput").value = "";
      renderizarPreviaSeleccion();
    });

    document.getElementById("fotoFiltroBloque")?.addEventListener("change", (e) => {
      filtroBloqueActivo = e.target.value || "TODOS";
      renderizarTabsYGaleria();
    });

    document.getElementById("fotoFiltroTexto")?.addEventListener("input", (e) => {
      filtroBusquedaTexto = e.target.value || "";
      renderizarTabsYGaleria();
    });

    document.getElementById("formSubirFotoObra").addEventListener("submit", guardarFotosFormulario);
  }
}

function renderizarComparativa() {
  const cont = document.getElementById("fotoComparativaContenido");
  if (!cont) return;

  const fotosAntes = fotosObraCache.filter((f) => normalizarEtapa(f.etapa) === "antes");
  const fotosDespues = fotosObraCache.filter((f) => normalizarEtapa(f.etapa) === "despues");
  const fotosDurante = fotosObraCache.filter((f) => normalizarEtapa(f.etapa) === "durante");

  const listaDerecha = fotosDespues.length ? fotosDespues : fotosDurante;
  const tituloDerecha = fotosDespues.length ? "DESPUÉS (Culminada)" : "DURANTE (Avance Actual)";

  const bloqueIzq = fotosAntes.length
    ? `
      <div class="kpi-box" style="background:#ffffff;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px;">
          <span class="badge" style="background:#fef3c7; color:#b45309; font-weight:700;">ANTES</span>
          <select id="selCompAntes" style="max-width:70%; font-size:0.8rem;">
            ${fotosAntes.map((f, i) => `<option value="${i}">${escaparHtml(f.nombre || `Antes #${i + 1}`)}</option>`).join("")}
          </select>
        </div>
        <img id="imgCompAntes" src="${escaparHtml(fotosAntes[0].storage_path)}" alt="${escaparHtml(fotosAntes[0].nombre || "Antes")}" style="width:100%; height:260px; object-fit:contain; background:#f1f5f9; border-radius:6px; cursor:zoom-in;" />
        <small id="pieCompAntes" style="display:block; margin-top:6px; color:var(--texto-suave);">${escaparHtml(fotosAntes[0].nombre || "")}</small>
      </div>
    `
    : `<div class="kpi-box" style="background:#ffffff;"><span class="badge" style="background:#fef3c7; color:#b45309;">ANTES</span><p style="margin-top:12px; color:var(--texto-suave);">Aún no hay fotos clasificadas en la etapa <strong>Antes</strong>.</p></div>`;

  const bloqueDer = listaDerecha.length
    ? `
      <div class="kpi-box" style="background:#ffffff;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px;">
          <span class="badge" style="background:${fotosDespues.length ? "#dcfce7" : "#dbeafe"}; color:${fotosDespues.length ? "#15803d" : "#1d4ed8"}; font-weight:700;">${tituloDerecha}</span>
          <select id="selCompDespues" style="max-width:65%; font-size:0.8rem;">
            ${listaDerecha.map((f, i) => `<option value="${i}">${escaparHtml(f.nombre || `Foto #${i + 1}`)}</option>`).join("")}
          </select>
        </div>
        <img id="imgCompDespues" src="${escaparHtml(listaDerecha[0].storage_path)}" alt="${escaparHtml(listaDerecha[0].nombre || tituloDerecha)}" style="width:100%; height:260px; object-fit:contain; background:#f1f5f9; border-radius:6px; cursor:zoom-in;" />
        <small id="pieCompDespues" style="display:block; margin-top:6px; color:var(--texto-suave);">${escaparHtml(listaDerecha[0].nombre || "")}</small>
      </div>
    `
    : `<div class="kpi-box" style="background:#ffffff;"><span class="badge" style="background:#dcfce7; color:#15803d;">DESPUÉS</span><p style="margin-top:12px; color:var(--texto-suave);">Aún no hay fotos clasificadas en <strong>Durante</strong> ni en <strong>Después</strong>.</p></div>`;

  cont.innerHTML = bloqueIzq + bloqueDer;

  document.getElementById("selCompAntes")?.addEventListener("change", (e) => {
    const f = fotosAntes[Number(e.target.value)];
    if (!f) return;
    document.getElementById("imgCompAntes").src = f.storage_path;
    document.getElementById("imgCompAntes").alt = f.nombre || "Antes";
    document.getElementById("pieCompAntes").textContent = f.nombre || "";
  });

  document.getElementById("selCompDespues")?.addEventListener("change", (e) => {
    const f = listaDerecha[Number(e.target.value)];
    if (!f) return;
    document.getElementById("imgCompDespues").src = f.storage_path;
    document.getElementById("imgCompDespues").alt = f.nombre || tituloDerecha;
    document.getElementById("pieCompDespues").textContent = f.nombre || "";
  });
}

function renderizarTabsYGaleria() {
  const tabsCont = document.getElementById("fotoTabsEtapas");
  const grid = document.getElementById("fotoGridListado");
  if (!tabsCont || !grid) return;

  const { obraActual } = window.FVR_APP?.obtenerEstado?.() || {};
  const bloques = obraActual?.bloques || [];
  const puedeEditar = puedeModificarBanco();

  const porBloqueYTexto = fotosObraCache.filter((f) => {
    if (filtroBloqueActivo === "GENERAL" && f.bloque_id) return false;
    if (filtroBloqueActivo !== "TODOS" && filtroBloqueActivo !== "GENERAL") {
      if (Number(f.bloque_id) !== Number(filtroBloqueActivo)) return false;
    }
    if (filtroBusquedaTexto.trim()) {
      const q = filtroBusquedaTexto.toLowerCase().trim();
      const nomB = nombreBloqueEnObra(obraActual, f.bloque_id).toLowerCase();
      const blob = `${f.nombre || ""} ${f.categoria_foto || ""} ${f.etapa || ""} ${nomB}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });

  const total = porBloqueYTexto.length;
  const cAntes = porBloqueYTexto.filter((f) => normalizarEtapa(f.etapa) === "antes").length;
  const cDurante = porBloqueYTexto.filter((f) => normalizarEtapa(f.etapa) === "durante").length;
  const cDespues = porBloqueYTexto.filter((f) => normalizarEtapa(f.etapa) === "despues").length;

  const tabs = [
    { id: "todas", label: `Todas (${total})` },
    { id: "antes", label: `Antes (${cAntes})` },
    { id: "durante", label: `Durante (${cDurante})` },
    { id: "despues", label: `Después (${cDespues})` }
  ];

  tabsCont.innerHTML = tabs
    .map(
      (t) =>
        `<button type="button" class="tab-foto-btn ${filtroEtapaActivo === t.id ? "activa" : ""}" data-tab="${t.id}">${t.label}</button>`
    )
    .join("");

  tabsCont.querySelectorAll(".tab-foto-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      filtroEtapaActivo = btn.getAttribute("data-tab") || "todas";
      renderizarTabsYGaleria();
    });
  });

  const filtradas = porBloqueYTexto.filter((f) => {
    if (filtroEtapaActivo === "todas") return true;
    return normalizarEtapa(f.etapa) === filtroEtapaActivo;
  });

  if (!filtradas.length) {
    grid.innerHTML = `<small style="color:var(--texto-suave);">No hay fotografías que coincidan con el filtro actual.</small>`;
    return;
  }

  grid.innerHTML = filtradas
    .map((f) => {
      const etapa = normalizarEtapa(f.etapa);
      const infoEtapa = ETAPAS_INFO[etapa];
      const nomBlq = nombreBloqueEnObra(obraActual, f.bloque_id);
      const cat = f.categoria_foto || "General";

      return `
        <div class="banco-card-foto" data-foto-id="${escaparHtml(f.id)}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
              <span class="badge" style="background:${infoEtapa.fondo}; color:${infoEtapa.color}; font-weight:800; font-size:0.68rem;">${infoEtapa.etiqueta}</span>
              <span class="badge badge-NEUTRO" style="font-size:0.67rem;">${escaparHtml(nomBlq)}</span>
              <span class="badge badge-NEUTRO" style="font-size:0.65rem; opacity:0.85;">${escaparHtml(cat)}</span>
            </div>
            ${puedeEditar ? `<button type="button" class="secundario btn-borrar-foto" data-id="${escaparHtml(f.id)}" style="padding:2px 7px; font-size:0.72rem; color:#dc2626;">Eliminar</button>` : ""}
          </div>

          <img src="${escaparHtml(f.storage_path)}" alt="${escaparHtml(f.nombre || "Evidencia")}" />

          <div class="banco-desc-edit-row">
            <input type="text" class="inp-edit-desc-foto" data-id="${escaparHtml(f.id)}" value="${escaparHtml(f.nombre || "")}" placeholder="Descripción / actividad..." ${puedeEditar ? "" : "disabled"} />
            ${puedeEditar ? `<button type="button" class="secundario btn-guardar-desc-foto" data-id="${escaparHtml(f.id)}" style="padding:4px 8px; font-size:0.73rem;">Guardar</button>` : ""}
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; padding-top:6px; border-top:1px solid var(--borde);">
            <select class="sel-etapa-foto" data-id="${escaparHtml(f.id)}" style="padding:3px 6px; font-size:0.74rem;" ${puedeEditar ? "" : "disabled"}>
              <option value="antes" ${etapa === "antes" ? "selected" : ""}>Etapa: Antes</option>
              <option value="durante" ${etapa === "durante" ? "selected" : ""}>Etapa: Durante</option>
              <option value="despues" ${etapa === "despues" ? "selected" : ""}>Etapa: Después</option>
            </select>

            <select class="sel-bloque-foto" data-id="${escaparHtml(f.id)}" style="padding:3px 6px; font-size:0.74rem; max-width:170px;" ${puedeEditar ? "" : "disabled"}>
              <option value="">Obra General</option>
              ${bloques.map((b) => `<option value="${b.id}" ${Number(f.bloque_id) === Number(b.id) ? "selected" : ""}>${escaparHtml(b.bloque)}</option>`).join("")}
            </select>

            <select class="sel-cat-foto" data-id="${escaparHtml(f.id)}" style="padding:3px 6px; font-size:0.74rem;" ${puedeEditar ? "" : "disabled"}>
              ${CATEGORIAS_FOTO.map((c) => `<option value="${escaparHtml(c)}" ${cat === c ? "selected" : ""}>${escaparHtml(c)}</option>`).join("")}
            </select>
          </div>
          ${f.subido_por_nombre ? `<small style="font-size:0.69rem; color:var(--texto-suave);">Subida por: ${escaparHtml(f.subido_por_nombre)}${f.subido_por_rol ? ` (${escaparHtml(f.subido_por_rol)})` : ""}</small>` : ""}
        </div>
      `;
    })
    .join("");

  grid.querySelectorAll(".btn-guardar-desc-foto").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const inp = grid.querySelector(`.inp-edit-desc-foto[data-id="${id}"]`);
      const nuevoNombre = inp?.value.trim() || "";
      if (!nuevoNombre) {
        alert("Escribe una descripción o actividad para la foto.");
        inp?.focus();
        return;
      }
      btn.disabled = true;
      const { error } = await supabase.from("avance_adjuntos").update({ nombre: nuevoNombre }).eq("id", id);
      btn.disabled = false;
      if (error) {
        alert("No se pudo actualizar la descripción: " + error.message);
        return;
      }
      await registrarLogBanco(obraActual?.id, "Banco de Imágenes", "ACTUALIZACION", `Actualizó descripción de foto #${id}: "${nuevoNombre}".`);
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });

  grid.querySelectorAll(".sel-etapa-foto").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const id = Number(sel.getAttribute("data-id"));
      const nuevaEtapa = sel.value;
      const { error } = await supabase.from("avance_adjuntos").update({ etapa: nuevaEtapa }).eq("id", id);
      if (error) {
        alert("No se pudo cambiar la etapa: " + error.message);
        return;
      }
      await registrarLogBanco(obraActual?.id, "Banco de Imágenes", "ACTUALIZACION", `Cambió etapa de foto #${id} a ${nuevaEtapa.toUpperCase()}.`);
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });

  grid.querySelectorAll(".sel-bloque-foto").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const id = Number(sel.getAttribute("data-id"));
      const nuevoBloqueId = sel.value ? Number(sel.value) : null;
      const { error } = await supabase.from("avance_adjuntos").update({ bloque_id: nuevoBloqueId }).eq("id", id);
      if (error) {
        alert("No se pudo reasignar el edificio/casa: " + error.message);
        return;
      }
      await registrarLogBanco(
        obraActual?.id,
        "Banco de Imágenes",
        "ACTUALIZACION",
        `Reasignó foto #${id} a ${nombreBloqueEnObra(obraActual, nuevoBloqueId)}.`
      );
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });

  grid.querySelectorAll(".sel-cat-foto").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const id = Number(sel.getAttribute("data-id"));
      const nuevaCat = sel.value || "General";
      const { error } = await supabase.from("avance_adjuntos").update({ categoria_foto: nuevaCat }).eq("id", id);
      if (error) {
        alert("No se pudo cambiar la categoría: " + error.message);
        return;
      }
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });

  grid.querySelectorAll(".btn-borrar-foto").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const item = fotosObraCache.find((x) => Number(x.id) === id);
      if (!confirm("¿Seguro que deseas eliminar esta fotografía del Banco de Imágenes de la obra?")) return;
      const { error: errDel } = await supabase.from("avance_adjuntos").delete().eq("id", id);
      if (errDel) {
        alert("No se pudo eliminar: " + errDel.message);
        return;
      }
      await registrarLogBanco(
        obraActual?.id,
        "Banco de Imágenes",
        "ELIMINACION",
        `Eliminó foto #${id} (${item?.nombre || "sin descripción"}) del banco fotográfico.`
      );
      configFichaCache.clear();
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });
}

async function cargarFotosObraActual() {
  const subtitulo = document.getElementById("fotoSubtituloObra");
  const grid = document.getElementById("fotoGridListado");
  const tabsCont = document.getElementById("fotoTabsEtapas");
  if (!subtitulo || !grid || !window.FVR_APP) return;

  const { obraActual } = window.FVR_APP.obtenerEstado();
  const formFotos = document.getElementById("formSubirFotoObra");
  const btnComp = document.getElementById("btnToggleComparativa");
  const btnEj = document.getElementById("btnBancoElegirEjecutiva");
  const btnEnt = document.getElementById("btnBancoElegirEntrega");
  const panelComp = document.getElementById("fotoPanelComparativa");
  const compCont = document.getElementById("fotoComparativaContenido");
  const estadoSub = document.getElementById("fotoEstadoSubida");

  if (!obraActual) {
    fotosObraCache = [];
    idsAvanceObraCache = [];
    archivosSeleccionados = [];
    renderizarPreviaSeleccion();
    subtitulo.textContent = "Selecciona primero una obra en el menú superior.";
    if (tabsCont) tabsCont.innerHTML = "";
    grid.innerHTML = `<small style="color:var(--texto-suave);">Selecciona primero una obra en el menú superior para ver o cargar el banco de imágenes.</small>`;
    if (estadoSub) estadoSub.textContent = "";
    if (compCont) compCont.innerHTML = "";
    panelComp?.classList.add("oculto");
    formFotos?.classList.add("oculto");
    btnComp?.classList.add("oculto");
    btnEj?.classList.add("oculto");
    btnEnt?.classList.add("oculto");
    return;
  }

  formFotos?.classList.toggle("oculto", !puedeModificarBanco());
  btnComp?.classList.remove("oculto");
  btnEj?.classList.remove("oculto");
  btnEnt?.classList.remove("oculto");
  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  grid.innerHTML = `<small style="color:var(--texto-suave);">Cargando banco de imágenes...</small>`;

  const { data: avancesObra, error: errAv } = await supabase
    .from("avances_diarios")
    .select("id")
    .eq("obra_id", Number(obraActual.id));

  if (errAv) {
    grid.innerHTML = `<small style="color:#dc2626;">Error consultando avances: ${escaparHtml(errAv.message)}</small>`;
    return;
  }

  idsAvanceObraCache = (avancesObra || []).map((a) => a.id);
  if (!idsAvanceObraCache.length) {
    fotosObraCache = [];
    poblarSelectoresBloquesEnBanco(obraActual);
    renderizarTabsYGaleria();
    return;
  }

  const { data: fotos, error: errFotos } = await supabase
    .from("avance_adjuntos")
    .select("*")
    .in("avance_id", idsAvanceObraCache)
    .order("id", { ascending: false });

  if (errFotos) {
    grid.innerHTML = `<small style="color:#dc2626;">Error cargando fotos: ${escaparHtml(errFotos.message)}</small>`;
    return;
  }

  fotosObraCache = (fotos || []).filter((f) => esUrlSegura(f.storage_path));
  poblarSelectoresBloquesEnBanco(obraActual);
  renderizarTabsYGaleria();

  if (panelComp && !panelComp.classList.contains("oculto")) {
    renderizarComparativa();
  }
}

async function guardarFotosFormulario(e) {
  e.preventDefault();
  const { obraActual } = window.FVR_APP.obtenerEstado();
  if (!obraActual) {
    alert("Selecciona primero una obra.");
    return;
  }

  const urlsManuales = (document.getElementById("fotoUrlInput")?.value || "")
    .split(/\r?\n/)
    .map((u) => u.trim())
    .filter(Boolean);

  const etapaRaw = document.getElementById("fotoEtapaInput")?.value || "";
  if (!etapaRaw) {
    alert("Selecciona la etapa de la obra (Antes, Durante o Después).");
    document.getElementById("fotoEtapaInput")?.focus();
    return;
  }
  const etapaElegida = normalizarEtapa(etapaRaw);
  const bloqueVal = document.getElementById("fotoBloqueInput")?.value || "";
  const bloqueIdElegido = bloqueVal ? Number(bloqueVal) : null;
  const categoriaElegida = document.getElementById("fotoCategoriaInput")?.value || "General";
  const leyendaBase = document.getElementById("fotoLeyendaInput")?.value.trim() || "Evidencia de obra";
  const estado = document.getElementById("fotoEstadoSubida");
  const btnGuardar = document.getElementById("btnGuardarFoto");
  const auth = obtenerAuth();

  const totalItems = archivosSeleccionados.length + urlsManuales.length;
  if (!totalItems) {
    alert("Selecciona al menos una fotografía o pega un enlace válido.");
    return;
  }

  if (btnGuardar) btnGuardar.disabled = true;

  try {
    const avanceId = await obtenerOCrearAvanceAncla(obraActual);
    const registrosAInsertar = [];
    let contador = 0;

    for (let i = 0; i < archivosSeleccionados.length; i++) {
      contador++;
      if (estado) {
        estado.textContent = `Procesando y subiendo foto ${contador} de ${totalItems}...`;
      }
      const item = archivosSeleccionados[i];
      const blobComprimido = await comprimirImagen(item.file);
      const rutaArchivo = `obra_${obraActual.id}/${etapaElegida}/${Date.now()}_${i}_${crypto.randomUUID().slice(0, 8)}.jpg`;

      const { error: errUp } = await supabase.storage
        .from(BUCKET_FOTOS)
        .upload(rutaArchivo, blobComprimido, {
          contentType: "image/jpeg",
          upsert: false
        });

      if (errUp) throw new Error(`Error subiendo "${item.file.name}": ${errUp.message}`);

      const { data: pubData } = supabase.storage.from(BUCKET_FOTOS).getPublicUrl(rutaArchivo);
      const urlFinal = pubData?.publicUrl || "";

      if (esUrlSegura(urlFinal)) {
        const descInd = (item.descripcion || "").trim();
        const etiqueta = descInd || (totalItems > 1 ? `${leyendaBase} (${contador}/${totalItems})` : leyendaBase);
        registrosAInsertar.push({
          avance_id: avanceId,
          nombre: etiqueta,
          tipo: "imagen",
          storage_path: urlFinal,
          etapa: etapaElegida,
          bloque_id: bloqueIdElegido,
          categoria_foto: categoriaElegida,
          subido_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo || "Usuario FVR",
          subido_por_rol: auth.rolEfectivo || "SISTEMA",
          mostrar_en_ficha: true,
          es_principal: false
        });
      }
    }

    for (const url of urlsManuales) {
      contador++;
      if (!esUrlSegura(url)) {
        throw new Error(`Enlace inválido: ${url}. Debe comenzar por http:// o https://`);
      }
      const etiqueta = totalItems > 1 ? `${leyendaBase} (${contador}/${totalItems})` : leyendaBase;
      registrosAInsertar.push({
        avance_id: avanceId,
        nombre: etiqueta,
        tipo: "imagen",
        storage_path: url,
        etapa: etapaElegida,
        bloque_id: bloqueIdElegido,
        categoria_foto: categoriaElegida,
        subido_por_nombre: auth.perfil?.nombre_completo || auth.rolEfectivo || "Usuario FVR",
        subido_por_rol: auth.rolEfectivo || "SISTEMA",
        mostrar_en_ficha: true,
        es_principal: false
      });
    }

    if (estado) estado.textContent = "Guardando en el Banco de Imágenes...";

    const { error: errAdj } = await supabase.from("avance_adjuntos").insert(registrosAInsertar);
    if (errAdj) throw new Error("Error guardando fotos: " + errAdj.message);

    const nomBlq = nombreBloqueEnObra(obraActual, bloqueIdElegido);
    await registrarLogBanco(
      obraActual.id,
      "Banco de Imágenes",
      "CREACION",
      `Subió ${registrosAInsertar.length} foto(s) al banco [${ETAPAS_INFO[etapaElegida].etiqueta} · ${nomBlq}]: "${leyendaBase}".`
    );

    archivosSeleccionados = [];
    renderizarPreviaSeleccion();
    document.getElementById("fotoEtapaInput").value = "";
    document.getElementById("fotoLeyendaInput").value = "";
    document.getElementById("fotoUrlInput").value = "";
    if (estado) {
      estado.textContent = `Se guardaron ${registrosAInsertar.length} foto(s) en ${ETAPAS_INFO[etapaElegida].etiqueta} (${nomBlq}).`;
    }

    await cargarFotosObraActual();
    await window.FVR_APP.recargarDatos();
  } catch (err) {
    alert(err.message || "Ocurrió un error al guardar las fotografías.");
    if (estado) estado.textContent = "";
  } finally {
    if (btnGuardar) btnGuardar.disabled = false;
  }
}

window.FVR_BANCO_FOTOS = {
  obtenerConfigFicha,
  obtenerFotosBancoDeObra,
  guardarConfigFicha,
  abrirSelectorParaFicha,
  limpiarCache: () => configFichaCache.clear()
};

inyectarEstilosAdaptables();
crearVisorAmpliado();
crearInterfazFotos();

window.addEventListener("fvr:obra-seleccionada", () => {
  filtroBloqueActivo = "TODOS";
  filtroEtapaActivo = "todas";
  filtroBusquedaTexto = "";
  const inpBusq = document.getElementById("fotoFiltroTexto");
  if (inpBusq) inpBusq.value = "";
  const seccion = document.getElementById("panelGestionFotos");
  if (seccion && !seccion.classList.contains("oculto")) {
    cargarFotosObraActual();
  }
});

window.addEventListener("fvr:datos-cargados", () => {
  configFichaCache.clear();
});
