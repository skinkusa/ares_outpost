import {
  ColonyModule,
  ColonyStats,
  RandomEvent,
  ResourceHistoryPoint,
  WeatherCondition,
} from '../types/colony';
import { MODULE_BLUEPRINTS, crewRequired } from '../utils/constants';
import { MoraleWarningCooldown, ProlongedLowTracker } from './state';
import { SimLog, SimSoundCue } from './simulation';

export interface StaffableSet {
  has: (type: string) => boolean;
}

export interface EconomyInput {
  prevStats: ColonyStats;
  modules: ColonyModule[];
  weather: WeatherCondition;
  randomEvent: RandomEvent | null;
  hasTech: (techId: string) => boolean;
  dt: number;
  cooldowns: MoraleWarningCooldown;
  prolongedLow: ProlongedLowTracker;
  lastRecordedGameMinute: number;
  resourceHistory: ResourceHistoryPoint[];
  staffable: StaffableSet;
  log: SimLog;
  sound: SimSoundCue;
}

export interface EconomyResult {
  stats: ColonyStats;
  resourceHistory: ResourceHistoryPoint[];
  lastRecordedGameMinute: number;
}

/**
 * Authoritative Sol clock, power, oxygen, water, food, ore, alloy, spice,
 * morale, radiation and colonist-health tick, lifted verbatim from the
 * src/App.tsx setStats callback. Arithmetic, clamping order and log points
 * are unchanged.
 */
