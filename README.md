# Orbit · Programmable collateral on Stellar

**[Try Orbit](https://unitturn.github.io/orbit-clearing/?lang=en)**　·　[Inspect the Testnet rounds](https://unitturn.github.io/orbit-clearing/?lang=en&view=oracle&source=settled)　·　[Watch the 96-second demo](https://unitturn.github.io/orbit-clearing/?lang=en&watch=1)　·　[中文说明](README.zh-CN.md)

**The strategy broke even. Why did its backers lose money?** A team pays out early profit. A later loss erases the gain, but the payments are final. If the agreement protects principal, the backers may have to replace money already distributed. Orbit lets a treasury, a strategist and two backers compare that cost before anyone signs.

[![Orbit compares collateral costs and the net result for two backers](docs/cover.jpg)](https://unitturn.github.io/orbit-clearing/?lang=en&watch=1)

## How to run

Open **[the English demo](https://unitturn.github.io/orbit-clearing/?lang=en)** or double-click `dist/Orbit.html` in a current Chrome or Edge. No wallet, API key, login or installation is needed. The app includes the calculation WASM, observations and archived receipts. The video is a separate file in `docs/`. To serve the prebuilt app locally, use Node.js 22.12 or newer in the repository root.

```sh
npm start
```

Visit [localhost in English](http://127.0.0.1:4173/?lang=en) or [中文](http://127.0.0.1:4173/?lang=zh). The optional `PORT` variable defaults to 4173. Explicit language links override the remembered preference and browser locale. The read-only price panel uses Testnet RPC when served over HTTP(S). The saved examples work without a connection.

**Want a different price path?** Choose **Replay 15m** beside the BTC/USD feed. The app requests four consecutive prices with unsigned Testnet RPC calls. It runs the same math locally on the latest available 15-minute window and can export the result. Missing, stale or misaligned readings stop the preview. No fresh settlement is submitted.

### A two-minute review

1. **[Compare the break-even example](https://unitturn.github.io/orbit-clearing/?lang=en&view=oracle&source=example).** Simulated positions return +40, −60 and +20 test XLM. Switch from Recurring to High-water to At close. Collateral used is 20, 40 or zero. Select **Review all five balances** to see why backers A and B together lose 5.23, 10.46 or zero after counting their earlier receipts. This is a local illustration using historical Reflector quotes.
2. **Change only the payout rate.** The first two agreements change both the trigger and the proportion distributed. Use the slider below the table to hold the recurring trigger fixed. Under **Check a claim**, enter a proposed deduction and export a reconciliation. The local comparison cannot move money or freeze a dispute.
3. **[Inspect the separate Testnet pair](https://unitturn.github.io/orbit-clearing/?lang=en&view=oracle&source=settled).** Choose a leg, then **Inspect receipt**. Compare the exact prices with the simulated payoff. **Check archive** tests the signed request and recorded events locally. **Check RPC** queries the ledger while the record is retained. Inspect the final release separately from the earlier payouts.
4. **[Stress a gap](https://unitturn.github.io/orbit-clearing/?lang=en&case=gap).** A 140 loss exhausts the 100 bond. The treasury recovers 960 of 1,000. Try a different agreement in **New simulation** or change the assumed slippage in the independent [Risk lab](https://unitturn.github.io/orbit-clearing/?lang=en&view=risk).

## Stellar Testnet evidence

### V2 · Scheduled oracle settlement

[Orbit V2](https://stellar.expert/explorer/testnet/contract/CCQJIDYNZBMIDFXNDSKM5V3EEBT2VDQM3KWM62JVLT2ANUSZRWPH4OCF) uses the [Reflector External CEX & DEX Pulse feed](https://reflector.network/oracles/testnet/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63) and the native Stellar Asset Contract. The parties funded two rounds of 1,200 test XLM each before the first observation. Both locked the same schedule. Each successful advance fetched the required BTC/USD data on-chain, applied the signed rules and made any due transfers in one Soroban invocation.

Real external quotes determine simulated outcomes. The contract never buys BTC, executes an exchange order or reads a trader's account. The separate read-only feed widget cannot change the archived rounds.

On 25 December 2026, 07:45–08:00 UTC, the two funded agreements observed the same 3 legs. Amounts below are in test XLM, excluding network fees.

| Rule | Trading P&L | Paid early | Profit at close | Bond used | A + B net | Treasury net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Recurring | 100.00 | 75.00 | 25.00 | 0.00 | 53.846154 | 30.00 |
| High-water | 100.00 | 100.00 | 0.00 | 0.00 | 53.8461538 | 30.00 |

Prices rose in all three intervals. Recurring paid 20, 30 and 25 before a further 25 at close. High-water paid 40, 40 and 20. Both rounds locked 100 test XLM of collateral. Neither drew on it. The counterparty funded the full 100 gain. Timing changed the per-payment rounding by a few stroops, as the table shows. The separate break-even example illustrates a reversal.

| Testnet transaction | What to check |
| --- | --- |
| [Deploy](https://stellar.expert/explorer/testnet/tx/96d5e9a1935648305184a1dfe7aa40dcbd2ac284a979b5b99ace022a29e5c5e6) | Fixed participants and Testnet XLM asset. |
| [Recurring agreement](https://stellar.expert/explorer/testnet/tx/6ba7ab76226f8e644cdef3c051eee099892a3bb5cdaa6482a7a8088233d2ce28) · [High-water agreement](https://stellar.expert/explorer/testnet/tx/696edcd4402c3ead242f4926f9e6359c1681d5af172a8d555baf252aaf0aced7) | Signed before the first quote. Distinct digests bind the two schedules and roles. |
| [First 20](https://stellar.expert/explorer/testnet/tx/b406bae77e00966a623b137c927427d5eb5af336ba1bedf7a92060c51ee31274) · [First 40](https://stellar.expert/explorer/testnet/tx/94dd1efaea3fa8e9fbeca9d7da6493a15d30cb509fb9c083d98a9196cbac05cc) | `observed` contains two oracle timestamps and integer USD prices. `dividend` records gross P&L, peak, amount paid and stop state. |
| [Recurring release](https://stellar.expert/explorer/testnet/tx/32433166dba28d6cdb75a09d1aa10ccbc3500c96c3fd84741efccc282c927960) · [High-water release](https://stellar.expert/explorer/testnet/tx/bb01a9ebb435efedb31de4e73bbb475f4a6f6751e7c65aa64f4b58723e83bc56) | The five amounts include unused deposits and any remaining profit. |

[Session manifest](evidence/reflector-v2/session.json) · [Archived XDR](evidence/reflector-v2/receipts.json) · [Soroban oracle module](contract/src/oracle.rs) · [Independent browser replay](scripts/reflector/replay.mjs) · [Receipt checks](src/ref-receipt.mjs)

### What each party agrees to

- A treasury deposits 1,000 test XLM. The strategist and backers deposit 20, 48 and 32. A simulated counterparty puts up 100. The agreements pay the treasury 30% and split 70% using weights of 24, 48 and 32. Losses use actual deposits.
- The three simulated UP positions contain 100, 100 and 50 units. Each costs 0.60 and pays 1 on a rise, 0 on a fall or 0.60 on a tie. This bounds the combined cost at 150 and the maximum gain at 100. A tie can still distribute prior retained earnings. A 10% observed drawdown stops later legs. There is no guarantee of execution at that threshold.
- Recurring pays 50% of remaining profit at each observation. High-water pays 100% of new gains above the prior peak. Final payouts stand. The bond covers the lesser of 100 and the positive difference between prior payouts and final P&L. The treasury absorbs any further gap. At close is a local counterfactual.
- The [SEP-40](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0040.md) feed used 1-of-1 signing on Testnet and retained about 21.3 hours of history at sampling. Each observation uses the scheduled timestamp, never the caller's choice of price. An external caller must advance the contract. If an endpoint is missed by one hour, expiry can settle only the completed prefix. This can also happen if no one calls the contract.

### V1 · Deterministic stress tests

The [V1 contract](https://stellar.expert/explorer/testnet/contract/CBDKZ2PXQ4PESFKZVKLSPSHJQMFCLWZTRVTNJUYIDOUZZZEJCFF6WHIY) locks a public example price path at registration. The [46-transaction session](evidence/run-1798178086064/session.json), [XDR archive](evidence/run-1798178086064/receipts.json) and [independent browser run](evidence/browser-session.json) cover the original demonstrations. Inspect [four recipients in one payout](https://stellar.expert/explorer/testnet/tx/710aad4bd1b23d7de7ada172be947fc19c7f840b3f7271fbeca05f19ecdbae8e), [a gap](https://stellar.expert/explorer/testnet/tx/7262b00848aeeaec643d100ef025906a13da345f0700fd59de3f05a50f5ca076) or [a partial collateral call](https://stellar.expert/explorer/testnet/tx/935aad99db653210596116a203433581558e56021b1acabf2e079a7b8924030c). Only the stress-test editor lets you change the prices, profit weight, payment cadence and loss priority. Its optional browser broadcast deploys a fresh V1 instance with temporary keys. A simulated day takes one second.

## Build, replay and test

With Node.js 22.12+ and the repository's bundled WASM files, run the following commands. The review command is offline once dependencies are installed. It replays the pair using the Rust kernel and checks selected agreement, observation and close receipts. Offline consistency cannot prove ledger inclusion independently. Testnet resets and RPC retention can affect online lookups.

```sh
npm ci
npm run review
npm test
npm run build
npm start
```

The contract and the browser share [integer settlement math](contract/src/math.rs). To test Rust and rebuild V2, use Rust stable, the wasm32v1-none target and Stellar CLI 30.1. The Windows helper is [build.ps1](scripts/reflector/build.ps1). The original [V1 helper](scripts/build-contract.ps1) also builds the standalone browser kernel.

```sh
rustup target add wasm32v1-none
cd contract
cargo test --locked --lib
stellar contract build --locked --features reflector --out-dir target/reflector-only
```

The V2 build outputs `contract/target/reflector-only/orbit_vault.wasm`. The driver reads `wasm/orbit_ref_v2.wasm` in the repository root. Copy the new V2 artifact there if intentionally testing a new build. Keep V1 and V2 binaries separate. The archived receipts refer to the deployed artifacts.

### Optional network actions

Read the [runner](scripts/reflector/run.mjs) before broadcasting. From the repository root, `node scripts/reflector/status.mjs` prints the local archive. Adding `--live` queries the public RPC without signing. **Only for a fresh public Testnet demonstration**, `npm run reflector -- --broadcast` uses temporary accounts and Friendbot, publishes the agreement and sends test XLM. It creates a separate timestamped evidence directory. Allow roughly 20–30 minutes depending on the schedule, early stopping and provider delays. Do not run concurrent drivers on one session. The V1 equivalent is `npm run testnet -- --broadcast`. Neither driver accepts production keys. Browser broadcasts can be interrupted by a refresh.

## Scope and next steps

[Architecture, accounting and production boundaries](ARCHITECTURE.md) explain the five-party balances, permissions, oracle failure modes and the external-venue proposal. Private execution, actual third-party trading, bridging and on-chain arbitration are outside this prototype. All contract terms are public. Do not supply credentials or proprietary signals.

The [off-chain screen](src/risk.mjs) examines [96 historical markets](assets/sample.json) from [Polymarket](https://docs.polymarket.com/market-data/discover-markets) on a single day. It uses assumed entry fills and costs and excludes market depth and queue priority. It cannot establish profitability and never supplies prices to either contract.

This hackathon project is experimental. No production security, custody service or user adoption is claimed. [License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.txt)
