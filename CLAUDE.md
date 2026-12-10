# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

No build, package manager, linter, or test suite. Nothing to install or compile.

- Run: open `index.html` directly, or serve the folder statically (e.g. `python3 -m http.server 8000`, then visit `http://localhost:8000`). Use a server if the browser blocks local script loading.
- Verify changes: reload the page in a browser and play. There are no automated tests; a "single test" does not exist.

## Architecture

Vanilla JS Tetris, three files, no globals beyond `game.js`'s top-level `const`/`let`:

- `index.html` loads `style.css` and `game.js` (script at end of body). Defines two canvases (`#board` 300×600 and `#next-canvas`), score/lines/level spans, controls list, the `#overlay` (GAME OVER) and `#pause-menu` (PAUSED) overlays. High-score ids: `#start-screen` (shown at load, Play calls `init()`; contains `#scores-panel`, `#best-combo`, `#max-lines`, `#start-reset-btn`, `#play-btn`), inside `#overlay`: `#name-form` (`#name-input`, `#save-score-btn`), `#overlay-scores`, `#reset-scores-btn`.
- Skin selector: `#skin-select` (next to `#theme-btn`). Saved in localStorage `tetris-skin`; applied before paint by an inline head script, which sets `data-skin` on `<html>` (`retro` default, `neon`, `pastel`, `pixel`).
- `game.js` holds all logic. Every element is looked up by id at load time, so the DOM ids in `index.html` are a hard contract: renaming one breaks the game silently.
- `style.css` has dark and light themes (`:root[data-theme="light"]` overrides the CSS variables). Overlay visibility is toggled via the `hidden` class.

### Game state and grid

- Board is `ROWS × COLS` (20 × 10) matrix of `0` (empty) or a color index `1–7`. Color index also selects the piece type, `SKINS[name].colors[i]` and `PIECES[i]` share the same index.
- Pieces are square matrices of the same index values. The active piece is `{ type, shape, x, y }`, held in the global `current`; `next` is the preview piece.
- `board` and `COLS/ROWS/BLOCK` size the canvas. Changing any of them requires updating the canvas `width`/`height` in `index.html` too.

### Core flow

- `init()` resets all state and starts the loop. Not called at load: the start screen waits for Play (`gameRunning` gates the keydown handler). Restart button calls it again, so it must cancel the previous `requestAnimationFrame` (it does via `animId`).
- `loop(ts)` accumulates time into `dropAccum`; when it reaches `dropInterval` the piece moves down or, if blocked, `lockPiece()` runs. Then `draw()` redraws everything and schedules the next frame. Drawing is full-redraw each frame; no dirty tracking.
- `lockPiece()` = `merge()` (write piece into board) → `clearLines()` (scoring, level, speed) → `spawn()` (promote `next`, check collision → `endGame()`).
- Movement and rotation go through `collide(shape, x, y)`, the single source of truth for legality. `tryRotate()` tries kicks `[0, -1, 1, -2, 2]`.
- Keyboard handling is one `keydown` listener. It first ignores events whose target is INPUT/SELECT/TEXTAREA (name field), then ignores everything until `gameRunning`. `KeyP` and `Escape` toggle pause and are handled before the `paused || gameOver` guard, so they work in pause but not after game over. While `paused`, all other keys are ignored. Each keypress ends with `updateHUD()`.
- Pause: `togglePause()` cancels the animation frame and shows `#pause-menu`; on resume it hides the menu and calls `loop()` directly. Menu buttons: `#resume-btn`, `#pause-restart-btn` (calls `init()`), `#controls-btn` / `#controls-back-btn` (switch between `#pause-main` and `#pause-controls` panels), `#start-level` (select 1-10, sets `startLevel`). `#overlay` is game-over only.

### Skins

- `SKINS` maps skin name → `{ colors, boardBg, grid, drawBlock }`. `boardBg`/`grid` null = use CSS (`--board-bg`, `--grid`).
- `drawBlock(context, x, y, colorIndex, size, alpha)` dispatches to `activeSkin`. Used by both the board and the next preview. Each skin must reset `globalAlpha` and `shadowBlur`.
- `applySkin(name)` swaps live, persists, sets `data-skin`, redraws. Skin CSS uses `:root[data-skin="..."]`.

### Scoring and speed

- Line clears: `LINE_SCORES[n] * level`. Hard drop adds 2 per cell, soft drop adds 1 per row. These are computed in `hardDrop()`/`softDrop()`/`clearLines()`, not in `loop`.
- Level = `startLevel + floor(lines / 10)`. `startLevel` (default 1) is chosen in the pause menu and applies to the next game (read in `init()`). `levelDropInterval(level) = max(100, 1000 − (level − 1) × 90)`, used by `init()` and `clearLines()`; recomputed only in those two.

## Conventions

- Code comments, UI strings, and README are English. Keep new user-visible text in English to match.
- Code identifiers are English.

### High scores

- Section `// ---- High scores ----` at the end of `game.js`. localStorage key `tetris-highscores` = `{ scores: [{name, score}], bestCombo, maxLines }`; `scores` is top 5, descending. Saved only when the score is > 0 and makes top 5.
- Combo: `lockPiece()` sets `combo` (+1 if `clearLines()` removed rows, else 0) and `gameBestCombo`. `showGameOverRecords()` merges best combo and max lines (`lines`) into storage at game over.
- Tables are rendered by `renderScores(container, highlightEntry)`; the new entry is highlighted with `tr.new`.
