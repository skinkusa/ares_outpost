import assert from 'node:assert/strict';
import {
  disableResearchCapture,
  enableResearchCapture,
  getEvidenceBundle,
  isResearchCaptureEnabled,
  observeClock,
  observeRandom,
  observeTransition,
  resetResearchCapture,
} from './observability';

// 1. Disabled by default
resetResearchCapture();
assert.equal(isResearchCaptureEnabled(), false);
assert.equal(getEvidenceBundle(), null);

// 2. Disabled-mode safety: zero recording, exact Math.random & Date.now passthrough
let randCalls = 0;
const origRandom = Math.random;
Math.random = () => {
  randCalls += 1;
  return 0.42;
};
assert.equal(observeRandom('test.site', 'disabled'), 0.42);
assert.equal(randCalls, 1);
observeTransition('tick_entry', { tick: 1 });
assert.equal(getEvidenceBundle(), null);

// 3. Enabled-mode ordering & immutability
enableResearchCapture({ scenarioId: 'unit-smoke', maxEvents: 4 });
assert.equal(isResearchCaptureEnabled(), true);

const mutable = { credits: 100 };
observeTransition('init', mutable);
mutable.credits = 999; // Mutate after capture

const r = observeRandom('App.tick', 'weather');
assert.equal(r, 0.42);
assert.equal(randCalls, 2);

const t = observeClock('App.tick', 'timestamp');
assert.equal(typeof t, 'number');

observeTransition('tick_entry', { gameSpeed: 1 });

// 4. Capacity overflow & truncation reporting (5th event exceeds maxEvents=4)
observeTransition('state_commit', { sol: 1 });
const snap = getEvidenceBundle();
assert.ok(snap);
assert.equal(snap.truncated, true);
assert.equal(snap.complete, false);
assert.equal(snap.terminationReason, 'capacity_exceeded');
assert.equal(snap.totalEventsObserved, 4);
assert.equal((snap.transitions[0].payload as { credits: number }).credits, 100);

// 5. Deactivation & cleanup
disableResearchCapture();
assert.equal(isResearchCaptureEnabled(), false);
Math.random = origRandom;
resetResearchCapture();

console.log('✓ All MGL-ARES-001A.3 observability unit tests passed.');
