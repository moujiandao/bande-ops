# Release 1 Ads review and drafts still has open gates

The Ads page refreshes live US product-ad coverage in isolated Supabase. The [authenticated walkthrough](PROGRESS.md#read-only-product-coverage-refresh) used a real coverage gap. A [mature daily Advertised Product report](PROGRESS.md#authorized-daily-report) was captured, and the [scope-matched Console comparison](PROGRESS.md#sponsored-products-console-reconciliation) matched membership, campaign state, spend and attributed sales for one live sample.

## Evidence

- The [live US membership capture](PROGRESS.md#live-us-membership-capture) confirms Medical Basics US authorization and successful paginated Sponsored Products reads.
- The [isolated browser journey](PROGRESS.md#coverage-snapshots-in-product-review) passed for staff on mobile and owner on desktop. It verified opening a draft from an internal coverage gap, saving, reopening, and suppressing gap actions after an incomplete snapshot. [Product review](PROGRESS.md#dated-product-performance) and [campaign budgets](PROGRESS.md#campaign-budget-review) were also tested with internal evidence. Those checks do not establish live account behavior.
- The [report capture and replay](PROGRESS.md#authorized-daily-report) verified the API response contract and daily observation mapping for November 15–21, 2026. The captured report has yet to drive the dashboard through a verified ingestion path.
- Live campaign budget exhaustion and stock support remain unverified. Sourced search-term suggestions and evidence of existing targets and negatives remain open.

## Unblock and first action

1. Wire the verified daily report into the scoped product-performance snapshot in isolated Supabase. Check report-date maturity, numeric zero versus missing data, and stale and incomplete handling through Ads review.
2. Check authorized sources for direct budget exhaustion, stock support, search-term suggestions, existing targets and negatives. Record unavailable evidence explicitly. Update the [acceptance evidence](PROGRESS.md#release-1-acceptance-evidence) after each verified milestone.

Production Supabase and live campaign records are outside the write scope. The release remains incomplete.
