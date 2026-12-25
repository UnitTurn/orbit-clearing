use super::*;
use crate::oracle::{Asset as FeedAsset, PriceData, RefKey, FEED, NATIVE};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
};

struct Fixture {
    e: Env,
    vault: Address,
    roles: Vec<Address>,
    token: Address,
}
impl Fixture {
    fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        let token = e
            .register_stellar_asset_contract_v2(Address::generate(&e))
            .address();
        let roles = Vec::from_array(
            &e,
            core::array::from_fn::<Address, 5, _>(|_| Address::generate(&e)),
        );
        let vault = e.register(Orbit, (&token, &roles));
        let faucet = StellarAssetClient::new(&e, &token);
        for a in roles.iter() {
            faucet.mint(&a, &(2000 * X as i128));
        }
        Self {
            e,
            vault,
            roles,
            token,
        }
    }
    fn api(&self) -> OrbitClient<'_> {
        OrbitClient::new(&self.e, &self.vault)
    }
    fn balance(&self, address: &Address) -> i128 {
        TokenClient::new(&self.e, &self.token).balance(address)
    }
    fn start(&self, mode: u8) {
        let terms = Bytes::from_slice(
            &self.e,
            &[
                1, mode, 50, 120, 7, 125, 125, 20, 48, 0, 92, 92, 68, 92, 100, 100,
            ],
        );
        self.api()
            .open(&1, &terms, &self.e.crypto().sha256(&terms).to_bytes());
        for slot in 0..5 {
            self.api().fund(&1, &slot);
        }
    }
}

#[test]
fn recurring_and_high_water() {
    for mode in [0, 1] {
        let f = Fixture::new();
        let c = f.api();
        f.start(mode);
        assert_eq!(f.balance(&f.vault), 1200 * X as i128);
        assert!(c.try_fund(&1, &1).is_err());
        assert!(c.try_tick(&1, &0).is_err());
        assert!(c.try_close(&1).is_err());
        let series = if mode == 0 {
            [40, 20, 0, 10, 15, 7]
        } else {
            [80, 0, 0, 0, 20, 0]
        };
        for i in 0..6u32 {
            f.e.ledger().set_timestamp((i + 1) as u64 * 7);
            let amounts = c.tick(&1, &i);
            let n = amounts.iter().sum::<i64>();
            let expected = if i == 5 && mode == 0 {
                75 * X / 10
            } else {
                series[i as usize] * X
            };
            assert_eq!(n, expected);
            assert_eq!(amounts.get(0).unwrap() * 10, n * 3);
            assert!(c.try_tick(&1, &i).is_err());
        }
        assert_eq!(c.round(&1).phase, 2);
        c.close(&1);
        assert_eq!(f.balance(&f.vault), 0);
        assert_eq!(f.balance(&f.roles.get(0).unwrap()), 2030 * X as i128);
        assert!(c.try_close(&1).is_err());
    }
}

