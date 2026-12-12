# Pocket Deposits

See how much SOL sits in empty token accounts, in the currency you use. Choose a minimum amount worth your attention and see how often the recorded SOL would have cleared it at last week's prices. A newcomer can try the documented public example without connecting a wallet.

## Try it

Requires Python 3.10+ for local address lookup. In the repo root run `python serve.py` and open <http://127.0.0.1:8914>. The bundled mainnet example loads immediately. Choose VND, USD or EUR, type a minimum and open an account row to inspect the evidence. **Refresh CoinGecko prices** reprices the displayed amount. For your own wallet choose **Change wallet**, enter a public address and press **Check**.

The `demo/` folder also works on a static HTTP host. On static hosting you can replay the real example, refresh fiat prices and load a saved snapshot from the file picker. To capture another wallet locally run `python capture.py PUBLIC_ADDRESS --out wallet.json`. Only share snapshots of addresses you want to disclose. The local server listens on loopback. No key, wallet extension, transaction, account or paid service is required. Public API rate limits can reduce live availability. A failed scan keeps the prior report clearly labeled.

## How CoinGecko API is used

`/simple/price` provides the current SOL price in each currency and its provider timestamp. `/coins/solana/market_chart` supplies each currency's seven-day observations directly. The app converts a fixed onchain SOL amount into local money, compares the result against the user's minimum and counts observations that cleared it. Changing currency uses that currency's own price history. The graph is a valuation of today's recorded SOL amount across time, not an account balance history or future price forecast. Spot data older than one hour at capture and weekly series with material gaps are withheld. Sample data is dated. Live refresh stamps the price separately and leaves the chain snapshot unchanged. [Data provided by CoinGecko](https://www.coingecko.com/en/coins/solana).

## How Solana is used

Choose **Recheck recorded accounts** to check every token account in the snapshot against finalized mainnet data. For the public example, the browser reads all 41 recorded accounts in five batches. Each request reads the wallet and up to nine token accounts at the same slot. The result shows the range of finalized slots and the gross SOL in eligible accounts. The list identifies accounts that became eligible or stopped qualifying and changes to eligible balances. A failed refresh preserves the last successful result and its slots. The local-currency value uses the displayed CoinGecko price and timestamp. Import a fresh snapshot to include addresses created since capture.

The hosted demo also has a live single-account lookup. Paste a token account, or expand a sample row and choose **Use for live lookup**. **Look up account** sends the token address and its public owner to PublicNode, verifies mainnet and compares finalized account and wallet data. This works in a static browser without a proxy or API key. The result reports the token owner and the actual slot. Scanning an entire wallet uses the local Python server.

The capture checks the mainnet genesis hash, reads the owner account and queries both SPL Token and Token-2022 for token accounts with finalized commitment. Each group has its own reported slot. Empty candidates require a non-native account, zero raw token units, initialized state, an ordinary system wallet, recognized layout and matching effective closing authority. The calculation sums actual lamports in each candidate. Indexed results are scoped to accounts this wallet owns. Other parties' accounts that name this address only as close authority are outside the view.

A wallet must still be able to authorize closure and choose a destination. Special layouts, wrapped SOL and frozen accounts can have different rules. The report measures gross amounts at the displayed slots; network fees and subsequent activity affect a possible net return. It does not execute or guarantee recovery. See the official [Token processor](https://github.com/solana-program/token/blob/main/program/src/processor.rs) and [Token-2022 processor](https://github.com/solana-program/token-2022/blob/main/program/src/processor.rs).

## Reproduce the example

The address comes from the [Solana Foundation RPC documentation](https://github.com/solana-foundation/solana-com/blob/main/apps/docs/content/docs/en/rpc/http/gettokenaccountsbyowner.mdx). We read that address on mainnet, distinct from the documentation's Devnet snippet. The bundled capture has 41 token accounts, including six empty candidates with 12,235,680 lamports in total. The JSON contains raw RPC responses and dated CoinGecko rates. Refreshing the same address later can legitimately produce a different result.

Run `node --test test.mjs` (Node 22+) for the offline checks. Run `python verify_sample.py` for a fresh binary cross-check of the bundled addresses, balances, raw token units and closure authority against mainnet. This latter comparison can fail if the public accounts have changed. To capture today's state without overwriting the published example run `python capture.py --out fresh.json`.

Built during the December 2026 Long Tail hackathon. AI assistance was used for research, implementation, testing and demo preparation.

## Screenshots

![Wallet overview showing six empty accounts priced in Vietnamese dong](output/playwright/wallet-overview.png)

![Inspecting the Solana address and mint behind a recorded balance](output/playwright/account-evidence.png)

![Single account read directly from Solana mainnet](output/playwright/live-account.png)
