# MGL-ARES-001B.5 — Authoritative Tick Extraction and Frozen Reference Parity

**Authority:** Metaguard Lab — 05 Ares Outpost Research
**Repository:** skinkusa/ares_outpost
**Research branch:** `experiment/mgl-ares-001b5`
**Baseline (parent, B.4):** `4355d3cdff60728d1d9ae3c2292ceb695e3bf700`
**Code candidate (this branch):** `b97f6abca94881b80b4ed21f5401f43df0d589de`
**Original production:** `c480f8094d71b03b38eaa2113322e795b5ab89cf`
**Instrumented reference:** `2a7abafe99aca6dbe58864b839df986935e55d6b`
**Frozen B.3 reference:** `be532f1f063673363386ee2654c0f561e53080fe`
**Formal verdict:** **GO** (see §11)

---

## 1. Correction of the B.3 / B.4 reference error

The Lab's finding is confirmed and the cause is identified.

`docs/lab/evidence/b4/b3_reference_8ticks.json` is a **regenerated capture**, not the frozen
B.3 reference:

| File | SHA-256 | Random draws | Clock reads |
| :--- | :--- | ---: | ---: |
| `docs/lab/evidence/b3_reference_8ticks.json` (frozen) | `071e66e5…0c6b07` (required hash, verbatim) | 910 | 36 |
| `docs/lab/evidence/b4/b3_reference_8ticks.json` | `28174461…77c5f` | 902 | 35 |

B.4 compared its candidate against the second file. That is candidate self-replay, as the Lab
stated.

**Required comparison, executed before any extraction:** the actual frozen B.3 tape
(`b3_reference_8ticks.json`, 910 draws / 36 clock reads) was replayed against the **B.4 browser
candidate** in an isolated headless Chrome profile:

- random draws 910 / 910, exact sequence and values (`randomExact: true`)
- clock reads 36 / 36, exact (`clockExact: true`)
- committed states 9 / 9, all bit-identical; final state SHA-256 equal; `firstDivergence: null`

So the B.4 candidate did not diverge from the frozen reference. The 8-draw/1-clock deficit was
produced by regenerating the reference with fresh `Math.random()` values, not by extraction.
No extraction-related divergence existed to resolve. Nothing was regenerated in this workstream;
the frozen fixture is preserved unmodified.

## 2. Workstream completion matrix

| WS | Scope | Status | Where |
| :-- | :--- | :--- | :--- |
| A | Power, oxygen, water, food, ore, alloy, spice, capacity, consumption, production | **Complete** | `src/engine/economy.ts` (`stepColonyEconomy`) |
| B | Weather, radiation, hazards, random events | **Complete** | `src/engine/weather.ts` (`stepWeather`, `stepRandomEvent`, `applyHazardScar`), radiation in `economy.ts` |
| C | Harvester dispatch, movement, collection, deposit, navigation | **Complete** | `src/engine/harvesters.ts` (`stepHarvesters`) |
| D | Colonist health, morale, population, contracts, casualties, workers, repairs | **Complete** | `src/engine/economy.ts` (morale/health), `population.ts`, `contracts.ts` |
| E | Headless orchestration over the complete simulation | **Complete** | `src/engine/tick.ts` + `src/engine/headless.ts` (`stepHeadless`, `runHeadlessSimulation`) |
| F | Shared state contract, save/load compatibility | **Complete** | `src/engine/state.ts` (`simStateFromSave`, `applySimStateToSave`); `ColonySave` v1 unchanged |

`stepHeadlessSlice` no longer exists. Browser and headless both call
`stepAuthoritativeTick(state, clocks, dt)`.

## 3. Extracted module inventory

