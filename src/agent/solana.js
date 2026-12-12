/**
 * Solana Mainnet JSON-RPC client for on-chain SPL token security & holder analysis.
 */

function getRpcUrl() {
  return process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
}

async function rpcCall(method, params) {
  const url = getRpcUrl();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });

  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }
  const json = await res.json();
  if (json.error) {
    throw new Error(`Solana RPC error: ${json.error.message || JSON.stringify(json.error)}`);
  }
  return { result: json.result, rpcUrl: url };
}

export async function getSplTokenOnchainSecurity(mint) {
  // Handle native wrapped SOL special case cleanly
  const isWrappedSol = mint === 'So11111111111111111111111111111111111111112';

  const [mintAccountRes, supplyRes, largestRes] = await Promise.allSettled([
    rpcCall('getAccountInfo', [mint, { encoding: 'jsonParsed' }]),
    rpcCall('getTokenSupply', [mint]),
    rpcCall('getTokenLargestAccounts', [mint]),
  ]);

  let mintAuthority = null;
  let freezeAuthority = null;
  let decimals = null;
  let supplyUi = null;
  let isInitialized = null;
  let programOwner = null;

  if (mintAccountRes.status === 'fulfilled') {
    const val = mintAccountRes.value.result?.value;
    programOwner = val?.owner || null;
    const parsed = val?.data?.parsed?.info;
    if (parsed) {
      mintAuthority = parsed.mintAuthority ?? null;
      freezeAuthority = parsed.freezeAuthority ?? null;
      decimals = parsed.decimals ?? null;
      isInitialized = parsed.isInitialized ?? null;
    }
  }

  if (supplyRes.status === 'fulfilled') {
    const val = supplyRes.value.result?.value;
    if (val) {
      supplyUi = val.uiAmount ?? Number(val.uiAmountString || 0);
      decimals = decimals ?? val.decimals ?? null;
    }
  }

  let topHolders = [];
  let top10ConcentrationPct = null;

  if (largestRes.status === 'fulfilled' && !isWrappedSol) {
    const accounts = largestRes.value.result?.value || [];
    const top10 = accounts.slice(0, 10);
    const totalTop10 = top10.reduce((sum, acc) => sum + (acc.uiAmount ?? Number(acc.uiAmountString || 0)), 0);

    topHolders = top10.map((acc) => {
      const uiAmount = acc.uiAmount ?? Number(acc.uiAmountString || 0);
      const pct = supplyUi && supplyUi > 0 ? (uiAmount / supplyUi) * 100 : null;
      return {
        address: acc.address,
        uiAmount,
        pctOfSupply: pct !== null ? Number(pct.toFixed(2)) : null,
      };
    });

    if (supplyUi && supplyUi > 0) {
      top10ConcentrationPct = Number(((totalTop10 / supplyUi) * 100).toFixed(2));
    }
  }

  return {
    mint,
    rpcUrl: getRpcUrl(),
    solscanUrl: `https://solscan.io/token/${mint}`,
    programOwner,
    isInitialized,
    decimals,
    supplyUi,
    mintAuthorityActive: Boolean(mintAuthority),
    mintAuthority,
    freezeAuthorityActive: Boolean(freezeAuthority),
    freezeAuthority,
    topHolders,
    top10ConcentrationPct,
  };
}

export async function getWalletTokenBalances(walletAddress) {
  const [solRes, splRes] = await Promise.all([
    rpcCall('getBalance', [walletAddress]),
    rpcCall('getTokenAccountsByOwner', [
      walletAddress,
      { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
      { encoding: 'jsonParsed' },
    ]),
  ]);

  const lamports = solRes.result?.value ?? 0;
  const solBalance = lamports / 1e9;

  const accounts = splRes.result?.value || [];
  const tokens = accounts
    .map((item) => {
      const info = item.account?.data?.parsed?.info;
      const uiAmount = info?.tokenAmount?.uiAmount ?? 0;
      return {
        mint: info?.mint,
        uiAmount,
        decimals: info?.tokenAmount?.decimals ?? 0,
      };
    })
    .filter((t) => t.mint && t.uiAmount > 0)
    .sort((a, b) => b.uiAmount - a.uiAmount);

  return {
    walletAddress,
    solBalance,
    tokens,
    rpcUrl: getRpcUrl(),
  };
}
