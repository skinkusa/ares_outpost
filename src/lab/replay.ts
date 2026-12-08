/**
 * MGL-ARES-001B.2 — Research-Only Strict Recorded-Input Replay Validator
 * Detects missing, additional, reordered, and unconsumed RNG/clock inputs.
 * Inactive by default in production.
 */
import { ClockObservation, RandomObservation } from './observability';

export interface ReplayTape {
  randomDraws: RandomObservation[];
  clockReads: ClockObservation[];
}

export class ReplayIntegrityError extends Error {
  readonly code: 'MISSING_INPUT' | 'REORDERED_SITE' | 'UNCONSUMED_INPUT';
  constructor(code: 'MISSING_INPUT' | 'REORDERED_SITE' | 'UNCONSUMED_INPUT', message: string) {
    super(message);
    this.name = 'ReplayIntegrityError';
    this.code = code;
  }
}

let activeTape: ReplayTape | null = null;
let randIdx = 0;
let clockIdx = 0;

export const installReplayTape = (tape: ReplayTape): void => {
  activeTape = {
    randomDraws: [...tape.randomDraws],
    clockReads: [...tape.clockReads],
  };
  randIdx = 0;
  clockIdx = 0;
};

export const uninstallReplayTape = (): void => {
  activeTape = null;
  randIdx = 0;
  clockIdx = 0;
};

export const isReplayActive = (): boolean => activeTape !== null;

export const consumeReplayRandom = (siteId: string): number => {
  if (!activeTape) {
    throw new ReplayIntegrityError('MISSING_INPUT', 'No replay tape installed.');
  }
  if (randIdx >= activeTape.randomDraws.length) {
    throw new ReplayIntegrityError(
      'MISSING_INPUT',
      `Additional/unexpected random draw at ${siteId} (index ${randIdx}, tape length ${activeTape.randomDraws.length}).`
    );
  }
  const entry = activeTape.randomDraws[randIdx++];
  if (entry.siteId !== siteId) {
    throw new ReplayIntegrityError(
      'REORDERED_SITE',
      `Reordered random draw at index ${randIdx - 1}: expected ${entry.siteId}, got ${siteId}.`
    );
  }
  return entry.value;
};

export const consumeReplayClock = (siteId: string): number => {
  if (!activeTape) {
    throw new ReplayIntegrityError('MISSING_INPUT', 'No replay tape installed.');
  }
  if (clockIdx >= activeTape.clockReads.length) {
    throw new ReplayIntegrityError(
      'MISSING_INPUT',
      `Additional/unexpected clock read at ${siteId} (index ${clockIdx}, tape length ${activeTape.clockReads.length}).`
    );
  }
  const entry = activeTape.clockReads[clockIdx++];
  if (entry.siteId !== siteId) {
    throw new ReplayIntegrityError(
      'REORDERED_SITE',
      `Reordered clock read at index ${clockIdx - 1}: expected ${entry.siteId}, got ${siteId}.`
    );
  }
  return entry.value;
};

export const assertReplayExhausted = (): { randomConsumed: number; clockConsumed: number } => {
  if (!activeTape) {
    throw new ReplayIntegrityError('MISSING_INPUT', 'No replay tape installed.');
  }
  if (randIdx !== activeTape.randomDraws.length) {
    throw new ReplayIntegrityError(
      'UNCONSUMED_INPUT',
      `Unconsumed random draws: consumed ${randIdx} of ${activeTape.randomDraws.length}.`
    );
  }
  if (clockIdx !== activeTape.clockReads.length) {
    throw new ReplayIntegrityError(
      'UNCONSUMED_INPUT',
      `Unconsumed clock reads: consumed ${clockIdx} of ${activeTape.clockReads.length}.`
    );
  }
  return { randomConsumed: randIdx, clockConsumed: clockIdx };
};
