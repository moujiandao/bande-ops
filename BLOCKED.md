# Release 1 Ads review and drafts is blocked on source evidence

The Ads page and draft workflow were verified in isolated Supabase. The release still requires an authorized US Ads sample, comparable Seller Central evidence, and an authenticated walkthrough that starts from a real coverage gap. Without these inputs, the capture adapters cannot be verified and the dashboard has no verified live snapshots to show.

## Evidence

- The active process has no Ads client ID, client secret, refresh token, or profile ID. It also has no independently confirmed profile, seller account, or existing report ID. The [source checks](PROGRESS.md#ads-source-evidence-check) and [contract review](PROGRESS.md#amazon-ads-contract-check) record the separate checks of local configuration, deployment linkage, and existing response captures. They found no usable credential source or response fixture.
- The Bande Ops Login with Amazon profile has its Ads scope assigned and its registered privacy notice is live. The [authorization follow-up](PROGRESS.md#amazon-ads-authorization-follow-up) records the remaining advertiser consent and credential check. Publishing the notice did not issue a refresh token.
- The [isolated browser journey](PROGRESS.md#coverage-snapshots-in-product-review) passed for staff on mobile and owner on desktop. It verified opening a draft from an internal coverage gap, saving, reopening, and suppressing gap actions after an incomplete snapshot. [Product review](PROGRESS.md#dated-product-performance) and [campaign budgets](PROGRESS.md#campaign-budget-review) were also tested with internal evidence. Those checks do not establish live account behavior.
- The [capture store](PROGRESS.md#local-membership-capture), [report transfer](PROGRESS.md#existing-product-report-capture), and [sample comparison](PROGRESS.md#seller-central-sample-comparison) passed local security, transport or normalized-input checks. Read-only review left the actual provider response contract and pagination unverified. The capture and parsing changes remain uncommitted and disconnected from app sync.

## Unblock and first action

1. Identify the approved local secret source (a path or secret-manager entry name) and the expected US Ads profile and seller account. Keep secret values out of chat and Git.
2. Identify an existing completed Sponsored Products advertised-product daily report and its exact dates, plus the matching Seller Central reference for product-ad membership, campaign state, spend and attributed sales. Use the same profile, reporting timezone, date range and attribution basis. If budget exhaustion evidence is unavailable to this account, record budget review as unavailable.
3. Verify the profile, capture authorized membership and report reads into an isolated Supabase database, and run the source adapters and reconciliation check against those captures. Resolve mismatches before publishing snapshots. Then repeat the desktop and mobile journey with a real gap and update the [acceptance evidence](PROGRESS.md#release-1-acceptance-evidence).

Production Supabase and live campaign records are outside the write scope. The release remains incomplete.
