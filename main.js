/**
 * Aryan Kumar Swain Portfolio — Motion Engine & Frame Sequence Renderer
 * 872 Frames sequence renderer with High-DPI canvas & adaptive background caching
 */

const TOTAL_FRAMES = 872;
const FRAME_PREFIX = 'frames/frame_';
const FRAME_EXT = '.webp';

// DOM Elements
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
const canvasViewport = document.getElementById('canvas-viewport');
const loader = document.getElementById('loader');
const loaderBar = document.getElementById('loader-bar');
const loaderPercent = document.getElementById('loader-percent');
const scrollPrompt = document.getElementById('scroll-prompt');
const introOverlay = document.getElementById('intro-overlay');
const introLogo = document.getElementById('intro-logo');
const navbar = document.getElementById('navbar');

// State
const images = new Array(TOTAL_FRAMES);
const loaded = new Uint8Array(TOTAL_FRAMES);
const loading = new Uint8Array(TOTAL_FRAMES);

let loadedCount = 0;
let isInitialReady = false;
let targetProgress = 0;
let currentProgress = 0;
let lastRenderedFrame = -1;
let lastOverlayAlpha = '';
let dpr = 1;

// Helper to format frame path
function getFramePath(index) {
  return `${FRAME_PREFIX}${String(index).padStart(6, '0')}${FRAME_EXT}`;
}

// Single image loader returning promise
function loadSingleFrame(index) {
  if (loaded[index] || loading[index]) return Promise.resolve();
  loading[index] = 1;

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = getFramePath(index);
    img.onload = () => {
      const finish = () => {
        images[index] = img;
        loaded[index] = 1;
        loading[index] = 0;
        loadedCount++;
        resolve();
      };
      // Pre-decode off the main thread so canvas drawImage has zero first-paint jank
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = () => {
      loading[index] = 0;
      resolve();
    };
  });
}

// Aspect ratio cover rendering on canvas with automatic watermark masking
function drawImageCover(img, index = 0) {
  if (!img || !img.naturalWidth) return;

  const cw = canvas.width;
  const ch = canvas.height;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;

  // Clear canvas before drawing for seamless black background
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, cw, ch);

  // Cover calculation
  const scale = Math.max(cw / iw, ch / ih);
  const dw = iw * scale;
  const dh = ih * scale;

  // Horizontal responsive offsets (right vs left)
  let rightOffset = 0;
  const winW = window.innerWidth;
  if (winW >= 1440) {
    rightOffset = cw * 0.22;
  } else if (winW >= 1280) {
    rightOffset = cw * 0.20;
  } else if (winW >= 1024) {
    rightOffset = cw * 0.15;
  } else if (winW >= 768) {
    rightOffset = cw * 0.08;
  }
  const leftOffset = -rightOffset;

  // Choreographed horizontal positioning:
  // 1. Frame 0 -> 182: Smoothly shift from right to left as character turns to face right
  // 2. Frame 182 -> 333: Hold position on the left side
  // 3. Frame 333 -> 535: Smoothly shift from left to right as character turns to face left
  // 4. Frame 535 -> 721: Hold position on the right side
  // 5. Frame 721 -> 872: Smoothly shift into center for contact / finale
  let offsetX;
  let heroExitProgress = 0;

  if (index <= 182) {
    const p = Math.min(Math.max(index / 182, 0), 1);
    const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
    offsetX = rightOffset + (leftOffset - rightOffset) * ease;
    heroExitProgress = ease;
  } else if (index < 333) {
    offsetX = leftOffset;
    heroExitProgress = 1;
  } else if (index <= 535) {
    const p = Math.min(Math.max((index - 333) / (535 - 333), 0), 1);
    const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
    offsetX = leftOffset + (rightOffset - leftOffset) * ease;
    heroExitProgress = 1;
  } else if (index < 721) {
    offsetX = rightOffset;
    heroExitProgress = 1;
  } else {
    // 721 to 872: Smoothly shift from right to center (0)
    const p = Math.min(Math.max((index - 721) / (872 - 721), 0), 1);
    const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
    offsetX = rightOffset + (0 - rightOffset) * ease;
    heroExitProgress = 1;
  }

  const dx = (cw - dw) * 0.5 + offsetX;
  const verticalOffset = Math.min(ch * 0.06, 52);
  const dy = (ch - dh) * 0.5 + verticalOffset;

  ctx.drawImage(img, dx, dy, dw, dh);

  // Mask Gemini watermark in bottom right corner
  // The frame is 1080x608 with the watermark in the bottom-right corner.
  // Because the background is solid black, filling this corner completely conceals the watermark.
  const wmWidth = dw * 0.16;
  const wmHeight = dh * 0.22;
  const wmX = dx + dw - wmWidth;
  const wmY = dy + dh - wmHeight;
  ctx.fillStyle = '#000000';
  ctx.fillRect(wmX, wmY, wmWidth + 4, wmHeight + 4);

  // Dynamically fade out the left gradient overlay as the hero exits
  if (canvasViewport) {
    const nextAlpha = (0.85 * (1 - heroExitProgress)).toFixed(3);
    if (nextAlpha !== lastOverlayAlpha) {
      lastOverlayAlpha = nextAlpha;
      canvasViewport.style.setProperty('--overlay-left-alpha', nextAlpha);
    }
  }
}

