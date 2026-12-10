'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Skins: each has a color palette (index matches PIECES) and a cell draw function.
// drawCell receives the cell's top-left pixel position, size and resolved color.
const SKINS = {
  retro: {
    label: 'Retro',
    colors: [
      null,
      '#4dd0e1', // I - cyan
      '#ffd54f', // O - yellow
      '#ba68c8', // T - purple
      '#81c784', // S - green
      '#e57373', // Z - red
      '#7986cb', // J - indigo
      '#ffb74d', // L - orange
    ],
    drawCell(ctx, px, py, size, color) {
      ctx.fillStyle = color;
      ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
      // highlight
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(px + 1, py + 1, size - 2, 4);
    },
  },
  neon: {
    label: 'Neon',
    colors: [
      null,
      '#00f0ff', '#ffe600', '#ff00ff', '#39ff14', '#ff2e4d', '#3d5afe', '#ff9100',
    ],
    drawCell(ctx, px, py, size, color) {
      // outlined block with glow
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, size - 6, size - 6);
      ctx.shadowBlur = 0;
    },
  },
  pastel: {
    label: 'Pastel',
    colors: [
      null,
      '#b5ead7', '#fff1a8', '#d7bde2', '#c1f0c1', '#ffb7b2', '#b8c6f5', '#ffd8a8',
    ],
    drawCell(ctx, px, py, size, color) {
      // rounded block simulated with arcTo; light border for soft edge
      const x = px + 2, y = py + 2, w = size - 4, h = size - 4, r = 6;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    },
  },
  pixel: {
    label: 'Pixel',
    colors: [
      null,
      '#00bcd4', '#ffc107', '#9c27b0', '#4caf50', '#f44336', '#3f51b5', '#ff9800',
    ],
    drawCell(ctx, px, py, size, color) {
      ctx.fillStyle = color;
      ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
      // 4x4 pixel texture: light top/left edge, dark bottom/right edge, checker dots
      const p = (size - 2) / 4, x0 = px + 1, y0 = py + 1;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          let a = null;
          if (r === 0 || c === 0) a = 'rgba(255,255,255,0.35)';
          else if (r === 3 || c === 3) a = 'rgba(0,0,0,0.3)';
          else if ((r + c) % 2 === 0) a = 'rgba(255,255,255,0.12)';
          if (a) {
            ctx.fillStyle = a;
            ctx.fillRect(x0 + c * p, y0 + r * p, p, p);
          }
        }
      }
    },
  },
};

let skin = SKINS.retro;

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
const overlayStats = document.getElementById('overlay-stats');
const overEx = document.getElementById('over-extra');
const nameForm = document.getElementById('name-form');
const playerName = document.getElementById('player-name');
const overlayTable = document.getElementById('overlay-table');
const resetScoresBtn = document.getElementById('reset-scores-btn');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-btn');
const startOverlay = document.getElementById('start-overlay');
const startTable = document.getElementById('start-table');
const startBtn = document.getElementById('start-btn');
const startResetBtn = document.getElementById('start-reset-btn');
const skinSelect = document.getElementById('skin-select');
const top3Table = document.getElementById('top3-table');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

// Combo = consecutive locks that clear at least one line
let combo, runBestCombo;

// Start screen is shown before the first game; game keys are ignored until it is dismissed
let onStartScreen = false;

// Run result awaiting a player name (only when the score makes the top 5)
let runEntry, pending, runSaved, savedIndex;

// Local high scores (localStorage)
const HS_KEY = 'tetris-highscores';
const HS_MAX = 5;

function loadRecords() {
  try {
    const r = JSON.parse(localStorage.getItem(HS_KEY));
    if (r && Array.isArray(r.top)) {
      return {
        top: r.top.slice(0, HS_MAX),
        bestCombo: Number(r.bestCombo) || 0,
        maxLines: Number(r.maxLines) || 0,
      };
    }
  } catch (_) { /* corrupt data: fall through to empty records */ }
  return { top: [], bestCombo: 0, maxLines: 0 };
}

function saveRecords(records) {
  localStorage.setItem(HS_KEY, JSON.stringify(records));
}

