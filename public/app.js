const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const fmtUsd = (n, decimals = 2) => {
  if (n === null || n === undefined || Number.isNaN(n)) return 'N/A';
  if (n > 0 && n < 0.01) return `$${n.toPrecision(4)}`;
  return `$${Number(n).toLocaleString('en-US', { maximumFractionDigits: decimals })}`;
};

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

// Tabs
$$('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('.tab').forEach((b) => b.classList.remove('active'));
    $$('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(`#tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// Presets
$$('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    $('#auditInput').value = chip.dataset.token;
    runAudit();
  });
});

// Wallet Connect (Phantom / Solflare)
$('#connectWalletBtn').addEventListener('click', async () => {
  const provider = window.solana || window.solflare;
  if (!provider) {
    alert('No Solana browser wallet detected (Phantom/Solflare). You can still paste any Solana address in the Wallet Audit tab.');
    return;
  }
  try {
    const resp = await provider.connect();
    const pubkey = resp.publicKey.toString();
    $('#connectWalletBtn').textContent = `${pubkey.slice(0, 4)}...${pubkey.slice(-4)}`;
    $('#walletInput').value = pubkey;
    runWalletAudit();
  } catch (err) {
    alert(`Wallet connection cancelled: ${err.message}`);
  }
});

// 1. Token Due-Diligence
async function runAudit() {
  const token = $('#auditInput').value.trim();
  const out = $('#auditResult');
  out.innerHTML = '<div class="card muted">Fetching live CoinGecko Onchain, CoinGecko Market &amp; Solana Mainnet RPC data...</div>';

  try {
    const res = await fetch(`/api/audit?token=${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Audit failed');

    const badgeClass =
      data.risk.rating === 'LOW_RISK'
        ? 'badge-safe'
        : data.risk.rating === 'MODERATE_RISK'
        ? 'badge-warn'
        : 'badge-danger';

    const flagsHtml = data.risk.flags.length
      ? data.risk.flags
          .map(
            (f) =>
              `<li><span class="badge ${f.severity === 'CRITICAL' || f.severity === 'HIGH' ? 'badge-danger' : 'badge-warn'}">${esc(f.severity)}</span> ${esc(f.message)}</li>`
          )
          .join('')
      : '<li class="muted">No risk flags triggered.</li>';

    const posHtml = data.risk.positives.map((p) => `<li>${esc(p)}</li>`).join('');

    const poolsHtml = (data.onchain.pools || [])
      .slice(0, 5)
      .map(
        (p) => `
        <tr>
          <td>${esc(p.name)}</td>
          <td>${esc(p.dex)}</td>
          <td>${fmtUsd(p.priceUsd)}</td>
          <td>${fmtUsd(p.reserveUsd, 0)}</td>
          <td>${fmtUsd(p.volume24hUsd, 0)}</td>
        </tr>`
      )
      .join('');

    out.innerHTML = `
      <div class="card flex-between">
        <div>
          <h2>${esc(data.name)} (${esc(data.symbol)})</h2>
          <div class="muted">Mint: <code>${esc(data.mint)}</code></div>
        </div>
        <div>
          <span class="badge ${badgeClass}">Safety Score: ${data.risk.score}/100 (${esc(data.risk.rating)})</span>
        </div>
      </div>

      <div class="grid-4">
        <div class="stat-card">
          <div class="stat-label">Price (USD)</div>
          <div class="stat-value">${fmtUsd(data.priceUsd)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">DEX Liquidity</div>
          <div class="stat-value">${fmtUsd(data.onchain.totalReserveUsd, 0)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Mint / Freeze Auth</div>
          <div class="stat-value">${data.security.mintAuthorityActive ? 'Mint Risk' : 'Renounced'} / ${data.security.freezeAuthorityActive ? 'Freeze Risk' : 'Disabled'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Top-10 Holders</div>
          <div class="stat-value">${data.security.top10ConcentrationPct !== null ? `${data.security.top10ConcentrationPct}%` : 'N/A'}</div>
        </div>
      </div>

      <div class="card">
        <h3>Grounded Risk Assessment</h3>
        <ul>${flagsHtml}</ul>
        <h3>Verified Positives</h3>
        <ul>${posHtml}</ul>
        <div class="citations">
          <span class="muted">Sources:</span>
          ${data.citations.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.label)}</a>`).join('')}
        </div>
      </div>

      <div class="card">
        <h3>Top Solana DEX Pools (CoinGecko Onchain)</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Pool</th><th>DEX</th><th>Price</th><th>Liquidity</th><th>24h Vol</th></tr></thead>
            <tbody>${poolsHtml || '<tr><td colspan="5" class="muted">No pools returned</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    out.innerHTML = `<div class="card"><span class="badge badge-danger">ERROR</span> ${esc(err.message)}</div>`;
  }
}

$('#runAuditBtn').addEventListener('click', runAudit);

// 2. Trade-Safety Guard
$('#runGuardBtn').addEventListener('click', async () => {
  const token = $('#guardToken').value.trim();
  const amountSol = $('#guardAmount').value;
  const maxGapPct = $('#guardMaxGap').value;
  const out = $('#guardResult');
  out.innerHTML = '<div class="card muted">Comparing live Jupiter DEX quote against CoinGecko reference price...</div>';

  try {
    const res = await fetch(
      `/api/guard?token=${encodeURIComponent(token)}&amountSol=${encodeURIComponent(amountSol)}&maxGapPct=${encodeURIComponent(maxGapPct)}`
    );
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Guard check failed');

    const badge = d.verdict === 'SAFE' ? 'badge-safe' : d.verdict === 'CAUTION' ? 'badge-warn' : 'badge-danger';
    out.innerHTML = `
      <div class="card flex-between">
        <div>
          <h2>Swap Guard: ${esc(d.trade.amountSol)} SOL → ${esc(d.trade.outputSymbol)}</h2>
          <div class="muted">Input Value: ${fmtUsd(d.trade.inputUsdValue)}</div>
        </div>
        <span class="badge ${badge}">VERDICT: ${esc(d.verdict)}</span>
      </div>
      <div class="grid-4">
        <div class="stat-card"><div class="stat-label">CoinGecko Ref Price</div><div class="stat-value">${fmtUsd(d.coingeckoReference.tokenPriceUsd)}</div></div>
        <div class="stat-card"><div class="stat-label">Jupiter Exec Price</div><div class="stat-value">${fmtUsd(d.jupiterQuote.effectiveExecPriceUsd)}</div></div>
        <div class="stat-card"><div class="stat-label">Price Gap vs CG</div><div class="stat-value">${d.jupiterQuote.priceGapVsCoingeckoPct !== null ? `${d.jupiterQuote.priceGapVsCoingeckoPct}%` : 'N/A'}</div></div>
        <div class="stat-card"><div class="stat-label">Expected Output</div><div class="stat-value">${d.jupiterQuote.expectedOutTokens !== null ? d.jupiterQuote.expectedOutTokens.toLocaleString('en-US', { maximumFractionDigits: 4 }) : 'N/A'}</div></div>
      </div>
      <div class="card">
        <h3>Decision Reasons</h3>
        <ul>${d.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
        <div class="citations">
          <a href="${esc(d.coingeckoReference.sourceUrl)}" target="_blank" rel="noopener noreferrer">CoinGecko Reference</a>
          ${d.jupiterQuote.sourceUrl ? `<a href="${esc(d.jupiterQuote.sourceUrl)}" target="_blank" rel="noopener noreferrer">Jupiter Quote API</a>` : ''}
        </div>
      </div>
    `;
  } catch (err) {
    out.innerHTML = `<div class="card"><span class="badge badge-danger">ERROR</span> ${esc(err.message)}</div>`;
  }
});

// 3. Autonomous Pool Scout
async function runScout(kind) {
  const out = $('#scoutResult');
  out.innerHTML = `<div class="card muted">Scanning Solana ${kind === 'new_pools' ? 'new' : 'trending'} pools via CoinGecko Onchain...</div>`;

  try {
    const res = await fetch(`/api/scout?kind=${kind}`);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Scout failed');

    const rows = d.pools
      .map(
        (p) => `
        <tr>
          <td>${esc(p.name)}</td>
          <td>${esc(p.dex)}</td>
          <td>${fmtUsd(p.reserveUsd, 0)}</td>
          <td>${fmtUsd(p.volume24hUsd, 0)}</td>
          <td><span class="badge ${p.status === 'PASSED' ? 'badge-safe' : 'badge-warn'}">${esc(p.status)}</span> ${esc(p.riskFlags.join(', '))}</td>
          <td><button class="chip" onclick="auditFromScout('${esc(p.baseMint)}')">Audit</button></td>
        </tr>`
      )
      .join('');

    out.innerHTML = `
      <div class="card">
        <div class="flex-between">
          <span>Screened <strong>${d.totalScreened}</strong> pools — <span class="badge badge-safe">${d.passedCount} Passed</span> <span class="badge badge-warn">${d.flaggedCount} Flagged</span></span>
          <a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="muted">CoinGecko Onchain Feed</a>
        </div>
        <div class="table-wrap" style="margin-top:12px;">
          <table>
            <thead><tr><th>Pool</th><th>DEX</th><th>Liquidity</th><th>24h Vol</th><th>Risk Status</th><th>Action</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    out.innerHTML = `<div class="card"><span class="badge badge-danger">ERROR</span> ${esc(err.message)}</div>`;
  }
}

window.auditFromScout = (mint) => {
  $$('.tab')[0].click();
  $('#auditInput').value = mint;
  runAudit();
};

$('#scoutTrendingBtn').addEventListener('click', () => runScout('trending_pools'));
$('#scoutNewBtn').addEventListener('click', () => runScout('new_pools'));

// 4. Wallet Audit
async function runWalletAudit() {
  const addr = $('#walletInput').value.trim();
  const out = $('#walletResult');
  if (!addr) return;
  out.innerHTML = '<div class="card muted">Querying Solana Mainnet RPC &amp; CoinGecko prices...</div>';

  try {
    const res = await fetch(`/api/wallet?address=${encodeURIComponent(addr)}`);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Wallet audit failed');

    const rows = d.holdings
      .map(
        (h) => `
        <tr>
          <td>${esc(h.symbol)} <span class="muted">(${esc(h.name)})</span></td>
          <td>${h.uiAmount.toLocaleString('en-US', { maximumFractionDigits: 4 })}</td>
          <td>${fmtUsd(h.priceUsd)}</td>
          <td>${fmtUsd(h.usdValue)}</td>
          <td><button class="chip" onclick="auditFromScout('${esc(h.mint)}')">Audit</button></td>
        </tr>`
      )
      .join('');

    out.innerHTML = `
      <div class="grid-4">
        <div class="stat-card"><div class="stat-label">Total Est. Value</div><div class="stat-value">${fmtUsd(d.totalPortfolioUsd)}</div></div>
        <div class="stat-card"><div class="stat-label">SOL Balance</div><div class="stat-value">${d.solBalance.toFixed(4)} SOL</div></div>
        <div class="stat-card"><div class="stat-label">SOL Value</div><div class="stat-value">${fmtUsd(d.solUsdValue)}</div></div>
        <div class="stat-card"><div class="stat-label">SPL Token Accounts</div><div class="stat-value">${d.totalSplTokens}</div></div>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Token</th><th>Balance</th><th>Price (CG)</th><th>Value</th><th>Risk</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" class="muted">No SPL tokens found</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    out.innerHTML = `<div class="card"><span class="badge badge-danger">ERROR</span> ${esc(err.message)}</div>`;
  }
}

$('#runWalletBtn').addEventListener('click', runWalletAudit);

// Initial load
runAudit();
