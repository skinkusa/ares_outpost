import { ColonistWorker, ColonyModule, ColonyStats } from '../types/colony';
import { MODULE_BLUEPRINTS, TILE_SIZE } from '../utils/constants';
import { findDockingApron, findNavigationPath } from '../utils/navigation';
import { observeClock, observeRandom } from '../lab/observability';
import { CasualtyClocks } from './state';
import { SimLog, SimSoundCue } from './simulation';

/** Authoritative repair, population, casualty and colonist-worker tick logic. */

export const STAFFABLE_BUILDINGS = new Set([
  'greenhouse',
  'medbay',
  'research',
  'refinery',
  'scrubber',
  'oxygenator',
  'vaporator',
  'icebore',
  'mycoculture',
  'repairbay',
]);

export function liveRepairSlots(modules: ColonyModule[]): number {
  return modules
    .filter((m) => m.type === 'repairbay' && m.constructProgress >= 100 && m.isActive && m.health > 0)
    .reduce((sum, m) => sum + (m.assignedColonists || 0), 0);
}

export function repairJobs(modules: ColonyModule[]): number {
  return modules.filter((m) => {
    const progress = m.repairProgress ?? 0;
    return progress > 0 && progress < 100;
  }).length;
}

export function assignRepairWorker(
  workers: ColonistWorker[],
  mod: ColonyModule,
  allModules: ColonyModule[]
): ColonistWorker[] {
  if (workers.some((w) => w.taskModuleId === mod.id)) return workers;
  const cx = (mod.x + mod.width / 2) * TILE_SIZE;
  const cy = (mod.y + mod.height / 2) * TILE_SIZE;
  const free = workers.filter((w) => !w.taskModuleId && w.transport !== 'rover');
  let next = workers;
  let chosen = free
    .slice()
    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
  if (!chosen) {
    const bay = allModules.find((m) => m.type === 'repairbay' && m.isActive) ?? mod;
    chosen = {
      id: `worker_repair_${mod.id}_${observeRandom('App.rand.7', 'App').toString(36).slice(2, 7)}`,
      x: (bay.x + bay.width / 2) * TILE_SIZE,
      y: (bay.y + bay.height) * TILE_SIZE + 16,
      targetX: null,
      targetY: null,
      waypoints: [],
      angle: 0,
      state: 'idle',
      timer: 0,
      transport: 'walking',
    };
    next = [...workers, chosen];
  }
  const apron = findDockingApron(mod, chosen.x, chosen.y, allModules, 18, []);
  const waypoints = findNavigationPath(chosen.x, chosen.y, apron.x, apron.y, allModules, []);
  const chosenId = chosen.id;
  return next.map((w) =>
    w.id === chosenId
      ? {
          ...w,
          taskModuleId: mod.id,
          state: 'walking',
          transport: 'walking',
          targetX: apron.x,
          targetY: apron.y,
          waypoints,
        }
      : w
  );
}

/** Construction progress step, shared with the browser. */
export interface RepairProgressResult {
  modules: ColonyModule[];
  finished: Array<{ id: string; name: string; wasOffline: boolean }>;
}

export function stepModuleRepairs(
  workingModules: ColonyModule[],
  snapshotModules: ColonyModule[],
  dt: number
): RepairProgressResult {
  const repairUpdates = snapshotModules
    .filter((m) => {
      const progress = m.repairProgress ?? 0;
      return progress > 0 && progress < 100;
    })
    .map((m) => {
      const missing = 1 - m.health / Math.max(1, m.maxHealth);
      const duration = 8 + 12 * missing;
      const progress = Math.min(100, (m.repairProgress ?? 0) + (100 / duration) * dt);
      return {
        id: m.id,
        progress,
        done: progress >= 100,
        name: MODULE_BLUEPRINTS[m.type]?.name ?? 'Module',
        wasOffline: m.health <= 0,
      };
    });
  if (repairUpdates.length === 0) return { modules: workingModules, finished: [] };

  const next = workingModules.map((m) => {
    const update = repairUpdates.find((item) => item.id === m.id);
    if (!update) return m;
    if (update.done) {
      return {
        ...m,
        repairProgress: 0,
        health: m.maxHealth,
        isActive: update.wasOffline ? true : m.isActive,
      };
    }
    return { ...m, repairProgress: update.progress };
  });
  return { modules: next, finished: repairUpdates.filter((item) => item.done) };
}

export interface RepairDispatchInput {
  modulesAtTickStart: ColonyModule[];
  workingModules: ColonyModule[];
  workingWorkers: ColonistWorker[];
  stats: ColonyStats;
  dt: number;
  repairDispatchClock: number;
  log: SimLog;
}

