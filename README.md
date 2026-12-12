# Pocket Deposits

See how much SOL sits in empty token accounts, in the currency you use. Choose a minimum amount worth your attention and see how often the recorded SOL would have cleared it during the week shown on the chart. A newcomer can try the documented public example without connecting a wallet.

**[Can 0.00 still mean tokens?](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/#why-zero)** At finalized slot 480069613 two accounts each held 0.00203928 SOL. The JitoSOL balance was zero. The USDC balance was one base unit (0.000001 USDC). At two decimal places they look identical. Counting both would overstate the six deposits in this example by one sixth. The comparison comes from the [saved data](demo/sample.json) and works even if the live price service is unavailable.

![At the same Solana slot only the empty JitoSOL account qualifies. A single base unit remains in the USDC account.](output/playwright/one-unit.png)

**Try a live check in the browser.** [Open Pocket Deposits](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/), then select **Try a live example**. It checks a public account without asking for your own address. On 12 December UTC, the example wallet's standard JitoSOL account was empty with 0.00203928 SOL at slot 480704632. Switch to USDC and press **Check deposit**. That account still held tokens at slot 480704639. Results may change. The SOL amount is gross, before fees. This tool cannot sign, close an account or transfer funds.

## Try it

### Check one token on your phone

Paste a public wallet address and select USDC, JitoSOL or **Another token…** for a mint address. The live result has its own price timestamp and Explorer link. The report below it is a separate snapshot. A single lookup only checks the standard associated account for that wallet and mint. The same person may have additional accounts. Use a full scan below to discover those.

The browser derives both possible addresses locally using the [Associated Token Program's seed order](https://github.com/solana-program/associated-token-account/blob/main/interface/src/address.rs) and the [Solana PDA algorithm](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/core/pda/pda-derivation.mdx). After checking the mainnet genesis, it sends the wallet, mint and both candidates to PublicNode in [one finalized read](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/getmultipleaccounts.mdx). The mint's program selects the relevant candidate. A missing account, an incomplete response and an empty account have different outcomes. Only an eligible balance triggers a SOL price request to CoinGecko. A failed price request leaves the SOL amount visible.

### Explore a recorded week

[Open the public example](https://qhuynguyen0812-cyber.github.io/pocket-deposits/demo/). In VND, try a 20,000 đồng minimum. From 4 to 11 December 2026 (UTC), the deposit met the minimum at 15 of 169 recorded prices. Try 15,000 VND and all 169 qualify. The dashed line marks a minimum inside the chart range. The date below the chart identifies the sample week. The count measures observations, not time above the minimum or a forecast. Open **Empty accounts to review** and inspect a mint. **Recheck recorded accounts** reads the saved list again on mainnet. The static page also accepts saved files.

### Find accounts for a wallet

From the repository root run `node preview.mjs` with Node 22+ and open <http://127.0.0.1:8963>. No installation of packages, payment or signing step is required.

1. Select **Check the example wallet live** for a fresh scan of the public example, including addresses created after the sample was saved.
2. To try a different wallet, select **Change wallet**, paste only a public address and press **Check**. The service sends the address to Solana mainnet. The browser requests prices separately from CoinGecko without including the address. A failed full scan leaves the previous report visible with an explanation.
3. Open **How this check works** to see the address, the wallet slot and the slot and count for each token program. Select **Refresh CoinGecko prices** for the weekly chart after changing currency.

The server binds to loopback. Its only data endpoint accepts one public address, verifies the mainnet genesis and queries both programs at or after the wallet slot. The two program slots can differ. This version covers ordinary system wallets with up to 1,000 token accounts and up to 1.9 MB of RPC response data per read. A failed price request leaves the SOL amount visible. The service has no application database. Never paste a recovery phrase or key.

For a portable snapshot use Python 3.10+ and `python capture.py PUBLIC_ADDRESS --out wallet.json`. Open that file in the static demo or use `python serve.py` at <http://127.0.0.1:8914>. Only share snapshots of addresses you want to disclose. For a Worker deployment, `node bundle-worker.mjs pocket-worker.mjs` writes a new ES module with the five demo assets and the same read-only lookup. Public API limits can interrupt live reads.

## How CoinGecko API is used

`/simple/price` provides the current SOL price in each currency and its provider timestamp. `/coins/solana/market_chart` supplies each currency's seven-day observations directly. The app converts a fixed onchain SOL amount into local money, compares the result against the user's minimum and counts observations that cleared it. Changing currency uses that currency's own price history. The graph holds the recorded SOL amount constant and varies the observed price. It shows historical valuations only. Spot data older than one hour at capture and weekly series with material gaps are withheld. Sample data is dated. Live refresh stamps the price separately and leaves the chain snapshot unchanged. [Data provided by CoinGecko](https://www.coingecko.com/en/coins/solana).

## How Solana is used

Choose **Recheck recorded accounts** to check every token account in the snapshot against finalized mainnet data. For the public example, the browser reads all 41 recorded accounts in five batches. Each request reads the wallet and up to nine token accounts at the same slot. The result shows the range of finalized slots and the gross SOL in eligible accounts. The list identifies accounts that became eligible or stopped qualifying and changes to eligible balances. A failed refresh preserves the last successful result and its slots. The local-currency value uses the displayed CoinGecko price and timestamp. Import a fresh snapshot to include addresses created since capture.

The static demo also has a live single-account lookup. Paste a token account, or expand a sample row and choose **Use for live lookup**. **Look up account** sends the token address and its public owner to PublicNode, verifies mainnet and compares finalized account and wallet data. This works in a static browser without a proxy or API key. The result reports the token owner and the actual slot. Full scans use the wallet reader above.

The capture checks the mainnet genesis hash, reads the owner account and queries both SPL Token and Token-2022 for token accounts with finalized commitment. Each group has its own reported slot. Empty candidates require a non-native account, zero raw token units, initialized state, an ordinary system wallet, recognized layout and matching effective closing authority. The calculation sums actual lamports in each candidate. Indexed results are scoped to accounts this wallet owns. Other parties' accounts that name this address only as close authority are outside the view.

A wallet must still be able to authorize closure and choose a destination. Special layouts, wrapped SOL and frozen accounts can have different rules. The report measures gross amounts at the displayed slots; network fees and subsequent activity affect a possible net return. It does not execute or guarantee recovery. See the official [Token processor](https://github.com/solana-program/token/blob/main/program/src/processor.rs) and [Token-2022 processor](https://github.com/solana-program/token-2022/blob/main/program/src/processor.rs).

## Reproduce the example

The address comes from the [Solana Foundation RPC documentation](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/gettokenaccountsbyowner.mdx). We read that address on mainnet, distinct from the documentation's Devnet snippet. The bundled capture has 41 token accounts, including six empty candidates with 12,235,680 lamports in total. The JSON contains raw RPC responses and dated CoinGecko rates. Refreshing the same address later can legitimately produce a different result.

For a contrasting live example, paste `83astBRguLMdt2h5U1Tpdq5tjFoJ6noeGwaY3mDLVcri` from the [Solana getBalance example](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/getbalance.mdx). On 12 December the scan found one classic account at slot 480583660 and no Token-2022 accounts at slot 480583662. No deposit met the criteria. A complete read with zero qualifying accounts replaces the previous result. A failed or partial read keeps it.

Run `node --test test.mjs` (Node 22+) for the offline checks. Run `python verify_sample.py` for a fresh binary cross-check of the bundled addresses, balances, raw token units and closure authority against mainnet. This latter comparison can fail if the public accounts have changed. To capture today's state without overwriting the published example run `python capture.py --out fresh.json`.

Built during the December 2026 Long Tail hackathon. AI assistance was used for research, implementation, testing and demo preparation.

## Screenshots

![One live JitoSOL account in the public example with a VND conversion and finalized slot](output/playwright/one-token.png)

![Wallet overview showing six empty accounts priced in Vietnamese dong](output/playwright/wallet-overview.png)

![Inspecting the Solana address and mint behind a recorded balance](output/playwright/account-evidence.png)
