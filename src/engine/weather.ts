import { ColonyModule, RandomEvent, WeatherCondition, WeatherType } from '../types/colony';
import { MODULE_BLUEPRINTS } from '../utils/constants';
import { observeRandom } from '../lab/observability';
import { SimLog, SimSoundCue } from './simulation';

/**
 * Authoritative weather, hazard and random-event simulation moved verbatim
 * out of src/App.tsx. Random consumption order is unchanged.
 */

export function cycledWeather(type: WeatherType): WeatherCondition {
  if (type === 'dust_veil') {
    return {
      type,
      name: 'Atmospheric Dust Veil',
      description: 'Moderate airborne particulate reducing solar output.',
      duration: 60,
      maxDuration: 90,
      severity: 0.35,
    };
  }
  if (type === 'dust_storm') {
    return {
      type,
      name: 'Severe Dust Storm',
      description: 'Dangerous winds and heavy sand. Harvesters slowed, solar penalized.',
      duration: 50,
      maxDuration: 90,
      severity: 0.85,
    };
  }
  if (type === 'seismic_tremor') {
    return {
      type,
      name: 'Seismic Dune Tremor',
      description: 'Ground tremors uncovering underground spice geysers.',
      duration: 35,
      maxDuration: 35,
      severity: 0.65,
    };
  }
  if (type === 'solar_flare') {
    return {
      type,
      name: 'Coronal Solar Flare',
      description: 'Intense cosmic rays and ion plasma auroras. Solar output +120%, communications interference.',
      duration: 45,
      maxDuration: 45,
      severity: 0.9,
    };
  }
  return {
    type: 'clear',
    name: 'Clear Martian Skies',
    description: 'Optimal visibility and solar radiation.',
    duration: 120,
    maxDuration: 120,
    severity: 0,
  };
}

export type HazardReason = 'tremor' | 'storm' | 'meteor';

/**
 * Applies structural damage from a hazard to the working module list.
 * The target is chosen from the tick-start module snapshot, exactly as the
 * browser closure did; the damage is applied to the current module list.
 */
export function applyHazardScar(
  workingModules: ColonyModule[],
  snapshotModules: ColonyModule[],
  reason: HazardReason,
  hasTech: (id: string) => boolean,
  log: SimLog,
  sound: SimSoundCue
): ColonyModule[] {
  const pool = snapshotModules.filter((m) => m.constructed && m.type !== 'command' && m.health > 0);
  const exposed = reason === 'storm'
    ? pool.filter((m) => m.type === 'solar' || m.type === 'vaporator' || m.type === 'greenhouse' || m.type === 'oxygenator' || m.type === 'launchpad')
    : pool;
  const list = exposed.length > 0 ? exposed : pool;
  if (list.length === 0) return workingModules;
  const target = list[Math.floor(observeRandom('App.rand.9', 'App') * list.length)];
  const hardened = reason === 'storm' && hasTech('storm_hardening');
  const raw = reason === 'meteor' ? 24 + observeRandom('App.rand.10', 'App') * 16 : reason === 'tremor' ? 10 + observeRandom('App.rand.11', 'App') * 8 : 5 + observeRandom('App.rand.12', 'App') * 4;
  const amount = Math.max(1, Math.round(raw * (hardened ? 0.35 : 1)));
  const nextHealth = Math.max(0, target.health - amount);
  const offline = nextHealth <= 0;
  const next = workingModules.map((m) => (
    m.id === target.id ? { ...m, health: nextHealth, isActive: offline ? false : m.isActive } : m
  ));
  const name = MODULE_BLUEPRINTS[target.type]?.name ?? 'Module';
  if (offline) {
    sound('playAlarm');
    log('danger', 'Structure Offline', `${name} is too damaged to operate. Repair it to bring it back online.`);
  } else if (reason === 'meteor') {
    log('danger', 'Meteor Impact', `${name} lost ${amount} integrity in the strike.`);
  } else if (reason === 'tremor') {
    log('warning', 'Seismic Damage', `${name} lost ${amount} integrity in the tremor.`);
  } else {
    log('warning', 'Dust Abrasion', `Blowing sand scoured ${name} (${amount} integrity).`);
  }
  return next;
}

