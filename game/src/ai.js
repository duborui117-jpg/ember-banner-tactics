// Ember Banner — Tactical AI decision engine (used by Enemy AI and simulation testing)

import { CLASSES, TEAMS } from './config.js';
import { getTerrain, manhattan } from './map.js';
import {
  getAttackableTargets,
  getHealableTargets,
  getReachableTiles,
  getTerrainDistanceMap,
  keyOf,
  reconstructPath,
} from './pathfinding.js';
import { getShieldWallReduction, previewCombat, previewHeal } from './combat.js';

/**
 * Evaluates all reachable destination tiles × targets for `unit` and picks the highest-scoring plan.
 * Works for either team (defaults to opposing units as enemies) so AI-vs-AI simulations work natively.
 *
 * Returns:
 * {
 *   dest: { x, y },
 *   path: [{ x, y }, ...],
 *   moveDist: number,
 *   action: 'attack' | 'heal' | 'wait',
 *   target: Unit | null,
 *   score: number,
 * }
 */
export function chooseAIAction(state, unit) {
  const cls = CLASSES[unit.classId];
  const { reachable, parent } = getReachableTiles(state, unit);
  const enemies = state.units.filter((u) => u.alive && u.team !== unit.team);
  const allies = state.units.filter((u) => u.alive && u.team === unit.team && u.id !== unit.id);

  const reachableList = Array.from(reachable.values());

  // 1. Cleric healing evaluation — strongly prioritizes healing wounded allies
  let bestPlan = null;

  if (cls.healPower > 0) {
    for (const tile of reachableList) {
      const healTargets = getHealableTargets(state, unit, tile.x, tile.y);
      const terrain = getTerrain(state.map, tile.x, tile.y);
      const safeBonus = computeSafetyScore(state, unit, tile.x, tile.y, enemies);

      for (const ally of healTargets) {
        const prev = previewHeal(state, unit, ally);
        const missingRatio = (ally.maxHp - ally.hp) / ally.maxHp;
        // Prioritize critically wounded allies and Boss/Knights
        let score = prev.healAmount * 3.8 + missingRatio * 34;
        if (ally.isBoss) score += 16;
        if (ally.hp <= ally.maxHp * 0.45) score += 18;
        score += (terrain ? terrain.def * 2 + terrain.evade * 0.15 : 0) + safeBonus * 0.6;

        if (!bestPlan || score > bestPlan.score) {
          const path = reconstructPath(parent, tile.x, tile.y);
          bestPlan = {
            dest: { x: tile.x, y: tile.y },
            path,
            moveDist: Math.max(0, path.length - 1),
            action: 'heal',
            target: ally,
            score,
          };
        }
      }
    }

    // If a meaningful heal is available (restores >= 5 HP or ally below 70% HP), take it!
    if (bestPlan && bestPlan.score >= 30) {
      return bestPlan;
    }
  }

  // 2. Attack evaluation across all (reachable tile × attackable target) pairs
  for (const tile of reachableList) {
    const path = reconstructPath(parent, tile.x, tile.y);
    const moveDist = Math.max(0, path.length - 1);
    const targets = getAttackableTargets(state, unit, tile.x, tile.y);
    const terrain = getTerrain(state.map, tile.x, tile.y);
    const shieldWall = getShieldWallReduction(state, unit, unit.id, tile);

    for (const target of targets) {
      const prev = previewCombat(state, unit, target, {
        fromX: tile.x,
        fromY: tile.y,
        moveDist,
      });

      const hitProb = prev.hitChance / 100;
      const expectedDmg = prev.damage * hitProb;

      // Splash expected damage
      let splashScore = 0;
      for (const sp of prev.splashTargets) {
        splashScore += sp.damage * hitProb * 3.2;
        if (sp.willKill) splashScore += 28 * hitProb;
      }

      // Focus fire on low-HP enemies & finishing kills
      const targetHpRatio = target.hp / target.maxHp;
      let score = expectedDmg * 3.4 + splashScore;
      score += (1 - targetHpRatio) * 16;

      if (prev.willKill) {
        score += 46 * hitProb;
      }
      if (target.isBoss) {
        score += 14;
      }
      if (CLASSES[target.classId].healPower > 0 || CLASSES[target.classId].splashRatio > 0) {
        // High-value squishy casters
        score += 7;
      }

      // Terrain defense & aura positioning
      if (terrain) {
        score += terrain.def * 2.4 + terrain.evade * 0.14;
        if (terrain.healTurn > 0) score += 7;
        if (cls.hillBonus && terrain.rangedBonusAtk > 0) score += 6;
      }
      score += shieldWall * 2.5;

      // Penalize counterattack damage — strongly avoid suicidal attacks unless killing a boss
      if (prev.inCounterRange) {
        const counterProb = (prev.willKill ? 1 - hitProb : 1) * (prev.counterHitChance / 100);
        const expectedCounter = prev.counterDamage * counterProb;
        score -= expectedCounter * 2.2;
        if (prev.counterKillsAttacker && !prev.willKill) {
          score -= target.isBoss ? 12 : 42;
        }
      }

      // Warlord prefers holding near the eastern fort unless an enemy is close
      if (unit.isBoss && tile.x === state.map.bossFortPos.x && tile.y === state.map.bossFortPos.y) {
        score += 10;
      }

      if (!bestPlan || score > bestPlan.score) {
        bestPlan = {
          dest: { x: tile.x, y: tile.y },
          path,
          moveDist,
          action: 'attack',
          target,
          score,
        };
      }
    }
  }

  if (bestPlan) {
    return bestPlan;
  }

  // 3. No immediate attack/heal available: advance tactically toward enemies (via terrain BFS)
  const goalPositions =
    cls.healPower > 0 && allies.length > 0
      ? allies.map((a) => ({ x: a.x, y: a.y }))
      : enemies.map((e) => ({ x: e.x, y: e.y }));

  const distMap = getTerrainDistanceMap(state.map, goalPositions);

  // Boss holds the fort until enemies cross the river (x >= 6), unless damaged/pushed
  const enemyCrossed = enemies.some((e) => e.x >= 5);
  if (unit.isBoss && !enemyCrossed && unit.x === state.map.bossFortPos.x && unit.y === state.map.bossFortPos.y) {
    return {
      dest: { x: unit.x, y: unit.y },
      path: [{ x: unit.x, y: unit.y }],
      moveDist: 0,
      action: 'wait',
      target: null,
      score: 0,
    };
  }

  let bestMove = null;
  for (const tile of reachableList) {
    const dist = distMap.get(keyOf(tile.x, tile.y));
    const effectiveDist = dist !== undefined ? dist : 20;
    const terrain = getTerrain(state.map, tile.x, tile.y);
    const shieldWall = getShieldWallReduction(state, unit, unit.id, tile);

    // Ranged units & clerics prefer staying 2-3 tiles back; melee charges in
    let score = -effectiveDist * 5.0;
    if (cls.maxRange >= 2 || cls.healPower > 0) {
      const minEnemyDist = enemies.reduce(
        (min, e) => Math.min(min, manhattan(tile.x, tile.y, e.x, e.y)),
        99
      );
      if (minEnemyDist === 1) score -= 10;
      if (cls.hillBonus && terrain && terrain.rangedBonusAtk > 0) score += 9;
    }

    if (terrain) {
      score += terrain.def * 2.2 + terrain.evade * 0.12;
      if (terrain.healTurn > 0 && unit.hp < unit.maxHp) score += 12;
    }
    score += shieldWall * 2.0;

    // Slight preference to actually advance rather than stall if distance improves
    if (tile.x === unit.x && tile.y === unit.y) {
      score -= 0.5;
    }

    if (!bestMove || score > bestMove.score) {
      const path = reconstructPath(parent, tile.x, tile.y);
      bestMove = {
        dest: { x: tile.x, y: tile.y },
        path,
        moveDist: Math.max(0, path.length - 1),
        action: 'wait',
        target: null,
        score,
      };
    }
  }

  return (
    bestMove || {
      dest: { x: unit.x, y: unit.y },
      path: [{ x: unit.x, y: unit.y }],
      moveDist: 0,
      action: 'wait',
      target: null,
      score: 0,
    }
  );
}

function computeSafetyScore(state, unit, x, y, enemies) {
  let nearest = 99;
  for (const e of enemies) {
    nearest = Math.min(nearest, manhattan(x, y, e.x, e.y));
  }
  return Math.min(nearest, 5) * 2.2;
}
