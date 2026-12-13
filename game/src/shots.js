// Ember Banner — Deterministic screenshot staging (?shot=1..4)
// Each shot arranges a real mid-battle state through the game's own state
// objects, then lets the normal renderer draw it. No fake imagery.

import { TEAMS } from './config.js';
import { buildTurnOrder, getUnitById, recordLog, refreshActiveOverlays } from './state.js';

function place(state, id, x, y, hp) {
  const u = getUnitById(state, id);
  u.x = x; u.y = y; u.vx = x; u.vy = y;
  if (hp !== undefined) u.hp = hp;
  return u;
}

function slay(state, id) {
  const u = getUnitById(state, id);
  u.hp = 0; u.alive = false; u.fadeAlpha = 0;
  return u;
}

function setActive(state, id, actedIds) {
  buildTurnOrder(state);
  for (const actedId of actedIds) {
    const u = getUnitById(state, actedId);
    if (u) u.acted = true;
  }
  state.activeIndex = state.turnOrder.indexOf(id);
  const active = getUnitById(state, id);
  active.acted = false;
  active.moved = false;
  active.moveDist = 0;
  state.selectedUnitId = id;
  state.cursorTile = { x: active.x, y: active.y };
  state.moveOrigin = { x: active.x, y: active.y };
  state.phase = active.team === TEAMS.PLAYER ? 'player_move' : 'enemy_turn';
  refreshActiveOverlays(state);
  return active;
}

function float(state, x, y, text, color, size = 23) {
  state.floatingTexts.push({ x, y, text, color, size, life: 1, rise: 6 });
}

// Shot 1 (cover): Archer on the west hill, move overlay + attack markers,
// damage preview vs the Cinder Guard across the bridge.
function stageCover(state) {
  state.round = 3;
  state.stats.rounds = 3;
  place(state, 'p_alden', 5, 4, 27);       // Knight holds the bridge
  place(state, 'p_greta', 4, 5, 31);
  place(state, 'p_lyra', 4, 3, 19);
  place(state, 'p_rowan', 4, 2, 22);       // Archer on hill (4,2)? map row2 col4='.' -> use (3,2) hill
  place(state, 'p_rowan', 3, 2, 26);
  place(state, 'p_cinder', 3, 5, 14);
  place(state, 'p_mira', 2, 6, 26);
  place(state, 'e_warlord', 10, 4, 38);
  place(state, 'e_guard', 7, 4, 24);
  place(state, 'e_rider', 7, 2, 18);
  place(state, 'e_striker', 7, 6, 26);
  place(state, 'e_bow', 9, 3, 22);
  place(state, 'e_pyro', 8, 5, 12);
  place(state, 'e_priest', 10, 5, 22);
  recordLog(state, 'Ser Alden struck Cinder Guard for 4 dmg.', 'hit');
  recordLog(state, 'Dread Rider missed Lyra! (forest cover)', 'miss');
  recordLog(state, 'Cinder Splash scorched Ember Acolyte for 4 dmg.', 'hit');
  recordLog(state, 'Round 3 — hold the bridge, archers to the hills.', 'round');
  // Rowan (archer, spd 7) acts; rider already acted
  const archer = setActive(state, 'p_rowan', ['e_rider', 'e_striker']);
  state.hoveredTile = { x: 4, y: 2 };
  // Confirm-preview vs Dread Rider at (7,2): distance 4, hill gives range 2-4
  state.phase = 'confirm_action';
  state.confirmTargetId = 'e_rider';
  state.confirmActionType = 'attack';
  state.attackTargets = [getUnitById(state, 'e_rider')];
  refreshActiveOverlays(state);
  state.phase = 'confirm_action';
  state.confirmTargetId = 'e_rider';
  state.confirmActionType = 'attack';
  state.attackTargets = [getUnitById(state, 'e_rider')];
  return archer;
}

