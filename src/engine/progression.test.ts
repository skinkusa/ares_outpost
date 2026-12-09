import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ColonySimState, createSimClocks } from './state';
import { runHeadlessSimulation } from './headless';

/**
 * MGL-ARES-001B.5 — Targeted progression scenarios for the extracted tick.
 *
 * Each scenario starts from the captured initialized browser state
 * (docs/lab/evidence/b3_reference_8ticks.json, first state_commit) so the
 * initialization inputs are accounted for separately. A deterministic local
 * generator replaces Math.random for the scenario window only; it is not
 * reference evidence and is not used for any parity claim.
 */

const REFERENCE = path.resolve(process.cwd(), 'docs/lab/evidence/b3_reference_8ticks.json');
const reference = JSON.parse(fs.readFileSync(REFERENCE, 'utf8')) as {
  transitions: Array<{ kind: string; payload: Record<string, unknown> }>;
};
const initial = reference.transitions.find((t) => t.kind === 'state_commit')!.payload as unknown as Omit<
  ColonySimState,
  'workers' | 'resourceHistory' | 'logs' | 'randomEvent'
>;

const baseState = (): ColonySimState => ({
  ...structuredClone(initial),
  randomEvent: null,
  workers: [],
  resourceHistory: [],
  logs: [],
});

const withSeededRandom = <T>(seed: number, fn: () => T): T => {
  const originalRandom = Math.random;
  const originalNow = Date.now;
  let s = seed >>> 0;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  Date.now = () => 1700000000000;
  try {
    return fn();
  } finally {
    Math.random = originalRandom;
    Date.now = originalNow;
  }
};

const finite = (n: number, label: string) => {
  assert.ok(Number.isFinite(n), `${label} must be finite, got ${n}`);
};

// A. Resource economy: 10 ticks of power, oxygen, water, food, ore and alloy
withSeededRandom(12345, () => {
  const state = baseState();
  state.stats.powerStored = 400;
  const result = runHeadlessSimulation(state, 0.1, 10);
  const s = result.state.stats;

  finite(s.powerStored, 'powerStored');
  assert.ok(s.powerStored >= 0 && s.powerStored <= s.powerCapacity, `power clamped, got ${s.powerStored}/${s.powerCapacity}`);
  assert.ok(s.oxygen >= 0 && s.oxygen <= s.maxOxygen, 'oxygen clamped');
  assert.ok(s.water >= 0 && s.water <= s.maxWater, 'water clamped');
  assert.ok(s.food >= 0 && s.food <= s.maxFood, 'food clamped');
  assert.ok(s.ore >= 0 && s.ore <= s.maxOre, 'ore clamped');
  assert.ok(s.alloy >= 0 && s.alloy <= s.maxAlloy, 'alloy clamped');
  assert.ok(s.morale >= 0 && s.morale <= 100, 'morale bounded');
  assert.ok(s.colonistHealth >= 5 && s.colonistHealth <= 100, 'health bounded');
  assert.ok(s.currentPowerProd > 0, 'daylight solar production expected');
  assert.ok(s.currentPowerCons > 0, 'module consumption expected');
  assert.ok(s.timeOfDay !== state.stats.timeOfDay, 'time advanced');
  finite(s.techPoints, 'techPoints');
});

// B. Environmental transition: a forced dust storm roll
withSeededRandom(1, () => {
  const state = baseState();
  state.weather = { ...state.weather, type: 'clear', duration: 0.05, maxDuration: 180, severity: 0 };
  const originalRandom = Math.random;
  Math.random = () => 0.7; // weather roll < 0.82 -> dust storm
  try {
    // The new weather applies from the next tick, exactly as the browser's
    // deferred setWeather update did.
    const result = runHeadlessSimulation(state, 0.1, 2);
    assert.equal(result.state.weather.type, 'dust_storm', 'forced dust storm transition');
    assert.ok(result.state.weather.duration > 40 && result.state.weather.duration <= 90, 'dust storm duration in range');

    // Same two ticks without the storm, for a like-for-like solar comparison.
    const clearState = baseState();
    clearState.weather = { ...clearState.weather, type: 'clear', duration: 500, maxDuration: 500, severity: 0 };
    const clearResult = runHeadlessSimulation(clearState, 0.1, 2);
    assert.ok(
      result.state.stats.currentPowerProd < clearResult.state.stats.currentPowerProd,
      'storm reduces solar output'
    );
  } finally {
    Math.random = originalRandom;
  }
});

// C. Harvester mining and deposit
withSeededRandom(999, () => {
  const state = baseState();
  const patch = state.spicePatches.find((p) => p.amount > 100)!;
  const harvester = state.harvesters[0];
  harvester.state = 'harvesting';
  harvester.autoHarvest = true;
  harvester.targetSpiceId = patch.id;
  harvester.cargo = 0;
  harvester.x = patch.x;
  harvester.y = patch.y;
  const patchBefore = patch.amount;
  const cargoBefore = harvester.cargo;

  const result = runHeadlessSimulation(state, 0.1, 5);
  const after = result.state.harvesters[0];
  const patchAfter = result.state.spicePatches.find((p) => p.id === patch.id)!;
  const mined = after.cargo - cargoBefore;

  assert.ok(mined > 0, `cargo increased, got ${mined}`);
  assert.equal(Math.round(mined * 1e6) / 1e6, Math.round((patchBefore - patchAfter.amount) * 1e6) / 1e6, 'patch decrement equals cargo gain');
  assert.ok(patchAfter.amount < patchBefore, 'patch depleted');
});

// D. Prolonged oxygen deprivation casualty
withSeededRandom(7, () => {
  const state = baseState();
  state.modules = [];
  state.harvesters = [];
  state.stats.oxygen = 0;
  state.stats.population = 8;
  state.weather = { ...state.weather, type: 'clear', duration: 500, maxDuration: 500, severity: 0 };
  const result = runHeadlessSimulation(state, 0.1, 205);
  assert.equal(result.state.stats.population, 7, 'one colonist lost after 20s of zero oxygen');
  assert.ok(
    result.state.logs.some((l) => l.title === 'Colonist Lost'),
    'casualty logged'
  );
});

// E. Contract hold progress
withSeededRandom(11, () => {
  const state = baseState();
  state.stats.powerNet = 10;
  state.contract = {
    offer: null,
    active: {
      id: 'job_test',
      status: 'active',
      kind: 'hold',
      name: 'Hold the Line',
      goal: 40,
      progress: 0,
      secondsLeft: 120,
      rewardCredits: 0,
      rewardTech: 1,
      rewardSupplies: 0,
      hold: 'power',
    },
    importPenalty: false,
    introDelay: 0,
  };
  const result = runHeadlessSimulation(state, 0.1, 5);
  assert.ok(result.state.contract.active, 'contract still active');
  assert.equal(Math.round(result.state.contract.active.progress * 1000) / 1000, 0.5, 'hold progress advanced');
  assert.ok(result.state.contract.active.secondsLeft < 120, 'contract clock advanced');
});

console.log('✓ MGL-ARES-001B.5 progression scenarios passed: economy, weather, harvester, casualty, contracts.');
