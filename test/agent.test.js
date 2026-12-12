import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMintInput, scoreTokenRisk, PRESET_TOKENS } from '../src/agent/analyzer.js';

test('resolveMintInput resolves known tickers and passes raw mints through', () => {
  assert.equal(resolveMintInput('jup'), PRESET_TOKENS.JUP);
  assert.equal(resolveMintInput('BONK'), PRESET_TOKENS.BONK);
  const custom = '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs';
  assert.equal(resolveMintInput(custom), custom);
});

test('scoreTokenRisk flags active mint/freeze authority and thin liquidity', () => {
  const result = scoreTokenRisk({
    onchain: { totalReserveUsd: 4000, volume24hUsd: 1000, sourceUrl: 'https://example.com/cg' },
    market: { found: false, sourceUrl: 'https://example.com/mkt' },
    security: {
      isInitialized: true,
      mintAuthorityActive: true,
      mintAuthority: 'Auth111',
      freezeAuthorityActive: true,
      freezeAuthority: 'Freeze111',
      top10ConcentrationPct: 75,
      solscanUrl: 'https://solscan.io/token/test',
    },
  });

  assert.equal(result.rating, 'HIGH_RISK');
  assert.equal(result.score, 0);
  const codes = result.flags.map((f) => f.code);
  assert.ok(codes.includes('MINT_AUTHORITY_ACTIVE'));
  assert.ok(codes.includes('FREEZE_AUTHORITY_ACTIVE'));
  assert.ok(codes.includes('ULTRA_THIN_LIQUIDITY'));
  assert.ok(codes.includes('HIGH_HOLDER_CONCENTRATION'));
});

test('scoreTokenRisk rewards renounced authorities and deep liquidity', () => {
  const result = scoreTokenRisk({
    onchain: { totalReserveUsd: 5_000_000, volume24hUsd: 2_000_000, sourceUrl: 'https://example.com/cg' },
    market: { found: true, name: 'Jupiter', marketCapRank: 80, sourceUrl: 'https://example.com/mkt' },
    security: {
      isInitialized: true,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      top10ConcentrationPct: 22,
      solscanUrl: 'https://solscan.io/token/jup',
    },
  });

  assert.equal(result.rating, 'LOW_RISK');
  assert.equal(result.score, 100);
  assert.equal(result.flags.length, 0);
});
