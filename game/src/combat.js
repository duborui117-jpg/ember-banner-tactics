// Ember Banner — Combat math, aura/ability modifiers, preview, splash, counterattack, and healing

import { CLASSES, TEAMS } from './config.js';
import { getTerrain, manhattan } from './map.js';
import { getAttackRange } from './pathfinding.js';

/**
 * Checks if `defender` receives Shield Wall (-2 damage) from an adjacent living ally Knight/Warlord.
 * Optional `overridePos` lets previews evaluate positions before moving.
 */
export function getShieldWallReduction(state, defender, overrideUnitId = null, overridePos = null) {
  const defX = overrideUnitId === defender.id && overridePos ? overridePos.x : defender.x;
  const defY = overrideUnitId === defender.id && overridePos ? overridePos.y : defender.y;
  let maxReduction = 0;

  for (const ally of state.units) {
    if (!ally.alive || ally.team !== defender.team || ally.id === defender.id) continue;
    const allyCls = CLASSES[ally.classId];
    if (!allyCls.shieldWall) continue;
    const ax = overrideUnitId === ally.id && overridePos ? overridePos.x : ally.x;
    const ay = overrideUnitId === ally.id && overridePos ? overridePos.y : ally.y;
    if (manhattan(defX, defY, ax, ay) === 1) {
      maxReduction = Math.max(maxReduction, allyCls.shieldWall);
    }
  }
  return maxReduction;
}

/**
 * Computes raw strike metrics for attacker -> defender.
 */
function computeStrike(state, attacker, defender, opts = {}) {
  const atkCls = CLASSES[attacker.classId];
  const defCls = CLASSES[defender.classId];
  const ax = opts.fromX ?? attacker.x;
  const ay = opts.fromY ?? attacker.y;
  const dx = opts.defX ?? defender.x;
  const dy = opts.defY ?? defender.y;
  const moveDist = opts.moveDist ?? 0;
  const isCounter = opts.isCounter ?? false;

  const atkTerrain = getTerrain(state.map, ax, ay);
  const defTerrain = getTerrain(state.map, dx, dy);

  let atkPower = atkCls.atk;
  const tags = [];

  // Lancer charge bonus (active attack only, moved 3+ tiles)
  if (!isCounter && atkCls.chargeBonus && moveDist >= (atkCls.chargeMinDist || 3)) {
    atkPower += atkCls.chargeBonus;
    tags.push(`Charge +${atkCls.chargeBonus}`);
  }

  // Archer hill high-ground bonus
  if (atkCls.hillBonus && atkTerrain && atkTerrain.rangedBonusAtk) {
    atkPower += atkTerrain.rangedBonusAtk;
    tags.push(`High Ground +${atkTerrain.rangedBonusAtk}`);
  }

  // Defense mitigation (magic ignores unit & terrain defense)
  let mitigation = 0;
  if (atkCls.magic) {
    tags.push('Ignores DEF');
  } else {
    mitigation = defCls.def + (defTerrain ? defTerrain.def : 0);
  }

  // Shield Wall aura from adjacent ally Knight/Warlord applies even against magic
  const shieldWall = getShieldWallReduction(state, defender, attacker.id, { x: ax, y: ay });
  if (shieldWall > 0) {
    mitigation += shieldWall;
    tags.push(`Shield Wall -${shieldWall}`);
  }

  const damage = Math.max(1, atkPower - mitigation);

  // Hit chance: baseHit - terrainEvade + speed advantage
  const evade = defTerrain ? defTerrain.evade : 0;
  const spdBonus = (atkCls.spd - defCls.spd) * 2;
  const hitChance = Math.max(55, Math.min(99, atkCls.baseHit - evade + spdBonus));

  return { damage, hitChance, tags, shieldWall };
}

/**
 * Finds adjacent enemy units for Pyromancer Cinder Splash.
 */
export function getSplashTargets(state, attacker, primaryTarget) {
  const atkCls = CLASSES[attacker.classId];
  if (!atkCls.splashRatio) return [];
  const targets = [];
  for (const other of state.units) {
    if (!other.alive || other.team === attacker.team || other.id === primaryTarget.id) continue;
    if (manhattan(primaryTarget.x, primaryTarget.y, other.x, other.y) === 1) {
      targets.push(other);
    }
  }
  return targets;
}