export interface RepairDispatchResult {
  modules: ColonyModule[];
  workers: ColonistWorker[];
  stats: ColonyStats;
  repairDispatchClock: number;
}

export function stepRepairDispatch(input: RepairDispatchInput): RepairDispatchResult {
  const modules = input.modulesAtTickStart;
  let { workingModules: nextModules, workingWorkers: workers, stats, repairDispatchClock } = input;
  repairDispatchClock += input.dt;
  if (repairDispatchClock < 2.5) {
    return { modules: nextModules, workers, stats, repairDispatchClock };
  }
  repairDispatchClock = 0;
  const slots = liveRepairSlots(modules);
  const jobs = repairJobs(modules);
  if (slots <= jobs) {
    return { modules: nextModules, workers, stats, repairDispatchClock };
  }
  const target = modules
    .filter((m) => {
      const progress = m.repairProgress ?? 0;
      return m.constructProgress >= 100 && m.health < m.maxHealth && (progress <= 0 || progress >= 100);
    })
    .sort((a, b) => a.health / Math.max(1, a.maxHealth) - b.health / Math.max(1, b.maxHealth))[0];
  if (!target) {
    return { modules: nextModules, workers, stats, repairDispatchClock };
  }
  const cost = Math.round((MODULE_BLUEPRINTS[target.type]?.costAlloy ?? 0) * 0.2);
  if (stats.alloy < cost) {
    return { modules: nextModules, workers, stats, repairDispatchClock };
  }
  stats = { ...stats, alloy: stats.alloy - cost };
  nextModules = nextModules.map((m) => (m.id === target.id ? { ...m, repairProgress: 0.01 } : m));
  workers = assignRepairWorker(workers, target, modules);
  input.log(
    'info',
    'Repair Bay',
    `${MODULE_BLUEPRINTS[target.type]?.name ?? 'Module'} is on the list. ${jobs + 1} of ${slots} techs are out.`
  );
  return { modules: nextModules, workers, stats, repairDispatchClock };
}

export interface ArrivalInput {
  /** Pre-tick stats: the browser read these from its render closure. */
  observedStats: ColonyStats;
  /** Working stats that the arrival write lands on. */
  stats: ColonyStats;
  dt: number;
  arrivalClock: number;
  shuttleTurnedBack: boolean;
  log: SimLog;
}

export interface ArrivalResult {
  stats: ColonyStats;
  arrivalClock: number;
  shuttleTurnedBack: boolean;
}

export function stepArrivals(input: ArrivalInput): ArrivalResult {
  let { stats, arrivalClock, shuttleTurnedBack } = input;
  const observed = input.observedStats;
  arrivalClock += input.dt;
  if (arrivalClock < 75) {
    return { stats, arrivalClock, shuttleTurnedBack };
  }
  arrivalClock = 0;
  if (observed.morale >= 55 && observed.population < observed.maxPopulation) {
    shuttleTurnedBack = false;
    stats = {
      ...stats,
      population: Math.min(stats.maxPopulation, stats.population + 1),
      shuttleArrivalSeq: (stats.shuttleArrivalSeq ?? 0) + 1,
    };
    input.log('success', 'Shuttle Arrival', 'A colonist joined the outpost. Food, water, and air use rose with them.');
  } else if (observed.morale >= 55 && observed.population >= observed.maxPopulation && !shuttleTurnedBack) {
    shuttleTurnedBack = true;
    input.log('warning', 'Shuttle Turned Back', 'A colonist was ready to land, but every bunk is full.');
  }
  return { stats, arrivalClock, shuttleTurnedBack };
}

const CASUALTY_AFTER: Record<'air' | 'water' | 'food' | 'power', number> = {
  air: 20,
  water: 35,
  food: 45,
  power: 30,
};

export function stepCasualty(
  clocks: CasualtyClocks,
  dt: number,
  empty: { air: boolean; water: boolean; food: boolean; power: boolean },
  population: number
): 'air' | 'water' | 'food' | 'power' | null {
  (['air', 'water', 'food', 'power'] as const).forEach((key) => {
    clocks[key] = empty[key] ? clocks[key] + dt : 0;
  });
  if (clocks.lock > 0) clocks.lock = Math.max(0, clocks.lock - dt);
  if (population <= 0 || clocks.lock > 0) return null;
  for (const cause of ['air', 'power', 'water', 'food'] as const) {
    if (clocks[cause] >= CASUALTY_AFTER[cause]) {
      clocks[cause] = 0;
      clocks.lock = 15;
      return cause;
    }
  }
  return null;
}

export interface CasualtyInput {
  clocks: CasualtyClocks;
  dt: number;
  /** Pre-tick stats, exactly the closure values the browser used. */
  observedStats: ColonyStats;
  /** Working stats after this tick's economy update. */
  stats: ColonyStats;
  modulesAtTickStart: ColonyModule[];
  workingModules: ColonyModule[];
  log: SimLog;
  sound: SimSoundCue;
}

