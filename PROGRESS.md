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

## Pagination investigation

- Fetched `origin` and confirmed the branch remains seven commits ahead and zero behind current `origin/main` (`0722bff`).
- Added and tested a paginated-read helper for changing counts and failed pages. Read-only review found a remaining same-count insert/delete race in offset pagination: a SKU can be skipped across requests while the reported count stays constant. Reverted the incomplete helper. Existing product and SKU preference pagination has this unresolved race and cannot establish a complete snapshot under concurrent changes.
- Next: implement and test a consistent database snapshot for these reads in isolated Supabase, preserving RLS and testing datasets above the API row limit. This is independent of the pending Ads credentials. Continue source integration once authorized credentials and captured responses are available.

## Consistent product snapshot

- Replaced the two offset-paginated catalog and exclusion reads with one security-invoker SQL statement. It uses one database snapshot and returns a scalar JSON array, avoiding PostgREST's row limit. A failed or malformed RPC leaves product data unavailable.
- Isolated PostgreSQL regression checks covered 1,201 products, exclusion mapping, marketplace separation, and authenticated versus anonymous function access. The first local run needed the catalog read grant that Supabase supplies by default. A real isolated Supabase/PostgREST RPC returned all 1,201 rows, and an authenticated mobile browser showed the exclusion on the final product. Local services were stopped.
- Read-only code review passed with a note to verify PostgREST, which the subsequent isolated API test did. TypeScript, lint, 643 tests, production build and instruction checks passed. A full 1,201-row page took approximately four seconds to render in the local development server; pagination for presentation may be needed as the catalog grows.
- Remaining: live Ads membership and performance ingestion, connecting product review and thresholds, failed-sync visibility, complete desktop/mobile review flow, and Seller Central reconciliation. Credentials remain pending.
- The initial commit hook failed on a malformed generated `.next/dev/types/validator.ts` after development-server use. Clearing the generated `.next` directory and rerunning TypeScript, lint, all 643 tests, build and instruction checks passed. Retry the commit with hooks enabled.

## Campaign metric notice

- The existing campaign metrics mirror lacks reporting dates and attribution maturity. Added a visible notice that its flags and suggestions are provisional and do not use the product review thresholds. Existing campaign controls remain in place.
- TypeScript, lint, 643 tests, build and instruction checks passed. An authenticated isolated Supabase browser run confirmed the notice is visible with a campaign on desktop and mobile. Test services were stopped. Live source verification and product-level review remain open.

## New draft defaults

- Added optional saved bidding strategy, daily budget and default bid for new drafts. Existing drafts retain their own values, including unset values. The operator can edit each new draft before saving.
- Read-only review found a select-reset risk and missing workflow tests. Fixed select restoration and added authentication, validation, persistence-failure and form tests. Follow-up review passed. Isolated PostgreSQL verified permissions, constraints and actor stamping.
- Authenticated Playwright runs on mobile and desktop against isolated Supabase confirmed saved defaults prefill new drafts and later changes do not overwrite an existing draft. The test services were stopped. TypeScript, lint, 649 tests, build and instruction checks passed.
- Live Ads membership/reporting, recommendations and reconciliation remain open. The defaults are draft-only and do not change Amazon Ads.

## Ads source evidence check

- Searched workspace files for Sponsored Products product-ad and advertised-product report captures, including `spAdvertisedProduct`, `advertisedSku`, and `/sp/productAds/list`. Found no captured responses. No Ads credentials are present in the previously checked process environment or primary checkout environment files.
- The pending credential question remains the next dependency for the source adapter and live reconciliation. Once an authorized local environment path and US profile are available, make read-only Ads calls, capture and sanitize actual responses, store any test data only in isolated Supabase, then implement and verify parsing and reporting against Seller Central. Do not change live Ads or production Supabase.

## Structured draft targets

- Manual drafts can now store keyword match types and product ASINs as editable target rows. Validation rejects duplicate targets, malformed ASINs, invalid types, more than 50 entries, and manual targets on automatic drafts. Existing draft notes remain intact. These entries are operator-authored and do not publish to Amazon.
- Read-only review found direct database validation, retry reconciliation and failed-form-reset gaps. Added database constraints and focused regression tests, then obtained a passing follow-up review. Isolated PostgreSQL checked direct malformed writes and targeting constraints.
- Authenticated isolated Supabase browser checks saved and reopened a phrase keyword and ASIN on mobile, then removed a target and saved on desktop. The first browser attempt used a nonmatching label selector; the corrected selector passed. The mobile check exposed target-editor overflow, which was fixed and rechecked. Test services were stopped.
- TypeScript, lint, all 653 tests, production build and instruction checks passed. Keyword suggestions, existing target conflicts and product performance still need verified Ads sources.

## Owner and staff verification

- Added an isolated Supabase SQL regression test using distinct owner and staff profiles. The owner creates a draft and exclusion, staff can read and edit the shared draft and see the exclusion, and the owner sees the staff edit. Anonymous draft reads are denied. All test data rolls back.
- Added server-action regression cases for owner and staff draft saves. Authenticated browser testing with separate isolated accounts confirmed an owner-created draft can be edited by staff, staff do not see the campaign pause control, and the owner does. No Amazon action was executed. Isolated services were stopped.
- TypeScript, lint, 655 tests, build and instruction checks passed. Live Ads source access, real report ingestion, full review and Seller Central reconciliation remain open.

## Amazon Ads contract check

- Checked Amazon's published [Sponsored Products v3 OpenAPI](https://d1y2lf8k3vrkfu.cloudfront.net/openapi/en-us/dest/SponsoredProducts_prod_3p.json). Coverage requires paginated `POST /sp/productAds/list`, `/sp/adGroups/list` and `/sp/campaigns/list`, each using its entity-specific v3 media type. Product ads carry ad, group and campaign IDs plus state, and seller SKU is optional in the schema. Campaigns carry `targetingType` (`AUTO` or `MANUAL`); the existing normalized campaign type does not yet preserve it.
- Amazon's [offline reporting OpenAPI](https://d1y2lf8k3vrkfu.cloudfront.net/openapi/en-us/dest/OfflineReport_prod_3p.json) includes a `SponsoredProductsAdvertisedProductDailyReport` example using `spAdvertisedProduct`, daily granularity, `GZIP_JSON` and `groupBy: ["advertiser"]`. Its documented columns include `adId`, `advertisedSku`, `date`, `clicks`, `cost`, `purchases7d`, `sales7d` and `attributedSalesSameSku7d`. The example is a request contract, not a captured account response or proof of account access.
- Next: obtain the authorized Ads credential location, capture actual paginated membership and report responses, then verify the contract, attribution basis and report completeness against the US profile. Keep captured data and all writes in isolated Supabase. No live call was made in this check.
- Checked both the primary and Ads worktrees for a Vercel deployment link. Neither has `.vercel/project.json`, and the `vercel` CLI is not available on PATH. This provides no additional route to an authorized Ads profile or captured responses.
- Searched non-example `.env` files under the local workspace by variable name only, excluding dependencies and Git directories. No file contained all four required Ads configuration names. No values were printed and no live call was made.
- Prototyped a read-only membership capture into the local Docker database and reviewed it before any live request. Review found that container name and port alone did not establish isolation, the selected profile and marketplace were not verified, empty results could be mistaken for a valid capture, and the prototype duplicated the existing Ads transport. Discarded the prototype. A usable capture must establish the target database identity, verify the US Ads profile and account scope, reuse the shared retry/client path, and keep empty or partial results unverified. Credentials and captured responses remain unavailable.

## Advertised-SKU sales

- Extended the internal product-day calculation to retain total ad-attributed sales and same-SKU sales separately. Missing or inconsistent same-SKU values remain unknown without erasing otherwise complete total sales. No Ads report adapter or UI uses this calculation yet.
- Read-only review passed with the requirement that the future adapter confirm both fields use the same attribution window against captured reports. TypeScript, lint, 656 tests, build and instruction checks passed. Live source access remains pending.

## SKU economics

