// supabase-api.js — Conexión Supabase FVR (Catálogo Supervisores, Tipos/Usos de Obra, Certificados, Sin "Autoridad Única")
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { mapObraReal } from "./mapper.js";

const SUPABASE_URL = "https://mqryfxwjdagifgblrdgl.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_uW7lAiMWS2q78QYNrjJmFw_COcHMJES";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const CACHE_KEY = "fvr_pwa_real_v1";
const CATALOGOS_CACHE_KEY = "fvr_pwa_catalogos_v3";
const COLA_AVANCES_KEY = "fvr_pwa_cola_avances_v1";
const COLA_OBRAS_KEY = "fvr_pwa_cola_obras_v1";
const COLA_CONTRATISTAS_KEY = "fvr_pwa_cola_contratistas_v1";
const COLA_INSPECTORAS_KEY = "fvr_pwa_cola_inspectoras_v1";
const COLA_SUPERVISORES_KEY = "fvr_pwa_cola_supervisores_v1";
const ESTILOS_KEY = "fvr_pwa_estilos_v1";
const TEMA_UI_PREF_KEY = "fvr_pwa_tema_ui_v2";

export const ESTILOS_DEFECTO = {
  tituloInstitucional: "FUNDACIÓN VENEZUELA RENACE",
  lema: "Seguimiento y control de obras con trazabilidad en tiempo real",
  colorPrimario: "#0f2c59",
  colorAcento: "#d4a017",
  tema: "oscuro",
  secciones: {
    componentes: true,
    fotos: true,
    impacto: true,
    bloques: true
  }
};

function limpiarTituloInstitucional(titulo) {
  const txt = String(titulo || "").trim();
  if (!txt || /autoridad\s+[uú]nica/i.test(txt)) {
    return ESTILOS_DEFECTO.tituloInstitucional;
  }
  return txt;
}

export function obtenerEstilos() {
  try {
    const saved = JSON.parse(localStorage.getItem(ESTILOS_KEY) || "null");
    const temaPref = localStorage.getItem(TEMA_UI_PREF_KEY);
    const temaResuelto = temaPref === "claro" || temaPref === "oscuro" ? temaPref : ESTILOS_DEFECTO.tema;
    const combinado = {
      ...ESTILOS_DEFECTO,
      ...(saved || {}),
      tema: temaResuelto,
      tituloInstitucional: ESTILOS_DEFECTO.tituloInstitucional,
      colorPrimario: ESTILOS_DEFECTO.colorPrimario,
      colorAcento: ESTILOS_DEFECTO.colorAcento,
      secciones: { ...ESTILOS_DEFECTO.secciones, ...(saved?.secciones || {}) }
    };
    if (saved && /autoridad\s+[uú]nica/i.test(String(saved.tituloInstitucional || ""))) {
      localStorage.setItem(ESTILOS_KEY, JSON.stringify(combinado));
    }
    return combinado;
  } catch {
    return ESTILOS_DEFECTO;
  }
}

export function guardarEstilos(estilos) {
  const temaVal = estilos?.tema === "claro" ? "claro" : "oscuro";
  const limpio = {
    ...estilos,
    tema: temaVal,
    tituloInstitucional: limpiarTituloInstitucional(estilos?.tituloInstitucional)
  };
  try {
    localStorage.setItem(TEMA_UI_PREF_KEY, temaVal);
    localStorage.setItem(ESTILOS_KEY, JSON.stringify(limpio));
  } catch {
    // ignorar error de almacenamiento
  }
}

function indexarPorId(lista = [], campo = "id") {
  return lista.reduce((acc, item) => {
    if (item[campo] !== null && item[campo] !== undefined) {
      acc[String(item[campo])] = item;
    }
    return acc;
  }, {});
}

function agruparPor(lista = [], campo) {
  return lista.reduce((acc, item) => {
    const k = String(item[campo] ?? "").trim();
    if (!k) return acc;
    (acc[k] = acc[k] || []).push(item);
    return acc;
  }, {});
}

function limpiarIdRelacional(val) {
  if (!val) return null;
  const str = String(val).trim();
  if (!str || str.startsWith("tmp-")) return null;
  const num = Number(str);
  return Number.isNaN(num) ? null : num;
}

function limpiarUuid(val) {
  if (!val) return null;
  const str = String(val).trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str) ? str : null;
}

