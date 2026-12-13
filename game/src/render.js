// Ember Banner — Canvas board rendering: terrain, overlays, unit silhouettes, effects

import { CLASSES, GRID_COLS, GRID_ROWS, PALETTE, TEAMS, TERRAIN } from './config.js';
import { getTile } from './map.js';
import { getAttackRange, getTilesInRange, keyOf, reconstructPath } from './pathfinding.js';
import { getActiveUnit } from './state.js';

export const TILE = 64;

export const CLASS_GLYPHS = {
  knight: '♞', lancer: '♜', archer: '➶', pyromancer: '✦', cleric: '✚', warlord: '♚',
};

// Deterministic per-tile pseudo-random in [0,1) from the tile variant hash
function tileRand(variant, salt) {
  let h = (variant ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function drawTerrainTile(ctx, tile, timeMs) {
  const t = TERRAIN[tile.terrain];
  const px = tile.x * TILE;
  const py = tile.y * TILE;
  ctx.fillStyle = (tile.x + tile.y) % 2 === 0 ? t.color : t.accent;
  ctx.fillRect(px, py, TILE, TILE);

  if (tile.terrain === 'plains') {
    ctx.strokeStyle = 'rgba(70,100,45,0.55)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const gx = px + 8 + tileRand(tile.variant, i) * 48;
      const gy = py + 12 + tileRand(tile.variant, i + 20) * 42;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2.5, gy - 6);
      ctx.moveTo(gx + 3, gy);
      ctx.lineTo(gx + 5, gy - 7);
      ctx.stroke();
    }
  } else if (tile.terrain === 'forest') {
    for (let i = 0; i < 3; i++) {
      const cx = px + 15 + tileRand(tile.variant, i + 40) * 34;
      const cy = py + 20 + tileRand(tile.variant, i + 60) * 30;
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(cx - 2, cy + 8, 4, 8);
      ctx.fillStyle = i % 2 ? '#2f5c2e' : '#3a6b36';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 17);
      ctx.lineTo(cx - 12, cy + 6);
      ctx.lineTo(cx - 5, cy + 6);
      ctx.lineTo(cx - 14, cy + 13);
      ctx.lineTo(cx + 14, cy + 13);
      ctx.lineTo(cx + 5, cy + 6);
      ctx.lineTo(cx + 12, cy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 17);
      ctx.lineTo(cx - 6, cy - 2);
      ctx.lineTo(cx + 1, cy - 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (tile.terrain === 'hill') {
    ctx.fillStyle = 'rgba(120,96,55,0.85)';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 52);
    ctx.quadraticCurveTo(px + 32, py + 8, px + 58, py + 52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.5)';
    ctx.beginPath();
    ctx.moveTo(px + 20, py + 40);
    ctx.quadraticCurveTo(px + 32, py + 14, px + 44, py + 40);
    ctx.quadraticCurveTo(px + 32, py + 32, px + 20, py + 40);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,38,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px + 12, py + 54);
    ctx.quadraticCurveTo(px + 32, py + 30, px + 52, py + 54);
    ctx.stroke();
  } else if (tile.terrain === 'river') {
    const grad = ctx.createLinearGradient(px, py, px + TILE, py + TILE);
    grad.addColorStop(0, '#4a90b8');
    grad.addColorStop(1, '#2f6d94');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(220,242,255,0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18 + Math.sin(timeMs / 700 + tile.variant % 7 + i) * 2;
      const wx = px + 6 + tileRand(tile.variant, i + 80) * 18;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 9, wy - 4, wx + 18, wy);
      ctx.quadraticCurveTo(wx + 27, wy + 4, wx + 36, wy);
      ctx.stroke();
    }
  } else if (tile.terrain === 'bridge') {
    ctx.fillStyle = '#3c7da6';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#b39a72';
    ctx.fillRect(px, py + 7, TILE, TILE - 14);
    ctx.fillStyle = '#9a7f58';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 3 + i * 16, py + 7, 2.5, TILE - 14);
    ctx.fillStyle = '#7c6d56';
    ctx.fillRect(px, py + 4, TILE, 5);
    ctx.fillRect(px, py + TILE - 9, TILE, 5);
    ctx.fillStyle = '#5f5240';
    for (const bx of [4, 28, 52]) {
      ctx.beginPath(); ctx.arc(px + bx, py + 6.5, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + bx, py + TILE - 6.5, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  } else if (tile.terrain === 'fort') {
    ctx.fillStyle = '#9b927f';
    ctx.fillRect(px + 5, py + 12, TILE - 10, TILE - 17);
    ctx.fillStyle = '#7e7663';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 6 + i * 14, py + 5, 9, 11);
    ctx.strokeStyle = 'rgba(70,62,48,0.65)';
    ctx.lineWidth = 1.4;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      ctx.moveTo(px + 5, py + 27 + r * 11);
      ctx.lineTo(px + TILE - 5, py + 27 + r * 11);
      ctx.stroke();
    }
    ctx.fillStyle = '#4a3b28';
    ctx.beginPath();
    ctx.moveTo(px + 25, py + TILE - 5);
    ctx.lineTo(px + 25, py + 40);
    ctx.quadraticCurveTo(px + 32, py + 33, px + 39, py + 40);
    ctx.lineTo(px + 39, py + TILE - 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b83737';
    ctx.beginPath();
    ctx.moveTo(px + 32, py + 5);
    ctx.lineTo(px + 32, py - 6 + 12);
    ctx.lineTo(px + 43, py + 9);
    ctx.closePath();
    ctx.fill();
  }
}

