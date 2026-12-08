import { applySellSpice, applyToggleModuleActive } from './commands';
import { computeConstructionUpdates } from './construction';
import { stepTimeOfDay } from './economy';
import { ColonySimState } from './state';

export type HeadlessCommand =
  | { type: 'toggle_module'; moduleId: string }
  | { type: 'sell_spice'; amount: number; pricePerKg: number };

/**
 * Headless execution slice using the exact same authoritative modules
 * shared with the browser game.
 */
export const stepHeadlessSlice = (
  state: ColonySimState,
  dt: number,
  commands: HeadlessCommand[] = []
): ColonySimState => {
  let modules = state.modules;
  let stats = state.stats;

  // 1. Apply queued player commands
  for (const cmd of commands) {
    if (cmd.type === 'toggle_module') {
      modules = applyToggleModuleActive(modules, cmd.moduleId);
    } else if (cmd.type === 'sell_spice') {
      stats = applySellSpice(stats, cmd.amount, cmd.pricePerKg);
    }
  }

  // 2. Apply construction progress
  const updates = computeConstructionUpdates(modules, dt);
  if (updates.length > 0) {
    const byId = new Map(updates.map((u) => [u.id, u]));
    modules = modules.map((m) => {
      const u = byId.get(m.id);
      return u ? { ...m, constructProgress: u.progress } : m;
    });
  }

  // 3. Advance Sol / timeOfDay
  const timeStep = stepTimeOfDay(stats.sol, stats.timeOfDay, stats.dayCycleSpeed, dt);
  stats = {
    ...stats,
    sol: timeStep.sol,
    timeOfDay: timeStep.timeOfDay,
  };

  return {
    ...state,
    stats,
    modules,
  };
};
