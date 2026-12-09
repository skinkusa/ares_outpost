import {
  ColonyModule,
  Harvester,
  OreDeposit,
  RandomEvent,
  SpicePatch,
  WeatherCondition,
} from '../types/colony';
import { TILE_SIZE, WORLD_HEIGHT, WORLD_WIDTH } from '../utils/constants';
import { findDockingApron, findNavigationPath, PowerLine, steerAndAvoidBuildings } from '../utils/navigation';
import { observeRandom } from '../lab/observability';
import { SimLog, SimSoundCue } from './simulation';

export interface HarvesterStepInput {
  harvesters: Harvester[];
  modulesAtTickStart: ColonyModule[];
  spicePatchesAtTickStart: SpicePatch[];
  workingSpicePatches: SpicePatch[];
  oreDeposits: OreDeposit[];
  weather: WeatherCondition;
  randomEvent: RandomEvent | null;
  powerLines: PowerLine[];
  dt: number;
  hasTech: (techId: string) => boolean;
  log: SimLog;
  sound: SimSoundCue;
}

export interface ResourceDeposit {
  isOre: boolean;
  delivered: number;
}

export interface HarvesterStepResult {
  harvesters: Harvester[];
  spicePatches: SpicePatch[];
  deposits: ResourceDeposit[];
}

/**
 * Authoritative harvester dispatch, movement, mining and deposit tick, lifted
 * verbatim from the src/App.tsx setHarvesters callback. Navigation, world
 * resource semantics and random consumption (App.rand.19) are unchanged.
 */
