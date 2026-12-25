#![no_std]
#[path="src/math.rs"] mod math;
use math::*;
#[panic_handler] fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }
#[no_mangle] pub extern "C" fn approve(a:u32,b:u32)->bool{eligible(a,b)}
#[no_mangle] pub extern "C" fn mark(size:u32,cents:u32)->i64{pnl(size,cents)}
#[no_mangle] pub extern "C" fn breach(peak:i64,gross:i64)->bool{stopped(peak,gross)}
#[no_mangle] pub extern "C" fn amount(mode:u32,rate:u32,gross:i64,peak:i64,paid:i64)->i64{
    payout(mode,rate,gross,peak,paid)
}
#[no_mangle] pub extern "C" fn pay(slice:i64,boost:u32,stake:u32,a:u32,first:u32,slot:usize)->i64{
    split(slice,Weights{boost,stake,a,first})[slot]
}
#[no_mangle] pub extern "C" fn release(gross:i64,paid:i64,boost:u32,stake:u32,a:u32,first:u32,slot:usize)->i64{
    finish(gross,paid,Weights{boost,stake,a,first})[slot]
}
#[no_mangle] pub extern "C" fn deposit(stake:u32,a:u32,slot:usize)->i64{seed(stake,a)[slot]}
