# Ads review and drafts progress

## Standing test and live-data boundary

Brian's instruction applies to all remaining work: use isolated Supabase for every draft save, settings change, sync, migration and browser test. Live verification is limited to authorized Amazon Ads reads, with results stored only in the isolated environment. Do not write to production Supabase or change live Amazon Ads records.

## 2026-12-09

- Created `feat/ads-review-drafts` from `origin/main` at `0722bff` in an isolated worktree. Copied the untracked growth PRD and source research into the worktree.
- Inspected the Ads client, sync, existing campaign metrics, auth guards and operational RLS conventions. The real campaign metrics client throws and the existing metrics mirror contains no date range. Product-ad membership and targeting mirrors are absent.
- Checked environment variable names in the primary checkout's `.env` and `.env.local` without reading values into output. Neither contains `ADS_CLIENT_ID`, `ADS_CLIENT_SECRET`, `ADS_REFRESH_TOKEN` or `ADS_PROFILE_ID`. The new worktree has no `.env.local`. Other environments have not been checked.
- Live Ads reconciliation and captured production responses remain unverified. Do not interpret missing membership or reporting data as zero or lack of coverage.
- Added a coverage classifier and focused tests for incomplete snapshots, parent/ad states, unknown SKU associations and confirmed auto/manual coverage. A read-only reviewer found that an unrelated paused ad with unknown SKU could incorrectly hide coverage. Fixed it and added regression cases.
- Lint, TypeScript, 608 tests, production build and instruction checks passed. The initial build failed because Turbopack rejected a dependency symlink; `npm ci` inside the worktree resolved it. npm reported 23 dependency audit findings (11 moderate, 10 high, 2 critical); no dependency changes were made.
- Next: implement the review and draft workflows with explicit evidence availability, then verify the database policies, authenticated browser journey and full checks. Capture real API responses before implementing external parsers.

## Draft workflow in progress

- Added a local migration for operational drafts, a catalog-to-draft entry point, a saved drafts list, and editable draft forms. Product coverage and performance explicitly remain unknown because their source mirrors do not exist yet.
- Review identified unsafe first-save retries, loss of unsaved edits on stale-version errors, and stale automatic naming after changing targeting. Updated retry reconciliation, preserved controlled form values on errors, and updated generated names on targeting changes. Added validation, unauthenticated action and stale-version tests. Follow-up review is pending.
- Follow-up review identified retry ambiguity after an update and names left on the old SKU. Added reconciliation against the next stored version and automatic name updates on SKU edits. The targeted action tests pass; add explicit retry and form preservation tests before completing this slice.
- An isolated PostgreSQL instance applied migration 0025 and verified authenticated insert/update, actor/version stamping and denial of anonymous reads. The first run lacked the Supabase `auth` schema usage grant in the test setup; adding that grant let the checks pass. The instance was stopped. Full Supabase role coverage remains unverified.
- Lint, TypeScript, build, instruction checks and the 610-test suite passed before the latest retry and form changes. Draft changes remain uncommitted pending complete tests, browser verification and review.
- Next: complete retry and form tests and authenticated desktop/mobile browser verification, then build captured-source Ads membership and mature reporting. Live Ads reconciliation still requires account access and captured responses.

## Draft workflow checkpoint

- Added tests for retries after lost insert and update responses, plus a mounted form test for generated names and preserving edits after a conflict. Retry read failures now have their own error message. Follow-up code review passed with notes, including the need for an authenticated browser run.
- Added `supabase/tests/0025_ads_campaign_drafts.sql` and passed it against isolated PostgreSQL with Supabase-like roles. This checks authenticated draft writes, version conflict, actor stamping and anonymous denial. The local database was stopped.
- TypeScript, lint, 616 tests, build and instruction checks passed. The draft page has not yet been verified through an authenticated browser and is not a completed release. Ads membership, reporting, templates, settings, and recommendations still need work.

## Isolated browser checkpoint

- Started a separate local Supabase project on ports 57521/57522, applied all migrations, and created a test staff user and catalog product. Playwright confirmed unauthenticated `/ads` redirects to login, then exercised product to draft, save and reload with real server actions and Supabase on desktop and at 390×844. Mobile also confirmed the explicit unavailable coverage/performance message and generated manual campaign name, with no page-level horizontal overflow.
- An initial mobile attempt timed out because the browser was already signed in and `/login` redirected; navigating directly to Ads succeeded. The test used an empty membership/reporting state, not a simulated failed sync. Owner/staff comparison and the completed Ads review journey remain unverified. Test services were stopped and local test data removed with the Supabase instance.
- Next: implement membership/report ingestion from captured external responses when access is available, plus configurable thresholds, eligibility and naming, then verify complete and failed sync paths. The existing UI explicitly reports unavailable data until then.

## Naming and eligibility checkpoint