| File | Lines | Responsibility |
| :--- | ---: | :--- |
| `src/engine/tick.ts` | 285 | Single authoritative tick, preserves original phase order |
| `src/engine/economy.ts` | 667 | Sol clock, sun factor, module rates, power/O2/water/food/ore/alloy/spice, morale, radiation, health, telemetry, auto-export |
| `src/engine/population.ts` | 485 | Construction repair progress, repair dispatch, shuttle arrivals, casualties, colonist EVA workers |
| `src/engine/harvesters.ts` | 450 | Harvester state machine, navigation, mining, deposit |
| `src/engine/weather.ts` | 229 | Weather cycle, dust/tremor/flare effects, random events, structural damage |
| `src/engine/contracts.ts` | 165 | Contract roll, countdown, hold progress, HUD text |
| `src/engine/state.ts` | 146 | `ColonySimState`, `ColonySimClocks`, snapshot/restore, save mapping |
| `src/engine/headless.ts` | 67 | Full headless execution and command application |
| `src/engine/simulation.ts` | 54 | Shared logger (same RNG sites), sound cues, tech helper |
| `src/engine/commands.ts` | 50 | Toggle module, sell spice, sale price |
| `src/engine/construction.ts` | 34 | Construction progress and shared build duration |

`src/App.tsx` fell from 3108 to 1295 lines. The simulation body was replaced by one call plus
state application.

## 4. Key technical finding: authoritative input order

The original tick consumed random/clock inputs in two stages, and the second stage was ordered by
**React's update queue (hook order)**, not by call order:

1. synchronous body: construction logs → repair logs → repair dispatch → arrivals → contract roll
   → hazard damage → casualty detection;
2. deferred updaters, in hook order: workers → harvesters → weather → random events → economy;
3. deferred writes that landed after the economy update: casualty population decrement, then
   harvester deposits.

This is why the frozen tape shows `App.rand.22` (worker spawn check) before `App.rand.17` (random
event) in every tick. The extracted tick performs the same sequence. Preserving it is what makes
the frozen tape replay bit-exactly; an "atomic" retelling in call order would have changed RNG
consumption and broken parity. No gameplay arithmetic, clamp order or log point was changed.

## 5. Frozen B.3 reference versus final extracted browser

Isolated headless Chrome profile, built production bundle, frozen tape injected before document
load, capture stopped at tick 8.

| Metric | Frozen B.3 reference | Final extracted browser | Result |
| :--- | ---: | ---: | :--- |
| Authoritative ticks | 8 | 8 | exact |
| Committed states | 9 | 9 | all bit-identical |
| Random draws | 910 | 910 | exact values and order |
| Clock reads | 36 | 36 | exact values and order |
| Final state SHA-256 | `15e72474…a4ee82` | `15e72474…a4ee82` | equal |
| First divergence | — | — | `null` |
| Capture | complete, not truncated | complete, not truncated | 0 errors |

## 6. Frozen B.3 reference versus final headless execution

`src/engine/frozen-reference-parity.test.ts` starts from the browser's initial committed state,
consumes the recorded tape for the eight ticks and compares every committed state:

`✓ 8/8 ticks, 9/9 states, 23 random draws, 1 clock read` (the remaining 887 draws and 35 clock
reads are initialization inputs, accounted for separately).

## 7. Command and persistence parity

**Command parity (actual browser execution).** The simulation was paused, then 10 kg of spice was
sold through the Earth shuttle UI: spice 45 → 35, credits 220 → 241. `calculateSellSpiceRevenue(10,
false, false)` gives 2.125 ₡/kg and `Math.round` 21 ₡; `applySellSpice` removes exactly 10 kg and
adds exactly 21 ₡. The browser handler and the headless runner import the same two functions from
`src/engine/commands.ts`. `parity.test.ts` asserts the same reducer on independent inputs
(40 kg at 12 ₡/kg → 60 kg, 980 ₡).

**Browser save/load continuation (actual browser execution).** With the simulation paused, the
5-second autosave wrote the colony, the page was reloaded, and the restored committed state was
compared with the live state: all eight authoritative fields identical (same `sol`, same
`timeOfDay` 0.3858, same population, spice, modules, harvesters, patches, deposits, tech and
contract). The save record validated as `ColonySave` v1.

**Headless save/load continuation.** `persistence.test.ts` splits a 10-tick run at tick 4 through
`JSON.stringify` → `parseColonySave` → `simStateFromSave` and requires the resumed run to equal
the continuous run: stats, modules, harvesters and contract all deep-equal.

