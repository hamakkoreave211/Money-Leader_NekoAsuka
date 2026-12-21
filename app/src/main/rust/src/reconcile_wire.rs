//! Bounded little-endian version-1 JNI wire boundary. Only the validated,
//! normalized Evidence type is passed to the pure reconciliation core.
use crate::reconcile::{self, BatchDecision, BatchError, Channel, Decision, Evidence, Event, Funding, Hash, Review, Status};
use core::{ffi::c_void, mem::size_of, ptr::NonNull, slice};

const ROW: usize = 116;
const MAX_INCOMING: usize = 1024;
const MAX_KNOWN: usize = 20_000;
const INVALID: i32 = -1;
const BOUNDS: i32 = -2;
const ALLOCATION: i32 = -3;
extern "C" { fn malloc(n: usize) -> *mut c_void; fn free(p: *mut c_void); }

// The only owned heap buffers are temporary bounded copies of typed records.
// T: Copy prevents needing to track partially initialized element destructors.
struct Buffer<T: Copy> { p: NonNull<T>, n: usize }
impl<T: Copy> Buffer<T> {
    fn new(n: usize) -> Option<Self> {
        let p = if n == 0 { NonNull::dangling() } else {
            NonNull::new(unsafe { malloc(n.checked_mul(size_of::<T>())?) }.cast::<T>())?
        };
        Some(Self { p, n })
    }
    fn write(&mut self, i: usize, value: T) { debug_assert!(i < self.n); unsafe { self.p.as_ptr().add(i).write(value); } }
    // All elements must have been initialized by write before borrowing.
    unsafe fn initialized(&self) -> &[T] { unsafe { slice::from_raw_parts(self.p.as_ptr(), self.n) } }
    unsafe fn initialized_mut(&mut self) -> &mut [T] { unsafe { slice::from_raw_parts_mut(self.p.as_ptr(), self.n) } }
}
impl<T: Copy> Drop for Buffer<T> {
    fn drop(&mut self) { if self.n != 0 { unsafe { free(self.p.as_ptr().cast()); } } }
}
fn hash(v: &[u8]) -> Hash { let mut h = [0;32]; h.copy_from_slice(v); h }
fn nonzero(h: &Hash) -> bool { h.iter().any(|x| *x != 0) }
fn decode(v: &[u8]) -> Option<Evidence> {
    if v.len() != ROW || v[7] != 0 || v[6] & !7 != 0 { return None; }
    let provider = u16::from_le_bytes(v[0..2].try_into().ok()?);
    if !(1..=6).contains(&provider) { return None; }
    let channel = match v[2] { 1=>Channel::OfficialApi,2=>Channel::OfficialFile,3=>Channel::OfficialScreen,4=>Channel::Mail,5=>Channel::Notification,6=>Channel::Manual,_=>return None };
    let event = match v[3] { 1=>Event::Order,2=>Event::Payment,3=>Event::Refund,4=>Event::Charge,5=>Event::Bill,6=>Event::Sale,7=>Event::Withdrawal,8=>Event::Point,_=>return None };
    let status = match v[4] { 1=>Status::Settled,2=>Status::Pending,3=>Status::Cancelled,4=>Status::Unknown,_=>return None };
    let funding = match v[5] { 1=>Funding::Cash,2=>Funding::Balance,3=>Funding::Points,4=>Funding::Bank,5=>Funding::Card,6=>Funding::Deferred,7=>Funding::Carrier,8=>Funding::Mixed,9=>Funding::Unknown,_=>return None };
    let day = u32::from_le_bytes(v[8..12].try_into().ok()?);
    let amount = u64::from_le_bytes(v[12..20].try_into().ok()?);
    let reference = hash(&v[84..116]);
    let flags = v[6];
    if (flags & 1 != 0) != nonzero(&reference) || (flags & 2 != 0) != (day != 0) || (flags & 4 != 0) != (amount != 0) { return None; }
    Some(Evidence { provider, channel, event, status, funding,
        account:hash(&v[20..52]), source_ref:hash(&v[52..84]),
        provider_ref:(flags & 1 != 0).then_some(reference),
        date:(flags & 2 != 0).then_some(day), amount:(flags & 4 != 0).then_some(amount) })
}
fn parse(bytes: &[u8]) -> Result<Buffer<Evidence>,i32> {
    let mut b = Buffer::new(bytes.len()/ROW).ok_or(ALLOCATION)?;
    for (i, v) in bytes.chunks_exact(ROW).enumerate() { b.write(i,decode(v).ok_or(INVALID)?); }
    Ok(b)
}
fn review_code(v: Review) -> i32 { match v { Review::Invalid=>1,Review::SourceChanged=>2,Review::ConflictingIdentity=>3,Review::MultipleMatches=>4,Review::PossibleOverlap=>5,Review::Incomplete=>6 } }
fn decision_code(v: BatchDecision) -> (i32,i32) {
    match v {
        BatchDecision::SameBatch(i)=>(6,i as i32),
        BatchDecision::Classified(d)=>match d {
            Decision::AlreadySeen=>(1,-1),Decision::LinkedExisting(i)=>(2,i as i32),
            Decision::ReferenceOnly=>(3,-1),Decision::NewCandidate=>(4,-1),
            Decision::NeedsReview(r)=>(5,review_code(r)),
        },
    }
}
fn prepare(incoming: &[u8], known: &[u8], out: &mut [i32]) -> i32 {
    if incoming.len()%ROW!=0 || known.len()%ROW!=0 { return INVALID; }
    let n=incoming.len()/ROW; let k=known.len()/ROW;
    if n>MAX_INCOMING || k>MAX_KNOWN || out.len()!=n*2 { return BOUNDS; }
    let a=match parse(incoming) { Ok(v)=>v,Err(e)=>return e };
    let b=match parse(known) { Ok(v)=>v,Err(e)=>return e };
    let mut plan=match Buffer::new(n) { Some(v)=>v,None=>return ALLOCATION };
    for i in 0..n { plan.write(i,BatchDecision::Classified(Decision::ReferenceOnly)); }
    let outcome=unsafe { reconcile::classify_batch(a.initialized(),b.initialized(),plan.initialized_mut()) };
    if let Err(e)=outcome { return match e { BatchError::Bounds=>BOUNDS,BatchError::InvalidEvidence=>INVALID }; }
    for (i, d) in unsafe {plan.initialized()}.iter().enumerate() {
        let (code,arg)=decision_code(*d);out[i*2]=code;out[i*2+1]=arg;
    }
    0
}
/// The JNI caller supplies readable byte buffers and a writable, aligned i32
/// output array of exactly two elements per incoming row. Buffers must not
/// overlap. Zero-length buffers may be null; no pointers are retained.
/// No output is changed on a rejected plan.
#[no_mangle]
pub unsafe extern "C" fn ledger_reconcile_batch_v1(
    incoming:*const u8, n:usize, known:*const u8, k:usize, out:*mut i32, len:usize
)->i32 {
    if n>MAX_INCOMING*ROW || k>MAX_KNOWN*ROW || len>MAX_INCOMING*2 { return BOUNDS; }
    if (n!=0&&incoming.is_null())||(k!=0&&known.is_null())||
      (len!=0&&(out.is_null()||(out as usize)%core::mem::align_of::<i32>()!=0)) { return INVALID; }
    let incoming=if n==0 {&[]}else{unsafe{slice::from_raw_parts(incoming,n)}};
    let known=if k==0 {&[]}else{unsafe{slice::from_raw_parts(known,k)}};
    let out=if len==0 {&mut []}else{unsafe{slice::from_raw_parts_mut(out,len)}};
    prepare(incoming,known,out)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn row(provider:u16, channel:u8, source:u8, reference:u8, amount:u64)->[u8;ROW] {
        let mut r=[0;ROW];r[0..2].copy_from_slice(&provider.to_le_bytes());
        r[2]=channel;r[3]=2;r[4]=1;r[5]=2;r[6]=7;
        r[8..12].copy_from_slice(&20261221_u32.to_le_bytes());r[12..20].copy_from_slice(&amount.to_le_bytes());
        r[20..52].fill(1);r[52..84].fill(source);r[84..116].fill(reference);r
    }
    #[test] fn wire_roundtrip_order_conflict_and_link() {
        let official=row(1,2,2,3,500);let mail=row(1,4,4,3,500);
        let mut out=[-99;4];assert_eq!(prepare(&[mail,official].concat(),&[],&mut out),0);
        assert_eq!(out,[6,1,4,-1]);
        let wrong=row(1,4,4,3,600);assert_eq!(prepare(&[official,wrong].concat(),&[],&mut out),0);
        assert_eq!(out,[5,3,5,3]);
        let mut one=[-99;2];assert_eq!(prepare(&mail,&official,&mut one),0);assert_eq!(one,[2,0]);
    }
    #[test] fn invalid_fields_and_bounds_leave_output() {
        let base=row(1,2,2,3,500);let mut out=[88;2];
        for (index,value) in [(0,7),(2,0),(3,9),(4,0),(5,0),(6,15),(7,1),(6,6),(6,5),(6,3)] {
            let mut bad=base;bad[index]=value;assert_eq!(prepare(&bad,&[],&mut out),INVALID);assert_eq!(out,[88;2]);
        }
        let mut bad=base;bad[20..52].fill(0);assert_eq!(prepare(&bad,&[],&mut out),INVALID);
        assert_eq!(prepare(&base[..115],&[],&mut out),INVALID);
        assert_eq!(prepare(&base,&[],&mut out[..1]),BOUNDS);assert_eq!(out,[88;2]);
        assert_eq!(unsafe{ledger_reconcile_batch_v1(core::ptr::null(),1,core::ptr::null(),0,out.as_mut_ptr(),2)},INVALID);
        assert_eq!(out,[88;2]);
    }
    #[test] fn six_services_and_empty_batch() {
        for id in 1..=6 { let mut out=[0;2];assert_eq!(prepare(&row(id,2,2,3,500),&[],&mut out),0);assert_eq!(out,[4,-1]); }
        assert_eq!(unsafe{ledger_reconcile_batch_v1(core::ptr::null(),0,core::ptr::null(),0,core::ptr::null_mut(),0)},0);
    }
}
