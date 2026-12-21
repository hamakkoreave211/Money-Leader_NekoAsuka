//! Allocation-free UTF-16 yen parser. JNI owns the input buffer.
#![cfg_attr(not(test), no_std)]
pub mod reconcile;
mod reconcile_wire;

const MAX: i64 = 999_999_999;
const INVALID: i64 = -1;

fn parse_amount(text: &[u16]) -> i64 {
    if text.is_empty() {
        return INVALID;
    }
    let mut value = 0_i64;
    let mut group = 0_usize;
    let mut comma = false;
    for &c in text {
        match c {
            44 => {
                if group == 0 || (comma && group != 3) || (!comma && group > 3) {
                    return INVALID;
                }
                comma = true;
                group = 0;
            }
            48..=57 => {
                let digit = i64::from(c - 48);
                if value > (MAX - digit) / 10 {
                    return INVALID;
                }
                value = value * 10 + digit;
                group += 1;
                if comma && group > 3 {
                    return INVALID;
                }
            }
            _ => return INVALID,
        }
    }
    if comma && group != 3 { INVALID } else { value }
}

/// Parse a normalized UTF-16 integer amount (no allocation).
///
/// # Safety
/// A non-null pointer must refer to an aligned, readable buffer of at least
/// `len` initialized u16 elements valid for the entire call. No retention.
#[no_mangle]
pub unsafe extern "C" fn ledger_parse_amount_utf16(text: *const u16, len: usize) -> i64 {
    if text.is_null() || len == 0 || len > isize::MAX as usize / core::mem::size_of::<u16>() {
        return INVALID;
    }
    parse_amount(unsafe { core::slice::from_raw_parts(text, len) })
}

#[cfg(not(test))]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo<'_>) -> ! {
    extern "C" { fn abort() -> !; }
    unsafe { abort() }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn boundaries_and_utf16() {
        for (input, expected) in [
            ("", -1), ("0", 0), ("000000000000000000001", 1),
            ("000,001", 1), ("999,999,999", MAX), ("1000000000", -1),
            ("1,000,000,000", -1), ("0,000", 0), ("1,00", -1),
            ("1234,000", -1), (",100", -1), ("100,", -1), ("1,,000", -1),
            ("+1", -1), ("-1", -1), ("1.0", -1), ("1\n", -1),
            ("１", -1), ("1\0", -1), ("1😀", -1)
        ] {
            let units: Vec<_> = input.encode_utf16().collect();
            assert_eq!(parse_amount(&units), expected, "{input:?}");
            assert_eq!(unsafe { ledger_parse_amount_utf16(units.as_ptr(), units.len()) }, expected);
        }
        assert_eq!(unsafe { ledger_parse_amount_utf16(core::ptr::null(), 1) }, INVALID);
        assert_eq!(unsafe { ledger_parse_amount_utf16(core::ptr::null(), 0) }, INVALID);
    }
}
