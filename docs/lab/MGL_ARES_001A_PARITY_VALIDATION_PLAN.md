# MGL-ARES-001A — Behaviour-Preservation & Parity Validation Plan

## 1. Reference Implementation
The unmodified `origin/main` (`c480f8094d71b03b38eaa2113322e795b5ab89cf`) browser simulation serves as the authoritative reference for Slice 1 (`MGL-ARES-001B`).

## 2. Capture & Replay Strategy
1. **Deterministic Input Recording (Pre-Extraction):** Capture an initial colony snapshot, a fixed sequence of `Math.random()` outputs (tape), fixed clock timestamps, and a scripted player command sequence (e.g., build solar, vaporator, scrubber, dispatch harvester, trade spice).
2. **Tick-by-Tick Trace:** Record `stats`, `modules`, `harvesters`, `weather`, and `spicePatches` after each tick over a bounded horizon (e.g., 100 ticks / 2 Sols).
3. **Post-Extraction Parity Replay:** Feed the exact same initial snapshot, random tape, clock tape, and command sequence into `src/engine/stepColonyTick()` + `applyPlayerCommand()`.

## 3. Parity Criteria & Tolerances
- **Exact Parity Required (0 tolerance):** Integer counts (`sol`, `population`, `maxPopulation`, `modules.length`, `harvesters.length`, `weather.type`, tech unlock flags, contract state, and event ordering).
- **Floating-Point Tolerance (`<= 1e-9`):** Continuous resource inventories (`oxygen`, `water`, `food`, `powerStored`, `spice`, `ore`, `alloy`, `credits`) and `timeOfDay`, justified solely by IEEE-754 addition ordering if sub-expressions are refactored. Any divergence `> 1e-9` is a parity failure.
- **Save/Load Continuation Parity:** `restoreColonyState(snapshotColonyState(S))` stepped for `N` ticks must match un-snapshotted `S` stepped for `N` ticks identically.

## 4. Resource Accounting Invariants (Open System)
- No `NaN`, `Infinity`, or unexplained negative inventory (`< 0` after clamping).
- Every resource delta is explicitly attributable to module production/consumption, harvester delivery, Earth trade/contract, or environmental hazard.
- All inventories respect `[0, maxCapacity]` clamping rules.
