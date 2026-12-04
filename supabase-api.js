// supabase-api.js
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { mapObraReal } from "./mapper.js";

const SUPABASE_URL = "https://mqryfxwjdagifgblrdgl.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_uW7lAiMWS2q78QYNrjJmFw_COcHMJES";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const CACHE_KEY = "fvr_pwa_real_v1";
const CATALOGOS_CACHE_KEY = "fvr_pwa_catalogos_v1";
const COLA_AVANCES_KEY = "fvr_pwa_cola_avances_v1";
const COLA_OBRAS_KEY = "fvr_pwa_cola_obras_v1";
const COLA_CONTRATISTAS_KEY = "fvr_pwa_cola_contratistas_v1";
const COLA_INSPECTORAS_KEY = "fvr_pwa_cola_inspectoras_v1";
const ESTILOS_KEY = "fvr_pwa_estilos_v1";

export const ESTILOS_DEFECTO = {
  tituloInstitucional: "FUNDACIÓN VENEZUELA RENACE — AUTORIDAD ÚNICA",
  lema: "Seguimiento y control de obras con trazabilidad en tiempo real",
  colorPrimario: "#0f2c59",
  colorAcento: "#d4a017",
  tema: "claro",
  secciones: {
    componentes: true,
    fotos: true,
    impacto: true,
    bloques: true
  }
};

export function obtenerEstilos() {
  try {
    const saved = JSON.parse(localStorage.getItem(ESTILOS_KEY) || "null");
    return {
      ...ESTILOS_DEFECTO,
      ...(saved || {}),
      secciones: { ...ESTILOS_DEFECTO.secciones, ...(saved?.secciones || {}) }
    };
  } catch {
    return ESTILOS_DEFECTO;
  }
}

export function guardarEstilos(estilos) {
  localStorage.setItem(ESTILOS_KEY, JSON.stringify(estilos));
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

function limpiarNumeroOpcional(val) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isNaN(num) ? null : num;
}

export async function cargarCatalogosFVR() {
  if (!navigator.onLine) {
    return JSON.parse(
      localStorage.getItem(CATALOGOS_CACHE_KEY) || '{"contratistas":[],"inspectoras":[]}'
    );
  }

  try {
    const [{ data: contratistas }, { data: inspectoras }] = await Promise.all([
      supabase.from("contratistas").select("id, nombre, rif").order("nombre"),
      supabase.from("empresas_inspeccion").select("id, nombre").order("nombre")
    ]);

    const res = {
      contratistas: contratistas || [],
      inspectoras: inspectoras || []
    };
    localStorage.setItem(CATALOGOS_CACHE_KEY, JSON.stringify(res));
    return res;
  } catch {
    return JSON.parse(
      localStorage.getItem(CATALOGOS_CACHE_KEY) || '{"contratistas":[],"inspectoras":[]}'
    );
  }
}

export async function crearNuevoContratista(datos) {
  const payload = {
    nombre: datos.nombre.trim().toUpperCase(),
    rif: datos.rif?.trim().toUpperCase() || null,
    representante: datos.representante?.trim() || null,
    telefonos: datos.telefonos?.trim() || null,
    correos: datos.correos?.trim() || null
  };

  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_CONTRATISTAS_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_CONTRATISTAS_KEY, JSON.stringify(cola));
    return {
      ok: true,
      offline: true,
      contratista: { id: `tmp-${Date.now()}`, ...payload }
    };
  }

  const { data, error } = await supabase
    .from("contratistas")
    .insert([payload])
    .select()
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, offline: false, contratista: data };
}

export async function crearNuevaInspectora(datos) {
  const payload = {
    nombre: datos.nombre.trim().toUpperCase()
  };

  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_INSPECTORAS_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_INSPECTORAS_KEY, JSON.stringify(cola));
    return {
      ok: true,
      offline: true,
      inspectora: { id: `tmp-${Date.now()}`, ...payload }
    };
  }

  const { data, error } = await supabase
    .from("empresas_inspeccion")
    .insert([payload])
    .select()
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, offline: false, inspectora: data };
}

