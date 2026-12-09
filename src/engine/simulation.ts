import { ColonyEventLog, ColonyStats } from '../types/colony';
import { observeClock, observeRandom } from '../lab/observability';

export type SimSound =
  | 'playBuild'
  | 'playAlarm'
  | 'playMiningPulse'
  | 'playSpiceDelivered'
  | 'playRocketLaunch';

export type SimLog = (
  type: ColonyEventLog['type'],
  title: string,
  message: string,
  urgency?: ColonyEventLog['urgency']
) => void;

export type SimSoundCue = (cue: SimSound) => void;

export interface TickEffects {
  logs: ColonyEventLog[];
  sounds: SimSound[];
}

/**
 * The exact addLog helper from src/App.tsx, lifted so every caller shares one
 * implementation. It keeps the original random/clock consumption
 * (App.clock.2 + App.rand.8) and the original pre-tick timestamp.
 */
export const createLogger = (
  logStats: ColonyStats,
  logs: ColonyEventLog[]
): { log: SimLog; getLogs: () => ColonyEventLog[] } => {
  const next = logs.slice();
  const log: SimLog = (type, title, message, urgency) => {
    const hours = Math.floor(logStats.timeOfDay * 24);
    const mins = Math.floor((logStats.timeOfDay * 24 * 60) % 60);
    const timeStr = `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
    next.push({
      id: `log_${observeClock('App.clock.2', 'App')}_${observeRandom('App.rand.8', 'App')}`,
      sol: logStats.sol,
      timeStr,
      type,
      title,
      message,
      urgency,
    });
    if (next.length > 31) next.splice(0, next.length - 31);
  };
  return { log, getLogs: () => next };
};

export const hasTechIn = (techNodes: { id: string; unlocked: boolean }[], techId: string): boolean =>
  techNodes.some((t) => t.id === techId && t.unlocked);
