import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { installReplayTape, assertReplayExhausted, uninstallReplayTape } from '../lab/replay';
import { runHeadlessSimulation } from './headless';
import { ClockObservation, RandomObservation } from '../lab/observability';
import { ColonySimState, createSimClocks } from './state';

/**
 * MGL-ARES-001B.5 — Frozen B.3 reference vs the final headless authoritative tick.
 *
 * The headless runner starts from the browser's initial committed state and
 * consumes the exact recorded B.3 input tape for the eight authoritative ticks.
 * Every committed state must match exactly, and every draw must be consumed.
 */

const REFERENCE_SHA = '071e66e55b7b2cb143485fcafd02542316cf9379d67e3285c683f70b2d0c6b07';
const REFERENCE_PATH = path.resolve(process.cwd(), 'docs/lab/evidence/b3_reference_8ticks.json');

interface ReferenceCommit {
  seq: number;
  payload: Record<string, unknown>;
}

interface ReferenceBundle {
  complete: boolean;
  truncated: boolean;
  randomDraws: RandomObservation[];
  clockReads: ClockObservation[];
  transitions: Array<{ seq: number; kind: string; payload: unknown }>;
}

const raw = fs.readFileSync(REFERENCE_PATH, 'utf8');
const referenceSha = crypto.createHash('sha256').update(raw).digest('hex');
assert.equal(referenceSha, REFERENCE_SHA, 'Frozen B.3 reference hash mismatch');

const reference = JSON.parse(raw) as ReferenceBundle;
assert.equal(reference.complete, true);
assert.equal(reference.truncated, false);

const commits = reference.transitions.filter((t): t is { seq: number; kind: string; payload: Record<string, unknown> } =>
  t.kind === 'state_commit');
const ticks = reference.transitions.filter((t) => t.kind === 'tick_entry');
assert.equal(commits.length, 9, 'expected 9 committed states');
assert.equal(ticks.length, 8, 'expected 8 authoritative ticks');

const initialPayload = commits[0].payload as unknown as Omit<
  ColonySimState,
  'workers' | 'resourceHistory' | 'logs' | 'randomEvent'
>;

const initialState: ColonySimState = {
  ...initialPayload,
  randomEvent: null,
  workers: [],
  resourceHistory: [],
  logs: [],
};

// The tape from the first authoritative tick onwards. Everything before the
// initial state commit was consumed by page initialization (terrain, ids).
const tape = {
  randomDraws: reference.randomDraws.filter((d) => d.seq > commits[0].seq),
  clockReads: reference.clockReads.filter((c) => c.seq > commits[0].seq),
};

const PROJECTION_KEYS = [
  'stats',
  'weather',
  'modules',
  'harvesters',
  'spicePatches',
  'oreDeposits',
  'techNodes',
  'contract',
] as const;

const project = (state: ColonySimState): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const key of PROJECTION_KEYS) out[key] = state[key];
  return out;
};

installReplayTape(tape);
let state = initialState;
let clocks = createSimClocks(state.stats);
const divergences: Array<{ tick: number; detail: string }> = [];

for (let i = 0; i < 8; i++) {
  const tickEntry = ticks[i].payload as { dt: number };
  const result = runHeadlessSimulation(state, tickEntry.dt, 1, clocks);
  state = result.state;
  clocks = result.clocks;

  const expected = commits[i + 1].payload;
  const actual = project(state) as unknown as Record<string, unknown>;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    let detail = 'state mismatch';
    for (const key of PROJECTION_KEYS) {
      if (JSON.stringify(actual[key]) !== JSON.stringify(expected[key])) {
        detail = `first differing top-level field: ${key}`;
        break;
      }
    }
    divergences.push({ tick: i + 1, detail });
  }
}

const consumption = assertReplayExhausted();
uninstallReplayTape();

assert.deepEqual(divergences, [], `headless divergences: ${JSON.stringify(divergences)}`);
assert.equal(consumption.randomConsumed, reference.randomDraws.length - reference.randomDraws.filter((d) => d.seq <= commits[0].seq).length);
assert.equal(consumption.clockConsumed, reference.clockReads.length - reference.clockReads.filter((c) => c.seq <= commits[0].seq).length);

console.log(
  `✓ MGL-ARES-001B.5 headless parity: 8/8 ticks, 9/9 states, ` +
    `${consumption.randomConsumed} random draws, ${consumption.clockConsumed} clock reads.`
);
