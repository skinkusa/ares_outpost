import { ColonyModule, ColonyStats } from '../types/colony';

/**
 * Pure authoritative player command: toggle module active state.
 */
export const applyToggleModuleActive = (
  modules: ColonyModule[],
  moduleId: string
): ColonyModule[] => {
  return modules.map((m) => (m.id === moduleId ? { ...m, isActive: !m.isActive } : m));
};

/**
 * Pure authoritative player command: sell spice for credits.
 */
export const applySellSpice = (
  stats: ColonyStats,
  amount: number,
  pricePerKg: number
): ColonyStats => {
  const sold = Math.min(Math.max(0, amount), stats.spice);
  if (sold <= 0) return stats;
  return {
    ...stats,
    spice: stats.spice - sold,
    credits: stats.credits + sold * pricePerKg,
  };
};
