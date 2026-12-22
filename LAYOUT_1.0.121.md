# Ver.1.0.121 — PDF-style screen badges and stable PDF preview
- The approved native PDF badge layout, artwork, captions, palette and PDF export remain unchanged from 1.0.120.
- The corresponding editable WebView captions retain their size and font, with a modest .26px outline (inline .12px). Built-in logo marks receive a limited screen-only alpha compensation for downsampling; opaque and transparent pixels, shape, background, colors, original image files, and custom images are preserved.
- Fix high-zoom preview eviction: visible page images are pinned independently of the bounded off-screen cache. Missing pages are prioritized, existing images are displayed during zoom and refined after a short pause, and a render only replaces the completed page image. No repeated white placeholder when a visible page already has an image.
- Bound the render target by page aspect ratio and visible-page count, and stop redundant status/layout invalidation. Preview saving, external opening, private cache cleanup and verified PDF bytes remain intact.
- No transaction, accounting, backup, OCR, or synchronization changes. Verify the visual weight and zoom on the user's Android device after updating.
