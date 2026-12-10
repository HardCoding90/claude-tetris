# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

No build, package manager, linter, or test suite. Nothing to install or compile.

- Run: open `index.html` directly, or serve the folder statically (e.g. `python3 -m http.server 8000`, then visit `http://localhost:8000`). Use a server if the browser blocks local script loading.
- Verify changes: reload the page in a browser and play. There are no automated tests; a "single test" does not exist.

## Architecture

Vanilla JS Tetris, three files, no globals beyond `game.js`'s top-level `const`/`let`:

- `index.html` loads `style.css` and `game.js` (script at end of body). Defines two canvases (`#board` 300×600 and `#next-canvas`), score/lines/level spans, controls list, the `#overlay` used for GAME OVER, and the `#pause-menu` overlay.
- `game.js` holds all logic. Every element is looked up by id at load time, so the DOM ids in `index.html` are a hard contract: renaming one breaks the game silently.
- `style.css` has dark and light themes (`:root[data-theme="light"]` overrides the CSS variables). Overlay visibility is toggled via the `hidden` class.

### Game state and grid

- Board is `ROWS × COLS` (20 × 10) matrix of `0` (empty) or a color index `1–7`. Color index also selects the piece type, `SKINS[name].colors[i]` and `PIECES[i]` share the same index. Each skin (`retro`, `neon`, `pastel`, `pixel`) supplies its palette and `drawCell`; the active one is `skin`, switched by `applySkin()` and persisted in `localStorage` (`tetris-skin`).
- Pieces are square matrices of the same index values. The active piece is `{ type, shape, x, y }`, held in the global `current`; `next` is the preview piece.
- `board` and `COLS/ROWS/BLOCK` size the canvas. Changing any of them requires updating the canvas `width`/`height` in `index.html` too.

### Core flow

- `init()` resets all state and starts the loop. Restart button calls it again, so it must cancel the previous `requestAnimationFrame` (it does via `animId`).
- `loop(ts)` accumulates time into `dropAccum`; when it reaches `dropInterval` the piece moves down or, if blocked, `lockPiece()` runs. Then `draw()` redraws everything and schedules the next frame. Drawing is full-redraw each frame; no dirty tracking.
- `lockPiece()` = `merge()` (write piece into board) → `clearLines()` (scoring, level, speed) → `spawn()` (promote `next`, check collision → `endGame()`).
- Movement and rotation go through `collide(shape, x, y)`, the single source of truth for legality. `tryRotate()` tries kicks `[0, -1, 1, -2, 2]`.
- Keyboard handling is one `keydown` listener. `KeyP` and `Escape` toggle the pause menu and are handled before the `paused || gameOver` guard, so they work in pause but not after game over. Each keypress ends with `updateHUD()`.
- Pause: `togglePause()` cancels the animation frame and shows `#pause-menu` (Resume, Restart, View controls, Starting level `#start-level`). The `paused` flag blocks all game keys while the menu is open. Resume calls `loop()` directly. Restart calls `init()`, which hides the menu and starts from `startLevel`.

### Scoring and speed

- Combo = consecutive locks that clear ≥1 line (`combo`, `runBestCombo`). Records in `localStorage` key `tetris-highscores`: `{ top[≤5], bestCombo, maxLines }`, read/written via `loadRecords()`/`saveRecords()`. `insertScore()` ranks entries. `boot()` shows `#start-overlay` until Enter/Start (`onStartScreen` ignores game keys). Game over uses `#over-extra` (name form when the score makes top 5, then Save, which also runs on Restart).
- Line clears: `LINE_SCORES[n] * level`. Hard drop adds 2 per cell, soft drop adds 1 per row. These are computed in `hardDrop()`/`softDrop()`/`clearLines()`, not in `loop`.
- Level = `startLevel + floor(lines / 10)` (`startLevel` defaults to 1, set in the pause menu). `dropInterval = speedForLevel(level) = max(100, 1000 − (level − 1) × 90)`, recomputed in `clearLines()` and `init()`.

## Conventions

- Code comments, UI strings, and README are English. Keep new user-visible text in English to match.
- Code identifiers are English.
