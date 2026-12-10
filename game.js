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
const startScreen = document.getElementById('start-screen');
const playBtn = document.getElementById('play-btn');
const startResetBtn = document.getElementById('start-reset-btn');
const scoresPanel = document.getElementById('scores-panel');
const bestComboEl = document.getElementById('best-combo');
const maxLinesEl = document.getElementById('max-lines');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const saveScoreBtn = document.getElementById('save-score-btn');
const overlayScores = document.getElementById('overlay-scores');
const resetScoresBtn = document.getElementById('reset-scores-btn');
const pauseMenu = document.getElementById('pause-menu');
const pauseMain = document.getElementById('pause-main');
const pauseControls = document.getElementById('pause-controls');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const controlsBackBtn = document.getElementById('controls-back-btn');
const startLevelSel = document.getElementById('start-level');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

// Level chosen in the pause menu; applies to the next game
let startLevel = 1;

// Ms per row at a given level; floors at 100 ms
function levelDropInterval(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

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

// Returns the number of rows cleared by this call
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
    dropInterval = levelDropInterval(level);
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
  // Combo: consecutive locks that each cleared at least one line
  combo = cleared ? combo + 1 : 0;
  gameBestCombo = Math.max(gameBestCombo, combo);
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
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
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
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Score: ${score.toLocaleString()}`;
  showGameOverRecords();
  overlay.classList.remove('hidden');
}

// Pause menu: main panel (Resume / Restart / View controls / Starting level)
// or the controls panel (key list + Back)
function showPauseMain() {
  pauseControls.classList.add('hidden');
  pauseMain.classList.remove('hidden');
}

function showPauseControls() {
  pauseMain.classList.add('hidden');
  pauseControls.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    pauseMenu.classList.add('hidden');
    showPauseMain();
    // Drop button focus so Space/Enter do not re-trigger a menu button
    if (document.activeElement) document.activeElement.blur();
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    pauseMenu.classList.remove('hidden');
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
  level = startLevel;
  paused = false;
  gameOver = false;
  dropInterval = levelDropInterval(level);
  dropAccum = 0;
  powerUsed = false;
  powerLeft = 0;
  combo = 0;
  gameBestCombo = 0;
  gameRunning = true;
  pendingScore = null;
  startScreen.classList.add('hidden');
  nameForm.classList.add('hidden');
  updatePowerHUD();
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  showPauseMain();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  // Typing in the name field must not trigger game keys
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (!gameRunning) return; // start screen still up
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

// ---- High scores ----
// localStorage 'tetris-highscores' = { scores: [{name, score}] (top 5, desc), bestCombo, maxLines }
const HS_KEY = 'tetris-highscores';
const HS_MAX = 5;
const HS_NAME_MAX = 12;

let gameRunning = false;   // false until Play is clicked
let combo = 0;            // current consecutive line-clearing locks
let gameBestCombo = 0;    // best combo in the current game
let pendingScore = null;  // score waiting for a name, null if none

function loadRecords() {
  const empty = { scores: [], bestCombo: 0, maxLines: 0 };
  try {
    const data = JSON.parse(localStorage.getItem(HS_KEY));
    if (!data || typeof data !== 'object') return empty;
    return {
      scores: Array.isArray(data.scores)
        ? data.scores.filter(e => typeof e?.name === 'string' && typeof e?.score === 'number').slice(0, HS_MAX)
        : [],
      bestCombo: Number(data.bestCombo) || 0,
      maxLines: Number(data.maxLines) || 0,
    };
  } catch (err) {
    return empty;
  }
}

function saveRecords(data) {
  localStorage.setItem(HS_KEY, JSON.stringify(data));
}

// Renders the top-5 table into container; highlightIndex is the row to mark (-1 for none)
function renderScores(container, highlightIndex = -1) {
  const { scores } = loadRecords();
  container.replaceChildren();
  const table = document.createElement('table');
  table.className = 'scores-table';
  const head = table.createTHead().insertRow();
  ['#', 'Name', 'Score'].forEach(text => {
    const th = document.createElement('th');
    th.textContent = text;
    head.appendChild(th);
  });
  const body = table.createTBody();
  if (scores.length === 0) {
    const row = body.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 3;
    cell.textContent = 'No records yet';
    cell.className = 'empty';
  }
  scores.forEach((entry, i) => {
    const row = body.insertRow();
    if (i === highlightIndex) row.className = 'new';
    row.insertCell().textContent = i + 1;
    row.insertCell().textContent = entry.name;
    row.insertCell().textContent = entry.score.toLocaleString();
  });
  container.appendChild(table);
}

function renderStartScreen() {
  const data = loadRecords();
  renderScores(scoresPanel, null);
  bestComboEl.textContent = data.bestCombo;
  maxLinesEl.textContent = data.maxLines;
}

// Called on game over: records best combo and max lines, decides if the score makes top 5
function showGameOverRecords() {
  const data = loadRecords();
  data.bestCombo = Math.max(data.bestCombo, gameBestCombo);
  data.maxLines = Math.max(data.maxLines, lines);
  saveRecords(data);

  const qualifies = score > 0 && (data.scores.length < HS_MAX || score > data.scores[data.scores.length - 1].score);
  pendingScore = qualifies ? score : null;
  nameForm.classList.toggle('hidden', !qualifies);
  if (qualifies) {
    nameInput.value = '';
    nameInput.focus();
  }
  renderScores(overlayScores, null);
  renderStartScreen();
}

function saveScore() {
  if (pendingScore === null) return;
  const name = nameInput.value.trim() || 'PLAYER';
  const entry = { name: name.slice(0, HS_NAME_MAX), score: pendingScore };
  const data = loadRecords();
  data.scores.push(entry);
  data.scores.sort((a, b) => b.score - a.score); // stable: earlier entries win ties
  data.scores = data.scores.slice(0, HS_MAX);
  saveRecords(data);
  pendingScore = null;
  nameForm.classList.add('hidden');
  renderScores(overlayScores, data.scores.indexOf(entry));
  renderStartScreen();
}

function resetRecords() {
  if (!confirm('Reset all records? This clears the high scores, best combo and max lines.')) return;
  saveRecords({ scores: [], bestCombo: 0, maxLines: 0 });
  nameForm.classList.add('hidden');
  pendingScore = null;
  renderScores(overlayScores, null);
  renderStartScreen();
}

nameInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveScore();
  }
});
saveScoreBtn.addEventListener('click', saveScore);
resetScoresBtn.addEventListener('click', resetRecords);
startResetBtn.addEventListener('click', resetRecords);

restartBtn.addEventListener('click', init);
playBtn.addEventListener('click', init);
themeBtn.addEventListener('click', toggleTheme);
resumeBtn.addEventListener('click', togglePause);
pauseRestartBtn.addEventListener('click', init);
controlsBtn.addEventListener('click', showPauseControls);
controlsBackBtn.addEventListener('click', showPauseMain);
startLevelSel.addEventListener('change', () => {
  startLevel = Number(startLevelSel.value);
});

applyTheme(document.documentElement.dataset.theme);
renderStartScreen();