- Added operator-entered selling price, landed cost, Amazon fees and other variable costs per sellable unit. Saved break-even ACOS uses integer cents; any missing component remains unknown. The result is not yet connected to product Ads recommendations.
- Read-only review caught stale overwrites, retry ambiguity and a form-version race. Added version-checked writes, exact retry reconciliation and a stable action-state version, with targeted tests. Follow-up review passed. Isolated PostgreSQL verified privileges, actor stamping, constraints and stale updates.
- Authenticated isolated Supabase browser checks verified the 40% calculation, consecutive saves, and a two-editor conflict preserving unsaved inputs on mobile and desktop. The first repeated-save browser attempt exposed stale success feedback; it was corrected and rechecked. Local services were stopped. TypeScript, lint, 665 tests, build and instruction checks passed.
- The authorized Ads credentials and captured reports remain necessary to use these costs in product-level review and reconcile results with Seller Central.

## Draft evidence dates

- Added an optional operator-entered date range alongside draft rationale and evidence source. Dates must both be valid and ordered; the interface explicitly says the dates are not verified against an Ads report. Existing drafts retain an empty range.
- Read-only review requested form and database coverage; added both and the follow-up review passed. Isolated Supabase verified valid, missing, partial and reversed ranges. An authenticated browser saved and reopened dates on mobile and desktop. Isolated services and test data were stopped and removed.
- TypeScript, lint, all 669 tests, build and instruction checks passed. Ads membership/report ingestion, product-level review, and live Seller Central reconciliation remain open pending authorized credentials and captured responses.

## Release 1 acceptance evidence

