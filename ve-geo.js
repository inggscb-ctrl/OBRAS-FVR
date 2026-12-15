// ve-geo.js — Catálogo Oficial de Venezuela en Cascada (24 Estados → 335 Municipios → 1.136+ Parroquias) + Caché Offline

const CACHE_PARROQUIAS_KEY = "fvr_ve_parroquias_catalogo_v1";

const FUENTES_PARROQUIAS_VE = [
  "https://cdn.jsdelivr.net/gh/zokeber/venezuela-json@master/venezuela.json",
  "https://cdn.jsdelivr.net/gh/CodersVenezuela/Venezuela-JSON@master/venezuela.json",
  "https://raw.githubusercontent.com/zokeber/venezuela-json/master/venezuela.json"
];

export const VE_ESTADOS_ETIQUETAS = {
  "AMAZONAS": "Amazonas",
  "ANZOATEGUI": "Anzoátegui",
  "APURE": "Apure",
  "ARAGUA": "Aragua",
  "BARINAS": "Barinas",
  "BOLIVAR": "Bolívar",
  "CARABOBO": "Carabobo",
  "CARACAS": "Caracas (Distrito Capital)",
  "COJEDES": "Cojedes",
  "DELTA AMACURO": "Delta Amacuro",
  "FALCON": "Falcón",
  "GUARICO": "Guárico",
  "LA GUAIRA": "La Guaira",
  "LARA": "Lara",
  "MERIDA": "Mérida",
  "MIRANDA": "Miranda",
  "MONAGAS": "Monagas",
  "NUEVA ESPARTA": "Nueva Esparta",
  "PORTUGUESA": "Portuguesa",
  "SUCRE": "Sucre",
  "TACHIRA": "Táchira",
  "TRUJILLO": "Trujillo",
  "YARACUY": "Yaracuy",
  "ZULIA": "Zulia"
};

export const VE_COORDENADAS_ESTADOS = {
  "AMAZONAS": [5.6639, -67.6236],
  "ANZOATEGUI": [10.1362, -64.6862],
  "APURE": [7.8878, -67.4724],
  "ARAGUA": [10.2469, -67.5958],
  "BARINAS": [8.6226, -70.2075],
  "BOLIVAR": [8.1292, -63.5409],
  "CARABOBO": [10.1620, -68.0077],
  "CARACAS": [10.4806, -66.9036],
  "DISTRITO CAPITAL": [10.4806, -66.9036],
  "COJEDES": [9.6612, -68.5827],
  "DELTA AMACURO": [9.0622, -62.0500],
  "FALCON": [11.4045, -69.6734],
  "GUARICO": [9.9115, -67.3538],
  "LA GUAIRA": [10.5945, -66.9520],
  "LARA": [10.0678, -69.3474],
  "MERIDA": [8.5897, -71.1561],
  "MIRANDA": [10.4950, -66.8250],
  "MONAGAS": [9.7457, -63.1832],
  "NUEVA ESPARTA": [11.0297, -63.8628],
  "PORTUGUESA": [9.0418, -69.7421],
  "SUCRE": [10.4539, -64.1826],
  "TACHIRA": [7.7669, -72.2250],
  "TRUJILLO": [9.3667, -70.4369],
  "YARACUY": [10.3399, -68.7425],
  "ZULIA": [10.6545, -71.6406]
};

