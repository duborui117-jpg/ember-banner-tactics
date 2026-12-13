// Ember Banner — BFS pathfinding, movement cost calculation, and range queries

import { CLASSES } from './config.js';
import { getTerrain, getNeighbors, inBounds, manhattan } from './map.js';

export function keyOf(x, y) {
  return `${x},${y}`;
}

/**
 * Computes all tiles reachable by `unit` within its movement budget using Dijkstra/BFS.
 * Rules:
 * - Terrain costs apply when entering a tile.
 * - Cannot pass through impassable terrain (river) or living enemies.
 * - Can pass through living allies, but cannot stop on an ally's tile.
 * Returns { reachable: Map<key, {x,y,cost}>, parent: Map<key, {x,y}|null>, costMap: Map<key, number> }
 */
export function getReachableTiles(state, unit) {
  const cls = CLASSES[unit.classId];
  const maxMove = cls.move;
  const startKey = keyOf(unit.x, unit.y);

  const costMap = new Map();
  const parent = new Map();
  const reachable = new Map();

  costMap.set(startKey, 0);
  parent.set(startKey, null);
  reachable.set(startKey, { x: unit.x, y: unit.y, cost: 0 });

  // Priority queue (small board, simple sorted array is very fast and deterministic)
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];

  // Index occupied positions
  const occupied = new Map();
  for (const u of state.units) {
    if (u.alive && u.id !== unit.id) {
      occupied.set(keyOf(u.x, u.y), u);
    }
  }

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const curKey = keyOf(cur.x, cur.y);
    if (cur.cost > costMap.get(curKey)) continue;

    for (const n of getNeighbors(cur.x, cur.y)) {
      const terrain = getTerrain(state.map, n.x, n.y);
      if (!terrain || !terrain.passable) continue;

      const nKey = keyOf(n.x, n.y);
      const occupant = occupied.get(nKey);
      // Enemies block passage entirely
      if (occupant && occupant.team !== unit.team) continue;

      const nextCost = cur.cost + terrain.moveCost;
      if (nextCost > maxMove) continue;

      const prevBest = costMap.get(nKey);
      if (prevBest === undefined || nextCost < prevBest) {
        costMap.set(nKey, nextCost);
        parent.set(nKey, { x: cur.x, y: cur.y });
        queue.push({ x: n.x, y: n.y, cost: nextCost });
        // Can pass through allies, but only stop on empty tiles
        if (!occupant) {
          reachable.set(nKey, { x: n.x, y: n.y, cost: nextCost });
        }
      }
    }
  }

  return { reachable, parent, costMap };
}

/**
 * Reconstructs path from unit's current tile to (destX, destY) using `parent` map.
 */
export function reconstructPath(parentMap, destX, destY) {
  const destKey = keyOf(destX, destY);
  if (!parentMap.has(destKey)) return [];
  const path = [];
  let cur = { x: destX, y: destY };
  while (cur) {
    path.push(cur);
    cur = parentMap.get(keyOf(cur.x, cur.y));
  }
  path.reverse();
  return path;
}

/**
 * Effective attack range of a unit when standing at (x, y).
 * Archers gain +1 max range when standing on a Hill.
 */
export function getAttackRange(map, unit, x = unit.x, y = unit.y) {
  const cls = CLASSES[unit.classId];
  const terrain = getTerrain(map, x, y);
  let maxRange = cls.maxRange;
  if (cls.hillBonus && terrain && terrain.rangedBonusRange) {
    maxRange += terrain.rangedBonusRange;
  }
  return { min: cls.minRange, max: maxRange };
}

/**
 * Returns all tiles within [minRange, maxRange] Manhattan distance of (x, y).
 */
export function getTilesInRange(x, y, minRange, maxRange) {
  const tiles = [];
  for (let dy = -maxRange; dy <= maxRange; dy++) {
    for (let dx = -maxRange; dx <= maxRange; dx++) {
      const dist = Math.abs(dx) + Math.abs(dy);
      if (dist < minRange || dist > maxRange) continue;
      const tx = x + dx;
      const ty = y + dy;
      if (inBounds(tx, ty)) {
        tiles.push({ x: tx, y: ty, dist });
      }
    }
  }
  return tiles;
}

/**
 * Returns valid enemy targets attackable by `unit` from `(fromX, fromY)`.
 */
export function getAttackableTargets(state, unit, fromX = unit.x, fromY = unit.y) {
  const range = getAttackRange(state.map, unit, fromX, fromY);
  const targets = [];
  for (const other of state.units) {
    if (!other.alive || other.team === unit.team) continue;
    const dist = manhattan(fromX, fromY, other.x, other.y);
    if (dist >= range.min && dist <= range.max) {
      targets.push(other);
    }
  }
  return targets;
}

/**
 * Returns valid wounded ally targets healable by a Cleric from `(fromX, fromY)`.
 */
export function getHealableTargets(state, unit, fromX = unit.x, fromY = unit.y) {
  const cls = CLASSES[unit.classId];
  if (!cls.healPower) return [];
  const targets = [];
  for (const other of state.units) {
    if (!other.alive || other.team !== unit.team || other.id === unit.id) continue;
    if (other.hp >= other.maxHp) continue;
    const dist = manhattan(fromX, fromY, other.x, other.y);
    if (dist >= cls.healMinRange && dist <= cls.healMaxRange) {
      targets.push(other);
    }
  }
  return targets;
}

/**
 * Computes shortest tile distance ignoring units (only respecting terrain passability)
 * from (sx, sy) to (tx, ty) via BFS so AI navigates cleanly toward the stone bridge.
 */
export function getTerrainDistanceMap(map, goalPositions) {
  const distMap = new Map();
  const queue = [];
  for (const g of goalPositions) {
    const k = keyOf(g.x, g.y);
    if (!distMap.has(k)) {
      distMap.set(k, 0);
      queue.push({ x: g.x, y: g.y, dist: 0 });
    }
  }
  while (queue.length > 0) {
    queue.sort((a, b) => a.dist - b.dist);
    const cur = queue.shift();
    if (cur.dist > distMap.get(keyOf(cur.x, cur.y))) continue;
    for (const n of getNeighbors(cur.x, cur.y)) {
      const t = getTerrain(map, n.x, n.y);
      if (!t || !t.passable) continue;
      const nk = keyOf(n.x, n.y);
      const nd = cur.dist + t.moveCost;
      const prev = distMap.get(nk);
      if (prev === undefined || nd < prev) {
        distMap.set(nk, nd);
        queue.push({ x: n.x, y: n.y, dist: nd });
      }
    }
  }
  return distMap;
}
