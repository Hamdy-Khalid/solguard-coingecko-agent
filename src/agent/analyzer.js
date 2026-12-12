/**
 * Grounded Due-Diligence & Trade-Safety Analyzer for Solana Tokens.
 * Every number in the output is traced directly to CoinGecko API, Solana RPC, or Jupiter Quote API.
 */

import {
  getSolPriceUsd,
  getSolanaTokenOnchain,
  getSolanaTokenMarketData,
  getSolanaPools,
} from './coingecko.js';
import { getSplTokenOnchainSecurity } from './solana.js';
import { getJupiterQuote } from './jupiter.js';

export const SOL_MINT = 'So11111111111111111111111111111111111111112';

export const PRESET_TOKENS = {
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  PYTH: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
  RAY: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
};

export function resolveMintInput(input) {
  const trimmed = (input || '').trim();
  const upper = trimmed.toUpperCase();
  if (PRESET_TOKENS[upper]) return PRESET_TOKENS[upper];
  return trimmed;
}

export function scoreTokenRisk({ onchain, market, security }) {
  let score = 100;
  const flags = [];
  const positives = [];

  // 1. Mint Authority Check (Solana RPC)
  if (security.mintAuthorityActive) {
    score -= 25;
    flags.push({
      severity: 'HIGH',
      code: 'MINT_AUTHORITY_ACTIVE',
      message: `Mint authority is active (${security.mintAuthority}); supply can be inflated.`,
      citation: security.solscanUrl,
    });
  } else if (security.isInitialized !== null) {
    positives.push('Mint authority is renounced (fixed supply).');
  }

  // 2. Freeze Authority Check (Solana RPC)
  if (security.freezeAuthorityActive) {
    score -= 20;
    flags.push({
      severity: 'HIGH',
      code: 'FREEZE_AUTHORITY_ACTIVE',
      message: `Freeze authority is active (${security.freezeAuthority}); holder accounts can be frozen.`,
      citation: security.solscanUrl,
    });
  } else if (security.isInitialized !== null) {
    positives.push('Freeze authority is disabled.');
  }

  // 3. Liquidity Depth Check (CoinGecko Onchain)
  const liquidity = onchain.totalReserveUsd || 0;
  if (liquidity < 10_000) {
    score -= 30;
    flags.push({
      severity: 'CRITICAL',
      code: 'ULTRA_THIN_LIQUIDITY',
      message: `Total DEX liquidity is $${liquidity.toLocaleString('en-US', { maximumFractionDigits: 0 })} (< $10k). High rug/slippage risk.`,
      citation: onchain.sourceUrl,
    });
  } else if (liquidity < 100_000) {
    score -= 12;
    flags.push({
      severity: 'MEDIUM',
      code: 'MODERATE_LIQUIDITY',
      message: `Total DEX liquidity is $${liquidity.toLocaleString('en-US', { maximumFractionDigits: 0 })} (< $100k).`,
      citation: onchain.sourceUrl,
    });
  } else {
    positives.push(`Deep DEX liquidity ($${liquidity.toLocaleString('en-US', { maximumFractionDigits: 0 })}).`);
  }

  // 4. Top-10 Holder Concentration Check (Solana RPC)
  const top10 = security.top10ConcentrationPct;
  if (top10 !== null) {
    if (top10 > 60) {
      score -= 20;
      flags.push({
        severity: 'HIGH',
        code: 'HIGH_HOLDER_CONCENTRATION',
        message: `Top 10 accounts hold ${top10}% of total supply (> 60%).`,
        citation: security.solscanUrl,
      });
    } else if (top10 > 35) {
      score -= 8;
      flags.push({
        severity: 'MEDIUM',
        code: 'ELEVATED_HOLDER_CONCENTRATION',
        message: `Top 10 accounts hold ${top10}% of total supply.`,
        citation: security.solscanUrl,
      });
    } else {
      positives.push(`Healthy distribution (Top 10 hold ${top10}% of supply).`);
    }
  }

  // 5. CoinGecko Verified Listing & Volume Check
  if (market.found) {
    positives.push(`Verified on CoinGecko (${market.name}, Rank #${market.marketCapRank ?? 'N/A'}).`);
  } else {
    score -= 10;
    flags.push({
      severity: 'MEDIUM',
      code: 'UNLISTED_MAIN_COINGECKO',
      message: 'Token is not indexed on main CoinGecko /coins/solana/contract endpoint (on-chain DEX only).',
      citation: market.sourceUrl,
    });
  }

  const vol24h = onchain.volume24hUsd || 0;
  if (vol24h < 5_000) {
    score -= 10;
    flags.push({
      severity: 'MEDIUM',
      code: 'LOW_24H_VOLUME',
      message: `24h DEX volume is low ($${vol24h.toLocaleString('en-US', { maximumFractionDigits: 0 })}).`,
      citation: onchain.sourceUrl,
    });
  }

  score = Math.max(0, Math.min(100, score));
  const rating = score >= 80 ? 'LOW_RISK' : score >= 55 ? 'MODERATE_RISK' : 'HIGH_RISK';

  return { score, rating, flags, positives };
}

