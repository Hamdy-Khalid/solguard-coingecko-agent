# SolGuard — Autonomous Solana & CoinGecko AI Agent

> **Powered by [CoinGecko API](https://www.coingecko.com/en/api)** • Built for the **Long Tail: AI Agents with CoinGecko Data** hackathon track.
>
> **Demo Video:** [Watch on YouTube](https://youtu.be/WR2GYX8d8YU)

SolGuard is an autonomous, grounded Solana token due-diligence, pre-trade safety guard, and DEX pool scout agent. Every figure in SolGuard's risk memos and trade verdicts is traced directly to live **CoinGecko API / Onchain** endpoints, **Solana Mainnet RPC**, and **Jupiter Quote API**—with zero invented numbers.

## Features

1. **Grounded Token Due-Diligence Agent (`/api/audit`, `npm run audit`)**
   - Fetches live price, 24h volume, market cap rank, and top Solana DEX pools (Raydium, Orca, Meteora) from CoinGecko.
   - Queries Solana Mainnet RPC (`getAccountInfo`, `getTokenSupply`, `getTokenLargestAccounts`) to inspect **Mint Authority**, **Freeze Authority**, and **Top-10 Holder Concentration**.
   - Generates a deterministic `0–100` Safety Score and a cited Due-Diligence Memo with clickable source URLs.
2. **Pre-Trade Execution Guard (`/api/guard`, `node src/cli.js guard`)**
   - Compares live **Jupiter DEX** swap quotes against **CoinGecko** reference market prices.
   - Flags or blocks (`SAFE` / `CAUTION` / `BLOCKED`) agent trades when execution price divergence or pool liquidity risk exceeds thresholds.
3. **Autonomous Pool Scout (`/api/scout`, `npm run scout`)**
   - Screens live **Trending** and **New** Solana DEX pools from CoinGecko Onchain for thin liquidity, low volume, and zero-sell honeypot signals.
4. **Solana Wallet Portfolio Audit (`/api/wallet`)**
   - Connects **Phantom / Solflare** (or accepts any Solana public address) to audit SOL & SPL token balances valued with live CoinGecko Onchain prices.
5. **Model Context Protocol (MCP) Server (`npm run mcp`)**
   - Exposes `solana_token_due_diligence`, `solana_trade_price_guard`, and `solana_scout_pools` over stdio for Claude Code, Cursor, or any MCP-compatible AI agent.

---

## How CoinGecko API is Used

SolGuard uses CoinGecko as its primary market and on-chain DEX intelligence layer (`src/agent/coingecko.js`):
- `GET /simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true` — Real-time SOL valuation for wallet audits and swap sizing.
- `GET /coins/solana/contract/{mint}` — Verified token metadata, market cap rank, and CoinGecko coin URL.
- `GET /networks/solana/tokens/{mint}?include=top_pools` — Live on-chain token price, FDV, 24h volume, total DEX reserve liquidity, and top Solana pools.
- `GET /networks/solana/trending_pools` & `/networks/solana/new_pools` — Real-time pool discovery for the Autonomous Pool Scout.

Supports keyless public mode out of the box, or `COINGECKO_API_KEY` (`demo` or `pro` tier) via `.env`.

## How Solana is Used

SolGuard integrates directly with Solana Mainnet (`src/agent/solana.js`, `src/agent/jupiter.js`, `public/app.js`):
- **Solana Mainnet JSON-RPC:** Inspects SPL Mint accounts (`mintAuthority`, `freezeAuthority`), total supply (`getTokenSupply`), top-10 holder concentration (`getTokenLargestAccounts`), and wallet SPL holdings (`getBalance`, `getTokenAccountsByOwner`).
- **Jupiter Aggregator Quote API:** Fetches live Solana DEX swap routes and price impact to compare against CoinGecko reference prices.
- **Browser Wallet Integration:** Connects Phantom or Solflare wallets via `window.solana` / `window.solflare` in the web dashboard.

---

## Quickstart

**Requirements:** Node.js `>= 20` (zero external npm dependencies required).

```bash
# 1. Clone the repository
git clone <your-repo-url>
cd solguard-coingecko-agent

# 2. (Optional) Configure environment variables
cp .env.example .env

# 3. Run unit tests
npm test

# 4. Start the Web Dashboard & REST API
npm start
# Open http://localhost:3000
```

### CLI & MCP Usage

```bash
# Run a grounded token audit
node src/cli.js audit JUP

# Run a pre-trade safety check (5 SOL -> BONK)
node src/cli.js guard BONK 5

# Screen trending or new Solana pools
node src/cli.js scout trending
node src/cli.js scout new

# Start the MCP stdio server
npm run mcp
```

---

## Screenshots

![SolGuard Token Due-Diligence Dashboard](docs/screenshots/dashboard-audit.png)

---

## Attribution

Market and DEX data **Powered by [CoinGecko API](https://www.coingecko.com/en/api)**.
