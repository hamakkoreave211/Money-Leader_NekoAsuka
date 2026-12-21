# Ver.1.0.97
- Remove 240ms perspective/opacity page turns. Ten ledger pages switch immediately, keeping the existing navigation and swipe controls. Disable scroll anchoring inside the page region and smooth scroll on the document. No changes to ledger state or format.
- Gmail and Android notification polling/acknowledgement use independent bridge request slots. Both may read independently; each plan is built against the current ledger state and saved synchronously before acknowledgement. A stalled Gmail status does not delay a new Android notification and vice versa. Retain the periodic and native wake-up routes.
- Guard edits, statement/delta previews, recovery, and backup. Skip DOM status writes when the text is unchanged. Existing amount/evidence rules, P revision, pinned producer, and external connectors remain unchanged.
- No new direct transaction APIs; previous active six services retain their existing receipt routes.
