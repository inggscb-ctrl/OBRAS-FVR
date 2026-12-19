// mapper.js — Mapeador Unificado FVR (Viviendas = Aptos + Casas, 24 Estados VE, Certificados CPH/FVR, Tipo/Uso de Obra y Directorio Supervisores)
import { VE_COORDENADAS_ESTADOS, normalizarEstadoVE } from "./ve-geo.js";

export const DEFINICION_ETIQUETAS = {
  ROJO: { nombre: "ROJA", desc: "Crítico / Daño severo", emisor: "Comisión Presidencial de Habitabilidad", color: "#dc2626" },
  AMARILLO: { nombre: "AMARILLA", desc: "Alerta / Daño moderado", emisor: "Comisión Presidencial de Habitabilidad", color: "#eab308" },
  VERDE: { nombre: "VERDE", desc: "Habitable / Daño leve", emisor: "Comisión Presidencial de Habitabilidad", color: "#16a34a" },
  BLANCA: { nombre: "BLANCA", desc: "Certificado de Habitabilidad FVR (Obra culminada y entregada)", emisor: "Fundación Venezuela Renace", color: "#ffffff" },
  GRIS: { nombre: "GRIS", desc: "Sin etiqueta (Pendiente evaluación Comisión Presidencial de Habitabilidad)", emisor: "Pendiente CPH", color: "#64748b" },
  NEGRO: { nombre: "NEGRO", desc: "Colapso / Demolición (histórico)", emisor: "Comisión Presidencial de Habitabilidad", color: "#0f172a" }
};

export function normalizarPorcentaje(valor) {
  if (valor === null || valor === undefined || valor === "") return 0;
  const texto = String(valor).trim();
  const num = Number(texto.replace("%", "").replace(",", ".").trim());
  if (Number.isNaN(num)) return 0;
  const pct = num > 0 && num < 1 && !texto.includes("%") ? num * 100 : num;
  return Number(Math.min(100, Math.max(0, pct)).toFixed(2));
}

const ORDEN_SEVERIDAD_ETQ = ["NEGRO", "ROJO", "AMARILLO", "VERDE", "BLANCA", "GRIS"];

export function detectarEtiqueta(textoRaw, certificadoRaw = "") {
  const txt = String(textoRaw || "").toUpperCase().trim();
  const cert = String(certificadoRaw || "").trim();
  let clase = "GRIS";
  let textoBase = "SIN ETIQUETA (GRIS)";

  if (!txt || txt === "SIN ETIQUETA" || txt === "NEUTRO" || txt.includes("GRIS") || txt.includes("SIN EVALU") || txt.includes("SIN INSPEC")) {
    clase = "GRIS";
    textoBase = "SIN ETIQUETA (GRIS)";
  } else if (txt.includes("ROJ")) {
    clase = "ROJO";
    textoBase = "ROJA (CPH)";
  } else if (txt.includes("AMARILL")) {
    clase = "AMARILLO";
    textoBase = "AMARILLA (CPH)";
  } else if (txt.includes("VERD")) {
    clase = "VERDE";
    textoBase = "VERDE (CPH)";
  } else if (txt.includes("BLANC")) {
    clase = "BLANCA";
    textoBase = "BLANCA (Cert. FVR)";
  } else if (txt.includes("NEGR")) {
    clase = "NEGRO";
    textoBase = "NEGRO";
  }

  const texto = cert && clase !== "GRIS" ? `${textoBase} · N° ${cert}` : textoBase;
  const emisor = DEFINICION_ETIQUETAS[clase]?.emisor || "Pendiente CPH";
  return { texto, clase, emisor };
}

