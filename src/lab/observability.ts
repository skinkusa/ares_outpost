/**
 * MGL-ARES-001A.4 — Complete Scientific Observability Instrumentation
 * Disabled by default. Preserves existing Math.random(), Date.now(),
 * performance.now(), React batching, and gameplay semantics.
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
  api: 'Date.now' | 'performance.now';
  context: string;
  value: number;
}

export interface TransitionObservation {
  seq: number;
  kind: 'init' | 'tick_entry' | 'state_commit' | 'player_command' | 'save' | 'load';
  payload: unknown;
}

export interface EvidenceBundle {
  schemaVersion: 2;
  programmeId: 'MGL-ARES-001A.4';
  scenarioId: string;
  subjectSha: string;
  complete: boolean;
  truncated: boolean;
  terminationReason: 'active' | 'stopped' | 'capacity_exceeded' | 'error';
  maxEvents: number;
  maxBytes: number;
  totalEventsObserved: number;
  estimatedBytes: number;
  randomDraws: RandomObservation[];
  clockReads: ClockObservation[];
  transitions: TransitionObservation[];
  errors: string[];
}

export interface CaptureConfig {
  scenarioId?: string;
  subjectSha?: string;
  maxEvents?: number;
  maxBytes?: number;
}

let enabled = false;
let seqCounter = 0;
let bundle: EvidenceBundle | null = null;

const createEmptyBundle = (config: CaptureConfig = {}): EvidenceBundle => ({
  schemaVersion: 2,
  programmeId: 'MGL-ARES-001A.4',
  scenarioId: config.scenarioId ?? 'unnamed',
  subjectSha: config.subjectSha ?? 'c480f8094d71b03b38eaa2113322e795b5ab89cf',
  complete: true,
  truncated: false,
  terminationReason: 'active',
  maxEvents: Math.max(1, config.maxEvents ?? 5000),
  maxBytes: Math.max(1024, config.maxBytes ?? 2 * 1024 * 1024),
  totalEventsObserved: 0,
  estimatedBytes: 0,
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

const checkCapacity = (addedBytes: number): boolean => {
  if (!bundle || bundle.truncated) return false;
  if (
    bundle.totalEventsObserved >= bundle.maxEvents ||
    bundle.estimatedBytes + addedBytes > bundle.maxBytes
  ) {
    bundle.truncated = true;
    bundle.complete = false;
    bundle.terminationReason = 'capacity_exceeded';
    return false;
  }
  return true;
};

export const observeRandom = (siteId: string, context: string): number => {
  const value = Math.random();
  if (!enabled || !bundle) return value;
  try {
    if (!checkCapacity(64)) return value;
    bundle.totalEventsObserved += 1;
    bundle.estimatedBytes += 64;
    bundle.randomDraws.push({ seq: ++seqCounter, siteId, context, value });
  } catch (err) {
    bundle.complete = false;
    bundle.terminationReason = 'error';
    bundle.errors.push(String(err));
  }
  return value;
};

export const observeClock = (siteId: string, context: string): number => {
  const value = Date.now();
  if (!enabled || !bundle) return value;
  try {
    if (!checkCapacity(64)) return value;
    bundle.totalEventsObserved += 1;
    bundle.estimatedBytes += 64;
    bundle.clockReads.push({ seq: ++seqCounter, siteId, api: 'Date.now', context, value });
  } catch (err) {
    bundle.complete = false;
    bundle.terminationReason = 'error';
    bundle.errors.push(String(err));
  }
  return value;
};

export const observePerfNow = (siteId: string, context: string): number => {
  const value = performance.now();
  if (!enabled || !bundle) return value;
  try {
    if (!checkCapacity(64)) return value;
    bundle.totalEventsObserved += 1;
    bundle.estimatedBytes += 64;
    bundle.clockReads.push({ seq: ++seqCounter, siteId, api: 'performance.now', context, value });
  } catch (err) {
    bundle.complete = false;
    bundle.terminationReason = 'error';
    bundle.errors.push(String(err));
  }
  return value;
};

export const observeTransition = (
  kind: TransitionObservation['kind'],
  payload: unknown
): void => {
  if (!enabled || !bundle) return;
  try {
    const serializedLen = JSON.stringify(payload)?.length ?? 64;
    if (!checkCapacity(serializedLen)) return;
    const immutablePayload = structuredClone(payload);
    bundle.totalEventsObserved += 1;
    bundle.estimatedBytes += serializedLen;
    bundle.transitions.push({ seq: ++seqCounter, kind, payload: immutablePayload });
  } catch (err) {
    bundle.complete = false;
    bundle.terminationReason = 'error';
    bundle.errors.push(String(err));
  }
};

// Safe research-only browser bridge: only attaches when explicitly pre-armed
// by the isolated CDP runner via Page.addScriptToEvaluateOnNewDocument.
const g = globalThis as Record<string, unknown>;
if (g.__ARES_LAB_RESEARCH_MODE__ === true) {
  const cfg = (g.__ARES_LAB_CAPTURE_CONFIG__ as CaptureConfig | undefined) ?? undefined;
  if (cfg) {
    enableResearchCapture(cfg);
  }
  g.__ARES_LAB_API__ = {
    enableResearchCapture,
    disableResearchCapture,
    resetResearchCapture,
    getEvidenceBundle,
    isResearchCaptureEnabled,
  };
}
