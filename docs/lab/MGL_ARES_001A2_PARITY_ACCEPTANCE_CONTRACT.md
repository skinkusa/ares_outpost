# MGL-ARES-001A.2 — Parity Acceptance Contract (for MGL-ARES-001B)

**Frozen Subject SHA:** `c480f8094d71b03b38eaa2113322e795b5ab89cf`

## 1. Exact Parity Requirements (Zero Tolerance)
Subsequent structural extraction (`MGL-ARES-001B`) must achieve **exact bit-for-bit / value-for-value parity** on:
- **Integers:** `sol`, `population`, `maxPopulation`, `modules.length`, `harvesters.length`, `medicalBayCount`, `rocketLaunchSeq`, `shuttleArrivalSeq`.
- **Booleans & Categoricals:** `weather.type`, `module.isActive`, `harvester.state`, `harvester.miningTarget`, `techNode.unlocked`, `contract` status, `deposit.depleted`.
- **Ordering & Inputs:** Authoritative event ordering, player command ordering, authoritative RNG draw count and sequence, authoritative clock inputs, tick progression, and all threshold-dependent decisions (e.g., blackout, critical O2/water/food alerts, storm damage).

## 2. Floating-Point Parity Policy
- **Default Requirement:** **Exact floating-point parity** (`delta === 0`) for all continuous inventories (`oxygen`, `water`, `food`, `powerStored`, `spice`, `ore`, `alloy`, `credits`, `morale`, `colonistHealth`, `timeOfDay`).
- **Exception Process:** Universal tolerances (such as the previously suggested `1e-9`) are **not** automatically adopted. Any non-zero tolerance must be **field-specific**, technically justified (e.g., documented IEEE-754 associativity change), and explicitly approved by Metaguard Lab prior to candidate validation.

## 3. Save/Load Continuation Parity
- `restoreColonyState(snapshotColonyState(S))` stepped for `N` ticks must match un-snapshotted `S` stepped for `N` ticks with zero divergence across all authoritative fields.
