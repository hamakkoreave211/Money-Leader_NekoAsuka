# Ver.1.0.120 — PDF badge parity
- The confirmed 1.0.119 WebView, logo assets, accounting logic and saved-data formats are unchanged.
- Native PDF table badges share a fixed 72pt width (including account, category, shop and payment columns); table columns reserve the same width before distributing remaining space. A narrow suffix wraps rather than compressing a badge.
- PDF geometry scales the WebView's 128 × 32/46px outer frame, 126 × 30px art, separate 14px caption row, 1px border and 3px corners. The compact inline and chart contexts are proportionally scaled for their own available space.
- Uses the same 11px/700 bundled Japanese caption font at PDF scale with CSS-equivalent stroke and width fitting, without double fake bold. Existing palette, artwork processing and custom-logo aspect ratio are preserved. The edited caption is resolved per transaction/column or globally, and table row height reserves actual caption space before pagination.
- Existing PDF exports are unchanged on disk; export again after installing to obtain the revised format. Android device viewing remains a separate check.