function limpiarCoord(val) {
  if (val === "" || val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function calcularEmisorEtiqueta(colorRaw, certificadoRaw) {
  const c = String(colorRaw || "").toUpperCase().trim();
  if (c === "BLANCA") return "Fundación Venezuela Renace";
  if (["ROJO", "AMARILLO", "VERDE"].includes(c)) return "Comisión Presidencial de Habitabilidad";
  if (String(certificadoRaw || "").trim()) return "Comisión Presidencial de Habitabilidad";
  return null;
}

const ORDEN_ETIQUETAS_API = ["NEGRO", "ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS"];

export const PREFIJOS_SUPERVISOR = ["ING.", "ARQ.", "TSU.", "LIC.", "TEC.", "ESP.", "MGS.", "DR.", "DRA."];

const REGEX_PREFIJO_SUP = /^(ING\.?|INGENIER[OA]\.?|ARQ\.?|ARQUITECT[OA]\.?|TSU\.?|LIC\.?|LICENCIAD[OA]\.?|TEC\.?|T[EÉ]CNIC[OA]\.?|ESP\.?|MGS\.?|DR\.?|DRA\.?|ABG\.?|SOC\.?|ECON\.?)\s+/i;

function canonPrefijoSupervisor(rawPref) {
  const up = String(rawPref || "").toUpperCase().replace(/\./g, "").trim();
  if (!up) return "";
  if (up === "ING" || up.startsWith("INGENIER")) return "ING.";
  if (up === "ARQ" || up.startsWith("ARQUITECT")) return "ARQ.";
  if (up === "TSU") return "TSU.";
  if (up === "LIC" || up.startsWith("LICENCIAD")) return "LIC.";
  if (up === "TEC" || up.startsWith("TECNIC") || up.startsWith("TÉCNIC")) return "TEC.";
  if (up === "ESP") return "ESP.";
  if (up === "MGS") return "MGS.";
  if (up === "DR") return "DR.";
  if (up === "DRA") return "DRA.";
  if (up === "ABG") return "ABG.";
  if (up === "SOC") return "SOC.";
  if (up === "ECON") return "ECON.";
  return `${up}.`;
}

export function extraerPrefijoYNombreSupervisor(raw) {
  const s = String(raw || "").trim().replace(/\s+/g, " ");
  if (!s || /^por\s+asignar$/i.test(s) || s === "—") return { prefijo: "ING.", nombre: "" };
  const m = s.match(REGEX_PREFIJO_SUP);
  if (m) {
    return {
      prefijo: canonPrefijoSupervisor(m[1]),
      nombre: s.slice(m[0].length).trim().toLocaleUpperCase("es-VE")
    };
  }
  return { prefijo: "", nombre: s.toLocaleUpperCase("es-VE") };
}

export function formatearNombreSupervisorIng(raw, prefijoForzado = undefined) {
  const s = String(raw || "").trim();
  if (!s || /^por\s+asignar$/i.test(s) || s === "—") return s || "Por asignar";
  return s
    .split(/\s*\/\s*/)
    .map((parte) => {
      const p = parte.trim().replace(/\s+/g, " ");
      if (!p) return "";
      const { prefijo: prefDetect, nombre } = extraerPrefijoYNombreSupervisor(p);
      if (!nombre) return "";
      if (prefijoForzado !== undefined) {
        const pf = canonPrefijoSupervisor(prefijoForzado);
        return pf ? `${pf} ${nombre}` : nombre;
      }
      if (prefDetect) return `${prefDetect} ${nombre}`;
      if (/IVAN[IY]\s+VALSINT/i.test(nombre)) return `ARQ. ${nombre}`;
      return `ING. ${nombre}`;
    })
    .filter(Boolean)
    .join(" / ");
}

function normalizarEtiquetasParaBD(etiquetasArr, semaforoFallback = "GRIS") {
  const set = new Set();
  if (Array.isArray(etiquetasArr)) {
    for (const item of etiquetasArr) {
      const c = String(item || "").toUpperCase().trim();
      if (ORDEN_ETIQUETAS_API.includes(c)) set.add(c);
    }
  }
  if (set.size > 1 && set.has("GRIS")) {
    set.delete("GRIS");
  }
  if (set.size === 0) {
    const fb = String(semaforoFallback || "GRIS").toUpperCase().trim();
    set.add(ORDEN_ETIQUETAS_API.includes(fb) ? fb : "GRIS");
  }
  return ORDEN_ETIQUETAS_API.filter((k) => set.has(k));
}

export async function guardarSupervisoresObra(obraId, supervisoresIds = [], asignadoPor = "") {
  const oid = Number(obraId);
  if (!oid) return { ok: false, error: "ID de obra inválido" };

  const idsUnicos = [];
  const vistos = new Set();
  for (const raw of Array.isArray(supervisoresIds) ? supervisoresIds : []) {
    const num = limpiarIdRelacional(raw);
    if (num && !vistos.has(num)) {
      vistos.add(num);
      idsUnicos.push(num);
    }
  }

  // Obtener catálogo de supervisores para sincronizar columnas resumen en public.obras
  let supsCat = [];
  if (idsUnicos.length > 0) {
    const { data: supsData } = await supabase
      .from("supervisores")
      .select("id, nombre, telefono, civ, profile_id")
      .in("id", idsUnicos);
    supsCat = supsData || [];
  }
  const supById = indexarPorId(supsCat, "id");
  const ordenados = idsUnicos.map((id) => supById[String(id)]).filter(Boolean);
  const principal = ordenados[0] || null;

  // 1. Actualizar tabla relacional public.obras_supervisores (idempotente)
  const { error: errDel } = await supabase
    .from("obras_supervisores")
    .delete()
    .eq("id_obra", oid);

  if (errDel && !/does not exist/i.test(errDel.message || "")) {
    return { ok: false, error: errDel.message };
  }

  if (!errDel && idsUnicos.length > 0) {
    const filas = idsUnicos.map((sid, idx) => ({
      id_obra: oid,
      supervisor_id: sid,
      es_principal: idx === 0,
      asignado_por: asignadoPor || "Dirección General / Super Admin",
      asignado_en: new Date().toISOString()
    }));
    const { error: errIns } = await supabase
      .from("obras_supervisores")
      .upsert(filas, { onConflict: "id_obra,supervisor_id" });
    if (errIns) {
      return { ok: false, error: errIns.message };
    }
  }

  // 2. Sincronizar campos de resumen en public.obras para compatibilidad con reportes y vistas
  const nombresUnidos = ordenados.map((s) => formatearNombreSupervisorIng(s.nombre)).filter(Boolean).join(" / ") || null;
  const telefonosUnidos = ordenados.map((s) => s.telefono).filter(Boolean).join(" / ") || null;

  const { error: errUpd } = await supabase
    .from("obras")
    .update({
      supervisor_catalogo_id: principal ? Number(principal.id) : null,
      ingeniero_supervisor_id: principal?.profile_id ? limpiarUuid(principal.profile_id) : null,
      ingeniero_supervisor_nombre: nombresUnidos,
      ingeniero_supervisor_telefono: telefonosUnidos
    })
    .eq("id", oid);

  if (errUpd) return { ok: false, error: errUpd.message };
  return { ok: true, supervisores: ordenados };
}

export async function cargarListaNegra() {
  const { data, error } = await supabase
    .from("obras_sin_atender")
    .select("*")
    .order("actualizado_en", { ascending: false })
    .order("id", { ascending: false });
  if (error) return { ok: false, error: error.message, items: [] };
  return { ok: true, items: data || [] };
}

export async function guardarObraListaNegra(datos, id = null) {
  const payload = {
    codigo_referencia: datos.codigo_referencia?.trim() || `LN-FVR-${Date.now().toString().slice(-6)}`,
    nombre: datos.nombre?.trim() || "Obra sin nombre",
    edificacion: datos.edificacion?.trim() || null,
    estado_geografico: String(datos.estado_geografico || "LA GUAIRA").toUpperCase().trim(),
    municipio_parroquia: datos.municipio_parroquia?.trim() || null,
    etiqueta_habitabilidad: String(datos.etiqueta_habitabilidad || "GRIS").toUpperCase().trim(),
    motivo_tecnico: datos.motivo_tecnico?.trim() || "Motivo técnico por documentar",
    justificacion_tecnica: datos.justificacion_tecnica?.trim() || null,
    fuente_origen: datos.fuente_origen?.trim() || "Registro manual FVR",
    id_origen_externo: datos.id_origen_externo?.trim() || null,
    estatus_revision: datos.estatus_revision || "LISTA_NEGRA_PENDIENTE_JUSTIFICACION",
    actualizado_en: new Date().toISOString()
  };

  if (id) {
    const { data, error } = await supabase
      .from("obras_sin_atender")
      .update(payload)
      .eq("id", Number(id))
      .select()
      .single();
    if (error) return { ok: false, error: error.message };
    return { ok: true, item: data };
  }

  const { data, error } = await supabase
    .from("obras_sin_atender")
    .insert([payload])
    .select()
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, item: data };
}

export async function eliminarObraListaNegra(id) {
  const { error } = await supabase.from("obras_sin_atender").delete().eq("id", Number(id));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function moverObraAListaNegra(obraObj, { motivo_tecnico, justificacion_tecnica, eliminar_de_obras = true } = {}) {
  if (!obraObj?.id) return { ok: false, error: "Obra inválida." };
  const codigoRef = `LN-${String(obraObj.codigo || `OBR-${obraObj.id}`).trim()}`;
  const estNorm = String(obraObj.ubicacion?.estado || "DISTRITO CAPITAL").toUpperCase().trim();
  const estBD = estNorm === "CARACAS" ? "DISTRITO CAPITAL" : estNorm;

  const payload = {
    codigo_referencia: codigoRef,
    nombre: String(obraObj.nombre || "Obra sin nombre").trim(),
    edificacion: String(obraObj.nombre || "").trim() || null,
    estado_geografico: estBD,
    municipio_parroquia: obraObj.ubicacion?.municipioParroquia && obraObj.ubicacion.municipioParroquia !== "—"
      ? obraObj.ubicacion.municipioParroquia
      : null,
    etiqueta_habitabilidad: String(obraObj.etiquetaClase || "GRIS").toUpperCase(),
    motivo_tecnico: String(motivo_tecnico || "Trasladada por motivos técnicos").trim(),
    justificacion_tecnica: String(justificacion_tecnica || "").trim() || null,
    fuente_origen: `Trasladada desde public.obras (${obraObj.codigo || `ID ${obraObj.id}`})`,
    id_origen_externo: String(obraObj.id),
    estatus_revision: justificacion_tecnica && String(justificacion_tecnica).trim()
      ? "JUSTIFICADA_TECNICAMENTE"
      : "LISTA_NEGRA_PENDIENTE_JUSTIFICACION",
    actualizado_en: new Date().toISOString()
  };

  const { data: lnRow, error: errLn } = await supabase
    .from("obras_sin_atender")
    .upsert(payload, { onConflict: "codigo_referencia" })
    .select()
    .single();

  if (errLn) return { ok: false, error: "Error registrando en Lista Negra: " + errLn.message };

  let eliminadaDeObras = false;
  if (eliminar_de_obras) {
    const { error: errDel } = await supabase.from("obras").delete().eq("id", Number(obraObj.id));
    if (errDel) {
      return {
        ok: true,
        item: lnRow,
        eliminadaDeObras: false,
        advertencia: "Se guardó en Lista Negra, pero no se pudo retirar de public.obras: " + errDel.message
      };
    }
    eliminadaDeObras = true;
  }

  return { ok: true, item: lnRow, eliminadaDeObras };
}

export async function cargarCatalogosFVR() {
  if (!navigator.onLine) {
    return JSON.parse(
      localStorage.getItem(CATALOGOS_CACHE_KEY) || '{"contratistas":[],"inspectoras":[],"supervisores":[]}'
    );
  }
  try {
    const [
      { data: contratistas },
      { data: inspectoras },
      { data: supervisores }
    ] = await Promise.all([
      supabase.from("contratistas").select("*").order("nombre"),
      supabase.from("empresas_inspeccion").select("*").order("nombre"),
      supabase.from("supervisores").select("id, nombre, cedula, telefono, civ, correo, profile_id, activo").order("nombre")
    ]);

    const res = {
      contratistas: contratistas || [],
      inspectoras: inspectoras || [],
      supervisores: (supervisores || []).filter((s) => s.activo !== false).map((s) => ({ ...s, nombre: formatearNombreSupervisorIng(s.nombre) }))
    };
    localStorage.setItem(CATALOGOS_CACHE_KEY, JSON.stringify(res));
    return res;
  } catch {
    return JSON.parse(
      localStorage.getItem(CATALOGOS_CACHE_KEY) || '{"contratistas":[],"inspectoras":[],"supervisores":[]}'
    );
  }
}

export async function crearNuevoContratista(datos) {
  const payload = {
    nombre: datos.nombre.trim().toUpperCase(),
    rif: datos.rif?.trim().toUpperCase() || null,
    representante: datos.representante?.trim() || null,
    telefonos: datos.telefonos?.trim() || null,
    correos: datos.correos?.trim() || null,
    ingeniero_residente: datos.ingeniero_residente?.trim() || null,
    ingeniero_residente_civ: datos.ingeniero_residente_civ?.trim().toUpperCase() || null,
    ingeniero_residente_telefono: datos.ingeniero_residente_telefono?.trim() || null
  };
  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_CONTRATISTAS_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_CONTRATISTAS_KEY, JSON.stringify(cola));
    return { ok: true, offline: true, contratista: { id: `tmp-${Date.now()}`, ...payload } };
  }
  const { data, error } = await supabase.from("contratistas").insert([payload]).select().single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, offline: false, contratista: data };
}