export const VE_MUNICIPIOS_POR_ESTADO = {
  "AMAZONAS": [
    "Alto Orinoco", "Atabapo", "Atures", "Autana", "Manapiare", "Maroa", "Río Negro"
  ],
  "ANZOATEGUI": [
    "Anaco", "Aragua", "Diego Bautista Urbaneja", "Fernando de Peñalver", "Francisco del Carmen Carvajal",
    "Francisco de Miranda", "Guanta", "Independencia", "José Gregorio Monagas", "Juan Antonio Sotillo",
    "Juan Manuel Cajigal", "Libertad", "Manuel Ezequiel Bruzual", "Pedro María Freites", "Píritu",
    "San José de Guanipa", "San Juan de Capistrano", "Santa Ana", "Simón Bolívar", "Simón Rodríguez",
    "Sir Arthur McGregor"
  ],
  "APURE": [
    "Achaguas", "Biruaca", "Muñoz", "Páez", "Pedro Camejo", "Rómulo Gallegos", "San Fernando"
  ],
  "ARAGUA": [
    "Bolívar", "Camatagua", "Francisco Linares Alcántara", "Girardot", "José Ángel Lamas",
    "José Félix Ribas", "José Rafael Revenga", "Libertador", "Mario Briceño Iragorry", "Ocumare de la Costa de Oro",
    "San Casimiro", "San Sebastián", "Santiago Mariño", "Santos Michelena", "Sucre", "Tovar",
    "Urdaneta", "Zamora"
  ],
  "BARINAS": [
    "Alberto Arvelo Torrealba", "Andrés Eloy Blanco", "Antonio José de Sucre", "Arismendi", "Barinas",
    "Bolívar", "Cruz Paredes", "Ezequiel Zamora", "Obispos", "Pedraza", "Rojas", "Sosa"
  ],
  "BOLIVAR": [
    "Angostura del Orinoco", "Bolivariano Angostura", "Caroní", "Cedeño", "El Callao", "Gran Sabana",
    "Padre Pedro Chien", "Piar", "Roscio", "Sifontes", "Sucre"
  ],
  "CARABOBO": [
    "Bejuma", "Carlos Arvelo", "Diego Ibarra", "Guacara", "Juan José Mora", "Libertador",
    "Los Guayos", "Miranda", "Montalbán", "Naguanagua", "Puerto Cabello", "San Diego",
    "San Joaquín", "Valencia"
  ],
  "CARACAS": [
    "Libertador"
  ],
  "COJEDES": [
    "Anzoátegui", "Ezequiel Zamora", "Girardot", "Lima Blanco", "Pao de San Juan Bautista",
    "Ricaurte", "Rómulo Gallegos", "Tinaco", "Tinaquillo"
  ],
  "DELTA AMACURO": [
    "Antonio Díaz", "Casacoima", "Pedernales", "Tucupita"
  ],
  "FALCON": [
    "Acosta", "Bolívar", "Buchivacoa", "Cacique Manaure", "Carirubana", "Colina", "Dabajuro",
    "Democracia", "Falcón", "Federación", "Jacura", "José Laurencio Silva", "Los Taques",
    "Mauroa", "Miranda", "Monseñor Iturriza", "Palmasola", "Petit", "Píritu", "San Francisco",
    "Sucre", "Tocópero", "Unión", "Urumaco", "Zamora"
  ],
  "GUARICO": [
    "Camaguán", "Chaguaramas", "El Socorro", "Francisco de Miranda", "José Félix Ribas",
    "José Tadeo Monagas", "Juan Germán Roscio", "Julián Mellado", "Las Mercedes (Juan José Rondón)",
    "Leonardo Infante", "Ortiz", "Pedro Zaraza", "San Gerónimo de Guayabal",
    "San José de Guaribe", "Santa María de Ipire"
  ],
  "LA GUAIRA": [
    "Vargas"
  ],
  "LARA": [
    "Andrés Eloy Blanco", "Crespo", "Iribarren", "Jiménez", "Morán", "Palavecino",
    "Simón Planas", "Torres", "Urdaneta"
  ],
  "MERIDA": [
    "Alberto Adriani", "Andrés Bello", "Antonio Pinto Salinas", "Aricagua", "Arzobispo Chacón",
    "Campo Elías", "Caracciolo Parra Olmedo", "Cardenal Quintero", "Guaraque", "Julio César Salas",
    "Justo Briceño", "Libertador", "Miranda", "Obispo Ramos de Lora", "Padre Noguera",
    "Pueblo Llano", "Rangel", "Rivas Dávila", "Santos Marquina", "Sucre", "Tovar",
    "Tulio Febres Cordero", "Zea"
  ],
  "MIRANDA": [
    "Acevedo", "Andrés Bello", "Baruta", "Brión", "Buroz", "Carrizal", "Chacao",
    "Cristóbal Rojas", "El Hatillo", "Guaicaipuro", "Independencia", "Lander",
    "Los Salias", "Páez", "Paz Castillo", "Pedro Gual", "Plaza", "Simón Bolívar",
    "Sucre", "Urdaneta", "Zamora"
  ],
  "MONAGAS": [
    "Acosta", "Aguasay", "Bolívar", "Caripe", "Cedeño", "Ezequiel Zamora", "Libertador",
    "Maturín", "Piar", "Punceres", "Santa Bárbara", "Sotillo", "Uracoa"
  ],
  "NUEVA ESPARTA": [
    "Antolín del Campo", "Arismendi", "Díaz", "García", "Gómez", "Maneiro",
    "Marcano", "Mariño", "Península de Macanao", "Tubores", "Villalba"
  ],
  "PORTUGUESA": [
    "Agua Blanca", "Araure", "Esteller", "Guanare", "Guanarito", "Monseñor José Vicente de Unda",
    "Ospino", "Páez", "Papelón", "San Genaro de Boconoíto", "San Rafael de Onoto",
    "Santa Rosalía", "Sucre", "Turén"
  ],
  "SUCRE": [
    "Andrés Eloy Blanco", "Andrés Mata", "Arismendi", "Benítez", "Bermúdez", "Bolívar",
    "Cajigal", "Cruz Salmerón Acosta", "Libertador", "Mariño", "Mejía", "Montes",
    "Ribero", "Sucre", "Valdez"
  ],
  "TACHIRA": [
    "Andrés Bello", "Antonio Rómulo Costa", "Ayacucho", "Bolívar", "Cárdenas", "Córdoba",
    "Fernández Feo", "Francisco de Miranda", "García de Hevia", "Guásimos", "Independencia",
    "Jáuregui", "José María Vargas", "Junín", "Libertad", "Libertador", "Lobatera",
    "Michelena", "Panamericano", "Pedro María Ureña", "Rafael Urdaneta", "Samuel Darío Maldonado",
    "San Cristóbal", "San Judas Tadeo", "Seboruco", "Simón Rodríguez", "Sucre", "Torbes", "Uribante"
  ],
  "TRUJILLO": [
    "Andrés Bello", "Boconó", "Bolívar", "Candelaria", "Carache", "Escuque",
    "José Felipe Márquez Cañizalez", "Juan Vicente Campo Elías", "La Ceiba", "Miranda",
    "Monte Carmelo", "Motatán", "Pampán", "Pampanito", "Rafael Rangel",
    "San Rafael de Carvajal", "Sucre", "Trujillo", "Urdaneta", "Valera"
  ],
  "YARACUY": [
    "Arístides Bastidas", "Bolívar", "Bruzual", "Cocorote", "Independencia", "José Antonio Páez",
    "La Trinidad", "Manuel Monge", "Nirgua", "Peña", "San Felipe", "Sucre", "Urachiche", "Veroes"
  ],
  "ZULIA": [
    "Almirante Padilla", "Baralt", "Cabimas", "Catatumbo", "Colón", "Francisco Javier Pulgar",
    "Guajira", "Jesús Enrique Lossada", "Jesús María Semprún", "La Cañada de Urdaneta",
    "Lagunillas", "Machiques de Perijá", "Mara", "Maracaibo", "Miranda", "Rosario de Perijá",
    "San Francisco", "Santa Rita", "Simón Bolívar", "Sucre", "Valmore Rodríguez"
  ]
};

