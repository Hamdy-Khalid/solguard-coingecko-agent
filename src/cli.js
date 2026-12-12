#!/usr/bin/env node
/**
 * SolGuard CLI — Run grounded Solana token due-diligence or pool scouting from terminal.
 */

import { runTokenDueDiligence, verifyTradeSafety, runAutonomousPoolScout } from './agent/analyzer.js';

const [, , cmd = 'audit', arg = 'JUP', arg2 = '1'] = process.argv;

async function main() {
  if (cmd === 'audit') {
    const report = await runTokenDueDiligence(arg);
    console.log(report.memoMarkdown);
    console.log('\nCitations:', report.citations.map((c) => `${c.label}: ${c.url}`).join('\n'));
  } else if (cmd === 'guard') {
    const res = await verifyTradeSafety({ outputMintOrTicker: arg, amountSol: Number(arg2) || 1 });
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'scout') {
    const kind = arg === 'new' ? 'new_pools' : 'trending_pools';
    const res = await runAutonomousPoolScout(kind);
    console.log(`Screened ${res.totalScreened} ${kind} (${res.passedCount} passed, ${res.flaggedCount} flagged):`);
    for (const p of res.pools) {
      console.log(`- [${p.status}] ${p.name} | Reserve: $${Math.round(p.reserveUsd)} | Vol24h: $${Math.round(p.volume24hUsd)} | Flags: ${p.riskFlags.join(', ') || 'None'}`);
    }
  } else {
    console.log('Usage: node src/cli.js [audit <mint|ticker> | guard <mint|ticker> <amountSol> | scout <trending|new>]');
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
