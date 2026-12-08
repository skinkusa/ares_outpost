/**
 * MGL-ARES-001A.3 — Minimal Scientific Observability Instrumentation
 * Disabled by default. Preserves existing Math.random(), Date.now(),
 * React batching, and gameplay semantics with zero side-effects when disabled.
 */

export interface RandomObservation {
  seq: number;
  siteId: string;
  context: string;
  value: number;
}

export interface ClockObservation {
  seq: number;
  siteId: string;
  context: string;
  value: number;
}

export interface TransitionObservation {
  seq: number;
  kind: 'init' | 'tick_entry' | 'state_commit' | 'player_command' | 'save' | 'load';
  payload: unknown;
}

export interface EvidenceBundle {
  schemaVersion: 1;
  programmeId: 'MGL-ARES-001A.3';
  scenarioId: string;
  subjectSha: string;
  complete: boolean;
  truncated: boolean;
  terminationReason: 'active' | 'stopped' | 'capacity_exceeded' | 'error';
  maxEvents: number;
  totalEventsObserved: number;
  randomDraws: RandomObservation[];
  clockReads: ClockObservation[];
  transitions: TransitionObservation[];
  errors: string[];
}

export interface CaptureConfig {
  scenarioId?: string;
  subjectSha?: string;
  maxEvents?: number;
}

let enabled = false;
let seqCounter = 0;
let bundle: EvidenceBundle | null = null;

const createEmptyBundle = (config: CaptureConfig = {}): EvidenceBundle => ({
  schemaVersion: 1,
  programmeId: 'MGL-ARES-001A.3',
  scenarioId: config.scenarioId ?? 'unnamed',
  subjectSha: config.subjectSha ?? 'c480f8094d71b03b38eaa2113322e795b5ab89cf',
  complete: true,
  truncated: false,
  terminationReason: 'active',
  maxEvents: Math.max(1, config.maxEvents ?? 5000),
  totalEventsObserved: 0,
  randomDraws: [],
  clockReads: [],
  transitions: [],
  errors: [],
});

export const isResearchCaptureEnabled = (): boolean => enabled;

export const enableResearchCapture = (config: CaptureConfig = {}): void => {
  seqCounter = 0;
  bundle = createEmptyBundle(config);
  enabled = true;
};

export const disableResearchCapture = (): void => {
  enabled = false;
  if (bundle && bundle.terminationReason === 'active') {
    bundle.terminationReason = 'stopped';
  }
};

export const resetResearchCapture = (): void => {
  enabled = false;
  seqCounter = 0;
  bundle = null;
};

export const getEvidenceBundle = (): EvidenceBundle | null => {
  if (!bundle) return null;
  try {
    return structuredClone(bundle);
  } catch {
    return null;
  }
};

const checkCapacity = (): boolean => {
  if (!bundle || bundle.truncated) return false;
  if (bundle.totalEventsObserved >= bundle.maxEvents) {
    bundle.truncated = true;
    bundle.complete = false;
    bundle.terminationReason = 'capacity_exceeded';
    return false;
  }
  return true;
};

/**
 * Preserves exact 1:1 Math.random() consumption regardless of enabled state.
 */
export const observeRandom = (siteId: string, context: string): number => {
  const value = Math.random();
  if (!enabled || !bundle) return value;
  try {
    if (!checkCapacity()) return value;
    bundle.totalEventsObserved += 1;
    bundle.randomDraws.push({ seq: ++seqCounter, siteId, context, value });
  } catch (err) {
    bundle.complete = false;
    bundle.terminationReason = 'error';
    bundle.errors.push(String(err));
  }
  return value;
};

/**
 * Preserves exact 1:1 Date.now() read regardless of enabled state.
 */
export const observeClock = (siteId: string, context: string): number => {
  const value = Date.now();
  if (!enabled || !bundle) return value;
  try {
    if (!checkCapacity()) return value;
    bundle.totalEventsObserved += 1;
    bundle.clockReads.push({ seq: ++seqCounter, siteId, context, value });
  } catch (err) {
    bundle.complete = false;
    bundle.terminationReason = 'error';
    bundle.errors.push(String(err));
  }
  return value;
};

/**
 * Records an immutable snapshot of an authoritative transition when enabled.
 * Performs zero work when disabled.
 */
export const observeTransition = (
  kind: TransitionObservation['kind'],
  payload: unknown
): void => {
  if (!enabled || !bundle) return;
  try {
    if (!checkCapacity()) return;
    const immutablePayload = structuredClone(payload);
    bundle.totalEventsObserved += 1;
    bundle.transitions.push({ seq: ++seqCounter, kind, payload: immutablePayload });
  } catch (err) {
    bundle.complete = false;
    bundle.terminationReason = 'error';
    bundle.errors.push(String(err));
  }
};