function drawOverlays(ctx, state, timeMs) {
  const active = getActiveUnit(state);
  const playerTurn = active && active.team === TEAMS.PLAYER && !state.winner;

  // Attack-range tint (from active unit, or hovered enemy for inspection)
  if (playerTurn && (state.phase === 'player_move' || state.phase === 'player_action' || state.phase === 'confirm_action')) {
    const range = getAttackRange(state.map, active);
    ctx.fillStyle = 'rgba(216,64,48,0.24)';
    for (const t of getTilesInRange(active.x, active.y, range.min, range.max)) {
      ctx.fillRect(t.x * TILE + 1, t.y * TILE + 1, TILE - 2, TILE - 2);
    }
  }

  // Reachable move tiles
  if (playerTurn && state.reachData && (state.phase === 'player_move' || state.phase === 'confirm_action')) {
    for (const tile of state.reachData.reachable.values()) {
      if (tile.x === active.x && tile.y === active.y) continue;
      ctx.fillStyle = 'rgba(66,135,245,0.27)';
      ctx.fillRect(tile.x * TILE + 2, tile.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(30,90,200,0.55)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tile.x * TILE + 2.5, tile.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
    // Path preview to hovered / cursor tile
    const target = state.hoveredTile || state.cursorTile;
    if (target && state.reachData.reachable.has(keyOf(target.x, target.y))) {
      const path = reconstructPath(state.reachData.parent, target.x, target.y);
      if (path.length > 1) {
        ctx.strokeStyle = '#ffd94d';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        path.forEach((p, i) => {
          const cx = p.x * TILE + TILE / 2;
          const cy = p.y * TILE + TILE / 2;
          if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
        });
        ctx.stroke();
        const cost = state.reachData.reachable.get(keyOf(target.x, target.y)).cost;
        ctx.fillStyle = '#241a12';
        ctx.font = 'bold 13px Georgia, serif';
        ctx.textAlign = 'center';
        const label = `move ${cost}`;
        const lx = target.x * TILE + TILE / 2;
        const ly = target.y * TILE + 13;
        ctx.fillStyle = 'rgba(255,217,77,0.92)';
        const w = ctx.measureText(label).width + 10;
        ctx.fillRect(lx - w / 2, ly - 11, w, 16);
        ctx.fillStyle = '#241a12';
        ctx.fillText(label, lx, ly + 2);
      }
    }
  }

  // Target markers: attackable enemies get a pulsing red reticle, healable allies green
  if (playerTurn) {
    const pulse = 3 + Math.sin(timeMs / 220) * 1.6;
    for (const u of state.attackTargets) {
      ctx.strokeStyle = state.confirmTargetId === u.id ? '#ff2d1e' : 'rgba(255,60,40,0.9)';
      ctx.lineWidth = state.confirmTargetId === u.id ? 3.5 : 2.5;
      const px = u.x * TILE; const py = u.y * TILE; const r = 9 + pulse;
      for (const [cx, cy, dx, dy] of [[px, py, 1, 1], [px + TILE, py, -1, 1], [px, py + TILE, 1, -1], [px + TILE, py + TILE, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * 3, cy + dy * (3 + r));
        ctx.lineTo(cx + dx * 3, cy + dy * 3);
        ctx.lineTo(cx + dx * (3 + r), cy + dy * 3);
        ctx.stroke();
      }
    }
    for (const u of state.healTargets) {
      ctx.strokeStyle = 'rgba(70,190,80,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(u.x * TILE + TILE / 2, u.y * TILE + TILE / 2, 27 + pulse * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Hover / keyboard cursor
  const cursor = state.hoveredTile || state.cursorTile;
  if (cursor && !state.winner) {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cursor.x * TILE + 2, cursor.y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = 'rgba(36,26,18,0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cursor.x * TILE + 4.5, cursor.y * TILE + 4.5, TILE - 9, TILE - 9);
  }
}

// Distinct silhouette per class, drawn around center (cx, cy) with radius r
function drawSilhouette(ctx, unit, cx, cy, r, primary, accent) {
  ctx.fillStyle = primary;
  ctx.strokeStyle = 'rgba(20,12,6,0.85)';
  ctx.lineWidth = 2;
  const body = (pathFn) => { ctx.beginPath(); pathFn(); ctx.closePath(); ctx.fill(); ctx.stroke(); };

  if (unit.classId === 'knight' || unit.classId === 'warlord') {
    // Broad shield-body with horned helm
    body(() => {
      ctx.moveTo(cx - r * 0.78, cy - r * 0.25);
      ctx.lineTo(cx + r * 0.78, cy - r * 0.25);
      ctx.lineTo(cx + r * 0.62, cy + r * 0.55);
      ctx.quadraticCurveTo(cx, cy + r * 1.05, cx - r * 0.62, cy + r * 0.55);
    });
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.52, r * 0.42, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = accent; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy - r * 0.72); ctx.quadraticCurveTo(cx - r * 0.95, cy - r * 0.95, cx - r * 0.85, cy - r * 0.35);
    ctx.moveTo(cx + r * 0.4, cy - r * 0.72); ctx.quadraticCurveTo(cx + r * 0.95, cy - r * 0.95, cx + r * 0.85, cy - r * 0.35);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 2, cy - r * 0.15, 4, r * 0.85);
    ctx.fillRect(cx - r * 0.34, cy + r * 0.12, r * 0.68, 4);
  } else if (unit.classId === 'lancer') {
    // Horse profile + long lance
    body(() => {
      ctx.ellipse(cx - r * 0.08, cy + r * 0.28, r * 0.82, r * 0.44, 0, 0, Math.PI * 2);
    });
    body(() => {
      ctx.moveTo(cx + r * 0.42, cy + r * 0.1);
      ctx.lineTo(cx + r * 0.78, cy - r * 0.62);
      ctx.lineTo(cx + r * 1.0, cy - r * 0.42);
      ctx.lineTo(cx + r * 0.72, cy + r * 0.22);
    });
    ctx.strokeStyle = primary; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy + r * 0.62); ctx.lineTo(cx - r * 0.7, cy + r * 1.0);
    ctx.moveTo(cx + r * 0.42, cy + r * 0.62); ctx.lineTo(cx + r * 0.58, cy + r * 1.0);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(cx - r * 0.12, cy - r * 0.42, r * 0.34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.5, cy - r * 0.1);
    ctx.lineTo(cx + r * 1.12, cy - r * 0.78);
    ctx.stroke();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.moveTo(cx + r * 1.12, cy - r * 0.78);
    ctx.lineTo(cx + r * 0.9, cy - r * 0.72);
    ctx.lineTo(cx + r * 1.02, cy - r * 0.55);
    ctx.closePath(); ctx.fill();
  } else if (unit.classId === 'archer') {
    // Hooded figure with a tall bow
    body(() => {
      ctx.moveTo(cx - r * 0.55, cy + r * 0.95);
      ctx.quadraticCurveTo(cx - r * 0.62, cy - r * 0.2, cx - r * 0.3, cy - r * 0.72);
      ctx.quadraticCurveTo(cx, cy - r * 1.02, cx + r * 0.3, cy - r * 0.72);
      ctx.quadraticCurveTo(cx + r * 0.55, cy - r * 0.1, cx + r * 0.5, cy + r * 0.95);
    });
    ctx.fillStyle = '#f2d5b8';
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.52, r * 0.27, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(cx + r * 0.52, cy - r * 0.05, r * 0.78, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.4;
    const bx = cx + r * 0.52 + Math.cos(Math.PI * 0.42) * r * 0.78;
    const by = Math.sin(Math.PI * 0.42) * r * 0.78;
    ctx.beginPath();
    ctx.moveTo(bx, cy - r * 0.05 - by);
    ctx.lineTo(cx + r * 0.28, cy - r * 0.05);
    ctx.lineTo(bx, cy - r * 0.05 + by);
    ctx.stroke();
  } else if (unit.classId === 'pyromancer') {
    // Pointed hat, robe, flame orb
    body(() => {
      ctx.moveTo(cx - r * 0.62, cy + r * 0.98);
      ctx.quadraticCurveTo(cx - r * 0.4, cy + r * 0.1, cx - r * 0.34, cy - r * 0.3);
      ctx.lineTo(cx + r * 0.34, cy - r * 0.3);
      ctx.quadraticCurveTo(cx + r * 0.42, cy + r * 0.2, cx + r * 0.62, cy + r * 0.98);
    });
    ctx.fillStyle = accent;
    body(() => {
      ctx.moveTo(cx - r * 0.52, cy - r * 0.34);
      ctx.lineTo(cx + r * 0.12, cy - r * 1.18);
      ctx.lineTo(cx + r * 0.52, cy - r * 0.34);
    });
    ctx.fillStyle = '#f2d5b8';
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.28, r * 0.26, 0, Math.PI * 2); ctx.fill();
    const flame = ctx.createRadialGradient(cx + r * 0.72, cy - r * 0.28, 1, cx + r * 0.72, cy - r * 0.28, r * 0.42);
    flame.addColorStop(0, '#fff3b0');
    flame.addColorStop(0.55, '#f59e0b');
    flame.addColorStop(1, 'rgba(220,60,30,0.15)');
    ctx.fillStyle = flame;
    ctx.beginPath(); ctx.arc(cx + r * 0.72, cy - r * 0.28, r * 0.42, 0, Math.PI * 2); ctx.fill();
  } else {
    // Cleric: white-trimmed robe, halo, staff cross
    body(() => {
      ctx.moveTo(cx - r * 0.6, cy + r * 0.98);
      ctx.quadraticCurveTo(cx - r * 0.45, cy - r * 0.15, cx - r * 0.28, cy - r * 0.55);
      ctx.lineTo(cx + r * 0.28, cy - r * 0.55);
      ctx.quadraticCurveTo(cx + r * 0.45, cy - r * 0.05, cx + r * 0.6, cy + r * 0.98);
    });
    ctx.fillStyle = '#f2d5b8';
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.55, r * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.95, r * 0.42, r * 0.16, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.66, cy + r * 0.95);
    ctx.lineTo(cx + r * 0.66, cy - r * 0.75);
    ctx.stroke();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.66, cy - r * 0.98); ctx.lineTo(cx + r * 0.66, cy - r * 0.52);
    ctx.moveTo(cx + r * 0.46, cy - r * 0.8); ctx.lineTo(cx + r * 0.86, cy - r * 0.8);
    ctx.stroke();
  }
}

