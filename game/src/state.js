// Ember Banner — Core game state, initiative order, activations, logging, and win/lose checks

import { CLASSES, INITIAL_ROSTER, TEAMS, createRng } from './config.js';
import { createMap, getTerrain } from './map.js';
import { getAttackableTargets, getHealableTargets, getReachableTiles } from './pathfinding.js';

export const PHASES = {
  PLAYER_MOVE: 'player_move',       // Active player unit may move or act in place
  PLAYER_ACTION: 'player_action',   // Active player unit has moved; choose target or wait (Esc undoes move)
  CONFIRM_ACTION: 'confirm_action', // Target selected for combat/heal preview; confirm or cancel
  ENEMY_TURN: 'enemy_turn',         // Enemy AI thinking/animating
  ANIMATING: 'animating',           // Movement/attack animation in flight
  GAME_OVER: 'game_over',           // Victory or Defeat
};

/**
 * Creates a fresh deterministic game state for a given RNG seed.
 */
export function createGameState(seed = 42) {
  const map = createMap();
  const rng = createRng(seed);

  const units = INITIAL_ROSTER.map((spec) => {
    const cls = CLASSES[spec.classId];
    return {
      id: spec.id,
      name: spec.name,
      short: spec.short,
      team: spec.team,
      classId: spec.classId,
      x: spec.x,
      y: spec.y,
      // Visual coordinates for smooth animation interpolation
      vx: spec.x,
      vy: spec.y,
      lungeX: 0,
      lungeY: 0,
      hitFlash: 0,
      fadeAlpha: 1,
      hp: cls.maxHp + (spec.hpBonus || 0),
      maxHp: cls.maxHp + (spec.hpBonus || 0),
      spd: cls.spd,
      alive: true,
      acted: false,
      moved: false,
      moveDist: 0,
      isBoss: Boolean(cls.isBoss),
    };
  });

  const state = {
    seed,
    rng,
    map,
    units,
    round: 1,
    turnOrder: [], // Array of unit IDs in initiative order (includes fallen units greyed out)
    activeIndex: 0,
    phase: PHASES.PLAYER_MOVE,
    winner: null, // TEAMS.PLAYER | TEAMS.ENEMY | null
    winReason: '',

    // Player interaction state
    selectedUnitId: null,
    inspectedUnitId: null,
    moveOrigin: null, // { x, y } saved so Esc can undo move before acting
    reachData: null, // { reachable, parent, costMap }
    attackTargets: [], // Enemy units in attack range from current tile
    healTargets: [], // Wounded allies in heal range from current tile
    confirmTargetId: null,
    confirmActionType: null, // 'attack' | 'heal'
    hoveredTile: null, // { x, y }
    cursorTile: { x: 3, y: 4 },

    // UI overlays & logs
    showHelp: true,
    muted: false,
    log: [],
    stats: {
      rounds: 1,
      damageDealt: 0,
      damageTaken: 0,
      healingDone: 0,
      unitsLost: 0,
      enemiesSlain: 0,
    },

    // Transient visual effects (also populated cleanly by shots.js)
    floatingTexts: [],
    vfx: [],
    isShotMode: false,
  };

  buildTurnOrder(state);
  recordLog(state, 'Round 1 — Advance across the stone bridge and defeat the Ash Warlord.', 'round');
  startCurrentActivation(state);
  return state;
}

export function getUnitById(state, id) {
  return state.units.find((u) => u.id === id) || null;
}

export function getUnitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function getActiveUnit(state) {
  const id = state.turnOrder[state.activeIndex];
  return id ? getUnitById(state, id) : null;
}

export function getLivingUnits(state, team = null) {
  return state.units.filter((u) => u.alive && (team === null || u.team === team));
}

export function recordLog(state, text, kind = 'info') {
  state.log.push({
    id: state.log.length + 1,
    round: state.round,
    text,
    kind,
  });
  if (state.log.length > 40) {
    state.log.shift();
  }
}

/**
 * Sorts units by speed descending (player wins speed ties, then roster order).
 * Dead units remain in the array at the end so the turn bar shows battle attrition.
 */
