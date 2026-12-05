// mapper.js
const COORDENADAS_ESTADOS = {
  "CARACAS": [10.4806, -66.9036],
  "DISTRITO CAPITAL": [10.4806, -66.9036],
  "LA GUAIRA": [10.5945, -66.9520],
  "MIRANDA": [10.4950, -66.8250],
  "CARABOBO": [10.1620, -68.0077],
  "FALCON": [11.4045, -69.6734]
};

export function normalizarPorcentaje(valor) {
  if (valor === null || valor === undefined || valor === "") return 0;
  const texto = String(valor).trim();
  const num = Number(texto.replace("%", "").replace(",", ".").trim());
  if (Number.isNaN(num)) return 0;
  const pct = num > 0 && num < 1 && !texto.includes("%") ? num * 100 : num;
  return Number(Math.min(100, Math.max(0, pct)).toFixed(2));
}

export function detectarEtiqueta(textoRaw) {
  const txt = String(textoRaw || "SIN ETIQUETA").toUpperCase();
  for (const tag of ["ROJO", "VERDE", "AMARILLO", "BLANCA", "NEGRO"]) {
    if (txt.includes(tag)) return { texto: txt, clase: tag };
  }
  return { texto: txt, clase: "NEUTRO" };
}

function calcularAvanceDesdeBloques(bloques = []) {
  if (!Array.isArray(bloques) || bloques.length === 0) return 0;

  const items = bloques.map((b) => {
    const tot = Number(b.unidades_total) || 0;
    const sinInt = Number(b.unidades_sin_intervenir) || 0;
    const culm = Number(b.unidades_culminadas) || 0;
    const aIntervenir = Math.max(0, tot - sinInt);

    let pctB = normalizarPorcentaje(b.avance_fisico_bloque);
    if (pctB === 0 && aIntervenir > 0 && culm > 0) {
      pctB = Number(Math.min(100, (culm / aIntervenir) * 100).toFixed(2));
    }
    return { pctB, aIntervenir };
  });

  const todosConUnidades = items.every((x) => x.aIntervenir > 0);
  if (todosConUnidades) {
    const totalUnidades = items.reduce((acc, x) => acc + x.aIntervenir, 0);
    const sumaPonderada = items.reduce((acc, x) => acc + x.pctB * x.aIntervenir, 0);
    return totalUnidades > 0 ? Number((sumaPonderada / totalUnidades).toFixed(2)) : 0;
  }

  const sumaSimple = items.reduce((acc, x) => acc + x.pctB, 0);
  return Number((sumaSimple / items.length).toFixed(2));
}

