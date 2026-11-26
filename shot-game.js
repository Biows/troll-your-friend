(() => {
  if (window.TiroOverlay) {
    window.TiroOverlay.destruir();
  }

  // ==================== CONFIGURAÇÕES ====================
  const CONFIG = {
    ATRASO_INICIAL_MS: 1 * 60 * 1000,   // Adia a 1ª partida em 1 minuto
    INTERVALO_MS: 15 * 60 * 1000,       // Intervalo de 15 minutos entre partidas
    ALVOS_PARA_VENCER: 20,              // Quantidade de alvos para encerrar a partida
    ALVOS_SIMULTANEOS: 3,               // Quantos alvos aparecem ao mesmo tempo na tela
    CONTAGEM_SEGUNDOS: 3,               // Contagem regressiva antes de começar
    TAMANHO_ALVO_PX: 75,                // Tamanho de cada imagem de alvo
    VELOCIDADE_ALVO: 2.8,               // Velocidade de movimento dos alvos
    SOM_TIRO_URL: 'https://www.myinstants.com/media/sounds/tiro.mp3',

    IMAGENS_ALVOS: [
      'data:image/svg+xml;utf8,' + encodeURIComponent(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" fill="#e63946" stroke="#1d3557" stroke-width="4"/>
          <circle cx="50" cy="50" r="32" fill="#f1faee"/>
          <circle cx="50" cy="50" r="19" fill="#e63946"/>
          <circle cx="50" cy="50" r="8" fill="#f1faee"/>
        </svg>
      `)
    ]
  };

  // ==================== ESTADO INTERNO ====================
  let estado = 'OCIOSO'; // 'OCIOSO' | 'CONTAGEM' | 'JOGANDO'
  let acertos = 0;
  let alvosAtivos = [];
  let particulas = [];
  let animFrameId = null;
  let timeoutInicialId = null;
  let intervaloPartidasId = null;
  let timeouts = [];

  let container = null;
  let canvasFaiscas = null;
  let ctx = null;
  let counterEl = null;
  let styleEl = null;

  // ==================== ESTILOS CSS ====================
  function injetarEstilos() {
    styleEl = document.createElement('style');
    styleEl.id = 'tiro-overlay-styles';
    styleEl.textContent = `
      #tiro-overlay-root {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        background: transparent !important;
        z-index: 2147483647;
        user-select: none;
        -webkit-user-select: none;
        overflow: hidden;
      }
      #tiro-overlay-canvas {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        pointer-events: none;
        background: transparent !important;
      }
      .tiro-counter {
        position: fixed;
        top: 18px;
        right: 24px;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 32px;
        font-weight: 900;
        color: #ffffff;
        background: transparent !important;
        text-shadow: 0 0 14px rgba(0, 0, 0, 0.9), 0 3px 0 #e63946;
        pointer-events: none;
        z-index: 2147483647;
        line-height: 1;
      }
      .tiro-contagem {
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 150px;
        font-weight: 900;
        color: #ffffff;
        text-shadow: 0 0 25px rgba(0, 0, 0, 0.85), 0 6px 0 #e63946;
        pointer-events: none;
        animation: tiroPop 0.95s ease-out forwards;
      }
      @keyframes tiroPop {
        0%   { opacity: 0; transform: translate(-50%, -50%) scale(2.2); }
        25%  { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        80%  { opacity: 1; transform: translate(-50%, -50%) scale(0.95); }
        100% { opacity: 0; transform: translate(-50%, -50%) scale(0.5); }
      }
      .tiro-alvo {
        position: fixed;
        width: ${CONFIG.TAMANHO_ALVO_PX}px;
        height: ${CONFIG.TAMANHO_ALVO_PX}px;
        object-fit: contain;
        cursor: crosshair;
        pointer-events: auto;
        draggable: false;
        -webkit-user-drag: none;
        filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.45));
        transition: transform 0.08s ease;
      }
      .tiro-alvo:hover {
        transform: scale(1.08);
      }
    `;
    document.head.appendChild(styleEl);
  }

  // ==================== ÁUDIO ====================
  function tocarSomTiro() {
    const audio = new Audio(CONFIG.SOM_TIRO_URL);
    audio.volume = 0.8;
    audio.play().catch(() => {});
  }

  // ==================== CONTADOR ====================
  function criarOuAtualizarContador() {
    if (!container) return;
    if (!counterEl) {
      counterEl = document.createElement('div');
      counterEl.className = 'tiro-counter';
      container.appendChild(counterEl);
    }
    counterEl.textContent = `${acertos}/${CONFIG.ALVOS_PARA_VENCER}`;
  }

  // ==================== FAÍSCAS ====================
  function criarFaiscas(x, y, quantidade = 18, corExtra = null) {
    const cores = corExtra
      ? [corExtra, '#fff3b0', '#ff9f1c']
      : ['#ffffff', '#fff3b0', '#ffd166', '#ff9f1c', '#ff5400'];

    for (let i = 0; i < quantidade; i++) {
      const angulo = Math.random() * Math.PI * 2;
      const velocidade = 2.5 + Math.random() * 7.5;
      particulas.push({
        x,
        y,
        vx: Math.cos(angulo) * velocidade,
        vy: Math.sin(angulo) * velocidade - 1.5,
        tamanho: 2 + Math.random() * 3.5,
        cor: cores[Math.floor(Math.random() * cores.length)],
        vida: 1,
        decaimento: 0.04 + Math.random() * 0.04
      });
    }
  }

  function atualizarFaiscas() {
    if (!ctx || !canvasFaiscas) return;
    ctx.clearRect(0, 0, canvasFaiscas.width, canvasFaiscas.height);

    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28;
      p.vida -= p.decaimento;

      if (p.vida <= 0) {
        particulas.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = p.vida;
      ctx.fillStyle = p.cor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.tamanho, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ==================== ALVOS ====================
  function spawnarAlvo() {
    if (!container || estado !== 'JOGANDO') return;
    const restantes = CONFIG.ALVOS_PARA_VENCER - (acertos + alvosAtivos.length);
    if (restantes <= 0) return;

    const img = document.createElement('img');
    img.className = 'tiro-alvo';
    img.draggable = false;
    img.src = CONFIG.IMAGENS_ALVOS[Math.floor(Math.random() * CONFIG.IMAGENS_ALVOS.length)];

    const maxX = Math.max(50, window.innerWidth - CONFIG.TAMANHO_ALVO_PX - 20);
    const maxY = Math.max(50, window.innerHeight - CONFIG.TAMANHO_ALVO_PX - 20);
    const angulo = Math.random() * Math.PI * 2;

    const alvo = {
      el: img,
      x: 10 + Math.random() * maxX,
      y: 10 + Math.random() * maxY,
      vx: Math.cos(angulo) * CONFIG.VELOCIDADE_ALVO,
      vy: Math.sin(angulo) * CONFIG.VELOCIDADE_ALVO
    };

    img.style.left = `${alvo.x}px`;
    img.style.top = `${alvo.y}px`;
    container.appendChild(img);
    alvosAtivos.push(alvo);
  }

  function moverAlvos() {
    const limX = window.innerWidth - CONFIG.TAMANHO_ALVO_PX;
    const limY = window.innerHeight - CONFIG.TAMANHO_ALVO_PX;

    for (const alvo of alvosAtivos) {
      alvo.x += alvo.vx;
      alvo.y += alvo.vy;

      if (alvo.x <= 0 || alvo.x >= limX) {
        alvo.vx *= -1;
        alvo.x = Math.max(0, Math.min(alvo.x, limX));
      }
      if (alvo.y <= 0 || alvo.y >= limY) {
        alvo.vy *= -1;
        alvo.y = Math.max(0, Math.min(alvo.y, limY));
      }

      alvo.el.style.left = `${alvo.x}px`;
      alvo.el.style.top = `${alvo.y}px`;
    }
  }

  // ==================== LOOP E EVENTOS ====================
  function loopPrincipal() {
    if (estado === 'JOGANDO') {
      moverAlvos();
    }
    atualizarFaiscas();

    if (estado === 'JOGANDO' || particulas.length > 0) {
      animFrameId = requestAnimationFrame(loopPrincipal);
    } else {
      animFrameId = null;
      if (estado === 'OCIOSO') limparTela();
    }
  }

  function aoClicar(e) {
    if (estado !== 'JOGANDO') return;

    tocarSomTiro();
    criarFaiscas(e.clientX, e.clientY, 18);

    const alvoEl = e.target.closest('.tiro-alvo');
    if (alvoEl) {
      const idx = alvosAtivos.findIndex(a => a.el === alvoEl);
      if (idx !== -1) {
        alvosAtivos[idx].el.remove();
        alvosAtivos.splice(idx, 1);
        acertos++;
        criarOuAtualizarContador();
        criarFaiscas(e.clientX, e.clientY, 26, '#e63946');

        if (acertos >= CONFIG.ALVOS_PARA_VENCER) {
          encerrarPartida();
        } else {
          spawnarAlvo();
        }
      }
    }
  }

  function aoRedimensionar() {
    if (!canvasFaiscas) return;
    canvasFaiscas.width = window.innerWidth;
    canvasFaiscas.height = window.innerHeight;
  }

  // ==================== FLUXO DA PARTIDA ====================
  function criarCamadaTransparente() {
    limparTela();
    injetarEstilos();

    container = document.createElement('div');
    container.id = 'tiro-overlay-root';
    container.style.pointerEvents = 'none';

    canvasFaiscas = document.createElement('canvas');
    canvasFaiscas.id = 'tiro-overlay-canvas';
    canvasFaiscas.width = window.innerWidth;
    canvasFaiscas.height = window.innerHeight;
    ctx = canvasFaiscas.getContext('2d');

    container.appendChild(canvasFaiscas);
    document.body.appendChild(container);
    window.addEventListener('resize', aoRedimensionar);
  }

  function iniciarPartida() {
    if (estado !== 'OCIOSO') return;
    estado = 'CONTAGEM';
    acertos = 0;
    alvosAtivos = [];
    particulas = [];

    criarCamadaTransparente();

    for (let i = 0; i < CONFIG.CONTAGEM_SEGUNDOS; i++) {
      const numero = CONFIG.CONTAGEM_SEGUNDOS - i;
      const t = setTimeout(() => {
        if (!container || estado !== 'CONTAGEM') return;
        const el = document.createElement('div');
        el.className = 'tiro-contagem';
        el.textContent = numero;
        container.appendChild(el);
        setTimeout(() => el.remove(), 950);
      }, i * 1000);
      timeouts.push(t);
    }

    const tInicio = setTimeout(() => {
      if (!container || estado !== 'CONTAGEM') return;
      estado = 'JOGANDO';
      container.style.pointerEvents = 'auto';
      container.style.cursor = 'crosshair';
      container.addEventListener('mousedown', aoClicar);
      criarOuAtualizarContador();

      for (let i = 0; i < CONFIG.ALVOS_SIMULTANEOS; i++) {
        spawnarAlvo();
      }

      if (!animFrameId) {
        animFrameId = requestAnimationFrame(loopPrincipal);
      }
    }, CONFIG.CONTAGEM_SEGUNDOS * 1000);
    timeouts.push(tInicio);
  }

  function encerrarPartida() {
    estado = 'OCIOSO';
    if (container) {
      container.style.pointerEvents = 'none';
      container.style.cursor = 'default';
      container.removeEventListener('mousedown', aoClicar);
    }
    if (counterEl) {
      counterEl.remove();
      counterEl = null;
    }
    alvosAtivos.forEach(a => a.el.remove());
    alvosAtivos = [];
  }

  function limparTela() {
    timeouts.forEach(clearTimeout);
    timeouts = [];
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    window.removeEventListener('resize', aoRedimensionar);
    if (container) {
      container.removeEventListener('mousedown', aoClicar);
      container.remove();
      container = null;
    }
    if (styleEl) {
      styleEl.remove();
      styleEl = null;
    }
    counterEl = null;
    canvasFaiscas = null;
    ctx = null;
    alvosAtivos = [];
    particulas = [];
  }

  function agendarCicloPartidas() {
    timeoutInicialId = setTimeout(() => {
      if (estado === 'OCIOSO') {
        iniciarPartida();
      }
      intervaloPartidasId = setInterval(() => {
        if (estado === 'OCIOSO') {
          iniciarPartida();
        }
      }, CONFIG.INTERVALO_MS);
    }, CONFIG.ATRASO_INICIAL_MS);
  }

  // ==================== INICIALIZAÇÃO ====================
  agendarCicloPartidas();

  window.TiroOverlay = {
    iniciarAgora: () => iniciarPartida(),
    pararPartida: () => {
      estado = 'OCIOSO';
      limparTela();
    },
    destruir: () => {
      clearTimeout(timeoutInicialId);
      clearInterval(intervaloPartidasId);
      estado = 'OCIOSO';
      limparTela();
      delete window.TiroOverlay;
    }
  };
})();