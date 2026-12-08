import { ColonyModule } from '../types/colony';
import { MODULE_BLUEPRINTS } from '../utils/constants';

export interface ConstructionUpdate {
  id: string;
  progress: number;
  done: boolean;
  name: string;
}

/**
 * Behaviour-preserving extraction of construction progress step from src/App.tsx.
 * Shared by both browser orchestration and headless execution.
 */
export const computeConstructionUpdates = (
  modules: ColonyModule[],
  dt: number
): ConstructionUpdate[] => {
  const construction = modules.filter((m) => m.constructProgress < 100);
  if (construction.length === 0) return [];
  return construction.map((m) => {
    const tiles = Math.max(1, m.width * m.height);
    const duration = 15 + 5 * tiles;
    const progress = Math.min(100, m.constructProgress + (100 / duration) * dt);
    return {
      id: m.id,
      progress,
      done: progress >= 100,
      name: MODULE_BLUEPRINTS[m.type]?.name ?? 'Module',
    };
  });
};