// Inserts entry into a score-sorted list; ties go after existing entries.
// index >= HS_MAX means the entry did not make the top list.
function insertScore(top, entry) {
  const list = [...top];
  let index = list.findIndex(e => entry.score > e.score);
  if (index === -1) index = list.length;
  list.splice(index, 0, entry);
  return { list: list.slice(0, HS_MAX), index };
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderTable(container, list, highlight, records) {
  const rows = list.length
    ? list.map((e, i) => `<tr class="${i === highlight ? 'hs-new' : ''}"><td>${i + 1}</td><td>${esc(e.name)}</td><td>${e.score.toLocaleString()}</td><td>${e.lines}</td><td>${e.combo}</td></tr>`).join('')
    : '<tr><td colspan="5" class="hs-empty">No records yet</td></tr>';
  container.innerHTML =
    `<table class="hs-table"><thead><tr><th>#</th><th>Name</th><th>Score</th><th>Lines</th><th>Combo</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p class="hs-footer">Best combo: ${records.bestCombo} · Max lines: ${records.maxLines}</p>`;
}

// Footer table: best 3 scores, always visible
function renderTopThree() {
  const top = loadRecords().top.slice(0, 3);
  const rows = top.length
    ? top.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.name)}</td><td class="num">${e.score.toLocaleString()}</td></tr>`).join('')
    : '<tr><td colspan="3" class="top3-empty">No records yet</td></tr>';
  top3Table.innerHTML =
    `<table class="top3-table"><thead><tr><th>#</th><th>Name</th><th class="num">Score</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderStartTable() {
  const records = loadRecords();
  renderTable(startTable, records.top, -1, records);
}

function renderOverlayTable() {
  const records = loadRecords();
  if (pending) {
    // Preview the pending run in the table, highlighted, updating as the name is typed
    const r = insertScore(records.top, { ...runEntry, name: playerName.value.trim() || 'PLAYER' });
    renderTable(overlayTable, r.list, r.index, records);
  } else {
    renderTable(overlayTable, records.top, savedIndex, records);
  }
}

// Decides whether the finished run enters the top list and shows/hides the name field
function refreshPending() {
  const records = loadRecords();
  pending = !runSaved && runEntry.score > 0 && insertScore(records.top, runEntry).index < HS_MAX;
  nameForm.classList.toggle('hidden', !pending);
  if (pending) playerName.focus();
  renderOverlayTable();
}

function saveScore() {
  if (!pending) return;
  const records = loadRecords();
  const r = insertScore(records.top, { ...runEntry, name: playerName.value.trim() || 'PLAYER' });
  records.top = r.list;
  saveRecords(records);
  pending = false;
  runSaved = true;
  savedIndex = r.index;
  nameForm.classList.add('hidden');
  renderOverlayTable();
  renderTopThree();
}

function resetRecords() {
  if (!confirm('Reset all records? This cannot be undone.')) return;
  localStorage.removeItem(HS_KEY);
  savedIndex = -1;
  renderStartTable();
  renderTopThree();
  if (gameOver && !runSaved) refreshPending();
  else renderOverlayTable();
}

// Superpower: once per game, 10 s to choose the current piece's shape
const POWER_MS = 10000;
const powerStatusEl = document.getElementById('power-status');
let powerUsed, powerLeft;

const pauseMenu = document.getElementById('pause-menu');
const pauseMain = document.getElementById('pause-main');
const pauseControls = document.getElementById('pause-controls');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const backBtn = document.getElementById('back-btn');
const startLevelSel = document.getElementById('start-level');

const MAX_START_LEVEL = 10;
let startLevel = 1; // level the next game starts from (chosen in pause menu)

function speedForLevel(l) {
  return Math.max(100, 1000 - (l - 1) * 90);
}

for (let l = 1; l <= MAX_START_LEVEL; l++) {
  startLevelSel.add(new Option(String(l), String(l)));
}
startLevelSel.value = String(startLevel);
startLevelSel.addEventListener('change', () => {
  startLevel = Number(startLevelSel.value);
});

// Screen shake when a piece locks
const SHAKE_MS = 200;
const SHAKE_PX = 4;
let shakeUntil = 0;