export async function crearNuevaInspectora(datos) {
  const payload = {
    nombre: datos.nombre.trim().toUpperCase(),
    rif: datos.rif?.trim().toUpperCase() || null,
    representante: datos.representante?.trim() || null,
    telefonos: datos.telefonos?.trim() || null,
    correos: datos.correos?.trim() || null
  };
  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_INSPECTORAS_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_INSPECTORAS_KEY, JSON.stringify(cola));
    return { ok: true, offline: true, inspectora: { id: `tmp-${Date.now()}`, ...payload } };
  }
  const { data, error } = await supabase.from("empresas_inspeccion").insert([payload]).select().single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, offline: false, inspectora: data };
}

export async function crearNuevoSupervisor(datos) {
  const payload = {
    nombre: formatearNombreSupervisorIng(datos.nombre, datos.prefijo !== undefined ? datos.prefijo : undefined),
    cedula: datos.cedula?.trim().toUpperCase() || null,
    telefono: datos.telefono?.trim() || null,
    civ: datos.civ?.trim().toUpperCase() || null,
    correo: datos.correo?.trim().toLowerCase() || null,
    activo: true
  };
  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_SUPERVISORES_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_SUPERVISORES_KEY, JSON.stringify(cola));
    return { ok: true, offline: true, supervisor: { id: `tmp-${Date.now()}`, ...payload } };
  }
  const { data, error } = await supabase.from("supervisores").insert([payload]).select().single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, offline: false, supervisor: data };
}

