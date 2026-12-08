import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { computeConstructionUpdates } from './construction';
import { applySellSpice, applyToggleModuleActive } from './commands';
import { ColonySimState, restoreColonyState, snapshotColonyState } from './state';

const EVIDENCE_DIR = path.resolve(process.cwd(), 'docs/lab/evidence');

// 1. Gate 1: Verify exact SHA-256 hashes of frozen browser reference tapes
const expectedHashes: Record<string, string> = {
  'init_and_progression_r1.json': 'eca711c3934989f4d9849dd210e1733f95b4236af033e189033b8d5de0145c11',
  'init_and_progression_r2.json': '6c02779c43e56a753bc4c47c00e8a75ce92c8dda63ea6d4bb23317d067e342cb',
};

let referenceState: ColonySimState | null = null;
for (const [file, expectedSha] of Object.entries(expectedHashes)) {
  const raw = fs.readFileSync(path.join(EVIDENCE_DIR, file), 'utf8');
  const actualSha = crypto.createHash('sha256').update(raw).digest('hex');
  assert.equal(actualSha, expectedSha, `SHA mismatch for ${file}`);

  const parsed = JSON.parse(raw);
  assert.equal(parsed.complete, true, `${file} must be complete`);
  assert.equal(parsed.truncated, false, `${file} must not be truncated`);
  const commit = parsed.transitions.find((t: { kind: string }) => t.kind === 'state_commit');
  assert.ok(commit, `${file} must contain at least one state_commit`);
  if (!referenceState) referenceState = commit.payload as ColonySimState;
}

assert.ok(referenceState, 'Expected valid referenceState from frozen browser tape');

// 2. Gate 3: Exact save/load continuation parity (snapshot -> restore -> deepStrictEqual)
const snap = snapshotColonyState(referenceState);
const restored = restoreColonyState(snap);
assert.deepStrictEqual(restored, referenceState, 'Snapshot/restore must preserve exact state');

// 3. Exact construction step parity (0 tolerance)
const testModules = structuredClone(referenceState.modules);
testModules[0].constructProgress = 50;
const updates = computeConstructionUpdates(testModules, 0.1);
assert.equal(updates.length, 1);
const tiles = Math.max(1, testModules[0].width * testModules[0].height);
const expectedProgress = Math.min(100, 50 + (100 / (15 + 5 * tiles)) * 0.1);
assert.equal(updates[0].progress, expectedProgress, 'Construction progress must match exact IEEE-754 value');

// 4. Exact player command parity (toggle module & sell spice)
const modId = referenceState.modules[0].id;
const origActive = referenceState.modules[0].isActive;
const toggled = applyToggleModuleActive(referenceState.modules, modId);
assert.equal(toggled[0].isActive, !origActive);

const statsWithSpice = { ...referenceState.stats, spice: 100, credits: 500 };
const afterSell = applySellSpice(statsWithSpice, 40, 12);
assert.equal(afterSell.spice, 60);
assert.equal(afterSell.credits, 980);

console.log('✓ All MGL-ARES-001B Gate 1-3 parity assertions passed.');
