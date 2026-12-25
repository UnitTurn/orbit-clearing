// Pure settlement kernel, also compiled directly to WebAssembly for offline playback.
// Every amount is a signed 64-bit count of stroops. Limits keep all products bounded.
pub const X: i64 = 10_000_000;
pub const CAPITAL: i64 = 1_000 * X;
pub const BOND: i64 = 100 * X;
pub fn seed(stake:u32, a:u32) -> [i64;5] {
    [CAPITAL, stake as i64*X, a as i64*X, (100-stake-a) as i64*X, 100*X]
}
#[derive(Clone,Copy)]
pub struct Weights {
    pub boost:u32,     // 100..150 percent multiplier on the creator's contribution
    pub stake:u32,     // locked collateral, in whole XLM
    pub a:u32,         // B provides the rest of the 100 XLM
    pub first:u32,     // optional creator first-loss bond
}

pub fn eligible(first: u32, second: u32) -> bool {
    first <= 250 && second <= 250 && first + second > 0 && first + second <= 250
}
pub fn pnl(size: u32, cents: u32) -> i64 {
    (cents as i64 - 60) * size as i64 * (X/100)
}
pub fn stopped(peak: i64, gross: i64) -> bool {
    (peak - gross) * 10 >= CAPITAL + peak
}
pub fn payout(mode: u32, rate: u32, gross: i64, peak: i64, paid: i64) -> i64 {
    let free = (gross - paid).max(0);
    // Round down to 0.0001 XLM. Allocation uses the locked weights, in stroops.
    // The remainder stays in the account until the next cut or the final release.
    let proposed = if mode == 0 { free * rate as i64 / 100 } else { (gross-peak).max(0) };
    proposed.min(free) / 1_000 * 1_000
}
fn prorate(group:i64, units:[i64;3]) -> [i64;3] {
    // Largest remainder allocation conserves stroops. Ties follow fixed slot order.
    let total=units[0]+units[1]+units[2];
    let mut out=units.map(|n|group*n/total);
    let mut fractions=units.map(|n|group*n%total);
    let missing=group-out[0]-out[1]-out[2];
    for _ in 0..missing {
        let mut best=0;
        for j in 1..3 { if fractions[j]>fractions[best] { best=j; } }
        out[best]+=1;
        fractions[best]=-1;
    }
    out
}
pub fn split(slice: i64, w:Weights) -> [i64; 5] {
    let pool = slice * 30 / 100;
    let [own,a,b] = prorate(slice-pool,[(w.stake*w.boost) as i64,
         (w.a*100) as i64,((100-w.stake-w.a)*100) as i64]);
    [pool,own,a,b,0]
}
pub fn finish(gross: i64, paid: i64, w:Weights) -> [i64; 5] {
    let free = gross - paid;
    let loss = (-free).max(0);
    let coverage = loss.min(BOND);
    let mut out = split(free.max(0), w);
    out[0] += CAPITAL - loss + coverage;
    let mut refund = BOND-coverage;
    if w.first==1 {
        let own=(w.stake as i64*X-coverage).max(0);
        out[1]+=own;
        refund-=own;
    }
    let [own,a,b]=prorate(refund,[if w.first==0{w.stake as i64}else{0},
         w.a as i64, (100-w.stake-w.a) as i64]);
    out[1]+=own;
    out[2]+=a;
    out[3]+=b;
    out[4] = 100*X - gross;
    out
}