**Internal snapshot continuation.** `replay-and-continuation.test.ts` runs 4 ticks continuously
and 4 ticks through `snapshotColonyState` → `restoreColonyState`: deep-equal at every tick.

## 8. Targeted progression scenarios

`src/engine/progression.test.ts`, all starting from the captured initialized state:

| Scenario | Assertion | Result |
| :--- | :--- | :--- |
| Resource economy, 10 ticks | power/oxygen/water/food/ore/alloy clamped to capacity, morale 0–100, health 5–100, production and consumption > 0, clock advanced | PASS |
| Weather transition | forced dust-storm roll produces `dust_storm`, duration 40–90 s, solar output below an identical clear-weather tick | PASS |
| Harvester mining | cargo gain equals patch decrement, patch depleted | PASS |
| Population casualty | 20 s of zero oxygen removes one colonist and logs `Colonist Lost` | PASS |
| Earth contract hold | hold progress advances 0.5 s over 5 ticks, contract clock runs | PASS |

## 9. Remaining authoritative logic in App.tsx

`src/App.tsx` keeps only UI state and player-command handlers, which were never part of the tick:

- placement, upgrade, repair request, demolish, crew assignment, tech unlock
- harvester deploy / recall / auto / target / scrap / manual order
- Earth imports, contract accept / deliver, spice sale, weather cycle, new colony

These are command entry points; the shared reducers and cost helpers they call are already in
`src/engine` (`applyToggleModuleActive`, `applySellSpice`, `assignRepairWorker`,
`constructionDuration`, `rollContract`, `cycledWeather`). All RNG sites left in `App.tsx` are the
original command/log sites (`App.clock.2`, `App.clock.4`, `App.clock.5`, `App.rand.8`), unchanged.

No tick calculation remains in `App.tsx`, and no headless-only approximation exists.

## 10. Tests, types, build, resources

| Check | Result |
| :--- | :--- |
| `tsc --noEmit` | PASS |
| `vite build` | PASS |
| `parity.test.ts` | PASS |
| `replay-and-continuation.test.ts` | PASS |
| `frozen-reference-parity.test.ts` | PASS |
| `persistence.test.ts` | PASS |
| `progression.test.ts` | PASS |
| `observability.test.ts` | PASS |

- Browser executions: 6 sessions (B.4 baseline replay, two interim extracted-build replays,
  command parity, two persistence runs, final extracted-build replay); cumulative active
  simulation runtime ≈ 50 s (limit 180 s, 24 executions).
- Peak research-process memory: 86 MiB RSS / 11 MiB heap (limit 1 GiB).
- New retained evidence: this report and its manifest only, ≈ 12 KiB (limit 8 MiB). No fixture was
  rewritten or regenerated.
- New dependencies: none. Paid expenditure: $0.00.

## 11. Owner preservation

- Work happened only in an isolated git worktree on `experiment/mgl-ares-001b5`.
- Owner workspace `/workspace/chats/a200b7df0ffcc2c70d7cf42a` is unchanged at `c480f80`; the only
  untracked entry is the research worktree directory.
- No merge, deploy, release, force-push or change to another repository.

## 12. Blockers

None that prevent completion. Two limits are recorded for the Lab:

1. The browser parity suite uses the chat's cloud Chrome (no Chrome binary exists in the
   workspace). It executed the built production bundle in isolated profiles with cleared storage.
2. The frozen tape covers eight ticks. Longer reference windows do not exist in the repository, so
   progression beyond eight ticks is validated by scenario assertions and continuation tests, not
   by tape parity.

## 13. Verdict

**GO.**

Complete material extraction of the authoritative tick; one shared implementation for browser and
headless; full headless execution; exact parity against the frozen B.3 reference in both the
extracted browser (910 draws / 36 clock reads / 9 states) and headless (8/8 ticks); command,
snapshot and browser save/load continuation; focused tests, types and build pass; budgets and the
owner workspace are preserved.

This GO covers `b97f6abca94881b80b4ed21f5401f43df0d589de` only. Owner approval for merge, deploy or
release is separate and not implied. Independent Lab review is required.
