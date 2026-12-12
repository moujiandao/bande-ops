# Release 1 Ads review and drafts is blocked on source evidence

The Ads page now refreshes live US product-ad coverage in isolated Supabase. The [authenticated walkthrough](PROGRESS.md#read-only-product-coverage-refresh) used a real coverage gap. Release acceptance still requires the existing Advertised Product report, matching Seller Central evidence, and comparison on membership, campaign state, spend and attributed sales.

## Evidence

- The [live US membership capture](PROGRESS.md#live-us-membership-capture) confirms Medical Basics US authorization and successful paginated Sponsored Products reads. The selected Advertised Product report ID and dates and the matching Seller Central reference are still missing.
- The [isolated browser journey](PROGRESS.md#coverage-snapshots-in-product-review) passed for staff on mobile and owner on desktop. It verified opening a draft from an internal coverage gap, saving, reopening, and suppressing gap actions after an incomplete snapshot. [Product review](PROGRESS.md#dated-product-performance) and [campaign budgets](PROGRESS.md#campaign-budget-review) were also tested with internal evidence. Those checks do not establish live account behavior.
- The [report transfer](PROGRESS.md#existing-product-report-capture) and [sample comparison](PROGRESS.md#seller-central-sample-comparison) passed local checks. The report response contract, attribution, and comparison still require real evidence. The report capture prototype remains uncommitted and disconnected from app sync.

## Unblock and first action

1. Identify an existing completed Sponsored Products Advertised Product daily report and its exact dates, plus the matching Seller Central reference for product-ad membership, campaign state, spend and attributed sales. Use the same profile, reporting timezone, date range and attribution basis. If budget exhaustion evidence is unavailable to this account, record budget review as unavailable.
2. Read the report into isolated Supabase and run the source adapters and reconciliation check with the retained membership capture, refreshing membership if needed. Resolve mismatches before publishing snapshots. Then repeat the desktop and mobile journey with a real gap and update the [acceptance evidence](PROGRESS.md#release-1-acceptance-evidence).

Production Supabase and live campaign records are outside the write scope. The release remains incomplete.