// Shot 2: Pyromancer splash preview into a clustered enemy group,
// floating damage numbers from the previous exchange.
function stageSplash(state) {
  state.round = 4;
  state.stats.rounds = 4;
  place(state, 'p_alden', 6, 4, 21);
  place(state, 'p_greta', 5, 4, 26);
  place(state, 'p_lyra', 6, 3, 15);
  place(state, 'p_rowan', 4, 2, 18);
  place(state, 'p_cinder', 6, 5, 13);
  place(state, 'p_mira', 4, 6, 20);
  place(state, 'e_warlord', 10, 4, 38);
  place(state, 'e_guard', 7, 4, 17);
  place(state, 'e_rider', 7, 3, 9);
  place(state, 'e_striker', 7, 5, 14);
  place(state, 'e_bow', 9, 2, 16);
  place(state, 'e_pyro', 8, 4, 8);
  place(state, 'e_priest', 10, 6, 22);
  recordLog(state, 'Lyra charged Dread Rider for 9 dmg [Charge].', 'hit');
  recordLog(state, 'Ashbow missed Ser Alden!', 'miss');
  recordLog(state, 'Ser Alden slew Soot Striker (6 dmg)!', 'kill');
  recordLog(state, 'Hollow Priest healed Ash Warlord for +6 HP.', 'heal');
  float(state, 7, 3, '-9', '#ffd94d', 26);
  float(state, 6, 4, 'MISS', '#ffffff', 19);
  const pyro = setActive(state, 'p_cinder', ['e_rider', 'p_lyra']);
  state.phase = 'confirm_action';
  state.confirmTargetId = 'e_striker';
  state.confirmActionType = 'attack';
  refreshActiveOverlays(state);
  state.phase = 'confirm_action';
  state.confirmTargetId = 'e_striker';
  state.confirmActionType = 'attack';
  state.attackTargets = [getUnitById(state, 'e_guard'), getUnitById(state, 'e_striker')];
  state.hoveredTile = { x: 7, y: 5 };
  return pyro;
}

// Shot 3: Cleric heal moment at the fort assault, attrition in the turn bar.
function stageHeal(state) {
  state.round = 6;
  state.stats.rounds = 6;
  place(state, 'p_alden', 8, 4, 12);
  place(state, 'p_greta', 7, 5, 18);
  place(state, 'p_lyra', 8, 3, 7);
  place(state, 'p_rowan', 6, 2, 11);
  place(state, 'p_cinder', 7, 4, 9);
  place(state, 'p_mira', 7, 3, 16);
  place(state, 'e_warlord', 10, 4, 26);
  slay(state, 'e_guard');
  place(state, 'e_rider', 9, 3, 6);
  slay(state, 'e_striker');
  place(state, 'e_bow', 10, 2, 13);
  place(state, 'e_pyro', 9, 5, 5);
  place(state, 'e_priest', 10, 6, 15);
  recordLog(state, 'Cinder slew Cinder Guard (8 dmg)!', 'kill');
  recordLog(state, 'Ash Warlord struck Ser Alden for 7 dmg.', 'hit');
  recordLog(state, 'Lyra countered Dread Rider for 5 dmg.', 'counter');
  recordLog(state, 'Round 6 — the fort is in reach. Keep Alden standing!', 'round');
  float(state, 8, 3, '+11', '#7fe07a', 26);
  float(state, 10, 4, '-6', '#ffd94d', 24);
  const cleric = setActive(state, 'p_mira', ['e_rider', 'p_lyra', 'e_bow']);
  state.phase = 'confirm_action';
  state.confirmTargetId = 'p_lyra';
  state.confirmActionType = 'heal';
  refreshActiveOverlays(state);
  state.phase = 'confirm_action';
  state.confirmTargetId = 'p_lyra';
  state.confirmActionType = 'heal';
  state.healTargets = [getUnitById(state, 'p_lyra'), getUnitById(state, 'p_alden')];
  state.hoveredTile = { x: 8, y: 3 };
  return cleric;
}

// Shot 4: Victory over the battlefield.
function stageVictory(state) {
  state.round = 8;
  state.stats = { rounds: 8, damageDealt: 148, damageTaken: 73, healingDone: 44, unitsLost: 1, enemiesSlain: 5 };
  place(state, 'p_alden', 9, 4, 14);
  place(state, 'p_greta', 8, 5, 19);
  place(state, 'p_lyra', 9, 3, 8);
  place(state, 'p_rowan', 7, 2, 15);
  slay(state, 'p_cinder');
  place(state, 'p_mira', 8, 3, 17);
  slay(state, 'e_warlord');
  place(state, 'e_warlord', 10, 4, 0);
  getUnitById(state, 'e_warlord').fadeAlpha = 0;
  slay(state, 'e_guard');
  slay(state, 'e_rider');
  place(state, 'e_striker', 11, 6, 4);
  slay(state, 'e_bow');
  slay(state, 'e_pyro');
  place(state, 'e_priest', 11, 5, 9);
  state.winner = TEAMS.PLAYER;
  state.winReason = 'The Ash Warlord has fallen! The Ashen Host breaks and scatters.';
  state.phase = 'game_over';
  recordLog(state, 'Ser Alden slew Ash Warlord (7 dmg)!', 'kill');
  recordLog(state, 'Victory — The Ash Warlord is defeated!', 'victory');
  buildTurnOrder(state);
  float(state, 10, 4, '☠', '#ffd94d', 30);
}

export function applyShot(state, shot) {
  state.isShotMode = true;
  state.showHelp = false;
  state.log = [];
  if (shot === '1') stageCover(state);
  else if (shot === '2') stageSplash(state);
  else if (shot === '3') stageHeal(state);
  else if (shot === '4') stageVictory(state);
  else return false;
  return true;
}