#[test]
fn hash_aggregate_and_timeout() {
    let f = Fixture::new();
    let c = f.api();
    let mut terms = Bytes::from_slice(&f.e, &[1, 0, 50, 120, 1, 150, 150, 20, 48, 0, 4]);
    let h = f.e.crypto().sha256(&terms).to_bytes();
    assert!(c.try_open(&1, &terms, &h).is_err()); // Two 9% orders.
    terms.set(6, 100);
    assert!(c.try_open(&1, &terms, &h).is_err()); // Old commitment.
    c.open(&1, &terms, &f.e.crypto().sha256(&terms).to_bytes());
    c.fund(&1, &2);
    assert!(c.try_fund(&1, &2).is_err());
    assert!(c.try_refund(&1).is_err());
    f.e.ledger().set_timestamp(3600);
    c.refund(&1);
    assert_eq!(f.balance(&f.vault), 0);
    assert!(c.try_fund(&1, &0).is_err());
    assert!(c.try_refund(&1).is_err());
}
#[test]
fn gap_and_unauthorized_deposit() {
    let f = Fixture::new();
    let c = f.api();
    let terms = Bytes::from_slice(&f.e, &[1, 0, 50, 120, 1, 125, 125, 20, 48, 0, 4]);
    c.open(&9, &terms, &f.e.crypto().sha256(&terms).to_bytes());
    f.e.mock_auths(&[]);
    assert!(c.try_fund(&9, &0).is_err());
    f.e.mock_all_auths();
    for slot in 0..5 {
        c.fund(&9, &slot);
    }
    f.e.ledger().set_timestamp(1);
    c.tick(&9, &0);
    assert_eq!(c.round(&9).phase, 3);
    assert_eq!(
        c.close(&9),
        Vec::from_array(&f.e, [960 * X, 0, 0, 0, 240 * X])
    );
    assert_eq!(f.balance(&f.vault), 0);
}
#[test]
fn weights_rounding_and_first_loss() {
    let w = Weights {
        boost: 120,
        stake: 20,
        a: 48,
        first: 0,
    };
    assert_eq!(
        split(100 * X, w),
        [30 * X, 161538462, 323076923, 215384615, 0]
    );
    assert_eq!(
        finish(-10 * X, 0, w),
        [1000 * X, 18 * X, 432 * X / 10, 288 * X / 10, 110 * X]
    );
    assert_eq!(
        finish(-10 * X, 0, Weights { first: 1, ..w }),
        [1000 * X, 10 * X, 48 * X, 32 * X, 110 * X]
    );
    assert_eq!(payout(0, 50, 30 * X, 80 * X, 60 * X), 0);
    assert_eq!(payout(1, 100, 80 * X, 80 * X, 80 * X), 0);
}

#[test]
fn first_loss_end_to_end() {
    let f = Fixture::new();
    let c = f.api();
    // A loss of 10 is entirely charged to the strategist first.
    let terms = Bytes::from_slice(&f.e, &[1, 0, 50, 120, 1, 125, 125, 20, 48, 1, 56]);
    c.open(&7, &terms, &f.e.crypto().sha256(&terms).to_bytes());
    for slot in 0..5 {
        c.fund(&7, &slot);
    }
    f.e.ledger().set_timestamp(1);
    c.tick(&7, &0);
    assert_eq!(
        c.close(&7),
        Vec::from_array(&f.e, [1000 * X, 10 * X, 48 * X, 32 * X, 110 * X])
    );
    assert_eq!(f.balance(&f.roles.get(1).unwrap()), 1990 * X as i128);
    assert_eq!(f.balance(&f.roles.get(2).unwrap()), 2000 * X as i128);
    assert_eq!(f.balance(&f.vault), 0);
}

#[test]
fn multi_round_isolation() {
    let f = Fixture::new();
    let c = f.api();
    for (id, quote) in [(1, 70), (2, 0)] {
        let terms = Bytes::from_slice(&f.e, &[1, 0, 50, 120, 1, 125, 125, 20, 48, 0, quote]);
        c.open(&id, &terms, &f.e.crypto().sha256(&terms).to_bytes());
        for slot in 0..5 {
            c.fund(&id, &slot);
        }
    }
    assert_eq!(f.balance(&f.vault), 2400 * X as i128);
    f.e.ledger().set_timestamp(1);
    c.tick(&1, &0);
    c.tick(&2, &0);
    assert_eq!(c.round(&1).paid, 125 * X / 10);
    assert_eq!(c.round(&2).gross, -150 * X);
    assert_eq!(f.balance(&f.vault), (2400 * X - 125 * X / 10) as i128);
    assert_eq!(c.close(&2).get(0), Some(950 * X));
    assert_eq!(f.balance(&f.vault), (1200 * X - 125 * X / 10) as i128);
    assert!(c.try_close(&2).is_err());
    assert_eq!(c.round(&1).phase, 2);
    c.close(&1);
    assert_eq!(f.balance(&f.vault), 0);
}

