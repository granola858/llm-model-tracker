/**
 * scripts/lib/pricing.mjs
 * OpenRouter 價格對應與資料正規化邏輯（無外部依賴，可直接被 fetch-pricing.mjs 與單元測試載入）。
 */

export const OPENROUTER_PREFIX = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  'meta-llama': 'Meta',
  'x-ai': 'xAI',
  mistralai: 'Mistral',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
};

/**
 * 明確的別名對照：處理 models.json 一筆涵蓋多個子版本，或 slug 命名差異較大的模型。
 * 陣列第一個元素會當成該模型的代表價格（排序與單值參考用），其餘也會一併寫入 variants。
 */
export const MANUAL_OPENROUTER_MAP = {
  // OpenAI
  'openai-gpt-4-1': ['openai/gpt-4.1', 'openai/gpt-4.1-mini', 'openai/gpt-4.1-nano'],
  'openai-gpt-oss': ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
  'openai-gpt-5-6': ['openai/gpt-5.6-sol', 'openai/gpt-5.6-terra', 'openai/gpt-5.6-luna'],
  'openai-gpt-6-sol': ['openai/gpt-6-sol', 'openai/gpt-6-luna'],
  'openai-gpt-6-2': ['openai/gpt-6.2-astra', 'openai/gpt-6.2-sol'],

  // Anthropic
  'anthropic-claude-fable-5': ['anthropic/claude-fable-5', 'anthropic/claude-mythos-5'],
  'anthropic-claude-fable-5-1': ['anthropic/claude-fable-5.1', 'anthropic/claude-mythos-5.1'],

  // Google
  'google-gemma-2': ['google/gemma-2-27b-it'],
  'google-gemma-3': ['google/gemma-3-4b-it', 'google/gemma-3-12b-it', 'google/gemma-3-27b-it'],
  'google-gemma-4': ['google/gemma-4-26b-a4b-it', 'google/gemma-4-31b-it'],
  'google-gemini-3-6-flash': ['google/gemini-3.6-flash', 'google/gemini-3.5-flash-lite'],

  // Meta
  'meta-llama-3-1': ['meta-llama/llama-3.1-70b-instruct', 'meta-llama/llama-3.1-8b-instruct'],
  'meta-llama-3-2': ['meta-llama/llama-3.2-3b-instruct'],
  'meta-llama-3-3': ['meta-llama/llama-3.3-70b-instruct'],
  'meta-llama-4': ['meta-llama/llama-4-maverick', 'meta-llama/llama-4-scout'],

  // Mistral
  'mistral-small-3': ['mistralai/mistral-small-24b-instruct-2501'],
  'mistral-small-3-1': ['mistralai/mistral-small-3.1-24b-instruct'],
  'mistral-small-3-2': ['mistralai/mistral-small-3.2-24b-instruct'],
  'mistral-small-4': ['mistralai/mistral-small-2603'],
  'mistral-large-3': ['mistralai/mistral-large-2512'],
  'mistral-large-4': ['mistralai/mistral-large-4-0'],
  'mistral-pixtral-large': ['mistralai/pixtral-large-2502'],

  // DeepSeek
  'deepseek-v3': ['deepseek/deepseek-chat'],
  'deepseek-v4': ['deepseek/deepseek-v4-pro', 'deepseek/deepseek-v4-flash'],

  // Qwen
  'qwen-2-5': ['qwen/qwen-2.5-72b-instruct'],
  'qwen-2-5-vl': ['qwen/qwen2.5-vl-72b-instruct'],
  'qwen-3': ['qwen/qwen3-235b-a22b-2507', 'qwen/qwen3-32b'],
  'qwen-3-next': ['qwen/qwen3-next-80b-a3b-instruct'],
  'qwen-3-vl': ['qwen/qwen3-vl-235b-a22b-instruct', 'qwen/qwen3-vl-30b-a3b-instruct', 'qwen/qwen3-vl-8b-instruct'],
  'qwen-3-5': ['qwen/qwen3.5-397b-a17b'],
  'qwen-3-5-medium': ['qwen/qwen3.5-122b-a10b', 'qwen/qwen3.5-35b-a3b', 'qwen/qwen3.5-27b'],
  'qwen-3-5-small': ['qwen/qwen3.5-9b'],
  'qwen-3-8-flash': ['qwen/qwen3.8-flash'],
  'qwen-3-8-max': ['qwen/qwen3.8-max-0902'],
};