// Base integrada inmediata (funciona incluso 100% offline desde el primer segundo) para estados prioritarios;
// el catálogo completo de los 24 estados (1.136+ parroquias) se descarga y cachea automáticamente en localStorage.
const VE_PARROQUIAS_BASE_LOCAL = {
  "CARACAS": {
    "LIBERTADOR": [
      "23 de Enero", "Altagracia", "Antímano", "Caricuao", "Catedral", "Coche",
      "El Junquito", "El Paraíso", "El Recreo", "El Valle", "La Candelaria",
      "La Pastora", "La Vega", "Macarao", "San Agustín", "San Bernardino",
      "San José", "San Juan", "San Pedro", "Santa Rosalía", "Santa Teresa", "Sucre"
    ]
  },
  "LA GUAIRA": {
    "VARGAS": [
      "Caraballeda", "Carayaca", "Carlos Soublette", "Caruao", "Catia La Mar",
      "El Junko", "La Guaira", "Macuto", "Maiquetía", "Naiguatá", "Urimare"
    ]
  },
  "MIRANDA": {
    "ACEVEDO": ["Aragüita", "Arévalo González", "Capaya", "Caucagua", "El Café", "Marizapa", "Panaquire", "Ribas"],
    "ANDRES BELLO": ["Cumbo", "San José de Barlovento"],
    "BARUTA": ["El Cafetal", "Las Minas de Baruta", "Nuestra Señora del Rosario de Baruta"],
    "BRION": ["Curiepe", "Higuerote", "Tacarigua de Brión"],
    "BUROZ": ["Mamporal"],
    "CARRIZAL": ["Carrizal"],
    "CHACAO": ["Chacao"],
    "CRISTOBAL ROJAS": ["Charallave", "Las Brisas"],
    "EL HATILLO": ["El Hatillo"],
    "GUAICAIPURO": ["Altagracia de la Montaña", "Cecilio Acosta", "El Jarillo", "Los Teques", "Paracotos", "San Pedro", "Tácata"],
    "INDEPENDENCIA": ["El Cartanal", "Santa Teresa del Tuy"],
    "LANDER": ["La Democracia", "Ocumare del Tuy", "Santa Bárbara"],
    "LOS SALIAS": ["San Antonio de los Altos"],
    "PAEZ": ["El Guapo", "Paparo", "Río Chico", "San Fernando del Guapo", "Tacarigua de la Laguna"],
    "PAZ CASTILLO": ["Santa Lucía"],
    "PEDRO GUAL": ["Cúpira", "Machurucuto"],
    "PLAZA": ["Guarenas"],
    "SIMON BOLIVAR": ["San Antonio de Yare", "San Francisco de Yare"],
    "SUCRE": ["Caucagüita", "Fila de Mariches", "La Dolorita", "Leoncio Martínez", "Petare"],
    "URDANETA": ["Cúa", "Nueva Cúa"],
    "ZAMORA": ["Bolívar", "Guatire"]
  },
  "CARABOBO": {
    "BEJUMA": ["Bejuma", "Canoabo", "Simón Bolívar"],
    "CARLOS ARVELO": ["Belén", "Güigüe", "Tacarigua"],
    "DIEGO IBARRA": ["Aguas Calientes", "Mariara"],
    "GUACARA": ["Ciudad Alianza", "Guacara", "Yagua"],
    "JUAN JOSE MORA": ["Morón", "Urama"],
    "LIBERTADOR": ["Independencia", "Tocuyito"],
    "LOS GUAYOS": ["Los Guayos"],
    "MIRANDA": ["Miranda"],
    "MONTALBAN": ["Montalbán"],
    "NAGUANAGUA": ["Naguanagua"],
    "PUERTO CABELLO": ["Bartolomé Salom", "Borburata", "Democracia", "Fraternidad", "Goaigoaza", "Juan José Flores", "Patanemo", "Unión"],
    "SAN DIEGO": ["San Diego"],
    "SAN JOAQUIN": ["San Joaquín"],
    "VALENCIA": ["Candelaria", "Catedral", "El Socorro", "Miguel Peña", "Negro Primero", "Rafael Urdaneta", "San Blas", "San José", "Santa Rosa"]
  },
  "FALCON": {
    "CARIRUBANA": ["Carirubana", "Norte", "Punta Cardón", "Santa Ana"],
    "COLINA": ["Acurigua", "Guaibacoa", "La Vela de Coro", "Las Calderas", "Macoruca"],
    "LOS TAQUES": ["Judibana", "Los Taques"],
    "MIRANDA": ["Guzmán Guillermo", "Mitare", "Río Seco", "Sabaneta", "San Antonio", "San Gabriel", "Santa Ana"]
  }
};

