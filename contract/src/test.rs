use super::*;
use soroban_sdk::{testutils::{Address as _, Ledger},token::StellarAssetClient};

struct Fixture {
    e: Env, vault: Address, roles: Vec<Address>, token: Address
}
impl Fixture {
    fn new() -> Self {
        let e=Env::default();
        e.mock_all_auths();
        let token=e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
        let roles=Vec::from_array(&e,core::array::from_fn::<Address,5,_>(|_|Address::generate(&e)));
        let vault=e.register(Orbit,(&token,&roles));
        let faucet=StellarAssetClient::new(&e,&token);
        for a in roles.iter() { faucet.mint(&a,&(2000*X as i128)); }
        Self{e,vault,roles,token}
    }
    fn api(&self)->OrbitClient<'_>{OrbitClient::new(&self.e,&self.vault)}
    fn balance(&self, address:&Address)->i128{TokenClient::new(&self.e,&self.token).balance(address)}
    fn start(&self, mode:u8) {
        let terms=Bytes::from_slice(&self.e,&[1,mode,50,120,7,125,125,20,48,0,92,92,68,92,100,100]);
        self.api().open(&1,&terms,&self.e.crypto().sha256(&terms).to_bytes());
        for slot in 0..5 { self.api().fund(&1,&slot); }
    }
}

#[test]
fn recurring_and_high_water() {
    for mode in [0,1] {
        let f=Fixture::new();
        let c=f.api();
        f.start(mode);
        assert_eq!(f.balance(&f.vault),1200*X as i128);
        assert!(c.try_fund(&1,&1).is_err());
        assert!(c.try_tick(&1,&0).is_err());
        assert!(c.try_close(&1).is_err());
        let series=if mode==0 { [40,20,0,10,15,7] } else { [80,0,0,0,20,0] };
        for i in 0..6u32 {
            f.e.ledger().set_timestamp((i+1) as u64 * 7);
            let amounts=c.tick(&1,&i);
            let n=amounts.iter().sum::<i64>();
            let expected=if i==5 && mode==0 {75*X/10} else {series[i as usize]*X};
            assert_eq!(n,expected);
            assert_eq!(amounts.get(0).unwrap()*10,n*3);
            assert!(c.try_tick(&1,&i).is_err());
        }
        assert_eq!(c.round(&1).phase,2);
        c.close(&1);
        assert_eq!(f.balance(&f.vault),0);
        assert_eq!(f.balance(&f.roles.get(0).unwrap()),2030*X as i128);
        assert!(c.try_close(&1).is_err());
    }
}

#[test]
fn hash_aggregate_and_timeout() {
    let f=Fixture::new();
    let c=f.api();
    let mut terms=Bytes::from_slice(&f.e,&[1,0,50,120,1,150,150,20,48,0,4]);
    let h=f.e.crypto().sha256(&terms).to_bytes();
    assert!(c.try_open(&1,&terms,&h).is_err()); // Two 9% orders.
    terms.set(6,100);
    assert!(c.try_open(&1,&terms,&h).is_err()); // Old commitment.
    c.open(&1,&terms,&f.e.crypto().sha256(&terms).to_bytes());
    c.fund(&1,&2);
    assert!(c.try_fund(&1,&2).is_err());
    assert!(c.try_refund(&1).is_err());
    f.e.ledger().set_timestamp(3600);
    c.refund(&1);
    assert_eq!(f.balance(&f.vault),0);
    assert!(c.try_fund(&1,&0).is_err());
    assert!(c.try_refund(&1).is_err());
}
#[test]
fn gap_and_unauthorized_deposit() {
    let f=Fixture::new();
    let c=f.api();
    let terms=Bytes::from_slice(&f.e,&[1,0,50,120,1,125,125,20,48,0,4]);
    c.open(&9,&terms,&f.e.crypto().sha256(&terms).to_bytes());
    f.e.mock_auths(&[]);
    assert!(c.try_fund(&9,&0).is_err());
    f.e.mock_all_auths();
    for slot in 0..5{c.fund(&9,&slot);}
    f.e.ledger().set_timestamp(1);
    c.tick(&9,&0);
    assert_eq!(c.round(&9).phase,3);
    assert_eq!(c.close(&9),Vec::from_array(&f.e,[960*X,0,0,0,240*X]));
    assert_eq!(f.balance(&f.vault),0);
}
#[test]
fn weights_rounding_and_first_loss() {
    let w=Weights{boost:120,stake:20,a:48,first:0};
    assert_eq!(split(100*X,w),[30*X,161538462,323076923,215384615,0]);
    assert_eq!(finish(-10*X,0,w),[1000*X,18*X,432*X/10,288*X/10,110*X]);
    assert_eq!(finish(-10*X,0,Weights{first:1,..w}),[1000*X,10*X,48*X,32*X,110*X]);
    assert_eq!(payout(0,50,30*X,80*X,60*X),0);
    assert_eq!(payout(1,100,80*X,80*X,80*X),0);
}
