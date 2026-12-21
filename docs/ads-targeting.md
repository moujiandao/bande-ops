# Sponsored Products target review

Open **Ads > Targeting > Load targets** at `/ads/targeting`. Authenticated staff and owners can select eligible targets together. Selection stays in the browser and clears on reload. The preview cannot publish bids. With `AMAZON_USE_FAKE=true`, the same action returns synthetic examples without contacting Amazon.

## Server configuration

Use the existing production Ads credentials and membership checks (`ADS_PROFILE_ID`, matching `ADS_CAPTURE_EXPECTED_PROFILE_ID`, and `ADS_CAPTURE_EXPECTED_SELLER_ID`). The verified profile must be a US seller using USD and America/Los_Angeles. Sandbox reads are unavailable.

Set server-only `ADS_TARGETING_REPORTS` to a JSON array of objects containing `reportId`, `startDate` and `endDate`. Use the exact inclusive YYYY-MM-DD dates of previously authorized, completed reports. Configure one to six distinct reports, each at most 31 days, with no overlap. The app never requests report creation. Replace unavailable reports manually.

Each report must be unfiltered Sponsored Products `spTargeting`, grouped by `targeting`, DAILY, GZIP_JSON, with date, campaignId, adGroupId, keywordId, keywordType, matchType, clicks, cost and sales7d. The client checks metadata and download bounds, then reads enabled and paused campaigns, ad groups, keywords and positive targeting clauses. One load allows 90 seconds, 100,000 daily rows per report and 50 pages of 100 per entity list. Invalid scope, duplicate target days, incomplete reads or expired links close the review. No raw reports are persisted.

## Interpreting the preview

The default end is three Pacific calendar days ago. The start is three calendar months before that date, clamped to month end. Earlier observed dates in the configured reports can extend the review. Coverage lists dates with observations. Each row totals only its displayed dates. Missing days contribute no assumed zero, and an unreadable metric makes its total unknown. Sales and ACoS can change if a report was generated before seven full days elapsed after the included period closed.

Current bids come from fresh configuration. Only a verified automatic clause without a bid can inherit its exact ad group default. Enabled and paused targets can be selected when their identity and bids are verified. Ambiguous targets show unknown metrics and bids. With more than eight clicks and positive sales, the preview reduces bids by 35% at ACoS of at least 60%, and increases bids by 20% below 30%. It rounds once to cents and omits unchanged bids.