- Added shared campaign and ad-group templates with `{sku}` and `{targeting}` fields, saved template snapshots on drafts, and per-SKU exclusions with a reason. Existing drafts without snapshots retain their names when fields change. Product and preference reads page through the source and fail visibly on an incomplete page.
- Review caught literal replacement edge cases, missing saved-template snapshots, truncated eligibility lists and unhelpful exclusion errors. Corrected these and added focused tests. Read-only reviewers passed the revised naming and eligibility logic with a note that pagination deserves dedicated regression tests.
- Playwright against isolated Supabase verified saving templates, exclusion validation and persistence, new draft naming, saved-template behavior after reload, and restoring eligibility at 390×844 and 1440×900. No page-level overflow was observed. Local services and data were stopped and removed.
- Isolated PostgreSQL verified preference RLS, actor stamping and exclusion reason constraints. Full TypeScript, lint, 626 tests, production build and instruction checks passed. Migrations 0025/0026 overlap numbers used on the unmerged Product Research branch; coordinate migration numbering when integrating both branches.
- Remaining: live membership and dated performance sources, product aggregation, mature waste and budget signals, configurable thresholds, evidence and release acceptance. Live Ads credentials and captured responses remain unavailable in the checked environments.

## Review thresholds checkpoint

- Added saved, optional minimum spend, clicks and out-of-budget days. The UI explains that they will apply when product-level review becomes available. Existing campaign flags still use the existing ACOS setting.
- Added source-independent review signal logic for complete, fresh and mature evidence. Waste requires matching zero purchases and zero sales plus both configured thresholds. Budget review requires efficient sales, an explicit supply-sufficiency signal and repeated budget exhaustion. Contradictory or unknown evidence produces no signal. This logic and the saved thresholds are not yet wired to product reporting.
- Read-only review caught inconsistent metrics and insufficient stock evidence, both corrected with targeted tests. Threshold UI review caught an implication that settings already affected current flags; copy now identifies their future availability.
- Isolated Supabase Playwright verified threshold save/reload and pending edits on desktop and mobile. A SQL test verified authenticated writes, actor stamp, constraints and anonymous denial. Services were stopped. TypeScript, lint, 634 tests, build and instruction checks passed.
- Next: obtain approved Ads API access and capture representative responses, implement membership and dated reporting, connect the signal logic and thresholds to the actual product review, then verify full and failed sync paths against Seller Central. The prior product coverage UI remains explicitly unavailable until then.

## Product aggregation checkpoint

- Added a source-independent product-day aggregation contract. It requires complete report coverage, a single marketplace, profile, currency, attribution basis and date range. Missing rows, duplicate product-ad/day identities, invalid dates, mismatched scope, unknown metrics and numeric overflow return unknown. True zero values are retained. Shared campaign budgets are not apportioned to products.
- Read-only review identified false-zero and mixed-report risks in the initial draft. Corrected both and added regression cases. A follow-up review passed with the explicit remaining gap that no live adapter yet verifies report completeness or reconciliation.
- Checked the active process environment for the four Ads credential names. All are absent. No live request was made. TypeScript, lint, 637 tests, build and instruction checks passed.
- Next: build and verify the source adapter using captured authorized Ads responses when credentials are available, wire the persisted thresholds and aggregation into the product review, and perform the requested live reconciliation. All test writes and captured results must use isolated Supabase.

## Product review composition

- Added an internal product-review composition that combines coverage, product-grain totals, and configured signals while keeping shared campaign budgets out of product calculations. It returns the reporting window, source scope, freshness and maturity with the totals. Excluded products, stale or incomplete membership, and provisional or incomplete reports do not produce actions.
- Read-only review identified missing membership freshness and missing metadata in the initial composition. Both were corrected with targeted regression cases. The follow-up review passed with the remaining requirement that the future source adapter establish freshness and scope from real reports.
- TypeScript, lint, 640 tests, build and instruction checks passed. This is an internal composition and is not yet wired to the Ads page. Asked Brian where the authorized Ads credentials are available, without requesting secrets in chat.

## Draft targeting details checkpoint

- Added optional bidding strategy and keyword/product targeting notes to campaign drafts. These are saved operational details and do not create Amazon targets. Existing drafts remain readable with empty fields.
- Read-only review identified retry and form-reset gaps. Added tests for populated retry reconciliation, reopening existing values and repeated failed saves, and preserved both select fields after errors. Follow-up review passed.
- Authenticated desktop and mobile Playwright runs against isolated Supabase saved and reopened the new fields with no page-level overflow. Services were stopped. TypeScript, lint, 643 tests, build and instruction checks passed.
- Remaining draft work includes structured targets, evidence-backed keyword discovery and saved default strategies. Product review still needs real membership/report sources, freshness verification and live reconciliation.