export function stepColonyEconomy(input: EconomyInput): EconomyResult {
  const {
    prevStats,
    modules,
    weather,
    randomEvent,
    hasTech,
    dt,
    cooldowns: cd,
    prolongedLow: tracker,
    resourceHistory,
    staffable,
    log,
    sound,
  } = input;

  // 1. Advance Sol Clock & Time of Day
  let newTime = prevStats.timeOfDay + prevStats.dayCycleSpeed * dt;
  let newSol = prevStats.sol;
  if (newTime >= 1) {
    newTime = 0;
    newSol += 1;
    log('info', 'New Sol', `Dawn breaks over Mars. Sol ${newSol} begins.`);
  }

  // Calculate power generation based on sunlight
  // Sun peaks at noon (0.25). 0 at night (>0.5)
  let sunFactor = 0;
  if (newTime <= 0.5) {
    sunFactor = Math.sin((newTime / 0.5) * Math.PI);
  }
  const hasRadar = modules.some(m => m.type === 'radar' && m.isActive);
  if (weather.type === 'dust_storm') {
    sunFactor *= hasTech('storm_hardening') ? 0.6 : (hasRadar ? 0.4 : 0.25);
  } else if (weather.type === 'dust_veil') {
    sunFactor *= 0.75;
  } else if (weather.type === 'solar_flare') {
    sunFactor *= 2.2;
  }

  // Module rates calculation
  let powerProd = 0;
  let powerCons = 0;
  let o2Gen = 0;
  let waterGen = 0;
  let foodGen = 0;
  let techGen = 0;
  let spiceCap = 600;
  let oreCap = 500;
  let alloyCap = 400;
  let foodCap = 600;
  let waterCap = 800;
  let oreGen = 0;
  let oreConsRate = 0;
  let alloyGenRate = 0;
  let batteryCap = 0;
  let o2Upkeep = 0;
  let waterUpkeep = 0;
  let foodUpkeep = 0;
  let popCap = 0;
  let medBayCount = 0;
  let medBayEffectiveness = 0;

  modules.forEach((mod) => {
    if (!mod.isActive) return;
    const bp = MODULE_BLUEPRINTS[mod.type];
    if (!bp) return;
    const mult = 1 + (mod.level - 1) * 0.5;
    const integrity = mod.maxHealth > 0 ? Math.max(0, Math.min(1, mod.health / mod.maxHealth)) : 1;
    const wear = integrity >= 0.995 ? 1 : 0.5 + 0.5 * integrity;
    const rate = mult * wear;
    const crewNeed = Math.max(1, crewRequired(mod.type, mod.level));
    const crewHave = mod.assignedColonists || 0;
    const staffFactor = !staffable.has(mod.type) || crewHave >= crewNeed
      ? 1
      : 0.45 + 0.55 * (crewHave / crewNeed);
    const moraleFactor = prevStats.morale >= 40 ? 1 : 0.3 + 0.7 * (Math.max(0, prevStats.morale) / 40);
    const yieldRate = rate * staffFactor * moraleFactor;

    if (mod.type === 'medbay') {
      medBayCount++;
      medBayEffectiveness += mult * staffFactor;
    }

    if (bp.powerDelta > 0) {
      if (mod.type === 'solar') {
        const solarBonus = hasTech('solar_tracking') ? 1.35 : 1.0;
        powerProd += bp.powerDelta * rate * sunFactor * solarBonus;
      } else if (mod.type === 'rtg') {
        const rtgBonus = hasTech('nuclear_enrichment') ? 1.5 : 1.0;
        powerProd += bp.powerDelta * rate * rtgBonus;
      } else {
        powerProd += bp.powerDelta * rate;
      }
    } else {
      powerCons += Math.abs(bp.powerDelta * rate);
    }

    if (bp.batteryCapacity) batteryCap += bp.batteryCapacity * mult;
    if (bp.spiceCapacity) spiceCap += bp.spiceCapacity * mult;
    if (bp.oreCapacity) oreCap += bp.oreCapacity * mult;
    if (bp.alloyCapacity) alloyCap += bp.alloyCapacity * mult;
    if (bp.foodCapacity) foodCap += bp.foodCapacity * mult;
    if (bp.waterCapacity) waterCap += bp.waterCapacity * mult;
    if (bp.popCapacity) popCap += bp.popCapacity;

    if (bp.o2Delta > 0) {
      const daylight = mod.type === 'oxygenator' ? sunFactor : 1;
      o2Gen += bp.o2Delta * yieldRate * daylight;
    }
    else if (bp.o2Delta < 0) o2Upkeep += Math.abs(bp.o2Delta) * rate;
    if (bp.waterDelta > 0) {
      const waterBonus = hasTech('deep_well_drilling') ? 1.5 : 1.0;
      let intake = 1;
      if (mod.type === 'vaporator' && weather.type === 'dust_storm') {
        intake = hasTech('storm_hardening') ? 0.85 : 0.55;
      } else if (mod.type === 'vaporator' && weather.type === 'dust_veil') {
        intake = 0.82;
      }
      waterGen += bp.waterDelta * yieldRate * waterBonus * intake;
    } else if (bp.waterDelta < 0) {
      let waterUse = Math.abs(bp.waterDelta) * rate;
      if (mod.type === 'greenhouse' && hasTech('hydro_recycler')) waterUse *= 0.5;
      waterUpkeep += waterUse;
    }
    if (bp.foodDelta > 0) foodGen += bp.foodDelta * yieldRate;
    else if (bp.foodDelta < 0) foodUpkeep += Math.abs(bp.foodDelta) * rate;
    if (bp.techRate) techGen += bp.techRate * yieldRate;

    if (mod.type === 'refinery') {
      oreConsRate += 4 * yieldRate;
      alloyGenRate += 2 * yieldRate;
    }
  });

  if (weather.type === 'solar_flare') {
    techGen *= 0.35;
  }

  // Apply Random Event Effects
  if (randomEvent) {
    if (randomEvent.type === 'tech_breakthrough') {
      powerCons *= randomEvent.effectMultiplier;
    } else if (randomEvent.type === 'meteor_strike') {
      powerProd *= randomEvent.effectMultiplier;
      o2Gen *= randomEvent.effectMultiplier;
      waterGen *= randomEvent.effectMultiplier;
      foodGen *= randomEvent.effectMultiplier;
    }
  }

  // Life support consumption by colonists
  const o2Cons = prevStats.population * 1.5 + o2Upkeep;
  const waterCons = prevStats.population * 1.0 + waterUpkeep;
  const foodCons = prevStats.population * 0.8 + foodUpkeep;

  const netPower = powerProd - powerCons;
  let newPowerStored = prevStats.powerStored + netPower * dt;
  if (newPowerStored > batteryCap) newPowerStored = batteryCap;
  if (newPowerStored < 0) newPowerStored = 0;

  // Ore & Alloy processing
  const availableOreRate = prevStats.ore / dt + oreGen;
  const actualOreConsRate = Math.min(oreConsRate, availableOreRate);
  const actualAlloyGenRate = oreConsRate > 0 ? alloyGenRate * (actualOreConsRate / oreConsRate) : 0;

  const newOre = Math.min(oreCap, Math.max(0, prevStats.ore + (oreGen - actualOreConsRate) * dt));
  const newAlloy = Math.min(alloyCap, Math.max(0, prevStats.alloy + actualAlloyGenRate * dt));

  // Oxygen & Water & Food integration
  const newO2 = Math.min(prevStats.maxOxygen, Math.max(0, prevStats.oxygen + (o2Gen - o2Cons) * dt));
  const newWater = Math.min(waterCap, Math.max(0, prevStats.water + (waterGen - waterCons) * dt));
  const newFood = Math.min(foodCap, Math.max(0, prevStats.food + (foodGen - foodCons) * dt));
  const newTech = prevStats.techPoints + techGen * dt;

  // Decrement vital warning cooldowns
  cd.o2 = Math.max(0, cd.o2 - dt);
  cd.water = Math.max(0, cd.water - dt);
  cd.food = Math.max(0, cd.food - dt);
  cd.power = Math.max(0, cd.power - dt);
  cd.general = Math.max(0, cd.general - dt);
  cd.health = Math.max(0, cd.health - dt);
  cd.radiation = Math.max(0, cd.radiation - dt);

  // Dynamic Morale Calculation based on life support and amenities
  let targetMorale = 92;

  // O2 vital thresholds
  if (newO2 < 35) {
    targetMorale -= 55;
    if (cd.o2 <= 0) {
      cd.o2 = 18;
      sound('playAlarm');
      log('danger', 'O2 Asphyxiation Warning', `Atmospheric oxygen critical (${Math.round(newO2)}m³)! Colonists suffocating; morale collapsing.`);
    }
  } else if (newO2 < 80) {
    targetMorale -= 28;
    if (cd.o2 <= 0) {
      cd.o2 = 24;
      log('warning', 'O2 Depletion Warning', `Oxygen reserves low (${Math.round(newO2)}m³). MOXIE scrubbers struggling.`);
    }
  }

  // Water vital thresholds
  if (newWater < 30) {
    targetMorale -= 45;
    if (cd.water <= 0) {
      cd.water = 18;
      sound('playAlarm');
      log('danger', 'Severe Dehydration', `Water supplies critical (${Math.round(newWater)}L)! Immediate medical emergency.`);
    }
  } else if (newWater < 70) {
    targetMorale -= 24;
    if (cd.water <= 0) {
      cd.water = 24;
      log('warning', 'Water Rationing', `Potable water dipping below quota (${Math.round(newWater)}L). Crew rationing ordered.`);
    }
  }

  // Food vital thresholds
  if (newFood < 25) {
    targetMorale -= 40;
    if (cd.food <= 0) {
      cd.food = 18;
      sound('playAlarm');
      log('danger', 'Starvation Warning', `Food stores empty (${Math.round(newFood)} rations)! Malnutrition outbreak spreading.`);
    }
  } else if (newFood < 60) {
    targetMorale -= 22;
    if (cd.food <= 0) {
      cd.food = 24;
      log('warning', 'Ration Shortage', `Food supplies depleted (${Math.round(newFood)} rations). Hydroponic production needed.`);
    }
  }

  // Power blackout penalty
  if (newPowerStored <= 0 && netPower < 0) {
    targetMorale -= 32;
    if (cd.power <= 0) {
      cd.power = 20;
      sound('playAlarm');
      log('danger', 'Grid Blackout', 'Total battery depletion! Domes plunged into unheated darkness.');
    }
  }

  // Overcrowding penalty
  if (popCap > 0 && prevStats.population > popCap) {
    targetMorale -= 15;
  }

  if (weather.type === 'dust_veil') targetMorale -= 8;
  else if (weather.type === 'dust_storm') targetMorale -= hasTech('storm_hardening') ? 8 : 20;
  else if (weather.type === 'seismic_tremor') targetMorale -= 16;
  else if (weather.type === 'solar_flare') targetMorale -= 14;
  if (randomEvent?.type === 'meteor_strike') targetMorale -= 12;

  // Smoothly interpolate morale towards target
  targetMorale = Math.max(0, Math.min(100, targetMorale));
  const moraleDelta = (targetMorale - prevStats.morale) * (0.06 * dt);
  const newMorale = Math.max(0, Math.min(100, prevStats.morale + moraleDelta));

  // Periodic Morale Tier Crossing Alerts
  if (newMorale < 38 && prevStats.morale >= 38 && cd.general <= 0) {
    cd.general = 25;
    sound('playAlarm');
    log('danger', 'Morale Crisis', `Colony morale fell to ${Math.round(newMorale)}. Useful output is falling with it.`);
  } else if (newMorale > 80 && prevStats.morale <= 80 && cd.general <= 0) {
    cd.general = 25;
    log('success', 'Morale Restored', `Life support stabilized. Colonists report optimal morale (${Math.round(newMorale)}%).`);
  }

  // =====================================================================
  // ENVIRONMENTAL RADIATION & EFFECTIVE DOSE DYNAMICS
  // =====================================================================
  // Baseline background cosmic radiation on Martian surface: ~1.25 mSv/h
  let baseRadiation = 1.25;
  if (newTime <= 0.5) {
    // Solar cosmic ray flux and solar energetic particles increase with sun elevation
    baseRadiation += sunFactor * 0.75;
  }
  if (weather.type === 'solar_flare') {
    // Severe coronal mass ejection ion storm! Spikes radiation significantly
    baseRadiation += 7.5;
  } else if (weather.type === 'dust_storm') {
    // Dense dust clouds absorb cosmic ultraviolet rays slightly
    baseRadiation -= 0.35;
  } else if (weather.type === 'dust_veil') {
    baseRadiation -= 0.18;
  } else if (weather.type === 'seismic_tremor') {
    baseRadiation += 0.22; // Subterranean radon venting
  }
  const currentEnvRadiation = Math.max(0.4, baseRadiation);

  // Grid blackout reduces Medical Bay bio-pod effectiveness to emergency battery reserve
  const effectiveMedBayPowerMult = (newPowerStored <= 0 && netPower < 0) ? 0.25 : 1.0;
  const operationalMedBayEffectiveness = medBayEffectiveness * effectiveMedBayPowerMult;

  // Absorbed radiation dose for sheltered colonists
  const shelterFactor = popCap >= prevStats.population ? 0.6 : 0.85;
  const techShield = hasTech('storm_hardening') ? 0.75 : 1.0;
  // Medical Bay actively purges cellular radiation toxins & provides radioprotection
  const medBayDecontamination = 1 / (1 + operationalMedBayEffectiveness * 0.85);

  const currentEffectiveDose = Math.max(
    0.05,
    currentEnvRadiation * shelterFactor * techShield * medBayDecontamination
  );

  // =====================================================================
  // COLONIST HEALTH DYNAMICS (Fluctuates on Morale, Radiation & Med Bay)
  // =====================================================================
  // 1. Morale Influence on Health:
  // High morale promotes physiological wellness, rest, and preventative hygiene.
  // Low morale leads to chronic stress, exhaustion, and physical neglect.
  let moraleHealthRate = 0;
  if (newMorale >= 85) {
    moraleHealthRate = 0.32; // Peak wellness (+0.32%/s)
  } else if (newMorale >= 70) {
    moraleHealthRate = 0.16; // Mild recovery (+0.16%/s)
  } else if (newMorale >= 50) {
    moraleHealthRate = -0.05; // Equilibrium drift
  } else if (newMorale >= 35) {
    moraleHealthRate = -0.35; // Chronic stress fatigue (-0.35%/s)
  } else {
    moraleHealthRate = -0.85; // Severe psychological collapse (-0.85%/s)
  }

  // 2. Radiation Health Degradation:
  // Safe absorbed threshold is ~0.70 mSv/h. Dosages above cause cellular damage.
  let radiationDamageRate = 0;
  if (currentEffectiveDose > 0.70) {
    radiationDamageRate = -(currentEffectiveDose - 0.70) * 0.45;
  }

  // 3. Acute Life Support Deprivation Damage:
  let vitalDeprivationRate = 0;
  if (newO2 < 35) vitalDeprivationRate -= 1.5;
  if (newWater < 30) vitalDeprivationRate -= 1.2;
  if (newFood < 25) vitalDeprivationRate -= 1.0;

  // 4. Medical Bay Recovery Boost & Long-Term Degradation Reduction:
  // Active Medical Bay boosts recovery with bio-stasis trauma pods
  const medBayHealingBoost = operationalMedBayEffectiveness * 1.2; // +1.2%/s per level

  // Medical Bay reduces long-term physical degradation from all negative stressors:
  // Each effective Medical Bay cuts degradation significantly (halves or quarters rate)
  const degradationMitigation = 1 / (1 + operationalMedBayEffectiveness * 1.05);

  const totalDegradation =
    (Math.min(0, moraleHealthRate) + radiationDamageRate + vitalDeprivationRate) *
    degradationMitigation;
  const totalRecovery = Math.max(0, moraleHealthRate) + medBayHealingBoost;

  const netHealthDeltaRate = totalRecovery + totalDegradation;
  const prevHealth = prevStats.colonistHealth ?? 94;
  const newHealth = Math.max(5, Math.min(100, prevHealth + netHealthDeltaRate * dt));

  // Periodic Colonist Health Alerts
  if (newHealth < 35 && prevHealth >= 35 && cd.health <= 0) {
    cd.health = 25;
    sound('playAlarm');
    log(
      'danger',
      'COLONIST HEALTH CRISIS',
      `Colonist health dropped to ${Math.round(newHealth)}%! Crew suffering acute radiation sickness and physiological breakdown. Construct Medical Bay immediately!`,
      'CRITICAL'
    );
  } else if (newHealth < 60 && prevHealth >= 60 && cd.health <= 0) {
    cd.health = 30;
    log(
      'warning',
      'Colonist Health Compromised',
      `Crew vitality degraded to ${Math.round(newHealth)}% under radiation exposure (${currentEffectiveDose.toFixed(1)} mSv/h) and morale strain.`
    );
  } else if (newHealth >= 90 && prevHealth < 90 && cd.health <= 0) {
    cd.health = 30;
    log(
      'success',
      'Colonist Health Restored',
      `Crew vitality restored to optimal levels (${Math.round(newHealth)}%). Medical bay bio-stasis and high morale stabilized vital signs.`
    );
  }

  // Solar radiation alert if unmitigated
  if (currentEnvRadiation > 5.5 && cd.radiation <= 0) {
    cd.radiation = 45;
    if (medBayCount === 0) {
      log(
        'danger',
        'Severe Radiation Warning',
        `Coronal ion storm detected (${currentEnvRadiation.toFixed(1)} mSv/h)! Unshielded colonists suffering cellular damage. Medical Bay treatment required.`,
        'HIGH'
      );
    }
  }

  // =====================================================================
  // PROLONGED RESOURCE DEPRIVATION CHECK (> 5 MINUTES / 300s GAME TIME)
  // =====================================================================
  const FIVE_MINUTES = 300; // 300 seconds of accumulated game time

  // 1. Power prolonged low check (< 50 kW or grid battery blackout)
  const isPowerLow = newPowerStored < 50 || (netPower < 0 && newPowerStored <= 0);
  if (isPowerLow) {
    tracker.powerSec += dt;
    if (tracker.powerSec >= FIVE_MINUTES) {
      if (tracker.powerSec - tracker.powerLastUrgencyAlert >= 60) {
        tracker.powerLastUrgencyAlert = tracker.powerSec;
        sound('playAlarm');
        const mins = Math.floor(tracker.powerSec / 60);
        const secs = Math.floor(tracker.powerSec % 60);
        log(
          'urgency',
          'POWER GRID PROLONGED DEFICIT',
          `Colony power has lingered at critical levels for over ${mins}m ${secs}s! Emergency batteries exhausted; vital life support failing.`,
          'CRITICAL'
        );
      }
    }
  } else {
    if (tracker.powerSec >= FIVE_MINUTES) {
      log(
        'success',
        'Power Grid Restored',
        'Power reserves stabilized above safe levels after prolonged deficit crisis.'
      );
    }
    tracker.powerSec = 0;
    tracker.powerLastUrgencyAlert = 0;
  }

  // 2. Oxygen prolonged low check (< 80 m³)
  const isOxygenLow = newO2 < 80;
  if (isOxygenLow) {
    tracker.oxygenSec += dt;
    if (tracker.oxygenSec >= FIVE_MINUTES) {
      if (tracker.oxygenSec - tracker.oxygenLastUrgencyAlert >= 60) {
        tracker.oxygenLastUrgencyAlert = tracker.oxygenSec;
        sound('playAlarm');
        const mins = Math.floor(tracker.oxygenSec / 60);
        const secs = Math.floor(tracker.oxygenSec % 60);
        log(
          'urgency',
          'OXYGEN PROLONGED DEPLETION',
          `Atmospheric oxygen has remained critically low for over ${mins}m ${secs}s! Severe asphyxiation danger; life support overhaul needed.`,
          'CRITICAL'
        );
      }
    }
  } else {
    if (tracker.oxygenSec >= FIVE_MINUTES) {
      log(
        'success',
        'Oxygen Supply Restored',
        'Atmospheric oxygen levels normalized after sustained depletion crisis.'
      );
    }
    tracker.oxygenSec = 0;
    tracker.oxygenLastUrgencyAlert = 0;
  }

  // 3. Water prolonged low check (< 70 L)
  const isWaterLow = newWater < 70;
  if (isWaterLow) {
    tracker.waterSec += dt;
    if (tracker.waterSec >= FIVE_MINUTES) {
      if (tracker.waterSec - tracker.waterLastUrgencyAlert >= 60) {
        tracker.waterLastUrgencyAlert = tracker.waterSec;
        sound('playAlarm');
        const mins = Math.floor(tracker.waterSec / 60);
        const secs = Math.floor(tracker.waterSec % 60);
        log(
          'urgency',
          'WATER PROLONGED SHORTAGE',
          `Potable water reserves have remained below quota for over ${mins} minutes! Acute dehydration emergency across habitats.`,
          'HIGH'
        );
      }
    }
  } else {
    tracker.waterSec = 0;
    tracker.waterLastUrgencyAlert = 0;
  }

  // 4. Food prolonged low check (< 60 rations)
  const isFoodLow = newFood < 60;
  if (isFoodLow) {
    tracker.foodSec += dt;
    if (tracker.foodSec >= FIVE_MINUTES) {
      if (tracker.foodSec - tracker.foodLastUrgencyAlert >= 60) {
        tracker.foodLastUrgencyAlert = tracker.foodSec;
        sound('playAlarm');
        const mins = Math.floor(tracker.foodSec / 60);
        const secs = Math.floor(tracker.foodSec % 60);
        log(
          'urgency',
          'FOOD PROLONGED FAMINE',
          `Nutrient rations have remained depleted for over ${mins} minutes! Crew malnutrition spreading; hydroponic expansion required.`,
          'HIGH'
        );
      }
    }
  } else {
    tracker.foodSec = 0;
    tracker.foodLastUrgencyAlert = 0;
  }

  // 5. Telemetry Logging for ResourceMonitor (samples every game minute)
  const currentTotalMinutes = Math.floor((newSol - 1) * 1440 + newTime * 1440);
  let nextHistory = resourceHistory;
  let lastRecorded = input.lastRecordedGameMinute;
  if (currentTotalMinutes !== lastRecorded) {
    lastRecorded = currentTotalMinutes;
    const hours = Math.floor(newTime * 24);
    const mins = Math.floor((newTime * 24 * 60) % 60);
    const timeStr = `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;

    const newPt: ResourceHistoryPoint = {
      gameMinute: currentTotalMinutes,
      sol: newSol,
      timeOfDay: newTime,
      timeStr,
      minutesAgo: 0,
      power: Math.round(newPowerStored * 10) / 10,
      powerPct: Math.round((newPowerStored / Math.max(1, batteryCap)) * 1000) / 10,
      powerNet: Math.round(netPower * 10) / 10,
      powerProd: Math.round(powerProd * 10) / 10,
      powerCons: Math.round(powerCons * 10) / 10,
      powerCapacity: batteryCap,
      water: Math.round(newWater * 10) / 10,
      waterPct: Math.round((newWater / Math.max(1, waterCap)) * 1000) / 10,
      waterDelta: Math.round((waterGen - waterCons) * 10) / 10,
      maxWater: waterCap,
      oxygen: Math.round(newO2 * 10) / 10,
      oxygenPct: Math.round((newO2 / Math.max(1, prevStats.maxOxygen)) * 1000) / 10,
      oxygenDelta: Math.round((o2Gen - o2Cons) * 10) / 10,
      maxOxygen: prevStats.maxOxygen,
      food: Math.round(newFood * 10) / 10,
      foodPct: Math.round((newFood / Math.max(1, foodCap)) * 1000) / 10,
      foodDelta: Math.round((foodGen - foodCons) * 10) / 10,
      maxFood: foodCap,
      alloy: Math.round(newAlloy * 10) / 10,
      ore: Math.round(newOre * 10) / 10,
      spice: Math.round(prevStats.spice * 10) / 10,
      credits: Math.round(prevStats.credits * 10) / 10,
      morale: Math.round(newMorale * 10) / 10,
      health: Math.round(newHealth * 10) / 10,
    };

    const updated = nextHistory
      .map((pt) => ({
        ...pt,
        minutesAgo: pt.gameMinute - currentTotalMinutes,
      }))
      .filter((pt) => pt.gameMinute - currentTotalMinutes >= -50);
    nextHistory = [...updated, newPt];
  }

  // Auto Export Spice Logic
  const hasLaunchpad = modules.some((m) => m.type === 'launchpad' && m.isActive);
  let finalSpice = prevStats.spice;
  let finalCredits = prevStats.credits;
  let finalTotalEarned = prevStats.totalCreditsEarned;
  let launchedRocket = false;

  if (hasLaunchpad && prevStats.autoExportSpice) {
    const threshold = prevStats.autoExportThreshold || 100;
    if (finalSpice >= threshold && threshold > 0) {
      launchedRocket = true;
      // Sell exactly 'threshold' amount or all of it? Let's sell chunks of threshold.
      // Or just sell all of it if it hits the threshold.
      const amountToSell = Math.floor(finalSpice);
      const tariff = 1.0; // Launchpad means 1.0 tariff
      const mult = hasTech('spice_centrifuge') ? 1.4 : 1.0;
      const pricePerKg = 2.5 * mult * tariff;
      const revenue = Math.round(amountToSell * pricePerKg);

      finalSpice -= amountToSell;
      finalCredits += revenue;
      finalTotalEarned += revenue;

      log('spice', 'Auto-Export Complete', `Automated Shuttle launched ${amountToSell}kg Spice for +₡${revenue}!`);
      sound('playRocketLaunch');
    }
  }

  const stats: ColonyStats = {
    ...prevStats,
    spice: finalSpice,
    credits: finalCredits,
    totalCreditsEarned: finalTotalEarned,
    sol: newSol,
    timeOfDay: newTime,
    powerStored: newPowerStored,
    powerCapacity: batteryCap,
    currentPowerProd: powerProd,
    currentPowerCons: powerCons,
    powerNet: netPower,
    oxygen: newO2,
    currentO2Delta: o2Gen - o2Cons,
    water: newWater,
    maxWater: waterCap,
    currentWaterDelta: waterGen - waterCons,
    food: newFood,
    maxFood: foodCap,
    currentFoodDelta: foodGen - foodCons,
    techPoints: newTech,
    spiceCapacity: spiceCap,
    ore: newOre,
    maxOre: oreCap,
    alloy: newAlloy,
    maxAlloy: alloyCap,
    rocketLaunchSeq: (prevStats.rocketLaunchSeq ?? 0) + (launchedRocket ? 1 : 0),
    maxPopulation: popCap,
    morale: newMorale,
    colonistHealth: newHealth,
    radiationLevel: currentEnvRadiation,
    effectiveRadiationDose: currentEffectiveDose,
    medicalBayCount: medBayCount,
    healthRecoveryRate: netHealthDeltaRate,
  };

  return { stats, resourceHistory: nextHistory, lastRecordedGameMinute: lastRecorded };
}
