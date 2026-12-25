//! Orbit V2. Fixed three-leg paper exposure, permissionless scheduled advancement.
//! The inputs to settlement are exact SEP-40 observations, never caller supplied.
use super::*;
use soroban_sdk::{contractclient, xdr::ToXdr, Symbol};

pub const FEED: &str = "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63";
pub const NATIVE: &str = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
pub const PERIOD: u64 = 300;
pub const WINDOW: u64 = 3600;
const DEPOSIT_BUFFER: u64 = 30;
const SIZES: [u32; 3] = [100, 100, 50];
const MODE_RECURRING: u32 = 0;
const MODE_HIGH_WATER: u32 = 1;

#[contracttype]
#[derive(Clone)]
pub enum RefKey {
    Ref(u32),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "PulseClient")]
#[allow(dead_code)]
pub trait Pulse {
    fn base(env: Env) -> Asset;
    fn decimals(env: Env) -> u32;
    fn resolution(env: Env) -> u32;
    fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData>;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RefState {
    pub feed: Address,
    pub t0: u64,
    pub prev_time: u64,
    pub prev_price: i128,
}

// Encode all parameters as a canonical Soroban ScVal. The digest binds the
// contract, network and role roster as well as the quote schedule and policy.
#[contracttype]
#[derive(Clone)]
pub struct Agreement {
    pub version: u32,
    pub network: BytesN<32>,
    pub vault: Address,
    pub id: u32,
    pub actors: Vec<Address>,
    pub token: Address,
    pub feed: Address,
    pub asset: Symbol,
    pub base: Symbol,
    pub decimals: u32,
    pub resolution: u32,
    pub t0: u64,
    pub deposit_until: u64,
    pub window: u64,
    pub sizes: Vec<u32>,
    pub direction: Symbol,
    pub cost: u32,
    pub tie: u32,
    pub pool_bps: u32,
    pub stop_bps: u32,
    pub mode: u32,
    pub rate: u32,
    pub deposits: Vec<i64>,
    pub multiplier: u32,
    pub first_loss: bool,
    pub expiry: Symbol,
}

#[contractevent]
pub struct Observed {
    #[topic]
    pub id: u32,
    #[topic]
    pub period: u32,
    pub feed: Address,
    pub t_prev: u64,
    pub p_prev: i128,
    pub t_next: u64,
    pub p_next: i128,
    pub size: u32,
    pub q: u32,
    pub delta: i64,
}

#[contractevent]
pub struct Expired {
    #[topic]
    pub id: u32,
    pub index: u32,
    pub deadline: u64,
}

fn checked_feed(e: &Env) -> PulseClient<'_> {
    let address = Address::from_str(e, FEED);
    let source = PulseClient::new(e, &address);
    assert!(source.base() == Asset::Other(symbol_short!("USD")));
    assert!(source.resolution() == PERIOD as u32 && source.decimals() == 14);
    source
}

fn exact(source: &PulseClient, at: u64) -> i128 {
    let answer = source
        .price(&Asset::Other(symbol_short!("BTC")), &at)
        .unwrap();
    assert!(answer.timestamp == at && answer.price > 0);
    answer.price
}

fn ref_entry(e: &Env, id: u32) -> RefState {
    let state: RefState = e.storage().persistent().get(&RefKey::Ref(id)).unwrap();
    assert!(state.feed == Address::from_str(e, FEED));
    state
}

fn manifest(e: &Env, id: u32, mode: u32, t0: u64) -> Bytes {
    let network = e.ledger().network_id();
    let passphrase = Bytes::from_slice(e, b"Test SDF Network ; September 2015");
    assert!(network == e.crypto().sha256(&passphrase).to_bytes());
    let token: Address = e.storage().instance().get(&symbol_short!("asset")).unwrap();
    assert!(token == Address::from_str(e, NATIVE));
    Agreement {
        version: 2,
        network,
        vault: e.current_contract_address(),
        id,
        actors: owners(e),
        token,
        feed: Address::from_str(e, FEED),
        asset: symbol_short!("BTC"),
        base: symbol_short!("USD"),
        decimals: 14,
        resolution: PERIOD as u32,
        t0,
        deposit_until: t0 - DEPOSIT_BUFFER,
        window: WINDOW,
        sizes: Vec::from_array(e, SIZES),
        direction: symbol_short!("Up"),
        cost: 60,
        tie: 60,
        pool_bps: 3000,
        stop_bps: 1000,
        mode,
        rate: if mode == MODE_RECURRING { 50 } else { 100 },
        deposits: Vec::from_array(e, seed(20, 48)),
        multiplier: 120,
        first_loss: false,
        expiry: symbol_short!("last_done"),
    }
    .to_xdr(e)
}

