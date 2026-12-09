import {
  ColonyEventLog,
  ColonyModule,
  ColonyStats,
  ColonistWorker,
  ContractBoard,
  Harvester,
  OreDeposit,
  RandomEvent,
  ResourceHistoryPoint,
  SpicePatch,
  TechNode,
  WeatherCondition,
} from '../types/colony';
import { ColonySave } from '../utils/colonySave';

/**
 * The shared authoritative simulation state.
 *
 * This is the exact set of fields the browser tick has always operated on,
 * grouped so that one implementation can be advanced by either the browser
 * (src/App.tsx) or the headless runner (src/engine/headless.ts).
 *
 * Persistence contract: every field here maps 1:1 onto the existing
 * ColonySave v1 record (see simStateFromSave / applySimStateToSave below).
 * No save field is added, renamed or reordered.
 */
export interface ColonySimState {
  stats: ColonyStats;
  weather: WeatherCondition;
  randomEvent: RandomEvent | null;
  modules: ColonyModule[];
  harvesters: Harvester[];
  workers: ColonistWorker[];
  spicePatches: SpicePatch[];
  oreDeposits: OreDeposit[];
  techNodes: TechNode[];
  contract: ContractBoard;
  resourceHistory: ResourceHistoryPoint[];
  logs: ColonyEventLog[];
}

export interface CasualtyClocks {
  air: number;
  water: number;
  food: number;
  power: number;
  lock: number;
}

export interface ProlongedLowTracker {
  powerSec: number;
  oxygenSec: number;
  waterSec: number;
  foodSec: number;
  powerLastUrgencyAlert: number;
  oxygenLastUrgencyAlert: number;
  waterLastUrgencyAlert: number;
  foodLastUrgencyAlert: number;
}

export interface MoraleWarningCooldown {
  o2: number;
  water: number;
  food: number;
  power: number;
  general: number;
  health: number;
  radiation: number;
}

/**
 * Session-only authoritative tick clocks. These are refs in the browser and
 * were never part of the save format; they stay out of ColonySave.
 */
export interface ColonySimClocks {
  casualty: CasualtyClocks;
  prolongedLow: ProlongedLowTracker;
  moraleWarningCooldown: MoraleWarningCooldown;
  hazardClock: number;
  arrivalClock: number;
  shuttleTurnedBack: boolean;
  repairDispatch: number;
  lastRecordedGameMinute: number;
}

export const createSimClocks = (stats: ColonyStats): ColonySimClocks => ({
  casualty: { air: 0, water: 0, food: 0, power: 0, lock: 0 },
  prolongedLow: {
    powerSec: 0,
    oxygenSec: 0,
    waterSec: 0,
    foodSec: 0,
    powerLastUrgencyAlert: 0,
    oxygenLastUrgencyAlert: 0,
    waterLastUrgencyAlert: 0,
    foodLastUrgencyAlert: 0,
  },
  moraleWarningCooldown: { o2: 0, water: 0, food: 0, power: 0, general: 0, health: 0, radiation: 0 },
  hazardClock: 0,
  arrivalClock: 0,
  shuttleTurnedBack: false,
  repairDispatch: 0,
  lastRecordedGameMinute: (stats.sol - 1) * 1440 + Math.floor(stats.timeOfDay * 1440),
});

export const snapshotColonyState = (state: ColonySimState): string => {
  return JSON.stringify(state);
};

export const restoreColonyState = (snapshot: string): ColonySimState => {
  return JSON.parse(snapshot) as ColonySimState;
};

/** Builds the authoritative sim state from an existing colony save record. */
export const simStateFromSave = (save: ColonySave): ColonySimState => ({
  stats: save.stats,
  weather: save.weather,
  randomEvent: save.randomEvent ?? null,
  modules: save.modules,
  harvesters: save.harvesters,
  workers: save.workers,
  spicePatches: save.spicePatches,
  oreDeposits: save.oreDeposits,
  techNodes: save.techNodes,
  contract: save.contract as ContractBoard,
  resourceHistory: save.resourceHistory,
  logs: save.logs,
});

/** Projects the sim state back onto the unchanged ColonySave v1 format. */
export const applySimStateToSave = (save: ColonySave, state: ColonySimState): ColonySave => ({
  ...save,
  stats: state.stats,
  weather: state.weather,
  randomEvent: state.randomEvent,
  modules: state.modules,
  harvesters: state.harvesters,
  workers: state.workers,
  spicePatches: state.spicePatches,
  oreDeposits: state.oreDeposits,
  techNodes: state.techNodes,
  contract: state.contract,
  resourceHistory: state.resourceHistory,
  logs: state.logs,
});
