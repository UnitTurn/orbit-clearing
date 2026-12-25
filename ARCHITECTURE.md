# Orbit settlement boundaries

Orbit asks a backer to make a specific decision before funding. If profits go out early and the strategy later breaks even, should collateral replace everything paid out? A participant can compare terms, export a statement, and check a claimed deduction. The sample agreement deliberately allows earlier payouts to stand. A backer can prefer a smaller payout rate or settlement at maturity instead.

There is a precedent for asking about timing. [Enzyme's performance fee notes](https://docs.enzyme.finance/enzyme-blue-protocol/fee-formulas/performance-fee) describe how paying fees more often can change what a manager earns. Orbit explores a different agreement, where a collateral provider may also replace earlier payments. The precedent motivates the question. Demand for this specific guarantee still needs testing.

## What runs today

| Path | Input | Action | Evidence |
| --- | --- | --- | --- |
| V2 Testnet pair | Scheduled BTC/USD observations read inside Soroban | Two agreements escrow test XLM and distribute or release funds | Agreement XDR, contract events, native asset transfers, transaction IDs |
| Break-even case | Four historical Reflector readings via unsigned simulation | Browser computes two schedules plus a maturity-only baseline | Integer inputs and local WASM calculations |
| Read-only feed | Latest BTC/USD on the Testnet feed | Fetch a quote on page load or refresh | Timestamp and provider link, no funds moved |
| V1 stress tests | Price path fixed by the parties in advance | Replay or start a separate test round | Archived or newly generated Testnet receipts |
| Risk lab | Historical data for 96 BTC prediction markets | Paper screen under assumed costs | Local calculations, never an input to settlement |

The local slider and claim checker do not change signed terms, send funds or start a dispute. A downloaded statement summarizes the scenario. The separate receipt export includes raw evidence for a selected Testnet transaction.

**Replay 15m** reads the latest available four consecutive prices on demand and runs a local counterfactual. It rejects gaps, future or stale windows and skips any position after a drawdown stop. No ledger transaction is submitted.

**Check RPC** compares network success, ledger, close time, the signed transaction envelope and result, all operation-level ledger changes, the return value and ordered events. Different providers can serialize the same changes in a different order or include different diagnostic traces. The verifier normalizes only the order of those ledger changes and excludes diagnostics on comparison copies. It leaves the original archive intact. See [Stellar Core's notes on normalized metadata](https://github.com/stellar/stellar-core/blob/master/docs/software/commands.md).

### Why Stellar

This design is for parties who want to hold collateral and get paid on Stellar. A single [Soroban invocation](https://developers.stellar.org/docs/learn/fundamentals/contract-development/contract-interactions/cross-contract) reads an agreed price through [SEP-40](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0040.md), updates the agreement and calls the native [Stellar Asset Contract](https://developers.stellar.org/docs/tokens/stellar-asset-contract) for any due payments. If a transfer fails, the invocation fails as a unit. Deposits, observations and closing are separate transactions. No client reports the profit or selects recipients.

The same contract can service multiple rounds without pooling their obligations. Per-round event IDs let a reviewer follow a single agreement even when both balances are held by one vault. Cross-chain funding adds cost and trust, so a team that only holds assets on one other chain may prefer settlement there.

### What the parties lock

Every round has five fixed roles. The treasury deposits 1,000 test XLM. The strategist and two backers post 20, 48 and 32. A simulated counterparty deposits another 100 to cover the maximum upside. Total escrow is 1,200 per round, exclusive of network fees.

The strategist calls `open_ref`. Each of the five roles authorizes `fund_ref` with the expected digest. The canonical [Agreement](contract/src/oracle.rs) binds the Testnet network, vault, native token, role addresses, round, feed, UTC schedule and rules. Read it with `agreement(id)`. The digest covers its serialized ScVal XDR. It is different from the compact V1 terms hash.

| Transition | Condition | Effect |
| --- | --- | --- |
| Open | First time T is 300–600 seconds ahead of ledger time and divisible by 300 | Lock mode and schedule before observing the first price |
| Fund | Before T − 30 seconds and each slot only once | Enter running state after all five deposits |
| Refund | Incomplete when funding closes | Return only the deposits received |
| Advance | Expected leg, from the scheduled end up to but excluding one hour later | Read the exact endpoint, compute cumulative P&L and pay any dividend |
| Stop | At least 10% drawdown at the end of a leg | Suppress that dividend and skip all later legs |
| Close | Stopped or matured | Distribute any remaining profit and release balances once |
| Expire | Running with a missed deadline of at least one hour | Settle the completed prefix only, even when the feed is unavailable |

Anyone can submit an eligible advance, refund, expiry or close. Each needs an external caller. A missing caller can let a deadline pass even when valid prices exist. The one-hour policy is a demo trade-off. Expired or partially funded rounds cannot count as completed evidence. Storage lifetimes are extended in ledger units and bounded by the network. Testnet can still reset.

### Observation and accounting rules

The [Pulse Testnet feed](https://reflector.network/oracles/testnet/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63) reported 1-of-1 signing and roughly 21.3 hours of history when sampled. This is a Testnet trust assumption. The contract checks the configured address, USD base, 14 decimals and 300-second resolution. It accepts only positive prices with the requested timestamp. It compares the raw integers. Display rounding cannot decide a tie. A missing quote causes the current attempt to fail. No latest-price substitution is permitted.

There are up to three successive simulated UP positions of 100, 100 and 50 units. A unit costs 0.60 test XLM. A rise pays 1, a decline pays 0 and a tie returns the cost. These coefficients bound total cost at 150 and maximum gain at 100. They do not represent order-book prices or a profitable trading signal. Even a tie can release part of a prior retained gain.

For cumulative pre-distribution P&L G, prior peak H (at least zero) and early payments D, available profit is max(0, G − D). The peak is updated after testing the stop and payout.

- **Recurring** pays 50% of available profit per leg.
- **High-water** pays 100% of max(0, G − H), limited to available profit.
- **At close** is a local comparison with D = 0. The rate slider uses the recurring trigger only.
- **Loss** equals max(0, −G). The extra gap created by payouts is max(0, D − max(G, 0)). The sum is max(0, D − G). Deposits cover up to 100 of that sum. The treasury absorbs the rest.
- **Final release** includes any remaining positive profit, returned principal, unused collateral and the counterparty balance of 100 − G. The displayed early payments exclude the profit distributed at close. The contract's closed `paid` field includes it.
- **Net by role** equals all receipts less that role’s deposit. Gross collateral used is different from the two backers’ net loss. All five net results sum to zero before network fees.

The treasury takes 30% of each distribution. The other 70% follows weights of 24, 48 and 32 because the strategist gets a 1.20× profit weight. Loss allocation follows the actual deposits of 20, 48 and 32. Amounts use integer stroops. Periodic payment bases round down to 0.0001 XLM and the rest stays in escrow. The largest remaining fractions get any indivisible stroops, with role order breaking ties. The optional strategist-first loss rule is confined to V1.

## Production design under consideration

**None of the following execution, bridging, challenge or arbitration features are deployed in this project.** Actual venue account P&L cannot be inferred from a BTC price feed.

For a future execution venue, one dedicated wallet per strategy would simplify attribution. On Polymarket, the current [Session Key documentation](https://docs.polymarket.com/trading/session-keys) describes scoped trading for Deposit Wallets. A Safe, proxy wallet or API credential alone is insufficient for this design. The treasury would keep owner authority. The strategist would send signed intents from private software to a separate risk service holding only a trading signer. The service would check market permissions, price deviation, liquidity, resting orders and aggregate exposure before signing. Direct withdrawal restrictions still leave trading and operator risks. Owner interventions must be identified. Revocation, cancellation and liquidation can take time.

Guarantees on Stellar would cover only prefunded amounts. External profits must first be deposited or backed by a funded payment reserve. Accounting would bind the settlement currency, conversion time and default policy. A single Stellar invocation cannot atomically settle an unrelated Polygon account.

One proposed workflow would let the treasury submit a statement. Affected parties could challenge it before a fixed deadline. The evidence would include the wallet, authorized signers, finalized block range, balances, positions, transfers, fills, fees, rebates, redemption logs and the valuation policy. A strategy hash identifies a disclosed version but cannot prove it ran. Missing evidence would itself be challengeable. An independent resolver could approve a bounded correction using the fixed recipients. A timeout would release undisputed balances and apply predefined fallback terms to disputed funds. A trusted resolver, monitoring and evidence availability remain open design questions.

## What still needs validation

The immediate test is whether a backer can independently find the source of a shortfall and decide whether to change the agreement. A second question is whether that person would actually hold collateral on Stellar. No customer adoption, willingness to pay, profitable trading or production security is claimed.
