import type { ModelPriceEntry, ModelPricing } from '../types';

// 這個檔案只能有型別匯入，測試會直接用 Node 載入

/**
 * 將美元 / 百萬 tokens 格式化成簡短字串（不含 $ 符號）。
 * 依量級保留適當小數位並去除尾零。
 */
export function formatUsdAmount(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '—';
  if (value === 0) return '0';
  const decimals = value < 0.1 ? 3 : value < 10 ? 3 : 2;
  return Number(value.toFixed(decimals)).toString();
}

export function formatUsdPerM(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '—';
  return `$${formatUsdAmount(value)}`;
}

export function isFreePricing(p: Pick<ModelPriceEntry, 'inputPerM' | 'outputPerM'>): boolean {
  return p.inputPerM === 0 && p.outputPerM === 0;
}

function formatRange(values: number[]): string {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return formatUsdPerM(min);
  return `$${formatUsdAmount(min)}–${formatUsdAmount(max)}`;
}

/** 規格比較表「價格」欄的簡短顯示文字（例如 $2 / $10 或 $2–8 / $10–40） */
export function formatPriceCell(p: ModelPricing | undefined): { input: string; output: string; free: boolean } | null {
  if (!p) return null;
  const entries = p.variants?.length ? p.variants : [p];
  if (entries.every(isFreePricing)) {
    return { input: '免費', output: '', free: true };
  }
  return {
    input: formatRange(entries.map((e) => e.inputPerM)),
    output: formatRange(entries.map((e) => e.outputPerM)),
    free: false,
  };
}

/** 滑過價格欄時顯示的說明文字 */
export function priceTooltip(p: ModelPricing): string {
  const entries = p.variants?.length ? p.variants : [p];
  const lines = entries.map((e) => {
    const base = isFreePricing(e)
      ? '免費'
      : `輸入 ${formatUsdPerM(e.inputPerM)} / 輸出 ${formatUsdPerM(e.outputPerM)}`;
    const cache =
      e.cacheReadPerM !== undefined && e.cacheReadPerM >= 0
        ? `（快取讀取 ${formatUsdPerM(e.cacheReadPerM)}）`
        : '';
    return `${e.sourceName}：${base}${cache}`;
  });
  return `${lines.join('\n')}\n單位：美元 / 百萬 tokens（來源：OpenRouter）`;
}