export async function crearNuevaObra(datos) {
  const etiquetasArr = normalizarEtiquetasParaBD(datos.etiquetas_semaforo, datos.semaforo || "GRIS");
  const semaforoVal = etiquetasArr[0] || datos.semaforo || "GRIS";
  const certVal = datos.numero_certificado_etiqueta?.trim() || null;

  // En creación de obra solo se incluye fecha_inicio y fecha_culminacion, nunca fecha_entrega
  const payload = {
    nro_seguimiento: datos.nro_seguimiento ? Number(datos.nro_seguimiento) : null,
    nombre: datos.nombre.trim(),
    objeto: datos.objeto?.trim() || null,
    estado_geografico: datos.estado_geografico,
    municipio_parroquia: datos.municipio_parroquia?.trim() || null,
    ubicacion_referencia: datos.ubicacion_referencia?.trim() || null,
    categoria_obra: datos.categoria_obra?.trim() || "Habitabilidad",
    uso_edificacion: datos.uso_edificacion?.trim() || "— Sin uso —",
    semaforo: semaforoVal,
    etiquetas_semaforo: etiquetasArr,
    numero_certificado_etiqueta: certVal,
    emisor_etiqueta: calcularEmisorEtiqueta(semaforoVal, certVal),
    fecha_inspeccion_habitabilidad: datos.fecha_inspeccion_habitabilidad || null,
    evaluacion_texto: datos.evaluacion_texto?.trim() || null,
    estado_obra: datos.estado_obra || "planificada",
    contratista_id: limpiarIdRelacional(datos.contratista_id),
    empresa_inspeccion_id: limpiarIdRelacional(datos.empresa_inspeccion_id),
    supervisor_catalogo_id: limpiarIdRelacional(datos.supervisor_catalogo_id),
    ingeniero_supervisor_id: limpiarUuid(datos.ingeniero_supervisor_id),
    ingeniero_supervisor_nombre: datos.ingeniero_supervisor_nombre?.trim() || null,
    ingeniero_supervisor_telefono: datos.ingeniero_supervisor_telefono?.trim() || null,
    residente_nombre: datos.residente_nombre?.trim() || null,
    residente_civ: datos.residente_civ?.trim().toUpperCase() || null,
    residente_telefono: datos.residente_telefono?.trim() || null,
    inspector_contacto: datos.inspector_contacto?.trim() || null,
    inspector_telefono: datos.inspector_telefono?.trim() || null,
    personal_gerencia_tecnica: datos.personal_gerencia_tecnica?.trim() || null,
    familias_en_viviendas: datos.familias_en_viviendas !== undefined ? (Number(datos.familias_en_viviendas) || 0) : 0,
    inspector_profesion: datos.inspector_profesion?.trim() || null,
    fecha_inicio: datos.fecha_inicio || null,
    fecha_culminacion: datos.fecha_culminacion || null,
    n_casas: Number(datos.n_casas) || 0,
    n_apartamentos: Number(datos.n_apartamentos) || 0,
    n_edificios: Number(datos.n_edificios) || 0,
    n_modulos: Number(datos.n_modulos) || 0,
    n_instituciones: Number(datos.n_instituciones) || 0,
    n_aulas: Number(datos.n_aulas) || 0,
    cantidad_personal: Number(datos.cantidad_personal) || 0,
    familias_beneficiadas: Number(datos.familias_beneficiadas) || 0,
    habitantes_beneficiados: Number(datos.habitantes_beneficiados) || 0,
    vocera_comunal: datos.vocera_comunal?.trim() || null,
    vocera_telefono: datos.vocera_telefono?.trim() || null,
    frentes_trabajo: datos.frentes_trabajo?.trim() || null,
    latitud: limpiarCoord(datos.latitud),
    longitud: limpiarCoord(datos.longitud)
  };

  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_OBRAS_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_OBRAS_KEY, JSON.stringify(cola));
    return { ok: true, offline: true };
  }

  let { data, error } = await supabase.from("obras").insert([payload]).select().single();
  if (error && payload.semaforo === "GRIS" && /invalid input value for enum/i.test(error.message || "")) {
    const retry = await supabase.from("obras").insert([{ ...payload, semaforo: null }]).select().single();
    data = retry.data;
    error = retry.error;
  }

  if (error) return { ok: false, error: error.message };
  if (data?.id) {
    const supIdsCrear = Array.isArray(datos.supervisores_ids)
      ? datos.supervisores_ids
      : datos.supervisor_catalogo_id
      ? [datos.supervisor_catalogo_id]
      : [];
    if (supIdsCrear.length > 0) {
      await guardarSupervisoresObra(data.id, supIdsCrear, datos.asignado_por || "Alta de Obra");
    }
  }
  return { ok: true, offline: false, obra: data };
}