export const CATEGORIAS_TIPO_OBRA = [
  "Habitabilidad",
  "Servicios Públicos / Infraestructura",
  "Equipamiento Comunitario",
  "Estabilización / Mitigación de Riesgo",
  "Otro"
];

export const USOS_OBRA_CATALOGO = [
  "Vivienda Casa",
  "Vivienda Edificio",
  "Comercio / Oficina",
  "Gubernamental",
  "Educativo",
  "Médico / Asistencial",
  "Seguridad",
  "Industrial",
  "Cultural / Recreativo",
  "Religioso",
  "Otro",
  "— Sin uso —"
];

const ESTADOS_DETECCION_SET = new Set([
  "CARACAS",
  "DISTRITO CAPITAL",
  "LA GUAIRA",
  "MIRANDA",
  "CARABOBO",
  "FALCON",
  "FALCÓN",
  "ZULIA",
  "ARAGUA",
  "LARA",
  "ANZOATEGUI",
  "ANZOÁTEGUI",
  "BOLIVAR",
  "BOLÍVAR",
  "TACHIRA",
  "TÁCHIRA",
  "MERIDA",
  "MÉRIDA"
]);

const ALIAS_MUNICIPIOS = {
  "BOLIVAR|HERES": "ANGOSTURA DEL ORINOCO",
  "BOLIVAR|RAUL LEONI": "BOLIVARIANO ANGOSTURA",
  "BOLIVAR|ANGOSTURA": "BOLIVARIANO ANGOSTURA",
  "GUARICO|LAS MERCEDES": "LAS MERCEDES (JUAN JOSE RONDON)",
  "GUARICO|JUAN JOSE RONDON": "LAS MERCEDES (JUAN JOSE RONDON)",
  "GUARICO|SAN JOSE DE GUARIBE": "SAN JOSE DE GUARIBE",
  "GUARICO|MONAGAS": "JOSE TADEO MONAGAS",
  "GUARICO|RIBAS": "JOSE FELIX RIBAS",
  "GUARICO|ROSCIO": "JUAN GERMAN ROSCIO",
  "GUARICO|MELLADO": "JULIAN MELLADO",
  "GUARICO|MIRANDA": "FRANCISCO DE MIRANDA",
  "GUARICO|INFANTE": "LEONARDO INFANTE",
  "GUARICO|ZARAZA": "PEDRO ZARAZA",
  "ZULIA|PAEZ": "GUAJIRA",
  "ANZOATEGUI|CARVAJAL": "FRANCISCO DEL CARMEN CARVAJAL",
  "ANZOATEGUI|CAJIGAL": "JUAN MANUEL CAJIGAL",
  "ANZOATEGUI|SOTILLO": "JUAN ANTONIO SOTILLO",
  "ANZOATEGUI|FREITES": "PEDRO MARIA FREITES",
  "ANZOATEGUI|BRUZUAL": "MANUEL EZEQUIEL BRUZUAL",
  "ANZOATEGUI|PEÑALVER": "FERNANDO DE PENALVER",
  "ANZOATEGUI|PENALVER": "FERNANDO DE PENALVER",
  "ANZOATEGUI|URBANEJA": "DIEGO BAUTISTA URBANEJA",
  "ANZOATEGUI|GUANIPA": "SAN JOSE DE GUANIPA",
  "ANZOATEGUI|MCGREGOR": "SIR ARTHUR MCGREGOR",
  "ANZOATEGUI|MONAGAS": "JOSE GREGORIO MONAGAS",
  "FALCON|SILVA": "JOSE LAURENCIO SILVA",
  "PORTUGUESA|UNDA": "MONSENOR JOSE VICENTE DE UNDA",
  "TRUJILLO|MARQUEZ CANIZALES": "JOSE FELIPE MARQUEZ CANIZALEZ",
  "TRUJILLO|CAMPO ELIAS": "JUAN VICENTE CAMPO ELIAS",
  "TRUJILLO|CARVAJAL": "SAN RAFAEL DE CARVAJAL",
  "MIRANDA|TOMAS LANDER": "LANDER"
};