// Fixed-address mocks let the tests exercise the exact same network and
// allowlist checks as the deployed WASM. No test-only overrides in the vault.
#[contract]
struct MockFeed;
#[contractimpl]
impl MockFeed {
    pub fn base(_: Env) -> FeedAsset {
        FeedAsset::Other(symbol_short!("USD"))
    }
    pub fn decimals(e: Env) -> u32 {
        e.storage()
            .instance()
            .get(&symbol_short!("decimals"))
            .unwrap_or(14)
    }
    pub fn resolution(_: Env) -> u32 {
        300
    }
    pub fn price(e: Env, asset: FeedAsset, timestamp: u64) -> Option<PriceData> {
        assert_eq!(asset, FeedAsset::Other(symbol_short!("BTC")));
        e.storage().instance().get(&timestamp)
    }
}
#[contract]
struct TestCoin;
#[contractimpl]
impl TestCoin {
    pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let balances = e.storage().instance();
        let deny: Option<Address> = balances.get(&symbol_short!("deny"));
        assert!(deny != Some(to.clone()));
        let a: i128 = balances.get(&from).unwrap_or(0);
        let b: i128 = balances.get(&to).unwrap_or(0);
        assert!(a >= amount && amount > 0 && from != to);
        balances.set(&from, &(a - amount));
        balances.set(&to, &(b + amount));
    }
    pub fn balance(e: Env, id: Address) -> i128 {
        e.storage().instance().get(&id).unwrap_or(0)
    }
}
const T0: u64 = 1_800;
impl Fixture {
    fn reference() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(T0 - 450);
        let network = e
            .crypto()
            .sha256(&Bytes::from_slice(&e, b"Test SDF Network ; September 2015"))
            .to_bytes()
            .to_array();
        e.ledger().set_network_id(network);
        e.ledger().set_max_entry_ttl(3_110_400);
        let token = Address::from_str(&e, NATIVE);
        e.register_at(&token, TestCoin, ());
        e.register_at(&Address::from_str(&e, FEED), MockFeed, ());
        let roles = Vec::from_array(
            &e,
            core::array::from_fn::<Address, 5, _>(|_| Address::generate(&e)),
        );
        e.as_contract(&token, || {
            for who in roles.iter() {
                e.storage().instance().set(&who, &(4000_i128 * X as i128));
            }
        });
        let vault = e.register(Orbit, (&token, &roles));
        Self {
            e,
            roles,
            token,
            vault,
        }
    }
    fn quote(&self, i: u64, p: i128) {
        self.quote_at(T0 + 300 * i, p, T0 + 300 * i);
    }
    fn quote_at(&self, at: u64, price: i128, timestamp: u64) {
        self.e.as_contract(&Address::from_str(&self.e, FEED), || {
            self.e
                .storage()
                .instance()
                .set(&at, &PriceData { price, timestamp });
        });
    }
    fn activate(&self, id: u32, mode: u32) {
        let c = self.api();
        let h = c.open_ref(&id, &mode, &T0);
        assert_eq!(self.e.crypto().sha256(&c.agreement(&id)).to_bytes(), h);
        for i in 0..5 {
            c.fund_ref(&id, &i, &h);
        }
        assert_eq!(c.round(&id).due, T0 + 300);
    }
    fn now(&self, at: u64) {
        self.e.ledger().set_timestamp(at);
    }
}