fn active(e: &Env, id: u32, expected: u32) -> (Round, RefState) {
    let r = read(e, id);
    assert!(
        field(&r.terms, 0) == 2
            && r.phase == 1
            && r.funded == 31
            && expected == r.index
            && expected < 3
    );
    let state = ref_entry(e, id);
    assert!(r.due == state.t0 + (expected as u64 + 1) * PERIOD);
    (r, state)
}

#[contractimpl]
impl Orbit {
    pub fn open_ref(e: Env, id: u32, mode: u32, t0: u64) -> BytesN<32> {
        owners(&e).get(1).unwrap().require_auth();
        let now = e.ledger().timestamp();
        assert!(
            mode <= MODE_HIGH_WATER
                && t0 % PERIOD == 0
                && t0 >= now + PERIOD
                && t0 <= now + 2 * PERIOD
        );
        assert!(
            !e.storage().persistent().has(&id) && !e.storage().persistent().has(&RefKey::Ref(id))
        );
        let digest = e.crypto().sha256(&manifest(&e, id, mode, t0)).to_bytes();
        checked_feed(&e);
        // Compact lookup of mode and weights. No forecast prices in the packet.
        let rate = if mode == MODE_RECURRING { 50 } else { 100 };
        let terms = Bytes::from_slice(&e, &[2, mode as u8, rate, 120, 3, 60, 60, 20, 48, 0]);
        let state = RefState {
            feed: Address::from_str(&e, FEED),
            t0,
            prev_time: 0,
            prev_price: 0,
        };
        let r = Round {
            terms: terms.clone(),
            digest: digest.clone(),
            phase: 0,
            funded: 0,
            index: 0,
            gross: 0,
            peak: 0,
            paid: 0,
            due: t0 - DEPOSIT_BUFFER,
        };
        e.storage().persistent().set(&RefKey::Ref(id), &state);
        store(&e, id, &r);
        Registered {
            id,
            digest: digest.clone(),
            terms,
        }
        .publish(&e);
        digest
    }

    pub fn ref_state(e: Env, id: u32) -> RefState {
        ref_entry(&e, id)
    }

    pub fn agreement(e: Env, id: u32) -> Bytes {
        let r = read(&e, id);
        assert!(field(&r.terms, 0) == 2);
        manifest(&e, id, field(&r.terms, 1), ref_entry(&e, id).t0)
    }

    pub fn fund_ref(e: Env, id: u32, slot: u32, expected_digest: BytesN<32>) {
        let r = read(&e, id);
        assert!(field(&r.terms, 0) == 2 && r.digest == expected_digest);
        let state = ref_entry(&e, id);
        assert!(e.ledger().timestamp() < state.t0 - DEPOSIT_BUFFER);
        collect(&e, id, slot, r, state.t0 + PERIOD);
    }

    pub fn tick_ref(e: Env, id: u32, expected: u32) -> Vec<i64> {
        let (mut r, mut state) = active(&e, id, expected);
        let now = e.ledger().timestamp();
        let end = r.due;
        assert!(now >= end && now < end + WINDOW);
        let begin = end - PERIOD;
        let oracle = checked_feed(&e);
        let prev = if expected == 0 {
            exact(&oracle, begin)
        } else {
            assert!(state.prev_time == begin && state.prev_price > 0);
            state.prev_price
        };
        let next = exact(&oracle, end);
        let q = if next > prev {
            100
        } else if next < prev {
            0
        } else {
            60
        };
        let size = SIZES[expected as usize];
        let delta = pnl(size, q);
        r.gross = r.gross.checked_add(delta).unwrap();
        let stop = stopped(r.peak, r.gross);
        let mode = field(&r.terms, 1);
        let cut = if stop {
            0
        } else {
            payout(mode, 50, r.gross, r.peak, r.paid)
        };
        r.peak = r.peak.max(r.gross);
        r.paid = r.paid.checked_add(cut).unwrap();
        r.index += 1;
        if stop {
            r.phase = 3
        } else if r.index == 3 {
            r.phase = 2
        } else {
            r.due = end + PERIOD
        }
        state.prev_time = end;
        state.prev_price = next;
        e.storage().persistent().set(&RefKey::Ref(id), &state);
        store(&e, id, &r);
        Observed {
            id,
            period: r.index,
            feed: state.feed,
            t_prev: begin,
            p_prev: prev,
            t_next: end,
            p_next: next,
            size,
            q,
            delta,
        }
        .publish(&e);
        let amounts = send(&e, split(cut, weights(&r.terms)));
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

    pub fn expire_ref(e: Env, id: u32, expected: u32) -> Vec<i64> {
        let (r, _) = active(&e, id, expected);
        let deadline = r.due + WINDOW;
        assert!(e.ledger().timestamp() >= deadline);
        Expired {
            id,
            index: r.index,
            deadline,
        }
        .publish(&e);
        release(&e, id, r, 6)
    }
}
