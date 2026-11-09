# Feature documentation index

Produced by a full project audit on **2026-11-01** covering all 100 routes, 171 source files, 26 migrations and 5 edge functions of Nepal Sport League.

Read in this order:

| # | Document | What it answers |
|---|---|---|
| 1 | [MASTER_FEATURE_INVENTORY.md](MASTER_FEATURE_INVENTORY.md) | Every feature, its status, what is missing, priority, evidence |
| 2 | [COMPLETION_TRACKER.md](COMPLETION_TRACKER.md) | Per-feature progress through discover → audit → implement → test → verify |
| 3 | [FULLY_WORKING_FEATURES.md](FULLY_WORKING_FEATURES.md) | What is verified and how |
| 4 | [PARTIALLY_IMPLEMENTED_FEATURES.md](PARTIALLY_IMPLEMENTED_FEATURES.md) | What works, what is missing, exact completion work |
| 5 | [INCOMPLETE_FEATURES.md](INCOMPLETE_FEATURES.md) | Unfinished workflows and what remains |
| 6 | [BROKEN_FEATURES_AND_BUGS.md](BROKEN_FEATURES_AND_BUGS.md) | 30 defects: symptom → root cause → fix → verification |
| 7 | [MISSING_ESSENTIAL_FEATURES.md](MISSING_ESSENTIAL_FEATURES.md) | What the product cannot ship without |
| 8 | [NEW_FEATURE_RECOMMENDATIONS.md](NEW_FEATURE_RECOMMENDATIONS.md) | Optional enhancements, deliberately not implemented |
| 9 | [FEATURES_NEEDING_UPDATES.md](FEATURES_NEEDING_UPDATES.md) | Working features that need modernisation |
| 10 | [BLOCKED_AND_MANUAL_TASKS.md](BLOCKED_AND_MANUAL_TASKS.md) | Exact commands for everything AI cannot do here |
| 11 | [IMPLEMENTATION_AND_TEST_REPORT.md](IMPLEMENTATION_AND_TEST_REPORT.md) | Changed files, executed checks, before/after |
| 12 | [PRODUCTION_READINESS_REPORT.md](PRODUCTION_READINESS_REPORT.md) | Release verdict and checklist |

## TL;DR

* **30 defects fixed**, 6 dead/duplicate screens removed or rebuilt, 3 navigation flows repaired, admin mutations moved onto audited RPCs.
* **typecheck, lint, tests and the schema-contract check all pass.**
* **Still not production-ready**: 8 migrations are unapplied (including the one that defines the team-admin promotion RPC), no authenticated end-to-end run has ever been recorded, and no signed build exists. See [BLOCKED_AND_MANUAL_TASKS.md](BLOCKED_AND_MANUAL_TASKS.md).
