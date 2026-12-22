# Aurelia Ledger 1.0.112
- Import → Categories → Financial Report; Daily Transactions remains immediately before Payments.
- Move managed assets to Bank Book; retain category-level cash flow in Categories (no duplicate managed-assets panel).
- Financial Report: large, bold bilingual heading; horizontal KPI/donut area; cream-yellow chart and support cards, darker graph colors and centered legends; support schedule and date-selectable inline registration; no ordinal labels. The spending chart and original full-report comparison remain available.
- Support date, planned living amount, and an optional manually entered cash-only actual net (physical store, no electronic payments). The latter is an optional plan field, not a posted accounting entry; old records without it remain valid. Existing plan edit, conflict and reconciliation guardrails preserved.
- Daily Transactions: cash book only (original cash accounting and cash edit operations preserved). Electronic ledger is integrated with the existing Payments screen and purchase history is available as a collapsible reference panel in Payments. All reference amounts remain excluded from electronic settlement/accounting aggregates. Independent purchase source records and PDF/audit projections maintained.
- Financial Report: separate cash, electronic and bank books, in that order after deposit balances. Report and PDF share the same book data and totals; excluded transfers and references remain excluded.
- App identity, storage key, transaction data and official signing policy unchanged.
- Local headless JS regressions passed; actual Android display/build/signature to be verified separately.