export function normalizarEtiquetasObra(rawArr, semaforoRaw = "", evalTextoRaw = "") {
  const set = new Set();

  if (Array.isArray(rawArr) && rawArr.length > 0) {
    for (const item of rawArr) {
      const up = String(item || "").toUpperCase().trim();
      if (ORDEN_SEVERIDAD_ETQ.includes(up)) set.add(up);
      else if (up.includes("ROJ")) set.add("ROJO");
      else if (up.includes("AMARILL")) set.add("AMARILLO");
      else if (up.includes("VERD")) set.add("VERDE");
      else if (up.includes("BLANC")) set.add("BLANCA");
      else if (up.includes("NEGR")) set.add("NEGRO");
      else if (up.includes("GRIS")) set.add("GRIS");
    }
  }

  if (set.size === 0) {
    const combo = `${String(semaforoRaw || "")} ${String(evalTextoRaw || "")}`.toUpperCase();
    if (/\bNEGR[OA]S?\b/.test(combo)) set.add("NEGRO");
    if (/\bROJ[OA]S?\b/.test(combo)) set.add("ROJO");
    if (/\bAMARILL[OA]S?\b/.test(combo)) set.add("AMARILLO");
    if (/\bVERDES?\b/.test(combo)) set.add("VERDE");
    if (/\bBLANC[OA]S?\b/.test(combo)) set.add("BLANCA");
  }

  if (set.size > 1 && set.has("GRIS")) set.delete("GRIS");
  if (set.size === 0) set.add("GRIS");

  return ORDEN_SEVERIDAD_ETQ.filter((k) => set.has(k));
}

export function formatearEtiquetasTexto(etiquetasClase = [], certRaw = "") {
  const lista = Array.isArray(etiquetasClase) && etiquetasClase.length ? etiquetasClase : ["GRIS"];
  const cert = String(certRaw || "").trim();
  if (lista.length === 1) {
    return detectarEtiqueta(lista[0], cert).texto;
  }
  const nombres = lista.map((k) => DEFINICION_ETIQUETAS[k]?.nombre || k);
  const base = `${nombres.join(" / ")} (CPH)`;
  return cert ? `${base} · N° ${cert}` : base;
}

