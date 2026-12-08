# MGL-ARES-001A — Authoritative Simulation Architecture

**Subject Repository:** `https://github.com/skinkusa/ares_outpost.git`  
**Verified Baseline (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Metaguard Lab Authority (`main`):** `1116b693da9eedc6bf9a23954f179f6ae80c9407`

## 1. Authoritative vs. Uncommitted Scope
On verified `origin/main` (`c480f8094d71b03b38eaa2113322e795b5ab89cf`), `ColonyAdvisorModal.tsx` and `CharterModal.tsx` do **not** exist (they reside only in the owner's uncommitted local working tree). All architectural findings below are grounded strictly in `origin/main`.

## 2. Authoritative Simulation Pathways
| Pathway | Source & Entry Point | Authoritative State Read/Written | Extraction Risk |
| :--- | :--- | :--- | :--- |
| **Colony Initialization** | `src/App.tsx` (state initializers) + `src/utils/terrain.ts` | `stats`, `modules`, `harvesters`, `spicePatches`, `oreDeposits`, `techNodes`, `weather`, `contract` | High: `terrain.ts` uses 23 `Math.random()` calls affecting resource placement & navigation. |
| **Main Tick Loop** | `src/App.tsx:892` (`setInterval`) | `stats` (Sol, `timeOfDay`, power, O2, water, food, ore, alloy, spice, credits, population, morale, health, radiation), `weather`, `harvesters`, `modules` | High: Multiple `setState` functional updates inside one `setInterval` closure; pause/speed controls mutate interval cadence. |
| **Autosave / Persistence** | `src/App.tsx:790` (`window.setInterval(write, 5000)`) + `src/utils/colonySave.ts` | Serializes colony state to `localStorage` | Medium: Browser-only `localStorage`; headless runner must use pure JSON snapshot/restore. |
| **Resource & Blueprints** | `src/utils/constants.ts` (`MODULE_BLUEPRINTS`, `HARVESTER_SPECS`) | Static config tables (22 modules, 3 harvester models) | Low: Pure TS constants, already headless-safe. |
| **Navigation / Pathing** | `src/utils/navigation.ts` | Harvester/worker grid movement helpers | Low: Pure TS utilities. |
| **Canvas Presentation** | `src/components/MarsCanvas.tsx:3272` (`requestAnimationFrame`) | Visual particles, headlights, dust kicks (57 `Math.random()`, 29 `Date.now`/`performance.now`) | Low: Presentation-only; must remain decoupled from authoritative tick state. |

## 3. React Execution Semantics
- `src/App.tsx:892` runs a `setInterval` callback inside `useEffect` whose dependency array re-binds on `gameSpeed` / pause changes.
- Within a tick, state updates are split across multiple React `setState` calls (`setStats`, `setHarvesters`, `setModules`, `setWeather`, `setSpicePatches`) and refs, meaning the current tick is **multiple interdependent state transitions** rather than a single pure atomic reducer.
- Player commands (build, upgrade, demolish, trade, unlock tech, dispatch harvester) interleave asynchronously between `setInterval` ticks.

## 4. Randomness & Clock Classification (`origin/main`)
- **Randomness (`Math.random()`, 108 total):**
  - Authoritative simulation (`src/App.tsx`): **27**
  - Procedural world init (`src/utils/terrain.ts`): **23** *(affects authoritative spice/ore availability & navigation)*
  - Presentation/cosmetic (`src/components/MarsCanvas.tsx`): **57**
  - Audio (`src/utils/audio.ts`): **1**
- **Clocks (`Date.now()` / `performance.now()`, 41 total):**
  - Simulation IDs / timestamps / autosave (`src/App.tsx`): **5**
  - Procedural init timestamps (`src/utils/terrain.ts`): **3**
  - Animation / frame timing (`src/components/MarsCanvas.tsx`): **29**
  - Audio scheduling (`src/utils/audio.ts`): **4**

## 5. Advisory Intelligence Discovery
- `ColonyAdvisorModal.tsx` is **absent on `origin/main` (`c480f809...`)**; advisory intelligence evaluation is therefore `NOT APPLICABLE` on `origin/main` until committed, though the local uncommitted prototype is a 100% deterministic rule-based advisor with zero LLM dependencies.