export function stepHarvesters(input: HarvesterStepInput): HarvesterStepResult {
  const {
    modulesAtTickStart: modules,
    spicePatchesAtTickStart: spicePatches,
    oreDeposits,
    weather,
    randomEvent,
    powerLines,
    dt,
    hasTech,
    log,
    sound,
  } = input;

  let workingPatches = input.workingSpicePatches;
  const deposits: ResourceDeposit[] = [];

  const harvesters = input.harvesters.map((h) => {
    const updated = { ...h };

    // Determine home depot/command position for return using exterior docking apron
    const isOre = h.miningTarget === 'ore';
    const depot = isOre
      ? (modules.find((m) => m.id === h.homeDepotId) || modules.find((m) => m.type === 'refinery') || modules[0])
      : (modules.find((m) => m.id === h.homeDepotId) || modules.find((m) => m.type === 'depot') || modules.find((m) => m.type === 'garage') || modules.find((m) => m.type === 'command') || modules[0]);
    const depotDock = depot
      ? findDockingApron(depot, h.x, h.y, modules, 28, powerLines, (h.targetX !== null && h.targetY !== null) ? { x: h.targetX, y: h.targetY } : null)
      : { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };
    const depotX = depotDock.x;
    const depotY = depotDock.y;

    // Vehicle collision radius
    const roverRadius = h.model === 'titan' ? 22 : h.model === 'heavy' ? 18 : 14;

    // Speed modifiers (dust storm slow, tech upgrades)
    let currentSpeed = h.speed * (hasTech('rover_turbo') ? 1.35 : 1.0);
    if (weather.type === 'dust_storm' && !hasTech('storm_hardening')) {
      const hasRadar = modules.some(m => m.type === 'radar' && m.isActive);
      currentSpeed *= hasRadar ? 0.85 : 0.65; // Radar gives early navigation warnings
    } else if (weather.type === 'dust_veil') {
      currentSpeed *= 0.9;
    } else if (weather.type === 'seismic_tremor') {
      currentSpeed *= 0.75;
    } else if (weather.type === 'solar_flare') {
      currentSpeed *= 0.85;
    }

    // Cargo capacity bonus from tech
    const effectiveMaxCargo = Math.round(
      h.maxCargo * (hasTech('titan_holds') ? 1.5 : 1.0)
    );

    // Sandstorm Recovery effect
    let currentHarvestRate = h.harvestRate * (randomEvent && randomEvent.type === 'sandstorm_recovery' ? randomEvent.effectMultiplier : 1.0);
    if (weather.type === 'dust_storm' && !hasTech('storm_hardening')) currentHarvestRate *= 0.7;
    else if (weather.type === 'dust_veil') currentHarvestRate *= 0.9;
    else if (weather.type === 'seismic_tremor') currentHarvestRate *= 0.8;
    else if (weather.type === 'solar_flare') currentHarvestRate *= 0.85;

    // State Machine
    if (h.autoHarvest) {
      // Check if cargo full
      if (updated.cargo >= effectiveMaxCargo && updated.state !== 'unloading' && updated.state !== 'returning_to_depot') {
        updated.state = 'returning_to_depot';
        updated.targetX = depotX;
        updated.targetY = depotY;
        updated.waypoints = findNavigationPath(updated.x, updated.y, depotX, depotY, modules, powerLines);
      }

      // IDLE: Seek closest spice patch with spice available
      if (updated.state === 'idle') {
        const availablePatches = isOre
          ? oreDeposits.filter(p => !p.depleted).map(p => ({ ...p, x: p.x * 48 + 24, y: p.y * 48 + 24, amount: 100 })) // adapter for ore to world coords
          : spicePatches.filter((p) => p.amount > 10);
        if (availablePatches.length > 0) {
          // Find nearest
          let nearest = availablePatches[0];
          let minD = Math.hypot(nearest.x - h.x, nearest.y - h.y);
          for (const p of availablePatches) {
            const d = Math.hypot(p.x - h.x, p.y - h.y);
            if (d < minD) {
              minD = d;
              nearest = p;
            }
          }
          updated.state = 'moving_to_spice';
          updated.targetSpiceId = nearest.id;
          updated.targetX = nearest.x;
          updated.targetY = nearest.y;
          updated.waypoints = findNavigationPath(updated.x, updated.y, nearest.x, nearest.y, modules, powerLines);
        }
      }

      // MOVING TO SPICE
      if (updated.state === 'moving_to_spice') {
        let targetSpice: { x: number, y: number } | undefined;
        if (isOre) {
          const ore = oreDeposits.find(d => d.id === updated.targetSpiceId && !d.depleted);
          if (ore) targetSpice = { ...ore, x: ore.x * 48 + 24, y: ore.y * 48 + 24 };
        } else {
          targetSpice = spicePatches.find((sp) => sp.id === updated.targetSpiceId && sp.amount > 0);
        }
        if (!targetSpice) {
          // Pick another or return
          updated.state = 'idle';
          updated.targetSpiceId = null;
          updated.waypoints = [];
        } else {
          const distToSpice = Math.hypot(targetSpice.x - h.x, targetSpice.y - h.y);
          if (distToSpice < 42) {
            updated.state = 'harvesting';
            updated.targetX = null;
            updated.targetY = null;
            updated.waypoints = [];
          } else {
            // Ensure waypoints are present
            if (
              !updated.waypoints ||
              updated.waypoints.length === 0 ||
              updated.targetX !== targetSpice.x ||
              updated.targetY !== targetSpice.y
            ) {
              updated.targetX = targetSpice.x;
              updated.targetY = targetSpice.y;
              updated.waypoints = findNavigationPath(
                updated.x,
                updated.y,
                targetSpice.x,
                targetSpice.y,
                modules,
                powerLines
              );
            }

            const currentGoal =
              updated.waypoints && updated.waypoints.length > 0
                ? updated.waypoints[0]
                : { x: targetSpice.x, y: targetSpice.y };

            if (
              Math.hypot(currentGoal.x - updated.x, currentGoal.y - updated.y) < 8 &&
              updated.waypoints &&
              updated.waypoints.length > 1
            ) {
              updated.waypoints = updated.waypoints.slice(1);
            }

            // Steer around buildings & power lines and resolve collisions
            const nextWaypoint =
              updated.waypoints && updated.waypoints.length > 0
                ? updated.waypoints[0]
                : { x: targetSpice.x, y: targetSpice.y };

            const { nextX, nextY, nextAngle } = steerAndAvoidBuildings(
              updated.x,
              updated.y,
              nextWaypoint.x,
              nextWaypoint.y,
              currentSpeed,
              updated.angle,
              dt,
              modules,
              roverRadius,
              powerLines
            );
            updated.x = nextX;
            updated.y = nextY;
            updated.angle = nextAngle;

            // Add tire track history
            if (
              updated.tireHistory.length === 0 ||
              Math.hypot(
                updated.x - updated.tireHistory[updated.tireHistory.length - 1].x,
                updated.y - updated.tireHistory[updated.tireHistory.length - 1].y
              ) > 15
            ) {
              updated.tireHistory = [
                ...updated.tireHistory.slice(-55),
                { x: updated.x, y: updated.y, alpha: 0.4 },
              ];
            }
          }
        }
      }

      // HARVESTING SPICE
      if (updated.state === 'harvesting') {
        let targetSpice: { id: string, amount: number } | undefined;
        if (isOre) {
          const ore = oreDeposits.find(d => d.id === updated.targetSpiceId);
          if (ore && !ore.depleted) targetSpice = { id: ore.id, amount: 100000 }; // Ore doesn't deplete by amount
        } else {
          targetSpice = spicePatches.find((sp) => sp.id === updated.targetSpiceId);
        }

        if (!targetSpice || targetSpice.amount <= 0) {
          // Spice patch dried up
          updated.state = 'idle';
          updated.targetSpiceId = null;
          updated.waypoints = [];
        } else {
          const minedAmount = Math.min(
            targetSpice.amount,
            Math.min(effectiveMaxCargo - updated.cargo, currentHarvestRate * dt)
          );
          updated.cargo += minedAmount;

          // Decrement from patch
          if (!isOre) {
            const minedId = targetSpice.id;
            workingPatches = workingPatches.map((p) =>
              p.id === minedId
                ? { ...p, amount: Math.max(0, p.amount - minedAmount) }
                : p
            );
          }

          // Play occasional pulse sound
          if (observeRandom('App.rand.19', 'App') < 0.2) {
            sound('playMiningPulse');
          }

          if (updated.cargo >= effectiveMaxCargo) {
            updated.state = 'returning_to_depot';
            updated.targetX = depotX;
            updated.targetY = depotY;
            updated.waypoints = findNavigationPath(updated.x, updated.y, depotX, depotY, modules, powerLines);
            log(
              'spice',
              'Cargo Full',
              `${updated.name} filled cargo (${Math.round(updated.cargo)}kg) - returning to base.`
            );
          }
        }
      }

      // RETURNING TO DEPOT
      if (updated.state === 'returning_to_depot') {
        const distToDepot = Math.hypot(depotX - h.x, depotY - h.y);
        if (distToDepot < 44) {
          updated.state = 'unloading';
          updated.unloadingTimer = 2.0; // 2 seconds unload animation
          updated.targetX = null;
          updated.targetY = null;
          updated.waypoints = [];
        } else {
          // Ensure waypoints are present
          if (
            !updated.waypoints ||
            updated.waypoints.length === 0 ||
            updated.targetX !== depotX ||
            updated.targetY !== depotY
          ) {
            updated.targetX = depotX;
            updated.targetY = depotY;
            updated.waypoints = findNavigationPath(updated.x, updated.y, depotX, depotY, modules, powerLines);
          }

          const currentGoal =
            updated.waypoints && updated.waypoints.length > 0
              ? updated.waypoints[0]
              : { x: depotX, y: depotY };

          if (
            Math.hypot(currentGoal.x - updated.x, currentGoal.y - updated.y) < 8 &&
            updated.waypoints &&
            updated.waypoints.length > 1
          ) {
            updated.waypoints = updated.waypoints.slice(1);
          }

          const nextWaypoint =
            updated.waypoints && updated.waypoints.length > 0
              ? updated.waypoints[0]
              : { x: depotX, y: depotY };

          const { nextX, nextY, nextAngle } = steerAndAvoidBuildings(
            updated.x,
            updated.y,
            nextWaypoint.x,
            nextWaypoint.y,
            currentSpeed,
            updated.angle,
            dt,
            modules,
            roverRadius,
            powerLines
          );
          updated.x = nextX;
          updated.y = nextY;
          updated.angle = nextAngle;

          // Add tire track history
          if (
            updated.tireHistory.length === 0 ||
            Math.hypot(
              updated.x - updated.tireHistory[updated.tireHistory.length - 1].x,
              updated.y - updated.tireHistory[updated.tireHistory.length - 1].y
            ) > 15
          ) {
            updated.tireHistory = [
              ...updated.tireHistory.slice(-55),
              { x: updated.x, y: updated.y, alpha: 0.4 },
            ];
          }
        }
      }

      // UNLOADING AT DEPOT
      if (updated.state === 'unloading') {
        updated.unloadingTimer -= dt;
        if (updated.unloadingTimer <= 0) {
          // Deposit spice/ore into colony stockpile!
          const delivered = updated.cargo;
          deposits.push({ isOre, delivered });

          sound('playSpiceDelivered');
          log(
            'success',
            isOre ? 'Ore Delivered' : 'Spice Delivered',
            `${updated.name} delivered ${Math.round(delivered)}kg ${isOre ? 'Raw Ore' : 'Spice'} to ${isOre ? 'Ore Refinery' : 'refinery'}.`
          );

          updated.totalSpiceDelivered += delivered;
          updated.cargo = 0;
          updated.state = 'idle'; // ready to seek next patch!
          updated.waypoints = [];
        }
      }
    } else {
      // Manual Navigation Orders for Rovers
      if (updated.targetX !== null && updated.targetY !== null) {
        const distToTarget = Math.hypot(updated.targetX - h.x, updated.targetY - h.y);
        if (distToTarget > 20) {
          if (!updated.waypoints || updated.waypoints.length === 0) {
            updated.waypoints = findNavigationPath(
              updated.x,
              updated.y,
              updated.targetX,
              updated.targetY,
              modules,
              powerLines
            );
          }

          const currentGoal =
            updated.waypoints && updated.waypoints.length > 0
              ? updated.waypoints[0]
              : { x: updated.targetX, y: updated.targetY };

          if (
            Math.hypot(currentGoal.x - updated.x, currentGoal.y - updated.y) < 8 &&
            updated.waypoints &&
            updated.waypoints.length > 1
          ) {
            updated.waypoints = updated.waypoints.slice(1);
          }

          const nextWaypoint =
            updated.waypoints && updated.waypoints.length > 0
              ? updated.waypoints[0]
              : { x: updated.targetX, y: updated.targetY };

          const { nextX, nextY, nextAngle } = steerAndAvoidBuildings(
            updated.x,
            updated.y,
            nextWaypoint.x,
            nextWaypoint.y,
            currentSpeed,
            updated.angle,
            dt,
            modules,
            roverRadius,
            powerLines
          );
          updated.x = nextX;
          updated.y = nextY;
          updated.angle = nextAngle;

          if (
            updated.tireHistory.length === 0 ||
            Math.hypot(
              updated.x - updated.tireHistory[updated.tireHistory.length - 1].x,
              updated.y - updated.tireHistory[updated.tireHistory.length - 1].y
            ) > 15
          ) {
            updated.tireHistory = [
              ...updated.tireHistory.slice(-55),
              { x: updated.x, y: updated.y, alpha: 0.4 },
            ];
          }
        } else {
          updated.targetX = null;
          updated.targetY = null;
          updated.waypoints = [];
          updated.state = 'idle';
        }
      }
    }

    return updated;
  });

  return { harvesters, spicePatches: workingPatches, deposits };
}
