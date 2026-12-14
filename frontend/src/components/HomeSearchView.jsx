import { useEffect, useRef, useState } from 'react';
import {
  Search,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  X,
  Sparkles,
  BarChart3,
  Globe,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, YAxis } from 'recharts';
import { fetchQuotes, searchStocks } from '../lib/api';
import { formatPercent, formatPrice } from '../lib/format';

function MiniSparkline({ points = [], positive = true }) {
  if (!points || points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const w = 52;
  const h = 18;
  const d = points
    .map((v, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 4) - 2;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0">
      <path
        d={d}
        fill="none"
        stroke={positive ? '#2EE6A6' : '#FF5D5D'}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const TIMELINE_STEPS = [
  {
    num: '01',
    icon: Globe,
    title: 'Global Ticker Search',
    desc: 'Search US equities, ETFs, or international listings like RELIANCE.NS and TCS.NS.',
  },
  {
    num: '02',
    icon: BarChart3,
    title: 'Quantitative & Technicals',
    desc: '2-year price history, RSI-14, 50/200-day moving averages, and annualized volatility.',
  },
  {
    num: '03',
    icon: Sparkles,
    title: 'Gemini AI Verdict',
    desc: 'Structured BUY, HOLD, or SELL thesis with trend, momentum, risk, and watchpoints.',
  },
];

export default function HomeSearchView({ onAnalyze, onOpenCompare, errorMessage, onClearError }) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const [quotes, setQuotes] = useState([]);
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [previewSymbol, setPreviewSymbol] = useState('NVDA');

  const containerRef = useRef(null);

  // Load live Popular Today quotes & ticker strip
  useEffect(() => {
    let cancelled = false;
    fetchQuotes('NVDA,AAPL,TSLA,MSFT')
      .then((data) => {
        if (!cancelled && data.length > 0) {
          setQuotes(data);
          setPreviewSymbol(data[0].symbol);
        }
      })
      .catch(() => {
        // Silent fallback if quotes fail temporarily
      })
      .finally(() => {
        if (!cancelled) setQuotesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced /api/search autocomplete
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await searchStocks(trimmed, controller.signal);
        setSuggestions(res);
        setDropdownOpen(res.length > 0);
        setActiveIndex(-1);
      } catch (err) {
        if (err.name !== 'CanceledError' && err.name !== 'AbortError') {
          setSuggestions([]);
        }
      } finally {
        setSearchLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      const picked = suggestions[activeIndex];
      setDropdownOpen(false);
      onAnalyze({ symbol: picked.symbol, companyName: picked.name });
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) return;
    setDropdownOpen(false);
    onAnalyze({ companyName: trimmed });
  };

  const handleKeyDown = (e) => {
    if (!dropdownOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  const previewQuote = quotes.find((q) => q.symbol === previewSymbol) || quotes[0];
  const previewChartData =
    previewQuote?.sparkline?.map((val, idx) => ({ idx: `D${idx + 1}`, price: val })) || [];
  const previewPositive = (previewQuote?.change_pct ?? 0) >= 0;

  return (
    <div className="pb-24 md:pb-12">
      {/* Live Ticker Strip */}
      <div className="border-b border-border-hairline bg-surface-1/70 overflow-hidden">
        <div className="max-w-5xl mx-auto">
          {quotesLoading ? (
            <div className="flex items-center gap-6 px-4 py-2.5 overflow-hidden">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-4 w-28 rounded skeleton-shimmer shrink-0" />
              ))}
            </div>
          ) : quotes.length > 0 ? (
            <div className="ticker-track py-2.5">
              {[...quotes, ...quotes, ...quotes].map((q, idx) => {
                const pos = q.change_pct >= 0;
                return (
                  <button
                    key={`${q.symbol}-${idx}`}
                    type="button"
                    onClick={() => onAnalyze({ symbol: q.symbol, companyName: q.name })}
                    className="flex items-center gap-2.5 px-5 border-r border-border-hairline/70 hover:bg-surface-2/60 transition-colors cursor-pointer shrink-0"
                  >
                    <span className="font-mono-num text-xs font-semibold text-bone">
                      {q.symbol}
                    </span>
                    <span className="font-mono-num text-xs text-text-secondary">
                      {formatPrice(q.price, q.currency_symbol)}
                    </span>
                    <span
                      className={`font-mono-num text-xs font-medium ${
                        pos ? 'text-gain' : 'text-loss'
                      }`}
                    >
                      {formatPercent(q.change_pct)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="px-4 py-2 text-xs text-text-secondary font-mono-num">
              MARKET FEED READY · ENTER ANY SYMBOL TO ANALYZE
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 sm:pt-14 space-y-10">
        {/* Hero + Search */}
        <section className="max-w-2xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-1 border border-border-hairline text-[11px] font-mono-num uppercase tracking-widest text-text-secondary">
            <span className="w-1.5 h-1.5 rounded-full bg-signal-lime" />
            <span>Equity Intelligence · Gemini Powered</span>
          </div>

          <h1 className="font-serif-display text-4xl sm:text-6xl tracking-tight text-bone leading-[1.05]">
            Read the market with{' '}
            <span className="italic text-signal-lime">institutional clarity.</span>
          </h1>

          <p className="text-sm sm:text-base text-text-secondary max-w-lg mx-auto leading-relaxed">
            Real-time technicals, multi-year price action, and structured AI verdicts for any
            global stock or ETF.
          </p>

          {/* Error Banner */}
          {errorMessage && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-loss/10 border border-loss/40 text-left text-xs sm:text-sm text-loss">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={onClearError}
                className="p-1 hover:bg-loss/20 rounded-md cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Signal-lime Search Bar */}
          <div ref={containerRef} className="relative text-left">
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 p-1.5 pl-4 rounded-2xl bg-surface-1 border border-signal-lime/55 focus-within:border-signal-lime focus-within:ring-2 focus-within:ring-signal-lime/20 shadow-[0_0_30px_-12px_rgba(212,255,63,0.25)] transition-all"
            >
              <Search className="w-4 h-4 text-signal-lime shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuery(val);
                  if (!val.trim()) {
                    setSuggestions([]);
                    setDropdownOpen(false);
                    setSearchLoading(false);
                  }
                  if (errorMessage) onClearError?.();
                }}
                onFocus={() => {
                  if (suggestions.length > 0) setDropdownOpen(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Search ticker or company (e.g. NVDA, Apple, RELIANCE.NS)"
                aria-label="Search stock ticker or company"
                className="w-full bg-transparent text-sm sm:text-base text-bone placeholder:text-text-secondary/70 focus:outline-none py-2"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSuggestions([]);
                    setDropdownOpen(false);
                  }}
                  aria-label="Clear search"
                  className="p-1.5 text-text-secondary hover:text-bone rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-xl bg-signal-lime text-ink font-semibold text-xs sm:text-sm hover:brightness-95 active:scale-[0.98] transition-all shrink-0 cursor-pointer"
              >
                <span>Analyze</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Autocomplete Dropdown */}
            {dropdownOpen && (
              <div className="absolute left-0 right-0 mt-2 z-30 rounded-2xl bg-surface-1 border border-border-hairline shadow-2xl overflow-hidden divide-y divide-border-hairline/70">
                {suggestions.map((item, idx) => (
                  <button
                    key={`${item.symbol}-${idx}`}
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      onAnalyze({ symbol: item.symbol, companyName: item.name });
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                      idx === activeIndex ? 'bg-surface-2' : 'hover:bg-surface-2/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-sm font-semibold text-signal-lime">
                          {item.symbol}
                        </span>
                        <span className="text-sm text-bone truncate">{item.name}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.exchange && (
                        <span className="text-[10px] font-mono-num uppercase px-2 py-0.5 rounded bg-surface-2 border border-border-hairline text-text-secondary">
                          {item.exchange}
                        </span>
                      )}
                      {item.type && (
                        <span className="text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded bg-ink text-text-secondary">
                          {item.type}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {searchLoading && query.trim() && !dropdownOpen && (
              <div className="mt-2 px-3 text-xs text-text-secondary font-mono-num">
                Searching symbols...
              </div>
            )}
          </div>

          {/* Popular Today Chips */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between text-xs text-text-secondary px-1">
              <span className="font-mono-num uppercase tracking-wider text-[11px]">
                Popular Today
              </span>
              <button
                type="button"
                onClick={onOpenCompare}
                className="text-signal-lime hover:underline font-medium cursor-pointer"
              >
                Compare up to 3 stocks →
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {quotesLoading
                ? ['NVDA', 'AAPL', 'TSLA', 'MSFT'].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => onAnalyze({ symbol: sym, companyName: sym })}
                      className="flex items-center justify-between p-3 rounded-xl bg-surface-1 border border-border-hairline hover:border-signal-lime/50 transition-colors text-left cursor-pointer"
                    >
                      <div>
                        <div className="font-mono-num text-xs font-semibold text-bone">
                          {sym}
                        </div>
                        <div className="h-3 w-12 mt-1 rounded skeleton-shimmer" />
                      </div>
                      <div className="h-4 w-10 rounded skeleton-shimmer" />
                    </button>
                  ))
                : quotes.map((q) => {
                    const pos = q.change_pct >= 0;
                    return (
                      <button
                        key={q.symbol}
                        type="button"
                        onClick={() => onAnalyze({ symbol: q.symbol, companyName: q.name })}
                        onMouseEnter={() => setPreviewSymbol(q.symbol)}
                        className="group flex items-center justify-between gap-2 p-3 rounded-xl bg-surface-1 border border-border-hairline hover:border-signal-lime/60 hover:bg-surface-2/70 transition-all text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num text-xs font-semibold text-bone group-hover:text-signal-lime transition-colors">
                              {q.symbol}
                            </span>
                            {pos ? (
                              <TrendingUp className="w-3 h-3 text-gain" />
                            ) : (
                              <TrendingDown className="w-3 h-3 text-loss" />
                            )}
                          </div>
                          <div className="font-mono-num text-xs text-text-secondary mt-0.5">
                            {formatPrice(q.price, q.currency_symbol)}
                          </div>
                          <div
                            className={`font-mono-num text-[11px] font-medium ${
                              pos ? 'text-gain' : 'text-loss'
                            }`}
                          >
                            {formatPercent(q.change_pct)}
                          </div>
                        </div>
                        <MiniSparkline points={q.sparkline} positive={pos} />
                      </button>
                    );
                  })}
            </div>
          </div>
        </section>

        {/* Market Preview Chart + 3-Step Timeline */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Market Preview Card */}
          <div className="rounded-2xl bg-surface-1 border border-border-hairline p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono-num uppercase tracking-wider text-text-secondary">
                  1M Pulse Preview
                </div>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className="font-serif-display text-2xl text-bone">
                    {previewQuote?.name || previewSymbol}
                  </span>
                  <span className="font-mono-num text-xs text-signal-lime">
                    {previewQuote?.symbol || previewSymbol}
                  </span>
                </div>
              </div>
              {previewQuote && (
                <div className="text-right">
                  <div className="font-mono-num text-base font-semibold text-bone">
                    {formatPrice(previewQuote.price, previewQuote.currency_symbol)}
                  </div>
                  <div
                    className={`font-mono-num text-xs font-medium ${
                      previewPositive ? 'text-gain' : 'text-loss'
                    }`}
                  >
                    {formatPercent(previewQuote.change_pct)}
                  </div>
                </div>
              )}
            </div>

            <div className="h-40 w-full">
              {previewChartData.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={previewChartData} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="previewLime" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D4FF3F" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="#D4FF3F" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <YAxis domain={['dataMin', 'dataMax']} hide />
                    <Area
                      type="monotone"
                      dataKey="price"
                      stroke="#D4FF3F"
                      strokeWidth={2}
                      fill="url(#previewLime)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full rounded-xl skeleton-shimmer" />
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border-hairline">
              <div className="flex items-center gap-1.5">
                {quotes.map((q) => (
                  <button
                    key={q.symbol}
                    type="button"
                    onClick={() => setPreviewSymbol(q.symbol)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono-num transition-colors cursor-pointer ${
                      q.symbol === previewQuote?.symbol
                        ? 'bg-signal-lime text-ink font-semibold'
                        : 'bg-surface-2 text-text-secondary hover:text-bone'
                    }`}
                  >
                    {q.symbol}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  onAnalyze({
                    symbol: previewQuote?.symbol || 'NVDA',
                    companyName: previewQuote?.name || 'NVIDIA',
                  })
                }
                className="text-xs font-medium text-signal-lime hover:underline cursor-pointer"
              >
                Full analysis →
              </button>
            </div>
          </div>

          {/* 3-Step Timeline */}
          <div className="rounded-2xl bg-surface-1 border border-border-hairline p-5 flex flex-col justify-between">
            <div className="text-[11px] font-mono-num uppercase tracking-wider text-text-secondary mb-4">
              How Stockwise Works
            </div>
            <div className="space-y-4">
              {TIMELINE_STEPS.map((step, i) => {
                const Icon = step.icon;
                return (
                  <div key={step.num} className="relative flex items-start gap-3.5">
                    {i < TIMELINE_STEPS.length - 1 && (
                      <div className="absolute left-4 top-9 bottom-[-14px] w-px bg-border-hairline" />
                    )}
                    <div className="w-8 h-8 rounded-xl bg-surface-2 border border-border-hairline flex items-center justify-center shrink-0 text-signal-lime">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 pt-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[10px] text-signal-lime">
                          {step.num}
                        </span>
                        <h3 className="text-sm font-semibold text-bone">{step.title}</h3>
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
