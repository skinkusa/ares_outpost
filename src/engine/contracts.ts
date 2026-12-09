import { ContractBoard, EarthContract } from '../types/colony';
import { observeClock, observeRandom } from '../lab/observability';

/**
 * Authoritative Earth contract logic moved verbatim out of src/App.tsx.
 * Random/clock consumption order is unchanged (App.rand.1-6, App.clock.1).
 */
export function rollContract(): EarthContract {
  const id = `job_${observeClock('App.clock.1', 'App').toString(36)}_${observeRandom('App.rand.1', 'App').toString(36).slice(2, 6)}`;
  const roll = observeRandom('App.rand.2', 'App');
  if (roll < 0.4) {
    const goal = 50 + Math.floor(observeRandom('App.rand.3', 'App') * 3) * 10;
    return {
      id,
      status: 'offered',
      kind: 'spice',
      name: 'Spice Haul',
      goal,
      progress: 0,
      secondsLeft: 90,
      rewardCredits: goal * 4,
      rewardTech: 0,
      rewardSupplies: 0,
      hold: null,
    };
  }
  if (roll < 0.7) {
    const goal = 25 + Math.floor(observeRandom('App.rand.4', 'App') * 2) * 10;
    const supplies = observeRandom('App.rand.5', 'App') < 0.5;
    return {
      id,
      status: 'offered',
      kind: 'alloy',
      name: 'Alloy Levy',
      goal,
      progress: 0,
      secondsLeft: 90,
      rewardCredits: supplies ? 0 : goal * 6,
      rewardTech: 0,
      rewardSupplies: supplies ? 40 : 0,
      hold: null,
    };
  }
  const hold = observeRandom('App.rand.6', 'App') < 0.5 ? 'power' : 'morale';
  return {
    id,
    status: 'offered',
    kind: 'hold',
    name: hold === 'power' ? 'Hold the Line' : 'Steady Morale',
    goal: 40,
    progress: 0,
    secondsLeft: 80,
    rewardCredits: 0,
    rewardTech: 1,
    rewardSupplies: 0,
    hold,
  };
}

export function contractClock(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function contractHudLabel(board: ContractBoard): string | null {
  const job = board.active ?? board.offer;
  if (!job) return board.importPenalty ? 'IMPORTS +40%' : null;
  const clock = contractClock(job.secondsLeft);
  if (!board.active) {
    const tag = job.kind === 'spice' ? 'SPICE' : job.kind === 'alloy' ? 'ALLOY' : 'HOLD';
    return `${tag} OFFER · ${clock}`;
  }
  if (job.kind === 'hold') return `HOLD ${Math.floor(job.progress)}/${job.goal} · ${clock}`;
  const tag = job.kind === 'spice' ? 'SPICE' : 'ALLOY';
  return `${tag} ${Math.floor(job.progress)}/${job.goal} · ${clock}`;
}

export function contractOfferText(job: EarthContract): string {
  if (job.kind === 'spice') {
    return `Earth pays ₡${job.rewardCredits} for ${job.goal} kg, above the open market.`;
  }
  if (job.kind === 'alloy' && job.rewardSupplies > 0) {
    return `Turn over ${job.goal} alloy. Earth sends ${job.rewardSupplies} rations and ${job.rewardSupplies} liters of water.`;
  }
  if (job.kind === 'alloy') {
    return `Turn over ${job.goal} alloy for ₡${job.rewardCredits}.`;
  }
  if (job.hold === 'power') {
    return `Keep the grid from going negative for ${job.goal} seconds. Pays 1 tech point and pulls the next colonist forward.`;
  }
  return `Keep morale at 55 or higher for ${job.goal} seconds. Pays 1 tech point and pulls the next colonist forward.`;
}

export type ContractNotice = 'offer' | 'expired' | 'failed' | 'held';

export interface ContractStepResult {
  board: ContractBoard;
  notice: ContractNotice | null;
  subject: EarthContract | null;
}

/** Authoritative contract countdown, hold progress and next-offer roll. */
export function stepContract(
  board: ContractBoard,
  dt: number,
  powerNet: number,
  morale: number
): ContractStepResult {
  let offer = board.offer ? { ...board.offer } : null;
  let active = board.active ? { ...board.active } : null;
  let importPenalty = board.importPenalty;
  let introDelay = board.introDelay;
  let notice: ContractNotice | null = null;
  let subject: EarthContract | null = null;

  if (offer) {
    offer.secondsLeft -= dt;
    if (offer.secondsLeft <= 0) {
      notice = 'expired';
      subject = offer;
      offer = null;
      introDelay = 12;
    }
  }

  if (active) {
    active.secondsLeft -= dt;
    if (active.kind === 'hold') {
      const holding = active.hold === 'power' ? powerNet >= 0 : morale >= 55;
      if (holding) active.progress = Math.min(active.goal, active.progress + dt);
      if (active.progress >= active.goal - 0.001) {
        notice = 'held';
        subject = active;
        active = null;
        importPenalty = false;
        if (!offer) introDelay = 0;
      } else if (active.secondsLeft <= 0) {
        notice = 'failed';
        subject = active;
        active = null;
        importPenalty = true;
        if (!offer) introDelay = 12;
      }
    } else if (active.secondsLeft <= 0) {
      notice = 'failed';
      subject = active;
      active = null;
      importPenalty = true;
      if (!offer) introDelay = 12;
    }
  }

  if (!offer && notice === null) {
    if (introDelay > 0) introDelay = Math.max(0, introDelay - dt);
    else {
      offer = rollContract();
      notice = 'offer';
      subject = offer;
    }
  }

  return { board: { offer, active, importPenalty, introDelay }, notice, subject };
}
