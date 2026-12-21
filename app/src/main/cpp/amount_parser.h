#pragma once
#include <stddef.h>
#include <stdint.h>

namespace ledger {
// Input has already undergone the original, service-specific currency/space
// normalization. Accept exactly ASCII digits or correctly grouped thousands.
// Invalid or outside the existing ledger's 0..999999999 limit -> -1.
// Single pass, no allocation, no exception, no floating-point arithmetic.
template <typename Char>
constexpr int64_t parse_amount(const Char* text, size_t length) noexcept {
    if (!text || !length) return -1;
    int64_t value = 0;
    size_t group = 0;
    bool comma = false;
    for (size_t i = 0; i < length; ++i) {
        const auto c = text[i];
        if (c == ',') {
            if (group == 0 || (comma ? group != 3 : group > 3)) return -1;
            comma = true;
            group = 0;
        } else {
            if (c < '0' || c > '9') return -1;
            const int digit = static_cast<int>(c - '0');
            if (value > (999999999LL - digit) / 10) return -1;
            value = value * 10 + digit;
            ++group;
            if (comma && group > 3) return -1;
        }
    }
    return (comma && group != 3) ? -1 : value;
}
}
