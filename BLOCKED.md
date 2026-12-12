# Release 1 Ads review and drafts is blocked on source evidence

The Ads page refreshes live US product-ad coverage in isolated Supabase. The [authenticated walkthrough](PROGRESS.md#read-only-product-coverage-refresh) used a real coverage gap. A [mature daily Advertised Product report](PROGRESS.md#authorized-daily-report) is also captured. Release acceptance still requires a matching Seller Central reference and comparison on membership, campaign state, spend and attributed sales.

## Evidence

- The [live US membership capture](PROGRESS.md#live-us-membership-capture) confirms Medical Basics US authorization and successful paginated Sponsored Products reads.
- The [isolated browser journey](PROGRESS.md#coverage-snapshots-in-product-review) passed for staff on mobile and owner on desktop. It verified opening a draft from an internal coverage gap, saving, reopening, and suppressing gap actions after an incomplete snapshot. [Product review](PROGRESS.md#dated-product-performance) and [campaign budgets](PROGRESS.md#campaign-budget-review) were also tested with internal evidence. Those checks do not establish live account behavior.
- The [report capture and replay](PROGRESS.md#authorized-daily-report) verified the API response contract and daily observation mapping for November 15–21, 2026. The Ads Console Products view showed the same dates, but its Sales tooltip says attribution varies by campaign type. That view has yet to prove a comparable, complete sample. The captured report has not been published to the dashboard.

## Unblock and first action

1. Obtain a Seller Central or Ads Console reference scoped to Medical Basics US Sponsored Products, November 15–21, 2026, and a matching reporting timezone and seven-day click attribution basis. Collect product-ad membership and campaign states in an agreed observation window. If budget exhaustion evidence is unavailable to this account, record budget review as unavailable.
2. Run the [sample comparison](PROGRESS.md#seller-central-sample-comparison) with the retained daily report and scoped membership capture, refreshing membership by read if needed. Resolve mismatches before publishing verified snapshots in isolated Supabase and updating the [acceptance evidence](PROGRESS.md#release-1-acceptance-evidence).

Production Supabase and live campaign records are outside the write scope. The release remains incomplete.