export interface CasualtyResult {
  cause: 'air' | 'water' | 'food' | 'power' | null;
  populationDelta: number;
  modules: ColonyModule[];
}

/**
 * Detects and logs a casualty. The population decrement is returned rather
 * than applied, because the browser's queued stats update landed after the
 * economy update in the same tick.
 */
export function stepPopulationCasualty(input: CasualtyInput): CasualtyResult {
  let workingModules = input.workingModules;
  const cause = stepCasualty(
    input.clocks,
    input.dt,
    {
      air: input.observedStats.oxygen <= 0,
      water: input.observedStats.water <= 0,
      food: input.observedStats.food <= 0,
      power: input.observedStats.powerStored <= 0 && input.observedStats.powerNet < 0,
    },
    input.observedStats.population
  );
  if (!cause) return { cause: null, populationDelta: 0, modules: workingModules };

  const remaining = Math.max(0, input.observedStats.population - 1);
  let busiest: ColonyModule | null = null;
  for (const mod of input.modulesAtTickStart) {
    if ((mod.assignedColonists || 0) <= 0) continue;
    if (!busiest || (mod.assignedColonists || 0) > (busiest.assignedColonists || 0)) busiest = mod;
  }
  if (busiest) {
    const id = busiest.id;
    const nextAssigned = Math.max(0, (busiest.assignedColonists || 0) - 1);
    workingModules = workingModules.map((mod) => (mod.id === id ? { ...mod, assignedColonists: nextAssigned } : mod));
  }
  input.sound('playAlarm');
  const reason =
    cause === 'air'
      ? 'suffocated'
      : cause === 'water'
        ? 'died of thirst'
        : cause === 'food'
          ? 'starved'
          : 'died in the blackout';
  input.log(
    'danger',
    'Colonist Lost',
    remaining > 0
      ? `A colonist ${reason}. ${remaining} remain.`
      : `A colonist ${reason}. The outpost is empty. An Earth crew shipment is the only way back.`
  );
  return { cause, populationDelta: -1, modules: workingModules };
}

export interface WorkerInput {
  workers: ColonistWorker[];
  modulesAtTickStart: ColonyModule[];
  weatherType: string;
  population: number;
  dt: number;
  hasTech: (techId: string) => boolean;
}

