/**
 * Pure authoritative Sol & timeOfDay advancement.
 * Preserves exact floating-point arithmetic from src/App.tsx.
 */
export const stepTimeOfDay = (
  sol: number,
  timeOfDay: number,
  dayCycleSpeed: number,
  dt: number
): { sol: number; timeOfDay: number; solAdvanced: boolean } => {
  const nextTime = timeOfDay + dayCycleSpeed * dt;
  if (nextTime >= 1) {
    return {
      sol: sol + 1,
      timeOfDay: nextTime - 1,
      solAdvanced: true,
    };
  }
  return {
    sol,
    timeOfDay: nextTime,
    solAdvanced: false,
  };
};