export function mapObraReal(
  raw,
  {
    resumen = null,
    contratistaObj = null,
    inspectoraObj = null,
    componentes = [],
    avances = [],
    adjuntos = [],
    bloques = []
  } = {}
) {
  const estadoRaw = String(raw.estado_geografico || "CARACAS").toUpperCase().trim();
  const estado = estadoRaw === "DISTRITO CAPITAL" ? "CARACAS" : estadoRaw;

  const listaComponentes = componentes.map((c) => ({
    id: c.id,
    nombre: c.nombre || c.tipo || "Componente",
    tipo: c.tipo || "General",
    unidades: Number(c.unidades) || 0,
    porcentaje: normalizarPorcentaje(c.avance_pct)
  }));

  const ultimoAvance = avances[0] || null;
  const pctBloques = calcularAvanceDesdeBloques(bloques);

  let pct = 0;
  if (bloques.length > 0 && pctBloques > 0) {
    pct = pctBloques;
  } else {
    const candidatosPct = [
      resumen?.avance_validado_pct,
      ultimoAvance?.avance_acumulado_pct,
      raw.avance_fisico_general,
      raw.pct_avance,
      raw.avance_pct
    ];

    for (const cand of candidatosPct) {
      const val = normalizarPorcentaje(cand);
      if (val > 0) {
        pct = val;
        break;
      }
    }

    if (pct === 0 && listaComponentes.length > 0) {
      const sumaComp = listaComponentes.reduce((acc, c) => acc + c.porcentaje, 0);
      pct = Number((sumaComp / listaComponentes.length).toFixed(2));
    }
  }

  const etq = detectarEtiqueta(raw.semaforo || raw.evaluacion_texto);

  const [latDef, lngDef] = COORDENADAS_ESTADOS[estado] || [10.4806, -66.9036];
  const latVal = raw.latitud ?? ultimoAvance?.latitud ?? null;
  const lngVal = raw.longitud ?? ultimoAvance?.longitud ?? null;
  const tieneGps = latVal !== null && latVal !== "" && lngVal !== null && lngVal !== "";

  const aptos = Number(raw.n_apartamentos) || 0;
  const casas = Number(raw.n_casas) || 0;
  const edificios = Number(raw.n_edificios) || 0;
  const instituciones = Number(raw.n_instituciones) || 0;
  const aulas = Number(raw.n_aulas) || 0;
  const personal = Number(raw.cantidad_personal) || 0;

  const sumaFamiliasBloques = bloques.reduce((acc, b) => acc + (Number(b.familias) || 0), 0);
  const sumaPersonasBloques = bloques.reduce((acc, b) => acc + (Number(b.personas) || 0), 0);

  const listaBloques = bloques.map((b, idx) => {
    const bEtq = detectarEtiqueta(b.etiqueta_habitabilidad);
    const cert = String(b.numero_certificado || "").trim();
    return {
      bloque: b.bloque || `Edificación ${idx + 1}`,
      etiqueta: cert ? `${bEtq.texto} · Cert. ${cert}` : bEtq.texto,
      etiquetaClase: bEtq.clase,
      numeroCertificado: cert || "—",
      clasificacion: b.clasificacion_detallada || "—",
      sector: b.sector_informe || "—",
      avanceTexto: b.avance_fisico_bloque || "—",
      hallazgos: b.hallazgos_tecnicos || "Sin hallazgos registrados."
    };
  });

  const urlsFotos = adjuntos
    .filter(
      (a) =>
        a.mostrar_en_ficha !== false &&
        (!a.tipo ||
          String(a.tipo).toLowerCase().includes("imagen") ||
          String(a.tipo).toLowerCase().includes("foto") ||
          String(a.storage_path || "").startsWith("http"))
    )
    .sort((a, b) => {
      const pA = a.es_principal ? 1 : 0;
      const pB = b.es_principal ? 1 : 0;
      if (pB !== pA) return pB - pA;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    })
    .map((a) => ({
      url: a.storage_path,
      leyenda: a.nombre || "Evidencia de obra",
      etapa: String(a.etapa || "durante").toLowerCase(),
      esPrincipal: Boolean(a.es_principal)
    }))
    .filter((f) => Boolean(f.url));

  const codigoVisible = raw.nro_seguimiento
    ? `SEG-${String(raw.nro_seguimiento).padStart(3, "0")}`
    : `OBR-${raw.id}`;

  return {
    id: raw.id,
    codigo: codigoVisible,
    nombre: String(raw.nombre || "Obra sin nombre"),
    objeto: String(raw.objeto || "—"),
    estatus: String(raw.estado_obra || "SIN REPORTE"),
    tipologia: String(raw.tipologia || "—"),
    etiqueta: etq.texto,
    etiquetaClase: etq.clase,
    evaluacionTexto: String(raw.evaluacion_texto || "—"),
    ubicacion: {
      estado,
      municipioParroquia: String(raw.municipio_parroquia || "—"),
      referencia: String(raw.ubicacion_referencia || "—"),
      lat: tieneGps ? Number(latVal) : latDef,
      lng: tieneGps ? Number(lngVal) : lngDef,
      esCoordenadaExacta: tieneGps
    },
    actores: {
      contratista: String(contratistaObj?.nombre || resumen?.contratista || "Por asignar"),
      rif: String(contratistaObj?.rif || "—"),
      representante: String(contratistaObj?.representante || "—"),
      inspectora: String(inspectoraObj?.nombre || resumen?.empresa_inspeccion || "—"),
      inspector: String(raw.inspector_contacto || "—"),
      inspectorTelefono: String(raw.inspector_telefono || "—"),
      inspectorProfesion: String(raw.inspector_profesion || "—"),
      residente: String(raw.residente_nombre || "—"),
      residenteTelefono: String(raw.residente_telefono || "—"),
      vocera: String(raw.vocera_comunal || "—"),
      telefonoVocera: String(raw.vocera_telefono || "—")
    },
    cronograma: {
      inicio: String(raw.fecha_inicio || "Por definir"),
      culminacion: String(raw.fecha_culminacion || "Por definir"),
      entrega: String(raw.fecha_entrega || "Por definir"),
      nota: String(raw.cronograma_nota || "—"),
      ultimoAvance: String(resumen?.ultimo_avance || ultimoAvance?.fecha || "—")
    },
    metricas: {
      avanceNum: pct,
      avanceTexto: `${pct.toFixed(2).replace(".", ",")}%`,
      apartamentos: aptos,
      edificios,
      casas,
      instituciones,
      aulas,
      personal,
      nComponentes: Number(resumen?.n_componentes ?? componentes.length),
      familias: sumaFamiliasBloques > 0 ? sumaFamiliasBloques : (Number(raw.familias_beneficiadas) || (aptos + casas)),
      habitantes: sumaPersonasBloques > 0 ? sumaPersonasBloques : (Number(raw.habitantes_beneficiados) || ((aptos + casas) * 4))
    },
    tecnico: {
      frentesTrabajo: String(raw.frentes_trabajo || ultimoAvance?.descripcion || "—"),
      trello: raw.trello_tarjeta ? `#${raw.trello_tarjeta}` : "—"
    },
    componentes: listaComponentes,
    avancesRecientes: avances.slice(0, 10),
    bloques: listaBloques,
    fotoPrincipal: urlsFotos[0]?.url || null,
    galeriaFotos: urlsFotos.slice(1, 7)
  };
}
