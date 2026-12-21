//! Pure, conservative cross-channel evidence classification (development core).
//! No credentials, network, storage, clock, or ledger writes. A caller must
//! normalize/hash identifiers and verify account binding before using this module.

const MAX_AMOUNT: u64 = 999_999_999;
const MAX_ROWS: usize = 20_000;
pub type Hash = [u8; 32];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Channel { OfficialApi, OfficialFile, OfficialScreen, Mail, Notification, Manual }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event { Order, Payment, Refund, Charge, Bill, Sale, Withdrawal, Point }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status { Settled, Pending, Cancelled, Unknown }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Funding { Cash, Balance, Points, Bank, Card, Deferred, Carrier, Mixed, Unknown }

/// Date is the service's transaction date (not message arrival time), YYYYMMDD.
/// The provider/account and event scope must be normalized at the trusted boundary.
/// provider_ref is a canonical provider-event identifier, NEVER a mail ID or
/// a hash manufactured from date/amount/merchant. source_ref is channel-scoped.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Evidence {
    pub provider: u16,
    pub account: Hash,
    pub channel: Channel,
    pub source_ref: Hash,
    pub provider_ref: Option<Hash>,
    pub event: Event,
    pub status: Status,
    pub date: Option<u32>,
    pub amount: Option<u64>,
    pub funding: Funding,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Review { Invalid, SourceChanged, ConflictingIdentity, MultipleMatches, PossibleOverlap, Incomplete }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decision {
    AlreadySeen,
    LinkedExisting(usize),
    ReferenceOnly,
    NewCandidate, // not a posting authorization; entire batch needs a commit check
    NeedsReview(Review),
}

