// mod-fotos.js — Módulo 4: Evidencias Fotográficas (Llenado Completo en Ficha + Visor Normal con Descarga)
import { supabase } from "./supabase-api.js";

const BUCKET_FOTOS = "evidencias-fvr";
let archivosSeleccionados = [];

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
    const img = e.target.closest("#ejFotoPrincipal, #ejGaleria img, #fotoGridListado img");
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
            <h3 style="margin:0;">Evidencias Fotográficas de la Obra</h3>
            <small id="fotoSubtituloObra" style="color:var(--texto-suave);">Selecciona una obra arriba</small>
          </div>
          <button type="button" id="btnCerrarFotos" class="secundario">Cerrar</button>
        </div>

        <form id="formSubirFotoObra" style="margin-top:14px; padding:12px; border:1px solid var(--borde); border-radius:8px;">
          <div class="grid-2">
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
              <label for="fotoLeyendaInput">Descripción / Frente de Trabajo para las Fotos *</label>
              <input id="fotoLeyendaInput" type="text" required placeholder="Ej. Impermeabilización de techo Torre 1 - Avance de obra" style="width:100%;" />
            </div>
          </div>

          <div id="fotoPreviaSeleccion"></div>

          <div style="margin-top:12px; display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarFoto" style="background:#e11d48;">Subir y Vincular Fotos</button>
            <button type="button" id="btnLimpiarSeleccionFotos" class="secundario">Limpiar Selección</button>
            <small id="fotoEstadoSubida" style="color:var(--texto-suave); font-weight:600;"></small>
          </div>
        </form>

        <div style="margin-top:16px;">
          <strong style="display:block; margin-bottom:8px;">Galería Cargada en esta Obra (haz clic sobre cualquier foto para verla en tamaño original o descargarla)</strong>
          <div id="fotoGridListado" class="grid-2"></div>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarFotos").addEventListener("click", () => {
      sec.classList.add("oculto");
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

async function cargarFotosObraActual() {
  const subtitulo = document.getElementById("fotoSubtituloObra");
  const grid = document.getElementById("fotoGridListado");
  if (!subtitulo || !grid || !window.FVR_APP) return;

  const { obraActual } = window.FVR_APP.obtenerEstado();
  if (!obraActual) {
    subtitulo.textContent = "No hay ninguna obra seleccionada";
    grid.innerHTML = `<small style="color:var(--texto-suave);">Selecciona primero una obra en el menú superior.</small>`;
    return;
  }

  subtitulo.textContent = `Obra seleccionada: ${obraActual.codigo} — ${obraActual.nombre}`;
  grid.innerHTML = `<small style="color:var(--texto-suave);">Cargando galería fotográfica...</small>`;

  const { data: avancesObra, error: errAv } = await supabase
    .from("avances_diarios")
    .select("id")
    .eq("obra_id", Number(obraActual.id));

  if (errAv) {
    grid.innerHTML = `<small style="color:#dc2626;">Error consultando avances: ${escaparHtml(errAv.message)}</small>`;
    return;
  }

  const idsAvance = (avancesObra || []).map((a) => a.id);
  if (!idsAvance.length) {
    grid.innerHTML = `<small style="color:var(--texto-suave);">Esta obra aún no tiene fotografías cargadas. Usa el formulario de arriba para subir varias a la vez.</small>`;
    return;
  }

  const { data: fotos, error: errFotos } = await supabase
    .from("avance_adjuntos")
    .select("*")
    .in("avance_id", idsAvance)
    .order("id", { ascending: false });

  if (errFotos) {
    grid.innerHTML = `<small style="color:#dc2626;">Error cargando fotos: ${escaparHtml(errFotos.message)}</small>`;
    return;
  }

  const lista = (fotos || []).filter((f) => esUrlSegura(f.storage_path));
  if (!lista.length) {
    grid.innerHTML = `<small style="color:var(--texto-suave);">Esta obra aún no tiene fotografías cargadas. Usa el formulario de arriba para subir varias a la vez.</small>`;
    return;
  }

  grid.innerHTML = lista
    .map((f, idx) => {
      const esPrincipal = idx === 0;
      return `
        <div class="kpi-box" style="display:flex; flex-direction:column; gap:8px; ${esPrincipal ? "border:2px solid #e11d48;" : ""}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <span class="badge ${esPrincipal ? "badge-ROJO" : "badge-NEUTRO"}">${esPrincipal ? "FOTO PRINCIPAL" : `EVIDENCIA #${idx + 1}`}</span>
            <div style="display:flex; gap:6px;">
              ${!esPrincipal ? `<button type="button" class="secundario btn-principal-foto" data-id="${escaparHtml(f.id)}" data-avance="${escaparHtml(f.avance_id)}" data-url="${escaparHtml(f.storage_path)}" data-nombre="${escaparHtml(f.nombre || "Evidencia")}" style="padding:3px 7px; font-size:0.76rem;">Poner Principal</button>` : ""}
              <button type="button" class="secundario btn-borrar-foto" data-id="${escaparHtml(f.id)}" style="padding:3px 7px; font-size:0.76rem; color:#dc2626;">Eliminar</button>
            </div>
          </div>
          <img src="${escaparHtml(f.storage_path)}" alt="${escaparHtml(f.nombre || "Evidencia")}" style="width:100%; height:180px; object-fit:fill; border-radius:6px; cursor:zoom-in;" />
          <div style="font-size:0.86rem;"><strong>${escaparHtml(f.nombre || "Evidencia de obra")}</strong></div>
        </div>
      `;
    })
    .join("");

  grid.querySelectorAll(".btn-principal-foto").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const oldId = Number(btn.getAttribute("data-id"));
      const avanceId = Number(btn.getAttribute("data-avance"));
      const url = btn.getAttribute("data-url");
      const nombre = btn.getAttribute("data-nombre");

      const { error: errIns } = await supabase
        .from("avance_adjuntos")
        .insert([{ avance_id: avanceId, nombre, tipo: "imagen", storage_path: url }]);
      if (errIns) {
        alert("No se pudo actualizar la foto principal: " + errIns.message);
        return;
      }
      await supabase.from("avance_adjuntos").delete().eq("id", oldId);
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
      const rutaArchivo = `obra_${obraActual.id}/${Date.now()}_${i}_${crypto.randomUUID().slice(0, 8)}.jpg`;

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
          storage_path: urlFinal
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
        storage_path: url
      });
    }

    if (estado) estado.textContent = "Vinculando fotografías a la ficha...";

    const { error: errAdj } = await supabase
      .from("avance_adjuntos")
      .insert(registrosAInsertar);

    if (errAdj) throw new Error("Error vinculando fotos a la ficha: " + errAdj.message);

    archivosSeleccionados = [];
    renderizarPreviaSeleccion();
    e.target.reset();
    if (estado) estado.textContent = `Se subieron y vincularon ${registrosAInsertar.length} foto(s) correctamente.`;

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