/**
 * Generates a full combat preview between `attacker` (at optional `fromX, fromY`, `moveDist`)
 * and `defender`. Pure function — does not mutate state.
 */
export function previewCombat(state, attacker, defender, opts = {}) {
  const ax = opts.fromX ?? attacker.x;
  const ay = opts.fromY ?? attacker.y;
  const moveDist = opts.moveDist ?? attacker.moveDist ?? 0;

  const strike = computeStrike(state, attacker, defender, {
    fromX: ax,
    fromY: ay,
    moveDist,
    isCounter: false,
  });

  const willKill = strike.damage >= defender.hp;

  // Splash preview for Pyromancer
  const atkCls = CLASSES[attacker.classId];
  const splashTargets = getSplashTargets(state, attacker, defender).map((unit) => {
    const shieldWall = getShieldWallReduction(state, unit, attacker.id, { x: ax, y: ay });
    const rawSplash = Math.max(1, Math.floor(strike.damage * atkCls.splashRatio) - (shieldWall > 0 ? 1 : 0));
    return {
      unit,
      damage: rawSplash,
      willKill: rawSplash >= unit.hp,
    };
  });

  if (splashTargets.length > 0) {
    strike.tags.push(`Splash x${splashTargets.length}`);
  }

  // Counterattack check: defender must survive AND attacker must be in defender's range
  const defRange = getAttackRange(state.map, defender, defender.x, defender.y);
  const dist = manhattan(ax, ay, defender.x, defender.y);
  const canCounter = !willKill && dist >= defRange.min && dist <= defRange.max;
  // Also compute counter stats even if attacker could miss (for AI risk assessment)
  const inCounterRange = dist >= defRange.min && dist <= defRange.max;

  let counterDamage = 0;
  let counterHitChance = 0;
  let counterKillsAttacker = false;
  if (inCounterRange) {
    const counter = computeStrike(state, defender, attacker, {
      fromX: defender.x,
      fromY: defender.y,
      defX: ax,
      defY: ay,
      moveDist: 0,
      isCounter: true,
    });
    counterDamage = counter.damage;
    counterHitChance = counter.hitChance;
    counterKillsAttacker = counterDamage >= attacker.hp;
  }

  return {
    type: 'attack',
    attacker,
    defender,
    fromX: ax,
    fromY: ay,
    damage: strike.damage,
    hitChance: strike.hitChance,
    willKill,
    tags: strike.tags,
    splashTargets,
    canCounter,
    inCounterRange,
    counterDamage: inCounterRange ? counterDamage : 0,
    counterHitChance: inCounterRange ? counterHitChance : 0,
    counterKillsAttacker,
  };
}

/**
 * Generates a Cleric healing preview. Pure function.
 */
export function previewHeal(state, healer, target) {
  const cls = CLASSES[healer.classId];
  const amount = Math.min(cls.healPower, target.maxHp - target.hp);
  return {
    type: 'heal',
    attacker: healer,
    defender: target,
    healAmount: amount,
    maxHeal: cls.healPower,
    hitChance: 100,
    afterHp: Math.min(target.maxHp, target.hp + cls.healPower),
  };
}

/**
 * Executes an attack using the deterministic RNG in `state.rng`.
 * Mutates unit HP/alive/stats and returns an array of event descriptors for animations/SFX/log.
 */