#[test]
fn twin_reference_rounds_same_quotes_diff_payouts() {
    let f = Fixture::reference();
    let c = f.api();
    f.activate(1, 0);
    f.activate(2, 1);
    assert_eq!(c.round(&1).terms.get(2), Some(50));
    assert_eq!(c.round(&2).terms.get(2), Some(100));
    assert_ne!(c.round(&1).digest, c.round(&2).digest);
    // The last digit is deliberately significant beyond JS Number precision.
    let p = 4_967_506_000_473_429_890_i128;
    for (i, delta) in [0, 1, -1, 2].into_iter().enumerate() {
        f.quote(i as u64, p + delta);
    }
    for i in 0..3 {
        f.now(T0 + (i as u64 + 1) * 300 + 12);
        for id in [1, 2] {
            c.tick_ref(&id, &i);
            assert!(c.try_tick_ref(&id, &i).is_err());
            let paid = c.round(&1).paid + c.round(&2).paid;
            assert_eq!(paid as i128 + f.balance(&f.vault), 2400 * X as i128);
        }
        // Later legs must reuse the stored boundary, even if the feed changes.
        f.quote(i as u64 + 1, 5);
    }
    assert_eq!(c.round(&1).gross, 0);
    assert_eq!(c.round(&2).gross, 0);
    assert_eq!(c.round(&1).paid, 20 * X);
    assert_eq!(c.round(&2).paid, 40 * X);
    let a = c.close(&1);
    assert_eq!(a.get(0), Some(1000 * X));
    assert_eq!(a.get(1), Some(16 * X));
    assert_eq!(f.balance(&f.vault), 1160 * X as i128);
    assert_eq!(c.close(&2).get(1), Some(12 * X));
    assert_eq!(f.balance(&f.vault), 0);
}

#[test]
fn digest_authorizations_timing_and_legacy_guards() {
    let f = Fixture::reference();
    let c = f.api();
    for t in [T0 - 300, T0 + 1, T0 + 300] {
        assert!(c.try_open_ref(&1, &0, &t).is_err());
    }
    assert!(c.try_open_ref(&1, &2, &T0).is_err());
    f.e.mock_auths(&[]);
    assert!(c.try_open_ref(&1, &0, &T0).is_err());
    f.e.mock_all_auths();
    let digest = c.open_ref(&1, &0, &T0);
    assert!(c.try_fund(&1, &0).is_err());
    assert!(c
        .try_fund_ref(&1, &0, &BytesN::from_array(&f.e, &[0; 32]))
        .is_err());
    f.e.mock_auths(&[]);
    assert!(c.try_fund_ref(&1, &0, &digest).is_err());
    f.e.mock_all_auths();
    c.fund_ref(&1, &0, &digest);
    assert!(c.try_fund_ref(&1, &0, &digest).is_err());
    assert!(c.try_open_ref(&1, &1, &T0).is_err());
    let terms = Bytes::from_slice(&f.e, &[1, 0, 50, 120, 1, 125, 125, 20, 48, 0, 40]);
    let h = f.e.crypto().sha256(&terms).to_bytes();
    assert!(c.try_open(&1, &terms, &h).is_err());
    c.open(&2, &terms, &h);
    assert!(c.try_fund_ref(&2, &0, &h).is_err());
    f.now(T0 - 30);
    assert!(c.try_fund_ref(&1, &1, &digest).is_err());
    assert_eq!(c.refund(&1), Vec::from_array(&f.e, [1000 * X, 0, 0, 0, 0]));
    assert_eq!(f.balance(&f.vault), 0);
}

#[test]
fn rejects_bad_data_and_rolls_back_failed_payments() {
    let f = Fixture::reference();
    let c = f.api();
    f.activate(1, 0);
    let before = c.ref_state(&1);
    assert!(c.try_tick_ref(&1, &0).is_err());
    f.now(T0 + 300);
    assert!(c.try_tick(&1, &0).is_err());
    assert!(c.try_tick_ref(&1, &1).is_err());
    assert!(c.try_tick_ref(&1, &0).is_err());
    f.quote(0, 10);
    assert!(c.try_tick_ref(&1, &0).is_err());
    for (p, ts) in [(0, T0 + 300), (-1, T0 + 300), (15, T0), (15, T0 + 301)] {
        f.quote_at(T0 + 300, p, ts);
        assert!(c.try_tick_ref(&1, &0).is_err());
    }
    f.quote(1, 15);
    f.e.as_contract(&Address::from_str(&f.e, FEED), || {
        f.e.storage()
            .instance()
            .set(&symbol_short!("decimals"), &12_u32);
    });
    assert!(c.try_tick_ref(&1, &0).is_err());
    f.e.as_contract(&Address::from_str(&f.e, FEED), || {
        f.e.storage().instance().remove(&symbol_short!("decimals"));
    });
    f.e.as_contract(&f.token, || {
        f.e.storage()
            .instance()
            .set(&symbol_short!("deny"), &f.roles.get(3).unwrap())
    });
    assert!(c.try_tick_ref(&1, &0).is_err());
    assert_eq!(c.round(&1).index, 0);
    assert_eq!(c.round(&1).paid, 0);
    assert_eq!(c.ref_state(&1), before);
    assert_eq!(f.balance(&f.vault), 1200 * X as i128);
    f.e.as_contract(&f.token, || {
        f.e.storage().instance().remove(&symbol_short!("deny"))
    });
    f.now(T0 + 300 + 3599);
    c.tick_ref(&1, &0);
    assert_eq!(c.round(&1).paid, 20 * X);
    assert_eq!(f.balance(&f.vault), 1180 * X as i128);
}

