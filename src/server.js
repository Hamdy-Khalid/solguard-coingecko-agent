import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runTokenDueDiligence,
  verifyTradeSafety,
  runAutonomousPoolScout,
} from './agent/analyzer.js';
import { auditWalletPortfolio } from './agent/wallet.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

// Load .env if present (zero dependencies)
const envPath = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  try {
    if (pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'solguard-coingecko-agent',
        coingeckoMode: process.env.COINGECKO_API_KEY ? process.env.COINGECKO_API_TIER || 'demo' : 'public',
        solanaRpc: process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
      });
    }

    if (pathname === '/api/audit') {
      const token = reqUrl.searchParams.get('token') || 'JUP';
      const report = await runTokenDueDiligence(token);
      return sendJson(res, 200, report);
    }

    if (pathname === '/api/guard') {
      const token = reqUrl.searchParams.get('token') || 'JUP';
      const amountSol = Number(reqUrl.searchParams.get('amountSol') || '1');
      const maxGapPct = Number(reqUrl.searchParams.get('maxGapPct') || '2.5');
      const result = await verifyTradeSafety({ outputMintOrTicker: token, amountSol, maxGapPct });
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/scout') {
      const kind = reqUrl.searchParams.get('kind') === 'new_pools' ? 'new_pools' : 'trending_pools';
      const result = await runAutonomousPoolScout(kind);
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/wallet') {
      const address = reqUrl.searchParams.get('address') || '';
      const result = await auditWalletPortfolio(address);
      return sendJson(res, 200, result);
    }

    // Static file serving
    const safePath = pathname === '/' ? '/index.html' : pathname;
    const filePath = path.join(PUBLIC_DIR, path.normalize(safePath));
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }

    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 400, { error: err.message || 'Request failed' });
  }
});

const PORT = Number(process.env.PORT || 3000);
server.listen(PORT, () => {
  console.log(`SolGuard AI Agent running at http://localhost:${PORT}`);
});
