#![no_std]
mod math;
#[cfg(any(feature = "reflector", test))]
mod oracle;
use math::*;
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, symbol_short, token::TokenClient, Address,
    Bytes, BytesN, Env, Vec,
};

// Testnet-only, bounded reference market. The buyer holds up to 250 shares
// at 60 cents and the market maker covers the entire possible upside.
// Slots: treasury, strategist, backers A and B, simulated counterparty.
#[contract]
pub struct Orbit;

#[contracttype]
#[derive(Clone)]
pub struct Round {
    pub terms: Bytes,
    pub digest: BytesN<32>,
    pub phase: u32, // 0 collecting, 1 running, 2 matured, 3 stopped, 4 closed, 5 refunded, 6 expired
    pub funded: u32,
    pub index: u32,
    pub gross: i64,
    pub peak: i64,
    pub paid: i64,
    pub due: u64,
}

#[contractevent]
pub struct Registered {
    #[topic]
    pub id: u32,
    pub digest: BytesN<32>,
    pub terms: Bytes,
}
#[contractevent]
pub struct Deposit {
    #[topic]
    pub id: u32,
    pub slot: u32,
    pub amount: i64,
    pub active: bool,
}
#[contractevent]
pub struct Dividend {
    #[topic]
    pub id: u32,
    #[topic]
    pub period: u32,
    pub gross: i64,
    pub paid: i64,
    pub peak: i64,
    pub stopped: bool,
    pub amounts: Vec<i64>,
}
#[contractevent]
pub struct Released {
    #[topic]
    pub id: u32,
    pub cancelled: bool,
    pub amounts: Vec<i64>,
}
fn owners(e: &Env) -> Vec<Address> {
    e.storage()
        .instance()
        .get(&symbol_short!("actors"))
        .unwrap()
}
fn asset(e: &Env) -> TokenClient<'_> {
    let token: Address = e.storage().instance().get(&symbol_short!("asset")).unwrap();
    TokenClient::new(e, &token)
}
// Testnet ledger 6431978 had minPersistentTTL 120,960 and maxEntryTTL 3,110,400.
// Keep the paired entries, instance and code on the same ~14d / ~30d policy.
// Clamp to the actual host limit, including on short-lived test networks.
fn renew(e: &Env) -> (u32, u32) {
    let target = e.storage().max_ttl().min(518_400);
    let threshold = target.min(241_920);
    e.storage().instance().extend_ttl(threshold, target);
    (threshold, target)
}
fn store(e: &Env, id: u32, r: &Round) {
    e.storage().persistent().set(&id, r);
    let (threshold, target) = renew(e);
    e.storage().persistent().extend_ttl(&id, threshold, target);
    #[cfg(any(feature = "reflector", test))]
    if field(&r.terms, 0) == 2 {
        e.storage()
            .persistent()
            .extend_ttl(&oracle::RefKey::Ref(id), threshold, target);
    }
}
fn read(e: &Env, id: u32) -> Round {
    e.storage().persistent().get(&id).unwrap()
}
fn send(e: &Env, amounts: [i64; 5]) -> Vec<i64> {
    let token = asset(e);
    let roles = owners(e);
    let vault = e.current_contract_address();
    for (i, n) in amounts.iter().enumerate() {
        assert!(*n >= 0);
        if *n > 0 {
            token.transfer(&vault, &roles.get(i as u32).unwrap(), &(*n as i128));
        }
    }
    Vec::from_array(e, amounts)
}
fn field(t: &Bytes, i: u32) -> u32 {
    t.get(i).unwrap() as u32
}
const START: u32 = 10;
#[contractimpl]
impl Orbit {
    pub fn __constructor(e: Env, token: Address, actors: Vec<Address>) {
        assert!(actors.len() == 5);
        for i in 0..5 {
            for j in 0..i {
                assert!(actors.get(i) != actors.get(j));
            }
        }
        e.storage()
            .instance()
            .set(&symbol_short!("actors"), &actors);
        e.storage().instance().set(&symbol_short!("asset"), &token);
        renew(&e);
    }
    pub fn round(e: Env, id: u32) -> Round {
        read(&e, id)
    }

