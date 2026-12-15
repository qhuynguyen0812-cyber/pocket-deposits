# Pocket Deposits

**[Compare 9 vs 13 tokens live](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#expand)** · [Why five deposits became six](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#weekCount) · **[Try the saved example](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/)** · [Compare the two accounts](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#why-zero) · [Recheck 41 addresses on Solana](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#verifyGroup) · [Run a full scan locally](#find-accounts-for-a-wallet)

Selling every token can leave a little SOL in the account that held it. Pocket Deposits shows how much is there and how often that amount would have met your minimum over a week of CoinGecko prices. It never connects to a wallet, signs a transaction or moves funds.

## Does a wider check change the answer?

[Open the comparison](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#expand). No lookup runs until you choose **Check deposits**. We prefill the four mints that explained the gap between the nine-token check and the saved report on 11 December. This is a way to revisit known tokens. It cannot discover forgotten token names.

1. Review the public wallet and the four extra mint addresses. Select **Check deposits**. Both boxes share the same first nine readings.
2. With VND selected, press **Try 15,000 ₫**. See whether the extra addresses change the result at one CoinGecko price. Change the minimum to test another amount. The comparison uses the unrounded values before fees.
3. Select **Clear quick check**. For your own check, choose **9 + my tokens** and add up to 30 distinct public token mint addresses, one per line. The initial nine are included automatically. Keep keys and recovery phrases private.

On 15 December the live check found two eligible accounts holding **0.00407856 SOL** among nine tokens. Adding the four known tokens found **0.00815712 SOL** more. The larger set reached 15,000 ₫ at the observed price, while the smaller set fell short. These amounts describe existing account balances. No funds move. Results may change. [Check the arithmetic offline](extended.test.mjs).

PublicNode receives the wallet, the first nine associated addresses and, for each added token, the mint and both possible associated addresses. Each subsequent group contains the wallet and up to three extra tokens. The example used finalized slots 481880926 through 481880968. Reads can span multiple slots. The app sets a lower slot bound on each request, rechecks the wallet and refuses a combined result if a group fails. A missing standard account contributes zero. Other token accounts remain outside this comparison. CoinGecko receives a price request without the wallet. Full discovery still runs locally.

## Can the answer change in an hour?

[Open the recorded week](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#weekCount). At 00:00 UTC on 5 December, five equal deposits held **0.0101964 SOL**, worth about **15,306 ₫**. At 01:00 UTC the same amount was worth **14,948 ₫**. A sixth deposit would have been needed to reach 15,000 ₫. The wallet is held fixed in this comparison. Only the CoinGecko price varies.

- Change **Try this many deposits** from 5 to 6. Coverage goes from **156 of 169** prices to **169 of 169**. Use **Next** to check all eight changes in the minimum count.
- Change **My minimum value** to 20,000 ₫. Even all six fall short at 154 prices. Each price counts once, regardless of the time between observations. This measures past observations and does not predict a payout.
- The bars count the *fewest* deposits needed. The input tests whether a chosen number would be *enough*. Both use the largest deposits first and ignore fees and set-aside choices. A missing week hides this comparison.

[Inspect the dated observations](demo/sample.json) or [check the count against every subset](test.mjs). Each comparison uses whole lamports and the original parsed price before display rounding. No address, API key or live service is needed for this example.

## How many deposits would cover 15,000 ₫?

[Open the five-or-six example](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#five-or-six). It sets the example minimum to 15,000 ₫. Try 20,000 ₫, then go back to 15,000 ₫ and choose [Recheck recorded accounts](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#verifyGroup). Look for two different timestamps. Changes in the count can come from the accounts, the price or both.

Hold the six equal deposits fixed at 0.00203928 SOL each to isolate the effect of the price. These are two dated observations. A new check can differ.

| CoinGecko observation (UTC) | VND per SOL | Five deposits (VND, rounded) | Six deposits (VND, rounded) | Fewest for 15,000 ₫ |
| --- | ---: | ---: | ---: | ---: |
| 11 Dec 2026, 04:33 | 1,519,076 | 15,489 | 18,587 | 5 |
| 15 Dec 2026, 12:10 | 1,454,865 | 14,834 | 17,801 | 6 |

The count is a comparison before costs. It never selects or closes accounts. For unequal balances the largest *k* deposits have the greatest possible total for that count. Sum in whole lamports until the first count that meets the unrounded minimum. No smaller subset can reach it. The app also shows the shortfall with one fewer. Run `node --test test.mjs` to compare with exhaustive subset enumeration in 25,344 small examples.

The saved report, a recheck of its addresses and a live quick check each use their own account set and price. **Clear quick check** removes the typed wallet, custom mint and result from the form. It cannot undo a request already sent. The default quick check covers nine standard addresses. The expanded check covers up to 39. Discovering other accounts requires the local scan below.

## Can a quick check change the answer?

[Compare the same wallet at the same recorded slots](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#coverage). Press **Try a minimum of 15.000 ₫**, then switch back to 20.000 ₫. Both sides use the same 169 [CoinGecko SOL prices](https://www.coingecko.com/en/coins/solana) and hold each amount fixed before fees.

| Scope | Empty accounts | SOL held | Prices reaching 15,000 VND | Prices reaching 20,000 VND |
| --- | ---: | ---: | ---: | ---: |
| Nine standard addresses | 2 | 0.00407856 | 0 of 169 | 0 of 169 |
| All 41 recorded accounts | 6 | 0.01223568 | 169 of 169 | 15 of 169 |

The difference is **0.00815712 SOL** across four addresses. Expand the account list to check each on Explorer. To check all 41 addresses again, follow **Recheck the recorded addresses on Solana** and press **Recheck recorded accounts**. This sends those public addresses to PublicNode. Newly opened accounts need a fresh wallet scan.

The comparison also works with an imported snapshot. It derives each standard address locally from the owner, token program and mint. A second account for the same token stays outside the quick check. No account details leave your browser when you open the comparison. The separate live lookup has its own timestamp and minimum.

## New here?

[Walk through a saved wallet in English](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/start.html) or [xem hướng dẫn tiếng Việt](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/start.html?lang=vi). Both versions work without a wallet or an API key. After running the local preview, open [/start.html](http://127.0.0.1:8963/start.html).

Reveal the exact balances, then set the JitoSOL deposit aside. At the lower minimum, the count falls from **169 to 156**. At the higher minimum it falls from **15 to 0**. Each dot represents a recorded CoinGecko price. The final two observations are only 32 minutes and 40 seconds apart. Each observation has equal weight.

The walkthrough added on 14 December checks the SHA-256 digest of the public sample before it names the two accounts. If the file changes, the walkthrough stops. To review another wallet, use the full demo.

## Try it

Use the **saved example** without entering an address or calling a live service. The opening note shows the recorded result while the full example loads. Choose **Why skip an account showing 0.00?** to see the exact balances. Opening your own snapshot hides the example note.

1. Start in **VND**. Six of 41 accounts qualify, holding **0.01223568 SOL** in total before fees.
2. In **Is it worth reviewing?**, switch between **15.000 ₫** and **20.000 ₫**. The same SOL met the lower minimum at **169 of 169** recorded prices and the higher one at **15 of 169**. The chart covers 4–11 December 2026 UTC. Each point is one observation. The result does not predict a future price.
3. [Compare the two balances](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#why-zero). Both round to 0.00 and both held 0.00203928 SOL at finalized slot 480069613. Only the JitoSOL account was empty. The other still held 0.000001 USDC. Counting it would inflate the total by one sixth. [Inspect the saved data](demo/sample.json).

![At the same Solana slot only the empty JitoSOL account qualifies. A single base unit remains in the USDC account.](output/playwright/one-unit.png)

### Would costs change the answer?

[Try the cost preview](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#costs). The largest cost that keeps you at or above your minimum depends on the SOL you are willing to include. No wallet, network fee or live quote is involved in the calculation.

1. Choose **15,000 VND** as the minimum and **Set aside JitoSOL**. The other five accounts hold **0.0101964 SOL**.
2. Open **Would costs change the answer?** and choose **Try the limit**. At the saved [CoinGecko](https://www.coingecko.com/en/coins/solana) price of 1,519,076 VND per SOL, subtracting **0.000321976 SOL** leaves 15,000.000512224 VND.
3. Choose **Try limit + 1 unit**. Now only 14,999.998993148 VND remains. Both display as 15,000 VND. Only the first reaches the minimum.

The field is a hypothetical total across the included accounts. It starts at zero. The page rounds the required deposit **up** to a whole lamport before subtracting it from the available amount. A missing price leaves only the SOL calculation. Changing the input affects this preview alone. The weekly graph and wallet balances stay unchanged.

### What if I plan to use JitoSOL again?

[Try setting one deposit aside](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#plan). With **20,000 VND** selected, choose **Set aside JitoSOL**. That leaves **0.0101964 SOL** across five accounts. The remaining deposits reached the minimum at **0 of 169** prices, compared with **15 of 169** for all six. Both counts use the same recorded week from [CoinGecko](https://www.coingecko.com/en/coins/solana).

Open **Choose accounts to set aside** to try a different combination. The preview uses account addresses, so two accounts for one token can be considered separately. It never changes the report, sends your choices to a server or closes an account. A new snapshot clears your choices. The offline tests cover all 64 combinations in VND, USD and EUR.

A minimum counts when the value equals it, even when a floating-point calculation would put it just below. For example, at an illustrative 1,562,500 VND per SOL, 0.0096 SOL reaches 15,000 VND exactly. One lamport less misses the minimum even if both amounts display as 15,000 VND. The comparison uses whole lamports and the decimal form of the price and minimum after JavaScript parses them. It cannot recover digits already lost during parsing.

### Check nine tokens from your phone

Choose **Try a live example** or open **Check your wallet · 9 tokens** and paste a public Solana address. No install, wallet permission or key is needed. The browser reads nine standard token addresses and the wallet in **one finalized account query**. It lists deposits first, then accounts that still hold tokens. Missing accounts stay distinct from accounts with a zero balance.

**Why can the live example show two when the saved example shows six?** On the same recorded wallet at slot 480069613, the nine addresses cover two empty accounts (JitoSOL and TRUMP), two accounts with tokens (USDC and RAY) and five absent addresses. Their empty deposits total **0.00407856 SOL**. The saved report checks all 41 recorded accounts and finds four more empty deposits. Live values can change. Run the full scan below to discover other tokens and additional accounts for the same mint.

**Would the deposit be worth your time?** After the live example loads, enter your own minimum before fees. Try 3,000 VND, then 30,000 VND. The app checks the unrounded value at the displayed [CoinGecko](https://www.coingecko.com/en/coins/solana) price and counts how often that same amount of SOL reached your minimum in the past week. The minimum applies to the live nine-token result. The saved example has its own controls.

Switch to USD or EUR under **Show values in**. Each currency remembers its own minimum for this visit and loads its own price history without another wallet lookup. Switching back within five minutes reuses a complete price series for that check. A gap in the series leaves the dated price visible. If that price is missing too, you still see the SOL balance. If the quote ages past one hour, the conversion and minimum result disappear together. The finalized SOL reading stays visible. The same time limit applies when a sleeping tab reopens and when switching currencies. **Retry** only requests CoinGecko prices, including in the one-token and two-token views. Choose **Check deposits** for a new onchain reading.

The nine mint addresses are pinned in [core.mjs](demo/core.mjs) from the [CoinGecko Solana token list](https://tokens.coingecko.com/solana/all.json). Their decimals and owning programs were checked at finalized slot 481661475. The list uses the exact address because multiple tokens share a ticker. The browser derives the nine associated addresses locally and sends them with the wallet address to PublicNode after checking mainnet. CoinGecko receives only SOL price requests. Any mismatch in mint, decimals, token program or owner stops the report.

For a narrower check, select **JitoSOL + USDC**, pick just one, or choose **Another token…** and enter a mint address. The two-token mode reads both standard accounts and links to Solana Explorer. The dated report stays separate.

<details>
<summary>How does the one- or two-token lookup work?</summary>

The browser derives both possible addresses locally using the [Associated Token Program's seed order](https://github.com/solana-program/associated-token-account/blob/main/interface/src/address.rs) and the [Solana PDA algorithm](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/core/pda/pda-derivation.mdx). After checking the mainnet genesis, it sends the wallet and, for each token, the mint and both candidate addresses to PublicNode in [one finalized read](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/getmultipleaccounts.mdx). The mint's program selects the relevant candidate. The two-token check reads seven addresses in the same slot. A missing account is shown separately. A truncated reply produces no total. Only accounts confirmed empty with suitable authority and layout enter the sum. Only an eligible balance triggers a SOL price request to CoinGecko. A failed price request leaves the SOL amount visible.

</details>

### Find accounts for a wallet

From the repository root run `node preview.mjs` with Node 22+ and open <http://127.0.0.1:8963>. The [configuration example](.env.example) confirms that no keys or settings are needed. There are no packages to install.

1. Select **Check the example wallet live** for a fresh scan of the public example, including addresses created after the sample was saved.
2. To try a different wallet, select **Change wallet**, paste only a public address and press **Check**. The service sends the address to Solana mainnet. The browser requests prices separately from CoinGecko without including the address. A failed full scan leaves the previous report visible with an explanation.
3. Open **How this check works** to see the address, the wallet slot and the slot and count for each token program. Select **Refresh CoinGecko prices** for the weekly chart after changing currency.

The server binds to loopback. Its only data endpoint accepts one public address, verifies the mainnet genesis and queries both programs at or after the wallet slot. The two program slots can differ. This version covers ordinary system wallets with up to 1,000 token accounts and up to 1.9 MB of RPC response data per read. A failed price request leaves the SOL amount visible. The service has no application database. Never paste a recovery phrase or key.

For a portable snapshot use Python 3.10+ and `python capture.py PUBLIC_ADDRESS --out wallet.json`. Open that file in the static demo or use `python serve.py` at <http://127.0.0.1:8914>. Only share snapshots of addresses you want to disclose. For a Worker deployment, `node bundle-worker.mjs pocket-worker.mjs` writes a new ES module with the ten demo assets and the same read-only lookup. Public API limits can interrupt live reads.

### Check a file before trusting the total

Open a saved JSON snapshot under **Open snapshot** (or **Change wallet** in the local preview). The file stays in your browser. Read the wallet address and time before using the estimate. **Recheck recorded accounts** asks PublicNode for current data at those addresses.

If a file repeats a field, the app keeps the previous report and asks for a fresh export. An account with one token unit left could otherwise be counted as empty if a second amount says zero. The importer checks UTF-8 and repeated fields, including escaped spellings. It accepts JSON files up to 16 MB with at most 64 levels of nested objects and arrays. It cannot prove that a file is complete or authentic. Both views of the bundled example check its SHA-256 digest before displaying the interactive report.

## How CoinGecko API is used

`/simple/price` provides the current SOL price in each currency and its provider timestamp. `/coins/solana/market_chart` supplies each currency's seven-day observations directly. The app converts a fixed onchain SOL amount into local money, compares the result against the user's minimum and counts observations that cleared it. Changing currency uses that currency's own price history. The graph holds the recorded SOL amount constant and varies the observed price. It shows historical valuations only. Spot data older than one hour at capture and weekly series with material gaps are withheld. Sample data is dated. Live refresh stamps the price separately and leaves the chain snapshot unchanged. [Data provided by CoinGecko](https://www.coingecko.com/en/coins/solana).

## How Solana is used

Choose **Recheck recorded accounts** to check every token account in the snapshot against finalized mainnet data. For the public example, the browser reads all 41 recorded accounts in five batches. Each request reads the wallet and up to nine token accounts at the same slot. The result shows the range of finalized slots and the gross SOL in eligible accounts. The list identifies accounts that became eligible or stopped qualifying and changes to eligible balances. A failed refresh preserves the last successful result and its slots. Import a fresh snapshot to include addresses created since capture.

[Compare the saved report with a new read](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#verifyGroup). Press **Recheck recorded accounts**. If the SOL total is unchanged but the local amount differs, compare the two price timestamps. The original report keeps its own price and history.

* For a positive total the browser requests a separate SOL price from CoinGecko. It sends no account addresses to CoinGecko. The minimum is tested before rounding.
* If the price is missing, over an hour old or more than one minute ahead of the device clock, the SOL result stays visible without a conversion. **Update price only** retries the price request and keeps the same account readings.
* A partial account read cannot replace the previous total. A complete read with no qualifying balance shows zero SOL and skips the price request.

The static demo also has a live single-account lookup. Paste a token account, or expand a sample row and choose **Use for live lookup**. **Look up account** sends the token address and its public owner to PublicNode, verifies mainnet and compares finalized account and wallet data. This works in a static browser without a proxy or API key. The result reports the token owner and the actual slot. Full scans use the wallet reader above.

The capture checks the mainnet genesis hash, reads the owner account and queries both SPL Token and Token-2022 for token accounts with finalized commitment. Each group has its own reported slot. Empty candidates require a non-native account, zero raw token units, initialized state, an ordinary system wallet, recognized layout and matching effective closing authority. An off-curve address cannot qualify as a personal wallet even if its system account has no data. An on-curve address alone does not prove control. The calculation sums actual lamports in each candidate. Indexed results are scoped to accounts this wallet owns. Other parties' accounts that name this address only as close authority are outside the view.

A wallet must still be able to authorize closure and choose a destination. Special layouts, wrapped SOL and frozen accounts can have different rules. The report measures gross amounts at the displayed slots; network fees and subsequent activity affect a possible net return. It does not execute or guarantee recovery. See the official [Token processor](https://github.com/solana-program/token/blob/main/program/src/processor.rs) and [Token-2022 processor](https://github.com/solana-program/token-2022/blob/main/program/src/processor.rs).

## Reproduce the example

The address comes from the [Solana Foundation RPC documentation](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/gettokenaccountsbyowner.mdx). We read that address on mainnet, distinct from the documentation's Devnet snippet. The bundled capture has 41 token accounts, including six empty candidates with 12,235,680 lamports in total. The JSON contains raw RPC responses and dated CoinGecko rates. Refreshing the same address later can legitimately produce a different result.

For a contrasting live example, paste `83astBRguLMdt2h5U1Tpdq5tjFoJ6noeGwaY3mDLVcri` from the [Solana getBalance example](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/getbalance.mdx). On 12 December the scan found one classic account at slot 480583660 and no Token-2022 accounts at slot 480583662. No deposit met the criteria. A complete read with zero qualifying accounts replaces the previous result. A failed or partial read keeps it.

Run `node --test test.mjs lesson.test.mjs snapshot.test.mjs coverage.test.mjs extended.test.mjs` (Node 22+) for the offline checks. Run `python verify_sample.py` for a fresh binary cross-check of the bundled addresses, balances, raw token units and closure authority against mainnet. This latter comparison can fail if the public accounts have changed. To capture today's state without overwriting the published example run `python capture.py --out fresh.json`.

Built during the December 2026 Long Tail hackathon. AI assistance was used for research, implementation, testing and demo preparation.

## Screenshots

![One live JitoSOL account in the public example with a VND conversion and finalized slot](output/playwright/one-token.png)

![Wallet overview showing six empty accounts priced in Vietnamese dong](output/playwright/wallet-overview.png)

![Inspecting the Solana address and mint behind a recorded balance](output/playwright/account-evidence.png)
