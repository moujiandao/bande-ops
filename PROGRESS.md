# Ads review and drafts progress

## 2026-12-09

- Created `feat/ads-review-drafts` from `origin/main` at `0722bff` in an isolated worktree. Copied the untracked growth PRD and source research into the worktree.
- Inspected the Ads client, sync, existing campaign metrics, auth guards and operational RLS conventions. The real campaign metrics client throws and the existing metrics mirror contains no date range. Product-ad membership and targeting mirrors are absent.
- Checked environment variable names in the primary checkout's `.env` and `.env.local` without reading values into output. Neither contains `ADS_CLIENT_ID`, `ADS_CLIENT_SECRET`, `ADS_REFRESH_TOKEN` or `ADS_PROFILE_ID`. The new worktree has no `.env.local`. Other environments have not been checked.
- Live Ads reconciliation and captured production responses remain unverified. Do not interpret missing membership or reporting data as zero or lack of coverage.
- Added a coverage classifier and focused tests for incomplete snapshots, parent/ad states, unknown SKU associations and confirmed auto/manual coverage. A read-only reviewer found that an unrelated paused ad with unknown SKU could incorrectly hide coverage. Fixed it and added regression cases.
- Lint, TypeScript, 608 tests, production build and instruction checks passed. The initial build failed because Turbopack rejected a dependency symlink; `npm ci` inside the worktree resolved it. npm reported 23 dependency audit findings (11 moderate, 10 high, 2 critical); no dependency changes were made.
- Next: implement the review and draft workflows with explicit evidence availability, then verify the database policies, authenticated browser journey and full checks. Capture real API responses before implementing external parsers.
