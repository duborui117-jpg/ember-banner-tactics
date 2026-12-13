// Ember Banner — DOM panels: turn-order bar, unit card, damage preview, log, overlays

import { CLASSES, TEAMS } from './config.js';
import { getTerrain } from './map.js';
import { previewCombat, previewHeal } from './combat.js';
import { getActiveUnit, getUnitById } from './state.js';
import { classGlyph } from './render.js';

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export function renderTurnBar(state) {
  const bar = $('turnbar');
  bar.innerHTML = state.turnOrder.map((id, i) => {
    const u = getUnitById(state, id);
    if (!u) return '';
    const cls = ['chip', u.team,
      i === state.activeIndex && u.alive && !state.winner ? 'active' : '',
      u.acted && u.alive ? 'acted' : '',
      !u.alive ? 'dead' : ''].join(' ');
    return `<span class="${cls}" title="${esc(u.name)} — ${esc(CLASSES[u.classId].name)}">` +
      `<span class="glyph">${classGlyph(u.classId)}</span>${esc(u.short)}${u.alive ? '' : ' ✝'}</span>`;
  }).join('');
}

function hpBarHtml(unit) {
  const frac = Math.max(0, unit.hp / unit.maxHp);
  const cls = frac > 0.5 ? '' : frac > 0.25 ? ' low' : ' crit';
  return `<div class="hpbar"><div class="fill${cls}" style="width:${Math.round(frac * 100)}%"></div>` +
    `<span>HP ${unit.hp} / ${unit.maxHp}</span></div>`;
}

export function renderUnitCard(state) {
  const card = $('unit-card');
  const inspected = state.inspectedUnitId ? getUnitById(state, state.inspectedUnitId) : null;
  const unit = inspected || getActiveUnit(state);
  if (!unit) { card.innerHTML = '<p class="hint">No unit selected.</p>'; return; }
  const cls = CLASSES[unit.classId];
  const terrain = getTerrain(state.map, unit.x, unit.y);
  const range = cls.minRange === cls.maxRange ? `${cls.maxRange}` : `${cls.minRange}–${cls.maxRange}`;
  const teamName = unit.team === TEAMS.PLAYER ? 'Ember Vanguard' : 'Ashen Host';
  const isActive = getActiveUnit(state) && getActiveUnit(state).id === unit.id;
  card.innerHTML = `
    <div class="unit-head">
      <div class="portrait ${unit.team}">${classGlyph(unit.classId)}</div>
      <div>
        <h3>${esc(unit.name)}${unit.isBoss ? ' ♚' : ''}</h3>
        <div class="class-line">${esc(cls.name)} · ${teamName}${isActive ? ' · <b>acting now</b>' : ''}${unit.acted && unit.alive ? ' · already acted' : ''}</div>
      </div>
    </div>
    ${hpBarHtml(unit)}
    <div class="stat-grid">
      <div><b>${cls.atk}</b><small>Attack</small></div>
      <div><b>${cls.def}</b><small>Defense</small></div>
      <div><b>${cls.move}</b><small>Move</small></div>
      <div><b>${range}</b><small>Range</small></div>
      <div><b>${cls.spd}</b><small>Speed</small></div>
      <div><b>${cls.baseHit}%</b><small>Hit</small></div>
    </div>
    <div class="ability"><b>${esc(cls.abilityName)}:</b> ${esc(cls.abilityDesc)}</div>
    <div class="terrain-line">Standing on <b>${esc(terrain.name)}</b> — ${esc(terrain.desc)}</div>`;
}

