# PORTWAY SI — Commercial Logistics Intelligence

Purpose: turn PORTWAY SI from a general research assistant into a practical B2B sales and operations copilot for Vietnamese logistics SMEs. It is independent of tokens, wallets and blockchain networks. Revenue comes from research, lead qualification, route studies, partner screening and supply-chain analysis.

## 1. Customer jobs and paid deliverables

| Workflow | Buyer / user | Paid deliverable | Evidence required |
|---|---|---|---|
| Find customers | Trucking, barge, warehouse, freight-forwarder, customs-support and marine-service SMEs | Target-account list, fit rationale, public business contact channel, outreach brief, follow-up tracker | Public company identity, service fit, geography, source URL and checked date; never invent a contact |
| Find partners | Shippers, forwarders, carriers, depots, warehouses, 3PLs | Partner shortlist, capability matrix, due-diligence checklist, open risks | Enterprise registration, public service claims, licenses where applicable, direct confirmation |
| Research routes | Exporters/importers and transport operators | Origin-destination options, mode/transfer map, port/terminal hand-offs, schedule and quote request sheet | Cargo, date window, live carrier/terminal quote for time and price |
| Optimize supply chain | SME supply-chain managers | Baseline cost/time map, bottleneck register, scenario comparison, KPI dashboard and 30-day action plan | Customer shipment history, invoices, dwell/wait times, route legs and service-level data |
| Market watch | Business owners | Weekly port/commodity/route opportunity brief and alerts | Official port statistics, government policy, operator notices; as-of date and scope |

## 2. Lead-finding workflow
1. Define buyer profile: industry, cargo, geography, shipment frequency, pain point and service capacity.
2. Discover organizations from official company registries, port/industrial-zone directories, trade associations, public exhibitor/member lists and company websites.
3. Resolve entities: legal name, enterprise ID, registered status, website, public switchboard/business email and operating locations.
4. Match service fit: cargo/route/geography, equipment, capacity, certifications, operating hours and evidence quality.
5. Score fit, not trustworthiness: geography 0–20; service/cargo match 0–25; capacity match 0–20; evidence freshness 0–15; buying signal 0–10; reachable public business channel 0–10. Missing evidence scores zero and is shown as unknown.
6. Human review before outreach. Store only necessary business information and source provenance. Respect opt-outs and applicable privacy/marketing rules. Do not scrape private profiles, infer personal contact details or send automated bulk messages.

Lead status: discovered → identity_checked → fit_review → contact_ready → contacted_by_owner → qualified / not_fit / opted_out. A lead is not a customer and a public listing is not an endorsement.

## 3. Partner screening
Check legal identity and status; registered address; service scope; relevant permits/certificates; equipment/fleet/warehouse evidence; insurance; safety and claims process; references; payment terms through lawful sources; beneficial ownership only where reliably sourced. Verify bank-account changes through a previously known independent channel. Output confirmed / reported / not_found / requires_direct_confirmation; never issue a binary safe/unsafe verdict or guarantee performance.

## 4. Route research and comparison
Capture cargo description and HS code if known; origin and final delivery point; port/terminal preference; FCL/LCL/bulk/breakbulk; equipment and weight/dimensions; dangerous/perishable/oversized status; shipment date window; Incoterm and named place; customs/handling needs.

Compare feasible modes and legs (road, inland waterway/barge, sea, rail, air) without fabricating a through-service. For each option show route legs and transfer points; provider/operator and source; quoted vs estimated vs unknown transit time; quoted vs estimated vs unknown costs and inclusions; cut-offs, free time, demurrage/detention and handling assumptions; reliability, capacity, cargo restrictions and disruption exposure; missing data and who must confirm it.

Never call a route available, a sailing scheduled, a rate current or a transit time guaranteed without dated direct provider evidence. Do not add leg durations and present the sum as a door-to-door promise.

## 5. Supply-chain optimization
Build a customer baseline from actual shipment data. Calculate only with supplied or sourced values: total landed logistics cost per shipment / TEU / tonne; cost by leg, handling, storage, waiting, empty repositioning and accessorials; lead time by leg and variance (median, P90 where enough observations exist); on-time pickup/delivery, dwell, truck turn time, container utilization and damage/claims; inventory days / stockout impact only when customer provides required data.

Compare scenarios with explicit assumptions and sensitivity ranges. Recommend pilots with a baseline, owner, KPI, sample size and review date. No guaranteed savings or ROI.

## 6. Evidence and data model
Every lead, partner, route leg, quote, KPI and market claim carries record ID, subject/entity, claim, geography, source title, source organization, source URL, published/effective/retrieved/checked dates, evidence status, confidence rationale, counter-evidence, unknowns, reviewer and approval state.

Evidence labels: verified_primary = primary official/operator document supports the exact claim; corroborated = multiple credible sources agree but primary source may still be missing; inference = analytical interpretation separated from facts; unknown = insufficient evidence. Approval is a separate human decision from evidence quality. Drafts and needs_review records are never eligible for RAG or customer-facing factual claims.

## 7. Paid service packages to test in Vung Tau / Cai Mep
1. Route Feasibility Brief: one origin-destination and cargo profile; route alternatives, missing facts and provider quote request pack.
2. Customer & Partner Discovery Sprint: human-reviewed shortlist for one service niche and geography; source trail and outreach preparation.
3. Partner Due-Diligence Pack: public identity, capability evidence, checklist and open risks; no credit rating or legal opinion.
4. Monthly Port & Lane Watch: monthly throughput/policy/operator changes, opportunity notes and source-linked alerts.
5. Supply-Chain Diagnostic: baseline analysis and 30-day improvement pilot using the client's own shipment data.

Start with manual, owner-approved delivery. Charge for a defined research deliverable or monthly monitoring; do not promise introductions, contracts, freight capacity, savings or token returns.

## 8. Minimum product acceptance
- Each workflow returns structured output, source links, checked dates, confidence and unknowns.
- Lead list includes legal entity resolution, fit score explanation and public business channel only.
- Route comparison separates quote / estimate / unknown and never fabricates live rates or schedules.
- Partner review is a checklist, not an endorsement.
- Optimization calculations are reproducible from uploaded customer data and show assumptions.
- Customer data is tenant-isolated, access-controlled, exportable and deletable; no customer shipment or contact data enters public knowledge RAG.
- Human approval before outreach, external sharing, partner introductions or irreversible action.
- Works without Pi, token, wallet, blockchain or crypto payment.

## 9. First pilot recommendation
Pilot with one Vung Tau/Cai Mep SME niche (trucking, barge, warehouse or freight forwarding), one lane and one customer problem. Deliver 10–20 manually reviewed target accounts, 3–5 partner candidates, one route comparison and one small operational baseline. These are pilot targets, not market facts. Interview prospects and build automation only after willingness to pay is demonstrated.