// Find nearest loaded frame for zero-flicker fallback
function getBestFrame(targetIdx) {
  if (loaded[targetIdx]) return images[targetIdx];

  // Search bidirectionally for nearest ready frame
  for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
    const prev = targetIdx - offset;
    if (prev >= 0 && loaded[prev]) return images[prev];
    const next = targetIdx + offset;
    if (next < TOTAL_FRAMES && loaded[next]) return images[next];
  }
  return null;
}

// Render a specific frame index
function renderFrame(index) {
  const img = getBestFrame(index);
  if (img) {
    drawImageCover(img, index);
  }
}

// Resize canvas handling high DPI
function handleResize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);

  // Turn on high quality image smoothing
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (lastRenderedFrame >= 0) {
    renderFrame(lastRenderedFrame);
  }
}


// Scroll calculation spanning the entire document height
function onScroll() {
  const scrollableHeight = document.documentElement.scrollHeight - window.innerHeight;
  if (scrollableHeight > 0) {
    targetProgress = Math.min(Math.max(window.scrollY / scrollableHeight, 0), 1);
  } else {
    targetProgress = 0;
  }

  if (window.scrollY > 40) {
    if (scrollPrompt) scrollPrompt.classList.add('hidden');
    if (navbar) navbar.classList.add('scrolled');
  } else {
    if (scrollPrompt) scrollPrompt.classList.remove('hidden');
    if (navbar) navbar.classList.remove('scrolled');
  }
}

// Smooth Linear Interpolation Animation Loop
function animationLoop() {
  // Inertia lerp for ultra-smooth scrubbing
  const diff = targetProgress - currentProgress;
  if (Math.abs(diff) > 0.00005) {
    currentProgress += diff * 0.1;
  } else {
    currentProgress = targetProgress;
  }

  const frameIdx = Math.min(
    Math.max(Math.round(currentProgress * (TOTAL_FRAMES - 1)), 0),
    TOTAL_FRAMES - 1
  );

  if (frameIdx !== lastRenderedFrame) {
    renderFrame(frameIdx);
    lastRenderedFrame = frameIdx;
    // Adaptive background queue priority update around current playhead
    ensureLocalBuffer(frameIdx);
  }

  requestAnimationFrame(animationLoop);
}

// Concurrent queue manager
const MAX_CONCURRENT = 10;
let activeDownloads = 0;
const priorityQueue = [];

function pumpQueue() {
  while (activeDownloads < MAX_CONCURRENT && priorityQueue.length > 0) {
    const nextIndex = priorityQueue.shift();
    if (!loaded[nextIndex] && !loading[nextIndex]) {
      activeDownloads++;
      loadSingleFrame(nextIndex).finally(() => {
        activeDownloads--;
        pumpQueue();
      });
    }
  }
}

function queueFrame(index, highPriority = false) {
  if (index < 0 || index >= TOTAL_FRAMES) return;
  if (loaded[index] || loading[index]) return;

  const existingPos = priorityQueue.indexOf(index);
  if (existingPos !== -1) {
    if (highPriority) {
      priorityQueue.splice(existingPos, 1);
      priorityQueue.unshift(index);
    }
    return;
  }

  if (highPriority) {
    priorityQueue.unshift(index);
  } else {
    priorityQueue.push(index);
  }
  pumpQueue();
}

// Buffer frames around current playback head (closest frames get highest priority)
function ensureLocalBuffer(centerIdx) {
  const forwardWindow = 30;
  const backwardWindow = 12;

  for (let i = backwardWindow; i >= 1; i--) {
    queueFrame(centerIdx - i, true);
  }
  for (let i = forwardWindow; i >= 1; i--) {
    queueFrame(centerIdx + i, true);
  }
}

