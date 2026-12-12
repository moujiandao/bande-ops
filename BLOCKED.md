# Release 1 Ads review and drafts still has open gates

The Ads page refreshes live US product-ad coverage and [reads the configured existing daily report](PROGRESS.md#daily-product-report-refresh) into isolated Supabase. The [authenticated walkthrough](PROGRESS.md#read-only-product-coverage-refresh) used a real coverage gap. The [scope-matched Console comparison](PROGRESS.md#sponsored-products-console-reconciliation) matched membership, campaign state, spend and attributed sales for one live sample.

## Evidence

- The [live US membership capture](PROGRESS.md#live-us-membership-capture) confirms Medical Basics US authorization and successful paginated Sponsored Products reads.
- The [isolated browser journey](PROGRESS.md#coverage-snapshots-in-product-review) passed for staff on mobile and owner on desktop. It verified opening a draft from an internal coverage gap, saving, reopening, and suppressing gap actions after an incomplete snapshot. [Product review](PROGRESS.md#dated-product-performance) and [campaign budgets](PROGRESS.md#campaign-budget-review) were also tested with internal evidence. Those checks do not establish live account behavior.
- The [daily report refresh](PROGRESS.md#daily-product-report-refresh) verified live dashboard ingestion for November 15–21, 2026. An authenticated user can refresh the approved existing report. A newer report must be separately made available to advance the reporting dates.
- [Dated live budget evidence](PROGRESS.md#budget-and-stock-source-verification) establishes a minimum of two distinct exhaustion days for the reconciled campaign. The recommendation remains unavailable pending current stock and demand evidence and a verified snapshot publisher. Sourced search-term suggestions and evidence of existing targets and negatives remain open.

## Unblock and first action

1. Check authorized Ads sources for search-term suggestions and existing targets and negatives. Record unavailable evidence explicitly.
2. To enable live budget suggestions, obtain a current, authorized inventory and demand snapshot in isolated Supabase, verify that it supports additional demand for every advertised SKU, and connect it with dated budget evidence and mature campaign totals. Update the [acceptance evidence](PROGRESS.md#release-1-acceptance-evidence) after each verified milestone.

Production Supabase and live campaign records are outside the write scope. The release remains incomplete.
