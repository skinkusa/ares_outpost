import {
  ColonyModule,
  ColonyStats,
  ContractBoard,
  Harvester,
  OreDeposit,
  SpicePatch,
  TechNode,
  WeatherCondition,
} from '../types/colony';

export interface ColonySimState {
  stats: ColonyStats;
  weather: WeatherCondition;
  modules: ColonyModule[];
  harvesters: Harvester[];
  spicePatches: SpicePatch[];
  oreDeposits: OreDeposit[];
  techNodes: TechNode[];
  contract: ContractBoard | null;
}

export const snapshotColonyState = (state: ColonySimState): string => {
  return JSON.stringify(state);
};

export const restoreColonyState = (snapshot: string): ColonySimState => {
  return JSON.parse(snapshot) as ColonySimState;
};