export function renderPreview(state, onConfirm, onCancel) {
  const card = $('preview-card');
  const active = getActiveUnit(state);

  if (state.phase === 'confirm_action' && active && state.confirmTargetId) {
    const target = getUnitById(state, state.confirmTargetId);
    if (target && state.confirmActionType === 'heal') {
      const p = previewHeal(state, active, target);
      card.innerHTML = `
        <h2>Heal preview</h2>
        <div class="vs"><span>${esc(active.short)}</span><span class="arrow">✚</span><span>${esc(target.short)}</span></div>
        <div class="preview-rows">
          Restores <b>+${p.healAmount} HP</b> (100% hit) → ${target.hp} → <b>${p.afterHp} HP</b><br>
          ${esc(CLASSES[active.classId].abilityName)}: heals an ally within range 1–2.
        </div>
        <div class="confirm-row">
          <button id="btn-confirm" class="heal" type="button">Heal ${esc(target.short)} (Enter)</button>
          <button id="btn-cancel" type="button">Cancel</button>
        </div>`;
    } else if (target) {
      const p = previewCombat(state, active, target);
      const tags = p.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
      const splash = p.splashTargets.length
        ? `<br>Splash: ${p.splashTargets.map((s) => `${esc(s.unit.short)} −${s.damage}${s.willKill ? ' <span class="kill">☠</span>' : ''}`).join(', ')}`
        : '';
      const counter = p.canCounter
        ? `<br>Counter: <b>${p.counterDamage} dmg</b> at ${p.counterHitChance}%${p.counterKillsAttacker ? ' <span class="kill">— would slay you!</span>' : ''}`
        : (p.inCounterRange && p.willKill ? '<br>No counter — target falls first.' : '<br>No counterattack (out of their range).');
      card.innerHTML = `
        <h2>Damage preview</h2>
        <div class="vs"><span>${esc(active.short)} (${active.hp}hp)</span><span class="arrow">⚔</span><span>${esc(target.short)} (${target.hp}hp)</span></div>
        <div class="preview-rows">
          <b>${p.damage} damage</b> at <b>${p.hitChance}% hit</b>${p.willKill ? ' <span class="kill">☠ lethal!</span>' : ` → leaves ${target.hp - p.damage} HP`}
          ${tags ? `<br>${tags}` : ''}${splash}${counter}
        </div>
        <div class="confirm-row">
          <button id="btn-confirm" type="button">Attack! (Enter)</button>
          <button id="btn-cancel" type="button">Cancel</button>
        </div>`;
    }
    const confirmBtn = $('btn-confirm');
    const cancelBtn = $('btn-cancel');
    if (confirmBtn) confirmBtn.addEventListener('click', onConfirm);
    if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
    return;
  }

  if (state.winner) {
    card.innerHTML = `<h2>Battle over</h2><p class="hint">${esc(state.winReason)}</p>`;
    return;
  }
  if (!active) { card.innerHTML = ''; return; }
  if (active.team === TEAMS.ENEMY) {
    card.innerHTML = `<h2>Enemy phase</h2><p class="hint"><b>${esc(active.name)}</b> is moving… watch the Ashen Host strike, then your next unit acts.</p>`;
    return;
  }
  const targets = state.attackTargets.map((u) => u.short).join(', ');
  const heals = state.healTargets.map((u) => u.short).join(', ');
  let hint;
  if (state.phase === 'player_move') {
    hint = `<b>${esc(active.name)}</b> acts. Click a <b>blue tile</b> to move (path &amp; cost preview on hover), ` +
      `click a <b>red-marked enemy</b> to attack from here, or press <b>E</b> to wait. ` +
      `Red tint = attack range ${CLASSES[active.classId].minRange}–${CLASSES[active.classId].maxRange}.`;
  } else {
    hint = `<b>${esc(active.name)}</b> moved. Now choose: ` +
      (targets ? `attack <b>${esc(targets)}</b> (click them), ` : 'no enemy in range — ') +
      (heals ? `heal <b>${esc(heals)}</b>, ` : '') +
      `<b>E</b> to wait, or <b>Esc</b> to undo the move.`;
  }
  card.innerHTML = `<h2>Orders</h2><p class="hint">${hint}</p>`;
}

export function renderLog(state) {
  const entries = state.log.slice(-7);
  $('log').innerHTML = entries
    .map((e) => `<li class="${esc(e.kind)}">${esc(e.text)}</li>`)
    .join('');
}

export function renderHeader(state) {
  $('round-label').textContent = `Round ${state.round}`;
  const active = getActiveUnit(state);
  let phase = 'Your move';
  if (state.winner) phase = state.winner === TEAMS.PLAYER ? 'Victory!' : 'Defeat';
  else if (active && active.team === TEAMS.ENEMY) phase = 'Enemy phase';
  else if (state.phase === 'confirm_action') phase = 'Confirm?';
  else if (state.phase === 'player_action') phase = 'Choose action';
  $('phase-label').textContent = phase;
  $('btn-mute').textContent = state.muted ? 'Sound: off (M)' : 'Sound: on (M)';
  const playerTurn = active && active.team === TEAMS.PLAYER && !state.winner &&
    (state.phase === 'player_move' || state.phase === 'player_action');
  $('btn-wait').disabled = !playerTurn;
  $('btn-undo').disabled = !(playerTurn && active.moved);
}