export async function actualizarObraGeneral(obraId, datos) {
  const etiquetasArr =
    datos.etiquetas_semaforo !== undefined
      ? normalizarEtiquetasParaBD(datos.etiquetas_semaforo, datos.semaforo || "GRIS")
      : datos.semaforo !== undefined
      ? normalizarEtiquetasParaBD(null, datos.semaforo || "GRIS")
      : undefined;
  const semaforoVal =
    etiquetasArr !== undefined
      ? etiquetasArr[0]
      : datos.semaforo !== undefined
      ? (datos.semaforo || "GRIS")
      : undefined;
  const certVal = datos.numero_certificado_etiqueta !== undefined
    ? (datos.numero_certificado_etiqueta?.trim() || null)
    : undefined;

  const payload = {
    nombre: datos.nombre?.trim() || undefined,
    objeto: datos.objeto !== undefined ? (datos.objeto?.trim() || null) : undefined,
    estado_geografico: datos.estado_geografico || undefined,
    municipio_parroquia: datos.municipio_parroquia !== undefined ? (datos.municipio_parroquia?.trim() || null) : undefined,
    ubicacion_referencia: datos.ubicacion_referencia !== undefined ? (datos.ubicacion_referencia?.trim() || null) : undefined,
    categoria_obra: datos.categoria_obra !== undefined ? (datos.categoria_obra?.trim() || null) : undefined,
    uso_edificacion: datos.uso_edificacion !== undefined ? (datos.uso_edificacion?.trim() || null) : undefined,
    semaforo: semaforoVal,
    etiquetas_semaforo: etiquetasArr,
    numero_certificado_etiqueta: certVal,
    emisor_etiqueta: semaforoVal !== undefined ? calcularEmisorEtiqueta(semaforoVal, certVal) : undefined,
    evaluacion_texto: datos.evaluacion_texto !== undefined ? (datos.evaluacion_texto?.trim() || null) : undefined,
    estado_obra: datos.estado_obra !== undefined ? (datos.estado_obra || "planificada") : undefined,
    contratista_id: datos.contratista_id !== undefined ? limpiarIdRelacional(datos.contratista_id) : undefined,
    empresa_inspeccion_id: datos.empresa_inspeccion_id !== undefined ? limpiarIdRelacional(datos.empresa_inspeccion_id) : undefined,
    supervisor_catalogo_id: datos.supervisor_catalogo_id !== undefined ? limpiarIdRelacional(datos.supervisor_catalogo_id) : undefined,
    ingeniero_supervisor_id: datos.ingeniero_supervisor_id !== undefined ? limpiarUuid(datos.ingeniero_supervisor_id) : undefined,
    ingeniero_supervisor_nombre: datos.ingeniero_supervisor_nombre !== undefined ? (datos.ingeniero_supervisor_nombre?.trim() || null) : undefined,
    ingeniero_supervisor_telefono: datos.ingeniero_supervisor_telefono !== undefined ? (datos.ingeniero_supervisor_telefono?.trim() || null) : undefined,
    fecha_inicio: datos.fecha_inicio !== undefined ? (datos.fecha_inicio || null) : undefined,
    fecha_culminacion: datos.fecha_culminacion !== undefined ? (datos.fecha_culminacion || null) : undefined,
    n_edificios: datos.n_edificios !== undefined ? (Number(datos.n_edificios) || 0) : undefined,
    n_modulos: datos.n_modulos !== undefined ? (Number(datos.n_modulos) || 0) : undefined,
    n_apartamentos: datos.n_apartamentos !== undefined ? (Number(datos.n_apartamentos) || 0) : undefined,
    n_casas: datos.n_casas !== undefined ? (Number(datos.n_casas) || 0) : undefined,
    n_instituciones: datos.n_instituciones !== undefined ? (Number(datos.n_instituciones) || 0) : undefined,
    n_aulas: datos.n_aulas !== undefined ? (Number(datos.n_aulas) || 0) : undefined,
    cantidad_personal: datos.cantidad_personal !== undefined ? (Number(datos.cantidad_personal) || 0) : undefined,
    cantidad_frentes_trabajo: datos.cantidad_frentes_trabajo !== undefined ? (Number(datos.cantidad_frentes_trabajo) || 0) : undefined,
    trabajadores_comunidad: datos.trabajadores_comunidad !== undefined ? (Number(datos.trabajadores_comunidad) || 0) : undefined,
    actividades_ejecucion_validadas: datos.actividades_ejecucion_validadas !== undefined ? (datos.actividades_ejecucion_validadas?.trim() || null) : undefined,
    fecha_inspeccion_habitabilidad: datos.fecha_inspeccion_habitabilidad !== undefined ? (datos.fecha_inspeccion_habitabilidad || null) : undefined,
    situacion_familias: datos.situacion_familias !== undefined ? (datos.situacion_familias?.trim() || null) : undefined,
    familias_en_viviendas: datos.familias_en_viviendas !== undefined ? (Number(datos.familias_en_viviendas) || 0) : undefined,
    comuna: datos.comuna !== undefined ? (datos.comuna?.trim() || null) : undefined,
    consejo_comunal: datos.consejo_comunal !== undefined ? (datos.consejo_comunal?.trim() || null) : undefined,
    condominio: datos.condominio !== undefined ? (datos.condominio?.trim() || null) : undefined,
    familias_beneficiadas: datos.familias_beneficiadas !== undefined ? (Number(datos.familias_beneficiadas) || 0) : undefined,
    habitantes_beneficiados: datos.habitantes_beneficiados !== undefined ? (Number(datos.habitantes_beneficiados) || 0) : undefined,
    residente_nombre: datos.residente_nombre !== undefined ? (datos.residente_nombre?.trim() || null) : undefined,
    residente_civ: datos.residente_civ !== undefined ? (datos.residente_civ?.trim().toUpperCase() || null) : undefined,
    residente_telefono: datos.residente_telefono !== undefined ? (datos.residente_telefono?.trim() || null) : undefined,
    inspector_contacto: datos.inspector_contacto !== undefined ? (datos.inspector_contacto?.trim() || null) : undefined,
    inspector_telefono: datos.inspector_telefono !== undefined ? (datos.inspector_telefono?.trim() || null) : undefined,
    personal_gerencia_tecnica: datos.personal_gerencia_tecnica !== undefined ? (datos.personal_gerencia_tecnica?.trim() || null) : undefined,
    vocera_comunal: datos.vocera_comunal !== undefined ? (datos.vocera_comunal?.trim() || null) : undefined,
    vocera_telefono: datos.vocera_telefono !== undefined ? (datos.vocera_telefono?.trim() || null) : undefined,
    frentes_trabajo: datos.frentes_trabajo !== undefined ? (datos.frentes_trabajo?.trim() || null) : undefined,
    latitud: datos.latitud !== undefined ? limpiarCoord(datos.latitud) : undefined,
    longitud: datos.longitud !== undefined ? limpiarCoord(datos.longitud) : undefined
  };

  Object.keys(payload).forEach((k) => {
    if (payload[k] === undefined) delete payload[k];
  });

  let { data, error } = await supabase
    .from("obras")
    .update(payload)
    .eq("id", Number(obraId))
    .select()
    .single();

  if (error && payload.semaforo === "GRIS" && /invalid input value for enum/i.test(error.message || "")) {
    const retry = await supabase.from("obras").update({ ...payload, semaforo: null }).eq("id", Number(obraId)).select().single();
    data = retry.data;
    error = retry.error;
  }

  if (error) return { ok: false, error: error.message };

  // Si la obra recibió una etiqueta oficial distinta de GRIS, marcar como atendidas las instrucciones pendientes de la obra general
  if (semaforoVal && semaforoVal !== "GRIS") {
    await supabase
      .from("obras_instrucciones_etiqueta")
      .update({
        estatus: "ATENDIDA",
        etiqueta_asignada: semaforoVal,
        certificado_asignado: certVal || null,
        atendida_en: new Date().toISOString()
      })
      .eq("obra_id", Number(obraId))
      .is("bloque_id", null)
      .eq("estatus", "PENDIENTE");
  }

  if (Array.isArray(datos.supervisores_ids)) {
    const resSup = await guardarSupervisoresObra(obraId, datos.supervisores_ids, datos.asignado_por || "");
    if (!resSup.ok) return { ok: false, error: resSup.error };
  }

  return { ok: true, obra: data };
}

