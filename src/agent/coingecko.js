/**
 * CoinGecko API & Onchain (GeckoTerminal) client for Solana.
 * Supports keyless public mode, Demo API key, and Pro/Analyst API key.
 */

const cache = new Map();
const CACHE_TTL_MS = 60_000;

function getApiConfig() {
  const apiKey = process.env.COINGECKO_API_KEY?.trim() || '';
  const tier = (process.env.COINGECKO_API_TIER || 'demo').toLowerCase();

  if (apiKey && tier === 'pro') {
    return {
      v3Base: 'https://pro-api.coingecko.com/api/v3',
      onchainBase: 'https://pro-api.coingecko.com/api/v3/onchain',
      headers: { 'x-cg-pro-api-key': apiKey, Accept: 'application/json' },
      mode: 'pro',
    };
  }

  const headers = { Accept: 'application/json', 'User-Agent': 'SolGuard-Agent/1.0' };
  if (apiKey) {
    headers['x-cg-demo-api-key'] = apiKey;
  }

  return {
    v3Base: 'https://api.coingecko.com/api/v3',
    onchainBase: 'https://api.geckoterminal.com/api/v2',
    headers,
    mode: apiKey ? 'demo' : 'public',
  };
}

async function fetchJson(url, headers = {}) {
  const now = Date.now();
  const cached = cache.get(url);
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status} from ${url}: ${text.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  cache.set(url, { ts: now, data });
  return data;
}

export async function getSolPriceUsd() {
  const cfg = getApiConfig();
  const url = `${cfg.v3Base}/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true`;
  const data = await fetchJson(url, cfg.headers);
  return {
    usd: data?.solana?.usd ?? null,
    change24h: data?.solana?.usd_24h_change ?? null,
    sourceUrl: url,
    mode: cfg.mode,
  };
}

export async function getSolanaTokenOnchain(mint) {
  const cfg = getApiConfig();
  const url = `${cfg.onchainBase}/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`;
  const data = await fetchJson(url, cfg.headers);

  const attrs = data?.data?.attributes || {};
  const includedPools = Array.isArray(data?.included) ? data.included : [];

  const pools = includedPools
    .filter((item) => item.type === 'pool')
    .map((pool) => {
      const p = pool.attributes || {};
      return {
        id: pool.id,
        address: p.address,
        name: p.name,
        dex: pool.relationships?.dex?.data?.id || 'unknown',
        priceUsd: p.base_token_price_usd ? Number(p.base_token_price_usd) : null,
        reserveUsd: p.reserve_in_usd ? Number(p.reserve_in_usd) : 0,
        volume24hUsd: p.volume_usd?.h24 ? Number(p.volume_usd.h24) : 0,
        priceChange24h: p.price_change_percentage?.h24 ? Number(p.price_change_percentage.h24) : null,
        buys24h: p.transactions?.h24?.buys ?? null,
        sells24h: p.transactions?.h24?.sells ?? null,
        poolCreatedAt: p.pool_created_at || null,
      };
    })
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  return {
    address: attrs.address || mint,
    name: attrs.name || null,
    symbol: attrs.symbol || null,
    decimals: attrs.decimals ?? null,
    imageUrl: attrs.image_url || null,
    priceUsd: attrs.price_usd ? Number(attrs.price_usd) : null,
    fdvUsd: attrs.fdv_usd ? Number(attrs.fdv_usd) : null,
    marketCapUsd: attrs.market_cap_usd ? Number(attrs.market_cap_usd) : null,
    totalReserveUsd: attrs.total_reserve_in_usd ? Number(attrs.total_reserve_in_usd) : 0,
    volume24hUsd: attrs.volume_usd?.h24 ? Number(attrs.volume_usd.h24) : 0,
    pools,
    sourceUrl: url,
  };
}

export async function getSolanaTokenMarketData(mint) {
  const cfg = getApiConfig();
  const url = `${cfg.v3Base}/coins/solana/contract/${encodeURIComponent(mint)}`;
  try {
    const data = await fetchJson(url, cfg.headers);
    const md = data?.market_data || {};
    return {
      found: true,
      id: data.id,
      symbol: data.symbol?.toUpperCase() || null,
      name: data.name || null,
      coingeckoUrl: `https://www.coingecko.com/en/coins/${data.id}`,
      categories: Array.isArray(data.categories) ? data.categories.filter(Boolean) : [],
      marketCapRank: data.market_cap_rank ?? null,
      priceUsd: md.current_price?.usd ?? null,
      priceChange24h: md.price_change_percentage_24h ?? null,
      priceChange7d: md.price_change_percentage_7d ?? null,
      priceChange30d: md.price_change_percentage_30d ?? null,
      marketCapUsd: md.market_cap?.usd ?? null,
      fdvUsd: md.fully_diluted_valuation?.usd ?? null,
      volume24hUsd: md.total_volume?.usd ?? null,
      athUsd: md.ath?.usd ?? null,
      athChangePct: md.ath_change_percentage?.usd ?? null,
      sourceUrl: url,
    };
  } catch (err) {
    if (err.status === 404 || err.status === 429) {
      return { found: false, reason: err.message, sourceUrl: url };
    }
    return { found: false, reason: err.message, sourceUrl: url };
  }
}

export async function getSolanaPools(kind = 'trending_pools') {
  const cfg = getApiConfig();
  const safeKind = kind === 'new_pools' ? 'new_pools' : 'trending_pools';
  const url = `${cfg.onchainBase}/networks/solana/${safeKind}?page=1`;
  const data = await fetchJson(url, cfg.headers);
  const items = Array.isArray(data?.data) ? data.data : [];

  return {
    kind: safeKind,
    sourceUrl: url,
    pools: items.map((item) => {
      const p = item.attributes || {};
      const baseTokenId = item.relationships?.base_token?.data?.id || '';
      const baseMint = baseTokenId.startsWith('solana_') ? baseTokenId.replace('solana_', '') : baseTokenId;
      return {
        id: item.id,
        address: p.address,
        name: p.name,
        baseMint,
        dex: item.relationships?.dex?.data?.id || 'unknown',
        priceUsd: p.base_token_price_usd ? Number(p.base_token_price_usd) : null,
        fdvUsd: p.fdv_usd ? Number(p.fdv_usd) : null,
        reserveUsd: p.reserve_in_usd ? Number(p.reserve_in_usd) : 0,
        volume24hUsd: p.volume_usd?.h24 ? Number(p.volume_usd.h24) : 0,
        priceChange24h: p.price_change_percentage?.h24 ? Number(p.price_change_percentage.h24) : null,
        buys24h: p.transactions?.h24?.buys ?? 0,
        sells24h: p.transactions?.h24?.sells ?? 0,
        poolCreatedAt: p.pool_created_at || null,
      };
    }),
  };
}
