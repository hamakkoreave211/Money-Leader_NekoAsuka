# Ver.1.0.88 — electronic payment service availability
- Active electronic-payment ledger choices remain PayPay, Amazon, Paidy, Uber Eats, Merpay and Google Play.
- Other 12 cataloged payment services remain visible but disabled, marked （未実装）. A disclosure renders a bold dark-red status (#8B0000) consistently even when Android's native picker overrides option styles.
- Existing historical records and notification reconciliation remain available; this marker describes the normal ledger selection, not whether any transaction evidence exists.
- No transaction, account, data revision or backup schema modification. No permission or API change. Rust reconciliation core is an isolated module, not yet connected to live ingestion.
- Regression: active choices, exact inactive labels, disabled selection, visible status color/weight, immutable data, existing history and ordinary accounting.