export function esTextoPlaceholderComunitario(val) {
  const up = String(val || "").trim().toUpperCase();
  return !up || up === "COMUNA" || up === "CONSEJO COMUNAL" || up === "CONDOMINIO" || up === "—" || up === "N/A";
}

export async function propagarDatosComunesABloques(obraId, datosBase = {}, { sobrescribir = false } = {}) {
  const oid = Number(obraId);
  if (!oid) return { ok: false, actualizados: 0 };

  const comunaBase = String(datosBase.comuna || "").trim();
  const consejoBase = String(datosBase.consejo_comunal || "").trim();
  const condominioBase = String(datosBase.condominio || "").trim();
  const fechaInspBase = String(datosBase.fecha_inspeccion_habitabilidad || "").trim();

  if (!comunaBase && !consejoBase && !condominioBase && !fechaInspBase) {
    return { ok: true, actualizados: 0 };
  }

  const { data: blqs, error } = await supabase
    .from("seguimiento_edificaciones_bloques")
    .select("id, comuna, consejo_comunal, condominio, fecha_inspeccion_habitabilidad")
    .eq("id_obra", oid);

  if (error || !Array.isArray(blqs) || !blqs.length) {
    return { ok: !error, actualizados: 0, error: error?.message };
  }

  let actualizados = 0;
  for (const b of blqs) {
    const patch = {};
    if (comunaBase && (sobrescribir || esTextoPlaceholderComunitario(b.comuna))) {
      patch.comuna = comunaBase;
    }
    if (consejoBase && (sobrescribir || esTextoPlaceholderComunitario(b.consejo_comunal))) {
      patch.consejo_comunal = consejoBase;
    }
    if (condominioBase && (sobrescribir || esTextoPlaceholderComunitario(b.condominio))) {
      patch.condominio = condominioBase;
    }
    if (fechaInspBase && (sobrescribir || !b.fecha_inspeccion_habitabilidad)) {
      patch.fecha_inspeccion_habitabilidad = fechaInspBase;
    }
    if (Object.keys(patch).length > 0) {
      const { error: errU } = await supabase
        .from("seguimiento_edificaciones_bloques")
        .update(patch)
        .eq("id", Number(b.id));
      if (!errU) actualizados += 1;
    }
  }
  return { ok: true, actualizados };
}

