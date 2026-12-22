# Sponsored Products target review

Open **Ads > Targeting > Load targets** at `/ads/targeting`. Authenticated staff and owners can select eligible targets together. Selection clears on reload. Owners can confirm eligible proposals when enabled. With `AMAZON_USE_FAKE=true`, the same action returns synthetic examples without contacting Amazon.

## Server configuration

Use the existing production Ads credentials and membership checks (`ADS_PROFILE_ID`, matching `ADS_CAPTURE_EXPECTED_PROFILE_ID`, and `ADS_CAPTURE_EXPECTED_SELLER_ID`). The verified profile must be a US seller using USD and America/Los_Angeles. Sandbox reads are unavailable.

Set server-only `ADS_TARGETING_REPORTS` to a JSON array of objects containing `reportId`, `startDate` and `endDate`. Use the exact inclusive YYYY-MM-DD dates of previously authorized, completed reports. Configure one to six distinct reports, each at most 31 days, with no overlap. The app never requests report creation. Replace unavailable reports manually.

Each report must be unfiltered Sponsored Products `spTargeting`, grouped by `targeting`, DAILY, GZIP_JSON, with date, campaignId, adGroupId, keywordId, keywordType, matchType, clicks, cost and sales7d. The client checks metadata and download bounds, then reads enabled and paused campaigns, ad groups, keywords and positive targeting clauses. One load allows 90 seconds, 100,000 daily rows per report and 50 pages of 100 per entity list. Invalid scope, duplicate target days, incomplete reads or expired links close the review. No raw reports are persisted.

## Interpreting the preview

The default end is three Pacific calendar days ago. The start is three calendar months before that date, clamped to month end. Earlier observed dates in the configured reports can extend the review. Coverage lists dates with observations. Each row totals only its displayed dates. Missing days contribute no assumed zero, and an unreadable metric makes its total unknown. Sales and ACoS can change if a report was generated before seven full days elapsed after the included period closed.

Current bids come from fresh configuration. Only a verified automatic clause without a bid can inherit its exact ad group default. Enabled and paused targets can be selected when their identity and bids are verified. Ambiguous targets show unknown metrics and bids. With more than eight clicks and positive sales, the preview reduces bids by 35% at ACoS of at least 60%, and increases bids by 20% below 30%. It rounds once to cents and omits unchanged bids.

## Owner batch runbook

Apply migration 0049 before using this flow. In an isolated fake environment, load targets, select Close match and Pocket notebook, check their IDs and confirm once. Initially expect $0.95 to become $0.62 and $1.14 respectively. Reload to verify persistence in `ads_fake_bids`. The automatic clause now has its own bid. Its shared default stays unchanged. Staff can preview only.

Each owner review expires after ten minutes. Confirm at most 100 targets once. The server checks the selection against fresh proposals and the stored review. The database consumes the review, excludes overlapping target IDs and appends each intent in one transaction. Search `ads_write_log.change` by `kind = target-bid` and `batch`. The detail key is campaign:group:target, prices are cents, and scope identifies marketplace, profile and seller. Outcome records pair the provider interpretation with the current bid. Only matching explicit readback plus an indexed success counts as success.

After a timeout, partial response or interruption, use **Check unresolved bids** and **Reconcile batch**. Wait five minutes from the original attempt before reconciling. Reconciliation reads current configuration without a PUT. An exact original or intended bid can clear the hold, without proving which writer set it. Other or unverifiable configurations remain held. Investigate in the Ads console and check again. Never replay a request. Load a new review for any further change.

Keep server-only `ADS_TARGET_BID_WRITES` unset. Production requires the exact value `true` and separate approval after validation. The PUT contract follows [Amazon's discussion](https://github.com/amzn/ads-advanced-tools-docs/discussions/125) and migration guidance. Capture real 207 responses before relying on interoperability. There is no Amazon compare-and-swap. Console changes between read and PUT can be overwritten, and a delayed write may appear after readback. Keyword and clause PUTs can settle independently. No retry or rollback is attempted.
