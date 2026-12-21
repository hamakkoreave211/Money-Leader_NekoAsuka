# Read-only payment acquisition and batch reconciliation — next development stage
Based on signed 1.0.88. The runtime is unchanged and no new APK is released for this candidate.
The Rust core now maps the six enabled payment services to stable internal IDs and produces a bounded, immutable batch plan:
- Exact repeats and consistent same-event evidence share one deterministic representative, prioritizing official evidence.
- Source revisions and conflicting event identity propagate to all affected group members.
- Same date/amount without authoritative identity is a hold, not a duplicate verdict.
- Distinguish orders, pending bills, refunds, charges, sale, withdrawal and actual settlement.
- A held representative never retains an accepted sibling link; validation errors leave output unchanged.
- Limit batch to 1,024 evidence rows and known context to 20,000; caller owns buffers. This is preparation only. No account grant, transaction posting, backup writing, checkpoint advancement, network calls or file transfers.
- Tests use synthetic records, not the user's real ledger, and cover reordering, repeated messages, distinct payments, group conflicts and capacity.
Next: verified channel adapter and JNI/runtime bridge; then revision-bound private delta delivery with atomic ledger commit and editable review; then actual device monitoring. Production must preserve existing ledger data and distinguish confirmed transfer/settlement from reference evidence.
