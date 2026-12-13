// Ember Banner — Boot, turn controller, animation loop, enemy AI sequencing

import { TEAMS } from './config.js';
import { chooseAIAction } from './ai.js';
import { sound } from './audio.js';
import { executeAttack, executeHeal } from './combat.js';
import { bindInput } from './input.js';
import { keyOf, reconstructPath } from './pathfinding.js';
import { renderBoard } from './render.js';
import { applyShot } from './shots.js';
import {
  PHASES, createGameState, finishActivation, getActiveUnit, getUnitAt, getUnitById,
  recordLog, refreshActiveOverlays, undoPlayerMove,
} from './state.js';
import {
  hideBanner, hideOverlay, renderAllPanels, showBanner, showEndOverlay, showHelpOverlay,
} from './ui.js';

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '42', 10) || 42;
const shot = params.get('shot');

let state = createGameState(seed);
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');

let animating = false;
let enemyTimer = null;
let endShown = false;

function refresh() {
  renderAllPanels(state, confirmAction, cancelConfirm);
}

function addFloat(unit, text, color, size) {
  state.floatingTexts.push({ x: unit.x, y: unit.y, text, color, size: size || 22, life: 1.15, rise: 0 });
}

function playEventSounds(events) {
  for (const ev of events) {
    if (ev.kind === 'hit') sound.play(ev.charged ? 'charge' : 'hit');
    else if (ev.kind === 'splash') sound.play('splash');
    else if (ev.kind === 'miss' || ev.kind === 'counter_miss') sound.play('miss');
    else if (ev.kind === 'counter_hit') sound.play('hit');
    else if (ev.kind === 'heal') sound.play('heal');
    if (ev.died) sound.play('death');
  }
}

function showEventFloats(events) {
  for (const ev of events) {
    if (ev.kind === 'hit' || ev.kind === 'counter_hit') {
      addFloat(ev.target, `-${ev.damage}`, ev.died ? '#ff5a3d' : '#ffd94d', ev.died ? 27 : 23);
      ev.target.hitFlash = 0.8;
      if (ev.died) addFloat(ev.target, '☠ slain', '#ff8a70', 18);
    } else if (ev.kind === 'splash') {
      addFloat(ev.target, `-${ev.damage} splash`, '#ff9a3d', 19);
      ev.target.hitFlash = 0.7;
    } else if (ev.kind === 'miss' || ev.kind === 'counter_miss') {
      addFloat(ev.target, 'MISS', '#ffffff', 19);
    } else if (ev.kind === 'heal') {
      addFloat(ev.target, `+${ev.amount}`, '#7fe07a', 24);
      state.vfx.push({ x: ev.target.x, y: ev.target.y, color: '#7fe07a', radius: 26, life: 1 });
    }
  }
}