export function normalizarTextoGeo(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^MUNICIPIO\s+/i, "")
    .replace(/^PARROQUIA\s+/i, "")
    .toUpperCase()
    .trim();
}

export function normalizarEstadoVE(raw) {
  const txt = normalizarTextoGeo(raw);
  if (txt === "TODOS" || txt === "NACIONAL" || txt === "") return txt;
  if (txt === "DISTRITO CAPITAL" || txt === "CARACAS (DISTRITO CAPITAL)") return "CARACAS";
  if (txt === "VARGAS") return "LA GUAIRA";
  return VE_MUNICIPIOS_POR_ESTADO[txt] ? txt : (txt || "CARACAS");
}

function claveMunicipioCanonico(estadoNorm, municipioRaw) {
  const munNorm = normalizarTextoGeo(municipioRaw);
  const aliasKey = `${estadoNorm}|${munNorm}`;
  if (ALIAS_MUNICIPIOS[aliasKey]) return ALIAS_MUNICIPIOS[aliasKey];

  const listaOficial = VE_MUNICIPIOS_POR_ESTADO[estadoNorm] || [];
  const exacto = listaOficial.find((m) => normalizarTextoGeo(m) === munNorm);
  if (exacto) return normalizarTextoGeo(exacto);

  const sinParentesis = munNorm.replace(/\s*\(.*?\)\s*/g, "").trim();
  const parcial = listaOficial.find((m) => {
    const mn = normalizarTextoGeo(m);
    return mn.includes(sinParentesis) || sinParentesis.includes(mn);
  });
  return parcial ? normalizarTextoGeo(parcial) : munNorm;
}

let mapaParroquiasVivo = clonarParroquiasBase();
let promesaCargaParroquias = null;
let parroquiasCompletasCargadas = false;

function clonarParroquiasBase() {
  const out = {};
  for (const [est, munObj] of Object.entries(VE_PARROQUIAS_BASE_LOCAL)) {
    out[est] = {};
    for (const [mun, pars] of Object.entries(munObj)) {
      out[est][mun] = [...pars];
    }
  }
  return out;
}

function mezclarMapaParroquias(fuenteObj) {
  if (!fuenteObj || typeof fuenteObj !== "object") return;
  for (const [estRaw, munObj] of Object.entries(fuenteObj)) {
    const est = normalizarEstadoVE(estRaw);
    if (!est || !VE_MUNICIPIOS_POR_ESTADO[est] || !munObj || typeof munObj !== "object") continue;
    if (!mapaParroquiasVivo[est]) mapaParroquiasVivo[est] = {};
    for (const [munRaw, pars] of Object.entries(munObj)) {
      if (!Array.isArray(pars) || !pars.length) continue;
      const munKey = claveMunicipioCanonico(est, munRaw);
      const limpias = Array.from(
        new Set(
          pars
            .map((p) => String(p || "").replace(/^Parroquia\s+/i, "").trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b, "es"));
      if (limpias.length) {
        const prev = mapaParroquiasVivo[est][munKey] || [];
        if (limpias.length >= prev.length) {
          mapaParroquiasVivo[est][munKey] = limpias;
        }
      }
    }
  }
}

function cargarParroquiasDesdeCacheLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_PARROQUIAS_KEY) || "null");
    if (raw && typeof raw === "object" && Object.keys(raw).length >= 20) {
      mezclarMapaParroquias(raw);
      parroquiasCompletasCargadas = true;
      return true;
    }
  } catch {
    // ignorar error de storage
  }
  return false;
}

