# PRD: Bande Ops growth workflows

2026-12-09 · Draft for Brian’s review

This PRD covers Sponsored Products decisions, product sourcing research, and a business dashboard for the US store. The release sequence and policy defaults below are proposals pending the interview.

## Problem statement

The Ops App already helps the team reconcile inventory and plan replenishment. Running Ads still requires stitching together campaign performance, search terms, product coverage, inventory and economics. The team needs to know where spend deserves a closer look, which campaigns have room to grow, and which eligible products need an automatic or manual campaign. Campaign setup then repeats names and settings that could have been filled in once.

Product opportunities need a repeatable route from a related listing to a sourcing decision. The team needs competitor evidence, a plausible improvement, supplier and freight inputs, and a range for sales, contribution and cash required. A search result or rank alone gives too little evidence to place an order.

Basic operating questions also require manual lookup. The home dashboard should answer what the store sold this month and year, which products led or lagged on a named metric, how Sponsored Products performed, and which products have no active coverage. Brian needs the source and date behind each number and a way to estimate what changing the business could add.

## Current state

| Area | Verified in the repository or prior checkpoint | Remaining release dependency |
| --- | --- | --- |
| Ads | The current app has a campaign table, fake-backed metrics, an ACOS target, simple spend flags, and owner-gated pause/budget scaffolding. The real client can build a paginated campaign-list request. Real performance reporting and real campaign writes throw. The October Ads branch adds only a handoff relative to current `origin/main`. | Recheck the claimed Ads API connection against the correct US profile. Verify live report and product-ad reads. The historical handoff recorded Ads approval pending, and this PRD did not inspect deployment secrets or run live calls. Issue [#33](https://github.com/moujiandao/bande-ops/issues/33) tracks write hardening. |
| Product Explorer | The unmerged `feat/product-research-mvp` branch implements a six-stage workbench, saved opportunities, scenario math, and fee estimates. Its Product Research MVP PRD records real catalog and fee responses plus an authenticated walkthrough on isolated Supabase. Competitive Summary and Customer Feedback returned 403 in the documented probe. | Verify the branch work against current `main`, resolve source access for competitor pricing and actual three-star review text, and confirm production readiness. |
| Business homepage | The current landing page is a static welcome view. Analytics and replenishment already use inventory and shipment evidence. | Establish a seller revenue report, date definitions and reconciliation with Seller Central before displaying store revenue. The agent needs an approved deployment runtime. |

## Solution and release sequence

| Release | User outcome | Release gate |
| --- | --- | --- |
| 1. Ads review and drafts | Open one page, spot the highest-priority product or search-term issue, and turn a coverage gap into a saved, editable campaign draft. | Live US read reconciliation, complete coverage evidence, and review of recommendations and draft inputs on a real product. |
| 2. Confirmed Ads changes | Review the exact entities and spending settings, then apply an approved change from Bande Ops. | The owner-only, confirmed, audited and re-synced path handles partial failures and duplicate submissions. Ship create-paused and enable separately if Brian approves that flow. |
| Business homepage and agent | See store metrics and priorities and get an answer that links back to supporting data. The dashboard can ship once the revenue feed reconciles. The chat can follow after runtime approval. | Compare MTD and YTD figures with the same Seller Central report and confirm that the dashboard and agent use the same data, dates and rules. |
| Product Explorer | Take one existing product through discovery, evidence, supplier inputs and an investment decision. Continue the branch work in parallel with the Ads data dependency where practical. | Complete the existing six-stage workflow on a real seed with sourced competitive evidence, explicit scenarios, and a recorded pursue, research further, or pass decision. |

## User stories

### Ads

1. As an operator, I want one row per sellable SKU with product, spend, attributed sales, clicks, ACOS and coverage, so I can review Ads without opening each campaign.
2. As an operator, I want to expand a product into its related campaigns, ad groups, targets and search-term evidence, so I can review the entity I would change.
3. As an operator, I want to see a campaign’s shared budget once at the campaign level, so I can review several products without double-counting the budget or campaign spend.
4. As an operator, I want to see what will most likely merit action this week and the reason for the order, so I can start with a short list.
5. As an operator, I want to see mature spend with zero attributed purchases, clicks and the reporting window, so I can distinguish a waste candidate from an early test.
6. As an operator, I want to see ACOS against my target or a product’s break-even threshold, so I can tell whether I am missing an efficiency goal or whether the evidence supports a contribution loss.
7. As an operator, I want evidence that a well-performing campaign has run out of budget while the advertised products have stock, so I can decide whether additional budget is warranted.
8. As an operator, I want bid, targeting and budget cases to show their own evidence, so I can change the setting that addresses the issue.
9. As an operator, I want to see automatic, manual, both, neither, or unknown Sponsored Products coverage, so I can spot genuine gaps.
10. As an operator, I want to mark a SKU as intentionally unadvertised with a reason, so I can keep irrelevant alerts out of the review queue.
11. As an operator, I want draft creation to open from a product or coverage gap, so I can start with the right SKU and targeting mode.
12. As an operator, I want account-level naming templates for campaigns and ad groups, so I can reuse our product prefix and targeting labels consistently.
13. As an operator, I want the draft to prefill the product, name, ad group, bidding strategy and any operator-approved defaults, so I can focus on budget, bids and targets.
14. As an operator, I want to find candidate keywords and ASIN targets from relevant search terms, so I can turn discovery into manual targeting with context.
15. As an operator, I want to see existing targets and negatives beside a proposed change, so I can avoid redundant or conflicting entries.
16. As an operator, I want to save and reopen drafts with their rationale and evidence dates, so I can prepare a review across sessions.
17. As an owner, I want to see the current settings, proposed changes and expected spend settings before applying anything, so I can make an explicit decision.
18. As an owner, I want to see which Amazon entities were created or changed, so I can resolve a partial submission without recreating the successful parts.

### Product Explorer

19. As an operator, I want to discover similar listings starting from an owned product, ASIN or keyword, so I can build a shortlist in a niche we understand.
20. As an operator, I want to group variants, compare independent brands, and inspect related products from those brands, so I can identify alternatives that address the same customer need.
21. As an operator, I want a shortlist of three to five credible competitors when the evidence supports it, with the improvement that could help us compete, so I can decide what to investigate.
22. As an operator, I want recurring complaints grounded in dated, attributable three-star review samples, so I can trace proposed improvements to customer feedback.
23. As an operator, I want to see observed marketplace evidence and editable monthly units scenarios with source and dates, so I can judge how much of the case depends on assumptions.
24. As an operator, I want to enter supplier cost, units per sellable pack, MOQ, freight, duty, packaging and lead time, so I can compare offers on the same basis.
25. As an operator, I want to apply a documented Amazon fee estimate or enter a stated fee assumption, so I can update economics when proposed price or package changes.
26. As an operator, I want downside, base and upside sales, margin, contribution and initial cash visible together, so I can decide whether to request a quote, sample or further evidence.
27. As an operator, I want to record pending eligibility, documentation or IP checks, so I can see which decisions still need human review before committing cash.

### Business homepage and impact

28. As an operator, I want MTD and YTD ordered product sales and units with comparable prior periods, so I can see whether the store is growing.
29. As an operator, I want store sales, ad-attributed sales and Ads spend labeled with their own dates and source, so I can interpret them without double-counting.
30. As an operator, I want to see the leading and lagging products on a named metric and open the underlying view, so I can investigate the numbers.
31. As an operator, I want to ask about strong or weak products, Ads performance, and missing coverage, so I can answer routine questions in one place.
32. As an operator, I want the answer to show the exact metric, scope, date range and supporting rows, so I can check the result and spot incomplete data.
33. As an owner, I want to see the assumptions behind estimated incremental revenue, contribution and cash impact, so I can prioritize between improving existing products and launching new ones.
34. As an owner, I want to see what was reviewed, what was changed and how long the work took, so I can measure the operational payoff.

## Implementation decisions and proposals

### Shared evidence

- Use the existing auth, role checks, Amazon clients and synced-mirror conventions. Amazon observations carry marketplace, source, covered dates, report basis and sync status. Templates, per-SKU economics, exceptions, notes and drafts are operational records. The workspace remains scoped to the US store.
- Build report ingestion around account/marketplace batches. Keep valid historical data available when a new sync fails, show the date and failure, and suppress recommendations that require current or complete evidence. Render a true zero only when the source and report coverage support it.
- Treat dates from Ads and Seller Central according to their documented source basis. Show the latest complete day and label provisional figures. Use an agreed reporting calendar for MTD/YTD and like-for-like comparisons, preserving the source dates if the two clocks differ.

### Ads coverage, policy and drafts

- Phase 1 is Sponsored Products. Join products to actual product ads and ad groups by marketplace, Ads profile and seller SKU where available, using ASIN only with an unambiguous mapping. Names are for display and templates. Keep enabled configuration, delivery eligibility and observed activity separate. Paused and archived entities can appear in history. Missing entity sync or unresolved linkage yields unknown coverage.
- Read product, campaign, target and search-term reports at their supported grains. Reconcile overlapping windows, refresh days subject to late attribution, sum additive metrics before computing ratios, and avoid combining overlapping reports into one spend total. Show attributed sales and same-product sales separately where the reporting contract supports that distinction.
- Rank comparable waste review items with explained triggers, such as mature spend with zero attributed purchases, spend above an approved threshold, and ACOS above the applicable goal. The brief’s example of more than 11 clicks is a proposed review signal. Confirm the threshold, minimum volume, lookback, and maturity policy before making it a default. Put missing coverage and scaling opportunities in their own queues so their evidence and actions are visible.
- Keep a configurable target ACOS and use SKU economics for break-even where the evidence is complete. Break-even ACOS is pre-ad contribution as a share of sales on the same product and price basis. Assign a contribution-loss label only with a defensible spend and sales match and applicable costs. Shared-campaign totals and halo sales can otherwise make a SKU appear profitable. Incomplete economics support an efficiency or spend review.
- Show a budget review when mature efficiency is within the approved goal, stock supports more demand, and Amazon supplies a repeated out-of-budget or time-in-budget signal. If the API lacks a reliable signal, label the proxy or leave the recommendation unavailable. A proposed bid increase needs a distinct target-level reason.
- Default manual keyword and ASIN exploration to evidence from existing search terms and operator input. Automatic campaigns can discover terms and product placements. Preview exact naming output with configurable tokens for product prefix, targeting type and a short descriptor. Pre-fill the fields whose values come from the product or saved defaults. Require the operator to review the SKU, targeting, bid strategy, bids, budget and supported campaign state.
- Reuse the previous Ads approval model when live changes are included. Record proposed values and the owner's confirmation, apply via the guarded write path, and re-sync. For campaign creation, track the campaign, ad group, product ad and targets separately. Reconcile unknown outcomes before a retry and show partial results. Staff can review and prepare drafts under the existing role model. See the [Amazon sources and seller examples](../docs/ads-and-product-research-sources.md).

### Research and product economics

- Continue the branch’s Discover → Group → Validate → Screen → Source → Compare flow. Start with a relevant owned product and the existing catalog search and fee adapters. Show the query used, retrieval date, comparable child/parent listings, observed price or rank where available, and provenance. Treat restricted or incomplete source coverage as visible evidence gaps.
- Use available niche demand signals or licensed estimates with their method, date and granularity. An operator can enter dated observations from Seller Central’s Product Opportunity Explorer. Make forecast monthly sales for our proposed launch an editable scenario with its own assumptions. A competitor sales estimate and a forecast for our proposed launch answer different questions.
- Keep the October requirement to analyze actual three-star review text and shortlist credible competitors. Use permitted imports or an approved source with rating, review identity and references. Preserve the relationship between each observation and the improvement it supports. Where evidence is thin, show the available sample and the open question.
- Build on the existing scenario calculator. Normalize all costs per sellable unit. Unit contribution equals selling price less landed cost, applicable Amazon fees, inbound/storage/return allowances and Ads cost per sale. Multiply by assumed monthly units for monthly contribution. Calculate monthly sales dollars separately and show purchase quantity × landed unit cost plus one-time setup as initial cash. Missing required inputs leave the affected outputs incomplete. Keep uncited assumptions editable and Amazon fee estimates tied to their quoted price and product configuration.

### Business homepage, agent and model cost

- Proposed revenue basis is Amazon ordered product sales in USD with units ordered, using the Sales and Traffic Business Report subject to the app’s Brand Analytics grant. Store-level daily totals and product breakdowns should be read at the supported granularity. Validate report access, period coverage and whether product aggregation is available at every requested grain. Show MTD/YTD through the latest complete day. Link top and bottom product rankings to their metric basis and eligible set.
- Homepage priority cards summarize open Ads reviews and link to existing replenishment views. The chat and cards use the same authorized read services as the underlying Modules. Recommended v1 chat answers on demand about product sales ranks, Ads efficiency, coverage and current inventory when the synced mirrors support it. Each answer cites the metric, date, product scope and view or supporting rows. Ambiguous questions use a visible default or ask for the metric when the distinction changes the answer. Missing or stale data gets a specific explanation.
- Use application logic for joins, rankings, ACOS, rules, campaign templates, fee math, scenario calculations and saved filters. The default model jobs are translating a question into bounded read requests, explaining the returned evidence, grouping sourced review complaints, and proposing product improvements. Supply the requested metrics and a small sample of relevant evidence. Reuse versioned source summaries and send harder synthesis to a stronger model when a lower-cost model is insufficient. Track per-workflow cost, latency and operator time. Model/provider selection and any spend require a separate decision.
- The agent reads data under the caller’s access and presents evidence with the same data scope as the UI. It can point to a draft and explain an existing recommendation. Any future workflow that prepares proposals uses the same approval path. Review text and imported evidence are input data, and tool calls are limited to the authorized read surface.

## Measuring impact

Establish a baseline before changing live Ads or launching new products. Review median time for a weekly Ads pass, time from a coverage gap to a usable draft, dollar value of spend reviewed, owner actions taken, and accepted or dismissed reasons. Compare post-change results on consistent windows with attribution maturity. Keep observed changes labeled as descriptive when seasonality, stock, price or promotions could explain them.

| Lever | Estimate to show | Evidence needed |
| --- | --- | --- |
| Reduce wasted Ads spend | Avoidable spend range with contribution at risk. Savings are a cost effect. | Mature target-level spend, proposed change, and observed sales after the change. |
| Scale constrained winners | Incremental units × realized selling price for revenue. Deduct product costs, fees and incremental Ads spend for contribution. | Budget constraint, stock, margin, and measured response to a controlled change. |
| Improve existing products | Incremental units or realized price difference × comparable unit volume, with any change in unit economics and rollout costs. | Evidence for the proposed improvement, comparable demand, implementation cost, and observed response. |
| Launch a new product | Monthly units × expected selling price, monthly contribution, and initial cash by scenario. Retain the ramp and stock assumptions for any 12-month projection. | Dated demand evidence, sourced or labeled costs, quote/MOQ, assumed mix, and launch timeline. |

Illustration only. At $25 per unit and $6 contribution after variable costs, a product selling 120, 240 or 360 units a month would produce $3,000, $6,000 or $9,000 in monthly sales and $720, $1,440 or $2,160 in monthly contribution. Launch costs, stock limits and cannibalization would change the business result. Bande Ops has no verified incremental revenue estimate for this roadmap yet.

## Testing decisions and release acceptance

- Reconcile a live Ads sample against Seller Central using the same profile, entities, dates and attribution basis. Cover shared campaigns, multiple ads for one SKU, disabled ads, unambiguous absence, incomplete sync, late attribution, and true-zero sales. Use captured external response fixtures.
- Walk a real coverage gap from product page to saved and reopened draft. Verify template output, collisions, suggestions with evidence, and required fields. If live publishing is included, verify role enforcement, confirmed payload, idempotent recovery, audited partial outcome and re-sync before any authorized real spend change.
- Reconcile homepage MTD/YTD and product ranks to documented report fields and confirm matching numbers in linked views. Manually verify acceptance examples for ambiguous metrics, stale sources and incomplete coverage before launch.
- Use the real Research seed from the existing branch or a replacement agreed with Brian. Verify discovery and source links, cost normalization, explicit fee refresh after an assumption changes, save/reopen, and a downside scenario that can change the funding decision. Retain the approvals and evidence for an authorized source.
- For implementation, exercise the affected flows through the authenticated app and run project tests, lint, type checks and production build.

## Out of scope

- Unattended Amazon writes, automatic bid or budget changes, supplier contact, POs and inventory writes.
- Sponsored Brands, Sponsored Display, and marketplaces beyond the US pilot.
- Orders API, customer PII, broader data grants, new paid research sources or paid model usage without separate authorization.
- General-purpose agent access to SQL or arbitrary external sites. Finance-grade profit or payout reporting belongs to a separately specified accounting basis.

## Open decisions

| Decision | Draft recommendation |
| --- | --- |
| First release | Product-level Ads review and saved drafts. Require explicit confirmation if creating and enabling live campaigns must be part of the first delivery. |
| First Ads action | Lead with mature wasted spend and make missing campaign coverage a separate queue. Carry forward the October priority on negative-keyword proposals, subject to confirmation. |
| Coverage policy | Expect auto and manual for launch/growth SKUs. Store exceptions for products intentionally left unadvertised and show coverage independently of eligibility. |
| Economics and triggers | Seed landed cost and fees for frequently advertised SKUs. Begin with mature spend and attributed purchases, showing clicks as additional context. Set the exact windows and thresholds against the store’s pricing and cost inputs. |
| Ads publish | Create paused, verify the complete Amazon setup, and enable through a second owner action. Confirm if Brian prefers keeping first publish in Seller Central. |
| Homepage ranking | Default “best performing” to ordered product sales, name the metric in the answer, and offer units and Ads efficiency when available. |
| Agent scope | Start with on-demand answers. Decide separately whether a weekly analyst should prepare proposals. |
| Product Explorer | Use the nursing report-sheet case, manual quote inputs and sourced review samples where permitted. Confirm any existing subscription or export and any sourcing decision a different seed should support. |
| Impact | Track time saved, contribution, revenue, and launch cash alongside actual Ads decisions. Confirm the outcome Brian wants to prioritize. |