/** Weather countdown and next-weather roll. Returns the new condition and any new spice vein. */
export function stepWeather(
  prevWeather: WeatherCondition,
  dt: number,
  log: SimLog,
  sound: SimSoundCue,
  spawnPatch: () => void
): WeatherCondition {
  const nextDur = prevWeather.duration - dt;
  if (nextDur <= 0) {
    const roll = observeRandom('App.rand.13', 'App');
    if (roll < 0.45) {
      return {
        type: 'clear',
        name: 'Clear Martian Skies',
        description: 'Clear conditions across the sector.',
        duration: observeRandom('App.rand.14', 'App') * 90 + 90,
        maxDuration: 180,
        severity: 0,
      };
    } else if (roll < 0.65) {
      return {
        type: 'dust_veil',
        name: 'Atmospheric Dust Veil',
        description: 'Moderate airborne particulate reducing solar output.',
        duration: observeRandom('App.rand.15', 'App') * 45 + 40,
        maxDuration: 90,
        severity: 0.35,
      };
    } else if (roll < 0.82) {
      sound('playAlarm');
      log('danger', 'Dust Storm Alert', 'Severe Martian dust storm detected! Solar output drops, vaporators clog, and exposed buildings scour.');
      return {
        type: 'dust_storm',
        name: 'Severe Dust Storm',
        description: 'Dangerous winds and heavy sand. Harvesters slowed, solar penalized.',
        duration: observeRandom('App.rand.16', 'App') * 50 + 40,
        maxDuration: 90,
        severity: 0.85,
      };
    } else if (roll < 0.92) {
      sound('playAlarm');
      log('warning', 'Seismic Tremor', 'Subterranean seismic activity detected! New spice vein geyser erupted.');
      spawnPatch();
      return {
        type: 'seismic_tremor',
        name: 'Seismic Dune Tremor',
        description: 'Ground tremors uncovering underground spice geysers.',
        duration: 35,
        maxDuration: 35,
        severity: 0.65,
      };
    } else {
      sound('playAlarm');
      log('warning', 'Solar Flare', 'Coronal mass ejection! Radiation spikes, research links drop, and solar output surges.');
      return {
        type: 'solar_flare',
        name: 'Coronal Solar Flare',
        description: 'Intense cosmic rays and ion plasma auroras. Solar output +120%, communications interference.',
        duration: 45,
        maxDuration: 45,
        severity: 0.9,
      };
    }
  }
  return { ...prevWeather, duration: nextDur };
}

/** Random-event countdown, 0.1% trigger roll and event selection. */
export function stepRandomEvent(
  prevEvent: RandomEvent | null,
  dt: number,
  log: SimLog,
  scarBuilding: (reason: HazardReason) => void
): RandomEvent | null {
  if (prevEvent) {
    const nextDur = prevEvent.duration - dt;
    if (nextDur <= 0) {
      log('info', 'Event Concluded', `${prevEvent.name} has ended.`);
      return null;
    }
    return { ...prevEvent, duration: nextDur };
  }

  // 0.1% chance per tick to trigger an event
  if (observeRandom('App.rand.17', 'App') < 0.001) {
    const roll = observeRandom('App.rand.18', 'App');
    let newEvent: RandomEvent;
    if (roll < 0.33) {
      newEvent = {
        type: 'sandstorm_recovery',
        name: 'Sandstorm Recovery',
        description: 'Surface cleanup crews finding leftover spice deposits.',
        duration: 60,
        maxDuration: 60,
        effectMultiplier: 1.5, // +50% spice income
      };
      log('success', 'Sandstorm Recovery', 'Cleanup crews found new spice deposits!');
    } else if (roll < 0.66) {
      newEvent = {
        type: 'tech_breakthrough',
        name: 'Tech Breakthrough',
        description: 'Engineering team optimized power grids.',
        duration: 120,
        maxDuration: 120,
        effectMultiplier: 0.5, // -50% power consumption
      };
      log('success', 'Tech Breakthrough', 'Engineers optimized power grid usage!');
    } else {
      newEvent = {
        type: 'meteor_strike',
        name: 'Meteor Strike',
        description: 'Impact damaged infrastructure efficiency.',
        duration: 40,
        maxDuration: 40,
        effectMultiplier: 0.8, // -20% overall efficiency
      };
      log('danger', 'Meteor Strike!', 'A meteor hit the outpost. Output is down and a building took structural damage.');
      scarBuilding('meteor');
    }
    return newEvent;
  }
  return null;
}