// Setup scroll reveal animations, active nav tracking, and pointer spotlight
function setupInteractions() {
  // 1. Staggered Scroll Reveals
  const staggerGroups = [
    '.resume-stack-list .resume-entry-card',
    '.projects-grid .project-card',
    '.small-projects-grid .project-card-compact',
    '.skills-matrix-grid .skill-category-card',
    '.services-mini-grid .service-mini-card'
  ];

  staggerGroups.forEach((selector) => {
    document.querySelectorAll(selector).forEach((el, idx) => {
      el.style.setProperty('--reveal-delay', `${idx * 90}ms`);
    });
  });

  const revealTargets = document.querySelectorAll(
    [
      '.overview-tag-pill',
      '.overview-headline',
      '.overview-bio',
      '.resume-entry-card',
      '.overview-tags-row',
      '.section-header',
      '.project-card',
      '.small-projects-header',
      '.ticker-section',
      '.skill-category-card',
      '.services-about-headline',
      '.services-about-bio',
      '.service-mini-card',
      '.certifications-box',
      '.services-action-row',
      '.footer-bottom-container'
    ].join(', ')
  );

  revealTargets.forEach((el) => el.classList.add('reveal-on-scroll'));

  if ('IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
    );

    revealTargets.forEach((el) => revealObserver.observe(el));

    // Active navbar link highlighting
    const navLinks = Array.from(document.querySelectorAll('.nav-link'));
    const sections = navLinks
      .map((link) => document.querySelector(link.getAttribute('href')))
      .filter(Boolean);

    if (sections.length > 0) {
      const navObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const activeId = `#${entry.target.id}`;
              navLinks.forEach((link) => {
                link.classList.toggle('active', link.getAttribute('href') === activeId);
              });
            }
          });
        },
        { rootMargin: '-35% 0px -55% 0px' }
      );
      sections.forEach((section) => navObserver.observe(section));
    }
  } else {
    revealTargets.forEach((el) => el.classList.add('is-visible'));
  }

  // 2. Subtle cursor spotlight on interactive cards (desktop fine pointers only)
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    const cardSelector = '.project-card, .skill-category-card, .service-mini-card, .resume-entry-card';
    document.addEventListener(
      'pointermove',
      (e) => {
        const card = e.target.closest(cardSelector);
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        card.style.setProperty('--my', `${e.clientY - rect.top}px`);
      },
      { passive: true }
    );
  }
}

// Progressive Initial Loading
async function init() {
  handleResize();
  window.addEventListener('resize', handleResize, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });

  setupInteractions();

  // 1. First priority: Frame 0
  await loadSingleFrame(0);
  renderFrame(0);
  lastRenderedFrame = 0;

  // 2. Load initial burst (first 25 frames)
  const initialBurst = [];
  const burstCount = 25;
  let burstLoaded = loaded[0] ? 1 : 0;
  if (loaderBar) loaderBar.style.width = `${Math.round((burstLoaded / burstCount) * 100)}%`;
  if (loaderPercent) loaderPercent.textContent = `${Math.round((burstLoaded / burstCount) * 100)}%`;

  for (let i = 1; i < burstCount; i++) {
    initialBurst.push(
      loadSingleFrame(i).then(() => {
        burstLoaded++;
        const pct = Math.min(Math.round((burstLoaded / burstCount) * 100), 100);
        if (loaderBar) loaderBar.style.width = `${pct}%`;
        if (loaderPercent) loaderPercent.textContent = `${pct}%`;
      })
    );
  }

  // 3. Concurrently sample keyframes across sequence for seamless fast scrubbing
  for (let i = burstCount; i < TOTAL_FRAMES; i += 20) {
    queueFrame(i, false);
  }

  await Promise.all(initialBurst);

  // Ready! Fade out loader
  if (loader) loader.classList.add('hidden');

  // Play Zoom-in Intro Animation
  document.body.classList.add('no-scroll');

  setTimeout(() => {
    if (introLogo) introLogo.classList.add('animate-zoom');

    // Smoothly reveal UI as logo zooms toward the user
    setTimeout(() => {
      if (introOverlay) introOverlay.classList.add('hidden');
      document.body.classList.remove('no-scroll');
      document.body.classList.add('site-revealed');

      isInitialReady = true;
      requestAnimationFrame(animationLoop);
    }, 700);
  }, 450);

  // 4. Fill in remaining frames progressively in background
  for (let i = burstCount; i < TOTAL_FRAMES; i++) {
    queueFrame(i, false);
  }
}

init();
