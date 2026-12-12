# Release 1 Ads review and drafts still has open gates

The Ads page refreshes live US product-ad coverage and [reads the configured existing daily report](PROGRESS.md#daily-product-report-refresh) into isolated Supabase. The [authenticated walkthrough](PROGRESS.md#read-only-product-coverage-refresh) used a real coverage gap. The [scope-matched Console comparison](PROGRESS.md#sponsored-products-console-reconciliation) matched membership, campaign state, spend and attributed sales for one live sample.

## Evidence

- The [live US membership capture](PROGRESS.md#live-us-membership-capture) confirms Medical Basics US authorization and successful paginated Sponsored Products reads.
- The [isolated browser journey](PROGRESS.md#coverage-snapshots-in-product-review) passed for staff on mobile and owner on desktop. It verified opening a draft from an internal coverage gap, saving, reopening, and suppressing gap actions after an incomplete snapshot. [Product review](PROGRESS.md#dated-product-performance) and [campaign budgets](PROGRESS.md#campaign-budget-review) were also tested with internal evidence. Those checks do not establish live account behavior.
- The [daily report refresh](PROGRESS.md#daily-product-report-refresh) verified live dashboard ingestion for November 15–21, 2026. An authenticated user can refresh the approved existing report. A newer report must be separately made available to advance the reporting dates.
- Live campaign budget exhaustion and stock support remain unverified. Sourced search-term suggestions and evidence of existing targets and negatives remain open.

## Unblock and first action

1. Check authorized sources for direct budget exhaustion and stock support. If a defensible exhaustion signal is unavailable, record the gap and keep the recommendation unavailable.
2. Check authorized sources for search-term suggestions and existing targets and negatives. Record unavailable evidence explicitly. Update the [acceptance evidence](PROGRESS.md#release-1-acceptance-evidence) after each verified milestone.

Production Supabase and live campaign records are outside the write scope. The release remains incomplete.
