// mod-portada.js — Portada Pública FVR (Paso 2): Barra Oficial de Cuentas de Instagram
// Módulo liviano, 100% público, sin consultas a Supabase; se oculta automáticamente al iniciar sesión.

const CUENTAS_INSTAGRAM_FVR = [
  {
    nombre: "Plan Venezuela Renace",
    usuario: "@venezuelarenace_",
    url: "https://www.instagram.com/venezuelarenace_/",
    destacado: true
  },
  {
    nombre: "Despacho de la Presidencia",
    usuario: "@mindespachopresidencia_ve",
    url: "https://www.instagram.com/mindespachopresidencia_ve/",
    destacado: false
  },
  {
    nombre: "Delcy Rodríguez",
    usuario: "@delcyrodriguezv",
    url: "https://www.instagram.com/delcyrodriguezv/",
    destacado: false
  },
  {
    nombre: "Jacquelin Farías",
    usuario: "@jackiepsuv",
    url: "https://www.instagram.com/jackiepsuv/",
    destacado: false
  }
];

function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function iconoInstagramSvg() {
  return `
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="igGradFVR" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#feda75"/>
          <stop offset="28%" stop-color="#fa7e1e"/>
          <stop offset="58%" stop-color="#d62976"/>
          <stop offset="82%" stop-color="#962fbf"/>
          <stop offset="100%" stop-color="#4f5bd5"/>
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#igGradFVR)"/>
      <circle cx="12" cy="12" r="4.2" fill="none" stroke="#ffffff" stroke-width="1.9"/>
      <circle cx="17.3" cy="6.7" r="1.15" fill="#ffffff"/>
    </svg>
  `;
}

function inyectarEstilosPortadaInstagram() {
  if (document.getElementById("estilosModPortadaIG")) return;
  const st = document.createElement("style");
  st.id = "estilosModPortadaIG";
  st.textContent = `
    #portadaBloqueInteractivo {
      width: 100%;
      max-width: 780px;
      margin: 6px auto 4px;
    }

    .portada-redes-wrap {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      animation: portadaFadeUp 0.75s ease-out both;
    }

    .portada-redes-encabezado {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-size: 0.74rem;
      font-weight: 800;
      letter-spacing: 1.1px;
      text-transform: uppercase;
      color: rgba(250, 204, 21, 0.95);
    }

    .portada-redes-encabezado::before,
    .portada-redes-encabezado::after {
      content: "";
      width: 26px;
      height: 1px;
      background: rgba(250, 204, 21, 0.45);
      display: inline-block;
    }

    .portada-ig-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .portada-ig-card {
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 11px 14px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.16);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      color: #ffffff;
      text-decoration: none;
      text-align: left;
      transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
      min-width: 0;
    }

    .portada-ig-card.destacado {
      border-color: rgba(250, 204, 21, 0.45);
      background: rgba(250, 204, 21, 0.09);
    }

    .portada-ig-card:hover,
    .portada-ig-card:focus-visible {
      transform: translateY(-2px);
      background: rgba(255, 255, 255, 0.15);
      border-color: #facc15;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
      outline: none;
    }

    .portada-ig-ico {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.12);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .portada-ig-info {
      flex: 1;
      min-width: 0;
    }

    .portada-ig-nombre {
      display: block;
      font-size: 0.88rem;
      font-weight: 700;
      color: #ffffff;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .portada-ig-handle {
      display: block;
      font-size: 0.77rem;
      font-weight: 500;
      color: rgba(250, 204, 21, 0.92);
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .portada-ig-flecha {
      font-size: 0.9rem;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.72);
      flex-shrink: 0;
      transition: transform 0.16s ease, color 0.16s ease;
    }

    .portada-ig-card:hover .portada-ig-flecha {
      transform: translate(2px, -2px);
      color: #facc15;
    }

    @media (max-width: 640px) {
      .portada-ig-grid {
        grid-template-columns: 1fr;
        gap: 8px;
      }
      .portada-ig-card {
        padding: 10px 12px;
      }
      .portada-ig-nombre {
        font-size: 0.85rem;
      }
      .portada-ig-handle {
        font-size: 0.75rem;
      }
    }
  `;
  document.head.appendChild(st);
}

function renderizarCuentasInstagramPortada() {
  const cont = document.getElementById("portadaBloqueInteractivo");
  if (!cont) return;

  const tarjetasHtml = CUENTAS_INSTAGRAM_FVR.map(
    (c) => `
      <a
        class="portada-ig-card ${c.destacado ? "destacado" : ""}"
        href="${escaparHtml(c.url)}"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Seguir a ${escaparHtml(c.nombre)} (${escaparHtml(c.usuario)}) en Instagram"
      >
        <span class="portada-ig-ico">${iconoInstagramSvg()}</span>
        <span class="portada-ig-info">
          <span class="portada-ig-nombre">${escaparHtml(c.nombre)}</span>
          <span class="portada-ig-handle">${escaparHtml(c.usuario)}</span>
        </span>
        <span class="portada-ig-flecha" aria-hidden="true">↗</span>
      </a>
    `
  ).join("");

  cont.innerHTML = `
    <div class="portada-redes-wrap" role="region" aria-label="Cuentas oficiales de Instagram">
      <div class="portada-redes-encabezado">Síguenos en Instagram</div>
      <div class="portada-ig-grid">${tarjetasHtml}</div>
    </div>
  `;
}

inyectarEstilosPortadaInstagram();
renderizarCuentasInstagramPortada();