/** Authoritative colonist EVA / repair worker tick, lifted from src/App.tsx. */
export function stepWorkers(input: WorkerInput): ColonistWorker[] {
  const { modules, weatherType, dt, hasTech } = {
    modules: input.modulesAtTickStart,
    weatherType: input.weatherType,
    dt: input.dt,
    hasTech: input.hasTech,
  };

  let updatedWorkers = input.workers.map((w) => {
    const updated = { ...w };
    if (updated.taskModuleId) {
      const target = modules.find((m) => m.id === updated.taskModuleId);
      const progress = target?.repairProgress ?? 0;
      const jobOpen = !!target && progress > 0 && progress < 100;
      if (!jobOpen || !target) {
        updated.taskModuleId = null;
        updated.state = 'idle';
        updated.timer = 4;
        updated.waypoints = [];
        updated.targetX = null;
        updated.targetY = null;
      } else if (updated.state === 'repairing') {
        const cx = (target.x + target.width / 2) * TILE_SIZE;
        const cy = (target.y + target.height / 2) * TILE_SIZE;
        updated.angle = Math.atan2(cy - updated.y, cx - updated.x);
      } else {
        if (!updated.waypoints || updated.waypoints.length === 0) {
          const apron = findDockingApron(target, updated.x, updated.y, modules, 18, []);
          updated.targetX = apron.x;
          updated.targetY = apron.y;
          updated.waypoints = findNavigationPath(updated.x, updated.y, apron.x, apron.y, modules, []);
          updated.state = 'walking';
        }
        const currentGoal =
          updated.waypoints && updated.waypoints.length > 0
            ? updated.waypoints[0]
            : { x: updated.targetX || updated.x, y: updated.targetY || updated.y };
        const dist = Math.hypot(currentGoal.x - updated.x, currentGoal.y - updated.y);
        const left = target.x * TILE_SIZE;
        const top = target.y * TILE_SIZE;
        const right = left + target.width * TILE_SIZE;
        const bottom = top + target.height * TILE_SIZE;
        const atBuilding =
          updated.x >= left - 26 &&
          updated.x <= right + 26 &&
          updated.y >= top - 26 &&
          updated.y <= bottom + 26;
        if (atBuilding || (dist < 20 && (!updated.waypoints || updated.waypoints.length <= 1))) {
          updated.state = 'repairing';
          updated.waypoints = [];
          updated.x = atBuilding ? updated.x : currentGoal.x;
          updated.y = atBuilding ? updated.y : currentGoal.y;
        } else if (dist < 20) {
          updated.waypoints = updated.waypoints.slice(1);
        } else {
          const angle = Math.atan2(currentGoal.y - updated.y, currentGoal.x - updated.x);
          const angleDiff = angle - updated.angle;
          updated.angle += Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff)) * 5 * dt;
          const speed =
            32 *
            (weatherType === 'dust_storm' && !hasTech('storm_hardening')
              ? 0.6
              : weatherType === 'dust_veil'
                ? 0.85
                : weatherType === 'seismic_tremor'
                  ? 0.7
                  : weatherType === 'solar_flare'
                    ? 0.9
                    : 1);
          updated.x += Math.cos(updated.angle) * speed * dt;
          updated.y += Math.sin(updated.angle) * speed * dt;
        }
      }
    } else if (updated.state === 'idle') {
      updated.timer -= dt;
      if (updated.timer <= 0) {
        // Pick a random building to walk to
        if (modules.length > 0) {
          const targetMod = modules[Math.floor(observeRandom('App.rand.20', 'App') * modules.length)];
          // Target a valid point right outside the building doors
          const apron = findDockingApron(targetMod, updated.x, updated.y, modules, 18, []);
          updated.targetX = apron.x;
          updated.targetY = apron.y;
          updated.waypoints = findNavigationPath(updated.x, updated.y, apron.x, apron.y, modules, []);
          updated.state = 'walking';
        } else {
          updated.timer = 5;
        }
      }
    } else if (updated.state === 'walking') {
      const currentGoal =
        updated.waypoints && updated.waypoints.length > 0
          ? updated.waypoints[0]
          : { x: updated.targetX || updated.x, y: updated.targetY || updated.y };

      const dist = Math.hypot(currentGoal.x - updated.x, currentGoal.y - updated.y);
      if (dist < 4) {
        if (updated.waypoints && updated.waypoints.length > 1) {
          updated.waypoints = updated.waypoints.slice(1);
        } else {
          updated.state = 'idle';
          updated.timer = observeRandom('App.rand.21', 'App') * 10 + 5; // Idle 5-15s
          updated.waypoints = [];
        }
      } else {
        // Move towards goal
        const angle = Math.atan2(currentGoal.y - updated.y, currentGoal.x - updated.x);
        // Workers steer smoothly
        const angleDiff = angle - updated.angle;
        const normalizedDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
        updated.angle += normalizedDiff * 5 * dt;

        const speed = (updated.transport === 'rover' ? 38 : 14) * (
          weatherType === 'dust_storm' && !hasTech('storm_hardening') ? 0.6
            : weatherType === 'dust_veil' ? 0.85
              : weatherType === 'seismic_tremor' ? 0.7
                : weatherType === 'solar_flare' ? 0.9
                  : 1
        );
        updated.x += Math.cos(updated.angle) * speed * dt;
        updated.y += Math.sin(updated.angle) * speed * dt;
      }
    }
    return updated;
  });

  // Spawn logic (max 1 worker per 2 population, up to 25)
  const pop = input.population || 8;
  const maxWorkers = Math.min(25, Math.max(0, Math.floor(pop / 2)));
  if (updatedWorkers.length < maxWorkers && observeRandom('App.rand.22', 'App') < 0.2 * dt && modules.length > 0) {
    const spawnMod = modules[Math.floor(observeRandom('App.rand.23', 'App') * modules.length)];
    const spawnX = spawnMod.x * 48 + 24;
    const spawnY = spawnMod.y * 48 + 24;
    updatedWorkers.push({
      id: `worker_${observeClock('App.clock.3', 'App')}_${observeRandom('App.rand.24', 'App')}`,
      x: spawnX + (observeRandom('App.rand.25', 'App') * 20 - 10),
      y: spawnY + (observeRandom('App.rand.26', 'App') * 20 - 10),
      targetX: null,
      targetY: null,
      waypoints: [],
      angle: observeRandom('App.rand.27', 'App') * Math.PI * 2,
      state: 'idle',
      timer: observeRandom('App.rand.28', 'App') * 5 + 2,
      transport: observeRandom('App.rand.29', 'App') > 0.5 ? 'rover' : 'walking',
    });
  }

  // Despawn logic (if population drops)
  if (updatedWorkers.length > maxWorkers) {
    const busy = updatedWorkers.filter((w) => w.taskModuleId);
    const rest = updatedWorkers.filter((w) => !w.taskModuleId);
    updatedWorkers = [...busy, ...rest].slice(0, Math.max(maxWorkers, busy.length));
  }

  return updatedWorkers;
}