export function renderAllPanels(state, onConfirm, onCancel) {
  renderHeader(state);
  renderTurnBar(state);
  renderUnitCard(state);
  renderPreview(state, onConfirm, onCancel);
  renderLog(state);
}

export function showBanner(text, ms = 1400) {
  const banner = $('banner');
  banner.textContent = text;
  banner.classList.remove('hidden');
  clearTimeout(showBanner._timer);
  showBanner._timer = setTimeout(() => banner.classList.add('hidden'), ms);
}

export function hideBanner() {
  $('banner').classList.add('hidden');
}

const HELP_CLASSES = [
  ['♞ Knight', 'Tank. Shield Wall: adjacent allies take −2 damage.'],
  ['♜ Lancer', 'Cavalry, move 5. +4 damage after moving 3+ tiles.'],
  ['➶ Archer', 'Range 2–3, never adjacent. +2 ATK & +1 range on hills.'],
  ['✦ Pyromancer', 'Magic ignores DEF; splash hits enemies beside the target.'],
  ['✚ Cleric', 'Heals 11 HP at range 1–2 instead of attacking.'],
  ['♚ Ash Warlord', 'Boss on the fort. Slay him (or rout his host) to win.'],
];

export function showHelpOverlay(onClose) {
  const overlay = $('overlay');
  overlay.innerHTML = `
    <div class="sheet">
      <h2>⚑ Ember Banner</h2>
      <p class="center"><i>Rout the Ashen Host — defeat the Ash Warlord.</i></p>
      <h3>How to play</h3>
      <ul>
        <li>Units act one at a time in <b>speed order</b> (turn bar on top). Your Ember Vanguard is teal; the Ashen Host is red.</li>
        <li>On a unit's turn: click a <b>blue tile</b> to move, then click a <b>red-marked enemy</b> to attack — the panel previews damage, hit chance and the counterattack before you confirm.</li>
        <li>The <b>river</b> can only be crossed at the stone bridge. Forests and forts give cover, hills empower archers, the fort heals its occupant.</li>
        <li>Surviving defenders <b>counterattack</b> if you are in their range — check the preview!</li>
      </ul>
      <h3>The companies</h3>
      <div class="class-table">${HELP_CLASSES.map(([n, d]) => `<div><b>${n}</b> — ${d}</div>`).join('')}</div>
      <h3>Controls</h3>
      <p>Mouse: hover to preview path/range, click to move/attack, click any unit to inspect it.
      Keyboard: <b>Arrows/WASD</b> move cursor, <b>Enter/Space</b> confirm, <b>Esc</b> cancel/undo move,
      <b>E</b> wait, <b>Tab</b> inspect next unit, <b>H</b> help, <b>M</b> mute.</p>
      <button class="big-btn" id="btn-start" type="button">To battle!</button>
    </div>`;
  overlay.classList.remove('hidden');
  $('btn-start').addEventListener('click', () => {
    overlay.classList.add('hidden');
    onClose();
  });
}

export function showEndOverlay(state, onRestart) {
  const overlay = $('overlay');
  const won = state.winner === TEAMS.PLAYER;
  const s = state.stats;
  overlay.innerHTML = `
    <div class="sheet">
      <h2>${won ? '⚑ Victory!' : '☠ Defeat'}</h2>
      <p class="center"><i>${esc(state.winReason)}</i></p>
      <div class="end-stats">
        <div><b>${s.rounds}</b><small>Rounds</small></div>
        <div><b>${s.enemiesSlain}</b><small>Enemies slain</small></div>
        <div><b>${s.unitsLost}</b><small>Units lost</small></div>
        <div><b>${s.damageDealt}</b><small>Damage dealt</small></div>
        <div><b>${s.damageTaken}</b><small>Damage taken</small></div>
        <div><b>${s.healingDone}</b><small>Healing done</small></div>
      </div>
      <button class="big-btn" id="btn-again" type="button">Play again</button>
    </div>`;
  overlay.classList.remove('hidden');
  $('btn-again').addEventListener('click', () => {
    overlay.classList.add('hidden');
    onRestart();
  });
}

export function hideOverlay() {
  $('overlay').classList.add('hidden');
}
