import { applySellSpice, applyToggleModuleActive } from './commands';
import { ColonySimClocks, ColonySimState, createSimClocks } from './state';
import { stepAuthoritativeTick } from './tick';

export type HeadlessCommand =
  | { type: 'toggle_module'; moduleId: string }
  | { type: 'sell_spice'; amount: number; pricePerKg: number }
  | { type: 'tick' };

export interface HeadlessRunResult {
  state: ColonySimState;
  clocks: ColonySimClocks;
  ticks: number;
}

/**
 * Applies a player command through the same authoritative reducers the
 * browser uses. Commands are not part of the tick body; they are queued
 * between ticks exactly as the browser handlers do.
 */
export const applyHeadlessCommand = (
  state: ColonySimState,
  command: HeadlessCommand
): ColonySimState => {
  if (command.type === 'toggle_module') {
    return { ...state, modules: applyToggleModuleActive(state.modules, command.moduleId) };
  }
  if (command.type === 'sell_spice') {
    return { ...state, stats: applySellSpice(state.stats, command.amount, command.pricePerKg) };
  }
  return state;
};

/**
 * Advances the complete authoritative simulation by one tick.
 * This is the same function the browser tick loop calls.
 */
export const stepHeadless = (
  state: ColonySimState,
  clocks: ColonySimClocks,
  dt: number,
  commands: HeadlessCommand[] = []
): { state: ColonySimState; clocks: ColonySimClocks } => {
  let next = state;
  for (const command of commands) {
    next = applyHeadlessCommand(next, command);
  }
  const result = stepAuthoritativeTick(next, clocks, dt);
  return { state: result.state, clocks: result.clocks };
};

/** Advances the simulation by an arbitrary number of authoritative ticks. */
export const runHeadlessSimulation = (
  state: ColonySimState,
  dt: number,
  ticks: number,
  clocks: ColonySimClocks = createSimClocks(state.stats)
): HeadlessRunResult => {
  let current = state;
  let currentClocks = clocks;
  for (let i = 0; i < ticks; i++) {
    const step = stepHeadless(current, currentClocks, dt);
    current = step.state;
    currentClocks = step.clocks;
  }
  return { state: current, clocks: currentClocks, ticks };
};
