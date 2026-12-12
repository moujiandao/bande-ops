# Release 1 Ads review and drafts still has open gates

The Ads page refreshes live US product-ad coverage and [reads the configured existing daily report](PROGRESS.md#daily-product-report-refresh) into isolated Supabase. The [authenticated walkthrough](PROGRESS.md#read-only-product-coverage-refresh) used a real coverage gap. The [scope-matched Console comparison](PROGRESS.md#sponsored-products-console-reconciliation) matched membership, campaign state, spend and attributed sales for one live sample.

## Evidence

- The [live US membership capture](PROGRESS.md#live-us-membership-capture) confirms Medical Basics US authorization and successful paginated Sponsored Products reads.
- The [isolated browser journey](PROGRESS.md#coverage-snapshots-in-product-review) passed for staff on mobile and owner on desktop. It verified opening a draft from an internal coverage gap, saving, reopening, and suppressing gap actions after an incomplete snapshot. [Product review](PROGRESS.md#dated-product-performance) and [campaign budgets](PROGRESS.md#campaign-budget-review) were also tested with internal evidence. Those checks do not establish live account behavior.
- The [daily report refresh](PROGRESS.md#daily-product-report-refresh) verified live dashboard ingestion for November 15–21, 2026. An authenticated user can refresh the approved existing report. A newer report must be separately made available to advance the reporting dates.
- [Dated live budget evidence](PROGRESS.md#budget-and-stock-source-verification) establishes a minimum of two distinct exhaustion days for the reconciled campaign. [The stock gate](PROGRESS.md#current-stock-evidence-for-budget-review) now reads current FBA mirrors and verifies the enabled SKU set. It was exercised with isolated FBA test rows. [The isolated publisher](PROGRESS.md#budget-evidence-publisher) replayed the verified campaign inputs and preserved freshness. The live recommendation still needs authorized current stock and demand evidence. [Existing targets and negatives](PROGRESS.md#existing-targets-and-negatives) render in drafts using live Ads data. The [search-term source check](PROGRESS.md#search-term-source-checkpoint) confirmed shared ad-group scope and found an unresolved spend discrepancy. Sourced suggestions remain open.

## Unblock and first action

1. Provide an existing completed US Sponsored Products Search term report with Daily grain for November 15–21, 2026 and explicit seven-day metrics, or authorize one report for that window. Retrieve it into isolated Supabase and compare campaign and ad-group scope and metrics before exposing suggestions. Keep shared ad-group observations out of SKU-level performance.
2. To enable live budget suggestions, obtain a current authorized stock and demand snapshot in isolated Supabase, with matching FBA source provenance and membership for every enabled SKU. Replay the scoped publisher with a mature report and dated Amazon budget evidence for the same window. A repeatable source for dated budget evidence remains open. Update the [acceptance evidence](PROGRESS.md#release-1-acceptance-evidence) after each verified milestone.

Production Supabase and live campaign records are outside the write scope. The release remains incomplete.