#[test]
fn stop_at_two_down_moves_and_tie_returns_cost() {
    let f = Fixture::reference();
    let c = f.api();
    f.activate(1, 0);
    for i in 0..3 {
        f.quote(i, 10 - i as i128);
    }
    f.now(T0 + 600);
    c.tick_ref(&1, &0);
    c.tick_ref(&1, &1);
    assert_eq!(c.round(&1).phase, 3);
    assert!(c.try_tick_ref(&1, &2).is_err());
    assert_eq!(
        c.close(&1),
        Vec::from_array(&f.e, [980 * X, 0, 0, 0, 220 * X])
    );
    assert!(c.try_close(&1).is_err());
    let f = Fixture::reference();
    let c = f.api();
    f.activate(1, 1);
    f.quote(0, 10);
    f.quote(1, 10);
    f.now(T0 + 300);
    c.tick_ref(&1, &0);
    assert_eq!(c.round(&1).gross, 0);
    assert_eq!(c.round(&1).paid, 0);
}

#[test]
fn disjoint_expiry_windows_and_last_completed_mark() {
    for index in [0, 1] {
        let f = Fixture::reference();
        let c = f.api();
        f.activate(1, 0);
        f.quote(0, 10);
        f.quote(1, 12);
        f.quote(2, 9);
        if index == 1 {
            f.now(T0 + 300);
            c.tick_ref(&1, &0);
        }
        let deadline = c.round(&1).due + 3600;
        f.now(deadline - 1);
        assert!(c.try_expire_ref(&1, &index).is_err());
        f.now(deadline);
        assert!(c.try_tick_ref(&1, &index).is_err());
        assert!(c.try_expire_ref(&1, &(1 - index)).is_err());
        let out = c.expire_ref(&1, &index);
        if index == 0 {
            assert_eq!(out, Vec::from_array(&f.e, seed(20, 48)));
        } else {
            assert_eq!(out.get(0), Some(1006 * X));
        }
        assert_eq!(c.round(&1).phase, 6);
        assert!(c.try_expire_ref(&1, &index).is_err());
        assert!(c.try_close(&1).is_err());
        assert_eq!(f.balance(&f.vault), 0);
    }
}

#[test]
fn paired_ttl_and_wrong_network() {
    use soroban_sdk::testutils::storage::{Instance, Persistent};
    let f = Fixture::reference();
    let c = f.api();
    f.e.ledger().set_network_id([0; 32]);
    assert!(c.try_open_ref(&1, &0, &T0).is_err());
    let f = Fixture::reference();
    let c = f.api();
    let h = c.open_ref(&1, &0, &T0);
    let check = || {
        f.e.as_contract(&f.vault, || {
            let p = f.e.storage().persistent();
            assert_eq!(p.get_ttl(&1_u32), 518_400);
            assert_eq!(p.get_ttl(&RefKey::Ref(1)), 518_400);
            assert_eq!(f.e.storage().instance().get_ttl(), 518_400);
        })
    };
    check();
    f.e.ledger()
        .set_sequence_number(f.e.ledger().sequence() + 300_000);
    c.fund_ref(&1, &2, &h);
    check();
}
