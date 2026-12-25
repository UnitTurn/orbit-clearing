# Orbit 策略保证金与分润

**[中文互动演示](https://unitturn.github.io/orbit-clearing/?lang=zh)** · [查看测试网双轮](https://unitturn.github.io/orbit-clearing/?lang=zh&view=oracle&source=settled) · [96 秒视频](https://unitturn.github.io/orbit-clearing/?lang=zh&watch=1) · [英文技术说明](README.md)

**策略最终打平，为什么担保人还会亏钱？** 如果已经分出去的收益无法追回，而协议又要求保证金先补本金缺口，一笔提前分润就能改变最后由谁承担损失。Orbit 让金库、策略师和担保人在签约前用相同行情比较不同约定，并在签约后逐笔核对测试网转账。

## 两分钟体验

1. [打平案例](https://unitturn.github.io/orbit-clearing/?lang=zh&view=oracle&source=example)取自 2026 年 12 月 25 日 UTC 06:55 至 07:10 的四个历史 BTC/USD 读数。三段模拟盈亏分别为 +40、−60、+20 测试 XLM。持续分出 50% 可用利润时，保证金扣减 20，两位担保人合计净亏约 5.23。新高增量全分时，扣减 40，合计净亏约 10.46。到期才分时两者均为零。这是本地复算，和下方独立开立的两轮合约分开展示。
2. 在「查看五方净额」中区分交易净亏和提前分润造成的缺口。试一笔金额不符的索赔，导出对账单。本地核对不能冻结资金或发起仲裁。两种分润规则同时改变了发放条件和比例，向下滚动后可用滑块只改变持续分配率。
3. 切到「测试网实证」，选任一段或结清，查看回执。离线验证对照签名、事件和转账金额。RPC 在线查询可以在历史仍保留时确认上链。只读行情显示最新读取值，不会修改已结算的轮次。
4. 打开[跳空压力测试](https://unitturn.github.io/orbit-clearing/?lang=zh&case=gap)。本金 1,000，模拟亏损 140，保证金覆盖 100，金库收回 960。也可以切换到[风险筛查](https://unitturn.github.io/orbit-clearing/?lang=zh&view=risk)，观察仅两笔盈利的策略为什么依然有风险。

在报价旁点击「试算最近 15 分钟」，可以即时获取最近四个连续报价，换一组输入重算三份条款。过期、错时或缺失报价会阻止试算。可导出结果，只读查询不签名或发起转账。

## V2 测试网证据

[Orbit V2 合约](https://stellar.expert/explorer/testnet/contract/CCQJIDYNZBMIDFXNDSKM5V3EEBT2VDQM3KWM62JVLT2ANUSZRWPH4OCF) · [部署交易](https://stellar.expert/explorer/testnet/tx/96d5e9a1935648305184a1dfe7aa40dcbd2ac284a979b5b99ace022a29e5c5e6) · [一次预言机观察](https://stellar.expert/explorer/testnet/tx/b406bae77e00966a623b137c927427d5eb5af336ba1bedf7a92060c51ee31274) · [持续分成结清](https://stellar.expert/explorer/testnet/tx/32433166dba28d6cdb75a09d1aa10ccbc3500c96c3fd84741efccc282c927960) · [新增盈利结清](https://stellar.expert/explorer/testnet/tx/bb01a9ebb435efedb31de4e73bbb475f4a6f6751e7c65aa64f4b58723e83bc56)

2026 年 12 月 25 日 UTC 07:45–08:00 实测两轮。金额为测试 XLM，不含网络费。

| 约定 | 模拟交易盈亏 | 提前分润 | 结清补分 | 保证金扣减 | A、B 合计净额 | 金库净额 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 持续分成 | 100.00 | 75.00 | 25.00 | 0.00 | 53.846154 | 30.00 |
| 新增盈利 | 100.00 | 100.00 | 0.00 | 0.00 | 53.8461538 | 30.00 |

三段均上涨。持续模式依次提前分出 20、30、25，最后补分 25。新增模式分出 40、40、20，最后无须补分。两轮均未扣保证金。模拟对手承担全部 100 的盈利，分润次数带来几个最小单位的尾差。

两轮都在行情形成前锁定观察计划，每轮 1,200 枚测试 XLM。金库入金 1,000，策略师和两名担保人分别锁定 20、48、32，模拟对手预存 100。金库分得 30% 的分润，剩下 70% 按 24、48、32 分配。赔付按实际保证金比例分担，金库承担剩余缺口。净额等于各次实际收款总和减去该角色入金，不含单独支付的网络费。

- **报价**来自 [Reflector Pulse 测试网](https://reflector.network/oracles/testnet/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63)。Soroban 按精确时间读取 BTC/USD，用 14 位精度的原始整数比较。该测试实例在采样时为 1-of-1 签名，历史窗口约 21.3 小时。重置或过期后仍可用[归档清单](evidence/reflector-v2/session.json)及[原始回执](evidence/reflector-v2/receipts.json)复算，离线一致性不能独立证明账本收录。
- **头寸是模拟的**。三个五分钟区间各持有 100、100、50 份模拟看涨头寸。每份成本 0.60，涨兑付 1，跌兑付 0，平价退成本。这把总成本和最大盈利分别限制在 150 和 100。平价时仍可能分出早期留存收益。没有向任何交易所发单。
- **停止与退出**。观察点回撤达到 10% 则停止后续区间，不承诺按该价成交。任意调用方可以推进。终点后一小时无人成功调用，过期退出只结已完成区间。未齐款到期可退实收。一次观察和相应的分润属于同一笔原子交易，最终释放是单独的交易。
- **边界**。策略师先赔、可编辑价格、周期和权重属于 V1 压力测试。到期才分和调比例为本地对照。Polymarket 的 96 个历史市场用于独立的链下模拟筛查，未用于链上定价。真实交易账户授权、私有策略执行、外部利润入账和争议裁决只在[后续架构设计](ARCHITECTURE.md)中讨论。

## 运行与测试

可用 Chrome 或 Edge 直接打开 `dist/Orbit.html`。同目录结构下保留 `docs/` 以播放视频。首次访问按浏览器语言选择中英文，也可用右上角切换。评委版链接的 `?lang=en` 优先级最高。无需钱包、登录或输入密钥。

使用 Node.js 22.12 以上版本时，在仓库根目录运行 `npm start`，打开 [本机中文演示](http://127.0.0.1:4173/?lang=zh)。预构建版不需要安装依赖。开发和离线验算依次执行以下命令。

```sh
npm ci
npm run review
npm test
npm run build
```

V1 四轮压力测试共 [46 笔交易](evidence/run-1798178086064/session.json)，另有 [12 笔浏览器部署记录](evidence/browser-session.json)。压力测试页面的测试网按钮会在确认后广播新的 V1 演示，使用临时账户和压缩时间。新 V2 轮次从独立命令行驱动发起，需等待真实五分钟价格窗口。只读回放无需广播。请勿输入真实密钥和私有交易信号。