Use this table against the [PRD testing decisions](issues/ops-growth-prd.md#testing-decisions-and-release-acceptance). Review the current feature worktree against the latest main before any future integration.

| Release requirement | Current evidence and remaining check |
| --- | --- |
| Live US reconciliation for membership, campaign state, spend and attributed sales | **Verified for the selected sample.** The [Console comparison](#sponsored-products-console-reconciliation) matched one US product ad and its campaign, with exact spend and attributed sales for November 15–21, 2026. Shared campaigns, disabled entities, and ambiguous absences remain covered by the linked regression checks, outside this live sample. |
| Compare shared campaigns, multiple ads per SKU, disabled ads, absence, incomplete sync, late attribution and true zeros | **Verified with retained captures and isolated state changes.** The [captured report replay](#product-review-target-lookup-and-captured-edge-cases) compared per-SKU totals from raw rows for a shared campaign and a SKU with 17 ads. Browser checks distinguished disabled membership, reported zero, and missing performance. Provisional and incomplete sources suppressed recommendations in isolated tests. |
| Product page shows coverage, mature waste and budget opportunities with supporting evidence | **Partially verified.** The [Ads page](app/(app)/ads/page.tsx) renders [live membership](#read-only-product-coverage-refresh) and [live dated product metrics and mature waste](#daily-product-report-refresh). [Live dated budget evidence](#budget-and-stock-source-verification) establishes repeated exhaustion for the reconciled campaign. The lower bound renders with simulated stock support in isolation. [Current stock validation](#current-stock-evidence-for-budget-review) now uses isolated FBA mirrors and matches current membership. The [isolated publisher](#budget-evidence-publisher) verified one reconciled campaign end to end. An authorized live stock and demand snapshot and a repeatable source for dated budget evidence remain open. |
| A real coverage gap leads to a saved and reopened draft, with templates, collisions, suggestions and required fields checked | **Partially verified.** The [real coverage-gap walkthrough](#read-only-product-coverage-refresh) passed on desktop and mobile. [Naming](#naming-and-eligibility-checkpoint), [draft name descriptors](#draft-name-descriptors), [defaults](#new-draft-defaults), [targets](#structured-draft-targets), [evidence dates](#draft-evidence-dates) and [campaign name check](#campaign-name-check) cover prefill, validation, and exact campaign-name checking. [Existing targets and negatives](#existing-targets-and-negatives) were verified with live Ads data in drafts and [on product review](#product-review-target-lookup-and-captured-edge-cases). The [search-term explorer](#scoped-search-term-exploration) and [verified live ASIN placements](#live-product-placement-exploration) provide editable keyword and product candidates with date and group evidence. The [date-scope recheck](#console-search-term-date-scope-recheck) reconciled aggregate and per-ad spend, sales and purchases. The [full Console capture](#complete-dated-search-term-capture) and [ranked search-term review](#ranked-search-term-review) verify mature term evidence and draft selection within the shared ad-group window. A repeatable API report feed remains open. |
| Authenticated access and applicable RLS, including anonymous, owner and staff behavior | **Verified for drafts, membership, existing target reads, and product report refresh.** See [draft roles](supabase/tests/0033_ads_roles.sql), [refresh actions](app/(app)/ads/actions.test.ts), [membership SQL](supabase/tests/0040_ads_refresh_membership.sql), [product report SQL](supabase/tests/0041_ads_refresh_product_report.sql), and [target evidence roles](#existing-targets-and-negatives). Repeat for later writers. |
| TypeScript, lint, tests, build and agent instructions | **Passed for the [draft name descriptor milestone](#draft-name-descriptors).** All 794 application tests and 20 isolated Supabase SQL suites passed. See also the [consolidated release audit](#consolidated-release-candidate-audit). |

See [remaining release gates](BLOCKED.md) for search-term and live budget evidence.

## Economics on product review

- The product table shows the saved break-even ACOS for each SKU, alongside the account target. Missing costs remain unknown. Coverage and observed performance still require Ads membership and reports.
- [Isolated database checks](supabase/tests/0036_ads_review_economics.sql) verified the complete, partial and missing cases, marketplace separation and anonymous denial. The earlier 1,201-product snapshot regression also passed.
- Authenticated Playwright at 390 and 1,440 pixels verified a 25% account target, a 40% break-even ACOS for a costed product, and unknown values for the uncosted SKU and missing performance. The first browser assertion accidentally matched both product names by substring. The corrected selector passed. Isolated services were stopped and test data removed.
- Read-only review passed with a note about non-finite targets. The new summary renders a non-finite target as unavailable.

## Membership reads in progress

- Reused the existing scoped Ads transport for raw campaign, ad-group and product-ad list pages. The reader carries the environment, profile, requested states and the collection interval. It rejects missing lists, repeated IDs or tokens, changing supplied totals and final counts that disagree with a supplied total.
- The regression tests cover a profile mismatch before network I/O and an HTTP failure through the scoped campaign list transport. Static review flagged the remaining absence of captured pagination success and partial-response cases. The changes remain uncommitted pending that review evidence.
- Next: verify the configured profile is the intended US seller account, collect the actual pages in isolated Supabase and verify their contents, pagination and state coverage. Only then use that evidence to validate SKU coverage and connect it to the review page.

## Product-ad association

- [Normalized membership tests](lib/ads/membership.test.ts) cover explicit SKU matching, a unique ASIN, conflicting identifiers, repeated ad IDs, and contradictory parent links. The join stores the campaign, group and ad IDs for later review.
- Static review found that reading every catalog row can still leave unknown ASINs or omit seller SKUs. ASIN-only matching now requires both a catalog known to cover the seller SKU universe for the marketplace and known ASINs across that catalog. The FBA-derived mirror alone cannot establish that coverage.
- The join works on normalized rows. Live membership reads, account and marketplace verification, and dashboard wiring remain open.

## Profile preflight for membership reads

- The raw reader now takes the approved Ads profile ID, seller account ID and environment. It uses the [Profiles API contract](https://d3a0d0y2hgofx6.cloudfront.net/openapi/en-us/profiles/3-0/openapi.yaml) to verify profile ID, US marketplace, USD and seller account before any entity request. Each client keeps one configuration for the token and all pages.
- The transport tests verify early rejection of a mismatched configured profile or environment and that a Profiles HTTP failure stops all membership reads. Read-only review flagged the successful Profiles response and list pagination as unverified. The raw reader stays uncommitted pending captured response evidence.
- No account request was made. Obtain the approved credential source and expected Ads account identifiers, then capture the verified profile and membership pages into isolated Supabase. Use the matching Seller Central view or export for reconciliation.

## Campaign name check

- Operators can check an exact campaign name against synced campaigns and other saved drafts in the draft editor. The check is advisory and scoped to the current marketplace. It identifies a partial lookup separately from a complete lookup with no match.
- Isolated desktop and mobile Playwright runs verified campaign and draft matches, disappearance of results after an edit, a name without matches, and exclusion of the saved draft itself. Review found no blocking issues. Added regressions for unauthenticated lookups, partial failures and an edit during an outstanding lookup. Services and test records were removed afterward.
- The check uses the existing campaign mirror. Fresh membership, ad-group and report coverage still depend on the authorized Ads source.

## Coverage snapshots in product review

- The [coverage snapshot tests](lib/ads/coverage-snapshot.test.ts) exercise auto/manual gaps and suppression for excluded SKUs, incomplete, empty, expired and malformed snapshots. The UI opens draft links with the missing targeting type prefilled. Snapshot freshness comes from the publisher's explicit expiry.
- Review initially found empty-result and cross-profile read gaps. The follow-up passed after empty successful captures were disallowed and direct reads restricted. The server verifies a session before selecting only the configured marketplace, profile and source. [Isolated SQL tests](supabase/tests/0037_ads_membership_snapshots.sql) verified service-role ingestion, empty-result rejection and denial of direct authenticated reads/writes and anonymous reads. Two early attempts preceded migration startup. The checks passed after the migrations finished.
- Playwright used internal normalized rows in isolated Supabase. A signed-out visit redirected to login, mobile staff and desktop owner opened the missing manual draft, saved it and reopened it. Updating the snapshot to incomplete suppressed the coverage-gap link and displayed Unknown at both widths. Other profile and source records were present and ignored. Local services and test data were removed.
- Still needed: a verified membership publisher using authorized Ads responses and a real Seller Central reconciliation.

## Dated product performance

- Scoped product report snapshots now drive SKU spend, total attributed and same-SKU sales, clicks, purchases and ACOS. Mature review flags require usable coverage and saved policy thresholds. Comparable mature waste is ranked by spend. Budget review remains at campaign grain.
- Review caught a final-day boundary issue and an expired provisional report that omitted one status. Fixed both. [Report regression tests](lib/ads/product-report-snapshot.test.ts) check premature pulls, stale and provisional status, true zero, missing SKU rows and duplicate or mixed-scope observations. [Isolated SQL tests](supabase/tests/0038_ads_product_report_snapshots.sql) verified raw table access is limited to the service role and empty complete reports are rejected.
- Authenticated Playwright at 390 and 1,440 pixels verified the $23 waste candidate ranks above $10, reported zero sales display as $0.00, and an absent observation stays Unknown. Changing the isolated snapshot to provisional and then stale preserved the reported figures and removed its recommendation. The isolated project and test data were removed.
- The snapshot expects the authorized publisher to establish Amazon's report calendar, final-day close, attribution maturity, profile, and coverage. No live publisher or Seller Central reconciliation was verified by this check.

## Campaign budget review

- The page ranks campaign-grain candidates by reported out-of-budget days and then attributed sales. It requires in-target ACOS, at least two qualifying days (or the higher saved threshold), and current stock support for every advertised SKU. It displays the shared daily budget once per candidate.
- [Regression tests](lib/ads/budget-review.test.ts) verify maturity, gaps in stock evidence, repeated exhaustion, duplicate campaigns and current budget/state corroboration. [Isolated SQL checks](supabase/tests/0039_ads_budget_review_snapshots.sql) covered empty success rejection and direct role permissions. Authenticated Playwright at 390 and 1,440 pixels showed one $50 shared budget with 3 out-of-budget days, 20% ACOS against a 25% target, and two supported SKUs. An isolated mirror update to paused suppressed the still-unexpired candidate.
- Follow-up review passed after requiring the current mirror to agree with the snapshot budget and campaign state. If an external change succeeds but the existing campaign sync fails, the stale mirror can continue corroborating until expiry. Campaigns beyond the legacy mirror query's row limit are suppressed as insufficient evidence.
- The first full lint run flagged reading the clock during render. The snapshot loader now captures its read time and the render uses that value.
- Amazon describes out-of-budget events and time in budget in its [Sponsored Products budget guide](https://advertising.amazon.com/library/guides/sponsored-products-budget-best-practices). This does not establish API access to either signal for the authorized account. The live publisher must verify direct exhaustion, eligible advertised SKUs, current supply and maturity before publishing any recommendation.

## Raw membership mapping in progress

- The uncommitted v3 membership adapter maps documented campaign, ad-group and product-ad fields to the internal SKU association model. Required identities fail closed, unknown states or targeting remain unknown, and seller SKUs are preserved exactly. It requires the catalog marketplace to match the capture. Empty entity lists cannot certify an absence.
- The profile preflight retains its raw response with the captured pages for isolated fixture verification. Raw data is not displayed or published, and the mapping itself does not mark the lists complete.
- Read-only review confirmed the remaining gate is captured response evidence. No authorized capture was available, so transport and mapping are uncommitted. Run the adapter against those captures first, confirm requested states can support absence, then wire the isolated membership publisher and retain linked evidence.

## Local membership capture

- `node --conditions=react-server scripts/ads-membership-capture.mjs --check-isolation` loads the existing Ads client and round-trips an internal test record in a fresh, networkless Supabase Postgres container. It publishes no ports, accepts no production database URL, verifies the container identity, and removes the test container afterward. The first two attempts exposed Vite's server-only condition and the pinned image's process wrapper. Both were corrected.
- The separate `--capture` mode requires approved Ads credentials in the parent process and independent expected values in `ADS_CAPTURE_EXPECTED_PROFILE_ID` and `ADS_CAPTURE_EXPECTED_SELLER_ID`. It rejects fake or sandbox mode, then verifies the account with Amazon before membership reads. Its database and Docker child processes receive no Ads credentials. Successful raw capture is retained only in the isolated container; failed capture is discarded. The runner prints no raw provider response.
- Read-only review found the first isolation check verified only the row count. It now compares the round-tripped JSON and verifies exact equality. No Amazon request was made. The capture runner remains in the uncommitted capture slice until authorized profile and list responses verify the transport and mapping.

## Existing product report capture

- The local runner adds `--capture-report`: an existing Advertised Product daily report ID and its expected dates are supplied through `ADS_CAPTURE_REPORT_ID`, `ADS_CAPTURE_REPORT_START` and `ADS_CAPTURE_REPORT_END`, alongside the authorized profile and seller scope. The only report operations are GET metadata and GET the completed file. No live report request is created.
- The [report capture code](lib/ads/product-report-capture.ts) checks the expected report type, date range, product grain and required seven-day columns against the [Amazon reporting contract](https://d1y2lf8k3vrkfu.cloudfront.net/openapi/en-us/dest/OfflineReport_prod_3p.json). It downloads only from the documented North America storage host, without Ads credentials or redirects, bounds compressed and decoded sizes and omits the signed URL from stored metadata.
- The [file transfer tests](lib/ads/product-report-capture.test.ts) use an internal compressed marker to verify exact bytes, credential-free transfer and rejection of unsafe origins, invalid sizes and truncation. The CLI isolation check passed with the generic capture table. Review flagged successful Amazon metadata and report compatibility as unverified. The capture stays uncommitted and disconnected from dashboard reports until verified with real responses in isolated Supabase.

## Advertised-product row mapping

- The private capture now retains exact gzip bytes and a separate mapping result. The mapper checks required SKU and ad identities, USD, the requested dates and duplicate ad-days. It carries purchased sales for the advertised SKU separately from total attributed sales and leaves missing numeric values unknown.
- Review identified precision loss in ordinary JSON number parsing. The local capture uses the Node runtime's JSON reviver source to retain the original money, count and numeric ID tokens before conversion. [Scalar tests](lib/ads/advertised-product-rows.test.ts) cover exact cents, reported zero and rejected sub-cent or overflowing values without inventing Ads rows. Empty or unmappable rows cannot supply a normalized result.
- The mapper stays uncommitted. Captured report rows, actual currency/attribution fields, and Seller Central totals are still required before publishing product performance. No live Ads activity or production database writes were performed.

## Seller Central sample comparison

- The [comparison helper](lib/ads/reconcile-sample.ts) consumes normalized evidence from each source. It first checks the US profile, date range, USD, timezone and attribution basis. It compares membership by product-ad ID, campaign states once per shared campaign, and exact spend and attributed sales by SKU. Missing or unresolved data remains unverified. Differences in amount retain the cents from both sources for review in the isolated environment.
- Review caught that two pre-attribution reports could falsely pass by agreeing at zero. The helper now requires both report generation times to be after a cutoff established from the source report calendar and attribution basis. [Normalized regression cases](lib/ads/reconcile-sample.test.ts) cover mature zeros, missing metrics, shared campaigns, explicit absence, paused ads, inconsistent values, early pulls and scope mismatches.
- These checks have no external input or write access. Running the comparator on an authorized live API sample and comparable Seller Central data in isolated Supabase remains an open release gate.

## Release handoff

- [BLOCKED.md](BLOCKED.md) records the missing source inputs, the acceptance criteria they prevent verifying, and the first isolated action after access is available. The worktree retains the uncommitted capture slice for review against actual responses.

## Amazon Ads authorization follow-up

- On December 12, 2026, the registered [privacy notice](https://bande-ops.vercel.app/privacy) became publicly accessible. The Bande Ops Login with Amazon profile has an allowed return URL and the Amazon Ads application has the campaign-management scope assigned. Advertiser consent and a usable refresh token for the intended US seller account remain unverified.
- Rechecked the current process, the primary checkout's `.env` and `.env.local`, and the Release 1 checkout for the capture runner's `ADS_*` variables. None supplied the required credentials or the expected profile, seller, or report identifiers. No secret values were printed and no Ads request was made.
- Fetched `origin/main`. The privacy-only commit adds the public notice and its proxy matcher and tests. Its paths do not overlap with the Ads release or the uncommitted capture work. The live reconciliation remains unverified. After advertiser consent is available through an approved local secret source, verify the US profile and capture the existing completed report and comparable Seller Central evidence using isolated Supabase.

## Product ad details

- The product review expands current membership evidence into product-ad, ad-group and campaign IDs and configuration states. It keeps unresolved parent IDs out of the display and detects repeated ad IDs across the full snapshot, including contradictions between SKUs. Records without entity IDs still support the existing coverage display, with an explicit notice when their details cannot be shown.
- Read-only review caught the original parent-link and cross-SKU duplicate issues. Both were fixed and passed follow-up review. [Regressions](app/(app)/ads/product-membership-details.test.tsx) cover distinct entity states, missing and duplicate IDs, and suppression of unverified parents.
- Authenticated Playwright at 390 and 1,440 pixels verified that each SKU reveals only its own ads, hides an unverified parent, and still opens, saves and reopens a manual draft from the coverage gap. Signed-out visits redirected. With the same isolated membership snapshot marked incomplete, both widths hid details and coverage-gap actions while retaining generic draft creation.
- Lint, all 725 tests, instruction checks, production build and explicit TypeScript checking passed. The browser run used internally normalized observations in isolated Supabase. The real profile, report, existing targets and negatives, and search-term suggestions remain unverified.

## Live US membership capture

- The operator completed Amazon consent. The local form initially returned HTTP 403 because its referrer policy produced a null Origin on browser form submissions. The loopback form was corrected to accept verified same-origin submissions, and the exchange saved credentials to the ignored, owner-readable local env file.
- A fresh token exchange and a scoped Profiles read verified Medical Basics US, USD, the US marketplace and seller account type. The Ads capture runner first stopped before network I/O because Ads defaults to sandbox. Re-running with explicit production Ads reads and no application database credentials succeeded.
- The runner captured paginated campaign, ad-group and product-ad lists and round-tripped the responses in networkless local Supabase Postgres. In that capture, the v3 mapper normalized every product-ad row with an explicit SKU and known parent states. Raw responses and counts stay in the isolated capture store. This verifies transport and normalization; Seller Central agreement and live dashboard ingestion remain open.
- Next: identify an existing Advertised Product daily report for this profile and obtain the matched Seller Central evidence. Read the report into isolated Supabase and compare the four release-gate fields before publishing verified snapshots.

## Read-only product coverage refresh

- The first read-only review blocked the refresh despite passing local unit and SQL checks. The account and source checks established the Amazon scope but did not constrain the generic Supabase admin URL. The live action had not run. The next pass added an explicit loopback database guard before provider access, with a regression for a hosted Supabase URL.
- Follow-up review cleared the guard for live verification after independently confirming that the loopback endpoint belonged to the disposable local Supabase project. The refresh has a separate button from campaign metrics, requires an authenticated owner or staff session and configured live profile identity, and makes only membership list reads. It expires coverage after 24 hours. A newer incomplete attempt suppresses new recommendations and retains the last complete snapshot and its timestamp.
- The SQL tests reapplied the final migration on local Supabase and verified service-role-only execution, preservation of the last successful snapshot, and rejection of a late older response. Action tests verified unauthenticated refusal, owner and staff access, and skipping refresh for unsupported source or database configuration.
- The [Ads page](app/(app)/ads/page.tsx) refreshed real Medical Basics US membership from an owner session at 1,440 pixels. The desktop owner and staff at 390 pixels each opened a draft from a real gap, checked prefilled targeting, edited, saved, and reopened it. The same isolated snapshot was then marked incomplete through the RPC. Both widths showed the two timestamps, hid the stale membership details and gap links, and retained generic draft creation. A signed-out visit redirected to login. Report and budget evidence were outside this milestone.
- All 730 tests, lint, agent instructions, production build and TypeScript checks passed on the membership milestone. The unverified report prototype remains outside the commit. Live payloads and saved drafts from verification remained in isolated Supabase.

## Existing report discovery

- Checked the published [Sponsored Ads v3 reporting contract](https://d1y2lf8k3vrkfu.cloudfront.net/openapi/en-us/dest/OfflineReport_prod_3p.json). Its only read operation is `GET /reporting/reports/{reportId}` and requires an existing ID. Checked Amazon's [Unified API collection](https://github.com/amzn/ads-advanced-tools-docs/blob/main/postman/Amazon_Ads_Unified_API.postman_collection.json) as a separate route. Its Reports operations are create, delete, and retrieve by known ID. Neither checked interface provides report discovery, so there is no reason to retry through either.
- Amazon documents [existing report history in Ads Console](https://advertising.amazon.com/help/GK3JZZE5QLTF8U8A). The earlier console observation found a legacy report history, but did not establish that its ID can be retrieved through the v3 API or that its dates, grain, and attribution match the acceptance sample. No report was created or API endpoint guessed.
- The next action is to return browser control, open existing report history for Medical Basics US, and inspect the report type, dates, and available download. Preserve any account evidence only in isolated Supabase. Check the existing report ID against its documented API contract before attempting exact spend and attributed sales comparison.

## Existing report history verified

- Reopened Ads Console under Medical Basics. Unified Reporting displayed no reports. The legacy Sponsored Ads report center showed two US Sponsored Products Advertised Product reports. Both report settings specified Summary. The newer completed run covered January 1 through February 28, 2026 and ran March 3, before a seven-day attribution window could close for its final day. The other completed run was from 2021.
- Tried one scoped v3 metadata GET for the newer observed run ID. Amazon returned HTTP 404. The console still exposes a legacy download action, but a summary file cannot supply the daily sample. No new report, report subscription, or campaign change was requested.
- The existing console reports do not unblock the live Product Ads sample. Obtain a completed daily report for Medical Basics US with an API-readable ID, dates old enough for the intended attribution window, and matching Seller Central evidence. A request to generate a new one-time report needs separate authorization under the current read-only scope.

## Authorized daily report

- Brian authorized one new Sponsored Products Advertised Product report. The approved sample covers November 15 through 21, 2026. The [Amazon reporting contract](https://d1y2lf8k3vrkfu.cloudfront.net/openapi/en-us/dest/OfflineReport_prod_3p.json) supports daily grain and the requested seven-day attribution columns.
- Initial preflight review caught a report ID validation problem and missing behavioral verification. No report was submitted. The corrected one-shot runner requires a string ID and persists only allowlisted response fields. The next preflight checks duplicate suppression, profile mismatch, and redaction before the live request.
- The first live submission returned HTTP 400 and no job ID. The runner kept the status but discarded the error detail, so the exact cause is unknown. Amazon's [Advertised Product request example](https://github.com/amzn/ads-advanced-tools-docs/discussions/132) omits the optional campaign-status filter. The second approach uses that filter-free shape and only necessary comparison columns. It can run only after the confirmed HTTP 400, and any response diagnostics stay in isolated Supabase. A known successful or ambiguous request prevents another submission.
- The filter-free request was accepted. The returned job ID and allowed metadata are stored in the networkless capture database. Read-only polling confirmed the job advanced from pending to processing for the intended dates. The US Products view in Ads Console is set to November 15–21 and exposes Spend and Sales for comparison when the report is ready.
- The same job completed. The read-only report adapter verified its ID, profile and date range, downloaded the original file using the approved storage endpoint, and saved the gzip and normalized observations in networkless Supabase. The stored metadata excludes the signed URL.
- Replaying the captured bytes produced the same normalized observations with exact spend and attributed-sales cents. The sample included a reported zero and nonzero sales. Running the parser against mutations of an actual provider row rejected a duplicate ad-day, a different currency, and a date outside the period. The downloaded report was generated after the seven-day attribution window for the selected dates.
- Read-only review cleared the report capture after checking the isolated evidence. All 741 tests, lint, TypeScript, production build, and agent instruction checks passed. The one-time submission helper is local to this verification and is outside the application. The capture runner accepts an existing report ID and only performs reads from Amazon.
- The Console Products view's Sales tooltip says attribution varies by campaign type. Obtain a reference explicitly limited to Sponsored Products and confirm the report timezone and seven-day click attribution, then compare the retained sample. The API capture alone does not establish Seller Central agreement or activate dashboard performance.

## Sponsored Products Console reconciliation

- The aggregate Products view did not lock the attribution basis. The comparison moved to the Ads tab of a US Sponsored Products ad group identified by the same numeric ad-group ID in the API. Clearing the active-status filter allowed the archived records to be considered. The selected SKU and ASIN uniquely identified the ad in that group. The Console uses an opaque ad ID, which is retained with the crosswalk in isolated Supabase.
- The ad-level date control displayed November 15–21, 2026. The Console and API showed matching product-ad membership, campaign state, spend, and attributed sales in the scoped comparison. Amazon documents [seven-day last-click attribution for Sponsored Products sellers](https://advertising.amazon.com/help/GX7KDKHMWQYMJ385) and the [profile timezone for date-based Campaign Manager and reporting](https://d3a0d0y2hgofx6.cloudfront.net/openapi/en-us/profiles/3-0/openapi.yaml). The captured US profile reported `America/Los_Angeles`.
- The first invocation of the repository comparator stopped before evaluation because the Vite verifier had no `@` alias. Its scope and observation interval checks had already passed. The retry uses the same isolated evidence with the workspace alias used by the capture runner.
- The retry ran the [repository comparator](lib/ads/reconcile-sample.ts) and matched one product ad, its campaign state, and both money fields exactly. The current membership observations came from the same Pacific calendar day. The performance interval was November 15–21, 2026, in both sources, and both sources were checked after the seven-day click window closed. The sample is scoped to one ad in an ID-matched ad group, with membership tied by the exact ad group and unique SKU/ASIN. The result, ad ID crosswalk and exact values are retained in isolated Supabase. This verifies the live sample gate. The next milestone is to wire the mature report into the product-performance snapshot and verify it through the Ads page.

## Daily product report refresh

- The first code review found two paths to incorrect freshness: an incomplete legacy snapshot could be mislabeled as the last complete report, and a generation timestamp without an offset could parse differently across hosts. No live app refresh had run. Add a last-complete provenance marker and require an offset in the provider timestamp before repeating review and applying the revised migration to the isolated instance.
- Follow-up review cleared both fixes. The refresh uses the account's verified Pacific reporting calendar, handles both DST transitions, and requires an explicit offset on the generation timestamp. Freshness lasts 24 hours from actual report generation. Reading the same job again does not extend the expiry. The database preserves the previous complete report after a failed attempt and refuses late attempts and older generations.
- The authenticated action is enabled only for the verified live profile, a loopback database, and a configured existing report ID with its dates. It reads the completed job without creating a report and writes only normalized observations to a service-role-only RPC. The isolated [SQL checks](supabase/tests/0041_ads_refresh_product_report.sql) verified writer permissions and preservation of the successful snapshot.
- Playwright used the approved real November 15–21 report. The owner refreshed it at 1,440 pixels and the staff user opened the result at 390 pixels. Both showed the reconciled SKU, true zero, absent SKU as Unknown, and mature zero-purchase waste. The isolated snapshot matched every normalized observation in the retained live capture.
- Separate incomplete, stale and provisional states were simulated using disposable isolated copies of the same report. At both widths the page retained historical figures, displayed the appropriate status, and suppressed waste recommendations. The original report capture remains intact in its separate isolated database. All 754 tests, lint, TypeScript, production build and instruction checks passed.

## Budget and stock source verification

- Amazon's [Sponsored Products contract](https://d1y2lf8k3vrkfu.cloudfront.net/openapi/en-us/dest/SponsoredProducts_prod_3p.json) defines latest evaluated budget usage and average percentage of time in budget for a dated period. Neither response promises a count of distinct days out of budget. The approved daily Advertised Product report does not contain such an event count.
- The first read-only review found no evidence that the temporary probe would reject the wrong profile or write exclusively to the verified isolated database. No budget read was made. The follow-up runs the probe in memory against retained live membership and product report inputs, using local test doubles for transport and destination routing.
- Follow-up review cleared the probe after checking scope rejection, isolation and the two fixed read-only operations. Both live operations returned usable data, retained only in networkless Supabase. Usage is one latest evaluation. Budget recommendations contained time-in-budget averages for a different interval from November 15–21. Neither was substituted for day-level evidence.
- The initial Campaign Manager Budgets navigation kept the all-campaigns view. The visible **View filtered budget data** link opened the dated Budget table, with Amazon's [time-in-budget definition](https://advertising.amazon.com/help/GJHF6GB7WZUMPYJ6). The reconciled campaign was below 100% in both November 15–16 and November 17–18. The date picker did not accept a custom single-day range. Two disjoint ranges establish at least two distinct exhaustion days within the mature performance window. The measured percentages and dates are stored in isolated Supabase.
- [Budget review](lib/ads/budget-review.ts) accepts verified, in-window, nonoverlapping Amazon periods and displays their lower bound separately from directly counted days. It rejects overlap, missing measurements, out-of-range values, and a point-in-time usage proxy. The existing stock, active campaign, maturity and ACOS requirements still apply.
- Owner desktop and staff mobile Playwright runs withheld the candidate when the live budget evidence lacked stock. With simulated stock in isolated Supabase, both showed at least two days and a single campaign budget. Pausing the isolated campaign mirror removed the candidate again. No campaign was changed at Amazon. Budget RLS checks, 760 tests, lint, TypeScript, build and instruction checks passed.
- A live recommendation remains unavailable pending a current, authorized isolated stock and demand snapshot for the advertised SKUs and a verified budget snapshot publication path. No live inventory API or production Supabase source was read under the Ads-only verification constraint.

## Existing targets and negatives

- Draft targeting milestone attempt 1: the targeted Vitest run failed while importing the newly used server-only Ads modules. The separate pure scope tests passed. Mock the server-only marker in the action test, as production Next retains the server boundary, then rerun the action test.
- Mobile Playwright attempt 1 reached the sign-in form, but Chrome's touch emulation intercepted the sign-in button. Submit with Enter and use a 390 px viewport with standard pointer input to verify layout and the staff flow.
- The live capture passed all six listing calls. The first offline replay compared JSON object key order, which Postgres JSONB does not preserve. Compare endpoint sets and keep page sequencing checks per endpoint.

- Drafts can check existing Sponsored Products targeting for the selected SKU. The server verifies the authorized US profile and a current isolated coverage snapshot, then reads six Sponsored Products v3 lists for matching enabled ad groups and their campaigns. Campaign negatives may also affect other products. The editor dates membership and target retrieval separately and shows the first 100 records with the total if capped.
- Replay in isolated Supabase used two authorized captures. One returned 146 product targets across three ad groups and two pages of targeting clauses. The other returned 81 records across six ad groups, including a positive keyword, product targets, 57 campaign negative keywords and three campaign negative product targets. Both captures exercised all six endpoint shapes. The ad-group negative lists were empty in these samples. Mutating the captured responses proved out-of-scope records and invalid totals are rejected. Raw responses remain in the networkless capture databases.
- Playwright verified the owner desktop lookup and 100-row cap, the staff lookup at 390 px with populated keywords and campaign negatives and no page overflow, no-enabled-ads behavior, clearing evidence after a SKU change, and anonymous redirect. The action test verified anonymous rejection before accessing the snapshot and that missing isolated configuration avoids the service-role read. Isolated [membership SQL](supabase/tests/0037_ads_membership_snapshots.sql) passed.
- Read-only review passed before the live calls. TypeScript, lint, build, agent instructions and 766 tests passed. Existing targeting reads are distinct from sourced search-term suggestions, which still need a verified search-term source. Open budget gates are current stock and demand and the verified snapshot publisher.

## Search-term source checkpoint

- First isolated comparison required one product-ad record in the complete historical membership for the group, and the assertion failed. Inspect archived versus enabled records, campaign linkage and advertised-product rows independently before assigning product scope.
- The second comparison verified two distinct enabled SKUs in the group and matching report dates and profile. A metric assertion still failed. Compare missing/display-zero markers and totals separately, and keep any irreconcilable scope gap explicit.

- The most recent completed Legacy Sponsored Ads Search term report shown in the US account used Summary for January 26 through March 27, 2026. It ran March 30. Its dates and attribution maturity make it unsuitable for the November daily sample.
- The reconciled campaign’s Search terms view had 95 rows for November 15–21, 2026. Captured 13 visible rows directly into networkless Supabase. One showed purchases, and one had a blank target label. No ASIN-like term appeared in this visible subset. The browser input was loopback only and the receiver shut down after exact JSON read-back.
- The same ad group contained two enabled product ads for different SKUs. Both appear in the same-date Advertised Product report. Search-term spend from the visible subset already exceeded the combined product-report spend, though attributed sales and purchases were within the combined totals. Keep the Console view as ad-group discovery evidence, with no SKU-level performance attribution. Its partial rows and unresolved spend scope do not qualify for draft suggestions yet.
- Amazon describes [ad-group search-term evidence and ASIN placement rows](https://advertising.amazon.com/help/G3HEFZYWZF84NPS9). The next source check is a completed US Sponsored Products Search term report with Daily grain for November 15–21 and explicit seven-day metrics. Compare campaign and ad-group IDs and source metrics before using it to seed draft suggestions. Report creation needs its own one-time approval.

## Current stock evidence for budget review

- The first local SQL check passed, but preflight review found that stock rows inherited no SP-API source provenance. A live Ads snapshot could read an earlier sandbox sync. Stamp scheduled FBA run metadata using the existing mode resolver, require both successful generations to match the Ads snapshot mode, and keep legacy unlabelled generations ineligible.

- [The budget snapshot RPC](supabase/migrations/0042_ads_budget_stock_evidence.sql) reads current membership and both FBA mirrors in a single database statement. It replaces saved stock flags with a current check for each enabled advertised SKU. Fulfillable units must be above the reorder point calculated from positive observed demand and saved lead time and safety stock. Both sync generations must be successful, recent, sourced from the same environment as the Ads snapshot, and linked by SKU and FNSKU. Rows or syncs older than 24 hours are ineligible. The stock indicator describes reorder-point headroom and makes no claim about the size of a viable budget increase.
- [Isolated SQL](supabase/tests/0042_ads_budget_stock_evidence.sql) verified service-role-only execution, marketplace/profile/source scope, current stock headroom, ineligibility at the exact reorder point, source-mode mismatch, superseded inventory, failed ledger status, and newly enabled membership. [Cron regression](lib/cron/sync-all.test.ts) verified mode provenance is attached to the FBA inventory and ledger generations. Read-only follow-up review passed with a note that FBA runs use the existing single-seller-per-marketplace model and do not carry an independent seller ID.
- Playwright verified anonymous redirect, then owner desktop and staff at 390 px. Existing live dated Ads observations stayed unavailable for recommendations until normalized FBA test rows were seeded in isolated Supabase. Both controls then displayed one campaign covering two SKUs. Failed ledger sync and newly enabled membership each removed the recommendation on reload.
- TypeScript, lint, build, agent instructions and 766 tests passed. No live FBA calls were made. A publisher for source-verified dated campaign inputs and an authorized current stock and demand snapshot are still needed to establish live budget recommendation readiness.

## Budget evidence publisher

- Initial CLI syntax check failed before source or destination access. Removed the redundant internal error wrapper. The CLI reports only bounded stage names if staging or publication fails.
- The read-only staging dry run rejected the stored evidence. Expose only the publisher's static validation messages to identify the assertion without logging private source values.
- Staging then identified an identity mismatch. Isolated inspection confirmed the gzip encodes ad, ad-group and campaign IDs as JSON numbers, while v3 membership uses strings. Preserve exact number tokens for all three IDs, use the same strict identifier decoder for the join, and replay the real gzip.
- Preflight review reproduced a logical scope gap: independent Console and API IDs did not establish campaign identity, and a same-date report could omit the reconciled ad. Require a stored campaign and ad-group crosswalk, bind it to the matched ad and original report digest, and require that ad in the staged campaign rows. Reject malformed filters.

- [The publisher](scripts/publish-ads-budget-review.mjs) supports a read-only check and publication to the explicitly isolated local Supabase project. It consumes saved scope-matched captures and a Console/API campaign crosswalk bound to the reconciled ad and original gzip digest. It checks exact campaign, group, ad and SKU identities, sums only the selected campaign's mature product-day rows, preserves Amazon's generation and expiry, and retains the dated budget periods. The stock check is evaluated on read.
- The real November 15–21 report contributed 14 ad-day rows for two advertised SKUs in one campaign. The dry run rejected an alternate Console campaign paired with alternate budget evidence, and changed report bytes. Actual writes rejected a mismatched profile, wrong Console ID and unrelated destination. Two legitimate publishes matched the same stored row exactly. Replaying an older generation after a one-second advance left the newer isolated row in place.
- Playwright on the published snapshot verified that missing stock withheld the candidate. With normalized test FBA rows, owner desktop and staff at 390 px saw one campaign, a two-day minimum from dated Amazon evidence, and stock above the saved reorder points for both SKUs. All 769 tests, lint, build, TypeScript and instruction checks passed. Read-only follow-up review passed. No live Amazon request was made in this milestone.
- The publisher is an operator-run path for already captured evidence. It does not establish an automatic dated-budget feed or verify live FBA data. The live recommendation remains unverified pending authorized stock and demand for both products. Search-term report approval remains open.

## Product review target lookup and captured edge cases

- The first raw aggregation replay produced NaN in its independent control sum. Inspect the captured field types and keep rows with missing source metrics distinct from rows with reported zeros before retrying.
- The source exposed numeric values in all four metric columns. The control sum used `purchases` rather than the captured `purchases7d` field. Use the verified field name.
- Full Vitest found the draft form mounted the moved server action directly in jsdom. Mock its new shared import in that mounted form test and rerun the suite. Build and TypeScript were already green.
- The first mobile run found page-level horizontal overflow. Measuring the signed-in page before and after expanding details showed the same four-pixel overflow in both states. On retry, compare the page width before and after loading targets and require that the panel add no overflow.

- The complete reported membership and report replay verified all 2,064 original ad-day rows against the retained normalized snapshot. Independent raw sums matched review totals for a three-SKU shared campaign, a product with 17 observed ads and a true-zero sales case. A disabled-only SKU showed neither form of active coverage. An enabled SKU absent from the report stayed Unknown. Replaying the captured rows with isolated provisional report or incomplete membership metadata suppressed waste signals. The provisional case uses simulated generation timing.
- Product ad details now include the same on-demand keyword and negative lookup used in drafts. Successful coverage refresh remounts the control at the new membership timestamp. Incomplete coverage removes it. The shared server action retains auth and exact marketplace, profile, source and SKU scope.
- Live read-only Playwright verified keywords and negatives on the correct product for the owner at desktop width and staff at mobile width. The owner also verified a paused product and reported-zero versus missing performance. Staff saved and reopened the draft. Both roles saw unavailable coverage and no target lookup after the isolated membership snapshot became incomplete. Mobile still had the same four-pixel page overflow seen before opening evidence. The expanded evidence added none.
- Review, isolated browser checks, lint, build, TypeScript, agent instructions and 772 tests passed. Live budget and sourced search-term suggestions remain open.

## Budget source contract and report scope

- The [Sponsored Products v3 schemas](https://d1y2lf8k3vrkfu.cloudfront.net/openapi/en-us/dest/SponsoredProducts_prod_3p.json) confirm that the campaign budget usage and campaign budget recommendation requests accept only campaign IDs. Usage is a latest point-in-time reading; recommendations choose their own evaluation dates. The separate initial-budget endpoint accepts planned campaign dates, but forecasts a starting budget. No available read in those contracts accepts arbitrary historical dates.
- Amazon lists the [legacy Sponsored Products Budget report as unsupported in unified reporting](https://advertising.amazon.com/help/GK3JZZE5QLTF8U8A). [Amazon Marketing Stream](https://advertising.amazon.com/solutions/products/amazon-marketing-stream) requires a subscription and an AWS destination. There was no authorized Stream integration in this milestone. Keep dated Console observations available for the current isolated replay path.
- The report capture and budget publisher now share the same metadata validation. A filtered Advertised Product report cannot be downloaded or used to publish complete recommendations. Absent, null or empty filters are valid; the original archived report used null.
- Ran the publisher's offline checks against the real retained report and verified acceptance. Changing its filters to a nonempty array or a malformed object was rejected by both the app capture and budget staging without making a fetch. Checks also repeated the changed Console scope and exact gzip digest probes. No new report was generated. All 772 tests, lint, build, TypeScript and instructions passed.

## Scoped search-term exploration

- Preflight review found duplicate React keys, an incorrectly wired mounted-test mock and no checked-in publication path. Use distinct SKU-keyed components, route the test through its shared mock, and stage the private observations through the existing isolated publisher after campaign/ad-group cross-checks.
- Follow-up review found search-term publication unnecessarily required a matching budget-period capture. Validate Ads account, reconciled dates and the stored campaign/ad-group/ad receipt directly and replay without reading any budget or performance payload for term publication.
- The first authenticated browser run saw scoped evidence and missing evidence as expected, then timed out selecting the draft targeting label. Verify the draft route via its heading and use the known native targeting field name in the retry.

- Product review and manual drafts now show captured search terms for currently enabled, matching Ads ad groups. The source is dated, marked partial when only visible rows were captured, and described at ad-group grain. An operator can add a candidate manually. The ordinary draft save records the selected target and adds the group and date to the existing rationale. Existing-target lookup and generic draft behavior are preserved.
- [Isolated search-term publishing](scripts/publish-ads-budget-review.mjs) binds the selected archive to the reviewed API and Console campaign, ad group and matched report dates. The publisher does not use a budget report or copy any unreconciled cost, purchase, sales or ratio fields. Added exact-keyword candidates for observed terms and conservative ASIN proposals for Amazon-style ASINs in recognized product placements. The retained sample contained no verified ASIN placement, so that branch was checked with primitive regression tests only.
- The publisher imported 13 observed rows from the Console's 95-row ad-group table. A second publish matched the original row exactly. The offline check rejected a different Console ad group. [Isolated SQL checks](supabase/tests/0043_ads_search_term_observations.sql) verified no anonymous/client table access and validated expected source counts.
- Playwright at desktop and mobile widths verified scoped discovery, no terms on an unrelated SKU, absence of unreconciled performance figures, explicit addition of an editable target, duplicate suppression and isolated draft save/reopen with its source note. Internal tests cover authorization, owner/staff group scoping, malformed or stale snapshots and draft-note preservation. All 784 tests, lint, build, TypeScript and instruction checks passed.
- Performance-ranked suggestions and a repeatable Search term reporting feed remain unverified. A same-dates, Daily, seven-day-attribution report is still needed to resolve the difference in spend. Live ASIN placements were confirmed in the following milestone.

## Live product placement exploration

- Filtering the reviewed November 15–21 Console search terms for B0 displayed 22 matches. The captured viewport contained 13 distinct ASINs with Amazon product links corroborating the displayed IDs. The first isolated store rejected a row because its visible target label was blank. The 12 labeled rows showed Substitutes. Match the actual product link against the visible identifier and preserve the blank label instead of inventing a target name.

- Search term publication now requires the normalized candidate ASIN to match the canonical Amazon US product link observed alongside it. Matching applies to both supported product paths and rejects off-origin or nested lookalike URLs. A token-shaped term without a corroborating link remains a keyword. Matching never makes a product-page request.
- The expanded isolated record contains 26 of the group's 95 source rows, including 13 corroborated product placements and 13 earlier keyword observations. The replay rejected a wrong ASIN, a nested product-like path and an off-origin link. The publisher reused the same scoped record on retry and refused to replace it with the earlier partial capture.
- Desktop owner and mobile staff verified distinct ASIN and keyword labels, added a real observed ASIN to a manual draft, saved it and reopened it with its ASIN target type and dated placement rationale. The published rows carried no unreconciled performance figures. Read-only review, lint, TypeScript, build, instructions and 784 tests passed.

## Console search-term date-scope recheck

- The saved visible subset disagreed with the same-date API spend, and rechecking its scope included two SKUs. The ASIN lookup confirmed that the Console responds to filters. Change the date control to a disjoint one-day range, verify whether the aggregate row changes, then restore November 15–21 and compare the aggregate against the retained ad-group report. This checks whether a stale view label caused the earlier discrepancy.

- A distinct December 11 selection changed the search-term totals. Returning to November 15–21 restored the original totals and row count. For that same profile, ad group, date window and seven-day basis, the Search terms and Ads Console totals matched each other and the retained Advertised Product report for spend, attributed sales and purchases. Both individual ad rows also matched the API by the two unique captured ASINs. The evidence receipt and original Console values remain in networkless Supabase.
- The original observation archive included exactly one pinned Total row, with a blank target and a term containing the Console's full result count. Its money cells equalled the full aggregate. The earlier subset sum inadvertently counted the full aggregate plus visible rows. Removing the footer leaves all 12 keyword observations within the same-date group totals.
- The shared predicate excludes that row during publication and masks it when reading an existing snapshot. The source count now reflects 25 of 95 rows in the expanded archive, including 13 corroborated ASIN placements. Other terms containing the word total remain valid when they do not match the pinned-row shape. Equal-time replays still protect the persisted snapshot, so published legacy evidence is corrected on read.
- Playwright confirmed the cleaned publish showed 25 observations and retained the 13 ASIN placements for the desktop owner. Staff at 390 px opened a manual draft against a disposable legacy snapshot containing the captured footer. The read path reconciled the count to 25 and offered no footer target. All 785 tests, build, TypeScript, lint, instructions and read-only review passed.

## Complete dated search-term capture

- Preflight review found the aggregate checker would accept a future or timezone-less report generation. Require explicit offsets and order the original report generation, Console capture and current time after the maturity cutoff. Exercise both rejection cases using the retained capture with modified metadata.

- Captured continuous Console grid positions 2 through 96 for the verified November 15–21 US ad group. That is every one of the 95 actual search-term rows, with no pinned total row. Twenty-five rows carried corroborated Amazon product links. The full capture remains in networkless Supabase.
- [Complete capture validation](lib/ads/search-term-reconciliation.ts) sums the 95 rows in integer cents and purchases, matches the Console Search terms and Ads totals, then matches the same ad group in the digest-bound mature API report. The qualified date ordering and prior scope receipts bind the comparison. Terms remain ad-group evidence and allocate no spend or sales to a specific SKU.
- Captured replay rejected changed spend, an incomplete count, malformed or future generation timestamps, and a mismatched group. The isolated publisher reopened the same 95-row snapshot on repeat. Partial archives continue to support unranked exploration and make no complete-performance claim. The normalized table currently retains discovery terms and validated ASINs, with performance still in the isolated raw archive.
- Remaining implementation is to expose only complete, reconciled, mature term-level performance and rank within the same ad-group window. A new report is unnecessary to test ranking against this reviewed window. A repeatable Search term report feed and authorized live FBA data are still open.
- Desktop owner and mobile staff verified the 95-row source count, visible 50-candidate limit and continued ASIN display through the authenticated app. All 786 tests, lint, TypeScript, build and instruction checks passed. Read-only follow-up review cleared the timestamp fix.

## Ranked search-term review

- Verified complete captures now retain per-row spend, attributed sales and purchases plus reconciled aggregate totals. Reads validate the stored sum and expose metrics only for the newest usable window per ad group. Repeated normalized terms are summed within that group and window. Ranking uses attributed purchases, then sales, then lower spend. Partial captures and inconsistent amounts remain available for unranked exploration. The app labels the seven-day click basis and shared ad-group scope.
- Published the retained 95-row Console capture into isolated Supabase. Exact replay enriched the same previously unranked snapshot without changing its timestamp or terms. A modified term at that same timestamp was rejected and left isolated rows untouched. The migration test confirmed partial snapshots cannot store a complete-performance claim and client roles have no direct table read. The verified snapshot was restored after the regression probe.
- Playwright verified the 50 visible candidates sorted by the documented order for both owner desktop and staff mobile, with actual purchases, sales and spend displayed. Both roles added a ranked term and saved and reopened a draft with its source note. No Amazon state changed. All 788 tests, build, TypeScript, lint and instruction checks passed. Static review cleared the changes.
- The current source path is an isolated operator-run replay of verified Console evidence. A repeatable API search-term feed remains a source improvement. The outstanding live budget recommendation evidence is current authorized FBA stock and demand for every enabled advertised SKU.

## Existing Search term report capture

- [The capture runner](scripts/ads-membership-capture.mjs) accepts `--capture-search-report` with `ADS_CAPTURE_SEARCH_REPORT_ID`, `ADS_CAPTURE_SEARCH_REPORT_START` and `ADS_CAPTURE_SEARCH_REPORT_END` and the existing authorized profile/seller environment. It checks production US seller identity, the exact pre-existing report ID and date range, Sponsored Products Search term daily grain and seven-day metrics. It retains original gzip bytes and selected metadata in a networkless Supabase capture. Filter values remain visible for future completeness checks.
- Amazon's [reporting reference](https://advertising.amazon.com/API/docs/en-us/guides/reporting/v3/report-types/search-term) and [publisher clarification](https://github.com/amzn/ads-advanced-tools-docs/issues/401) establish Search term report scope and the distinction between Console targeting expressions and API keyword types. The existing report download contract uses the profile-scoped metadata GET and the signed storage GET.
- Replayed the retained US profile and real Advertised Product metadata against both readers. The Search term reader rejected the product report before any storage download. The product reader recovered the same gzip and mapped rows and omitted the signed URL. Malformed report IDs and nonproduction/profile scope fail before API requests. The local isolation round-trip passed twice.
- All 789 tests, lint, build, TypeScript and instruction checks passed. Read-only review passed. The positive Search term API response and repeatable refresh remain unverified pending an approved existing report ID. The verified ranked Console evidence remains the app's checked source.

## Consolidated release candidate audit

- Verified feature code at `2b09622` after fetching `origin/main` (`baad7c9`). The only main-only commit touched the public privacy route and proxy. Git produced a conflict-free combined tree. The application checks ran on the feature worktree.
- TypeScript, lint, build and agent instruction checks exited 0, and all 789 tests in 109 files passed. Applied all migrations to a disposable Supabase project and ran all 19 [SQL suites](supabase/tests), including anonymous, owner, staff and service-role policies, draft persistence, and scoped report, membership and search-term evidence.
- The first browser pass could read products but did not show the search-term control. The isolated server lacked the expected Ads identity settings. Restarted using the profile and seller identifiers already present in the retained capture. Amazon API credentials remained absent from the test process.
- Playwright passed on the same build and database for owner at 1440 px and staff at 390 px. Replayed captured US membership and mature Advertised Product observations. Both roles distinguished reported zero from missing performance, used a real coverage gap to open a prefilled draft, edited both names, saved, and reopened from the saved drafts list. Both also reviewed the ranked results from the 95-row Console capture, added a term to a manual draft, and reopened it with the saved term and date rationale.
- The retained Console and API replay again matched exact spend, attributed sales and purchases for both ads in the selected group for November 15–21, 2026. Published the retained budget and ranked observations into the isolated project. The budget card withheld its candidate without stock evidence and showed one qualifying campaign covering two advertised SKUs after adding simulated FBA stock and demand. A simulated incomplete membership sync then suppressed the recommendation, ranked term action and gap-specific draft action while keeping generic drafts and existing saves available for both roles.
- All browser and database writes used disposable Supabase. The consolidated audit made no live Amazon requests. The [open gates](BLOCKED.md) still require authorized current FBA evidence and a positive API Search term response for repeatable refresh.

## Compatibility with current main

- Exported a temporary combined tree of feature commit `d5028ee` and `origin/main` at `baad7c9` to verify the privacy notice and shared auth proxy together. The feature and main refs stayed in place.
- The combined tree passed 797 tests in 110 files, lint, TypeScript, build and the agent instruction check. Anonymous requests returned HTTP 200 for `/privacy` and redirected both `/ads` and `/ads/drafts/new` to sign-in.
- Playwright verified public privacy access, then signed in and repeated both draft journeys with the retained Ads captures. Owner at 1440 px and staff at 390 px each saved and reopened a coverage-gap draft and a manual draft with a ranked search term and its dated rationale. All four saves used disposable Supabase. The runtime used no Amazon credentials.
- The approved Search term report settings are still absent from the checked local environment. The remaining action is to obtain the [open source evidence](BLOCKED.md#unblock-and-first-action).

## Draft name descriptors

- Ads preferences now accept `{descriptor}` in the campaign template, ad group template, or both. A draft that uses the token requires a short, single-line label of up to 60 characters. The form previews generated names as the label changes and preserves manual name edits. Older templates still use the existing SKU and targeting fields.
- The draft stores the descriptor alongside its naming templates. Save-version conflict recovery compares the descriptor with the other fields before treating a retry as already saved. [Migration 0045](supabase/migrations/0045_ads_draft_name_descriptor.sql) constrains the descriptor without changing draft access policies.
- The first review found a missing mounted form regression and uncovered Unicode line separators. Added the mounted reopen/edit/manual-override case and made the parser and SQL reject those separators. Follow-up review passed.
- Playwright on disposable Supabase verified anonymous draft redirect, the owner saving both templates, and owner desktop and staff at 390 px opening a real gap draft. Both roles saw the preview update, saved and reopened the descriptor, edited it again, and retained a manually named ad group. The seeded app used retained Ads captures and had no live API credentials.
- All 794 tests, lint, TypeScript, build and agent instruction checks passed. All 20 SQL suites passed, including the [descriptor constraint and role suite](supabase/tests/0045_ads_draft_name_descriptor.sql). The two live data gates [remain open](BLOCKED.md#unblock-and-first-action).
