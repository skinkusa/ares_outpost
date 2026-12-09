import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ColonySimState, applySimStateToSave, createSimClocks, simStateFromSave } from './state';
import { runHeadlessSimulation } from './headless';
import { ColonySave, parseColonySave } from '../utils/colonySave';
import { MarsTerrainData } from '../utils/terrain';

/**
 * MGL-ARES-001B.5 — Save/load continuation parity against the unchanged
 * ColonySave v1 format. A run is split by a JSON round-trip through the real
 * parseColonySave validator; the resumed run must match the continuous run
 * state for state.
 */

const REFERENCE = path.resolve(process.cwd(), 'docs/lab/evidence/b3_reference_8ticks.json');
const reference = JSON.parse(fs.readFileSync(REFERENCE, 'utf8')) as {
  transitions: Array<{ kind: string; payload: Record<string, unknown> }>;
};
const initial = reference.transitions.find((t) => t.kind === 'state_commit')!.payload as unknown as Omit<
  ColonySimState,
  'workers' | 'resourceHistory' | 'logs' | 'randomEvent'
>;

const initialState: ColonySimState = {
  ...structuredClone(initial),
  randomEvent: null,
  workers: [],
  resourceHistory: [],
  logs: [],
};

const terrain: MarsTerrainData = {
  craters: [],
  rocks: [],
  dunes: [],
  spicePatches: initialState.spicePatches,
  oreDeposits: initialState.oreDeposits,
};

const save: ColonySave = applySimStateToSave({ version: 1, terrain } as ColonySave, initialState);
const text = JSON.stringify(save);
const parsed = parseColonySave(text);
assert.ok(parsed, 'the unchanged ColonySave v1 validator must accept the shared state contract');

const restored = simStateFromSave(parsed);
assert.deepStrictEqual(restored, initialState, 'save round-trip preserves every simulation field');

const continuous = runHeadlessSimulation(initialState, 0.1, 10, createSimClocks(initialState.stats));

const splitFirst = runHeadlessSimulation(initialState, 0.1, 4, createSimClocks(initialState.stats));
const midwaySave = applySimStateToSave({ version: 1, terrain } as ColonySave, splitFirst.state);
const midwayParsed = parseColonySave(JSON.stringify(midwaySave));
assert.ok(midwayParsed, 'mid-run save must validate');
const resumed = runHeadlessSimulation(
  simStateFromSave(midwayParsed),
  0.1,
  6,
  splitFirst.clocks
);

assert.equal(continuous.state.stats.sol, resumed.state.stats.sol);
assert.deepStrictEqual(resumed.state.stats, continuous.state.stats, 'resumed stats match continuous run');
assert.deepStrictEqual(resumed.state.modules, continuous.state.modules, 'resumed modules match');
assert.deepStrictEqual(resumed.state.harvesters, continuous.state.harvesters, 'resumed harvesters match');
assert.deepStrictEqual(resumed.state.contract, continuous.state.contract, 'resumed contracts match');

console.log('✓ MGL-ARES-001B.5 save/load continuation parity (10 ticks, split at 4) passed.');