// Animate a unit walking along a tile path; resolves when it arrives.
function animatePath(unit, path) {
  return new Promise((resolve) => {
    if (!path || path.length <= 1) {
      unit.vx = unit.x; unit.vy = unit.y;
      resolve();
      return;
    }
    sound.play('move');
    let segment = 1;
    let t = 0;
    const step = () => {
      t += 0.16;
      const from = path[segment - 1];
      const to = path[segment];
      unit.vx = from.x + (to.x - from.x) * Math.min(1, t);
      unit.vy = from.y + (to.y - from.y) * Math.min(1, t);
      if (t >= 1) {
        segment += 1;
        t = 0;
        if (segment >= path.length) {
          unit.vx = unit.x; unit.vy = unit.y;
          resolve();
          return;
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function animateLunge(attacker, target) {
  return new Promise((resolve) => {
    const dx = Math.sign(target.x - attacker.x) * 13;
    const dy = Math.sign(target.y - attacker.y) * 13;
    let t = 0;
    const step = () => {
      t += 0.14;
      const k = Math.sin(Math.min(1, t) * Math.PI);
      attacker.lungeX = dx * k;
      attacker.lungeY = dy * k;
      if (t >= 1) {
        attacker.lungeX = 0; attacker.lungeY = 0;
        resolve();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function resolveAction(attacker, target, actionType) {
  animating = true;
  state.phase = PHASES.ANIMATING;
  refresh();
  await animateLunge(attacker, target);
  const result = actionType === 'heal'
    ? executeHeal(state, attacker, target, recordLog)
    : executeAttack(state, attacker, target, recordLog);
  playEventSounds(result.events);
  showEventFloats(result.events);
  refresh();
  await wait(620);
  animating = false;
  advanceTurn();
}

function advanceTurn() {
  const prevRound = state.round;
  finishActivation(state);
  refresh();
  if (state.winner) {
    sound.play(state.winner === TEAMS.PLAYER ? 'victory' : 'defeat');
    showBanner(state.winner === TEAMS.PLAYER ? '⚑ Victory!' : '☠ Defeat', 1600);
    if (!endShown) {
      endShown = true;
      setTimeout(() => showEndOverlay(state, restart), 900);
    }
    return;
  }
  if (state.round !== prevRound) showBanner(`Round ${state.round}`, 1100);
  const active = getActiveUnit(state);
  if (active && active.team === TEAMS.ENEMY) scheduleEnemy();
}

function scheduleEnemy() {
  clearTimeout(enemyTimer);
  enemyTimer = setTimeout(runEnemyActivation, 520);
}

async function runEnemyActivation() {
  const unit = getActiveUnit(state);
  if (!unit || unit.team !== TEAMS.ENEMY || state.winner || animating) return;
  const plan = chooseAIAction(state, unit);
  animating = true;
  state.phase = PHASES.ANIMATING;
  unit.x = plan.dest.x;
  unit.y = plan.dest.y;
  unit.moveDist = plan.moveDist;
  unit.moved = plan.moveDist > 0;
  refresh();
  await animatePath(unit, plan.path);
  animating = false;
  if (plan.action === 'attack' && plan.target && plan.target.alive) {
    await resolveAction(unit, plan.target, 'attack');
  } else if (plan.action === 'heal' && plan.target && plan.target.alive) {
    await resolveAction(unit, plan.target, 'heal');
  } else {
    recordLog(state, `${unit.name} advances and waits.`, 'info');
    advanceTurn();
  }
}

async function movePlayerTo(tile) {
  const unit = getActiveUnit(state);
  const path = reconstructPath(state.reachData.parent, tile.x, tile.y);
  const cost = state.reachData.reachable.get(keyOf(tile.x, tile.y)).cost;
  unit.x = tile.x;
  unit.y = tile.y;
  unit.moved = true;
  unit.moveDist = Math.max(0, path.length - 1);
  animating = true;
  state.phase = PHASES.ANIMATING;
  refresh();
  await animatePath(unit, path);
  animating = false;
  state.phase = PHASES.PLAYER_ACTION;
  state.cursorTile = { x: unit.x, y: unit.y };
  refreshActiveOverlays(state);
  recordLog(state, `${unit.name} moved (cost ${cost}).`, 'info');
  refresh();
}

function confirmAction() {
  if (animating || state.phase !== PHASES.CONFIRM_ACTION) return;
  const attacker = getActiveUnit(state);
  const target = getUnitById(state, state.confirmTargetId);
  if (!attacker || !target) return;
  const type = state.confirmActionType;
  state.confirmTargetId = null;
  state.confirmActionType = null;
  resolveAction(attacker, target, type);
}

function cancelConfirm() {
  if (state.phase !== PHASES.CONFIRM_ACTION) return;
  state.confirmTargetId = null;
  state.confirmActionType = null;
  const active = getActiveUnit(state);
  state.phase = active && active.moved ? PHASES.PLAYER_ACTION : PHASES.PLAYER_MOVE;
  refreshActiveOverlays(state);
  refresh();
}

function playerWait() {
  const active = getActiveUnit(state);
  if (!active || active.team !== TEAMS.PLAYER || animating || state.winner) return;
  if (state.phase !== PHASES.PLAYER_MOVE && state.phase !== PHASES.PLAYER_ACTION) return;
  recordLog(state, `${active.name} waits.`, 'info');
  advanceTurn();
}

const controller = {
  onHover(tile) {
    state.hoveredTile = tile;
    if (tile) {
      const u = getUnitAt(state, tile.x, tile.y);
      state.inspectedUnitId = u ? u.id : null;
      renderAllPanels(state, confirmAction, cancelConfirm);
    }
  },
  onTileChosen(tile) {
    sound.unlock();
    if (animating || state.winner || state.showHelp) return;
    const active = getActiveUnit(state);
    if (!active || active.team !== TEAMS.PLAYER) return;
    state.cursorTile = tile;
    const clicked = getUnitAt(state, tile.x, tile.y);

    if (state.phase === PHASES.CONFIRM_ACTION) {
      if (clicked && clicked.id === state.confirmTargetId) confirmAction();
      else cancelConfirm();
      return;
    }
    if (clicked && state.attackTargets.some((u) => u.id === clicked.id)) {
      state.confirmTargetId = clicked.id;
      state.confirmActionType = 'attack';
      state.phase = PHASES.CONFIRM_ACTION;
      sound.play('select');
      refresh();
      return;
    }
    if (clicked && state.healTargets.some((u) => u.id === clicked.id)) {
      state.confirmTargetId = clicked.id;
      state.confirmActionType = 'heal';
      state.phase = PHASES.CONFIRM_ACTION;
      sound.play('select');
      refresh();
      return;
    }
    if (state.phase === PHASES.PLAYER_MOVE && state.reachData &&
        state.reachData.reachable.has(keyOf(tile.x, tile.y)) &&
        !(tile.x === active.x && tile.y === active.y)) {
      movePlayerTo(tile);
      return;
    }
    if (clicked) {
      state.inspectedUnitId = clicked.id;
      sound.play('select');
      refresh();
    }
  },
  onCursorMove(dx, dy) {
    if (state.showHelp) return;
    state.hoveredTile = null;
    state.cursorTile = {
      x: Math.max(0, Math.min(11, state.cursorTile.x + dx)),
      y: Math.max(0, Math.min(9, state.cursorTile.y + dy)),
    };
    const u = getUnitAt(state, state.cursorTile.x, state.cursorTile.y);
    state.inspectedUnitId = u ? u.id : null;
    refresh();
  },
  onConfirmKey() {
    sound.unlock();
    if (state.showHelp) { closeHelp(); return; }
    if (state.phase === PHASES.CONFIRM_ACTION) { confirmAction(); return; }
    controller.onTileChosen(state.cursorTile);
  },
  onCancelKey() {
    if (state.showHelp) { closeHelp(); return; }
    if (state.phase === PHASES.CONFIRM_ACTION) { cancelConfirm(); return; }
    if (undoPlayerMove(state)) refresh();
  },
  onWaitKey() { playerWait(); },
  onCycleInspect() {
    const living = state.units.filter((u) => u.alive);
    const idx = living.findIndex((u) => u.id === state.inspectedUnitId);
    const next = living[(idx + 1) % living.length];
    state.inspectedUnitId = next.id;
    state.cursorTile = { x: next.x, y: next.y };
    refresh();
  },
  onHelpKey() {
    if (state.showHelp) closeHelp();
    else openHelp();
  },
  onMuteKey() {
    state.muted = sound.toggleMute();
    refresh();
  },
};

function openHelp() {
  state.showHelp = true;
  showHelpOverlay(closeHelp);
}
function closeHelp() {
  state.showHelp = false;
  hideOverlay();
  refresh();
}

function restart() {
  clearTimeout(enemyTimer);
  const muted = state.muted;
  state = createGameState(seed + Math.floor(Math.random() * 100000));
  state.muted = muted;
  sound.muted = muted;
  state.showHelp = false;
  endShown = false;
  animating = false;
  hideBanner();
  hideOverlay();
  refresh();
  const active = getActiveUnit(state);
  if (active && active.team === TEAMS.ENEMY) scheduleEnemy();
}

document.getElementById('btn-wait').addEventListener('click', () => { sound.unlock(); playerWait(); });
document.getElementById('btn-undo').addEventListener('click', () => { if (undoPlayerMove(state)) refresh(); });
document.getElementById('btn-help').addEventListener('click', openHelp);
document.getElementById('btn-mute').addEventListener('click', () => controller.onMuteKey());
document.getElementById('btn-restart').addEventListener('click', restart);

bindInput(canvas, controller);

// Fix the wait key: W is WASD-up, so waiting lives on E.
window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'e') playerWait();
});

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastTime);
  lastTime = now;
  if (!state.isShotMode) {
    for (const ft of state.floatingTexts) {
      ft.life -= dt / 1400;
      ft.rise = (ft.rise || 0) + dt * 0.028;
    }
    state.floatingTexts = state.floatingTexts.filter((ft) => ft.life > 0);
    for (const v of state.vfx) {
      v.life -= dt / 900;
      v.radius += dt * 0.03;
    }
    state.vfx = state.vfx.filter((v) => v.life > 0);
    for (const u of state.units) {
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt / 450);
      if (!u.alive && u.fadeAlpha > 0) u.fadeAlpha = Math.max(0, u.fadeAlpha - dt / 900);
    }
  }
  renderBoard(ctx, state, state.isShotMode ? 0 : now);
  requestAnimationFrame(frame);
}

if (shot && applyShot(state, shot)) {
  refresh();
  if (shot === '4') showEndOverlay(state, restart);
} else {
  state.showHelp = true;
  refresh();
  showHelpOverlay(closeHelp);
}
requestAnimationFrame(frame);