export async function registrarAvanceDiario({ obra_id, componente_id, descripcion, avance_acumulado_pct, latitud, longitud }) {
  const payload = {
    client_uuid: crypto.randomUUID(),
    obra_id: Number(obra_id),
    componente_id: limpiarIdRelacional(componente_id),
    fecha: new Date().toISOString().slice(0, 10),
    descripcion,
    avance_acumulado_pct: Number(avance_acumulado_pct),
    latitud: limpiarCoord(latitud),
    longitud: limpiarCoord(longitud),
    capturado_en: new Date().toISOString()
  };

  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_AVANCES_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_AVANCES_KEY, JSON.stringify(cola));
    return { ok: true, offline: true };
  }

  const { error } = await supabase.from("avances_diarios").insert([payload]);
  if (error) {
    const cola = JSON.parse(localStorage.getItem(COLA_AVANCES_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_AVANCES_KEY, JSON.stringify(cola));
    return { ok: true, offline: true };
  }
  return { ok: true, offline: false };
}

export async function sincronizarColasOffline() {
  if (!navigator.onLine) return 0;
  let sincronizados = 0;

  const colaCon = JSON.parse(localStorage.getItem(COLA_CONTRATISTAS_KEY) || "[]");
  if (colaCon.length) {
    const { error } = await supabase.from("contratistas").insert(colaCon);
    if (!error) {
      localStorage.removeItem(COLA_CONTRATISTAS_KEY);
      sincronizados += colaCon.length;
    }
  }

  const colaInsp = JSON.parse(localStorage.getItem(COLA_INSPECTORAS_KEY) || "[]");
  if (colaInsp.length) {
    const { error } = await supabase.from("empresas_inspeccion").insert(colaInsp);
    if (!error) {
      localStorage.removeItem(COLA_INSPECTORAS_KEY);
      sincronizados += colaInsp.length;
    }
  }

  const colaSup = JSON.parse(localStorage.getItem(COLA_SUPERVISORES_KEY) || "[]");
  if (colaSup.length) {
    const { error } = await supabase.from("supervisores").insert(colaSup);
    if (!error) {
      localStorage.removeItem(COLA_SUPERVISORES_KEY);
      sincronizados += colaSup.length;
    }
  }

  const colaObras = JSON.parse(localStorage.getItem(COLA_OBRAS_KEY) || "[]");
  if (colaObras.length) {
    const { error } = await supabase.from("obras").insert(colaObras);
    if (!error) {
      localStorage.removeItem(COLA_OBRAS_KEY);
      sincronizados += colaObras.length;
    }
  }

  const colaAv = JSON.parse(localStorage.getItem(COLA_AVANCES_KEY) || "[]");
  if (colaAv.length) {
    const { error } = await supabase.from("avances_diarios").insert(colaAv);
    if (!error) {
      localStorage.removeItem(COLA_AVANCES_KEY);
      sincronizados += colaAv.length;
    }
  }

  return sincronizados;
}