function convertirJsonVenezuelaAMapa(jsonArray) {
  const res = {};
  if (!Array.isArray(jsonArray)) return res;
  for (const itemEst of jsonArray) {
    const est = normalizarEstadoVE(itemEst?.estado || itemEst?.nombre || "");
    if (!est || !VE_MUNICIPIOS_POR_ESTADO[est]) continue;
    if (!res[est]) res[est] = {};
    const listaMun = Array.isArray(itemEst?.municipios) ? itemEst.municipios : [];
    for (const itemMun of listaMun) {
      const munRaw = itemMun?.municipio || itemMun?.nombre || "";
      const pars = Array.isArray(itemMun?.parroquias) ? itemMun.parroquias : [];
      if (!munRaw || !pars.length) continue;
      const munKey = claveMunicipioCanonico(est, munRaw);
      res[est][munKey] = pars
        .map((p) => (typeof p === "string" ? p : p?.parroquia || p?.nombre || ""))
        .map((p) => p.replace(/^Parroquia\s+/i, "").trim())
        .filter(Boolean);
    }
  }
  return res;
}

export async function cargarCatalogoParroquiasVE() {
  if (parroquiasCompletasCargadas) return mapaParroquiasVivo;
  if (promesaCargaParroquias) return promesaCargaParroquias;

  promesaCargaParroquias = (async () => {
    if (cargarParroquiasDesdeCacheLocal()) return mapaParroquiasVivo;
    if (typeof navigator !== "undefined" && !navigator.onLine) return mapaParroquiasVivo;

    for (const url of FUENTES_PARROQUIAS_VE) {
      try {
        const resp = await fetch(url, { mode: "cors" });
        if (!resp.ok) continue;
        const data = await resp.json();
        const convertido = convertirJsonVenezuelaAMapa(data);
        if (Object.keys(convertido).length >= 20) {
          mezclarMapaParroquias(convertido);
          parroquiasCompletasCargadas = true;
          try {
            localStorage.setItem(CACHE_PARROQUIAS_KEY, JSON.stringify(mapaParroquiasVivo));
          } catch {
            // ignorar cuota llena
          }
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("fvr:geo-parroquias-listas"));
          }
          return mapaParroquiasVivo;
        }
      } catch {
        // intentar siguiente fuente CDN
      }
    }
    return mapaParroquiasVivo;
  })();

  return promesaCargaParroquias;
}

export function obtenerParroquiasVE(estadoRaw, municipioRaw) {
  const est = normalizarEstadoVE(estadoRaw);
  const mun = String(municipioRaw || "").trim();
  if (!est || est === "TODOS" || !mun || mun.toUpperCase() === "TODOS") return [];

  const soloMun = mun.includes("::") ? mun.split("::").slice(1).join("::") : mun;
  const munKey = claveMunicipioCanonico(est, soloMun);
  const lista = mapaParroquiasVivo?.[est]?.[munKey];
  if (Array.isArray(lista) && lista.length > 0) return lista;

  // Respaldo inmediato si aún está descargando el JSON nacional
  return [soloMun];
}

export function coincideMunicipioObra(municipioParroquiaObra, municipioFiltro, estadoObra = "") {
  const filtroRaw = String(municipioFiltro || "").trim();
  if (!filtroRaw || filtroRaw.toUpperCase() === "TODOS") return true;

  let estEsperado = "";
  let muniEsperado = filtroRaw;
  if (filtroRaw.includes("::")) {
    const partes = filtroRaw.split("::");
    estEsperado = normalizarEstadoVE(partes[0]);
    muniEsperado = partes.slice(1).join("::");
  }

  if (estEsperado && estadoObra && normalizarEstadoVE(estadoObra) !== estEsperado) {
    return false;
  }

  const targetNorm = normalizarTextoGeo(muniEsperado).replace(/\s*\(.*?\)\s*/g, "").trim();
  const estObraNorm = normalizarEstadoVE(estadoObra);
  const listaMunEst = estObraNorm ? VE_MUNICIPIOS_POR_ESTADO[estObraNorm] : null;
  // Estados con un único municipio (Caracas -> Libertador, La Guaira -> Vargas):
  // toda obra de ese estado pertenece a ese municipio aunque municipio_parroquia solo indique la parroquia
  if (Array.isArray(listaMunEst) && listaMunEst.length === 1 && normalizarTextoGeo(listaMunEst[0]) === targetNorm) {
    return true;
  }

  const obraNorm = normalizarTextoGeo(municipioParroquiaObra);
  if (!obraNorm || obraNorm === "—") return false;

  const primerTramo = obraNorm.split("/")[0].trim();
  return (
    primerTramo === targetNorm ||
    primerTramo.includes(targetNorm) ||
    obraNorm.includes(targetNorm)
  );
}

