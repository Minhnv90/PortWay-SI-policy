# Cái Mép – Thị Vải: research intake (review-only)
 
**Pack date:** 2026-12-01  
**Status:** DRAFT / NEEDS_REVIEW — not ingested into approved RAG  
**Scope:** Port & Logistics Intelligence; public-source research only.  
**Rule:** figures below are source-reported, not live operating data, berth availability, vessel schedule, quote, or guaranteed capacity.

## 1. CMIT – TCTT shared berth

- **Government corroboration:** a Government of Viet Nam / Ho Chi Minh City government news page dated 2026-10-10 reports that commercial operation began on 2026-10-09. This independently corroborates the event date and the 1,200 m connected berth. Source: https://tphcm.chinhphu.vn/cai-mep-thi-vai-dua-ben-chung-vao-khai-thac-tang-nang-luc-tiep-nhan-tau-lon-101261009223032572.htm
- **Operator primary source:** CMIT's 2026-10-09 announcement is the primary operator source for the shared-berth arrangement and its stated potential. Source: https://www.cmit.com.vn/vi/News/cmit-and-tctt-officially-launch-commercial-operations-at-joint-berth

- **Source-reported event:** CMIT and TCTT announced commercial operation of the shared berth on 2026-10-09.
- **Source-reported infrastructure:** connected berth length 1,200 m; the operator describes the arrangement as able to handle three large mother vessels simultaneously.
- **Source-reported potential:** the operator reports potential additional throughput capacity of approximately 30–40% per terminal, equivalent to 400,000–500,000 TEU/year per terminal. Treat this as operator-reported potential, not verified actual throughput.
- **Trial operation evidence:** CMIT reported that ZIM SHENZHEN (335.23 m, 102,517 DWT) was handled at the joint berth on 07–08/09/2026, with approximately 3,200 TEU handled during nearly one day. This supports a specific historical trial operation only. Source: https://www.cmit.com.vn/vi/News/cmit-and-tctt-successfully-operate-the-first-trial-vessel-call-at-the-joint-berth-connecting-the-two-terminals
- **Evidence boundary:** this does not prove current berth windows, current vessel calls, actual annual throughput, service frequency, or slot availability.
- **Primary sources:**  
  - CMIT announcement: https://www.cmit.com.vn/vi/News/cmit-and-tctt-officially-launch-commercial-operations-at-joint-berth  
  - VIMC report: https://vimc.co/cmit-va-tctt-dua-ben-chung-tai-cai-mep-thi-vai-vao-khai-thac-thuong-mai/

## 2. CMIT terminal profile

- APM Terminals' terminal page reports channel depth 14 m, alongside depth 16.5 m, quay length 600 m, capacity 2.1 million TEU, and permitted vessel size up to 214,121 DWT.
- These are terminal/operator profile values; confirm current nautical notices, tide, pilotage, vessel particulars and operating restrictions for each call.
- Source: https://akamai.apmterminals.com/en/cai-mep/about/our-terminal

## 3. Regional port-cluster context

- A Ministry of Construction article reports the Cái Mép–Thị Vải cluster as about 20 km with around 35 active berths of different types, and describes direct international container services and mainline calls.
- Because this is a dated article, treat counts and weekly service totals as a dated snapshot, not a live schedule. Recheck with port authority/terminal and carrier schedules before use in a customer report.
- Source: https://moc.gov.vn/vn/Pages/chitiettin.aspx?ChuyenmucID=1334&IDNews=92287

## 4. Cần Giờ channel proposal — do not misstate as approved works

- VIMC reported on 2026-11-06 that it had proposed upgrading the Cái Mép–Thị Vải channel to -18.5 m to support the proposed Cần Giờ international transshipment port.
- **Classification:** proposal / recommendation reported by VIMC. This source alone does not establish government approval, funding allocation, construction commencement, completion, or operational depth.
- Source: https://vimc.co/kien-nghi-nang-cap-luong-hang-hai-phuc-vu-du-an-cang-trung-chuyen-quoc-te-can-gio/

## 5. Evidence quality and reviewer checks before D1 ingestion

1. Archive the full CMIT operator announcement and the government news corroboration; record retrieval timestamp (Asia/Ho_Chi_Minh).
2. Separate designed capacity, operator-reported potential, and actual throughput into distinct fields.
3. Confirm whether the Ministry article's regional counts are still current.
4. Obtain current official nautical notices and terminal operating data before stating channel/berth restrictions.
5. Keep the Cần Giờ -18.5 m item as INFERENCE / proposal context unless an authoritative approval and implementation instrument is found.
6. Reviewer must explicitly approve each record; this file is not eligible for RAG as-is.

## Suggested RAG labels

- CMIT–TCTT shared berth announcement: candidate `verified_primary` for the fact that the operator announced commercial operation and its stated arrangement; operator-reported potential remains qualified.
- CMIT terminal dimensions/capacity: candidate `verified_primary` for the operator's published profile only; not live operational clearance.
- Regional service counts: `corroborated` only after checking date, scope and current official source.
- Cần Giờ -18.5 m channel upgrade: `inference` / proposal, not an approved project fact.
