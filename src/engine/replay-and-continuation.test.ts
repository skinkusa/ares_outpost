import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
import { stepHeadless } from './headless';
import { ColonySimState, createSimClocks, restoreColonyState, snapshotColonyState } from './state';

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

// 2. Multi-tick continuation parity from a frozen browser reference state
const REFERENCE_SHA = '071e66e55b7b2cb143485fcafd02542316cf9379d67e3285c683f70b2d0c6b07';
const refPath = path.resolve(process.cwd(), 'docs/lab/evidence/b3_reference_8ticks.json');
const raw = fs.readFileSync(refPath, 'utf8');
assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), REFERENCE_SHA, 'Frozen B.3 reference changed');

interface ReferenceBundle {
  transitions: Array<{ kind: string; payload: unknown }>;
  randomDraws: unknown[];
  clockReads: unknown[];
}

const reference = JSON.parse(raw) as ReferenceBundle;
const firstCommit = reference.transitions.find((t) => t.kind === 'state_commit');
assert.ok(firstCommit, 'reference must contain the initial state commit');
const payload = firstCommit.payload as Omit<ColonySimState, 'workers' | 'resourceHistory' | 'logs' | 'randomEvent'>;

const baseState: ColonySimState = {
  ...payload,
  randomEvent: null,
  workers: [],
  resourceHistory: [],
  logs: [],
};

// Prepare a state with active construction & spice so every extracted path is exercised
baseState.modules[0].constructProgress = 40;
baseState.stats.spice = 80;

const schedule = [
  { dt: 0.1, commands: [] as Array<{ type: 'toggle_module'; moduleId: string }> },
  { dt: 0.1, commands: [] as Array<{ type: 'toggle_module'; moduleId: string }> },
  { dt: 0.1, commands: [] as Array<{ type: 'toggle_module'; moduleId: string }> },
  { dt: 0.1, commands: [] as Array<{ type: 'toggle_module'; moduleId: string }> },
];
schedule[1].commands = [{ type: 'toggle_module', moduleId: baseState.modules[0].id }];

// Run A: Continuous 4-tick execution (no random/clock sites are reached without a replay tape,
// so this scenario only exercises command + construction + time semantics).
let runA = structuredClone(baseState);
let clocksA = createSimClocks(runA.stats);
const traceA: ColonySimState[] = [];
for (const step of schedule) {
  const result = stepHeadless(runA, clocksA, step.dt, step.commands);
  runA = result.state;
  clocksA = result.clocks;
  traceA.push(structuredClone(runA));
}

// Run B: Snapshot -> Restore -> same execution
let runB = restoreColonyState(snapshotColonyState(baseState));
let clocksB = createSimClocks(runB.stats);
const traceB: ColonySimState[] = [];
for (const step of schedule) {
  const result = stepHeadless(runB, clocksB, step.dt, step.commands);
  runB = result.state;
  clocksB = result.clocks;
  traceB.push(structuredClone(runB));
}

assert.equal(traceA.length, 4);
for (let i = 0; i < traceA.length; i++) {
  assert.deepStrictEqual(traceB[i], traceA[i], `Continuation divergence at tick ${i + 1}`);
}

console.log('✓ MGL-ARES-001B.5 Gate 1 replay + 4-tick continuation parity assertions passed.');
