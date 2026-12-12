#!/usr/bin/env node
/**
 * SolGuard MCP Server (Model Context Protocol over stdio)
 * Exposes Solana + CoinGecko grounded due-diligence and trade-safety tools to AI agents.
 */

import readline from 'node:readline';
import {
  runTokenDueDiligence,
  verifyTradeSafety,
  runAutonomousPoolScout,
} from './agent/analyzer.js';

const TOOLS = [
  {
    name: 'solana_token_due_diligence',
    description:
      'Run grounded due-diligence on any Solana SPL token using CoinGecko Onchain/Market API and Solana Mainnet RPC (mint/freeze authority, top-10 holders, DEX liquidity, and cited risk memo).',
    inputSchema: {
      type: 'object',
      properties: {
        token: {
          type: 'string',
          description: 'Solana token mint address or known ticker (JUP, BONK, WIF, PYTH, RAY).',
        },
      },
      required: ['token'],
    },
  },
  {
    name: 'solana_trade_price_guard',
    description:
      'Compare a live Jupiter DEX swap quote against CoinGecko reference price to detect slippage/execution price gaps and block unsafe agent trades.',
    inputSchema: {
      type: 'object',
      properties: {
        outputToken: { type: 'string', description: 'Target Solana token mint or ticker.' },
        amountSol: { type: 'number', description: 'Trade size in SOL (default 1).' },
        maxGapPct: { type: 'number', description: 'Max allowed price gap % vs CoinGecko (default 2.5).' },
      },
      required: ['outputToken'],
    },
  },
  {
    name: 'solana_scout_pools',
    description:
      'Screen trending or newly created Solana DEX pools from CoinGecko Onchain API for thin liquidity, low volume, or zero-sell honeypot risk.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['trending_pools', 'new_pools'],
          description: 'Pool feed to screen.',
        },
      },
    },
  },
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }

  const { id, method, params } = req;

  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'solguard-coingecko-mcp', version: '1.0.0' },
      },
    });
  }

  if (method === 'notifications/initialized') {
    return;
  }

  if (method === 'tools/list') {
    return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    const args = params?.arguments || {};
    try {
      let data;
      if (toolName === 'solana_token_due_diligence') {
        data = await runTokenDueDiligence(args.token);
      } else if (toolName === 'solana_trade_price_guard') {
        data = await verifyTradeSafety({
          outputMintOrTicker: args.outputToken,
          amountSol: args.amountSol ?? 1,
          maxGapPct: args.maxGapPct ?? 2.5,
        });
      } else if (toolName === 'solana_scout_pools') {
        data = await runAutonomousPoolScout(args.kind || 'trending_pools');
      } else {
        throw new Error(`Unknown tool: ${toolName}`);
      }

      return send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] },
      });
    } catch (err) {
      return send({
        jsonrpc: '2.0',
        id,
        result: { isError: true, content: [{ type: 'text', text: err.message }] },
      });
    }
  }

  if (id !== undefined) {
    send({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
});
