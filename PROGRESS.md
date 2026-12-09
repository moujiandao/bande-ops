# Ads review and drafts progress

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
