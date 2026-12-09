// mod-portada.js — Portada Pública FVR: Acceso Oficial al Instagram de Plan Venezuela Renace
// Módulo liviano, 100% público, sin consultas a Supabase; se oculta automáticamente al iniciar sesión.

const CUENTA_INSTAGRAM_FVR = {
  nombre: "Plan Venezuela Renace",
  usuario: "@venezuelarenace_",
  url: "https://www.instagram.com/venezuelarenace_/"
};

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
      max-width: 420px;
      margin: 4px auto 2px;
    }

    .portada-redes-wrap {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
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
      width: 24px;
      height: 1px;
      background: rgba(250, 204, 21, 0.45);
      display: inline-block;
    }

    .portada-ig-unico {
      width: 100%;
      display: flex;
      justify-content: center;
    }

    .portada-ig-card {
      width: 100%;
      max-width: 330px;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
      border-radius: 14px;
      background: rgba(250, 204, 21, 0.1);
      border: 1px solid rgba(250, 204, 21, 0.45);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      color: #ffffff;
      text-decoration: none;
      text-align: left;
      transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
      min-width: 0;
    }

    .portada-ig-card:hover,
    .portada-ig-card:focus-visible {
      transform: translateY(-2px);
      background: rgba(255, 255, 255, 0.16);
      border-color: #facc15;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
      outline: none;
    }

    .portada-ig-ico {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.13);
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
      font-size: 0.92rem;
      font-weight: 700;
      color: #ffffff;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .portada-ig-handle {
      display: block;
      font-size: 0.78rem;
      font-weight: 600;
      color: rgba(250, 204, 21, 0.94);
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .portada-ig-flecha {
      font-size: 0.95rem;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.78);
      flex-shrink: 0;
      transition: transform 0.16s ease, color 0.16s ease;
    }

    .portada-ig-card:hover .portada-ig-flecha {
      transform: translate(2px, -2px);
      color: #facc15;
    }

    @media (max-width: 640px) {
      .portada-ig-card {
        max-width: 300px;
        padding: 10px 14px;
      }
      .portada-ig-nombre {
        font-size: 0.88rem;
      }
      .portada-ig-handle {
        font-size: 0.76rem;
      }
    }
  `;
  document.head.appendChild(st);
}

function renderizarCuentasInstagramPortada() {
  const cont = document.getElementById("portadaBloqueInteractivo");
  if (!cont) return;

  const c = CUENTA_INSTAGRAM_FVR;
  cont.innerHTML = `
    <div class="portada-redes-wrap" role="region" aria-label="Instagram oficial de Plan Venezuela Renace">
      <div class="portada-redes-encabezado">Síguenos en Instagram</div>
      <div class="portada-ig-unico">
        <a
          class="portada-ig-card"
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
      </div>
    </div>
  `;
}

inyectarEstilosPortadaInstagram();
renderizarCuentasInstagramPortada();
