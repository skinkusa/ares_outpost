import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertReplayExhausted,
  consumeReplayClock,
  consumeReplayRandom,
  installReplayTape,
  ReplayIntegrityError,
  uninstallReplayTape,
} from '../lab/replay';
import { HeadlessCommand, stepHeadlessSlice } from './headless';
import { ColonySimState, restoreColonyState, snapshotColonyState } from './state';

// 1. Gate 1: Strict replay integrity checks (exact match, reorder, missing, unconsumed)
installReplayTape({
  randomDraws: [
    { seq: 1, siteId: 'terrain.rand.1', context: 'terrain', value: 0.125 },
    { seq: 2, siteId: 'App.rand.1', context: 'App', value: 0.75 },
  ],
  clockReads: [{ seq: 3, siteId: 'App.clock.1', api: 'Date.now', context: 'App', value: 1700000000000 }],
});

assert.equal(consumeReplayRandom('terrain.rand.1'), 0.125);
assert.throws(
  () => consumeReplayRandom('App.rand.WRONG'),
  (err: unknown) => err instanceof ReplayIntegrityError && err.code === 'REORDERED_SITE'
);
assert.throws(
  () => assertReplayExhausted(),
  (err: unknown) => err instanceof ReplayIntegrityError && err.code === 'UNCONSUMED_INPUT'
);
assert.equal(consumeReplayClock('App.clock.1'), 1700000000000);
assert.throws(
  () => consumeReplayClock('App.clock.EXTRA'),
  (err: unknown) => err instanceof ReplayIntegrityError && err.code === 'MISSING_INPUT'
);
uninstallReplayTape();

// 2. Multi-tick continuation parity against frozen browser reference initial state (r1)
const r1Path = path.resolve(process.cwd(), 'docs/lab/evidence/init_and_progression_r1.json');
const r1 = JSON.parse(fs.readFileSync(r1Path, 'utf8'));
const initial: ColonySimState = r1.transitions.find(
  (t: { kind: string }) => t.kind === 'state_commit'
).payload;

// Prepare a state with active construction & spice so every extracted path is exercised
const baseState: ColonySimState = structuredClone(initial);
baseState.modules[0].constructProgress = 40;
baseState.stats.spice = 80;

const schedule: Array<{ dt: number; commands: HeadlessCommand[] }> = [
  { dt: 0.1, commands: [] },
  { dt: 0.1, commands: [{ type: 'toggle_module', moduleId: baseState.modules[0].id }] },
  { dt: 0.1, commands: [{ type: 'sell_spice', amount: 25, pricePerKg: 10 }] },
  { dt: 0.1, commands: [] },
  { dt: 0.1, commands: [] },
];

// Run A: Continuous 5-tick execution
let runA = structuredClone(baseState);
const traceA: ColonySimState[] = [];
for (const step of schedule) {
  runA = stepHeadlessSlice(runA, step.dt, step.commands);
  traceA.push(structuredClone(runA));
}

// Run B: Snapshot -> Restore -> same 5-tick execution
let runB = restoreColonyState(snapshotColonyState(baseState));
const traceB: ColonySimState[] = [];
for (const step of schedule) {
  runB = stepHeadlessSlice(runB, step.dt, step.commands);
  traceB.push(structuredClone(runB));
}

assert.equal(traceA.length, 5);
for (let i = 0; i < traceA.length; i++) {
  assert.deepStrictEqual(traceB[i], traceA[i], `Continuation divergence at tick ${i + 1}`);
}

console.log('✓ All MGL-ARES-001B.2 Gate 1 replay & 5-tick continuation parity assertions passed.');
