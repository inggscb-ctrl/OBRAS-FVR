// mod-fotos.js — Módulo 4: Evidencias Fotográficas de Obra
import { supabase } from "./supabase-api.js";

const BUCKET_FOTOS = "evidencias-fvr";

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
      img.onerror = () => reject(new Error("El archivo seleccionado no es una imagen válida."));
      img.src = ev.target.result;
    };
    lector.onerror = () => reject(new Error("No se pudo leer el archivo seleccionado."));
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
              <label for="fotoArchivoInput">Tomar Foto o Seleccionar Archivo</label>
              <input id="fotoArchivoInput" type="file" accept="image/*" capture="environment" style="width:100%;" />
              <small style="color:var(--texto-suave);">Optimización automática para subida rápida desde celular o PC.</small>
            </div>
            <div>
              <label for="fotoUrlInput">O Pegar Enlace Directo de Foto (opcional)</label>
              <input id="fotoUrlInput" type="url" placeholder="https://..." style="width:100%;" />
              <small style="color:var(--texto-suave);">Úsalo solo si no subiste un archivo arriba.</small>
            </div>
            <div style="grid-column: 1 / -1;">
              <label for="fotoLeyendaInput">Descripción / Frente de Trabajo de la Foto *</label>
              <input id="fotoLeyendaInput" type="text" required placeholder="Ej. Impermeabilización de techo Torre 1 - Fase culminada" style="width:100%;" />
            </div>
          </div>

          <div style="margin-top:10px; display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
            <button type="submit" id="btnGuardarFoto" style="background:#e11d48;">Subir y Vincular Foto</button>
            <small id="fotoEstadoSubida" style="color:var(--texto-suave);"></small>
          </div>
        </form>

        <div style="margin-top:16px;">
          <strong style="display:block; margin-bottom:8px;">Galería Cargada en esta Obra (la primera foto aparece como Principal en la Ficha Ejecutiva)</strong>
          <div id="fotoGridListado" class="grid-2"></div>
        </div>
      </div>
    `;
    contenedor.appendChild(sec);

    document.getElementById("btnCerrarFotos").addEventListener("click", () => {
      sec.classList.add("oculto");
    });

    document.getElementById("formSubirFotoObra").addEventListener("submit", guardarFotoFormulario);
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
    grid.innerHTML = `<small style="color:var(--texto-suave);">Esta obra aún no tiene fotografías cargadas. Usa el formulario de arriba para subir la primera.</small>`;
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
    grid.innerHTML = `<small style="color:var(--texto-suave);">Esta obra aún no tiene fotografías cargadas. Usa el formulario de arriba para subir la primera.</small>`;
    return;
  }

  grid.innerHTML = lista
    .map((f, idx) => {
      const esPrincipal = idx === 0;
      return `
        <div class="kpi-box" style="display:flex; flex-direction:column; gap:8px; ${esPrincipal ? "border:2px solid #e11d48;" : ""}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <span class="badge ${esPrincipal ? "badge-ROJO" : "badge-NEUTRO"}">${esPrincipal ? "FOTO PRINCIPAL" : `EVIDENCIA #${idx + 1}`}</span>
            <div style="display:flex; gap:6px;">
              ${!esPrincipal ? `<button type="button" class="secundario btn-principal-foto" data-id="${escaparHtml(f.id)}" data-avance="${escaparHtml(f.avance_id)}" data-url="${escaparHtml(f.storage_path)}" data-nombre="${escaparHtml(f.nombre || "Evidencia")}" style="padding:3px 7px; font-size:0.76rem;">Poner Principal</button>` : ""}
              <button type="button" class="secundario btn-borrar-foto" data-id="${escaparHtml(f.id)}" style="padding:3px 7px; font-size:0.76rem; color:#dc2626;">Eliminar</button>
            </div>
          </div>
          <img src="${escaparHtml(f.storage_path)}" alt="${escaparHtml(f.nombre || "Evidencia")}" style="width:100%; height:180px; object-fit:cover; border-radius:6px; background:#0f172a;" />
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

async function guardarFotoFormulario(e) {
  e.preventDefault();
  const { obraActual } = window.FVR_APP.obtenerEstado();
  if (!obraActual) {
    alert("Selecciona primero una obra.");
    return;
  }

  const archivo = document.getElementById("fotoArchivoInput")?.files?.[0] || null;
  const urlManual = document.getElementById("fotoUrlInput")?.value.trim() || "";
  const leyenda = document.getElementById("fotoLeyendaInput")?.value.trim() || "Evidencia de obra";
  const estado = document.getElementById("fotoEstadoSubida");
  const btnGuardar = document.getElementById("btnGuardarFoto");

  if (!archivo && !urlManual) {
    alert("Selecciona una fotografía o pega un enlace válido.");
    return;
  }

  if (btnGuardar) btnGuardar.disabled = true;
  if (estado) estado.textContent = "Procesando y subiendo imagen...";

  try {
    let urlFinal = urlManual;

    if (archivo) {
      const blobComprimido = await comprimirImagen(archivo);
      const rutaArchivo = `obra_${obraActual.id}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.jpg`;

      const { error: errUp } = await supabase.storage
        .from(BUCKET_FOTOS)
        .upload(rutaArchivo, blobComprimido, {
          contentType: "image/jpeg",
          upsert: false
        });

      if (errUp) throw new Error("Error subiendo archivo: " + errUp.message);

      const { data: pubData } = supabase.storage.from(BUCKET_FOTOS).getPublicUrl(rutaArchivo);
      urlFinal = pubData?.publicUrl || "";
    }

    if (!esUrlSegura(urlFinal)) {
      throw new Error("La URL de la imagen debe comenzar por http:// o https://");
    }

    const avanceId = await obtenerOCrearAvanceAncla(obraActual);

    const { error: errAdj } = await supabase
      .from("avance_adjuntos")
      .insert([
        {
          avance_id: avanceId,
          nombre: leyenda,
          tipo: "imagen",
          storage_path: urlFinal
        }
      ]);

    if (errAdj) throw new Error("Error vinculando foto a la ficha: " + errAdj.message);

    if (estado) estado.textContent = "Fotografía guardada y vinculada.";
    e.target.reset();
    await cargarFotosObraActual();
    await window.FVR_APP.recargarDatos();
  } catch (err) {
    alert(err.message || "Ocurrió un error al guardar la foto.");
    if (estado) estado.textContent = "";
  } finally {
    if (btnGuardar) btnGuardar.disabled = false;
  }
}

crearInterfazFotos();
window.addEventListener("fvr:obra-seleccionada", () => {
  const seccion = document.getElementById("panelGestionFotos");
  if (seccion && !seccion.classList.contains("oculto")) {
    cargarFotosObraActual();
  }
});
