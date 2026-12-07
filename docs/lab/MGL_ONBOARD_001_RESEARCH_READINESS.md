# MGL-ONBOARD-001 — Ares Outpost Research Readiness Report

## 1. Project Identity & Governance
- **Game Name:** Ares Outpost: Mars Colony & Spice Harvester Sim
- **Repository:** `https://github.com/skinkusa/ares_outpost.git`
- **Current Branch:** `main`
- **Subject Commit SHA:** `550cb01cdc1abb4b6dcc5a9cb6701bd910356d28`
- **Metaguard Lab Authority Commit:** `38c2e717a8730ee746162a4d8a9bac8aa0a9bb94`
- **Technology Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Recharts, Electron (`electron/main.cjs` scaffolded)
- **Development Status:** Playable prototype / pre-Steam polish

---

## 2. Architecture & Determinism Audit (Verified Implementation)
- **Core Simulation Architecture:** State and tick progression (`setInterval`) are currently embedded inside React `useState` / `useEffect` hooks in `src/App.tsx`, with rendering and some harvester/worker motion in `src/components/MarsCanvas.tsx` (`requestAnimationFrame`).
- **Headless Execution:** **Not available.** No pure-TypeScript headless `init()` / `step()` entry point exists outside React.
- **Randomness Sources (`Math.random`):**
  - `src/App.tsx`: 27 call sites
  - `src/utils/terrain.ts`: 23 call sites
  - `src/components/MarsCanvas.tsx`: 57 call sites
  - `src/utils/audio.ts`: 1 call site
- **Time-Dependent Behaviour (`Date.now` / `performance.now`):**
  - `src/App.tsx`: 5 call sites
  - `src/utils/terrain.ts`: 3 call sites
  - `src/components/MarsCanvas.tsx`: 29 call sites
  - `src/utils/audio.ts`: 4 call sites
- **Save/Load Architecture:** `localStorage` via `src/utils/colonySave.ts` (3 call sites), `src/utils/assetLoader.ts` (7), `src/utils/audio.ts` (2).
- **Existing Tests:**
  - `npm test` (`tsx src/utils/economy.test.ts`): Verifies `MODULE_BLUEPRINTS` costs/deltas, `mycoculture`/`habitat` and `greenhouse`/`dormitory` food balance, and `HARVESTER_SPECS` scaling.
  - `npm run lint` (`tsc --noEmit`) & `npm run build` (`vite build`).

---

## 3. Simulation Domain Inventory
1. **Colony Resource & Life-Support Economy** (`src/App.tsx`, `src/utils/constants.ts`, `src/types/colony.ts`) — Power, O2, Water, Food, Ore, Alloy, Spice, Credits.
2. **Spice Harvester Fleet & Logistics** (`src/App.tsx`, `src/components/MarsCanvas.tsx`, `src/utils/constants.ts`) — `scout`, `heavy`, `titan` dispatch, harvesting, cargo, return.
3. **Martian Weather, Day/Night & Radiation** (`src/App.tsx`, `src/utils/terrain.ts`) — Solar flux, dust storms, radiation dose.
4. **Tech Tree, Earth Contracts & Colony Charter** (`src/App.tsx`, `TechTreeModal.tsx`, `TradeRocketModal.tsx`, `CharterModal.tsx`) — TP unlocks, shuttle trade, 3-phase Charter + Endless Mode.
5. **Colonist Population, Health & Morale** (`src/App.tsx`, `ColonyAdvisorModal.tsx`) — Crew capacity, morale, medical bay mitigation.

---

## 4. Adapter & Instrumentation Readiness
- **Metaguard Lab Adapter Contract (`schemaVersion: 1`):** Currently **NO-GO** because `src/App.tsx` couples simulation ticks to React state.
- **Smallest Viable Path:** Extract pure-TS `createSimulation(seed, config)` and `stepSimulation(state, dt)` into `src/engine/` with an injected PRNG, then wrap it in `@metaguard/lab/adapter` (`adapter.mjs` + `contract.json`).
- **Instrumentation:** `ResourceHistoryPoint[]` provides basic time-series data for `ResourceMonitor.tsx`, but lacks RNG draw accounting and conservation-law assertions.

---

## 5. Unresolved Owner Questions (MGL-GOV-001)
1. What is the intended target Sol count for completing Colony Charter Phases 1–3?
2. What early-game (Sol 1–10) dust-storm failure rate is considered fair vs. too punishing?
3. Should harvester/worker pathing in `MarsCanvas.tsx` be moved into the deterministic headless engine or remain visual-only?
