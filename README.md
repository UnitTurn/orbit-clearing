# Orbit · Scheduled profit sharing on Stellar

**[Open live demo](https://unitturn.github.io/orbit-clearing/?lang=en)**　·　[Watch the 96-second walkthrough](https://unitturn.github.io/orbit-clearing/?lang=en&watch=1)　·　[中文演示](https://unitturn.github.io/orbit-clearing/?lang=zh)

What happens if a strategy makes 80 XLM in week one and nothing in week two? The second payout can be **20 XLM or zero**. Compare [the two agreements side by side](https://unitturn.github.io/orbit-clearing/?lang=en&view=ledger) and look at P02.

[![See how a 30 percent treasury share works with weighted collateral](docs/cover.jpg)](https://unitturn.github.io/orbit-clearing/?lang=en&watch=1)

A treasury, a strategist and two backers agree in advance on the timing of payouts and who bears losses. A Soroban contract escrows Testnet XLM, computes each payout and settles the collateral. Inspect [the two-win risk screen](https://unitturn.github.io/orbit-clearing/?lang=en&view=risk), [the price-gap settlement](https://unitturn.github.io/orbit-clearing/?lang=en&case=gap) or [the on-chain evidence](https://unitturn.github.io/orbit-clearing/?lang=en&view=evidence).

[中文说明](README.zh-CN.md) · [Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBDKZ2PXQ4PESFKZVKLSPSHJQMFCLWZTRVTNJUYIDOUZZZEJCFF6WHIY) · [First payout](https://stellar.expert/explorer/testnet/tx/710aad4bd1b23d7de7ada172be947fc19c7f840b3f7271fbeca05f19ecdbae8e)

## How to run

Open **dist/Orbit.html** in Chrome or Edge. All four replays, the contract math, maps, fonts, market sample and archived receipts are embedded. The video is a separate file in **docs/**. The first visit uses Chinese for Chinese browsers and English otherwise. The top-right switch remembers your selection when storage is available. The link parameters `?lang=en` and `?lang=zh` take priority.

For a local server, use Node.js 22.12 or later. The following command requires no installation of dependencies.

```sh
npm start
```

Open [the English app](http://127.0.0.1:4173/?lang=en) or [the Chinese app](http://127.0.0.1:4173/?lang=zh). PORT is optional and defaults to 4173. The local server serves the app and its walkthrough assets. There is no wallet, private key, API credential or configuration file to provide.

### A two-minute review

1. Open **Risk lab**. A low-price rule won just 2 of 30 paper trades on the sample day, yet its paper P&L was positive. Check its drawdown, concentration and loss streak. Change slippage to see how fragile this is.
2. Open **Orbit** and select **Recurring**. Jump to P02. The price was flat after an 80 XLM gain. Half the retained 40 pays another 20. Switch to **High-water mark** on the same period. The first payout was 80, so the second is zero.
3. Inspect the **Ledger**. Pick a row or a moving route on the globe. **Check archive** compares the source signature, transaction hash, execution result and transfers against the selected receipt. **Check RPC** obtains the transaction independently from the network while it remains available.
4. Select **Price gap** and **Close**. Losing 140 consumes the full 100 collateral. The treasury gets 960 of its 1,000 back. In **Drawdown stop**, compare the outstanding principal gap with the earlier distributions.
5. Try **New simulation**. Change the deposit weights, cadence, payout rule and sample quotes. Switch on the oversize order or tamper test. A blocked packet never becomes an active local round.
6. To create an optional public example, choose **Run on Testnet** in the footer and review the disclosure before confirming. Keep the tab open. The browser generates temporary accounts, obtains test tokens, deploys the bundled WASM and checks the settlement against the offline engine. Export the receipts before refreshing. Testnet broadcasts require internet, Web Crypto, Friendbot availability and a current browser. Only demonstration parameters are accepted.

## What runs on Stellar

Primary Testnet contract

```text
CBDKZ2PXQ4PESFKZVKLSPSHJQMFCLWZTRVTNJUYIDOUZZZEJCFF6WHIY
```

| Evidence | What to inspect |
|---|---|
| [Deploy](https://stellar.expert/explorer/testnet/tx/59a7c4a807bc3f3333a95dd3a3875dd0db700c1408a3d66376455d267613278d) | Constructor binds five role addresses and the native asset contract. |
| [Open](https://stellar.expert/explorer/testnet/tx/808cb27fa7dbaac4ef92495b595f49d832d1c053447bd22c3e11605e2b9f8a84) | The strategist commits the terms and prices. |
| [Fund](https://stellar.expert/explorer/testnet/tx/2999bad0d259b44dc2c837e4f383384523ec2d98a514cb6270e50d33ef275cc5) | The fifth deposit finishes escrow funding. |
| [Recurring P01](https://stellar.expert/explorer/testnet/tx/710aad4bd1b23d7de7ada172be947fc19c7f840b3f7271fbeca05f19ecdbae8e) | One contract invocation distributes 12, 6.4615385, 12.9230769 and 8.6153846 test XLM. |
| [Recurring P02](https://stellar.expert/explorer/testnet/tx/e26d2f45d6a585c513b7b5c3ffef04424a012167049e3c667ab77f82e5a13506) · [High-water P02](https://stellar.expert/explorer/testnet/tx/82c8763468b2b117890296c18d5bf57de41bd591fd6d1c1cad6a40826ffabd5e) | Same price, 20 versus 0. |
| [Price gap](https://stellar.expert/explorer/testnet/tx/7262b00848aeeaec643d100ef025906a13da345f0700fd59de3f05a50f5ca076) | The treasury absorbs 40 after collateral. |
| [Drawdown](https://stellar.expert/explorer/testnet/tx/935aad99db653210596116a203433581558e56021b1acabf2e079a7b8924030c) | A partial collateral call returns unused deposits. |
| [Separate in-browser run](https://stellar.expert/explorer/testnet/tx/b74d1d15f21a91e6b9e53d20220f5783b99e0232041c9fda0d16c20ea226c0ef) | Independent deployment, funded and settled in the browser. |

The [session manifest](evidence/run-1798178086064/session.json) covers 46 transactions across four rounds. [Raw public XDR receipts](evidence/run-1798178086064/receipts.json) contain the transaction envelopes, results, metadata and events. [The browser export](evidence/browser-session.json) covers 12 additional transactions on a second contract. Testnet can reset and RPC history expires. The archive supports offline replay. Independent ledger verification requires a live provider or an archive that still retains the transaction.

## Settlement mechanics

The treasury deposits 1,000 test XLM. The strategist and two backers lock 100 in total. A simulated counterparty deposits 100 to cover the largest possible upside. The reference position costs 0.60 per unit, with no more than 250 units. The contract aggregates both same-direction orders before applying the 15% limit. A price of 1.00 yields a maximum gain of 100. All terms are public and fixed at registration.

At period t let G be the current cumulative trading profit before distributions, H the largest previous value of G including zero, and D the sum already paid. Available profit is max(0, G − D).

- **Recurring** pays the agreed fraction of that balance. The default is 50% every seven simulated days.
- **High-water** pays only max(0, G − H), capped by available profit.
- **Allocation** gives the treasury exactly 30%. The remaining 70% follows the locked collateral. By default the strategist contributes 20 with a 1.20× weight. A contributes 48 and B contributes 32. Their relative weights are 24, 48 and 32. There is no separate strategy fee. Deposits cannot change mid-round.
- **Stop** compares pre-distribution equity to its peak. At 10% drawdown the contract freezes the position at that observation. A stop cannot guarantee execution at the threshold.
- **Close** splits outstanding positive profit, then returns principal and remaining collateral. A shortfall of max(0, D − G) uses at most 100 of collateral. The treasury absorbs any excess. Losses follow actual deposits with no multiplier. The optional first-loss setting applies the strategist's bond before the others.
- **No clawback** means earlier distributions remain paid. In the drawdown example, +70 triggered a 35 payout. Later G is −40, so the bond covers 75. The treasury retains the 10.50 it earned earlier. Backers bear timing risk. This is an explicit demo term to evaluate with participants.

The contract uses integers in stroops. Intermediate payout bases round down to 0.0001 XLM. Undistributed fractions stay in the vault. Largest-remainder allocation distributes the indivisible stroops, with ties resolved by slot order. Network fees sit outside the 1,200 test XLM principal, collateral and reserve.

## Trust and scope

The contract is a bounded settlement prototype. It accepts a fixed, public quote path with 1 to 24 observations. The interactive editor supports up to 12. It recomputes profit from those observations, so a caller cannot simply supply an arbitrary profit during settlement. This does not establish the origin of prices or prove any external strategy was executed. No actual exchange orders, real funds, bridges, arbitrary source-code execution or production underwriting are involved. City labels are visual proxies.

The local AES-GCM and RSA-OAEP example demonstrates authenticated delivery of a small parameter packet to an ephemeral recipient. The recipient can decrypt it. The reference contract receives public terms and verifies their SHA-256 digest. Never put secrets or proprietary signals in a demo. Each activation requires all deposits. A partially funded round may be refunded after one hour. Settlement needs an explicit caller. The UI and CLI advance it at the agreed times, compressing a simulated day to one second. The keys exist only during the run. A refresh or provider outage can interrupt it.

**Risk lab** is a separate off-chain risk screen. It uses a fixed day of 96 consecutive BTC 15-minute markets from [Polymarket Gamma](https://docs.polymarket.com/market-data/discover-markets) and [Data API v2](https://data-api.polymarket.com/v2/openapi.json). The input is the Up outcome price at a minute boundary from minute 1 through 13. The first quote inside the selected band is the entry. Use an assumed 1¢ adverse move and a 1% assumed cost by default. Each position uses 1% of the initial 1,000 balance and settles at the public result. No order-book depth, queue position or realistic exchange fee model is inferred. The reported P&L is hypothetical and the day is not representative. This historical screen never provides prices for contract settlement.

## Rebuild and test

```sh
npm ci
npm test
npm run build
npm start
```

Bundled wasm files let the frontend build without Rust. The [Rust settlement kernel](contract/src/math.rs) is compiled into both the browser module and the Soroban contract. To rebuild those modules, install Rust stable, the wasm32v1-none target and Stellar CLI 30.1 or compatible. Versions used for this demo were Rust 1.101.0, Soroban SDK 30.1.0 and Node 22.17.0.

```sh
rustup target add wasm32v1-none
cd contract
cargo test --locked --lib
rustc browser.rs --edition 2021 --crate-type cdylib --target wasm32v1-none -C opt-level=s -C overflow-checks=yes -C panic=abort -C strip=symbols -o ../wasm/settlement.wasm
stellar contract build --locked --out-dir ../wasm
cd ..
npm run build
```

Windows users can also run `./scripts/build-contract.ps1` from PowerShell, then `npm run build`. The SDK uses Testnet protocol 30. The CLI driver is opt-in. `npm run testnet -- --broadcast` creates new public transactions and writes a new evidence directory. No personal credentials or mainnet endpoint are accepted. The existing recorded demo stays available without sending any transactions.

## Source map

- [Contract](contract/src/lib.rs) and [tests](contract/src/test.rs). The ten-byte terms header contains version, mode, take rate, creator weight in percent, cadence, two order sizes, strategist stake, A stake and loss priority. Remaining bytes are quotes in cents. B contributes the balance of 100.
- [Browser and CLI network driver](src/public-run.mjs), [offline adapter](src/engine.mjs) and [receipt test](tests/orbit.test.mjs).
- [Risk analysis](src/risk.mjs) and [sample collector](scripts/market-sample.mjs). Data providers may shorten historical retention. Use the included snapshot for reproducibility.
- [Globe renderer](src/planet.mjs), [Natural Earth public-domain land geometry](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/) and [third-party licenses](THIRD_PARTY_NOTICES.txt).

The software is an unaudited hackathon demonstration. No ongoing service or deposit recovery is promised.
