// Ember Banner — 12x10 battlefield terrain layout and spatial helpers

import { GRID_COLS, GRID_ROWS, TERRAIN } from './config.js';

// Legend:
// . = plains, F = forest, H = hill, K = fort, R = river, B = bridge
// River runs vertically along cols 5-6 with one stone bridge chokepoint at (5,4).
const MAP_ROWS = [
  '.F..HR..F..H', // row 0: R at 5
  'FF..HR....F.', // row 1: R at 5
  '...H.R.H..F.', // row 2: R at 5
  '.F..HR..F...', // row 3: R at 5
  '.....B..H.K.', // row 4: Bridge at 5, eastern hill at 8, Ash Warlord fort at 10
  '..F.HR.H....', // row 5: R at 5, flanking hill at 4
  '.K...RR.F.H.', // row 6: R at 5,6 (closed elbow); western watchtower fort at 1
  '..F..HR...F.', // row 7: R at 6
  '....H.R.F...', // row 8: R at 6
  '.H....R.FF..', // row 9: R at 6
];

const CHAR_TO_TERRAIN = {
  '.': 'plains',
  F: 'forest',
  H: 'hill',
  K: 'fort',
  R: 'river',
  B: 'bridge',
};

export function createMap() {
  const tiles = [];
  for (let y = 0; y < GRID_ROWS; y++) {
    const row = [];
    const str = MAP_ROWS[y];
    for (let x = 0; x < GRID_COLS; x++) {
      const ch = str[x] || '.';
      const terrainId = CHAR_TO_TERRAIN[ch] || 'plains';
      // Deterministic visual variant hash per tile for procedural textures
      const variant = ((x * 73856093) ^ (y * 19349663) ^ 0x5f3759df) >>> 0;
      row.push({
        x,
        y,
        terrain: terrainId,
        variant,
      });
    }
    tiles.push(row);
  }
  return {
    cols: GRID_COLS,
    rows: GRID_ROWS,
    tiles,
    bridgePos: { x: 5, y: 4 },
    bossFortPos: { x: 10, y: 4 },
  };
}

export function inBounds(x, y) {
  return x >= 0 && x < GRID_COLS && y >= 0 && y < GRID_ROWS;
}

export function getTile(map, x, y) {
  if (!inBounds(x, y)) return null;
  return map.tiles[y][x];
}

export function getTerrain(map, x, y) {
  const tile = getTile(map, x, y);
  return tile ? TERRAIN[tile.terrain] : null;
}

export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export const CARDINAL_DIRS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

export function getNeighbors(x, y) {
  const list = [];
  for (const d of CARDINAL_DIRS) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (inBounds(nx, ny)) list.push({ x: nx, y: ny });
  }
  return list;
}

export function isWaterLike(map, x, y) {
  const tile = getTile(map, x, y);
  return tile !== null && (tile.terrain === 'river' || tile.terrain === 'bridge');
}
