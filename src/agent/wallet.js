/**
 * Solana Wallet Portfolio & Risk Audit powered by Solana RPC + CoinGecko API.
 */

import { getSolPriceUsd, getSolanaTokenOnchain } from './coingecko.js';
import { getWalletTokenBalances } from './solana.js';

export async function auditWalletPortfolio(walletAddress) {
  if (!walletAddress || walletAddress.trim().length < 32) {
    throw new Error('Please provide a valid Solana wallet address.');
  }
  const addr = walletAddress.trim();

  const [balances, solPrice] = await Promise.all([
    getWalletTokenBalances(addr),
    getSolPriceUsd(),
  ]);

  const solUsdValue = solPrice.usd ? balances.solBalance * solPrice.usd : null;

  // Enrich top 8 SPL holdings with live CoinGecko Onchain pricing
  const topTokens = balances.tokens.slice(0, 8);
  const enriched = await Promise.all(
    topTokens.map(async (tok) => {
      try {
        const cg = await getSolanaTokenOnchain(tok.mint);
        const usdValue = cg.priceUsd ? tok.uiAmount * cg.priceUsd : null;
        return {
          mint: tok.mint,
          symbol: cg.symbol || tok.mint.slice(0, 6),
          name: cg.name || 'Unknown SPL Token',
          uiAmount: tok.uiAmount,
          priceUsd: cg.priceUsd,
          usdValue,
          liquidityUsd: cg.totalReserveUsd,
          sourceUrl: cg.sourceUrl,
        };
      } catch {
        return {
          mint: tok.mint,
          symbol: tok.mint.slice(0, 6),
          name: 'Unindexed SPL Token',
          uiAmount: tok.uiAmount,
          priceUsd: null,
          usdValue: null,
          liquidityUsd: 0,
          sourceUrl: null,
        };
      }
    })
  );

  const totalSplUsd = enriched.reduce((sum, t) => sum + (t.usdValue || 0), 0);
  const totalPortfolioUsd = (solUsdValue || 0) + totalSplUsd;

  return {
    timestamp: new Date().toISOString(),
    walletAddress: addr,
    solscanUrl: `https://solscan.io/account/${addr}`,
    solBalance: balances.solBalance,
    solPriceUsd: solPrice.usd,
    solUsdValue,
    totalSplTokens: balances.tokens.length,
    totalPortfolioUsd,
    holdings: enriched.sort((a, b) => (b.usdValue || 0) - (a.usdValue || 0)),
  };
}