function enteroPos(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function numeroOpcional(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function calcularAvanceDesdeBloques(bloques = []) {
  if (!Array.isArray(bloques) || bloques.length === 0) return 0;

  const items = bloques.map((b) => {
    const tot = enteroPos(b.unidades_total);
    const sinInt = enteroPos(b.unidades_sin_intervenir);
    const culm = enteroPos(b.unidades_culminadas);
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

function calcularConteoViviendas(bloques = [], aptosObra = 0, casasObra = 0) {
  let total = 0;
  let aptosEnBloques = 0;
  let casasEnBloques = 0;
  let modulosEnBloques = 0;
  let sinIntervenir = 0;
  let enEjecucion = 0;
  let culminadas = 0;
  let entregadas = 0;
  let intervenidas = 0;
  let porIntervenir = 0;

  for (const b of bloques || []) {
    const tipo = String(b.tipo_unidad || "Edificio").toLowerCase();
    const tot = enteroPos(b.unidades_total);
    const sinInt = enteroPos(b.unidades_sin_intervenir);
    const ejec = enteroPos(b.unidades_en_ejecucion);
    const culm = enteroPos(b.unidades_culminadas);
    const entr = Math.min(culm, enteroPos(b.unidades_entregadas));
    const interv = ejec + culm;
    const porInt = Math.max(0, tot - sinInt - interv);

    if (tipo.includes("casa")) casasEnBloques += tot;
    else aptosEnBloques += tot;

    modulosEnBloques += enteroPos(b.n_modulos);

    total += tot;
    sinIntervenir += sinInt;
    enEjecucion += ejec;
    culminadas += culm;
    entregadas += entr;
    intervenidas += interv;
    porIntervenir += porInt;
  }

  const totalGeneral = aptosObra + casasObra;
  const totalReferencial = total > 0 ? total : totalGeneral;
  const pendientesEntregar = Math.max(0, culminadas - entregadas);

  return {
    tieneDetalleBloques: total > 0,
    total: totalReferencial,
    totalGeneral,
    totalBloques: total,
    aptosEnBloques,
    casasEnBloques,
    modulosEnBloques,
    sinIntervenir,
    porIntervenir,
    intervenidas,
    enEjecucion,
    culminadas,
    entregadas,
    pendientesEntregar
  };
}

function ordenarAvancesDesc(lista = []) {
  return [...lista].sort((a, b) => {
    const fa = String(a.fecha || "");
    const fb = String(b.fecha || "");
    if (fb !== fa) return fb.localeCompare(fa);
    return (Number(b.id) || 0) - (Number(a.id) || 0);
  });
}

export function mapObraReal(
  raw,
  {
    resumen = null,
    contratistaObj = null,
    inspectoraObj = null,
    supervisorObj = null,
    supervisoresAsignados = [],
    componentes = [],
    avances = [],
    adjuntos = [],
    bloques = []
  } = {}
) {
  const estado = normalizarEstadoVE(raw.estado_geografico || "CARACAS");

  const listaComponentes = componentes.map((c) => ({
    id: c.id,
    nombre: c.nombre || c.tipo || "Componente",
    tipo: c.tipo || "General",
    unidades: Number(c.unidades) || 0,
    porcentaje: normalizarPorcentaje(c.avance_pct)
  }));

  const avancesReales = ordenarAvancesDesc(
    (avances || []).filter(
      (a) =>
        String(a.tipo_reporte || "").toUpperCase() !== "ANCLA_FOTO" &&
        String(a.descripcion || "").trim() !== "Registro de evidencia fotográfica"
    )
  );

  const avancesValidados = avancesReales.filter(
    (a) => String(a.validacion || "").toLowerCase() === "validado"
  );
  const avancesPendientes = avancesReales.filter(
    (a) => !a.validacion || String(a.validacion).toLowerCase() === "pendiente"
  );

  const ultimoValidado = avancesValidados[0] || null;
  const previoValidado = avancesValidados.length > 1 ? avancesValidados[1] : null;
  const ultimoAvanceCualquiera = avancesReales[0] || null;

  const pctBloques = calcularAvanceDesdeBloques(bloques);
  const pctUltimoValidado = ultimoValidado ? normalizarPorcentaje(ultimoValidado.avance_acumulado_pct) : null;

  let pct = 0;
  let fuenteAvance = "SIN_REPORTE";

  const tieneValidacionFormal =
    ultimoValidado &&
    ["DIRECTOR_GENERAL", "SUPER_ADMIN", "DIRECTOR_ESTADAL", "INSPECCION"].includes(
      String(ultimoValidado.nivel_validacion || "").toUpperCase()
    );

  if (tieneValidacionFormal) {
    pct = pctUltimoValidado;
    fuenteAvance = String(ultimoValidado.nivel_validacion || "VALIDADO").toUpperCase();
  } else if (bloques.length > 0 && pctBloques > 0) {
    pct = pctBloques;
    fuenteAvance = "BLOQUES";
  } else if (pctUltimoValidado !== null) {
    pct = pctUltimoValidado;
    fuenteAvance = "VALIDADO";
  } else {
    const candidatosPct = [
      resumen?.avance_validado_pct,
      raw.avance_fisico_general,
      raw.avance_referencial_seguimiento,
      raw.pct_avance,
      raw.avance_pct
    ];
    for (const cand of candidatosPct) {
      const val = normalizarPorcentaje(cand);
      if (val > 0) {
        pct = val;
        fuenteAvance = "RESUMEN";
        break;
      }
    }
    if (pct === 0 && listaComponentes.length > 0) {
      const sumaComp = listaComponentes.reduce((acc, c) => acc + c.porcentaje, 0);
      pct = Number((sumaComp / listaComponentes.length).toFixed(2));
      fuenteAvance = "COMPONENTES";
    }
  }

  const deltaSemanal =
    ultimoValidado && previoValidado
      ? Number(
          (
            normalizarPorcentaje(ultimoValidado.avance_acumulado_pct) -
            normalizarPorcentaje(previoValidado.avance_acumulado_pct)
          ).toFixed(2)
        )
      : null;

  let diasSinReporte = null;
  if (ultimoAvanceCualquiera?.fecha) {
    const [y, m, d] = String(ultimoAvanceCualquiera.fecha).slice(0, 10).split("-").map(Number);
    if (y && m && d) {
      const fUlt = new Date(y, m - 1, d);
      const hoy = new Date();
      const hoySinHora = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
      diasSinReporte = Math.max(0, Math.round((hoySinHora.getTime() - fUlt.getTime()) / 86400000));
    }
  }

  const certObra = String(raw.numero_certificado_etiqueta || "").trim();
  const etiquetasClase = normalizarEtiquetasObra(raw.etiquetas_semaforo, raw.semaforo, raw.evaluacion_texto);
  const clasePrincipal = etiquetasClase[0] || "GRIS";
  const etq = detectarEtiqueta(clasePrincipal, certObra);
  const textoEtiquetaFinal = formatearEtiquetasTexto(etiquetasClase, certObra);

  const [latDef, lngDef] = VE_COORDENADAS_ESTADOS[estado] || [10.4806, -66.9036];
  const latVal = numeroOpcional(raw.latitud) ?? numeroOpcional(ultimoAvanceCualquiera?.latitud);
  const lngVal = numeroOpcional(raw.longitud) ?? numeroOpcional(ultimoAvanceCualquiera?.longitud);
  const tieneGps = latVal !== null && lngVal !== null;

  const aptosRaw = Number(raw.n_apartamentos) || 0;
  const casasRaw = Number(raw.n_casas) || 0;
  const edificiosRaw = Number(raw.n_edificios) || 0;
  const instituciones = Number(raw.n_instituciones) || 0;
  const aulas = Number(raw.n_aulas) || 0;
  const personal = Number(raw.cantidad_personal) || 0;

  const viviendas = calcularConteoViviendas(bloques, aptosRaw, casasRaw);

  // Cuando el Ingeniero Supervisor carga edificios/casas, la sumatoria exacta manda en la Ficha
  const tieneBloques = Array.isArray(bloques) && bloques.length > 0;
  const edifsEnBloques = tieneBloques
    ? bloques.filter((b) => !String(b.tipo_unidad || "Edificio").toLowerCase().includes("casa")).length
    : 0;
  const aptos = tieneBloques && viviendas.totalBloques > 0 ? viviendas.aptosEnBloques : aptosRaw;
  const casas = tieneBloques && viviendas.totalBloques > 0 ? viviendas.casasEnBloques : casasRaw;
  const edificios = tieneBloques && edifsEnBloques > 0 ? edifsEnBloques : edificiosRaw;
  const modulos = tieneBloques && viviendas.modulosEnBloques > 0 ? viviendas.modulosEnBloques : enteroPos(raw.n_modulos);
  const totalViviendas = aptos + casas;

  const sumaFamiliasBloques = bloques.reduce((acc, b) => acc + enteroPos(b.familias), 0);
  const sumaPersonasBloques = bloques.reduce((acc, b) => acc + enteroPos(b.personas), 0);

  const listaBloques = bloques.map((b, idx) => {
    const cert = String(b.numero_certificado || "").trim();
    const bEtq = detectarEtiqueta(b.etiqueta_habitabilidad, cert);
    const totU = enteroPos(b.unidades_total);
    const sinIntU = enteroPos(b.unidades_sin_intervenir);
    const ejecU = enteroPos(b.unidades_en_ejecucion);
    const culm = enteroPos(b.unidades_culminadas);
    const entr = Math.min(culm, enteroPos(b.unidades_entregadas));
    const pendEnt = Math.max(0, culm - entr);
    const porIntU = Math.max(0, totU - sinIntU - (ejecU + culm));
    const nMod = enteroPos(b.n_modulos);
    const bLat = numeroOpcional(b.latitud);
    const bLng = numeroOpcional(b.longitud);
    const avNumB = normalizarPorcentaje(b.avance_fisico_bloque);
    const modTxt = nMod > 0 ? ` · ${nMod} mód.` : "";
    const resumenEntrega = culm > 0 ? ` · Culm: ${culm} / Entr: ${entr} (Pend: ${pendEnt})` : "";

    return {
      id: b.id,
      tipoUnidad: b.tipo_unidad || "Edificio",
      bloque: b.bloque || `Edificación ${idx + 1}`,
      etiqueta: bEtq.texto,
      etiquetaClase: bEtq.clase,
      emisorEtiqueta: bEtq.emisor,
      numeroCertificado: cert || "—",
      fechaInspeccion: b.fecha_inspeccion_habitabilidad || null,
      fechaUltimaEntrega: b.fecha_ultima_entrega || null,
      clasificacion: b.clasificacion_detallada || "—",
      sector: b.sector_informe || "—",
      avanceTexto: b.avance_fisico_bloque || "—",
      avanceNum: avNumB,
      unidadesTotal: totU,
      sinIntervenir: sinIntU,
      porIntervenir: porIntU,
      enEjecucion: ejecU,
      modulos: nMod,
      culminadas: culm,
      entregadas: entr,
      pendientesEntregar: pendEnt,
      familias: enteroPos(b.familias),
      personas: enteroPos(b.personas),
      familiasCarpas: enteroPos(b.familias_carpas),
      personasCarpas: enteroPos(b.personas_carpas),
      familiasRefugio: enteroPos(b.familias_refugio_solidario),
      personasRefugio: enteroPos(b.personas_refugio_solidario),
      familiasCampamento: enteroPos(b.familias_campamento),
      personasCampamento: enteroPos(b.personas_campamento),
      familiasEnViviendas: enteroPos(
        b.familias_en_viviendas !== undefined && b.familias_en_viviendas !== null
          ? b.familias_en_viviendas
          : /^\d+$/.test(String(b.situacion_familias || "").trim())
          ? b.situacion_familias
          : 0
      ),
      situacionFamilias: String(b.situacion_familias || "").trim(),
      emprendimientos: enteroPos(b.emprendimientos),
      comites: enteroPos(b.comites),
      localesComerciales: enteroPos(b.locales_comerciales),
      comuna: String(b.comuna || "").trim(),
      consejoComunal: String(b.consejo_comunal || "").trim(),
      condominio: String(b.condominio || "").trim(),
      lat: bLat,
      lng: bLng,
      tieneGps: bLat !== null && bLng !== null,
      hallazgos: `${b.hallazgos_tecnicos || "Sin hallazgos registrados."}${modTxt}${resumenEntrega}`
    };
  });

  const fotosTodasEtapas = adjuntos
    .filter(
      (a) =>
        !a.tipo ||
        String(a.tipo).toLowerCase().includes("imagen") ||
        String(a.tipo).toLowerCase().includes("foto") ||
        String(a.storage_path || "").startsWith("http")
    )
    .sort((a, b) => {
      const pA = a.es_principal ? 1 : 0;
      const pB = b.es_principal ? 1 : 0;
      if (pB !== pA) return pB - pA;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    })
    .map((a) => ({
      id: Number(a.id) || null,
      url: a.storage_path,
      leyenda: a.nombre || "Evidencia de obra",
      etapa: String(a.etapa || "durante").toLowerCase(),
      bloqueId: a.bloque_id ? Number(a.bloque_id) : null,
      categoria: a.categoria_foto || "General",
      subidoPor: a.subido_por_nombre || "",
      subidoRol: a.subido_por_rol || "",
      createdAt: a.created_at || null,
      esPrincipal: Boolean(a.es_principal),
      mostrarEnFicha: a.mostrar_en_ficha !== false
    }))
    .filter((f) => Boolean(f.url));

  const fotosPorEtapa = {
    antes: fotosTodasEtapas.filter((f) => f.etapa === "antes"),
    durante: fotosTodasEtapas.filter((f) => f.etapa === "durante"),
    despues: fotosTodasEtapas.filter((f) => f.etapa === "despues")
  };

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
      id: Number(a.id) || null,
      url: a.storage_path,
      leyenda: a.nombre || "Evidencia de obra",
      etapa: String(a.etapa || "durante").toLowerCase(),
      bloqueId: a.bloque_id ? Number(a.bloque_id) : null,
      categoria: a.categoria_foto || "General",
      esPrincipal: Boolean(a.es_principal)
    }))
    .filter((f) => Boolean(f.url));

  const codigoVisible = raw.nro_seguimiento
    ? `SEG-${String(raw.nro_seguimiento).padStart(3, "0")}`
    : `OBR-${raw.id}`;

  const REGEX_PREF_MP = /^(ING\.?|INGENIER[OA]\.?|ARQ\.?|ARQUITECT[OA]\.?|TSU\.?|LIC\.?|LICENCIAD[OA]\.?|TEC\.?|T[EÉ]CNIC[OA]\.?|ESP\.?|MGS\.?|DR\.?|DRA\.?|ABG\.?|SOC\.?|ECON\.?)\s+/i;
  const fmtTituloProf = (v) => {
    const t = String(v || "").trim();
    if (!t || /^por\s+asignar$/i.test(t) || t === "—") return t || "Por asignar";
    return t
      .split(/\s*\/\s*/)
      .map((p) => {
        const clean = p.trim().replace(/\s+/g, " ");
        if (!clean) return "";
        const m = clean.match(REGEX_PREF_MP);
        if (m) {
          const baseP = m[1].toUpperCase().replace(/\./g, "");
          const pref = baseP.startsWith("INGENIER") ? "ING." : baseP.startsWith("ARQUITECT") ? "ARQ." : baseP.startsWith("LICENCIAD") ? "LIC." : baseP.startsWith("TECNIC") || baseP.startsWith("TÉCNIC") ? "TEC." : `${baseP}.`;
          const resto = clean.slice(m[0].length).trim().toLocaleUpperCase("es-VE");
          return resto ? `${pref} ${resto}` : "";
        }
        const up = clean.toLocaleUpperCase("es-VE");
        return /IVAN[IY]\s+VALSINT/i.test(up) ? `ARQ. ${up}` : `ING. ${up}`;
      })
      .filter(Boolean)
      .join(" / ");
  };

  const listaSupervisores = Array.isArray(supervisoresAsignados) && supervisoresAsignados.length > 0
    ? supervisoresAsignados.map((s, idx) => ({
        id: Number(s.id),
        nombre: fmtTituloProf(s.nombre),
        cedula: s.cedula || null,
        telefono: s.telefono || "—",
        civ: s.civ || "—",
        profile_id: s.profile_id || null,
        esPrincipal: idx === 0 || Boolean(s.esPrincipal)
      }))
    : supervisorObj
    ? [{
        id: Number(supervisorObj.id),
        nombre: fmtTituloProf(supervisorObj.nombre),
        cedula: supervisorObj.cedula || null,
        telefono: supervisorObj.telefono || "—",
        civ: supervisorObj.civ || "—",
        profile_id: supervisorObj.profile_id || null,
        esPrincipal: true
      }]
    : [];

  const supPrincipalObj = listaSupervisores[0] || supervisorObj || null;
  const supervisoresIds = listaSupervisores.map((s) => s.id).filter(Boolean);
  const nombreSup =
    (listaSupervisores.length > 0
      ? listaSupervisores.map((s) => s.nombre).filter(Boolean).join(" / ")
      : null) ||
    (raw.ingeniero_supervisor_nombre ? fmtTituloProf(raw.ingeniero_supervisor_nombre) : null) ||
    "Por asignar";
  const tlfSup =
    (listaSupervisores.length > 0
      ? listaSupervisores.map((s) => s.telefono).filter((t) => t && t !== "—").join(" / ")
      : null) ||
    raw.ingeniero_supervisor_telefono ||
    "—";
  const civSup =
    (listaSupervisores.length > 0
      ? listaSupervisores.map((s) => s.civ).filter((c) => c && c !== "—").join(" / ")
      : null) ||
    supPrincipalObj?.civ ||
    "—";

  const categoriaObra = String(raw.categoria_obra || "Habitabilidad");
  const usoEdificacion = String(raw.uso_edificacion || raw.tipologia || "— Sin uso —");

  return {
    id: raw.id,
    codigo: codigoVisible,
    nombre: String(raw.nombre || "Obra sin nombre"),
    objeto: String(raw.objeto || "—"),
    estatus: String(raw.estado_obra || "SIN REPORTE"),
    categoriaObra,
    usoEdificacion,
    tipologia: `${categoriaObra} · ${usoEdificacion}`,
    etiqueta: textoEtiquetaFinal,
    etiquetaClase: clasePrincipal,
    etiquetasClase,
    esMixta: etiquetasClase.length > 1,
    emisorEtiqueta: raw.emisor_etiqueta || etq.emisor,
    numeroCertificadoEtiqueta: certObra,
    evaluacionTexto: String(raw.evaluacion_texto || "—"),
    ubicacion: {
      estado,
      municipioParroquia: String(raw.municipio_parroquia || "—"),
      referencia: String(raw.ubicacion_referencia || "—"),
      lat: tieneGps ? latVal : latDef,
      lng: tieneGps ? lngVal : lngDef,
      latExacta: latVal,
      lngExacta: lngVal,
      esCoordenadaExacta: tieneGps
    },
    actores: {
      contratistaId: raw.contratista_id ?? null,
      inspectoraId: raw.empresa_inspeccion_id ?? null,
      supervisorCatalogoId: supPrincipalObj?.id ?? raw.supervisor_catalogo_id ?? null,
      supervisoresIds,
      supervisores: listaSupervisores,
      ingenieroSupervisorId: raw.ingeniero_supervisor_id ?? supPrincipalObj?.profile_id ?? null,
      ingenieroSupervisor: String(nombreSup),
      ingenieroSupervisorTelefono: String(tlfSup),
      ingenieroSupervisorCiv: String(civSup),
      contratista: String(contratistaObj?.nombre || resumen?.contratista || "Por asignar"),
      rif: String(contratistaObj?.rif || "—"),
      representante: String(contratistaObj?.representante || "—"),
      contratistaResidenteBase: String(contratistaObj?.ingeniero_residente || "—"),
      inspectora: String(inspectoraObj?.nombre || resumen?.empresa_inspeccion || "—"),
      inspectoraRif: String(inspectoraObj?.rif || "—"),
      inspectoraRepresentante: String(inspectoraObj?.representante || "—"),
      inspectoraTelefonos: String(inspectoraObj?.telefonos || "—"),
      inspectoraCorreos: String(inspectoraObj?.correos || "—"),
      inspector: String(raw.inspector_contacto || "—"),
      inspectorTelefono: String(raw.inspector_telefono || "—"),
      inspectorProfesion: String(raw.inspector_profesion || "—"),
      personalGerenciaTecnica: String(raw.personal_gerencia_tecnica || "—"),
      residente: String(raw.residente_nombre || contratistaObj?.ingeniero_residente || "—"),
      residenteCiv: String(raw.residente_civ || contratistaObj?.ingeniero_residente_civ || "—"),
      residenteTelefono: String(raw.residente_telefono || contratistaObj?.ingeniero_residente_telefono || "—"),
      vocera: String(raw.vocera_comunal || "—"),
      telefonoVocera: String(raw.vocera_telefono || "—")
    },
    cronograma: {
      inicio: String(raw.fecha_inicio || "Por definir"),
      culminacion: String(raw.fecha_culminacion || "Por definir"),
      proyectada: String(raw.fecha_culminacion_proyectada || "Por definir"),
      proyectadaValidada: Boolean(raw.fecha_proyectada_validada),
      entrega: String(raw.fecha_entrega || "Por definir"),
      entregaFijadaPor: String(raw.fecha_entrega_fijada_por || ""),
      nota: String(raw.cronograma_nota || "—"),
      ultimoAvance: String(ultimoValidado?.fecha || resumen?.ultimo_avance || ultimoAvanceCualquiera?.fecha || "—")
    },
    metricas: {
      avanceNum: pct,
      avanceTexto: `${pct.toFixed(2).replace(".", ",")}%`,
      avanceBloquesNum: pctBloques,
      fuenteAvance,
      deltaSemanal,
      diasSinReporte,
      pendientesValidacion: avancesPendientes.length,
      apartamentos: aptos,
      edificios,
      modulos,
      casas,
      totalViviendas,
      instituciones,
      aulas,
      personal: personal || enteroPos(ultimoValidado?.personal_reportado),
      frentesTrabajoCantidad: enteroPos(raw.cantidad_frentes_trabajo) || enteroPos(ultimoValidado?.cantidad_frentes_trabajo),
      trabajadoresComunidad: enteroPos(raw.trabajadores_comunidad) || enteroPos(ultimoValidado?.trabajadores_comunidad),
      viviendas,
      nComponentes: Number(resumen?.n_componentes ?? componentes.length),
      familias: sumaFamiliasBloques > 0 ? sumaFamiliasBloques : (Number(raw.familias_beneficiadas) || totalViviendas),
      habitantes: sumaPersonasBloques > 0 ? sumaPersonasBloques : (Number(raw.habitantes_beneficiados) || 0)
    },
    comunitario: {
      fechaInspeccion: raw.fecha_inspeccion_habitabilidad || listaBloques.find((b) => b.fechaInspeccion)?.fechaInspeccion || null,
      situacionFamilias: String(raw.situacion_familias || "").trim(),
      familiasEnViviendas: (() => {
        const sumaBlq = listaBloques.reduce((acc, b) => acc + (Number(b.familiasEnViviendas) || 0), 0);
        if (sumaBlq > 0) return sumaBlq;
        if (raw.familias_en_viviendas !== undefined && raw.familias_en_viviendas !== null) {
          return enteroPos(raw.familias_en_viviendas);
        }
        return /^\d+$/.test(String(raw.situacion_familias || "").trim()) ? enteroPos(raw.situacion_familias) : 0;
      })(),
      comuna: String(raw.comuna || "").trim(),
      consejoComunal: String(raw.consejo_comunal || "").trim(),
      condominio: String(raw.condominio || "").trim(),
      familiasCarpas: listaBloques.reduce((acc, b) => acc + b.familiasCarpas, 0),
      personasCarpas: listaBloques.reduce((acc, b) => acc + b.personasCarpas, 0),
      familiasRefugio: listaBloques.reduce((acc, b) => acc + b.familiasRefugio, 0),
      personasRefugio: listaBloques.reduce((acc, b) => acc + b.personasRefugio, 0),
      familiasCampamento: listaBloques.reduce((acc, b) => acc + b.familiasCampamento, 0),
      personasCampamento: listaBloques.reduce((acc, b) => acc + b.personasCampamento, 0),
      emprendimientos: listaBloques.reduce((acc, b) => acc + b.emprendimientos, 0),
      comites: listaBloques.reduce((acc, b) => acc + b.comites, 0),
      localesComerciales: listaBloques.reduce((acc, b) => acc + b.localesComerciales, 0)
    },
    tecnico: {
      frentesTrabajo: String(raw.frentes_trabajo || ultimoValidado?.descripcion || ultimoAvanceCualquiera?.descripcion || "—"),
      actividadesValidadas: String(
        raw.actividades_ejecucion_validadas ||
        ultimoValidado?.actividades_ejecucion ||
        ultimoValidado?.descripcion ||
        ""
      ).trim(),
      trello: raw.trello_tarjeta ? `#${raw.trello_tarjeta}` : "—"
    },
    componentes: listaComponentes,
    avancesRecientes: avancesReales.slice(0, 25),
    avancesValidados: avancesValidados.slice(0, 25),
    bloques: listaBloques,
    fotoPrincipal: urlsFotos[0]?.url || null,
    galeriaFotos: urlsFotos.slice(1, 7),
    fotosPorEtapa,
    todasLasFotos: fotosTodasEtapas
  };
}