export function executeAttack(state, attacker, defender, recordLog) {
  const preview = previewCombat(state, attacker, defender, {
    fromX: attacker.x,
    fromY: attacker.y,
    moveDist: attacker.moveDist || 0,
  });

  const events = [];
  const hit = state.rng.chance(preview.hitChance);

  if (hit) {
    defender.hp = Math.max(0, defender.hp - preview.damage);
    if (attacker.team === TEAMS.PLAYER) {
      state.stats.damageDealt += preview.damage;
    } else {
      state.stats.damageTaken += preview.damage;
    }

    const died = defender.hp <= 0;
    events.push({
      kind: 'hit',
      attacker,
      target: defender,
      damage: preview.damage,
      died,
      magic: CLASSES[attacker.classId].magic,
      charged: preview.tags.some((t) => t.startsWith('Charge')),
    });

    if (died) {
      defender.alive = false;
      if (defender.team === TEAMS.ENEMY) state.stats.enemiesSlain += 1;
      else state.stats.unitsLost += 1;
      recordLog(state, `${attacker.name} slew ${defender.name} (${preview.damage} dmg)!`, 'kill');
    } else {
      const note = preview.tags.some((t) => t.startsWith('Charge')) ? ' [Charge]' : '';
      recordLog(state, `${attacker.name} struck ${defender.name} for ${preview.damage} dmg${note}.`, 'hit');
    }

    // Pyromancer Cinder Splash hits adjacent enemies when primary hits
    for (const sp of preview.splashTargets) {
      const spUnit = sp.unit;
      if (!spUnit.alive) continue;
      spUnit.hp = Math.max(0, spUnit.hp - sp.damage);
      if (attacker.team === TEAMS.PLAYER) state.stats.damageDealt += sp.damage;
      else state.stats.damageTaken += sp.damage;

      const spDied = spUnit.hp <= 0;
      events.push({
        kind: 'splash',
        attacker,
        target: spUnit,
        damage: sp.damage,
        died: spDied,
      });

      if (spDied) {
        spUnit.alive = false;
        if (spUnit.team === TEAMS.ENEMY) state.stats.enemiesSlain += 1;
        else state.stats.unitsLost += 1;
        recordLog(state, `Cinder Splash slew ${spUnit.name} (${sp.damage} dmg)!`, 'kill');
      } else {
        recordLog(state, `Cinder Splash scorched ${spUnit.name} for ${sp.damage} dmg.`, 'hit');
      }
    }
  } else {
    events.push({
      kind: 'miss',
      attacker,
      target: defender,
    });
    recordLog(state, `${attacker.name} missed ${defender.name}!`, 'miss');
  }

  // Counterattack if defender survived and attacker is within defender's attack range
  if (defender.alive && preview.inCounterRange) {
    const counterHit = state.rng.chance(preview.counterHitChance);
    if (counterHit) {
      attacker.hp = Math.max(0, attacker.hp - preview.counterDamage);
      if (defender.team === TEAMS.PLAYER) state.stats.damageDealt += preview.counterDamage;
      else state.stats.damageTaken += preview.counterDamage;

      const atkDied = attacker.hp <= 0;
      events.push({
        kind: 'counter_hit',
        attacker: defender,
        target: attacker,
        damage: preview.counterDamage,
        died: atkDied,
        magic: CLASSES[defender.classId].magic,
      });

      if (atkDied) {
        attacker.alive = false;
        if (attacker.team === TEAMS.ENEMY) state.stats.enemiesSlain += 1;
        else state.stats.unitsLost += 1;
        recordLog(state, `${defender.name} countered and slew ${attacker.name} (${preview.counterDamage} dmg)!`, 'kill');
      } else {
        recordLog(state, `${defender.name} countered ${attacker.name} for ${preview.counterDamage} dmg.`, 'counter');
      }
    } else {
      events.push({
        kind: 'counter_miss',
        attacker: defender,
        target: attacker,
      });
      recordLog(state, `${defender.name}'s counter missed ${attacker.name}!`, 'miss');
    }
  }

  return { preview, events };
}

/**
 * Executes Cleric Mending Light heal.
 */
export function executeHeal(state, healer, target, recordLog) {
  const preview = previewHeal(state, healer, target);
  target.hp = preview.afterHp;
  if (healer.team === TEAMS.PLAYER) {
    state.stats.healingDone += preview.healAmount;
  }
  recordLog(state, `${healer.name} healed ${target.name} for +${preview.healAmount} HP.`, 'heal');
  return {
    preview,
    events: [
      {
        kind: 'heal',
        attacker: healer,
        target,
        amount: preview.healAmount,
      },
    ],
  };
}