function triggerShake() {
  shakeUntil = performance.now() + SHAKE_MS;
}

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

// Returns the number of lines cleared by this call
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
    level = startLevel + Math.floor(lines / 10);
    dropInterval = speedForLevel(level);
    updateHUD();
  }
  return cleared;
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
  const cleared = clearLines();
  combo = cleared ? combo + 1 : 0;
  runBestCombo = Math.max(runBestCombo, combo);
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
  context.save(); // resets alpha and shadow state set by the skin
  context.globalAlpha = alpha ?? 1;
  skin.drawCell(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.restore();
}

// Skin selection: applied without reload; next frame redraws with the new skin
function applySkin(name) {
  if (!SKINS[name]) name = 'retro';
  skin = SKINS[name];
  document.documentElement.dataset.skin = name;
  localStorage.setItem('tetris-skin', name);
  skinSelect.value = name;
  if (next) drawNext();
}

function populateSkinSelect() {
  for (const [key, def] of Object.entries(SKINS)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = def.label;
    skinSelect.appendChild(opt);
  }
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
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim();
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

  const records = loadRecords();
  records.bestCombo = Math.max(records.bestCombo, runBestCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords(records);

  runEntry = { score, lines, combo: runBestCombo };
  runSaved = false;
  savedIndex = -1;

  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Score: ${score.toLocaleString()}`;
  overlayStats.textContent = `Lines: ${lines} · Best combo: ${runBestCombo}`;
  overEx.classList.remove('hidden');
  overlay.classList.remove('hidden');
  refreshPending();
}

function showPauseMainView() {
  pauseControls.classList.add('hidden');
  pauseMain.classList.remove('hidden');
}

function closePauseMenu() {
  pauseMenu.classList.add('hidden');
  showPauseMainView();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    closePauseMenu();
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlay.classList.add('hidden');
    showPauseMainView();
    pauseMenu.classList.remove('hidden');
    resumeBtn.focus();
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
  level = startLevel;
  dropInterval = speedForLevel(level);
  dropAccum = 0;
  powerUsed = false;
  powerLeft = 0;
  combo = 0;
  runBestCombo = 0;
  pending = false;
  runSaved = false;
  savedIndex = -1;
  onStartScreen = false;
  updatePowerHUD();
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  overEx.classList.add('hidden');
  nameForm.classList.add('hidden');
  playerName.value = '';
  startOverlay.classList.add('hidden');
  closePauseMenu();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

// First load: show the start screen with the high scores; the game waits for Start
function boot() {
  init();
  cancelAnimationFrame(animId);
  paused = true;
  onStartScreen = true;
  startOverlay.classList.remove('hidden');
  renderStartTable();
  renderTopThree();
}

function startGame() {
  if (!onStartScreen) return;
  onStartScreen = false;
  startOverlay.classList.add('hidden');
  paused = false;
  lastTime = performance.now();
  loop(lastTime);
}

document.addEventListener('keydown', e => {
  if (onStartScreen) {
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); startGame(); }
    return;
  }
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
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

restartBtn.addEventListener('click', () => {
  if (pending) saveScore(); // don't lose a qualifying run on restart
  init();
});
pauseRestartBtn.addEventListener('click', () => {
  if (pending) saveScore();
  init();
});
nameForm.addEventListener('submit', e => { e.preventDefault(); saveScore(); });
playerName.addEventListener('input', renderOverlayTable);
resetScoresBtn.addEventListener('click', resetRecords);
startResetBtn.addEventListener('click', resetRecords);
startBtn.addEventListener('click', startGame);
resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => {
  pauseMain.classList.add('hidden');
  pauseControls.classList.remove('hidden');
  backBtn.focus();
});
backBtn.addEventListener('click', () => {
  showPauseMainView();
  controlsBtn.focus();
});
themeBtn.addEventListener('click', toggleTheme);
skinSelect.addEventListener('change', e => applySkin(e.target.value));

populateSkinSelect();
applySkin(localStorage.getItem('tetris-skin') || 'retro');
applyTheme(document.documentElement.dataset.theme);
boot();
