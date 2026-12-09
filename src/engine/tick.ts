import { computeConstructionUpdates } from './construction';
import { contractClock, contractOfferText, stepContract } from './contracts';
import { stepColonyEconomy } from './economy';
import { stepHarvesters } from './harvesters';
import {
  stepArrivals,
  stepModuleRepairs,
  stepPopulationCasualty,
  stepRepairDispatch,
  stepWorkers,
  STAFFABLE_BUILDINGS,
} from './population';
import { ColonySimClocks, ColonySimState } from './state';
import { createLogger, hasTechIn, SimSound, SimSoundCue } from './simulation';
import { applyHazardScar, stepRandomEvent, stepWeather } from './weather';
import { getPowerLines } from '../utils/navigation';
import { spawnNewSpicePatch } from '../utils/terrain';

export interface TickResult {
  state: ColonySimState;
  clocks: ColonySimClocks;
  sounds: SimSound[];
}

/**
 * The single authoritative simulation tick.
 *
 * Both the browser (src/App.tsx) and the headless runner (src/engine/headless.ts)
 * call this function.
 *
 * Ordering is faithful to the original src/App.tsx implementation, including
 * the order in which random and clock inputs were consumed. The original tick
 * mixed synchronous work with React state updaters; React executed those
 * updaters in hook order (workers, harvesters, weather, random events, stats)
 * after the synchronous body. This function performs the same sequence, so RNG
 * and clock consumption is unchanged and recorded tapes still replay exactly:
 *
 *   synchronous body: construction -> repairs -> dispatch -> arrivals ->
 *                     contracts -> hazards -> casualty detection
 *   deferred body:    workers -> harvesters -> weather -> random events -> economy
 *   deferred writes:  casualty population decrement, harvester deposits
 */
