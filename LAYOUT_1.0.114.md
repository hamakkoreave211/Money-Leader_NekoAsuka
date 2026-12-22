# Aurelia Ledger Ver.1.0.114 (2026-12-22)
- Financial Report heading: approximately twice the former English font size, centered without frames on both English title and Japanese subtitle. Navigation arrows share the page-number row, freeing the full heading width.
- Period label stays on one line (same complete date values); left KPI amounts use very bold characters and thick colored borders. Chart remains wider than the amount column.
- Expense breakdown directly precedes living costs and support plans; donut and comparison bar color pair are identical: blue for planned living costs, red for actual balance regardless of sign. The existing signed zero-axis is retained.
- Actual ratio = actual cash/physical-store net / registered living-cost setting × 100, signed, one decimal place. Missing actual is not zero; a zero denominator is not computable; existing partial-registration note is retained. Display is bright red, heavy type, thick outline. The native PDF uses the matching colors and ratio.
- Data keys, selected date range, historical account transactions, support-plan and backup compatibility unchanged. No personal financial records or signing credentials included.
- JS regression, browser layout and native PDF compile/build checks; Android physical device verification remains separate.