function drawUnit(ctx, state, unit, timeMs) {
  const active = getActiveUnit(state);
  const isActive = active && active.id === unit.id && !state.winner;
  const bob = state.isShotMode ? 0 : Math.sin(timeMs / 480 + unit.x * 1.7 + unit.y) * 1.6;
  const cx = unit.vx * TILE + TILE / 2 + (unit.lungeX || 0);
  const cy = unit.vy * TILE + TILE / 2 + (unit.lungeY || 0) + bob;
  const r = unit.isBoss ? 24 : 20;
  const primary = unit.team === TEAMS.PLAYER ? PALETTE.playerPrimary : PALETTE.enemyPrimary;
  const accent = unit.isBoss ? PALETTE.bossGold
    : unit.team === TEAMS.PLAYER ? PALETTE.playerAccent : PALETTE.enemyAccent;

  ctx.save();
  ctx.globalAlpha = unit.fadeAlpha ?? 1;
  if (unit.acted && !isActive) ctx.globalAlpha *= 0.62;

  // Ground shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.98, r * 0.85, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.team === TEAMS.PLAYER ? '#49b8b4' : '#df5c52';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.95, r * 0.92, r * 0.36, 0, 0, Math.PI * 2); ctx.stroke();

  if (isActive) {
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3.5;
    const rr = r + 7 + (state.isShotMode ? 0 : Math.sin(timeMs / 200) * 1.8);
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
    // Bouncing marker arrow
    ctx.fillStyle = '#ffd94d';
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 1.4;
    const ay = cy - r - 17 + (state.isShotMode ? 0 : Math.sin(timeMs / 200) * 2.5);
    ctx.beginPath();
    ctx.moveTo(cx - 7, ay); ctx.lineTo(cx + 7, ay); ctx.lineTo(cx, ay + 9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  drawSilhouette(ctx, unit, cx, cy, r, primary, accent);

  if (unit.hitFlash > 0) {
    ctx.globalAlpha = Math.min(0.75, unit.hitFlash);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = unit.fadeAlpha ?? 1;
  }

  // Name + HP bar
  const barW = 52;
  const barX = unit.vx * TILE + TILE / 2 - barW / 2;
  const barY = unit.vy * TILE + TILE - 13;
  ctx.font = 'bold 10.5px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(20,13,8,0.72)';
  const nameW = ctx.measureText(unit.short).width + 8;
  ctx.fillRect(unit.vx * TILE + TILE / 2 - nameW / 2, unit.vy * TILE + 1.5, nameW, 13);
  ctx.fillStyle = unit.isBoss ? '#ffd94d' : '#fff8e8';
  ctx.fillText(unit.short, unit.vx * TILE + TILE / 2, unit.vy * TILE + 11.5);

  ctx.fillStyle = 'rgba(20,13,8,0.8)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, 9);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#6fbf4a' : frac > 0.25 ? '#e8a33d' : '#e04c3d';
  ctx.fillRect(barX, barY, barW * frac, 7);
  ctx.font = 'bold 8.5px Georgia, serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(`${unit.hp}/${unit.maxHp}`, unit.vx * TILE + TILE / 2, barY + 6.5);
  ctx.restore();
}

function drawFloatingTexts(ctx, state) {
  ctx.textAlign = 'center';
  for (const ft of state.floatingTexts) {
    const alpha = Math.max(0, Math.min(1, ft.life));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `bold ${ft.size || 21}px Georgia, serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20,13,8,0.85)';
    const x = ft.x * TILE + TILE / 2;
    const y = ft.y * TILE + 22 - (ft.rise || 0);
    ctx.strokeText(ft.text, x, y);
    ctx.fillStyle = ft.color || '#fff';
    ctx.fillText(ft.text, x, y);
    ctx.restore();
  }
  for (const v of state.vfx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, v.life));
    ctx.strokeStyle = v.color || '#ffd94d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(v.x * TILE + TILE / 2, v.y * TILE + TILE / 2, v.radius || 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function renderBoard(ctx, state, timeMs) {
  ctx.clearRect(0, 0, GRID_COLS * TILE, GRID_ROWS * TILE);
  for (let y = 0; y < GRID_ROWS; y++) {
    for (let x = 0; x < GRID_COLS; x++) drawTerrainTile(ctx, getTile(state.map, x, y), timeMs);
  }
  // Grid lines
  ctx.strokeStyle = 'rgba(40,30,18,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= GRID_COLS; x++) { ctx.moveTo(x * TILE + 0.5, 0); ctx.lineTo(x * TILE + 0.5, GRID_ROWS * TILE); }
  for (let y = 0; y <= GRID_ROWS; y++) { ctx.moveTo(0, y * TILE + 0.5); ctx.lineTo(GRID_COLS * TILE, y * TILE + 0.5); }
  ctx.stroke();

  drawOverlays(ctx, state, timeMs);

  const units = state.units.filter((u) => u.alive || (u.fadeAlpha ?? 1) > 0.02)
    .sort((a, b) => a.vy - b.vy);
  for (const unit of units) drawUnit(ctx, state, unit, timeMs);

  drawFloatingTexts(ctx, state);

  // Soft vignette
  const vg = ctx.createRadialGradient(384, 320, 330, 384, 320, 560);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(30,18,8,0.22)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, GRID_COLS * TILE, GRID_ROWS * TILE);
}

export function classGlyph(classId) {
  return CLASS_GLYPHS[classId] || '●';
}

export function className(classId) {
  return CLASSES[classId] ? CLASSES[classId].name : classId;
}