export const stepAuthoritativeTick = (
  state: ColonySimState,
  clocks: ColonySimClocks,
  dt: number
): TickResult => {
  const modulesAtTickStart = state.modules;
  const patchesAtTickStart = state.spicePatches;
  const statsAtTickStart = state.stats;
  const weatherAtTickStart = state.weather;
  const randomEventAtTickStart = state.randomEvent;

  const hasTech = (techId: string) => hasTechIn(state.techNodes, techId);
  const powerLines = getPowerLines(modulesAtTickStart);

  const { log, getLogs } = createLogger(statsAtTickStart, state.logs);
  const sounds: SimSound[] = [];
  const sound: SimSoundCue = (cue) => {
    sounds.push(cue);
  };

  let modules = state.modules;
  let workers = state.workers;
  let harvesters = state.harvesters;
  let spicePatches = state.spicePatches;
  let stats = state.stats;
  let contract = state.contract;

  // --- Synchronous body -------------------------------------------------

  // 1. Construction progress
  const updates = computeConstructionUpdates(modulesAtTickStart, dt);
  if (updates.length > 0) {
    modules = modules.map((m) => {
      const update = updates.find((item) => item.id === m.id);
      if (!update || m.constructProgress >= 100) return m;
      if (update.done) return { ...m, constructProgress: 100, constructed: true, isActive: true };
      return { ...m, constructProgress: update.progress, constructed: false, isActive: false };
    });
    updates.filter((item) => item.done).forEach((item) => {
      sound('playBuild');
      log('success', 'Construction Complete', `${item.name} is online.`);
    });
  }

  // 2. Repair progress
  const repairStep = stepModuleRepairs(modules, modulesAtTickStart, dt);
  modules = repairStep.modules;
  if (repairStep.finished.length > 0) {
    const finishedIds = repairStep.finished.map((item) => item.id);
    workers = workers.map((w) =>
      w.taskModuleId && finishedIds.includes(w.taskModuleId)
        ? { ...w, taskModuleId: null, state: 'idle', timer: 4, waypoints: [], targetX: null, targetY: null }
        : w
    );
    repairStep.finished.forEach((item) => {
      sound('playBuild');
      log('success', 'Module Repaired', `${item.name} is patched and back to full strength.`);
    });
  }

  // 3. Repair bay dispatch
  const dispatch = stepRepairDispatch({
    modulesAtTickStart,
    workingModules: modules,
    workingWorkers: workers,
    stats,
    dt,
    repairDispatchClock: clocks.repairDispatch,
    log,
  });
  modules = dispatch.modules;
  workers = dispatch.workers;
  stats = dispatch.stats;
  clocks.repairDispatch = dispatch.repairDispatchClock;

  // 4. Colonist shuttle arrivals
  const arrival = stepArrivals({
    observedStats: statsAtTickStart,
    stats,
    dt,
    arrivalClock: clocks.arrivalClock,
    shuttleTurnedBack: clocks.shuttleTurnedBack,
    log,
  });
  stats = arrival.stats;
  clocks.arrivalClock = arrival.arrivalClock;
  clocks.shuttleTurnedBack = arrival.shuttleTurnedBack;

  // 5. Earth contracts
  const contractStep = stepContract(contract, dt, statsAtTickStart.powerNet, statsAtTickStart.morale);
  contract = contractStep.board;
  if (contractStep.notice === 'offer' && contractStep.subject) {
    log('info', 'Earth Contract', `${contractStep.subject.name}. ${contractOfferText(contractStep.subject)} Open for ${contractClock(contractStep.subject.secondsLeft)}.`);
  } else if (contractStep.notice === 'expired' && contractStep.subject) {
    log('info', 'Offer Withdrawn', `Earth withdrew the ${contractStep.subject.name}. Another offer will follow.`);
  } else if (contractStep.notice === 'failed' && contractStep.subject) {
    log('warning', 'Contract Missed', `The ${contractStep.subject.name} lapsed. Earth marked up imports until a contract is finished.`);
  } else if (contractStep.notice === 'held' && contractStep.subject) {
    const job = contractStep.subject;
    stats = {
      ...stats,
      credits: stats.credits + job.rewardCredits,
      totalCreditsEarned: stats.totalCreditsEarned + job.rewardCredits,
      techPoints: stats.techPoints + job.rewardTech,
      food: Math.min(stats.maxFood, stats.food + job.rewardSupplies),
      water: Math.min(stats.maxWater, stats.water + job.rewardSupplies),
    };
    clocks.arrivalClock = Math.min(74, clocks.arrivalClock + 20);
    sound('playBuild');
    log('success', 'Contract Fulfilled', `${job.name} held. +1 tech point, and the next colonist shuttle is closer.`);
  }

  // 6. Weather-driven structural hazards
  const scarBuilding = (reason: 'tremor' | 'storm' | 'meteor') => {
    modules = applyHazardScar(modules, modulesAtTickStart, reason, hasTech, log, sound);
  };

  if (weatherAtTickStart.type === 'seismic_tremor' || weatherAtTickStart.type === 'dust_storm') {
    clocks.hazardClock += dt;
    const every = weatherAtTickStart.type === 'seismic_tremor' ? 6.5 : 14;
    if (clocks.hazardClock >= every) {
      clocks.hazardClock = 0;
      scarBuilding(weatherAtTickStart.type === 'seismic_tremor' ? 'tremor' : 'storm');
    }
  } else {
    clocks.hazardClock = 0;
  }

  // 7. Casualty detection (decrement deferred to the end of the tick)
  const casualty = stepPopulationCasualty({
    clocks: clocks.casualty,
    dt,
    observedStats: statsAtTickStart,
    stats,
    modulesAtTickStart,
    workingModules: modules,
    log,
    sound,
  });
  modules = casualty.modules;

  // --- Deferred body, in React hook order --------------------------------

  // 8. Colonist workers
  workers = stepWorkers({
    workers,
    modulesAtTickStart,
    weatherType: weatherAtTickStart.type,
    population: statsAtTickStart.population,
    dt,
    hasTech,
  });

  // 9. Harvester operations
  const harvesterStep = stepHarvesters({
    harvesters,
    modulesAtTickStart,
    spicePatchesAtTickStart: patchesAtTickStart,
    workingSpicePatches: spicePatches,
    oreDeposits: state.oreDeposits,
    weather: weatherAtTickStart,
    randomEvent: randomEventAtTickStart,
    powerLines,
    dt,
    hasTech,
    log,
    sound,
  });
  harvesters = harvesterStep.harvesters;
  spicePatches = harvesterStep.spicePatches;

  // 10. Weather cycle
  const weather = stepWeather(
    weatherAtTickStart,
    dt,
    log,
    sound,
    () => {
      spicePatches = [...spicePatches, spawnNewSpicePatch(spicePatches)];
    }
  );

  // 11. Random events
  const randomEvent = stepRandomEvent(randomEventAtTickStart, dt, log, scarBuilding);

  // 12. Resource economy, morale, radiation and health
  const economy = stepColonyEconomy({
    prevStats: stats,
    modules: modulesAtTickStart,
    weather: weatherAtTickStart,
    randomEvent: randomEventAtTickStart,
    hasTech,
    dt,
    cooldowns: clocks.moraleWarningCooldown,
    prolongedLow: clocks.prolongedLow,
    lastRecordedGameMinute: clocks.lastRecordedGameMinute,
    resourceHistory: state.resourceHistory,
    staffable: STAFFABLE_BUILDINGS,
    log,
    sound,
  });
  stats = economy.stats;
  clocks.lastRecordedGameMinute = economy.lastRecordedGameMinute;

  // --- Deferred writes that landed after the economy update --------------

  // 13. Casualty population decrement
  if (casualty.populationDelta !== 0) {
    stats = { ...stats, population: Math.max(0, stats.population + casualty.populationDelta) };
  }

  // 14. Harvester deposits, in delivery order
  for (const deposit of harvesterStep.deposits) {
    stats = deposit.isOre
      ? {
          ...stats,
          ore: Math.min(stats.maxOre, stats.ore + deposit.delivered),
        }
      : {
          ...stats,
          spice: Math.min(stats.spiceCapacity, stats.spice + deposit.delivered),
          totalSpiceMined: stats.totalSpiceMined + deposit.delivered,
        };
  }

  return {
    state: {
      ...state,
      stats,
      weather,
      randomEvent,
      modules,
      harvesters,
      workers,
      spicePatches,
      contract,
      resourceHistory: economy.resourceHistory,
      logs: getLogs(),
    },
    clocks,
    sounds,
  };
};
