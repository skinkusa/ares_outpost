import { observeClock, observeRandom } from './lab/observability';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isResearchCaptureEnabled, observeTransition } from './lab/observability';
import { applySellSpice, applyToggleModuleActive, calculateSellSpiceRevenue } from './engine/commands';
import { constructionDuration } from './engine/construction';
import { contractClock, contractHudLabel, contractOfferText, rollContract } from './engine/contracts';
import { applySimStateToSave, ColonySimClocks, ColonySimState, createSimClocks } from './engine/state';
import { stepAuthoritativeTick } from './engine/tick';
import { SimSound } from './engine/simulation';
import { assignRepairWorker, liveRepairSlots, repairJobs, STAFFABLE_BUILDINGS } from './engine/population';
import { cycledWeather } from './engine/weather';
import confetti from 'canvas-confetti';
import {
  ColonyEventLog,
  ColonistWorker,
  ColonyModule,
  ColonyStats,
  Harvester,
  HarvesterModel,
  ModuleType,
  ResourceHistoryPoint,
  SpicePatch,
  OreDeposit,
  TechNode,
  WeatherCondition,
  WeatherType,
  ContractBoard,
  EarthContract,
  RandomEvent,
  RandomEventType,
} from './types/colony';
import {
  GRID_SIZE,
  HARVESTER_SPECS,
  MODULE_BLUEPRINTS,
  crewRequired,
  earthImportCost,
  TECH_TREE,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './utils/constants';
import { generateMarsTerrain, spawnNewSpicePatch } from './utils/terrain';
import { clearColonySave, ColonySave, loadColony, mergeSavedTech, normalizeContractBoard, saveColony } from './utils/colonySave';
import { sound } from './utils/audio';
import {
  findDockingApron,
  findNavigationPath,
  getPowerLines,
  PowerLine,
  steerAndAvoidBuildings,
} from './utils/navigation';

import { MarsCanvas } from './components/MarsCanvas';
import { TopBar } from './components/TopBar';
import { BuildMenu } from './components/BuildMenu';
import { HarvesterManager } from './components/HarvesterManager';
import { ModuleDetailsModal } from './components/ModuleDetailsModal';
import { HarvesterDetailsModal } from './components/HarvesterDetailsModal';
import { TechTreeModal } from './components/TechTreeModal';
import { TradeRocketModal } from './components/TradeRocketModal';
import { TutorialModal } from './components/TutorialModal';
import { ColonyLog } from './components/ColonyLog';
import { ResourceMonitor } from './components/ResourceMonitor';
import { CustomAssetsModal } from './components/CustomAssetsModal';

const playCue = (cue: SimSound) => {
  if (cue === 'playBuild') sound.playBuild();
  else if (cue === 'playAlarm') sound.playAlarm();
  else if (cue === 'playMiningPulse') sound.playMiningPulse();
  else if (cue === 'playSpiceDelivered') sound.playSpiceDelivered();
  else if (cue === 'playRocketLaunch') sound.playRocketLaunch();
};

function generateInitialResourceHistory(initialStats: ColonyStats): ResourceHistoryPoint[] {
  const history: ResourceHistoryPoint[] = [];
  const currentTotalMinutes = (initialStats.sol - 1) * 1440 + Math.floor(initialStats.timeOfDay * 1440);

  // Pre-seed the prior 50 game minutes with realistic telemetry curves
  for (let offset = -50; offset <= 0; offset++) {
    const minute = Math.max(0, currentTotalMinutes + offset);
    const sol = Math.floor(minute / 1440) + 1;
    const minuteInSol = minute % 1440;
    const timeOfDay = minuteInSol / 1440;
    const hours = Math.floor(timeOfDay * 24);
    const mins = Math.floor((timeOfDay * 24 * 60) % 60);
    const timeStr = `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;

    const progress = (offset + 50) / 50; // 0 (50 mins ago) to 1 (now)
    const power = Math.max(
      100,
      Math.min(
        initialStats.powerCapacity,
        initialStats.powerStored - (1 - progress) * 50 + Math.sin(offset * 0.22) * 6
      )
    );
    const water = Math.max(
      80,
      Math.min(
        initialStats.maxWater,
        initialStats.water - (1 - progress) * 25 + Math.cos(offset * 0.18) * 5
      )
    );
    const oxygen = Math.max(
      90,
      Math.min(
        initialStats.maxOxygen,
        initialStats.oxygen - (1 - progress) * 35 + Math.sin(offset * 0.14) * 6
      )
    );

    history.push({
      gameMinute: minute,
      sol,
      timeOfDay,
      timeStr,
      minutesAgo: offset,
      power: Math.round(power * 10) / 10,
      powerPct: Math.round((power / Math.max(1, initialStats.powerCapacity)) * 1000) / 10,
      powerNet: initialStats.powerNet,
      powerProd: initialStats.currentPowerProd,
      powerCons: initialStats.currentPowerCons,
      powerCapacity: initialStats.powerCapacity,
      water: Math.round(water * 10) / 10,
      waterPct: Math.round((water / Math.max(1, initialStats.maxWater)) * 1000) / 10,
      waterDelta: initialStats.currentWaterDelta,
      maxWater: initialStats.maxWater,
      oxygen: Math.round(oxygen * 10) / 10,
      oxygenPct: Math.round((oxygen / Math.max(1, initialStats.maxOxygen)) * 1000) / 10,
      oxygenDelta: initialStats.currentO2Delta,
      maxOxygen: initialStats.maxOxygen,
      food: initialStats.food,
      foodPct: Math.round((initialStats.food / Math.max(1, initialStats.maxFood)) * 1000) / 10,
      foodDelta: initialStats.currentFoodDelta,
      maxFood: initialStats.maxFood,
      alloy: initialStats.alloy,
      ore: initialStats.ore,
      spice: initialStats.spice,
      credits: initialStats.credits,
      morale: initialStats.morale,
      health: initialStats.colonistHealth || 100,
    });
  }
  return history;
}

export default function App() {
  const [boot] = useState(() => loadColony());
  // Terrain & World
  const [terrain] = useState(() => boot?.terrain ?? generateMarsTerrain());
  const [spicePatches, setSpicePatches] = useState<SpicePatch[]>(() => boot?.spicePatches ?? terrain.spicePatches);
  const [oreDeposits] = useState<OreDeposit[]>(() => boot?.oreDeposits ?? terrain.oreDeposits);

  // Colony Modules
  const [modules, setModules] = useState<ColonyModule[]>(() => (boot?.modules ?? [
    {
      id: 'mod_cmd',
      type: 'command',
      x: 38,
      y: 38,
      width: 3,
      height: 3,
      level: 1,
      health: 200,
      maxHealth: 200,
      isActive: true,
      assignedColonists: 2,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_solar_1',
      type: 'solar',
      x: 35,
      y: 38,
      width: 2,
      height: 2,
      level: 1,
      health: 100,
      maxHealth: 100,
      isActive: true,
      assignedColonists: 0,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_rtg_1',
      type: 'rtg',
      x: 35,
      y: 41,
      width: 2,
      height: 2,
      level: 1,
      health: 150,
      maxHealth: 150,
      isActive: true,
      assignedColonists: 0,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_depot_1',
      type: 'depot',
      x: 42,
      y: 38,
      width: 3,
      height: 3,
      level: 1,
      health: 180,
      maxHealth: 180,
      isActive: true,
      assignedColonists: 1,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_scrubber_1',
      type: 'scrubber',
      x: 38,
      y: 35,
      width: 2,
      height: 2,
      level: 1,
      health: 120,
      maxHealth: 120,
      isActive: true,
      assignedColonists: 1,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_vaporator_1',
      type: 'vaporator',
      x: 41,
      y: 35,
      width: 2,
      height: 2,
      level: 1,
      health: 110,
      maxHealth: 110,
      isActive: true,
      assignedColonists: 1,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_battery_1',
      type: 'battery',
      x: 38,
      y: 42,
      width: 2,
      height: 2,
      level: 1,
      health: 130,
      maxHealth: 130,
      isActive: true,
      assignedColonists: 0,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_hab_1',
      type: 'habitat',
      x: 42,
      y: 42,
      width: 3,
      height: 3,
      level: 1,
      health: 150,
      maxHealth: 150,
      isActive: true,
      assignedColonists: 0,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_greenhouse_1',
      type: 'greenhouse',
      x: 45,
      y: 42,
      width: 3,
      height: 3,
      level: 1,
      health: 140,
      maxHealth: 140,
      isActive: true,
      assignedColonists: 1,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_medbay_1',
      type: 'medbay',
      x: 35,
      y: 35,
      width: 2,
      height: 2,
      level: 1,
      health: 120,
      maxHealth: 120,
      isActive: true,
      assignedColonists: 1,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_vaporator_2',
      type: 'vaporator',
      x: 44,
      y: 35,
      width: 2,
      height: 2,
      level: 1,
      health: 110,
      maxHealth: 110,
      isActive: true,
      assignedColonists: 0,
      constructed: true,
      constructProgress: 100,
    },
    {
      id: 'mod_rtg_2',
      type: 'rtg',
      x: 32,
      y: 41,
      width: 2,
      height: 2,
      level: 1,
      health: 150,
      maxHealth: 150,
      isActive: true,
      assignedColonists: 0,
      constructed: true,
      constructProgress: 100,
    },
  ]));

  // High-voltage power transmission lines network
  const powerLines = useMemo(() => getPowerLines(modules), [modules]);

  // Initial Harvesters
  const [workers, setWorkers] = useState<ColonistWorker[]>(() => boot?.workers ?? []);
  const repairDispatchRef = useRef(0);
  const [harvesters, setHarvesters] = useState<Harvester[]>(() => (boot?.harvesters ?? [
    {
      id: 'harvester_alpha',
      name: 'Harvester Alpha',
      model: 'heavy',
      x: 45.5 * TILE_SIZE,
      y: 39.5 * TILE_SIZE,
      targetX: null,
      targetY: null,
      waypoints: [],
      angle: 0,
      speed: HARVESTER_SPECS.heavy.speed,
      cargo: 0,
      maxCargo: HARVESTER_SPECS.heavy.maxCargo,
      harvestRate: HARVESTER_SPECS.heavy.harvestRate,
      health: HARVESTER_SPECS.heavy.maxHealth,
      maxHealth: HARVESTER_SPECS.heavy.maxHealth,
      state: 'idle',
      targetSpiceId: null,
      homeDepotId: 'mod_depot_1',
      autoHarvest: true,
      miningTarget: 'spice',
      tireHistory: [],
      laserPulseTimer: 0,
      unloadingTimer: 0,
      totalSpiceDelivered: 0,
    },
  ]));

  // Tech Tree
  const [techNodes, setTechNodes] = useState<TechNode[]>(() =>
    boot ? mergeSavedTech(boot.techNodes) : TECH_TREE.map((node) => ({ ...node }))
  );

  // Weather Condition
  const [weather, setWeather] = useState<WeatherCondition>(() => (boot?.weather ?? {
    type: 'clear',
    name: 'Clear Martian Skies',
    description: 'Optimal visibility and solar radiation.',
    duration: 120,
    maxDuration: 120,
    severity: 0,
  }));

  // Random Events
  const [randomEvent, setRandomEvent] = useState<RandomEvent | null>(() => boot?.randomEvent ?? null);
  const [contract, setContract] = useState<ContractBoard>(() => normalizeContractBoard(boot?.contract, !boot));
  const contractRef = useRef(contract);
  contractRef.current = contract;

  // Colony Stats & Resources
  const [stats, setStats] = useState<ColonyStats>(() => (boot?.stats ?? {
    sol: 1,
    timeOfDay: 0.15, // morning
    dayCycleSpeed: 0.006, // approx 2.5 minutes per day at 1x
    credits: 220,
    alloy: 140,
    maxAlloy: 400,
    spice: 45,
    spiceCapacity: 600,
    autoExportSpice: false,
    autoExportThreshold: 100,
    rocketLaunchSeq: 0,
    ore: 0,
    maxOre: 500,
    powerStored: 700,
    powerCapacity: 800,
    currentPowerProd: 165,
    currentPowerCons: 86,
    powerNet: 79,
    oxygen: 400,
    maxOxygen: 800,
    currentO2Delta: 18,
    water: 350,
    maxWater: 800,
    currentWaterDelta: 16,
    food: 280,
    maxFood: 600,
    currentFoodDelta: 3.6,
    techPoints: 20,
    population: 8,
    maxPopulation: 14,
    morale: 88,
    colonistHealth: 94,
    radiationLevel: 1.35,
    effectiveRadiationDose: 0.62,
    medicalBayCount: 1,
    healthRecoveryRate: 0.35,
    totalSpiceMined: 45,
    totalCreditsEarned: 0,
  }));

  // UI Navigation & Modals State
  const [gameSpeed, setGameSpeed] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [selectedModule, setSelectedModule] = useState<ColonyModule | null>(null);
  const [selectedHarvester, setSelectedHarvester] = useState<Harvester | null>(null);
  const [buildPlacingType, setBuildPlacingType] = useState<ModuleType | null>(null);
  const [isHarvesterBayOpen, setIsHarvesterBayOpen] = useState<boolean>(false);
  const [isTechTreeOpen, setIsTechTreeOpen] = useState<boolean>(false);
  const [isTradeRocketOpen, setIsTradeRocketOpen] = useState<boolean>(false);
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(false);
  const [isCustomAssetsOpen, setIsCustomAssetsOpen] = useState<boolean>(false);
  const [isResourceMonitorOpen, setIsResourceMonitorOpen] = useState<boolean>(false);
  const [resourceMonitorFilter, setResourceMonitorFilter] = useState<'all' | 'power' | 'water' | 'oxygen' | 'food' | 'alloy' | 'ore' | 'spice' | 'credits' | 'crew' | 'health'>('all');
  const [resourceHistory, setResourceHistory] = useState<ResourceHistoryPoint[]>(() =>
    boot?.resourceHistory && boot.resourceHistory.length > 0
      ? boot.resourceHistory
      : generateInitialResourceHistory(stats)
  );
  // Colony Event Logs
  const [logs, setLogs] = useState<ColonyEventLog[]>(() =>
    boot?.logs && boot.logs.length > 0
      ? boot.logs
      : [
          {
            id: 'log_0',
            sol: 1,
            timeStr: '06:00',
            type: 'info',
            title: 'Ares Outpost Online',
            message: 'Life support operational. Primary Harvester Alpha ready for spice deployment.',
          },
        ]
  );

  // The shared authoritative simulation state, kept in step with React state.
  const simStateRef = useRef<ColonySimState | null>(null);
  simStateRef.current = {
    stats,
    weather,
    randomEvent,
    modules,
    harvesters,
    workers,
    spicePatches,
    oreDeposits,
    techNodes,
    contract,
    resourceHistory,
    logs,
  };
  const clocksRef = useRef<ColonySimClocks>(createSimClocks(stats));

  const colonySnapshotRef = useRef<ColonySave | null>(null);
  colonySnapshotRef.current = applySimStateToSave(
    { version: 1, terrain } as ColonySave,
    simStateRef.current
  );

  useEffect(() => {
    const write = () => {
      if (colonySnapshotRef.current) saveColony(colonySnapshotRef.current);
    };
    const id = window.setInterval(write, 5000);
    window.addEventListener('beforeunload', write);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('beforeunload', write);
      write();
    };
  }, []);

  // Add Log Helper
  const addLog = (
    type: ColonyEventLog['type'],
    title: string,
    message: string,
    urgency?: ColonyEventLog['urgency']
  ) => {
    const hours = Math.floor(stats.timeOfDay * 24);
    const mins = Math.floor((stats.timeOfDay * 24 * 60) % 60);
    const timeStr = `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
    setLogs((prev) => [
      ...prev.slice(-30),
      {
        id: `log_${observeClock('App.clock.2', 'App')}_${observeRandom('App.rand.8', 'App')}`,
        sol: stats.sol,
        timeStr,
        type,
        title,
        message,
        urgency,
      },
    ]);
  };

  // Sound Engine Setup on first interaction
  useEffect(() => {
    const onFirstUserClick = () => {
      sound.startAmbient().then((started) => {
        if (started) window.removeEventListener('click', onFirstUserClick);
      });
    };
    window.addEventListener('click', onFirstUserClick);
    return () => window.removeEventListener('click', onFirstUserClick);
  }, []);

  const handleToggleMute = () => {
    const nextMute = !isMuted;
    setIsMuted(nextMute);
    sound.setMuted(nextMute);
  };

  // Helper: check tech unlocked
  const hasTech = (techId: string) => {
    return techNodes.some((t) => t.id === techId && t.unlocked);
  };

  // -------------------------------------------------------------
  // SIMULATION TICK LOOP (Runs every 100ms)
  // -------------------------------------------------------------
  useEffect(() => {
    if (!isResearchCaptureEnabled()) return;
    observeTransition('state_commit', {
      stats,
      weather,
      modules,
      harvesters,
      spicePatches,
      oreDeposits,
      techNodes,
      contract,
    });
  }, [stats, weather, modules, harvesters, spicePatches, oreDeposits, techNodes, contract]);

  useEffect(() => {
    if (gameSpeed === 0) return;

    const interval = setInterval(() => {
      const dt = 0.1 * gameSpeed; // scaled seconds
      if (isResearchCaptureEnabled()) {
        observeTransition('tick_entry', { gameSpeed, dt });
      }

      const current = simStateRef.current;
      if (!current) return;

      const result = stepAuthoritativeTick(current, clocksRef.current, dt);
      simStateRef.current = result.state;
      clocksRef.current = result.clocks;

      setStats(result.state.stats);
      setModules(result.state.modules);
      setHarvesters(result.state.harvesters);
      setWorkers(result.state.workers);
      setSpicePatches(result.state.spicePatches);
      setWeather(result.state.weather);
      setRandomEvent(result.state.randomEvent);
      setContract(result.state.contract);
      contractRef.current = result.state.contract;
      setResourceHistory(result.state.resourceHistory);
      setLogs(result.state.logs);

      result.sounds.forEach(playCue);
    }, 100);

    return () => clearInterval(interval);
  }, [gameSpeed, modules, spicePatches, weather, stats.dayCycleSpeed, stats.sol, stats.timeOfDay, techNodes]);

  // -------------------------------------------------------------
  // USER ACTIONS & HANDLERS
  // -------------------------------------------------------------

  // Place Module
  const handlePlaceModule = (gridX: number, gridY: number) => {
    if (!buildPlacingType) return;
    const bp = MODULE_BLUEPRINTS[buildPlacingType];
    if (!bp) return;

    if (gridX < 0 || gridY < 0 || gridX + bp.width > GRID_SIZE || gridY + bp.height > GRID_SIZE) {
      addLog('warning', 'Boundary Error', `Cannot construct outside planetary sector limits.`);
      return;
    }

    if (stats.alloy < bp.costAlloy || stats.credits < bp.costCredits) {
      addLog('warning', 'Insufficient Resources', `Cannot afford ${bp.name}.`);
      return;
    }

    // Deduct resources
    setStats((prev) => ({
      ...prev,
      alloy: prev.alloy - bp.costAlloy,
      credits: prev.credits - bp.costCredits,
    }));

    const newModule: ColonyModule = {
      id: `mod_${observeClock('App.clock.4', 'App')}`,
      type: buildPlacingType,
      x: gridX,
      y: gridY,
      width: bp.width,
      height: bp.height,
      level: 1,
      health: 120,
      maxHealth: 120,
      isActive: false,
      assignedColonists: 0,
      constructed: false,
      constructProgress: 0,
    };

    setModules((prev) => [...prev, newModule]);
    setHarvesters((prev) => prev.map((h) => ({ ...h, waypoints: [] })));
    setWorkers((prev) => prev.map((w) => ({ ...w, waypoints: [] })));
    sound.playClick(520);
    const buildSeconds = constructionDuration(bp.width * bp.height);
    addLog('info', 'Construction Started', `${bp.name} is going up in Sector [${gridX}, ${gridY}]. About ${buildSeconds}s until it comes online.`);
    setBuildPlacingType(null);
  };

  // Deploy Harvester
  const handleDeployHarvester = (model: HarvesterModel) => {
    const spec = HARVESTER_SPECS[model];
    if (stats.alloy < spec.costAlloy || stats.credits < spec.costCredits) return;

    // Find depot or command exterior docking apron
    const depot = modules.find((m) => m.type === 'depot') || modules.find((m) => m.type === 'command') || modules[0];
    const dock = depot
      ? findDockingApron(depot, WORLD_WIDTH / 2 + 120, WORLD_HEIGHT / 2, modules, 28, powerLines)
      : { x: WORLD_WIDTH / 2 + 50, y: WORLD_HEIGHT / 2 };
    const spawnX = dock.x;
    const spawnY = dock.y;

    setStats((prev) => ({
      ...prev,
      alloy: prev.alloy - spec.costAlloy,
      credits: prev.credits - spec.costCredits,
    }));

    const newHarvester: Harvester = {
      id: `harvester_${observeClock('App.clock.5', 'App')}`,
      name: `Harvester ${['Beta', 'Gamma', 'Delta', 'Titan', 'Apex', 'Vanguard', 'Omega'][harvesters.length % 7]}`,
      model: spec.model,
      x: spawnX,
      y: spawnY,
      targetX: null,
      targetY: null,
      angle: 0,
      speed: spec.speed,
      cargo: 0,
      maxCargo: spec.maxCargo,
      harvestRate: spec.harvestRate,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      state: 'idle',
      targetSpiceId: null,
      homeDepotId: depot?.id || '',
      autoHarvest: true,
      miningTarget: 'spice',
      tireHistory: [],
      laserPulseTimer: 0,
      unloadingTimer: 0,
      totalSpiceDelivered: 0,
    };

    setHarvesters((prev) => [...prev, newHarvester]);
    sound.playBuild();
    addLog('info', 'Harvester Deployed', `${newHarvester.name} (${spec.name}) launched to harvest spice.`);
  };

  // Recall Harvester
  const handleRecallHarvester = (harvesterId: string) => {
    setHarvesters((prev) =>
      prev.map((h) => {
        if (h.id === harvesterId) {
          const isOre = h.miningTarget === 'ore';
          const depot = isOre 
            ? (modules.find((m) => m.id === h.homeDepotId) || modules.find((m) => m.type === 'refinery') || modules[0])
            : (modules.find((m) => m.id === h.homeDepotId) || modules.find((m) => m.type === 'depot') || modules.find((m) => m.type === 'garage') || modules.find((m) => m.type === 'command') || modules[0]);
          const dock = depot
            ? findDockingApron(depot, h.x, h.y, modules, 28, powerLines, (h.targetX !== null && h.targetY !== null) ? { x: h.targetX, y: h.targetY } : null)
            : { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };
          return {
            ...h,
            state: 'returning_to_depot',
            targetX: dock.x,
            targetY: dock.y,
            targetSpiceId: null,
            waypoints: findNavigationPath(h.x, h.y, dock.x, dock.y, modules, powerLines),
          };
        }
        return h;
      })
    );
    setSelectedHarvester((prev) => prev && prev.id === harvesterId ? { ...prev, state: 'returning_to_depot' } : prev);
    addLog('info', 'Harvester Recalled', 'Harvester ordered to return immediately to base depot.');
  };

  // Toggle Auto-harvest
  const handleToggleAutoHarvest = (harvesterId: string) => {
    setHarvesters((prev) =>
      prev.map((h) => (h.id === harvesterId ? { ...h, autoHarvest: !h.autoHarvest } : h))
    );
    setSelectedHarvester((prev) => prev && prev.id === harvesterId ? { ...prev, autoHarvest: !prev.autoHarvest } : prev);
  };

  // Toggle Mining Target
  const handleToggleMiningTarget = (harvesterId: string) => {
    setHarvesters((prev) =>
      prev.map((h) => {
        if (h.id === harvesterId) {
          const newTarget = h.miningTarget === 'ore' ? 'spice' : 'ore';
          const newDepot = newTarget === 'ore'
            ? (modules.find((m) => m.type === 'refinery') || modules[0])
            : (modules.find((m) => m.type === 'depot') || modules.find((m) => m.type === 'command') || modules[0]);
          return {
            ...h,
            miningTarget: newTarget,
            homeDepotId: newDepot.id,
            state: 'idle', // Reset state so it immediately paths to the new target
            targetSpiceId: null,
            targetX: null,
            targetY: null,
            waypoints: []
          };
        }
        return h;
      })
    );
  };

  // Scrap Harvester
  const handleScrapHarvester = (harvesterId: string) => {
    const target = harvesters.find((h) => h.id === harvesterId);
    if (!target) return;
    const spec = HARVESTER_SPECS[target.model];
    const refund = Math.round(spec.costAlloy * 0.5);

    setHarvesters((prev) => prev.filter((h) => h.id !== harvesterId));
    setStats((prev) => ({ ...prev, alloy: Math.min(prev.maxAlloy, prev.alloy + refund) }));
    if (selectedHarvester?.id === harvesterId) setSelectedHarvester(null);
    addLog('info', 'Harvester Scrapped', `${target.name} decommissioned. Recovered ${refund} Alloy.`);
  };

  // Sell Spice
  const handleSellSpice = (amount: number) => {
    if (amount <= 0 || stats.spice < amount) return;
    const hasLaunchpad = modules.some((m) => m.type === 'launchpad' && m.isActive);
    const tariff = hasLaunchpad ? 1.0 : 0.85;
    const mult = hasTech('spice_centrifuge') ? 1.4 : 1.0;
    const pricePerKg = 2.5 * mult * tariff;
    const revenue = Math.round(amount * pricePerKg);

    setStats((prev) => applySellSpice(prev, amount, pricePerKg, hasLaunchpad));

    sound.playRocketLaunch();
    confetti({
      particleCount: 50,
      spread: 60,
      origin: { y: 0.6 },
    });

    addLog('spice', 'Spice Exported', `Shipped ${Math.round(amount)}kg Spice to Earth for +₡${revenue}!`);
  };

  // Import Earth Supplies
  const handleImportSupply = (type: 'crew' | 'alloy' | 'supplies') => {
    const price = earthImportCost(type, contract.importPenalty);
    if (stats.credits < price) return;
    if (type === 'crew') {
      setStats((prev) => ({
        ...prev,
        credits: prev.credits - price,
        population: prev.population + 4,
        alloy: Math.min(prev.maxAlloy, prev.alloy + 20),
      }));
      addLog('success', 'Earth Shuttle Arrived', '+4 Specialist Crew and +20 Alloy arrived from Earth.');
    } else if (type === 'alloy') {
      setStats((prev) => ({
        ...prev,
        credits: prev.credits - price,
        alloy: Math.min(prev.maxAlloy, prev.alloy + 75),
      }));
      addLog('success', 'Alloy Crates Delivered', '+75 Structural Alloy delivered to supply depot.');
    } else {
      setStats((prev) => ({
        ...prev,
        credits: prev.credits - price,
        food: Math.min(prev.maxFood, prev.food + 80),
        water: Math.min(prev.maxWater, prev.water + 80),
      }));
      addLog('success', 'Rations Delivered', '+80 Rations and +80L Water stockpiled.');
    }
  };

  const settleContract = (board: ContractBoard, job: EarthContract) => {
    setStats((prev) => ({
      ...prev,
      credits: prev.credits + job.rewardCredits,
      totalCreditsEarned: prev.totalCreditsEarned + job.rewardCredits,
      techPoints: prev.techPoints + job.rewardTech,
      food: Math.min(prev.maxFood, prev.food + job.rewardSupplies),
      water: Math.min(prev.maxWater, prev.water + job.rewardSupplies),
    }));
    const next: ContractBoard = {
      offer: board.offer,
      active: null,
      importPenalty: false,
      introDelay: board.offer ? board.introDelay : 0,
    };
    contractRef.current = next;
    setContract(next);
    sound.playBuild();
    const reward =
      job.rewardSupplies > 0
        ? `Earth sent ${job.rewardSupplies} rations and ${job.rewardSupplies} liters.`
        : `Earth paid ₡${job.rewardCredits}.`;
    addLog('success', 'Contract Fulfilled', `${job.name} complete. ${reward}`);
  };

  const handleAcceptContract = () => {
    const board = contractRef.current;
    if (!board.offer || board.active) return;
    const taken = board.offer;
    const duration = taken.kind === 'hold' ? 120 : 150;
    const active: EarthContract = { ...taken, status: 'active', secondsLeft: duration, progress: 0 };
    const next: ContractBoard = { ...board, active, offer: rollContract() };
    contractRef.current = next;
    setContract(next);
    sound.playClick(640);
    addLog(
      'info',
      'Contract Accepted',
      `${taken.name} is on the clock (${contractClock(duration)}). Another offer is waiting.`
    );
  };

  const handleDeliverContract = () => {
    const board = contractRef.current;
    const job = board.active;
    if (!job || job.kind === 'hold') return;
    const stock = job.kind === 'spice' ? stats.spice : stats.alloy;
    const amount = Math.min(stock, job.goal - job.progress);
    if (amount <= 0) return;
    const progress = job.progress + amount;
    setStats((prev) => ({
      ...prev,
      spice: job.kind === 'spice' ? prev.spice - amount : prev.spice,
      alloy: job.kind === 'alloy' ? prev.alloy - amount : prev.alloy,
    }));
    if (progress >= job.goal - 0.001) {
      settleContract(board, { ...job, progress: job.goal });
      return;
    }
    const next: ContractBoard = { ...board, active: { ...job, progress } };
    contractRef.current = next;
    setContract(next);
    sound.playClick(520);
    const unit = job.kind === 'spice' ? 'kg' : 'alloy';
    addLog(
      'info',
      'Partial Delivery',
      `Turned over ${Math.round(amount)} ${unit}. ${Math.floor(progress)}/${job.goal} toward the ${job.name}.`
    );
  };

  // Unlock Tech
  const handleUnlockTech = (techId: string) => {
    const tech = techNodes.find((t) => t.id === techId);
    if (!tech || tech.unlocked || stats.techPoints < tech.cost) return;

    setStats((prev) => ({ ...prev, techPoints: prev.techPoints - tech.cost }));
    setTechNodes((prev) =>
      prev.map((t) => (t.id === techId ? { ...t, unlocked: true } : t))
    );

    sound.playBuild();
    addLog('success', 'Breakthrough Achieved', `Researched "${tech.name}": ${tech.effectLabel}`);

    if (techId === 'terraforming_genesis') {
      confetti({
        particleCount: 150,
        spread: 100,
        origin: { y: 0.4 },
      });
      addLog('success', 'Terraforming Milestone', 'Atmospheric Genesis initiated! The Red Planet is turning green!');
    }
  };

  // Module Actions: Toggle Active, Upgrade, Repair, Demolish
  const handleToggleModuleActive = (moduleId: string) => {
    setModules((prev) => applyToggleModuleActive(prev, moduleId));
    setSelectedModule((prev) => (prev && prev.id === moduleId ? { ...prev, isActive: !prev.isActive } : prev));
  };

  const handleUpgradeModule = (moduleId: string) => {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) return;
    const bp = MODULE_BLUEPRINTS[mod.type];
    const costAlloy = Math.round(bp.costAlloy * 0.8 * mod.level);
    const costCredits = Math.round(bp.costCredits * 0.8 * mod.level);

    if (stats.alloy < costAlloy || stats.credits < costCredits) return;
    if (mod.level >= 3) return;

    const staffable = STAFFABLE_BUILDINGS.has(mod.type);
    const nextLevel = mod.level + 1;
    const nextCrewNeed = crewRequired(mod.type, nextLevel);
    if (staffable) {
      const used = modules.reduce((sum, m) => sum + (m.assignedColonists || 0), 0);
      const free = Math.max(0, stats.population - used);
      if ((mod.assignedColonists || 0) + free < nextCrewNeed) return;
    }

    setStats((prev) => ({
      ...prev,
      alloy: prev.alloy - costAlloy,
      credits: prev.credits - costCredits,
    }));

    setModules((prev) =>
      prev.map((m) => {
        if (m.id !== moduleId) return m;
        const level = m.level + 1;
        const assigned = STAFFABLE_BUILDINGS.has(m.type) ? crewRequired(m.type, level) : m.assignedColonists;
        return { ...m, level, assignedColonists: assigned };
      })
    );

    setSelectedModule((prev) => {
      if (!prev || prev.id !== moduleId) return prev;
      const level = prev.level + 1;
      const assigned = STAFFABLE_BUILDINGS.has(prev.type) ? crewRequired(prev.type, level) : prev.assignedColonists;
      return { ...prev, level, assignedColonists: assigned };
    });

    sound.playBuild();
    const crewNote = staffable ? ` It now needs ${nextCrewNeed} crew.` : '';
    addLog('info', 'Module Upgraded', `${bp.name} upgraded to Tier ${nextLevel}.${crewNote}`);
  };

  const handleRepairModule = (moduleId: string) => {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod || mod.constructProgress < 100 || mod.health >= mod.maxHealth) return;
    const underway = mod.repairProgress ?? 0;
    if (underway > 0 && underway < 100) return;
    const bp = MODULE_BLUEPRINTS[mod.type];
    const costAlloy = Math.round(bp.costAlloy * 0.2);
    if (stats.alloy < costAlloy) return;
    const slots = liveRepairSlots(modules);
    const hasBay = modules.some(
      (m) => m.type === 'repairbay' && m.constructProgress >= 100 && m.isActive && m.health > 0
    );
    if (hasBay && mod.type !== 'repairbay' && repairJobs(modules) >= slots) {
      addLog('warning', 'Repair Bay', 'Every assigned tech is already on a job.');
      return;
    }

    setStats((prev) => ({ ...prev, alloy: prev.alloy - costAlloy }));
    setModules((prev) =>
      prev.map((m) => (m.id === moduleId ? { ...m, repairProgress: 0.01 } : m))
    );
    setWorkers((prev) => assignRepairWorker(prev, mod, modules));
    sound.playClick(520);
    addLog('info', 'Repair Started', `${bp.name} is being patched. It comes back online when the work finishes.`);
  };

  const handleNewColony = () => {
    if (!window.confirm('Start a new colony? This outpost will be erased. Custom sprites and the audio mix stay.')) return;
    clearColonySave();
    window.location.reload();
  };

  const handleAssignCrew = (moduleId: string, delta: number) => {
    setModules((prev) => {
      const target = prev.find((m) => m.id === moduleId);
      if (!target || !STAFFABLE_BUILDINGS.has(target.type)) return prev;
      const cap = crewRequired(target.type, target.level);
      const nextCount = Math.max(0, Math.min(cap, target.assignedColonists + delta));
      if (nextCount === target.assignedColonists) return prev;
      if (delta > 0) {
        const used = prev.reduce((sum, m) => sum + (m.assignedColonists || 0), 0);
        if (used >= stats.population) return prev;
      }
      return prev.map((m) => (m.id === moduleId ? { ...m, assignedColonists: nextCount } : m));
    });
  };

  const handleDemolishModule = (moduleId: string) => {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) return;
    const bp = MODULE_BLUEPRINTS[mod.type];
    const refund = Math.round(bp.costAlloy * 0.6);

    setStats((prev) => ({ ...prev, alloy: Math.min(prev.maxAlloy, prev.alloy + refund) }));
    setModules((prev) => prev.filter((m) => m.id !== moduleId));
    setSelectedModule(null);
    addLog('info', 'Module Deconstructed', `${bp.name} dismantled. Recovered ${refund} Alloy.`);
  };

  // Manual Harvester Order
  const handleManualHarvesterOrder = (harvesterId: string, worldX: number, worldY: number) => {
    // Check if clicked near a spice patch
    const clickedSpice = spicePatches.find(
      (sp) => Math.hypot(sp.x - worldX, sp.y - worldY) < sp.radius + 20
    );

    setHarvesters((prev) =>
      prev.map((h) => {
        if (h.id === harvesterId) {
          if (clickedSpice) {
            return {
              ...h,
              state: 'moving_to_spice',
              targetSpiceId: clickedSpice.id,
              targetX: clickedSpice.x,
              targetY: clickedSpice.y,
              waypoints: findNavigationPath(h.x, h.y, clickedSpice.x, clickedSpice.y, modules, powerLines),
              autoHarvest: true,
            };
          } else {
            return {
              ...h,
              state: 'moving_to_spice',
              targetSpiceId: null,
              targetX: worldX,
              targetY: worldY,
              waypoints: findNavigationPath(h.x, h.y, worldX, worldY, modules, powerLines),
              autoHarvest: false,
            };
          }
        }
        return h;
      })
    );

    sound.playClick(600);
    addLog('info', 'Order Dispatched', 'Manual navigation coordinates transmitted to rover.');
  };

  const handleCycleWeather = () => {
    const order: WeatherType[] = ['clear', 'dust_veil', 'dust_storm', 'seismic_tremor', 'solar_flare'];
    const nextType = order[(Math.max(0, order.indexOf(weather.type)) + 1) % order.length];
    setWeather(cycledWeather(nextType));
    if (nextType === 'dust_veil') {
      addLog('warning', 'Dust Veil', 'A dust veil is dimming the sun and clogging the vaporator intakes.');
    } else if (nextType === 'dust_storm') {
      sound.playAlarm();
      addLog('danger', 'Dust Storm Alert', 'Severe Martian dust storm detected! Solar output drops, vaporators clog, and exposed buildings scour.');
    } else if (nextType === 'seismic_tremor') {
      sound.playAlarm();
      addLog('warning', 'Seismic Tremor', 'Subterranean seismic activity detected! New spice vein geyser erupted.');
      setSpicePatches((prev) => [...prev, spawnNewSpicePatch(prev)]);
    } else if (nextType === 'solar_flare') {
      sound.playAlarm();
      addLog('warning', 'Solar Flare', 'Coronal mass ejection! Radiation spikes, research links drop, and solar output surges.');
    }
    sound.playClick(700);
  };

  return (
    <div className="relative w-screen h-screen bg-stone-950 overflow-hidden font-sans">
      {/* HUD Top Bar */}
      <TopBar
        stats={stats}
        weather={weather}
        gameSpeed={gameSpeed}
        isMuted={isMuted}
        onSetGameSpeed={setGameSpeed}
        onToggleMute={handleToggleMute}
        onOpenTechTree={() => setIsTechTreeOpen(true)}
        onOpenTradeRocket={() => setIsTradeRocketOpen(true)}
        contractLabel={contractHudLabel(contract)}
        onOpenTutorial={() => setIsTutorialOpen(true)}
        onOpenCustomAssets={() => setIsCustomAssetsOpen(true)}
        onOpenResourceMonitor={(filter) => {
          setResourceMonitorFilter(filter || 'all');
          setIsResourceMonitorOpen(true);
          sound.playClick(850);
        }}
        onCycleWeather={handleCycleWeather}
        onNewColony={handleNewColony}
      />

      {/* Main 2D Martian Surface Canvas */}
      <MarsCanvas
        terrain={terrain}
        modules={modules}
        harvesters={harvesters}
        workers={workers}
        powerLines={powerLines}
        spicePatches={spicePatches}
        oreDeposits={oreDeposits}
        weather={weather}
        timeOfDay={stats.timeOfDay}
        selectedModule={modules.find((m) => m.id === selectedModule?.id) || selectedModule}
        selectedHarvester={harvesters.find((h) => h.id === selectedHarvester?.id) || selectedHarvester}
        buildPlacingType={buildPlacingType}
        canAffordPlacing={
          buildPlacingType
            ? stats.alloy >= MODULE_BLUEPRINTS[buildPlacingType]?.costAlloy &&
              stats.credits >= MODULE_BLUEPRINTS[buildPlacingType]?.costCredits
            : false
        }
        onSelectModule={(mod) => {
          setSelectedModule(mod);
          if (mod) sound.playClick(750);
        }}
        onSelectHarvester={(harv) => {
          setSelectedHarvester(harv);
          if (harv) sound.playClick(650);
        }}
        onPlaceModule={handlePlaceModule}
        onCancelPlacing={() => setBuildPlacingType(null)}
        onManualHarvesterOrder={handleManualHarvesterOrder}
        solarTracking={hasTech('solar_tracking')}
        spiceCentrifuge={hasTech('spice_centrifuge')}
        hydroRecycler={hasTech('hydro_recycler')}
        deepWellDrilling={hasTech('deep_well_drilling')}
        stormHardening={hasTech('storm_hardening')}
        terraformingGenesis={hasTech('terraforming_genesis')}
        rocketLaunchSeq={stats.rocketLaunchSeq ?? 0}
        onCycleWeather={handleCycleWeather}
      />

      {/* Mission Log Feed & Population Morale Dashboard */}
      <ColonyLog
        logs={logs}
        stats={stats}
        onOpenTradeRocket={() => setIsTradeRocketOpen(true)}
      />

      {/* Bottom Construction Bar */}
      <BuildMenu
        currentCredits={stats.credits}
        currentAlloy={stats.alloy}
        activePlacingType={buildPlacingType}
        onSelectPlacingType={(type) => {
          setBuildPlacingType(type);
          if (type) sound.playClick(900);
        }}
        onOpenHarvesterBay={() => {
          setIsHarvesterBayOpen(true);
          sound.playClick(800);
        }}
        harvesterCount={harvesters.length}
      />

      {/* Selected Module Details Drawer */}
      <ModuleDetailsModal
        module={modules.find((m) => m.id === selectedModule?.id) || selectedModule}
        onClose={() => setSelectedModule(null)}
        currentCredits={stats.credits}
        currentAlloy={stats.alloy}
        onToggleActive={handleToggleModuleActive}
        onUpgradeModule={handleUpgradeModule}
        onRepairModule={handleRepairModule}
        onDemolishModule={handleDemolishModule}
        freeCrew={Math.max(0, stats.population - modules.reduce((sum, m) => sum + (m.assignedColonists || 0), 0))}
        onAssignCrew={handleAssignCrew}
      />

      {/* Selected Harvester Details Drawer */}
      <HarvesterDetailsModal
        harvester={harvesters.find((h) => h.id === selectedHarvester?.id) || selectedHarvester}
        onClose={() => setSelectedHarvester(null)}
        currentAlloy={stats.alloy}
        onRecall={handleRecallHarvester}
        onToggleAuto={handleToggleAutoHarvest}
        onRepair={(id) => {
          if (stats.alloy >= 15) {
            setStats((prev) => ({ ...prev, alloy: prev.alloy - 15 }));
            setHarvesters((prev) =>
              prev.map((h) => (h.id === id ? { ...h, health: h.maxHealth } : h))
            );
            setSelectedHarvester((prev) => prev && prev.id === id ? { ...prev, health: prev.maxHealth } : prev);
            sound.playBuild();
            addLog('info', 'Rover Repaired', 'Harvester chassis repaired to 100% hull.');
          }
        }}
        onScrap={handleScrapHarvester}
      />

      {/* Harvester Fleet Manager Modal */}
      <HarvesterManager
        isOpen={isHarvesterBayOpen}
        onClose={() => setIsHarvesterBayOpen(false)}
        harvesters={harvesters}
        modules={modules}
        currentAlloy={stats.alloy}
        currentCredits={stats.credits}
        onDeployHarvester={handleDeployHarvester}
        onRecallHarvester={handleRecallHarvester}
        onScrapHarvester={handleScrapHarvester}
        onToggleAutoHarvest={handleToggleAutoHarvest}
        onToggleMiningTarget={handleToggleMiningTarget}
        onFocusHarvester={(h) => {
          setSelectedHarvester(h);
          setIsHarvesterBayOpen(false);
        }}
      />

      {/* Tech Tree Modal */}
      <TechTreeModal
        isOpen={isTechTreeOpen}
        onClose={() => setIsTechTreeOpen(false)}
        techNodes={techNodes}
        techPoints={stats.techPoints}
        onUnlockTech={handleUnlockTech}
      />

      {/* Earth Trade Shuttle Modal */}
      <TradeRocketModal
        isOpen={isTradeRocketOpen}
        onClose={() => setIsTradeRocketOpen(false)}
        spiceAmount={stats.spice}
        credits={stats.credits}
        modules={modules}
        spicePriceMultiplier={hasTech('spice_centrifuge') ? 1.4 : 1.0}
        onSellSpice={handleSellSpice}
        onImportSupply={handleImportSupply}
        contract={contract}
        alloy={stats.alloy}
        powerNet={stats.powerNet}
        morale={stats.morale}
        onAcceptContract={handleAcceptContract}
        onDeliverContract={handleDeliverContract}
        autoExportSpice={stats.autoExportSpice || false}
        autoExportThreshold={stats.autoExportThreshold || 100}
        onToggleAutoExport={() => setStats(s => ({ ...s, autoExportSpice: !s.autoExportSpice }))}
        onChangeAutoExportThreshold={(val) => setStats(s => ({ ...s, autoExportThreshold: val }))}
      />

      {/* Tutorial & Mission Briefing Modal */}
      <TutorialModal
        isOpen={isTutorialOpen}
        onClose={() => setIsTutorialOpen(false)}
      />

      {/* Historical Resource Consumption & Telemetry Monitor (Recharts) */}
      <ResourceMonitor
        isOpen={isResourceMonitorOpen}
        onClose={() => setIsResourceMonitorOpen(false)}
        history={resourceHistory}
        currentStats={stats}
        initialFilter={resourceMonitorFilter}
      />

      {/* Custom PNG Graphics & Sprites Manager Modal */}
      <CustomAssetsModal
        isOpen={isCustomAssetsOpen}
        onClose={() => setIsCustomAssetsOpen(false)}
      />
    </div>
  );
}
