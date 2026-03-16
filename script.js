const openCardButton = document.getElementById("openCardButton");
const canvas = document.getElementById("cardParticleCanvas");
const ctx = canvas.getContext("2d");
const petalField = document.getElementById("petalField");
const cardSpread = document.querySelector(".card-spread");
const rightPage = document.querySelector(".page-right");
const confettiAudio = document.getElementById("confettiAudio");

const CONFIG = {
  sampleStep: 4,
  maxParticles: 900,
  attractStrength: 0.043,
  damping: 0.89,
  confettiGravity: 0.041,
  confettiDrift: 0.012,
  burstDurationMs: 880,
};

const particles = [];
let maskPoints = [];

let width = 0;
let height = 0;
let maskCenterX = 0;
let maskCenterY = 0;
let maskFontSize = 110;
let maskBounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };

let mode = "form";
let burstAt = 0;
let isCardOpen = false;

function sampleTextMask(imageData, sampleWidth, sampleHeight, step, alphaThreshold) {
  const points = [];
  const data = imageData.data;

  for (let y = 0; y < sampleHeight; y += step) {
    for (let x = 0; x < sampleWidth; x += step) {
      const alpha = data[(y * sampleWidth + x) * 4 + 3];
      if (alpha > alphaThreshold) {
        points.push({ x, y });
      }
    }
  }
  return points;
}

function bitmapNamePoints(text) {
  const glyphs = {
    J: ["11111", "00010", "00010", "00010", "10010", "10010", "01100"],
    A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  };

  const chars = text.toUpperCase().split("");
  const cell = Math.max(5, Math.floor(Math.min(width, height) * 0.012));
  const charWidth = 5;
  const charHeight = 7;
  const gap = 1;
  const totalColumns = chars.length * charWidth + (chars.length - 1) * gap;
  const namePixelWidth = totalColumns * cell;
  const namePixelHeight = charHeight * cell;
  const startX = Math.round(maskCenterX - namePixelWidth / 2);
  const startY = Math.round(maskCenterY - namePixelHeight / 2);

  const points = [];
  let cursorCol = 0;

  for (const ch of chars) {
    const pattern = glyphs[ch] || glyphs.I;
    for (let row = 0; row < pattern.length; row += 1) {
      for (let col = 0; col < pattern[row].length; col += 1) {
        if (pattern[row][col] === "1") {
          const baseX = startX + (cursorCol + col) * cell;
          const baseY = startY + row * cell;

          // Place multiple points per lit pixel for smoother letters.
          for (let i = 0; i < 3; i += 1) {
            points.push({
              x: baseX + Math.random() * cell,
              y: baseY + Math.random() * cell,
            });
          }
        }
      }
    }
    cursorCol += charWidth + gap;
  }

  return points;
}

function spawnPetal() {
  if (!petalField) {
    return;
  }

  const petal = document.createElement("span");
  petal.className = "petal";
  petal.style.left = `${Math.random() * 100}%`;
  petal.style.animationDuration = `${7 + Math.random() * 7}s`;
  petal.style.animationDelay = `${Math.random() * 1.3}s`;
  petal.style.transform = `scale(${0.7 + Math.random() * 0.8})`;

  petalField.appendChild(petal);
  setTimeout(() => {
    petal.remove();
  }, 14500);
}

function createNameMask(text) {
  const off = document.createElement("canvas");
  off.width = Math.max(1, Math.floor(width));
  off.height = Math.max(1, Math.floor(height));
  const offCtx = off.getContext("2d");

  offCtx.clearRect(0, 0, off.width, off.height);
  offCtx.textAlign = "center";
  offCtx.textBaseline = "middle";

  offCtx.font = `700 ${maskFontSize}px Cinzel, serif`;
  offCtx.fillStyle = "#ffffff";
  offCtx.fillText(text, maskCenterX, maskCenterY);

  let image = offCtx.getImageData(0, 0, off.width, off.height);
  let points = sampleTextMask(image, off.width, off.height, CONFIG.sampleStep, 14);

  // Adaptive retry with denser sampling in case font rendering is thin.
  if (points.length < 120) {
    points = sampleTextMask(image, off.width, off.height, 2, 1);
  }

  // Guaranteed readable fallback: explicit bitmap letters for JAMILA.
  if (points.length < 120) {
    points = bitmapNamePoints(text);
  }

  return points;
}

function particleColor(index) {
  const palette = ["#ffd88f", "#ffad75", "#ff7f66", "#7dc7ff", "#d2a4ff", "#ffce73"];
  return palette[index % palette.length];
}

