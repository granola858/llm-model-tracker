import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPriceCell, formatUsdPerM, priceTooltip } from '../src/lib/pricing.ts';
import { buildPricingMap, hasPricingChanged, summarizePricingDiff, toPerMillion } from '../scripts/lib/pricing.mjs';

test('toPerMillion converts token prices cleanly and rejects invalid values', () => {
  assert.equal(toPerMillion('0.000002'), 2);
  assert.equal(toPerMillion('0.000000084'), 0.084);
  assert.equal(toPerMillion('0'), 0);
  assert.equal(toPerMillion('-1'), null);
  assert.equal(toPerMillion(''), null);
  assert.equal(toPerMillion(undefined), null);
});

test('formatUsdPerM and formatPriceCell handle single, free, and multi-variant models', () => {
  assert.equal(formatUsdPerM(2), '$2');
  assert.equal(formatUsdPerM(0.084), '$0.084');
  assert.equal(formatUsdPerM(1.475), '$1.475');

  assert.equal(formatPriceCell(undefined), null);
  assert.deepEqual(
    formatPriceCell({ sourceId: 'x/free', sourceName: 'Free', inputPerM: 0, outputPerM: 0 }),
    { input: '免費', output: '', free: true },
  );
  assert.deepEqual(
    formatPriceCell({ sourceId: 'openai/gpt-6.2-astra', sourceName: 'GPT-6.2 Astra', inputPerM: 8, outputPerM: 40 }),
    { input: '$8', output: '$40', free: false },
  );
  const multi = {
    sourceId: 'openai/gpt-6.2-astra',
    sourceName: 'GPT-6.2 Astra',
    inputPerM: 8,
    outputPerM: 40,
    variants: [
      { sourceId: 'openai/gpt-6.2-astra', sourceName: 'GPT-6.2 Astra', inputPerM: 8, outputPerM: 40, cacheReadPerM: 0.4 },
      { sourceId: 'openai/gpt-6.2-sol', sourceName: 'GPT-6.2 Sol', inputPerM: 2, outputPerM: 10 },
    ],
  };
  assert.deepEqual(formatPriceCell(multi), { input: '$2–8', output: '$10–40', free: false });
  assert.match(priceTooltip(multi), /GPT-6\.2 Astra：輸入 \$8 \/ 輸出 \$40（快取讀取 \$0\.4）/);
  assert.match(priceTooltip(multi), /GPT-6\.2 Sol：輸入 \$2 \/ 輸出 \$10/);
});

test('buildPricingMap matches manual multi-variant entries and exact slugs', () => {
  const models = [
    { id: 'openai-gpt-6-2', name: 'GPT-6.2 (Astra / Sol)', provider: 'OpenAI' },
    { id: 'anthropic-claude-opus-5-5', name: 'Claude Opus 5.5', provider: 'Anthropic' },
    { id: 'google-gemini-3-1-pro', name: 'Gemini 3.1 Pro', provider: 'Google' },
    { id: 'meta-muse-spark', name: 'Meta Muse Spark', provider: 'Meta' },
  ];
  const apiModels = [
    { id: 'openai/gpt-6.2-astra', name: 'OpenAI: GPT-6.2 Astra', pricing: { prompt: '0.000008', completion: '0.00004' } },
    { id: 'openai/gpt-6.2-sol', name: 'OpenAI: GPT-6.2 Sol', pricing: { prompt: '0.000002', completion: '0.00001' } },
    { id: 'anthropic/claude-opus-5.5', name: 'Anthropic: Claude Opus 5.5', pricing: { prompt: '0.000004', completion: '0.00002' } },
    { id: 'anthropic/claude-opus-5.5:thinking', name: 'Anthropic: Claude Opus 5.5 (thinking)', pricing: { prompt: '0.00009', completion: '0.00009' } },
    { id: 'google/gemini-3.1-pro-preview', name: 'Google: Gemini 3.1 Pro Preview', pricing: { prompt: '0.000002', completion: '0.000012' } },
  ];

  const { prices, matchedCount } = buildPricingMap(models, apiModels);
  assert.equal(matchedCount, 3);
  assert.equal(prices['openai-gpt-6-2'].variants?.length, 2);
  assert.equal(prices['anthropic-claude-opus-5-5'].inputPerM, 4);
  assert.equal(prices['google-gemini-3-1-pro'].outputPerM, 12);
  assert.equal(prices['meta-muse-spark'], undefined);
});

test('hasPricingChanged ignores lastUpdated and summarizePricingDiff reports changes', () => {
  const prevPrices = { a: { sourceId: 'o/a', sourceName: 'A', inputPerM: 2, outputPerM: 10 } };
  const nextSame = { a: { sourceId: 'o/a', sourceName: 'A', inputPerM: 2, outputPerM: 10 } };
  const nextChanged = {
    a: { sourceId: 'o/a', sourceName: 'A', inputPerM: 1.5, outputPerM: 8 },
    b: { sourceId: 'o/b', sourceName: 'B', inputPerM: 0.5, outputPerM: 2 },
  };

  assert.equal(hasPricingChanged({ lastUpdated: '2026-01-01', prices: prevPrices }, nextSame), false);
  assert.equal(hasPricingChanged({ lastUpdated: '2026-01-01', prices: prevPrices }, nextChanged), true);

  const diff = summarizePricingDiff(prevPrices, nextChanged);
  assert.equal(diff.added.length, 1);
  assert.equal(diff.changed.length, 1);
  assert.equal(diff.removed.length, 0);
});
