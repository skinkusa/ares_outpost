# MGS-AO-READY-001 — Ares Outpost Operational Laboratory Readiness

## 1. Onboarding Synchronization & Git State
- **Subject Repository:** `https://github.com/skinkusa/ares_outpost.git`
- **Local Branch / HEAD:** `main` @ `39092d10c1a086a3aa162136c2c75d7ab8d46e51` (local `MGL-ONBOARD-001` commit, unpushed)
- **Remote `origin/main`:** `c480f8094d71b03b38eaa2113322e795b5ab89cf` (does **not** yet contain `docs/lab/`)
- **Metaguard Lab Authority `main`:** `1116b693da9eedc6bf9a23954f179f6ae80c9407`
- **Owner Working Tree:** Preserved untouched (no reset, stash, rebase, or force-push).
- **Safe Isolated Path:** Cut a dedicated `git worktree` / research branch (e.g. `mgs-ao-ready-001`) from `c480f8094d71b03b38eaa2113322e795b5ab89cf` upon owner authorization, cherry-pick `39092d1`, and publish `docs/lab/*` cleanly.

## 2. Production Simulation Entry Points & Headless Readiness
- **Actual Production Entry Points:**
  - `src/App.tsx`: Main simulation tick loop (`setInterval`), resource deltas, power/O2/water/food storage, weather & radiation, harvester dispatch, Earth contracts, and Colony Charter progression — **tightly coupled to React `useState`/`useEffect`**.
  - `src/utils/constants.ts`: `MODULE_BLUEPRINTS` (22 modules), `HARVESTER_SPECS` (`scout`, `heavy`, `titan`), tech nodes, crew rules.
  - `src/utils/terrain.ts`: Procedural terrain, spice patches, and ore deposits (23 `Math.random()` sites).
  - `src/utils/navigation.ts`: Pathfinding/movement helpers.
  - `src/utils/colonySave.ts`: `localStorage` persistence.
  - `src/components/MarsCanvas.tsx`: Canvas 2D rendering + visual/agent animation (`requestAnimationFrame`, 57 `Math.random()` sites).
- **Headless Readiness:** **BLOCKED.** Production simulation cannot execute independently of React/DOM without refactoring `src/App.tsx`. Per MGS-AO-READY-001 §5, no simplified substitute simulator was created.
- **Minimum Required Production Changes (for next authorized task):**
  1. Extract pure-TS `createColonyState(seed, config)` and `stepColonyTick(state, dt, rng)` from `src/App.tsx` into `src/engine/simulation.ts` (zero React/DOM imports).
  2. Inject a seeded PRNG to replace `Math.random()` in `src/engine/` and `src/utils/terrain.ts`, and replace `Date.now()` with an explicit simulation clock.
  3. Wrap `src/engine/simulation.ts` in a thin `@metaguard/lab/adapter` (`schemaVersion: 1`) contract + module.

## 3. Formal Disposition
- **Disposition:** **BLOCKED**
- **Blockers Requiring Owner Decision:**
  1. Authorize an isolated `git worktree` / research branch from `origin/main` (`c480f8094d71b03b38eaa2113322e795b5ab89cf`) to publish `MGL-ONBOARD-001` and `MGS-AO-READY-001` deliverables without touching the main working tree.
  2. Authorize `MGL-ARES-001` (extracting pure-TS `initState`/`stepTick` + seeded PRNG from `src/App.tsx` with zero intended gameplay changes) so a genuine headless adapter can run bounded smoke validation.