    pub fn open(e: Env, id: u32, terms: Bytes, digest: BytesN<32>) {
        owners(&e).get(1).unwrap().require_auth();
        assert!(!e.storage().persistent().has(&id));
        assert!(terms.len() > START && terms.len() <= START + 24);
        assert!(e.crypto().sha256(&terms).to_bytes() == digest);
        let f = |i| field(&terms, i);
        assert!(f(0) == 1 && f(1) <= 1 && f(2) > 0 && f(2) <= 100 && (100..=150).contains(&f(3)));
        assert!(matches!(f(4), 1 | 7 | 30) && eligible(f(5), f(6)));
        assert!(f(7) > 0 && f(7) + f(8) < 100 && f(8) > 0 && f(9) <= 1);
        for i in START..terms.len() {
            assert!(f(i) <= 100);
        }
        let r = Round {
            terms: terms.clone(),
            digest: digest.clone(),
            phase: 0,
            funded: 0,
            index: 0,
            gross: 0,
            peak: 0,
            paid: 0,
            due: e.ledger().timestamp() + 3600,
        };
        store(&e, id, &r);
        Registered { id, digest, terms }.publish(&e);
    }

    // No late changes to weights. Only the five preassigned roles may deposit.
    pub fn fund(e: Env, id: u32, slot: u32) {
        let r = read(&e, id);
        assert!(field(&r.terms, 0) == 1);
        // V1 alone compresses one virtual day to one real second.
        let due = e.ledger().timestamp() + field(&r.terms, 4) as u64;
        collect(&e, id, slot, r, due);
    }

    // Permissionless once due. Expected index prevents accidental duplicate advances.
    pub fn tick(e: Env, id: u32, expected: u32) -> Vec<i64> {
        let mut r = read(&e, id);
        assert!(
            field(&r.terms, 0) == 1
                && r.phase == 1
                && expected == r.index
                && e.ledger().timestamp() >= r.due
        );
        let t = &r.terms;
        let q = field(t, START + r.index);
        r.gross = pnl(field(t, 5) + field(t, 6), q);
        let stop = stopped(r.peak, r.gross);
        let amount = if stop {
            0
        } else {
            payout(field(t, 1), field(t, 2), r.gross, r.peak, r.paid)
        };
        r.paid += amount;
        r.peak = r.peak.max(r.gross);
        r.index += 1;
        r.due += field(t, 4) as u64;
        if stop {
            r.phase = 3
        } else if r.index + START == t.len() {
            r.phase = 2
        }
        store(&e, id, &r);
        let amounts = send(&e, split(amount, weights(t)));
        Dividend {
            id,
            period: r.index,
            gross: r.gross,
            paid: r.paid,
            peak: r.peak,
            stopped: stop,
            amounts: amounts.clone(),
        }
        .publish(&e);
        amounts
    }

    pub fn close(e: Env, id: u32) -> Vec<i64> {
        let r = read(&e, id);
        assert!(r.phase == 2 || r.phase == 3);
        release(&e, id, r, 4)
    }
    pub fn refund(e: Env, id: u32) -> Vec<i64> {
        let mut r = read(&e, id);
        assert!(r.phase == 0 && e.ledger().timestamp() >= r.due);
        let mut out = seed(field(&r.terms, 7), field(&r.terms, 8));
        for (i, n) in out.iter_mut().enumerate() {
            if r.funded & (1 << i) == 0 {
                *n = 0;
            }
        }
        r.phase = 5;
        store(&e, id, &r);
        let amounts = send(&e, out);
        Released {
            id,
            cancelled: true,
            amounts: amounts.clone(),
        }
        .publish(&e);
        amounts
    }
}
fn collect(e: &Env, id: u32, slot: u32, mut r: Round, first_due: u64) {
    assert!(
        slot < 5 && r.phase == 0 && e.ledger().timestamp() < r.due && r.funded & (1 << slot) == 0
    );
    let from = owners(e).get(slot).unwrap();
    from.require_auth();
    let amount = seed(field(&r.terms, 7), field(&r.terms, 8))[slot as usize];
    r.funded |= 1 << slot;
    if r.funded == 31 {
        r.phase = 1;
        r.due = first_due;
    }
    store(e, id, &r);
    asset(e).transfer(&from, &e.current_contract_address(), &(amount as i128));
    Deposit {
        id,
        slot,
        amount,
        active: r.phase == 1,
    }
    .publish(e);
}
fn release(e: &Env, id: u32, mut r: Round, phase: u32) -> Vec<i64> {
    let out = finish(r.gross, r.paid, weights(&r.terms));
    r.phase = phase;
    r.paid += (r.gross - r.paid).max(0);
    store(e, id, &r);
    let amounts = send(e, out);
    Released {
        id,
        cancelled: false,
        amounts: amounts.clone(),
    }
    .publish(e);
    amounts
}
fn weights(t: &Bytes) -> Weights {
    Weights {
        boost: field(t, 3),
        stake: field(t, 7),
        a: field(t, 8),
        first: field(t, 9),
    }
}
#[cfg(test)]
mod test;