export function coincideParroquiaObra(municipioParroquiaObra, parroquiaFiltro) {
  const filtroRaw = String(parroquiaFiltro || "").trim();
  if (!filtroRaw || filtroRaw.toUpperCase() === "TODOS") return true;

  const targetNorm = normalizarTextoGeo(filtroRaw).replace(/\s*\(.*?\)\s*/g, "").trim();
  const obraNorm = normalizarTextoGeo(municipioParroquiaObra);
  if (!obraNorm || obraNorm === "—") return false;

  const partes = obraNorm.split("/");
  const tramoParroquia = partes.length > 1 ? partes.slice(1).join("/").trim() : obraNorm;
  return (
    tramoParroquia === targetNorm ||
    tramoParroquia.includes(targetNorm) ||
    obraNorm.includes(targetNorm)
  );
}

export function poblarSelectEstadosVE(
  selectEl,
  {
    incluirTodos = false,
    valorTodos = "",
    etiquetaTodos = "Todos los Estados",
    valorActual = "",
    incluirPlaceholder = !incluirTodos,
    etiquetaPlaceholder = "— Selecciona un Estado —"
  } = {}
) {
  if (!selectEl) return;
  const claves = Object.keys(VE_ESTADOS_ETIQUETAS).sort((a, b) =>
    VE_ESTADOS_ETIQUETAS[a].localeCompare(VE_ESTADOS_ETIQUETAS[b], "es")
  );
  const primeraOpcion = incluirTodos
    ? `<option value="${valorTodos}">${etiquetaTodos}</option>`
    : incluirPlaceholder
    ? `<option value="">${etiquetaPlaceholder}</option>`
    : "";
  selectEl.innerHTML =
    primeraOpcion +
    claves
      .map((k) => `<option value="${k}">${VE_ESTADOS_ETIQUETAS[k]}</option>`)
      .join("");

  selectEl.dataset.veEstadosOk = "24";

  if (valorActual !== undefined && valorActual !== null && valorActual !== "") {
    const norm = normalizarEstadoVE(valorActual);
    if (norm === "TODOS" && incluirTodos) {
      selectEl.value = valorTodos;
    } else if (Array.from(selectEl.options).some((o) => o.value === norm)) {
      selectEl.value = norm;
    } else if (Array.from(selectEl.options).some((o) => o.value === valorActual)) {
      selectEl.value = valorActual;
    } else if (incluirPlaceholder) {
      selectEl.value = "";
    }
  } else if (incluirTodos) {
    selectEl.value = valorTodos;
  } else if (incluirPlaceholder) {
    selectEl.value = "";
  }
}

export function poblarSelectMunicipiosVE(
  selectEl,
  estadoRaw,
  municipioActual = "",
  {
    incluirTodos = false,
    valorTodos = "",
    etiquetaTodos = "Todos los Municipios",
    etiquetaSinEstado = null,
    deshabilitarSinEstado = true
  } = {}
) {
  if (!selectEl) return;
  const estNorm = normalizarEstadoVE(estadoRaw);
  const tieneEstado = Boolean(estNorm && estNorm !== "TODOS" && VE_MUNICIPIOS_POR_ESTADO[estNorm]);

  if (!tieneEstado) {
    const textoVacio =
      etiquetaSinEstado ||
      (incluirTodos ? `${etiquetaTodos} (elige un estado)` : "— Selecciona primero un Estado —");
    selectEl.innerHTML = `<option value="${valorTodos}">${textoVacio}</option>`;
    selectEl.value = valorTodos;
    selectEl.disabled = Boolean(deshabilitarSinEstado);
    return;
  }

  selectEl.disabled = false;
  const munis = VE_MUNICIPIOS_POR_ESTADO[estNorm] || [];
  const primeraOpcion = incluirTodos
    ? `<option value="${valorTodos}">${etiquetaTodos}</option>`
    : `<option value="">— Selecciona Municipio —</option>`;

  selectEl.innerHTML =
    primeraOpcion + munis.map((m) => `<option value="${m}">${m}</option>`).join("");

  if (municipioActual && municipioActual !== valorTodos) {
    const soloNombre = String(municipioActual).includes("::")
      ? String(municipioActual).split("::").slice(1).join("::")
      : String(municipioActual);
    const limpio = normalizarTextoGeo(soloNombre);
    const match = munis.find((m) => normalizarTextoGeo(m) === limpio);
    if (match) {
      selectEl.value = match;
    } else if (limpio && limpio !== "TODOS") {
      const opt = document.createElement("option");
      opt.value = soloNombre;
      opt.textContent = soloNombre;
      selectEl.appendChild(opt);
      selectEl.value = soloNombre;
    }
  } else if (incluirTodos) {
    selectEl.value = valorTodos;
  } else {
    selectEl.value = "";
  }
}

