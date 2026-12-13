// Ember Banner — Mouse and keyboard input, translated into controller intents

import { GRID_COLS, GRID_ROWS } from './config.js';
import { TILE } from './render.js';

export function tileFromEvent(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = Math.floor((event.clientX - rect.left) * scaleX / TILE);
  const y = Math.floor((event.clientY - rect.top) * scaleY / TILE);
  if (x < 0 || x >= GRID_COLS || y < 0 || y >= GRID_ROWS) return null;
  return { x, y };
}

export function bindInput(canvas, controller) {
  canvas.addEventListener('mousemove', (event) => {
    controller.onHover(tileFromEvent(canvas, event));
  });
  canvas.addEventListener('mouseleave', () => controller.onHover(null));
  canvas.addEventListener('click', (event) => {
    const tile = tileFromEvent(canvas, event);
    if (tile) controller.onTileChosen(tile);
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key;
    const lower = key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(lower)) {
      event.preventDefault();
    }
    if (key === 'ArrowUp' || lower === 'w') controller.onCursorMove(0, -1);
    else if (key === 'ArrowDown' || lower === 's') controller.onCursorMove(0, 1);
    else if (key === 'ArrowLeft' || lower === 'a') controller.onCursorMove(-1, 0);
    else if (key === 'ArrowRight' || lower === 'd') controller.onCursorMove(1, 0);
    else if (key === 'Enter' || key === ' ') controller.onConfirmKey();
    else if (key === 'Escape') controller.onCancelKey();
    else if (key === 'Tab') { event.preventDefault(); controller.onCycleInspect(); }
    else if (lower === 'h' || key === '?') controller.onHelpKey();
    else if (lower === 'm') controller.onMuteKey();
  });
}
