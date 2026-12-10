'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#7986cb', // J - indigo
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

// Visual skins: each has its own piece colors, grid color and block draw function.
// Chrome (board/preview background) per skin lives in style.css under :root[data-skin="..."].
const SKINS = {
  retro: {
    label: 'Retro',
    colors: COLORS,
    grid: null, // null: grid color comes from the theme (--grid)
    draw: drawRetroBlock,
  },
  neon: {
    label: 'Neon',
    colors: [null, '#00fff7', '#fff200', '#ff00ff', '#39ff14', '#ff2e4d', '#3d5afe', '#ff9100'],
    grid: '#1d1d3d',
    draw: drawNeonBlock,
  },
  pastel: {
    label: 'Pastel',
    colors: [null, '#a8e6e6', '#fff1a8', '#d7bdf2', '#b9e8c4', '#f7b8c0', '#b8c8f2', '#ffd3a8'],
    grid: '#3a3550',
    draw: drawPastelBlock,
  },
  pixel: {
    label: 'Pixel art',
    colors: [null, '#00e5ff', '#ffd600', '#aa00ff', '#00c853', '#ff1744', '#2962ff', '#ff6d00'],
    grid: null,
    draw: drawPixelBlock,
  },
};

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-btn');
const skinSelect = document.getElementById('skin-select');
let currentSkin = SKINS.retro;

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

// Screen shake when a piece locks
const SHAKE_MS = 200;
const SHAKE_PX = 4;
let shakeUntil = 0;

function triggerShake() {
  shakeUntil = performance.now() + SHAKE_MS;
}

// Superpower: once per game, 10 s to choose the current piece's shape
const POWER_MS = 10000;
const powerStatusEl = document.getElementById('power-status');
let powerUsed, powerLeft;

function updatePowerHUD() {
  if (powerLeft > 0) {
    powerStatusEl.textContent = `ACTIVE ${Math.ceil(powerLeft / 1000)}s · ←→ shape · S ok`;
    powerStatusEl.className = 'value power active';
  } else if (powerUsed) {
    powerStatusEl.textContent = 'USED';
    powerStatusEl.className = 'value power used';
  } else {
    powerStatusEl.textContent = 'READY · S';
    powerStatusEl.className = 'value power ready';
  }
}

function activatePower() {
  if (powerUsed || powerLeft > 0) return;
  powerUsed = true;
  powerLeft = POWER_MS;
  updatePowerHUD();
}

function endPower() {
  powerLeft = 0;
  updatePowerHUD();
}

// Changes the current piece's shape; tries sideways offsets if it doesn't fit
function cycleShape(dir) {
  const newType = ((current.type - 1 + dir + 7) % 7) + 1;
  const shape = PIECES[newType].map(row => [...row]);
  for (const kick of [0, -1, 1, -2, 2]) {
    if (!collide(shape, current.x + kick, current.y)) {
      current.type = newType;
      current.shape = shape;
      current.x += kick;
      return;
    }
  }
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  triggerShake();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.globalAlpha = alpha ?? 1;
  currentSkin.draw(context, x, y, currentSkin.colors[colorIndex], size);
  context.globalAlpha = 1;
}

// Retro: flat color, thin top highlight
function drawRetroBlock(context, x, y, color, size) {
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
}

// Neon: glow via shadowBlur, bright core
function drawNeonBlock(context, x, y, color, size) {
  const px = x * size + 2, py = y * size + 2, s = size - 4;
  context.shadowColor = color;
  context.shadowBlur = 12;
  context.fillStyle = color;
  context.fillRect(px, py, s, s);
  context.shadowBlur = 0;
  context.fillStyle = 'rgba(255,255,255,0.7)';
  context.fillRect(px + s * 0.25, py + s * 0.25, s * 0.5, s * 0.5);
}

// Pastel: soft fill, rounded corners, light inner border
function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function drawPastelBlock(context, x, y, color, size) {
  const px = x * size + 2, py = y * size + 2, s = size - 4;
  roundRectPath(context, px, py, s, s, 6);
  context.fillStyle = color;
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = 'rgba(255,255,255,0.6)';
  context.stroke();
}

// Pixel art: 2x2 checker texture tiled over block, pixel bevel
let pixelTile = null;
function drawPixelBlock(context, x, y, color, size) {
  if (!pixelTile) {
    pixelTile = document.createElement('canvas');
    pixelTile.width = pixelTile.height = 4;
    const t = pixelTile.getContext('2d');
    t.fillStyle = 'rgba(0,0,0,0.25)';
    t.fillRect(0, 0, 2, 2);
    t.fillRect(2, 2, 2, 2);
  }
  const px = x * size + 1, py = y * size + 1, s = size - 2;
  context.fillStyle = color;
  context.fillRect(px, py, s, s);
  context.fillStyle = context.createPattern(pixelTile, 'repeat');
  context.fillRect(px, py, s, s);
  // bevel
  context.fillStyle = 'rgba(255,255,255,0.45)';
  context.fillRect(px, py, s, 3);
  context.fillRect(px, py, 3, s);
  context.fillStyle = 'rgba(0,0,0,0.35)';
  context.fillRect(px, py + s - 3, s, 3);
  context.fillRect(px + s - 3, py, 3, s);
}

// Swap skin live: new colors/draw function, saved to localStorage, redraw now
function applySkin(name) {
  if (!SKINS[name]) name = 'retro';
  currentSkin = SKINS[name];
  document.documentElement.dataset.skin = name;
  localStorage.setItem('tetris-skin', name);
  skinSelect.value = name;
  draw();
  drawNext();
}

// Light/dark theme: grid color is read from CSS (--grid)
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('tetris-theme', theme);
  themeBtn.textContent = theme === 'dark' ? '☀ Light' : '☾ Dark';
}

function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}

function drawGrid() {
  ctx.strokeStyle = currentSkin.grid || getComputedStyle(document.documentElement).getPropertyValue('--grid').trim();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // shake offset, decays linearly
  const now = performance.now();
  let dx = 0, dy = 0;
  if (now < shakeUntil) {
    const k = (shakeUntil - now) / SHAKE_MS;
    dx = (Math.random() * 2 - 1) * SHAKE_PX * k;
    dy = (Math.random() * 2 - 1) * SHAKE_PX * k;
  }
  ctx.save();
  ctx.translate(dx, dy);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
  ctx.restore();
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Score: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSED';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  if (powerLeft <= 0) dropAccum += dt; // superpower active: fall frozen
  if (powerLeft > 0) {
    powerLeft -= Math.min(dt, 100); // dt capped: doesn't run while tab is hidden
    if (powerLeft <= 0) endPower();
    else updatePowerHUD();
  }
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  powerUsed = false;
  powerLeft = 0;
  updatePowerHUD();
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'KeyS':
      if (powerLeft > 0) endPower(); // S with superpower active: confirm shape and continue
      else activatePower();
      break;
    case 'ArrowLeft':
      if (powerLeft > 0) cycleShape(-1);
      else if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (powerLeft > 0) cycleShape(1);
      else if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
themeBtn.addEventListener('click', toggleTheme);
skinSelect.addEventListener('change', e => applySkin(e.target.value));

applyTheme(document.documentElement.dataset.theme);
init();
applySkin(localStorage.getItem('tetris-skin') || 'retro');
