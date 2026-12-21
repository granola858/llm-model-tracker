import React, { useEffect, useId, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import { AIModel, ModelPricing, PricingPayload } from '../types';
import { PROVIDERS } from '../data/modelsData';
import { categoryLabel, LICENSE_LABEL, MODALITY_LABEL, newsTime, paramsDisclosed, toTime } from '../lib/format';
import { formatPriceCell, formatUsdPerM, isFreePricing, priceTooltip } from '../lib/pricing';
import { ContextValue, ModelShape, ParamsValue, ProviderDot } from './marks';

type SortKey = 'releaseDate' | 'name' | 'provider' | 'params' | 'context' | 'price' | 'license';
type License = 'ALL' | AIModel['license'];

const paramScore = (m: AIModel) => {
  if (!paramsDisclosed(m)) return -1;
  const nums = [...m.parameters.matchAll(/([\d.]+)\s*([TB])/g)].map((x) => Number(x[1]) * (x[2] === 'T' ? 1000 : 1));
  return nums.length ? Math.max(...nums) : -1;
};

const COLUMNS: { key: SortKey | null; label: string; className?: string }[] = [
  { key: 'name', label: '模型' },
  { key: 'provider', label: '廠商' },
  { key: 'releaseDate', label: '發佈日' },
  { key: 'params', label: '參數' },
  { key: 'context', label: '上下文' },
  { key: 'price', label: '價格 ($/1M)' },
  { key: 'license', label: '授權' },
  { key: null, label: '類別' },
  { key: null, label: '模態' },
];

export const CompareView: React.FC<{ models: AIModel[]; years: string[] }> = ({ models, years }) => {
  const [sortKey, setSortKey] = useState<SortKey>('releaseDate');
  const [asc, setAsc] = useState(false);
  const [license, setLicense] = useState<License>('ALL');
  const [onlyReasoning, setOnlyReasoning] = useState(false);
  const [year, setYear] = useState('ALL');
  const [open, setOpen] = useState<string | null>(null);
  const [pricingPayload, setPricingPayload] = useState<PricingPayload | null>(null);
  const licenseId = useId();
  const yearId = useId();
  const reasoningId = useId();

  useEffect(() => {
    const abort = new AbortController();
    fetch(`./data/pricing.json?t=${Date.now()}`, { signal: abort.signal })
      .then((res) => (res.ok ? (res.json() as Promise<PricingPayload>) : null))
      .then((payload) => {
        if (!abort.signal.aborted && payload?.prices) setPricingPayload(payload);
      })
      .catch(() => {
        // 價格屬附加資訊，讀不到時表格仍可正常顯示
      });
    return () => {
      abort.abort();
    };
  }, []);

  const prices = pricingPayload?.prices;

  const rows = useMemo(() => {
    const list = models.filter(
      (m) =>
        (license === 'ALL' || m.license === license) &&
        (!onlyReasoning || m.isReasoning) &&
        (year === 'ALL' || m.releaseDate.startsWith(year))
    );
    if (sortKey === 'price') {
      return list.toSorted((a, b) => {
        const pa = prices?.[a.id];
        const pb = prices?.[b.id];
        // 無價格的模型無論升冪或降冪一律排在最後
        if (!pa && !pb) return toTime(b.releaseDate) - toTime(a.releaseDate);
        if (!pa) return 1;
        if (!pb) return -1;
        const c = pa.inputPerM - pb.inputPerM || pa.outputPerM - pb.outputPerM;
        return asc ? c : -c;
      });
    }
    const val = (m: AIModel): number | string => {
      switch (sortKey) {
        case 'releaseDate':
          return toTime(m.releaseDate);
        case 'params':
          return paramScore(m);
        case 'context':
          return m.contextTokens;
        case 'provider':
          return m.provider;
        case 'license':
          return m.license;
        default:
          return m.name.toLowerCase();
      }
    };
    return list.toSorted((a, b) => {
      const va = val(a);
      const vb = val(b);
      const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
      return asc ? c : -c;
    });
  }, [models, prices, license, onlyReasoning, year, sortKey, asc]);

  const sortBy = (k: SortKey) => {
    if (k === sortKey) setAsc((v) => !v);
    else {
      setSortKey(k);
      setAsc(k === 'name' || k === 'provider' || k === 'price');
    }
  };

  const renderPrice = (p: ModelPricing | undefined) => {
    const cell = formatPriceCell(p);
    if (!cell) {
      return (
        <span className="text-muted" title="OpenRouter 目前無此模型定價">
          —
        </span>
      );
    }
    if (cell.free) {
      return (
        <span className="text-almanac-ink" title={priceTooltip(p!)}>
          {cell.input}
        </span>
      );
    }
    return (
      <span className="tabular-nums text-paper-dim" title={priceTooltip(p!)}>
        <span className="text-paper">{cell.input}</span>
        <span className="mx-1 text-muted">/</span>
        {cell.output}
      </span>
    );
  };

  const selectCls = 'rounded-sm border border-rule bg-ink-raised px-2 py-1.5 text-sm text-paper';

  return (
    <section aria-label="規格比較" className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-rule-soft px-5 py-3 text-sm">
        <div className="flex items-center gap-2 text-muted">
          <label htmlFor={licenseId}>授權</label>
          <select id={licenseId} value={license} onChange={(e) => setLicense(e.target.value as License)} className={selectCls}>
            <option value="ALL">全部</option>
            <option value="Proprietary">閉源</option>
            <option value="Open-Weights">開放權重</option>
          </select>
        </div>
        <div className="flex items-center gap-2 text-muted">
          <label htmlFor={yearId}>年份</label>
          <select id={yearId} value={year} onChange={(e) => setYear(e.target.value)} className={selectCls}>
            <option value="ALL">全部</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 text-paper-dim">
          <input
            id={reasoningId}
            type="checkbox"
            checked={onlyReasoning}
            onChange={(e) => setOnlyReasoning(e.target.checked)}
            className="h-4 w-4 accent-paper"
          />
          <label htmlFor={reasoningId}>只看推理模型</label>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
          {pricingPayload?.lastUpdated && (
            <span className="text-2xs whitespace-nowrap tabular-nums">
              輸入/輸出定價來源 {pricingPayload.source}・更新於 {newsTime(pricingPayload.lastUpdated)}
            </span>
          )}
          <span className="tabular-nums">{rows.length} 款</span>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">AI 模型規格比較表</caption>
          <thead className="sticky top-0 z-10 bg-ink-raised">
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.label}
                  scope="col"
                  aria-sort={c.key === sortKey ? (asc ? 'ascending' : 'descending') : undefined}
                  className="border-b border-rule px-2.5 py-2.5 text-left text-2xs font-medium whitespace-nowrap text-muted xl:px-3.5"
                >
                  {c.key ? (
                    <button
                      type="button"
                      onClick={() => sortBy(c.key!)}
                      className={`inline-flex items-center gap-1 hover:text-paper ${c.key === sortKey ? 'text-paper' : ''}`}
                    >
                      {c.label}
                      {c.key === sortKey &&
                        (asc ? <ArrowUp aria-hidden className="h-3 w-3" /> : <ArrowDown aria-hidden className="h-3 w-3" />)}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const meta = PROVIDERS[m.provider];
              const expanded = open === m.id;
              const price = prices?.[m.id];
              const priceEntries = price ? (price.variants?.length ? price.variants : [price]) : [];
              return (
                <React.Fragment key={m.id}>
                  <tr className={`border-b border-rule-soft ${expanded ? 'bg-ink-raised' : 'hover:bg-ink-raised/60'}`}>
                    <td className="px-2.5 py-2.5 xl:px-3.5">
                      <button
                        type="button"
                        onClick={() => setOpen(expanded ? null : m.id)}
                        aria-expanded={expanded}
                        className="flex items-center gap-2 text-left font-medium xl:gap-2.5"
                      >
                        <ChevronRight aria-hidden className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${expanded ? 'rotate-90' : ''}`} />
                        <ModelShape model={m} size={9} />
                        <span className={m.isFlagship ? 'flagship' : undefined}>{m.name}</span>
                      </button>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-paper-dim xl:px-3.5">
                      <span className="inline-flex items-center gap-1.5 xl:gap-2">
                        <ProviderDot color={meta.color} />
                        {meta.name}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums text-paper-dim xl:px-3.5">{m.releaseDate}</td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap xl:px-3.5">
                      <ParamsValue model={m} />
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap xl:px-3.5">
                      <ContextValue model={m} />
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap xl:px-3.5">{renderPrice(price)}</td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-paper-dim xl:px-3.5">{LICENSE_LABEL[m.license]}</td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-paper-dim xl:px-3.5">{categoryLabel(m)}</td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-paper-dim xl:px-3.5">
                      {m.modalities.map((x) => MODALITY_LABEL[x] ?? x).join('・')}
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-b border-rule-soft bg-ink-raised">
                      <td colSpan={COLUMNS.length} className="px-4 pt-0 pb-4 pl-12">
                        <p className="max-w-[75ch] leading-relaxed text-paper-dim">{m.highlights}</p>
                        {priceEntries.length > 0 && (
                          <div className="mt-2.5 flex flex-col gap-1 text-xs text-muted">
                            <span className="font-medium text-paper-dim">API 定價（美元 / 百萬 tokens，來源 OpenRouter）</span>
                            <ul className="flex flex-col gap-0.5 tabular-nums">
                              {priceEntries.map((entry) => (
                                <li key={entry.sourceId}>
                                  <span className="text-paper">{entry.sourceName}</span>
                                  {'：'}
                                  {isFreePricing(entry) ? (
                                    <span className="text-almanac-ink">免費</span>
                                  ) : (
                                    <>
                                      輸入 {formatUsdPerM(entry.inputPerM)} / 輸出 {formatUsdPerM(entry.outputPerM)}
                                      {entry.cacheReadPerM !== undefined && entry.cacheReadPerM >= 0 && (
                                        <>（快取讀取 {formatUsdPerM(entry.cacheReadPerM)}）</>
                                      )}
                                    </>
                                  )}
                                  <span className="ml-2 text-2xs text-muted">({entry.sourceId})</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <a
                          href={m.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-block text-paper underline"
                        >
                          官方頁面
                        </a>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-5 py-10 text-sm text-muted">沒有符合條件的模型，試著放寬授權、年份或推理條件。</p>}
      </div>
    </section>
  );
};