export function contarPendientesOffline() {
  const c1 = JSON.parse(localStorage.getItem(COLA_CONTRATISTAS_KEY) || "[]").length;
  const c2 = JSON.parse(localStorage.getItem(COLA_INSPECTORAS_KEY) || "[]").length;
  const c3 = JSON.parse(localStorage.getItem(COLA_SUPERVISORES_KEY) || "[]").length;
  const c4 = JSON.parse(localStorage.getItem(COLA_OBRAS_KEY) || "[]").length;
  const c5 = JSON.parse(localStorage.getItem(COLA_AVANCES_KEY) || "[]").length;
  return c1 + c2 + c3 + c4 + c5;
}

export async function cargarSistemaFVR() {
  if (!navigator.onLine) {
    return leerCache();
  }

  try {
    await sincronizarColasOffline();

    const [
      { data: obras, error: errObras },
      { data: resumenes },
      { data: contratistas },
      { data: inspectoras },
      { data: supervisoresCat },
      { data: obrasSupervisores },
      { data: componentes },
      { data: avances },
      { data: adjuntos },
      { data: bloques }
    ] = await Promise.all([
      supabase.from("obras").select("*").order("nro_seguimiento", { ascending: true, nullsFirst: false }),
      supabase.from("v_obras_resumen").select("*"),
      supabase.from("contratistas").select("*"),
      supabase.from("empresas_inspeccion").select("*"),
      supabase.from("supervisores").select("*"),
      supabase
        .from("obras_supervisores")
        .select("id_obra, supervisor_id, es_principal")
        .order("es_principal", { ascending: false })
        .order("id", { ascending: true }),
      supabase.from("componentes").select("*").order("id", { ascending: true }),
      supabase.from("avances_diarios").select("*").order("fecha", { ascending: false }),
      supabase.from("avance_adjuntos").select("*").order("id", { ascending: false }),
      supabase.from("seguimiento_edificaciones_bloques").select("*").order("id", { ascending: true })
    ]);

    if (errObras) throw errObras;

    const resumenById = indexarPorId(resumenes || [], "id");
    const contrById = indexarPorId(contratistas || [], "id");
    const inspById = indexarPorId(inspectoras || [], "id");
    const supById = indexarPorId((supervisoresCat || []).map((s) => ({ ...s, nombre: formatearNombreSupervisorIng(s.nombre) })), "id");

    const supRelByObra = agruparPor(obrasSupervisores || [], "id_obra");
    const compByObra = agruparPor(componentes || [], "obra_id");
    const avByObra = agruparPor(avances || [], "obra_id");
    const bloquesByObra = agruparPor(bloques || [], "id_obra");

    const avanceById = indexarPorId(avances || [], "id");
    const adjByObra = {};
    for (const adj of adjuntos || []) {
      const av = avanceById[String(adj.avance_id)];
      if (av?.obra_id) {
        const k = String(av.obra_id);
        (adjByObra[k] = adjByObra[k] || []).push(adj);
      }
    }

    const mapped = (obras || []).map((o) => {
      const oid = String(o.id);
      const relsSup = supRelByObra[oid] || [];
      const supervisoresAsignados = relsSup
        .map((rel) => {
          const obj = supById[String(rel.supervisor_id)];
          if (!obj) return null;
          return { ...obj, esPrincipal: Boolean(rel.es_principal) };
        })
        .filter(Boolean);

      return mapObraReal(o, {
        resumen: resumenById[oid] || null,
        contratistaObj: o.contratista_id ? contrById[String(o.contratista_id)] : null,
        inspectoraObj: o.empresa_inspeccion_id ? inspById[String(o.empresa_inspeccion_id)] : null,
        supervisorObj: o.supervisor_catalogo_id ? supById[String(o.supervisor_catalogo_id)] : null,
        supervisoresAsignados,
        componentes: compByObra[oid] || [],
        avances: avByObra[oid] || [],
        adjuntos: adjByObra[oid] || [],
        bloques: bloquesByObra[oid] || []
      });
    });

    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ actualizadoEn: new Date().toISOString(), obras: mapped })
    );

    return { obras: mapped, desdeCache: false };
  } catch (err) {
    console.warn("Error leyendo Supabase, usando caché local:", err);
    return leerCache();
  }
}

export function leerCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return {
      obras: Array.isArray(raw?.obras) ? raw.obras : [],
      actualizadoEn: raw?.actualizadoEn || null,
      desdeCache: true
    };
  } catch {
    return { obras: [], actualizadoEn: null, desdeCache: true };
  }
}
