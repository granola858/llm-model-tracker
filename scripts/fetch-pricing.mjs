#!/usr/bin/env node
/**
 * scripts/fetch-pricing.mjs
 * 從 OpenRouter 公開 API（不需金鑰）抓取各模型的即時 API 定價，寫入 public/data/pricing.json。
 * 只用原生 fetch、不裝套件，所以能在有 push 權限的 GitHub Actions job 裡執行。
 *
 * 只有在價格內容（prices）實質有變動時才會寫檔，避免每日排程產生空的 commit。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPricingMap, hasPricingChanged, summarizePricingDiff } from './lib/pricing.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS_PATH = path.resolve(here, '../src/data/models.json');
const OUTPUT_PATH = path.resolve(here, '../public/data/pricing.json');
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models';
const TIMEOUT_MS = 20_000;

async function readPrevious() {
  try {
    return JSON.parse(await fs.readFile(OUTPUT_PATH, 'utf-8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function fetchOpenRouterModels() {
  const res = await fetch(OPENROUTER_URL, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      'User-Agent': 'LLM-Model-Tracker-GitHub-Action/1.0 (+https://github.com)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error(`OpenRouter API HTTP ${res.status}`);
  const json = await res.json();
  if (!Array.isArray(json?.data) || json.data.length === 0) {
    throw new Error('OpenRouter API 回傳空資料');
  }
  return json.data;
}

async function setActionOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) {
    await fs.appendFile(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  }
}

async function main() {
  const models = JSON.parse(await fs.readFile(MODELS_PATH, 'utf-8'));
  if (!Array.isArray(models)) throw new Error('讀不到 src/data/models.json');

  const previous = await readPrevious();
  let apiModels;
  try {
    apiModels = await fetchOpenRouterModels();
  } catch (err) {
    if (previous) {
      console.warn(`⚠️ 無法讀取 OpenRouter 定價（${err.message}），保留既有 pricing.json。`);
      await setActionOutput('changed', 'false');
      return;
    }
    throw err;
  }

  const { prices, matchedCount } = buildPricingMap(models, apiModels);
  if (matchedCount === 0) {
    console.warn('⚠️ 比對到 0 筆模型定價，疑似 API 格式變動，保留既有 pricing.json。');
    await setActionOutput('changed', 'false');
    return;
  }

  // 安全防護：若原本有數十筆但本次驟降超過一半，避免 API 異常時清空資料
  if (previous?.matchedCount && matchedCount < previous.matchedCount * 0.5) {
    console.warn(
      `⚠️ 比對筆數驟降（${previous.matchedCount} → ${matchedCount}），保留既有 pricing.json。`,
    );
    await setActionOutput('changed', 'false');
    return;
  }

  if (!hasPricingChanged(previous, prices)) {
    console.log(`✅ 定價無變動（已比對 ${matchedCount} / ${models.length} 筆模型）。`);
    await setActionOutput('changed', 'false');
    return;
  }

  const diff = summarizePricingDiff(previous?.prices, prices);
  const payload = {
    lastUpdated: new Date().toISOString(),
    source: 'OpenRouter',
    currency: 'USD',
    unit: 'per_1m_tokens',
    matchedCount,
    totalModels: models.length,
    prices,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
  await setActionOutput('changed', 'true');

  console.log(`✅ 已更新 ${matchedCount} / ${models.length} 筆模型定價至 ${OUTPUT_PATH}`);
  if (diff.added.length) console.log(`   新增 ${diff.added.length} 筆：${diff.added.slice(0, 10).join('、')}`);
  if (diff.changed.length) console.log(`   調價 ${diff.changed.length} 筆：${diff.changed.slice(0, 10).join('、')}`);
  if (diff.removed.length) console.log(`   移除 ${diff.removed.length} 筆：${diff.removed.slice(0, 10).join('、')}`);
}

main().catch((err) => {
  console.error(`❌ ${err.stack ?? err}`);
  process.exit(1);
});