export async function crearNuevaObra(datos) {
  const payload = {
    nro_seguimiento: datos.nro_seguimiento ? Number(datos.nro_seguimiento) : null,
    nombre: datos.nombre.trim(),
    objeto: datos.objeto?.trim() || null,
    estado_geografico: datos.estado_geografico,
    municipio_parroquia: datos.municipio_parroquia?.trim() || null,
    ubicacion_referencia: datos.ubicacion_referencia?.trim() || null,
    tipologia: datos.tipologia || null,
    semaforo: datos.semaforo || null,
    evaluacion_texto: datos.evaluacion_texto?.trim() || null,
    estado_obra: datos.estado_obra || null,
    contratista_id: limpiarIdRelacional(datos.contratista_id),
    empresa_inspeccion_id: limpiarIdRelacional(datos.empresa_inspeccion_id),
    residente_nombre: datos.residente_nombre?.trim() || null,
    residente_telefono: datos.residente_telefono?.trim() || null,
    inspector_contacto: datos.inspector_contacto?.trim() || null,
    inspector_telefono: datos.inspector_telefono?.trim() || null,
    inspector_profesion: datos.inspector_profesion?.trim() || null,
    fecha_inicio: datos.fecha_inicio || null,
    fecha_culminacion: datos.fecha_culminacion || null,
    fecha_entrega: datos.fecha_entrega || null,
    n_casas: Number(datos.n_casas) || 0,
    n_apartamentos: Number(datos.n_apartamentos) || 0,
    n_edificios: Number(datos.n_edificios) || 0,
    n_instituciones: Number(datos.n_instituciones) || 0,
    n_aulas: Number(datos.n_aulas) || 0,
    cantidad_personal: Number(datos.cantidad_personal) || 0,
    familias_beneficiadas: Number(datos.familias_beneficiadas) || 0,
    habitantes_beneficiados: Number(datos.habitantes_beneficiados) || 0,
    vocera_comunal: datos.vocera_comunal?.trim() || null,
    vocera_telefono: datos.vocera_telefono?.trim() || null,
    frentes_trabajo: datos.frentes_trabajo?.trim() || null,
    latitud: limpiarNumeroOpcional(datos.latitud),
    longitud: limpiarNumeroOpcional(datos.longitud)
  };

  if (!navigator.onLine) {
    const cola = JSON.parse(localStorage.getItem(COLA_OBRAS_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_OBRAS_KEY, JSON.stringify(cola));
    return { ok: true, offline: true };
  }

  const { data, error } = await supabase
    .from("obras")
    .insert([payload])
    .select()
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, offline: false, obra: data };
}

export async function registrarAvanceDiario({
  obra_id,
  componente_id,
  descripcion,
  avance_acumulado_pct,
  latitud,
  longitud
}) {
  const payload = {
    client_uuid: crypto.randomUUID(),
    obra_id: Number(obra_id),
    componente_id: limpiarIdRelacional(componente_id),
    fecha: new Date().toISOString().slice(0, 10),
    descripcion: String(descripcion || "").trim(),
    avance_acumulado_pct: Number(avance_acumulado_pct),
    latitud: limpiarNumeroOpcional(latitud),
    longitud: limpiarNumeroOpcional(longitud),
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
    console.warn("Supabase rechazó el avance, guardando en cola local:", error.message);
    const cola = JSON.parse(localStorage.getItem(COLA_AVANCES_KEY) || "[]");
    cola.push(payload);
    localStorage.setItem(COLA_AVANCES_KEY, JSON.stringify(cola));
    return { ok: true, offline: true, errorServidor: error.message };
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
    if (!error || error.code === "23505") {
      localStorage.removeItem(COLA_AVANCES_KEY);
      sincronizados += colaAv.length;
    }
  }

  return sincronizados;
}

export function contarPendientesOffline() {
  const c1 = JSON.parse(localStorage.getItem(COLA_CONTRATISTAS_KEY) || "[]").length;
  const c2 = JSON.parse(localStorage.getItem(COLA_INSPECTORAS_KEY) || "[]").length;
  const c3 = JSON.parse(localStorage.getItem(COLA_OBRAS_KEY) || "[]").length;
  const c4 = JSON.parse(localStorage.getItem(COLA_AVANCES_KEY) || "[]").length;
  return c1 + c2 + c3 + c4;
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
      { data: componentes },
      { data: avances },
      { data: adjuntos },
      { data: bloques }
    ] = await Promise.all([
      supabase.from("obras").select("*").order("nro_seguimiento", { ascending: true, nullsFirst: false }),
      supabase.from("v_obras_resumen").select("*"),
      supabase.from("contratistas").select("*"),
      supabase.from("empresas_inspeccion").select("*"),
      supabase.from("componentes").select("*").order("id", { ascending: true }),
      supabase.from("avances_diarios").select("*").order("fecha", { ascending: false }).order("id", { ascending: false }),
      supabase.from("avance_adjuntos").select("*").order("id", { ascending: false }),
      supabase.from("seguimiento_edificaciones_bloques").select("*").order("id", { ascending: true })
    ]);

    if (errObras) throw errObras;

    const resumenById = indexarPorId(resumenes || [], "id");
    const contrById = indexarPorId(contratistas || [], "id");
    const inspById = indexarPorId(inspectoras || [], "id");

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
      return mapObraReal(o, {
        resumen: resumenById[oid] || null,
        contratistaObj: o.contratista_id ? contrById[String(o.contratista_id)] : null,
        inspectoraObj: o.empresa_inspeccion_id ? inspById[String(o.empresa_inspeccion_id)] : null,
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
