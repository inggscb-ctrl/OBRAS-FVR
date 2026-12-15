// mod-fotos.js — Módulo 4: Repositorio Fotográfico por Etapas (Antes / Durante / Después) + Curaduría para Ficha
import { supabase } from "./supabase-api.js";

const BUCKET_FOTOS = "evidencias-fvr";

const ETAPAS_INFO = {
  antes: { etiqueta: "ANTES", color: "#b45309", fondo: "#fef3c7" },
  durante: { etiqueta: "DURANTE", color: "#1d4ed8", fondo: "#dbeafe" },
  despues: { etiqueta: "DESPUÉS", color: "#15803d", fondo: "#dcfce7" }
};

let archivosSeleccionados = [];
let fotosObraCache = [];
let idsAvanceObraCache = [];
let filtroEtapaActivo = "todas";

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

function inyectarEstilosAdaptables() {
  if (document.getElementById("estilosAdaptablesFotosFVR")) return;
  const style = document.createElement("style");
  style.id = "estilosAdaptablesFotosFVR";
  style.textContent = `
    .foto-principal-img {
      width: 100% !important;
      height: 215px !important;
      max-height: 215px !important;
      object-fit: fill !important;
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
      object-fit: fill !important;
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
      margin: 12px 0;
    }

    .tab-foto-btn {
      padding: 6px 12px;
      border-radius: 20px;
      border: 1px solid var(--borde, #cbd5e1);
      background: #f8fafc;
      color: #0f172a;
      font-size: 0.84rem;
      font-weight: 600;
      cursor: pointer;
    }

    .tab-foto-btn.activa {
      background: #0f2c59;
      color: #ffffff;
      border-color: #0f2c59;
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

function comprimirImagen(archivo, maxLado = 1280, calidad = 0.82) {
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

function renderizarPreviaSeleccion() {
  const cont = document.getElementById("fotoPreviaSeleccion");
  if (!cont) return;

  if (!archivosSeleccionados.length) {
    cont.innerHTML = "";
    return;
  }

  cont.innerHTML = `
    <div style="margin-top:10px; font-size:0.85rem; font-weight:700;">
      Fotos listas para subir (${archivosSeleccionados.length}):
    </div>
    <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:8px; margin-top:6px;">
      ${archivosSeleccionados
        .map((f, idx) => {
          const urlTemp = URL.createObjectURL(f);
          return `
            <div class="kpi-box" style="padding:6px; position:relative; display:flex; flex-direction:column; gap:4px;">
              <button type="button" class="secundario btn-quitar-previa" data-idx="${idx}" style="position:absolute; top:4px; right:4px; padding:2px 6px; font-size:0.75rem; color:#dc2626;">✕</button>
              <img src="${urlTemp}" alt="${escaparHtml(f.name)}" style="width:100%; height:95px; object-fit:contain; background:#f8fafc; border-radius:4px;" />
              <small style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escaparHtml(f.name)}">${escaparHtml(f.name)}</small>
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
            <h3 style="margin:0;">Repositorio Fotográfico por Etapas (Antes / Durante / Después)</h3>
            <small id="fotoSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="btnToggleComparativa" style="background:#0f2c59;">Comparar Antes vs. Después</button>
            <button type="button" id="btnCerrarFotos" class="secundario">Cerrar</button>
          </div>
        </div>

        <div id="fotoPanelComparativa" class="oculto" style="margin-top:14px; padding:12px; border:2px solid #0f2c59; border-radius:8px; background:#f8fafc;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
            <strong>Comparativa Visual: Antes vs. Después</strong>
            <button type="button" id="btnCerrarComparativa" class="secundario" style="padding:3px 8px; font-size:0.8rem;">Ocultar Comparativa</button>
          </div>
          <div id="fotoComparativaContenido" class="grid-2"></div>
        </div>

        <form id="formSubirFotoObra" style="margin-top:14px; padding:12px; border:1px solid var(--borde); border-radius:8px;">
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
            <div style="display:flex; align-items:center; gap:8px; padding-top:20px;">
              <input id="fotoMostrarFichaInput" type="checkbox" checked style="width:18px; height:18px; cursor:pointer;" />
              <label for="fotoMostrarFichaInput" style="margin:0; cursor:pointer; font-weight:600;">
                Mostrar estas fotos en la Ficha Ejecutiva
              </label>
            </div>
            <div>
              <label for="fotoArchivoInput">Seleccionar Una o Varias Fotos *</label>
              <input id="fotoArchivoInput" type="file" accept="image/*" multiple style="width:100%;" />
              <small style="color:var(--texto-suave);">Puedes marcar varias fotos a la vez desde tu galería o carpeta.</small>
            </div>
            <div>
              <label for="fotoUrlInput">O Pegar Enlaces Directos (uno por línea, opcional)</label>
              <textarea id="fotoUrlInput" rows="2" placeholder="https://..." style="width:100%;"></textarea>
            </div>
            <div style="grid-column: 1 / -1;">
              <label for="fotoLeyendaInput">Descripción / Frente de Trabajo *</label>
              <input id="fotoLeyendaInput" type="text" required placeholder="Ej. Fachada Torre 1 - Estado inicial antes de intervención" style="width:100%;" />
            </div>
          </div>

          <div id="fotoPreviaSeleccion"></div>

          <div style="margin-top:12px; display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarFoto" style="background:#e11d48;">Subir al Repositorio</button>
            <button type="button" id="btnLimpiarSeleccionFotos" class="secundario">Limpiar Selección</button>
            <small id="fotoEstadoSubida" style="color:var(--texto-suave); font-weight:600;"></small>
          </div>
        </form>

        <div style="margin-top:16px;">
          <strong style="display:block;">Archivo Fotográfico de la Obra</strong>
          <small style="color:var(--texto-suave);">Elige qué fotos se muestran en la Ficha Ejecutiva y cuál va como Foto Principal. Haz clic en cualquier imagen para verla normal o descargarla.</small>
          <div id="fotoTabsEtapas" class="tabs-fotos-fvr"></div>
          <div id="fotoGridListado" class="grid-2"></div>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarFotos").addEventListener("click", () => {
      sec.classList.add("oculto");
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
      const nuevos = Array.from(e.target.files || []);
      archivosSeleccionados = [...archivosSeleccionados, ...nuevos];
      e.target.value = "";
      renderizarPreviaSeleccion();
    });

    document.getElementById("btnLimpiarSeleccionFotos").addEventListener("click", () => {
      archivosSeleccionados = [];
      document.getElementById("fotoArchivoInput").value = "";
      renderizarPreviaSeleccion();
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

  const total = fotosObraCache.length;
  const cAntes = fotosObraCache.filter((f) => normalizarEtapa(f.etapa) === "antes").length;
  const cDurante = fotosObraCache.filter((f) => normalizarEtapa(f.etapa) === "durante").length;
  const cDespues = fotosObraCache.filter((f) => normalizarEtapa(f.etapa) === "despues").length;
  const cFicha = fotosObraCache.filter((f) => f.mostrar_en_ficha !== false).length;

  const tabs = [
    { id: "todas", label: `Todas (${total})` },
    { id: "antes", label: `Antes (${cAntes})` },
    { id: "durante", label: `Durante (${cDurante})` },
    { id: "despues", label: `Después (${cDespues})` },
    { id: "ficha", label: `En Ficha Ejecutiva (${cFicha})` }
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

  const filtradas = fotosObraCache.filter((f) => {
    if (filtroEtapaActivo === "todas") return true;
    if (filtroEtapaActivo === "ficha") return f.mostrar_en_ficha !== false;
    return normalizarEtapa(f.etapa) === filtroEtapaActivo;
  });

  if (!filtradas.length) {
    grid.innerHTML = `<small style="color:var(--texto-suave);">No hay fotografías en esta pestaña todavía.</small>`;
    return;
  }

  const fotosEnFicha = fotosObraCache.filter((f) => f.mostrar_en_ficha !== false);
  const principalExplicita = fotosEnFicha.find((f) => Boolean(f.es_principal));
  const idPrincipalActual = principalExplicita ? Number(principalExplicita.id) : (fotosEnFicha[0] ? Number(fotosEnFicha[0].id) : null);

  grid.innerHTML = filtradas
    .map((f) => {
      const etapa = normalizarEtapa(f.etapa);
      const infoEtapa = ETAPAS_INFO[etapa];
      const enFicha = f.mostrar_en_ficha !== false;
      const esPrincipal = enFicha && Number(f.id) === idPrincipalActual;

      return `
        <div class="kpi-box" style="display:flex; flex-direction:column; gap:8px; ${esPrincipal ? "border:2px solid #e11d48;" : (!enFicha ? "opacity:0.86; border-style:dashed;" : "")}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
              <span class="badge" style="background:${infoEtapa.fondo}; color:${infoEtapa.color}; font-weight:700;">${infoEtapa.etiqueta}</span>
              ${esPrincipal ? `<span class="badge badge-ROJO">FACHADA (PRINCIPAL)</span>` : ""}
              ${!enFicha ? `<span class="badge badge-NEUTRO">SOLO ARCHIVO</span>` : ""}
            </div>
            <button type="button" class="secundario btn-borrar-foto" data-id="${escaparHtml(f.id)}" style="padding:3px 7px; font-size:0.76rem; color:#dc2626;">Eliminar</button>
          </div>

          <img src="${escaparHtml(f.storage_path)}" alt="${escaparHtml(f.nombre || "Evidencia")}" style="width:100%; height:180px; object-fit:contain; border-radius:6px; background:#f8fafc; cursor:zoom-in;" />

          <div style="font-size:0.86rem;"><strong>${escaparHtml(f.nombre || "Evidencia de obra")}</strong></div>

          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; padding-top:6px; border-top:1px solid var(--borde);">
            <select class="sel-etapa-foto" data-id="${escaparHtml(f.id)}" style="padding:3px 6px; font-size:0.78rem;">
              <option value="antes" ${etapa === "antes" ? "selected" : ""}>Etapa: Antes</option>
              <option value="durante" ${etapa === "durante" ? "selected" : ""}>Etapa: Durante</option>
              <option value="despues" ${etapa === "despues" ? "selected" : ""}>Etapa: Después</option>
            </select>

            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn-toggle-ficha-foto" data-id="${escaparHtml(f.id)}" data-actual="${enFicha ? "1" : "0"}" style="padding:4px 8px; font-size:0.76rem; background:${enFicha ? "#16a34a" : "#64748b"};">
                ${enFicha ? "En Ficha: SÍ" : "En Ficha: NO"}
              </button>
              ${!esPrincipal ? `<button type="button" class="secundario btn-principal-foto" data-id="${escaparHtml(f.id)}" style="padding:4px 8px; font-size:0.76rem;">Fijar como Fachada</button>` : ""}
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  grid.querySelectorAll(".sel-etapa-foto").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const id = Number(sel.getAttribute("data-id"));
      const nuevaEtapa = sel.value;
      const { error } = await supabase
        .from("avance_adjuntos")
        .update({ etapa: nuevaEtapa })
        .eq("id", id);
      if (error) {
        alert("No se pudo cambiar la etapa: " + error.message);
        return;
      }
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });

  grid.querySelectorAll(".btn-toggle-ficha-foto").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      const estaEnFicha = btn.getAttribute("data-actual") === "1";
      const nuevoEstado = !estaEnFicha;

      const cambios = { mostrar_en_ficha: nuevoEstado };
      if (!nuevoEstado) cambios.es_principal = false;

      const { error } = await supabase
        .from("avance_adjuntos")
        .update(cambios)
        .eq("id", id);
      if (error) {
        alert("No se pudo actualizar la visibilidad en ficha: " + error.message);
        return;
      }
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });

  grid.querySelectorAll(".btn-principal-foto").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (idsAvanceObraCache.length) {
        await supabase
          .from("avance_adjuntos")
          .update({ es_principal: false })
          .in("avance_id", idsAvanceObraCache);
      }

      const { error } = await supabase
        .from("avance_adjuntos")
        .update({ es_principal: true, mostrar_en_ficha: true })
        .eq("id", id);

      if (error) {
        alert("No se pudo establecer como foto principal: " + error.message);
        return;
      }
      await cargarFotosObraActual();
      await window.FVR_APP.recargarDatos();
    });
  });

  grid.querySelectorAll(".btn-borrar-foto").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-id"));
      if (!confirm("¿Seguro que deseas eliminar esta fotografía de la obra?")) return;
      const { error: errDel } = await supabase
        .from("avance_adjuntos")
        .delete()
        .eq("id", id);
      if (errDel) {
        alert("No se pudo eliminar: " + errDel.message);
        return;
      }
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
    grid.innerHTML = `<small style="color:var(--texto-suave);">Selecciona primero una obra en el menú superior para ver o cargar evidencias fotográficas.</small>`;
    if (estadoSub) estadoSub.textContent = "";
    if (compCont) compCont.innerHTML = "";
    panelComp?.classList.add("oculto");
    formFotos?.classList.add("oculto");
    btnComp?.classList.add("oculto");
    return;
  }

  formFotos?.classList.remove("oculto");
  btnComp?.classList.remove("oculto");
  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  grid.innerHTML = `<small style="color:var(--texto-suave);">Cargando repositorio fotográfico...</small>`;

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
  renderizarTabsYGaleria();

  const panelComp = document.getElementById("fotoPanelComparativa");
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
  const mostrarEnFicha = Boolean(document.getElementById("fotoMostrarFichaInput")?.checked);
  const leyendaBase = document.getElementById("fotoLeyendaInput")?.value.trim() || "Evidencia de obra";
  const estado = document.getElementById("fotoEstadoSubida");
  const btnGuardar = document.getElementById("btnGuardarFoto");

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
      const archivo = archivosSeleccionados[i];
      const blobComprimido = await comprimirImagen(archivo);
      const rutaArchivo = `obra_${obraActual.id}/${etapaElegida}/${Date.now()}_${i}_${crypto.randomUUID().slice(0, 8)}.jpg`;

      const { error: errUp } = await supabase.storage
        .from(BUCKET_FOTOS)
        .upload(rutaArchivo, blobComprimido, {
          contentType: "image/jpeg",
          upsert: false
        });

      if (errUp) throw new Error(`Error subiendo "${archivo.name}": ${errUp.message}`);

      const { data: pubData } = supabase.storage.from(BUCKET_FOTOS).getPublicUrl(rutaArchivo);
      const urlFinal = pubData?.publicUrl || "";

      if (esUrlSegura(urlFinal)) {
        const etiqueta = totalItems > 1 ? `${leyendaBase} (${contador}/${totalItems})` : leyendaBase;
        registrosAInsertar.push({
          avance_id: avanceId,
          nombre: etiqueta,
          tipo: "imagen",
          storage_path: urlFinal,
          etapa: etapaElegida,
          mostrar_en_ficha: mostrarEnFicha,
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
        mostrar_en_ficha: mostrarEnFicha,
        es_principal: false
      });
    }

    if (estado) estado.textContent = "Guardando en el repositorio de la obra...";

    const { error: errAdj } = await supabase
      .from("avance_adjuntos")
      .insert(registrosAInsertar);

    if (errAdj) throw new Error("Error guardando fotos: " + errAdj.message);

    archivosSeleccionados = [];
    renderizarPreviaSeleccion();
    document.getElementById("fotoEtapaInput").value = "";
    document.getElementById("fotoLeyendaInput").value = "";
    document.getElementById("fotoUrlInput").value = "";
    if (estado) {
      estado.textContent = `Se guardaron ${registrosAInsertar.length} foto(s) en la etapa ${ETAPAS_INFO[etapaElegida].etiqueta}.`;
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

inyectarEstilosAdaptables();
crearVisorAmpliado();
crearInterfazFotos();

window.addEventListener("fvr:obra-seleccionada", () => {
  const seccion = document.getElementById("panelGestionFotos");
  if (seccion && !seccion.classList.contains("oculto")) {
    cargarFotosObraActual();
  }
});