export function buildTurnOrder(state) {
  const living = state.units.filter((u) => u.alive);
  const dead = state.units.filter((u) => !u.alive);

  living.sort((a, b) => {
    if (b.spd !== a.spd) return b.spd - a.spd;
    if (a.team !== b.team) return a.team === TEAMS.PLAYER ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  for (const u of state.units) {
    u.acted = false;
    u.moved = false;
    u.moveDist = 0;
  }

  state.turnOrder = [...living.map((u) => u.id), ...dead.map((u) => u.id)];
  state.activeIndex = 0;
}

/**
 * Refreshes move and attack/heal overlays for the currently active unit.
 */
export function refreshActiveOverlays(state) {
  const unit = getActiveUnit(state);
  if (!unit || !unit.alive) {
    state.reachData = null;
    state.attackTargets = [];
    state.healTargets = [];
    return;
  }

  if (unit.team === TEAMS.PLAYER && !unit.moved) {
    state.reachData = getReachableTiles(state, unit);
  } else {
    state.reachData = null;
  }

  state.attackTargets = getAttackableTargets(state, unit, unit.x, unit.y);
  state.healTargets = getHealableTargets(state, unit, unit.x, unit.y);
}

/**
 * Begins the activation of the unit at `state.activeIndex`.
 * Applies Fort healing if the unit starts on a Fort tile.
 * Returns any fort-heal event for floating text/SFX.
 */
export function startCurrentActivation(state) {
  if (state.winner) {
    state.phase = PHASES.GAME_OVER;
    return null;
  }

  // Advance past dead or already-acted units
  while (state.activeIndex < state.turnOrder.length) {
    const u = getActiveUnit(state);
    if (u && u.alive && !u.acted) break;
    state.activeIndex += 1;
  }

  // If everyone acted, start a new round
  if (state.activeIndex >= state.turnOrder.length) {
    state.round += 1;
    state.stats.rounds = state.round;
    buildTurnOrder(state);
    recordLog(state, `Round ${state.round} begins.`, 'round');
  }

  const unit = getActiveUnit(state);
  if (!unit || !unit.alive) {
    checkWinLose(state);
    return null;
  }

  unit.moved = false;
  unit.moveDist = 0;
  state.selectedUnitId = unit.id;
  state.inspectedUnitId = null;
  state.moveOrigin = { x: unit.x, y: unit.y };
  state.confirmTargetId = null;
  state.confirmActionType = null;
  state.cursorTile = { x: unit.x, y: unit.y };

  // Fort regeneration at activation start
  let fortHealEvent = null;
  const terrain = getTerrain(state.map, unit.x, unit.y);
  if (terrain && terrain.healTurn > 0 && unit.hp < unit.maxHp) {
    const healed = Math.min(terrain.healTurn, unit.maxHp - unit.hp);
    unit.hp += healed;
    if (unit.team === TEAMS.PLAYER) state.stats.healingDone += healed;
    recordLog(state, `${unit.name} recovered +${healed} HP at the Stone Fort.`, 'heal');
    fortHealEvent = { kind: 'fort_heal', target: unit, amount: healed };
  }

  if (unit.team === TEAMS.PLAYER) {
    state.phase = PHASES.PLAYER_MOVE;
    refreshActiveOverlays(state);
  } else {
    state.phase = PHASES.ENEMY_TURN;
    state.reachData = null;
    state.attackTargets = [];
    state.healTargets = [];
  }

  return fortHealEvent;
}

/**
 * Checks victory and defeat conditions.
 * Victory: Ash Warlord is slain OR all enemies are defeated.
 * Defeat: All player units are defeated.
 */
export function checkWinLose(state) {
  if (state.winner) return state.winner;

  const livingPlayers = getLivingUnits(state, TEAMS.PLAYER);
  const livingEnemies = getLivingUnits(state, TEAMS.ENEMY);
  const warlord = state.units.find((u) => u.isBoss);

  if (livingPlayers.length === 0) {
    state.winner = TEAMS.ENEMY;
    state.winReason = 'The Ember Vanguard has fallen before the Ashen Host.';
    state.phase = PHASES.GAME_OVER;
    recordLog(state, 'Defeat — All Ember Vanguard units have fallen.', 'defeat');
    return state.winner;
  }

  if (livingEnemies.length === 0 || (warlord && !warlord.alive)) {
    state.winner = TEAMS.PLAYER;
    state.winReason =
      livingEnemies.length === 0
        ? 'The Ashen Host has been completely routed!'
        : 'The Ash Warlord has fallen! The Ashen Host breaks and scatters.';
    state.phase = PHASES.GAME_OVER;
    recordLog(state, 'Victory — The Ash Warlord is defeated!', 'victory');
    return state.winner;
  }

  return null;
}

/**
 * Marks the active unit's activation complete, checks win/lose, and advances turn.
 */
export function finishActivation(state) {
  const unit = getActiveUnit(state);
  if (unit) {
    unit.acted = true;
  }
  state.confirmTargetId = null;
  state.confirmActionType = null;
  state.moveOrigin = null;
  state.reachData = null;
  state.attackTargets = [];
  state.healTargets = [];

  if (checkWinLose(state)) {
    return null;
  }

  state.activeIndex += 1;
  return startCurrentActivation(state);
}

/**
 * Undoes a player move during PLAYER_ACTION or CONFIRM_ACTION before an action is taken.
 */
export function undoPlayerMove(state) {
  const unit = getActiveUnit(state);
  if (!unit || unit.team !== TEAMS.PLAYER || !unit.moved || !state.moveOrigin) return false;
  unit.x = state.moveOrigin.x;
  unit.y = state.moveOrigin.y;
  unit.vx = unit.x;
  unit.vy = unit.y;
  unit.moved = false;
  unit.moveDist = 0;
  state.confirmTargetId = null;
  state.confirmActionType = null;
  state.phase = PHASES.PLAYER_MOVE;
  state.cursorTile = { x: unit.x, y: unit.y };
  refreshActiveOverlays(state);
  return true;
}