fn nonzero(h: &Hash) -> bool { h.iter().any(|v| *v != 0) }
fn leap(y: u32) -> bool { y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) }
fn ordinal(day: u32) -> Option<u32> {
    let (y, m, d) = (day / 10000, day / 100 % 100, day % 100);
    if !(2000..=2099).contains(&y) || !(1..=12).contains(&m) || d == 0 {
        return None;
    }
    let lengths = [31_u32, if leap(y) { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if d > lengths[(m - 1) as usize] { return None; }
    let n = y - 1;
    Some(365 * n + n / 4 - n / 100 + n / 400
        + lengths[..(m - 1) as usize].iter().sum::<u32>() + d)
}
fn valid(e: &Evidence) -> bool {
    e.provider != 0 && nonzero(&e.account) && nonzero(&e.source_ref)
        && e.provider_ref.as_ref().map_or(true, nonzero)
        && e.date.map_or(true, |v| ordinal(v).is_some())
        && e.amount.map_or(true, |v| v > 0 && v <= MAX_AMOUNT)
}
fn official(c: Channel) -> bool {
    matches!(c, Channel::OfficialApi | Channel::OfficialFile | Channel::OfficialScreen)
}
fn movement(e: Event) -> bool {
    matches!(e, Event::Payment | Event::Refund | Event::Charge | Event::Sale | Event::Withdrawal)
}
fn complete(e: &Evidence) -> bool {
    e.status == Status::Settled && e.date.is_some() && e.amount.is_some()
        && !matches!(e.funding, Funding::Unknown | Funding::Mixed)
}
fn same_scope(a: &Evidence, b: &Evidence) -> bool {
    a.provider == b.provider && a.account == b.account
}
fn same_event_identity(a: &Evidence, b: &Evidence) -> bool {
    same_scope(a, b) && a.event == b.event
        && a.provider_ref.is_some() && a.provider_ref == b.provider_ref
}
fn consistent(a: &Evidence, b: &Evidence) -> bool {
    a.status == b.status && a.date == b.date && a.amount == b.amount
        && a.funding == b.funding
}
// Similarity is solely a HOLD signal. Same date and amount never prove equality.
// Different providers can describe the same movement (e.g. shop and wallet).
// A known different event-scoped identifier on the SAME account rules out a duplicate.
fn plausible(a: &Evidence, b: &Evidence) -> bool {
    if !(movement(a.event) && movement(b.event)) { return false; }
    let incoming = |e| matches!(e, Event::Refund | Event::Sale | Event::Charge);
    // Charge and payment can represent an internal transfer and an expense; do
    // not auto-collapse them. Across different service views same-direction
    // rows can be the same settlement even if one labels it differently.
    if incoming(a.event) != incoming(b.event) { return false; }
    if same_scope(a, b) && a.event == b.event
        && a.provider_ref.is_some() && b.provider_ref.is_some()
        && a.provider_ref != b.provider_ref { return false; }
    if let (Some(x), Some(y)) = (a.amount, b.amount) {
        if x != y { return false; }
    }
    if let (Some(x), Some(y)) = (a.date.and_then(ordinal), b.date.and_then(ordinal)) {
        if x.abs_diff(y) > 1 { return false; }
    }
    // Unknown values in same service/account keep an otherwise plausible row on hold.
    same_scope(a, b) || (a.amount.is_some() && a.date.is_some() && b.amount.is_some() && b.date.is_some())
}

/// Classify against independently normalized, already-known evidence. Include
/// both ledger and source-snapshot evidence; indices are not durable IDs.
/// Caller must also compare candidates within the same incoming batch and
/// preserve atomicity and ledger revision before applying any future changes.
/// Missing/ambiguous information stays non-posting; no guess fills amounts.
pub fn classify(candidate: &Evidence, known: &[Evidence]) -> Decision {
    use Decision::*;
    if !valid(candidate) || known.len() > MAX_ROWS || known.iter().any(|e| !valid(e)) {
        return NeedsReview(Review::Invalid);
    }
    let mut seen = 0;
    let mut exact: Option<usize> = None;
    let mut overlap = false;
    for (i, old) in known.iter().enumerate() {
        if same_scope(candidate, old) && candidate.channel == old.channel
            && candidate.source_ref == old.source_ref {
            if candidate != old { return NeedsReview(Review::SourceChanged); }
            seen += 1;
            if seen > 1 { return NeedsReview(Review::MultipleMatches); }
            continue;
        }
        if same_event_identity(candidate, old) {
            if !consistent(candidate, old) || !complete(candidate) {
                return NeedsReview(Review::ConflictingIdentity);
            }
            if exact.replace(i).is_some() { return NeedsReview(Review::MultipleMatches); }
        } else if plausible(candidate, old) {
            overlap = true;
        }
    }
    if seen == 1 { return AlreadySeen; }
    if let Some(i) = exact { return LinkedExisting(i); }
    if !movement(candidate.event) || candidate.status != Status::Settled {
        return ReferenceOnly;
    }
    if overlap { return NeedsReview(Review::PossibleOverlap); }
    if !official(candidate.channel) { return ReferenceOnly; }
    if candidate.provider_ref.is_none() || !complete(candidate) {
        return NeedsReview(Review::Incomplete);
    }
    NewCandidate
}

#[cfg(test)]
mod tests {
    use super::*;
    fn base() -> Evidence {
        Evidence { provider: 1, account: [1; 32], channel: Channel::OfficialFile,
            source_ref: [2; 32], provider_ref: Some([3; 32]), event: Event::Payment,
            status: Status::Settled, date: Some(20261201), amount: Some(1200),
            funding: Funding::Balance }
    }
    #[test] fn verified_new_and_replay() {
        let e = base();
        assert_eq!(classify(&e, &[]), Decision::NewCandidate);
        assert_eq!(classify(&e, &[e]), Decision::AlreadySeen);
        assert_eq!(classify(&e, &[e,e]), Decision::NeedsReview(Review::MultipleMatches));
    }
    #[test] fn same_event_across_channels() {
        let e=base(); let old=Evidence{channel:Channel::OfficialApi,source_ref:[4;32],..e};
        assert_eq!(classify(&e,&[old]),Decision::LinkedExisting(0));
        assert_eq!(classify(&e,&[old,old]),Decision::NeedsReview(Review::MultipleMatches));
        for old in [Evidence{amount:Some(1300),..old}, Evidence{date:Some(20261130),..old},
            Evidence{funding:Funding::Card,..old}, Evidence{status:Status::Cancelled,..old}] {
            assert_eq!(classify(&e,&[old]),Decision::NeedsReview(Review::ConflictingIdentity));
        }
    }
    #[test] fn source_revision_is_not_overwritten() {
        let e=base(); let old=Evidence{amount:Some(1600),..e};
        assert_eq!(classify(&e,&[old]),Decision::NeedsReview(Review::SourceChanged));
    }
    #[test] fn weak_matches_hold_and_scope_matters() {
        let e=base();
        let mail=Evidence{channel:Channel::Mail,source_ref:[4;32],provider_ref:None,..e};
        assert_eq!(classify(&e,&[mail]),Decision::NeedsReview(Review::PossibleOverlap));
        let wallet=Evidence{provider:2,account:[5;32],source_ref:[6;32],provider_ref:Some([7;32]),
            date:Some(20261130),..e};
        assert_eq!(classify(&e,&[wallet]),Decision::NeedsReview(Review::PossibleOverlap));
        let other=Evidence{provider_ref:Some([7;32]),source_ref:[8;32],..e};
        assert_eq!(classify(&e,&[other]),Decision::NewCandidate);
        let wrong_account=Evidence{account:[8;32],source_ref:[9;32],..e};
        assert_eq!(classify(&e,&[wrong_account]),Decision::NeedsReview(Review::PossibleOverlap));
    }
    #[test] fn order_refund_bill_cancellation_not_payment() {
        let e=base();
        for event in [Event::Order,Event::Bill,Event::Point] {
            assert_eq!(classify(&Evidence{event,..e},&[]),Decision::ReferenceOnly);
        }
        for status in [Status::Pending,Status::Cancelled,Status::Unknown] {
            assert_eq!(classify(&Evidence{status,..e},&[]),Decision::ReferenceOnly);
        }
        assert_eq!(classify(&e,&[Evidence{event:Event::Refund,source_ref:[8;32],..e}]),Decision::NewCandidate);
    }
    #[test] fn no_guessed_values_or_untrusted_posting() {
        let e=base();
        for candidate in [Evidence{amount:None,..e},Evidence{date:None,..e},
            Evidence{funding:Funding::Unknown,..e},Evidence{funding:Funding::Mixed,..e},
            Evidence{provider_ref:None,..e}] {
            assert_eq!(classify(&candidate,&[]),Decision::NeedsReview(Review::Incomplete));
        }
        for channel in [Channel::Mail,Channel::Notification,Channel::Manual] {
            assert_eq!(classify(&Evidence{channel,..e},&[]),Decision::ReferenceOnly);
        }
    }
    #[test] fn date_validation_and_year_rollover() {
        let e=base();
        for day in [20260229,20261301,20260431,20260001,20261200,19991231] {
            assert_eq!(classify(&Evidence{date:Some(day),..e},&[]),Decision::NeedsReview(Review::Invalid));
        }
        assert_eq!(ordinal(20240229).unwrap()+1,ordinal(20240301).unwrap());
        assert_eq!(ordinal(20261231).unwrap()+1,ordinal(20270101).unwrap());
        for amount in [0,1_000_000_000] {
            assert_eq!(classify(&Evidence{amount:Some(amount),..e},&[]),Decision::NeedsReview(Review::Invalid));
        }
        assert_eq!(classify(&Evidence{source_ref:[0;32],..e},&[]),Decision::NeedsReview(Review::Invalid));
    }
}
