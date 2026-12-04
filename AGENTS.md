# AGENTS.md — Permanent Agent Instructions

This file is the single authoritative source of permanent instructions for every agent
working in this repository. It overrides ad-hoc instructions, chat context, summaries and
any other document. Where another file, prompt or note conflicts with a rule here, this
file wins and the conflict must be reported rather than silently resolved.

Amendments belong in this file. Do not create a separate governance document, and do not
edit or weaken a rule here to work around it.

Scope: every branch, every agent, all work on `ares_outpost` — the live game and every
experimental build, including experimental match engines.

## 1. Branch and baseline discipline

- All gameplay interventions must be implemented on isolated branches. Never on the
  default branch, never on another intervention's branch, and never one intervention
  spread across branches.
- Record the exact baseline commit and the exact candidate commit for every intervention,
  in the intervention's own record (branch notes and pull request): full 40-character
  SHAs. Branch names, tags or abbreviated hashes are not sufficient.
- Keep unrelated interventions isolated until each one has been independently validated
  (§2–§3). Do not bundle validated work with unvalidated work.
- A validated candidate is bound to its commit. Rebasing, amending, cherry-picking onto a
  different base, or any other change that produces a new candidate commit requires the
  intervention to be validated again against the recorded baseline.

## 2. Metaguard Lab validation

- Metaguard Lab must independently validate the actual candidate code against its
  recorded baseline. "Independently" means the Lab validates at the recorded candidate
  SHA that it checked out itself — not a summary, diff, plan or re-implementation, and
  not a run performed by the agent who wrote the intervention.
- Define validation criteria and falsifiers before executing any experiment. State what
  would count as success and what observation would prove the intervention wrong, in
  writing, beforehand. Criteria or falsifiers changed after results are seen invalidate
  the run.
- Passing implementation tests alone does not authorize merging. Unit, type, build or
  smoke tests are necessary evidence, never sufficient evidence.
- Validate intended improvements, regressions, unintended consequences and long-term
  behaviour where applicable — including steady state and long-run drift, not only the
  experiment window.
- Missing or unrun evidence is not a pass. An experiment that could not be executed is
  INCONCLUSIVE and cannot be treated as GO.

## 3. Combining interventions

- Validate combined interventions before merging. Individually validated interventions
  can interact; the combination is its own candidate and needs its own record, its own
  baseline and candidate SHAs, and its own validation before it lands.

## 4. Verdicts and approval

- Require an explicit Metaguard Lab verdict of **GO**, **REVISE** or **NO-GO** for every
  candidate. The verdict is recorded with its evidence references and the baseline and
  candidate SHAs. No verdict means no merge.
- Require explicit owner approval before merging, deploying or releasing. Owner approval
  is separate from and additional to a Lab GO; one never implies the other.
- A GO covers exactly the candidate commit it names. A new candidate commit voids it.
- A NO-GO or REVISE stays in force until a new candidate is validated and a new verdict
  is issued.

## 5. Research and approval tracks

- Maintain separate research and approval tracks for (a) the current game and (b)
  experimental match engines. Findings, verdicts and approvals in one track do not carry
  over to the other. Both tracks remain bound by §1–§4.

## 6. Evidence and research authorization

- Preserve existing evidence and research authorization requirements. Prior evidence
  records stay in force: do not delete, overwrite, truncate or regenerate them to make a
  candidate pass. New evidence is appended; existing evidence is immutable.
- Where a pre-existing evidence or authorization requirement is stricter than this file,
  the stricter requirement applies. Nothing here grants authorization that a prior
  requirement withholds.
- Every intervention record carries: branch, baseline SHA, candidate SHA, hypothesis,
  validation criteria, falsifiers, experiment environment and commands, raw results, Lab
  verdict, and owner approval.

## 7. Agent prohibitions

- Do not modify gameplay, run simulations, merge, deploy or release without the
  authorization required above. Documentation changes are not gameplay interventions and
  do not need a Lab verdict, but they still may not smuggle in gameplay changes.

## Reconciliation

At the time this file was created, the repository contained no AGENTS.md in the working
tree, in any branch or ref, or anywhere in its commit history (verified across all refs).
There were therefore no prior permanent rules to preserve, no duplicate rules to
consolidate and no conflicting instructions to flag. Every rule above is stated once, in
the section where it belongs, rather than repeated in several places.

If a prior set of permanent rules exists outside this repository, it is not in force
through this file until it is merged into this file. Merge it here — do not reintroduce a
second governance document.
