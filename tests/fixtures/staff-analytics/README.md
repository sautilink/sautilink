# Staff analytics contract fixture

Pinned copies of the existing SautiLink Staff Console analytics migrations used only by the local PostgreSQL contract test. They let a clean checkout run the same permissions, deduplication and aggregation assertions without requiring an adjacent Staff Console checkout. These are not application migrations and must not be deployed from this repository.

Source: `sautilink-staff-console/supabase/migrations`, reviewed 28 December 2026.

- `20261226123000_platform_analytics.sql`: SHA-256 `98b24ef0660cb57b12531d4d56e7014a3f5cddf840423172467a55b398cc43f1`
- `20261226130000_console_dashboard_breakdown.sql`: SHA-256 `157b772064689516ef5a5108303bcff6688630ff8ddd8d2476e332ce862bdb35`
