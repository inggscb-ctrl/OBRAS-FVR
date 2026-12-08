// ve-geo.js — Catálogo Oficial de los 24 Estados y 335 Municipios de Venezuela + Tipos de Obra / Uso FVR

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

export function normalizarEstadoVE(raw) {
  const txt = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
  if (txt === "DISTRITO CAPITAL" || txt === "CARACAS (DISTRITO CAPITAL)") return "CARACAS";
  if (txt === "VARGAS") return "LA GUAIRA";
  return VE_MUNICIPIOS_POR_ESTADO[txt] ? txt : (txt || "CARACAS");
}

export function poblarSelectEstadosVE(selectEl, { incluirTodos = false, valorActual = "" } = {}) {
  if (!selectEl) return;
  const claves = Object.keys(VE_ESTADOS_ETIQUETAS).sort((a, b) =>
    VE_ESTADOS_ETIQUETAS[a].localeCompare(VE_ESTADOS_ETIQUETAS[b], "es")
  );
  selectEl.innerHTML =
    (incluirTodos ? `<option value="">Todos los Estados</option>` : "") +
    claves
      .map((k) => `<option value="${k}">${VE_ESTADOS_ETIQUETAS[k]}</option>`)
      .join("");
  if (valorActual) {
    const norm = normalizarEstadoVE(valorActual);
    if (Array.from(selectEl.options).some((o) => o.value === norm)) {
      selectEl.value = norm;
    }
  } else if (!incluirTodos) {
    selectEl.value = "CARACAS";
  }
}

export function poblarSelectMunicipiosVE(selectEl, estadoRaw, municipioActual = "") {
  if (!selectEl) return;
  const estado = normalizarEstadoVE(estadoRaw);
  const munis = VE_MUNICIPIOS_POR_ESTADO[estado] || [];
  selectEl.innerHTML =
    `<option value="">— Selecciona Municipio —</option>` +
    munis.map((m) => `<option value="${m}">${m}</option>`).join("");

  if (municipioActual) {
    const limpio = String(municipioActual)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
    const match = munis.find(
      (m) =>
        m
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase() === limpio
    );
    if (match) {
      selectEl.value = match;
    } else if (limpio) {
      const opt = document.createElement("option");
      opt.value = municipioActual;
      opt.textContent = municipioActual;
      selectEl.appendChild(opt);
      selectEl.value = municipioActual;
    }
  }
}
