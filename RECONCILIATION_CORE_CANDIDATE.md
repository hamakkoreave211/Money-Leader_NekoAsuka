# Cross-service reconciliation core — development candidate

This is an isolated, dependency-free Rust core on top of the verified 1.0.87
source. It does not change the APK version, Android UI, backup schema, selected
Drive URI, account authorization, or existing ledger behavior. It does not read
accounts or post financial transactions. The existing amount parser is unchanged.

## Acquisition routes and evidence types

| Service | Preferred acquisition | Independent verification / boundary |
|---|---|---|
| Gmail | Authorized transaction-message reader | Provider statement, notifications; never proof of settlement by itself |
| Yahoo! Mail | Authorized app notification or explicitly reviewed official screen | Provider statement; direct mail API still not enabled |
| Amazon | Official transaction mail | Order details, payment instrument statement; order and settlement separate |
| Google Play | Official mail | Signed-in order history, payment center; cancelled orders excluded |
| Uber Eats | Official receipt mail | Official order receipt PDF, wallet/card/cash evidence |
| PayPay | Official app CSV, supported transaction notification | Account, funding split, reversals; no transaction-mail dependency |
| Paidy | Official statement, transaction mail | purchase total vs installment settlement; pending official statement |
| Mercari | Authorized open-purchase connector | Completed purchase/sale history in official app/site; connector does not expose closed orders |
| Merpay | Official app monthly use history and per-method balance/credit/points histories | App notification and bank/cash statement. Monthly spend list is not a complete cash-movement statement. |
| Rakuten Pay, d払い, au PAY | Official history and supported notifications | Actual settlement type and transaction state; au PAY site supports history downloads |
| Rakuten Edy, Suica, ICOCA, PASMO, WAON, nanaco, FamiPay, QUICPay, iD | Supported app notifications / official history or receipts when available | Card/bank funding and cash charges; verify each provider's available method before enabling |
| Yahoo Shopping, Yahoo Flea Market, Rakuten Market and other supported purchase sites | Official order mail/history, supported notifications | Payment-service, bank, COD receipt; orders must not be booked twice |
| Resona, Japan Post Bank | Authorized official statement, CSV/PDF/passbook | Account-scoped exact transaction and balance continuity; API approval separate |

The read-only acquisition task and the empty connection probe remain separate.
A future integration must test each provider with actual permission and
represent unavailable sources explicitly. A missing export/API is not evidence
that an account has zero activity. Official browser access can require user
authentication and may be denied; do not bypass protections.

## Core rules

* Provider/account/event identity uses canonical identifiers from a verified
  source, with hashed source identities independently scoped per channel.
  Never fabricate official IDs from a matching date and amount.
* Exact source repeats, conflicting source revisions, exact provider-event
  matches, uncertain overlap, and reference-only evidence are separate decisions.
* Orders, bills, cancelled/pending transactions, and points are not new cash
  postings; payment, charge, refund, sale and withdrawal are distinct.
* Missing or mixed funding, missing date/amount, conflicting metadata, or
  uncertain overlap must not become an automatic posting. A validated
  NewCandidate is not authorization to post.
* All unknown/mismatched evidence is reviewed against the existing ledger
  before a later atomic change. The app's established 「その他（要確認）」 and
  editable-cell behavior remain unchanged.
* Next: private connector adapters, stable provider mapping and canonical hash
  generation, intra-batch reconciliation, transfer-pair/funding split logic,
  revision/atomic commit and editable review projection, then signed device
  verification. No actual financial data is included in these source tests.