function initializeParticles() {
  if (width === 0 || height === 0) {
    return;
  }

  maskPoints = createNameMask("Jamila");
  let count = Math.min(maskPoints.length, CONFIG.maxParticles);
  let stride = Math.max(1, Math.floor(maskPoints.length / Math.max(1, count)));

  if (count < 80) {
    maskPoints = bitmapNamePoints("Jamila");
    count = Math.min(maskPoints.length, CONFIG.maxParticles);
    stride = Math.max(1, Math.floor(maskPoints.length / Math.max(1, count)));
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const pt of maskPoints) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  maskBounds = { minX, maxX, minY, maxY };

  particles.length = 0;
  for (let i = 0; i < count; i += 1) {
    const target = maskPoints[i * stride] || maskPoints[i] || { x: width / 2, y: height / 2 };
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: 0,
      vy: 0,
      tx: target.x,
      ty: target.y,
      size: 1.7 + Math.random() * 1.6,
      color: particleColor(i),
    });
  }
}

function triggerBurst() {
  if (!isCardOpen) {
    return;
  }

  if (mode !== "form") {
    return;
  }

  if (confettiAudio) {
    confettiAudio.currentTime = 0;
    confettiAudio.play().catch(() => {
      // Ignore playback failures from browser media policy edge cases.
    });
  }

  mode = "burst";
  burstAt = performance.now();

  for (const p of particles) {
    const dx = p.x - maskCenterX;
    const dy = p.y - maskCenterY;
    const angle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.7;
    const speed = 2.4 + Math.random() * 4.2;
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed - (1 + Math.random() * 1.3);
  }
}

function isInsideNameHitArea(x, y) {
  const pad = 18;
  return (
    x >= maskBounds.minX - pad &&
    x <= maskBounds.maxX + pad &&
    y >= maskBounds.minY - pad &&
    y <= maskBounds.maxY + pad
  );
}

function pointerPositionFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function reformName() {
  mode = "form";
  for (const p of particles) {
    p.x = Math.random() * width;
    p.y = -Math.random() * height * 0.3;
    p.vx = 0;
    p.vy = 0;
  }
}

function resizeCanvas() {
  const rect = cardSpread.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  width = Math.max(1, rect.width || cardSpread.clientWidth || 1);
  height = Math.max(1, rect.height || cardSpread.clientHeight || 1);

  if (rightPage) {
    const rightRect = rightPage.getBoundingClientRect();
    maskCenterX = rightRect.left - rect.left + rightRect.width * 0.5;
    maskCenterY = rightRect.top - rect.top + rightRect.height * 0.5;
    maskFontSize = Math.max(54, Math.min(rightRect.width * 0.24, rightRect.height * 0.25));
  } else {
    maskCenterX = width * 0.74;
    maskCenterY = height * 0.5;
    maskFontSize = Math.max(54, Math.min(width * 0.13, height * 0.25));
  }

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  initializeParticles();
}

function updateAndDrawParticles(now) {
  const elapsedSinceBurst = now - burstAt;

  if (mode === "burst" && elapsedSinceBurst > CONFIG.burstDurationMs) {
    mode = "confetti";
  }

  for (const p of particles) {
    if (mode === "form") {
      const ax = (p.tx - p.x) * CONFIG.attractStrength;
      const ay = (p.ty - p.y) * CONFIG.attractStrength;
      p.vx = (p.vx + ax) * CONFIG.damping;
      p.vy = (p.vy + ay) * CONFIG.damping;
    } else {
      p.vx += (Math.random() - 0.5) * CONFIG.confettiDrift;
      p.vy += CONFIG.confettiGravity;
      p.vx *= 0.993;
      p.vy *= 0.996;
      if (p.y > height + 15) {
        p.y = -5 - Math.random() * 20;
        p.x = Math.random() * width;
        p.vx *= 0.4;
        p.vy = 0.5 + Math.random() * 1.1;
      }
    }

    p.x += p.vx;
    p.y += p.vy;

    ctx.beginPath();
    ctx.fillStyle = p.color;
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function frame(now) {
  if (!isCardOpen) {
    requestAnimationFrame(frame);
    return;
  }

  ctx.clearRect(0, 0, width, height);
  updateAndDrawParticles(now);

  requestAnimationFrame(frame);
}

openCardButton.addEventListener("click", () => {
  if (isCardOpen) {
    return;
  }
  document.body.classList.add("is-open");
  isCardOpen = true;

  // Re-measure after opening transition so the overlay matches the full card.
  setTimeout(() => {
    resizeCanvas();
    reformName();
  }, 220);
});

canvas.addEventListener("pointerdown", (event) => {
  if (!isCardOpen || mode !== "form") {
    return;
  }
  const { x, y } = pointerPositionFromEvent(event);
  if (isInsideNameHitArea(x, y)) {
    triggerBurst();
  }
});

canvas.addEventListener("pointermove", (event) => {
  if (!isCardOpen || mode !== "form") {
    canvas.style.cursor = "default";
    return;
  }
  const { x, y } = pointerPositionFromEvent(event);
  canvas.style.cursor = isInsideNameHitArea(x, y) ? "pointer" : "default";
});

window.addEventListener("resize", () => {
  resizeCanvas();
});

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    resizeCanvas();
  });
} else {
  resizeCanvas();
}
setInterval(spawnPetal, 520);
requestAnimationFrame(frame);