export async function runTokenDueDiligence(mintOrTicker) {
  const mint = resolveMintInput(mintOrTicker);
  if (!mint || mint.length < 32) {
    throw new Error('Please provide a valid Solana token mint address or known ticker (JUP, BONK, WIF, PYTH, RAY).');
  }

  const [onchainRes, marketRes, securityRes] = await Promise.allSettled([
    getSolanaTokenOnchain(mint),
    getSolanaTokenMarketData(mint),
    getSplTokenOnchainSecurity(mint),
  ]);

  if (onchainRes.status === 'rejected') {
    throw new Error(`Failed to fetch CoinGecko on-chain data for ${mint}: ${onchainRes.reason?.message}`);
  }

  const onchain = onchainRes.value;
  const market = marketRes.status === 'fulfilled' ? marketRes.value : { found: false, sourceUrl: null };
  const security =
    securityRes.status === 'fulfilled'
      ? securityRes.value
      : {
          mint,
          solscanUrl: `https://solscan.io/token/${mint}`,
          mintAuthorityActive: null,
          freezeAuthorityActive: null,
          top10ConcentrationPct: null,
          topHolders: [],
          isInitialized: null,
        };

  const risk = scoreTokenRisk({ onchain, market, security });

  const priceUsd = market.priceUsd ?? onchain.priceUsd;
  const symbol = market.symbol || onchain.symbol || 'TOKEN';
  const name = market.name || onchain.name || mint.slice(0, 8);

  const memoLines = [
    `# Grounded Due-Diligence Memo: ${name} (${symbol})`,
    `- **Mint:** \`${mint}\` ([Solscan](${security.solscanUrl}))`,
    `- **Safety Score:** **${risk.score}/100 (${risk.rating})**`,
    `- **Price:** $${priceUsd !== null ? priceUsd.toPrecision(6) : 'N/A'} (Source: [CoinGecko Onchain](${onchain.sourceUrl}))`,
    `- **24h Volume:** $${(onchain.volume24hUsd || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} | **Total DEX Liquidity:** $${(onchain.totalReserveUsd || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
    `- **Mint Authority:** ${security.mintAuthorityActive ? 'ACTIVE (Risk)' : 'Renounced'} | **Freeze Authority:** ${security.freezeAuthorityActive ? 'ACTIVE (Risk)' : 'Disabled'}`,
    `- **Top-10 Holder Concentration:** ${security.top10ConcentrationPct !== null ? `${security.top10ConcentrationPct}%` : 'N/A'}`,
  ];

  if (risk.flags.length > 0) {
    memoLines.push('', '## Risk Flags');
    for (const f of risk.flags) {
      memoLines.push(`- **[${f.severity}]** ${f.message}`);
    }
  }

  if (risk.positives.length > 0) {
    memoLines.push('', '## Verified Positives');
    for (const p of risk.positives) {
      memoLines.push(`- ${p}`);
    }
  }

  return {
    timestamp: new Date().toISOString(),
    mint,
    name,
    symbol,
    priceUsd,
    onchain,
    market,
    security,
    risk,
    memoMarkdown: memoLines.join('\n'),
    citations: [
      { label: 'CoinGecko Onchain Token & Pools API', url: onchain.sourceUrl },
      ...(market.found ? [{ label: 'CoinGecko Coin Page', url: market.coingeckoUrl }] : []),
      { label: 'Solscan Token Explorer', url: security.solscanUrl },
    ],
  };
}

export async function verifyTradeSafety({ outputMintOrTicker, amountSol = 1, maxGapPct = 2.5 }) {
  const outputMint = resolveMintInput(outputMintOrTicker);
  const amountLamports = Math.max(1000, Math.round(Number(amountSol) * 1e9));

  const [solPrice, tokenOnchain, jupQuote] = await Promise.all([
    getSolPriceUsd(),
    getSolanaTokenOnchain(outputMint),
    getJupiterQuote({ inputMint: SOL_MINT, outputMint, amountRaw: amountLamports }),
  ]);

  const inputUsdValue = solPrice.usd ? Number(amountSol) * solPrice.usd : null;
  const cgTokenPriceUsd = tokenOnchain.priceUsd;
  const decimals = tokenOnchain.decimals ?? 6;

  let jupOutTokens = null;
  let effectiveExecPriceUsd = null;
  let priceGapPct = null;

  if (jupQuote.available && jupQuote.outAmount && inputUsdValue && cgTokenPriceUsd) {
    jupOutTokens = Number(jupQuote.outAmount) / 10 ** decimals;
    if (jupOutTokens > 0) {
      effectiveExecPriceUsd = inputUsdValue / jupOutTokens;
      priceGapPct = Number((((effectiveExecPriceUsd - cgTokenPriceUsd) / cgTokenPriceUsd) * 100).toFixed(3));
    }
  }

  let verdict = 'SAFE';
  const reasons = [];

  if (!jupQuote.available) {
    verdict = 'CAUTION';
    reasons.push('Live Jupiter DEX quote unavailable; verify pool liquidity manually.');
  } else {
    if (priceGapPct !== null && Math.abs(priceGapPct) > maxGapPct) {
      verdict = 'BLOCKED';
      reasons.push(
        `Execution price diverges ${priceGapPct}% from CoinGecko reference price (threshold: ±${maxGapPct}%).`
      );
    }
    if (jupQuote.priceImpactPct !== null && Math.abs(jupQuote.priceImpactPct) > 2.0) {
      verdict = 'BLOCKED';
      reasons.push(`High DEX price impact detected (${jupQuote.priceImpactPct}%).`);
    }
  }

  if ((tokenOnchain.totalReserveUsd || 0) < 25_000) {
    verdict = verdict === 'BLOCKED' ? 'BLOCKED' : 'CAUTION';
    reasons.push(`Low pool liquidity ($${(tokenOnchain.totalReserveUsd || 0).toLocaleString('en-US')}).`);
  }

  if (reasons.length === 0) {
    reasons.push('DEX execution price aligns closely with CoinGecko reference price and liquidity is sufficient.');
  }

  return {
    timestamp: new Date().toISOString(),
    verdict,
    reasons,
    trade: {
      inputAsset: 'SOL',
      amountSol: Number(amountSol),
      inputUsdValue,
      outputMint,
      outputSymbol: tokenOnchain.symbol || outputMint.slice(0, 6),
      outputDecimals: decimals,
    },
    coingeckoReference: {
      solPriceUsd: solPrice.usd,
      tokenPriceUsd: cgTokenPriceUsd,
      totalLiquidityUsd: tokenOnchain.totalReserveUsd,
      sourceUrl: tokenOnchain.sourceUrl,
    },
    jupiterQuote: {
      available: jupQuote.available,
      expectedOutTokens: jupOutTokens,
      effectiveExecPriceUsd,
      priceGapVsCoingeckoPct: priceGapPct,
      priceImpactPct: jupQuote.priceImpactPct ?? null,
      routeLabels: jupQuote.routeLabels ?? [],
      sourceUrl: jupQuote.sourceUrl ?? null,
    },
  };
}

export async function runAutonomousPoolScout(kind = 'trending_pools') {
  const { pools, sourceUrl } = await getSolanaPools(kind);
  const screened = pools.slice(0, 12).map((pool) => {
    const flags = [];
    if (pool.reserveUsd < 10_000) flags.push('THIN_LIQUIDITY');
    if (pool.volume24hUsd < 2_500) flags.push('LOW_VOLUME');
    const totalTx = (pool.buys24h || 0) + (pool.sells24h || 0);
    if (totalTx > 0 && pool.sells24h === 0) flags.push('ZERO_SELLS_HONEYPOT_RISK');

    return {
      ...pool,
      riskFlags: flags,
      status: flags.length === 0 ? 'PASSED' : 'FLAGGED',
    };
  });

  return {
    timestamp: new Date().toISOString(),
    kind,
    sourceUrl,
    totalScreened: screened.length,
    passedCount: screened.filter((p) => p.status === 'PASSED').length,
    flaggedCount: screened.filter((p) => p.status === 'FLAGGED').length,
    pools: screened,
  };
}
