import { ColonyModule, ColonyStats } from '../types/colony';

/**
 * Pure authoritative player command: toggle module active state.
 * Shared by src/App.tsx (browser) and src/engine/headless.ts (headless).
 */
export const applyToggleModuleActive = (
  modules: ColonyModule[],
  moduleId: string
): ColonyModule[] => {
  return modules.map((m) => (m.id === moduleId ? { ...m, isActive: !m.isActive } : m));
};

/**
 * Authoritative spice sale price, lifted from src/App.tsx:handleSellSpice.
 * Launchpad tariff and centrifuge multiplier are unchanged.
 */
export const calculateSellSpiceRevenue = (
  amount: number,
  hasLaunchpad: boolean,
  hasSpiceCentrifuge: boolean
): { pricePerKg: number; revenue: number } => {
  const tariff = hasLaunchpad ? 1.0 : 0.85;
  const mult = hasSpiceCentrifuge ? 1.4 : 1.0;
  const pricePerKg = 2.5 * mult * tariff;
  return { pricePerKg, revenue: Math.round(amount * pricePerKg) };
};

/**
 * Pure authoritative player command: sell spice for credits.
 * Preserves exact production semantics from src/App.tsx:handleSellSpice.
 */
export const applySellSpice = (
  stats: ColonyStats,
  amount: number,
  pricePerKg: number,
  hasLaunchpad = false
): ColonyStats => {
  if (amount <= 0 || stats.spice < amount) return stats;
  const revenue = Math.round(amount * pricePerKg);
  return {
    ...stats,
    spice: stats.spice - amount,
    credits: stats.credits + revenue,
    totalCreditsEarned: stats.totalCreditsEarned + revenue,
    rocketLaunchSeq: hasLaunchpad
      ? (stats.rocketLaunchSeq ?? 0) + 1
      : stats.rocketLaunchSeq,
  };
};
