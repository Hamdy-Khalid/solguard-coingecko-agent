/**
 * Jupiter Aggregator Quote client for live Solana DEX execution price checks.
 */

const JUPITER_ENDPOINTS = [
  'https://lite-api.jup.ag/swap/v1/quote',
  'https://quote-api.jup.ag/v6/quote',
];

export async function getJupiterQuote({ inputMint, outputMint, amountRaw, slippageBps = 50 }) {
  let lastErr = null;
  for (const base of JUPITER_ENDPOINTS) {
    const url = `${base}?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&amount=${encodeURIComponent(amountRaw)}&slippageBps=${slippageBps}`;
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) {
        lastErr = new Error(`Jupiter HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      if (data && data.outAmount) {
        return {
          available: true,
          sourceUrl: url,
          inAmount: data.inAmount,
          outAmount: data.outAmount,
          priceImpactPct: data.priceImpactPct !== undefined ? Number(data.priceImpactPct) : null,
          routePlanCount: Array.isArray(data.routePlan) ? data.routePlan.length : 0,
          routeLabels: Array.isArray(data.routePlan)
            ? data.routePlan.map((r) => r.swapInfo?.label).filter(Boolean)
            : [],
        };
      }
    } catch (err) {
      lastErr = err;
    }
  }
  return {
    available: false,
    reason: lastErr?.message || 'Jupiter quote unavailable',
  };
}
