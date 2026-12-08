# MGL-ARES-001B — Behavioural Parity Report

## 1. Parity Results (Zero Tolerance)
| Check | Reference Source | Tolerance | Result |
| :--- | :--- | :--- | :--- |
| Fixture SHA-256 (`r1`, `r2`) | `docs/lab/evidence/init_and_progression_r{1,2}.json` | Exact | **PASS** |
| Save/Load Continuation (`snapshot` → `restore`) | Committed `ColonySimState` from `r1` | Exact (`deepStrictEqual`) | **PASS** |
| Construction Progress (`computeConstructionUpdates`) | `src/App.tsx:914-926` formula on `r1` modules | Exact (`0` IEEE-754 delta) | **PASS** |
| Player Commands (`applyToggleModuleActive`, `applySellSpice`) | `r1` `modules` & `stats` | Exact (`0` delta) | **PASS** |
| Observability Unit Suite (`observability.test.ts`) | `src/lab/observability.ts` | Exact | **PASS** |
| TypeScript & Vite Build | `tsc --noEmit` + `vite build` | 0 errors | **PASS** (217ms) |

## 2. Remaining Parity Gaps (for `MGL-ARES-001B.2`)
- Full tick-by-tick replay parity of the remaining `App.tsx` tick body (resource deltas, weather, harvesters, contracts) awaits extraction of those remaining sub-transitions into `src/engine/`.