export function normalizeName(s = '') {
  return String(s)
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/** 轉成美元 / 百萬 tokens，最多保留 4 位小數消除浮點誤差 */
export function toPerMillion(rawPrice) {
  if (rawPrice === undefined || rawPrice === null || rawPrice === '') return null;
  const num = Number(rawPrice);
  if (!Number.isFinite(num) || num < 0) return null;
  return Number((num * 1_000_000).toFixed(4));
}

/** 將 OpenRouter /api/v1/models 的 data 整理成索引結構 */
export function indexOpenRouterPricing(apiModels) {
  const byId = new Map();
  const byProvider = new Map();

  for (const m of apiModels ?? []) {
    const rawId = String(m.id ?? '');
    const [prefix, rest] = rawId.split('/');
    const provider = OPENROUTER_PREFIX[prefix];
    if (!provider || !rest || rest.includes(':')) continue;

    const inputPerM = toPerMillion(m.pricing?.prompt);
    const outputPerM = toPerMillion(m.pricing?.completion);
    if (inputPerM === null || outputPerM === null) continue;

    const cacheReadPerM = toPerMillion(m.pricing?.input_cache_read);
    const sourceName = String(m.name ?? rest).replace(/^[^:]+:\s*/, '').trim();

    const entry = {
      sourceId: rawId,
      sourceName,
      inputPerM,
      outputPerM,
      ...(cacheReadPerM !== null ? { cacheReadPerM } : {}),
    };

    byId.set(rawId, entry);
    if (!byProvider.has(provider)) byProvider.set(provider, []);
    byProvider.get(provider).push({
      ...entry,
      normName: normalizeName(sourceName),
      normSlug: normalizeName(rest),
      normSlugNoPreview: normalizeName(rest.replace(/-preview$/i, '')),
    });
  }

  return { byId, byProvider };
}

function buildPricingRecord(entries) {
  const primary = entries[0];
  if (entries.length === 1) return { ...primary };
  return {
    ...primary,
    variants: entries,
  };
}

/** 替單一模型清單產生 { prices, matchedCount } */
export function buildPricingMap(models, apiModels) {
  const { byId, byProvider } = indexOpenRouterPricing(apiModels);
  const prices = {};

  for (const m of models) {
    const manualIds = MANUAL_OPENROUTER_MAP[m.id];
    if (manualIds?.length) {
      const entries = manualIds.map((id) => byId.get(id)).filter(Boolean);
      if (entries.length > 0) {
        prices[m.id] = buildPricingRecord(entries);
        continue;
      }
    }

    const list = byProvider.get(m.provider) ?? [];
    const targets = new Set([
      normalizeName(m.name),
      normalizeName(m.id.replace(/^[a-z]+-/, '')),
    ]);
    const hit = list.find(
      (o) => targets.has(o.normName) || targets.has(o.normSlug) || targets.has(o.normSlugNoPreview),
    );
    if (hit) {
      const { normName: _n, normSlug: _s, normSlugNoPreview: _p, ...entry } = hit;
      prices[m.id] = buildPricingRecord([entry]);
    }
  }

  // 依 key 排序，讓每次產生的 JSON diff 穩定最小化
  const sortedPrices = Object.fromEntries(
    Object.keys(prices)
      .sort()
      .map((k) => [k, prices[k]]),
  );

  return {
    prices: sortedPrices,
    matchedCount: Object.keys(sortedPrices).length,
  };
}

/** 忽略 lastUpdated，只比較價格內容是否實質變動 */
export function hasPricingChanged(prevPayload, nextPrices) {
  if (!prevPayload || typeof prevPayload !== 'object' || !prevPayload.prices) return true;
  return JSON.stringify(prevPayload.prices) !== JSON.stringify(nextPrices);
}

/** 找出價格有變更、新增或移除的模型，供 GitHub Actions 日誌輸出 */
export function summarizePricingDiff(prevPrices = {}, nextPrices = {}) {
  const added = [];
  const removed = [];
  const changed = [];

  for (const [id, next] of Object.entries(nextPrices)) {
    const prev = prevPrices[id];
    if (!prev) {
      added.push(`${id} ($${next.inputPerM} / $${next.outputPerM})`);
    } else if (JSON.stringify(prev) !== JSON.stringify(next)) {
      changed.push(
        `${id}: $${prev.inputPerM}/$${prev.outputPerM} → $${next.inputPerM}/$${next.outputPerM}`,
      );
    }
  }
  for (const id of Object.keys(prevPrices)) {
    if (!nextPrices[id]) removed.push(id);
  }

  return { added, removed, changed };
}