export function poblarSelectParroquiasVE(
  selectEl,
  estadoRaw,
  municipioRaw,
  parroquiaActual = "",
  {
    incluirTodos = false,
    valorTodos = "",
    etiquetaTodos = "Todas las Parroquias",
    etiquetaSinMunicipio = null,
    deshabilitarSinMunicipio = true,
    opcional = true
  } = {}
) {
  if (!selectEl) return;
  const estNorm = normalizarEstadoVE(estadoRaw);
  const munStr = String(municipioRaw || "").trim();
  const tieneMun = Boolean(
    estNorm &&
      estNorm !== "TODOS" &&
      VE_MUNICIPIOS_POR_ESTADO[estNorm] &&
      munStr &&
      munStr.toUpperCase() !== "TODOS"
  );

  if (!tieneMun) {
    const textoVacio =
      etiquetaSinMunicipio ||
      (incluirTodos ? `${etiquetaTodos} (elige un municipio)` : "— Selecciona primero un Municipio —");
    selectEl.innerHTML = `<option value="${valorTodos}">${textoVacio}</option>`;
    selectEl.value = valorTodos;
    selectEl.disabled = Boolean(deshabilitarSinMunicipio);
    return;
  }

  selectEl.disabled = false;
  const parroquias = obtenerParroquiasVE(estNorm, munStr);
  const primeraOpcion = incluirTodos
    ? `<option value="${valorTodos}">${etiquetaTodos}</option>`
    : `<option value="">${opcional ? "— Selecciona Parroquia (opcional) —" : "— Selecciona Parroquia —"}</option>`;

  selectEl.innerHTML =
    primeraOpcion + parroquias.map((p) => `<option value="${p}">${p}</option>`).join("");

  if (parroquiaActual && parroquiaActual !== valorTodos) {
    const limpio = normalizarTextoGeo(parroquiaActual);
    const match = parroquias.find((p) => normalizarTextoGeo(p) === limpio);
    if (match) {
      selectEl.value = match;
    } else if (limpio && limpio !== "TODOS") {
      const opt = document.createElement("option");
      opt.value = parroquiaActual;
      opt.textContent = parroquiaActual;
      selectEl.appendChild(opt);
      selectEl.value = parroquiaActual;
    }
  } else if (incluirTodos) {
    selectEl.value = valorTodos;
  } else {
    selectEl.value = "";
  }
}

export function actualizarTodosSelectsEstadosEnDOM(raiz = document) {
  if (!raiz || !raiz.querySelectorAll) return 0;
  let actualizados = 0;

  raiz.querySelectorAll("select").forEach((sel) => {
    if (sel.dataset.veEstadosOk === "24") return;
    const opts = Array.from(sel.options || []);
    if (opts.length < 3 || opts.length >= 24) return;

    let coincidenciasEstado = 0;
    for (const o of opts) {
      const valNorm = normalizarTextoGeo(o.value);
      const txtNorm = normalizarTextoGeo(o.textContent);
      if (ESTADOS_DETECCION_SET.has(valNorm) || ESTADOS_DETECCION_SET.has(txtNorm)) {
        coincidenciasEstado += 1;
      }
    }
    if (coincidenciasEstado < 2) return;

    const valorPrevio = sel.value;
    const primera = opts[0];
    const primeraValNorm = normalizarTextoGeo(primera?.value);
    const primeraTxtNorm = normalizarTextoGeo(primera?.textContent);
    const tieneOpcionTodos =
      primera &&
      (primera.value === "" ||
        primeraValNorm === "TODOS" ||
        primeraValNorm === "NACIONAL" ||
        primeraTxtNorm.includes("TODOS") ||
        primeraTxtNorm.includes("NACIONAL"));

    poblarSelectEstadosVE(sel, {
      incluirTodos: Boolean(tieneOpcionTodos),
      valorTodos: tieneOpcionTodos ? primera.value : "",
      etiquetaTodos: tieneOpcionTodos ? primera.textContent : "Todos los Estados",
      valorActual: valorPrevio
    });
    actualizados += 1;
  });

  return actualizados;
}

cargarParroquiasDesdeCacheLocal();
if (typeof window !== "undefined") {
  cargarCatalogoParroquiasVE();
  window.FVR_GEO = {
    ESTADOS: VE_ESTADOS_ETIQUETAS,
    MUNICIPIOS_POR_ESTADO: VE_MUNICIPIOS_POR_ESTADO,
    COORDENADAS: VE_COORDENADAS_ESTADOS,
    cargarCatalogoParroquiasVE,
    obtenerParroquiasVE,
    poblarSelectEstadosVE,
    poblarSelectMunicipiosVE,
    poblarSelectParroquiasVE,
    actualizarTodosSelectsEstadosEnDOM,
    coincideMunicipioObra,
    coincideParroquiaObra,
    normalizarEstadoVE
  };
}
