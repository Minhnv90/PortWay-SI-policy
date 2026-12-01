-- Rollback for policy pack import. Run only if you intend to remove these exact pack IDs.
BEGIN IMMEDIATE;
DELETE FROM portway_knowledge WHERE id IN (
'vn-law-23-2026-qh16',
'vn-decree-386-2026',
'vn-circular-165-2026-btc',
'vn-decision-1965-2026',
'vn-data-policy-health-scope-note'
);
COMMIT;
