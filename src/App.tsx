import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Search, Sparkles } from 'lucide-react';
import { ProviderId } from './types';
import { INITIAL_MODELS, PROVIDERS } from './data/modelsData';
import {
  ALL_PROVIDERS,
  TabId,
  applyFlagshipPref,
  matchesQuery,
  readFlagshipPref,
  readNewsOpenPref,
  readUrlState,
  readVisitBaseline,
  toTime,
  writeNewsOpenPref,
  writeProvidersPref,
  writeUrlState,
} from './lib/format';
import { TimelineView } from './components/TimelineView';
import { TodaySheet } from './components/TodaySheet';
import { NewsColumn } from './components/NewsColumn';
import { CompareView } from './components/CompareView';
import { StatsView } from './components/StatsView';
import { PullRequestLink } from './components/PullRequestLink';
import { ProviderDot } from './components/marks';

const TABS: { id: TabId; label: string }[] = [
  { id: 'timeline', label: '時間軸' },
  { id: 'compare', label: '規格比較' },
  { id: 'stats', label: '統計' },
];

// 狀態停下來多久才寫進網址。Safari 30 秒內超過 100 次 replaceState 會丟例外，500 ms 最多 60 次
const URL_SYNC_DELAY = 500;

export const App: React.FC = () => {
  const initial = useMemo(readUrlState, []);
  const now = useMemo(() => new Date(), []);
  const baseline = useMemo(() => readVisitBaseline(now.getTime()), [now]);

  const [tab, setTab] = useState<TabId>(initial.tab);
  const [providers, setProviders] = useState<ProviderId[]>(initial.providers);
  const [query, setQuery] = useState(initial.q);
  const [year, setYear] = useState(initial.year);
  const [activeId, setActiveId] = useState(initial.model);
  const [showFlagship, setShowFlagship] = useState(readFlagshipPref);
  const [newsOpen, setNewsOpen] = useState(readNewsOpenPref);
  // 在繪製前套上，避免先閃一下燙金再消失
  useLayoutEffect(() => applyFlagshipPref(showFlagship), [showFlagship]);
  const toggleNews = useCallback(() => {
    setNewsOpen((prev) => {
      const next = !prev;
      writeNewsOpenPref(next);
      return next;
    });
  }, []);
  const searchRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // 切換檢視分頁時同步更新文件標題（WCAG 2.4.2）
  useEffect(() => {
    const label = TABS.find((t) => t.id === tab)?.label;
    document.title = tab === 'timeline' || !label ? 'AI 模型演進追蹤器' : `${label}｜AI 模型演進追蹤器`;
  }, [tab]);

  const onTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    setTab(TABS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const filtered = useMemo(
    () =>
      INITIAL_MODELS.filter((m) => providers.includes(m.provider) && matchesQuery(m, query)).sort(
        (a, b) => toTime(a.releaseDate) - toTime(b.releaseDate)
      ),
    [providers, query]
  );
  const newestFirst = useMemo(() => filtered.toReversed(), [filtered]);
  const years = useMemo(
    () => Array.from({ length: now.getFullYear() - 2019 }, (_, i) => String(2020 + i)),
    [now]
  );
  const freshCount = filtered.filter((m) => toTime(m.releaseDate) > baseline.since).length;

  // 選中的模型被篩掉時，改指向篩選後最新的一筆
  const effectiveActive = filtered.some((m) => m.id === activeId) ? activeId : newestFirst[0]?.id ?? '';

  // hover 掃過時間軸、連續輸入搜尋都會一直改狀態，等停下來才同步網址
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        writeUrlState({
          tab,
          providers,
          q: query,
          year,
          model: effectiveActive === newestFirst[0]?.id ? '' : effectiveActive,
        }),
      URL_SYNC_DELAY
    );
    return () => window.clearTimeout(timer);
  }, [tab, providers, query, year, effectiveActive, newestFirst]);

  // 「/」聚焦搜尋
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleProvider = (p: ProviderId) =>
    setProviders((prev) => {
      const next = prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p];
      const ordered = ALL_PROVIDERS.filter((x) => next.includes(x));
      writeProvidersPref(ordered);
      return ordered;
    });
  const allOn = providers.length === ALL_PROVIDERS.length;

  // 保持同一個函式，TodaySheet 與 PullRequestLink 才不會跟著 hover 重繪
  const pickModel = useCallback((id: string) => {
    const m = INITIAL_MODELS.find((x) => x.id === id);
    if (m) {
      setProviders((prev) => {
        if (prev.includes(m.provider)) return prev;
        const next = ALL_PROVIDERS.filter((x) => x === m.provider || prev.includes(x));
        writeProvidersPref(next);
        return next;
      });
      setYear((y) => (y !== 'ALL' && !m.releaseDate.startsWith(y) ? 'ALL' : y));
    }
    setActiveId(id);
    setTab('timeline');
  }, []);

  return (
    <div className="relative flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <a href="#main-content" className="skip-link">
        跳至主內容
      </a>
      <header className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-rule px-5 py-3 lg:px-6">
        <h1 className="text-lg font-black tracking-wide">AI 模型演進追蹤器</h1>
        <div role="tablist" aria-label="檢視" className="flex gap-1">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={`rounded-sm px-3.5 py-1.5 text-sm font-medium ${
                tab === t.id ? 'bg-paper text-ink' : 'text-paper-dim hover:bg-ink-raised hover:text-paper'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex w-full items-center gap-3 sm:ml-auto sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <label htmlFor="search" className="sr-only">
              搜尋模型
            </label>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="search"
              ref={searchRef}
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
              placeholder="搜尋模型、參數、關鍵字"
              className="w-full rounded-sm border border-rule bg-ink-raised py-2 pr-9 pl-9 text-sm text-paper focus:border-paper-dim"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm border border-rule px-1.5 text-2xs text-muted">
              /
            </kbd>
          </div>
          <PullRequestLink onPick={pickModel} />
        </div>
      </header>

      <div className="flex items-center gap-2 overflow-x-auto border-b border-rule-soft px-5 py-2.5 lg:px-6">
        <span className="sr-only">廠商篩選</span>
        <button
          type="button"
          onClick={() => {
            const next = allOn ? [] : ALL_PROVIDERS;
            writeProvidersPref(next);
            setProviders(next);
          }}
          className="shrink-0 rounded-sm border border-rule px-3 py-1 text-sm text-paper-dim hover:text-paper"
        >
          {allOn ? '全部取消' : '全部'}
        </button>
        {ALL_PROVIDERS.map((p) => {
          const on = providers.includes(p);
          return (
            <button
              key={p}
              type="button"
              aria-pressed={on}
              onClick={() => toggleProvider(p)}
              className={`flex shrink-0 items-center gap-2 rounded-sm border px-3 py-1 text-sm ${
                on ? 'border-paper-dim text-paper' : 'border-rule-soft text-muted line-through decoration-muted hover:text-paper-dim'
              }`}
            >
              <ProviderDot color={on ? PROVIDERS[p].color : '#5e554b'} />
              {PROVIDERS[p].name}
            </button>
          );
        })}
        <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-rule" />
        <button
          type="button"
          aria-pressed={showFlagship}
          onClick={() => setShowFlagship((v) => !v)}
          className={`flex shrink-0 items-center gap-1.5 rounded-sm border px-3 py-1 text-sm ${
            showFlagship ? 'border-paper-dim text-paper' : 'border-rule-soft text-muted line-through decoration-muted hover:text-paper-dim'
          }`}
        >
          <Sparkles aria-hidden className={`h-3.5 w-3.5 ${showFlagship ? 'text-gold-ink' : ''}`} />
          <span className="flagship">旗艦</span>
        </button>
        {freshCount > 0 && (
          <span className="ml-auto shrink-0 pl-4 text-sm font-medium text-almanac-ink">
            {baseline.firstVisit ? '最近 30 天' : '上次造訪後'} {freshCount} 款新發佈
          </span>
        )}
      </div>

      <main id="main-content" tabIndex={-1} className="flex min-h-0 flex-1 flex-col focus:outline-none">
        {tab === 'timeline' && (
          <div
            role="tabpanel"
            id="panel-timeline"
            aria-labelledby="tab-timeline"
            className={`flex min-h-0 flex-1 flex-col lg:grid ${
              newsOpen
                ? 'lg:grid-cols-[minmax(0,1fr)_17rem_21rem]'
                : 'lg:grid-cols-[minmax(0,1fr)_17rem_2.75rem]'
            }`}
          >
            <div className="order-2 flex min-h-[34rem] flex-col lg:order-1 lg:min-h-0">
              <TimelineView
                models={filtered}
                providers={providers}
                activeId={effectiveActive}
                onActive={setActiveId}
                since={baseline.since}
                year={year}
                onYear={setYear}
                now={now}
              />
            </div>
            <div className="order-1 lg:order-2 lg:min-h-0">
              <TodaySheet now={now} models={newestFirst} providers={providers} baseline={baseline} onPick={pickModel} />
            </div>
            <div className="order-3 lg:min-h-0">
              <NewsColumn collapsed={!newsOpen} onToggle={toggleNews} />
            </div>
          </div>
        )}
        {tab === 'compare' && (
          <div role="tabpanel" id="panel-compare" aria-labelledby="tab-compare" className="flex min-h-0 flex-1 flex-col">
            <CompareView models={newestFirst} years={years.toReversed()} />
          </div>
        )}
        {tab === 'stats' && (
          <div role="tabpanel" id="panel-stats" aria-labelledby="tab-stats" className="flex min-h-0 flex-1 flex-col">
            <StatsView models={filtered} providers={providers} years={years} now={now} />
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
