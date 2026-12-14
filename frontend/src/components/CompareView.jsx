import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, X, GitCompareArrows } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { compareStocks, extractErrorMessage, searchStocks } from '../lib/api';
import {
  formatChartDate,
  formatCompactNumber,
  formatNumber,
  formatPercent,
  formatPrice,
  formatRatioPercent,
} from '../lib/format';

const COMPARE_COLORS = ['#D4FF3F', '#7AA2FF', '#FF8AD8'];

function CompareTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-xl bg-surface-2/95 backdrop-blur-md border border-border-hairline px-3 py-2 text-xs shadow-xl space-y-1">
      <div className="font-mono-num text-text-secondary">{label}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4 font-mono-num">
          <span className="flex items-center gap-1.5 text-bone">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            {entry.dataKey}
          </span>
          <span className={entry.value >= 0 ? 'text-gain' : 'text-loss'}>
            {formatPercent(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function CompareView({ initialSymbols = ['NVDA', 'AAPL'], onSelectStock }) {
  const [symbols, setSymbols] = useState(() => {
    const clean = [...new Set(initialSymbols.map((s) => s.toUpperCase()))].slice(0, 3);
    return clean.length >= 2 ? clean : ['NVDA', 'AAPL'];
  });

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [fetchState, setFetchState] = useState({ key: '', data: [], error: '' });

  const searchBoxRef = useRef(null);
  const symbolsKey = symbols.join(',');
  const loading = symbols.length >= 2 && fetchState.key !== symbolsKey;
  const results = useMemo(
    () => (symbols.length >= 2 && fetchState.key === symbolsKey ? fetchState.data : []),
    [symbols.length, fetchState, symbolsKey]
  );
  const error = symbols.length >= 2 && fetchState.key === symbolsKey ? fetchState.error : '';

  // Fetch comparison whenever symbols list has 2-3 items
  useEffect(() => {
    if (symbols.length < 2) {
      return;
    }
    let cancelled = false;
    const key = symbols.join(',');
    compareStocks(symbols)
      .then((data) => {
        if (!cancelled) setFetchState({ key, data, error: '' });
      })
      .catch((err) => {
        if (!cancelled) setFetchState({ key, data: [], error: extractErrorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [symbols]);

  // Debounced autocomplete for adding a stock
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await searchStocks(trimmed, controller.signal);
        setSuggestions(res);
        setDropdownOpen(res.length > 0);
      } catch {
        setSuggestions([]);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    function handleOutside(e) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const addSymbol = (sym) => {
    const upper = sym.trim().toUpperCase();
    if (!upper) return;
    setSymbols((prev) => {
      if (prev.includes(upper) || prev.length >= 3) return prev;
      return [...prev, upper];
    });
    setQuery('');
    setDropdownOpen(false);
  };

  const removeSymbol = (sym) => {
    setSymbols((prev) => prev.filter((s) => s !== sym));
  };

  // Merge normalized 1Y % return series by date
  const mergedChart = useMemo(() => {
    if (!results.length) return [];
    const byDate = new Map();
    for (const stock of results) {
      for (const pt of stock.chart || []) {
        if (!byDate.has(pt.date)) {
          byDate.set(pt.date, { date: pt.date });
        }
        byDate.get(pt.date)[stock.symbol] = pt.gain;
      }
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [results]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-14 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-num uppercase tracking-wider text-signal-lime">
            <GitCompareArrows className="w-3.5 h-3.5" />
            <span>Relative Performance · 1Y</span>
          </div>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-bone mt-1">
            Compare Equities
          </h1>
        </div>
        <p className="text-xs text-text-secondary">
          Select 2 to 3 stocks to normalize 1-year percentage returns.
        </p>
      </div>

      {/* Selected Chips + Add Input */}
      <div className="rounded-2xl bg-surface-1 border border-border-hairline p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {symbols.map((sym, idx) => (
            <div
              key={sym}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-2 border border-border-hairline"
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length] }}
              />
              <span className="font-mono-num text-xs font-semibold text-bone">{sym}</span>
              <button
                type="button"
                onClick={() => removeSymbol(sym)}
                aria-label={`Remove ${sym}`}
                className="text-text-secondary hover:text-bone cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}

          {symbols.length < 3 && (
            <div ref={searchBoxRef} className="relative flex-1 min-w-[200px]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (query.trim()) addSymbol(query);
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-ink border border-border-hairline focus-within:border-signal-lime/60"
              >
                <Search className="w-3.5 h-3.5 text-text-secondary shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQuery(val);
                    if (!val.trim()) {
                      setSuggestions([]);
                      setDropdownOpen(false);
                    }
                  }}
                  placeholder="Add ticker (e.g. MSFT, TSLA)..."
                  className="w-full bg-transparent text-xs text-bone placeholder:text-text-secondary focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Add symbol"
                  className="text-signal-lime hover:brightness-110 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              {dropdownOpen && (
                <div className="absolute left-0 right-0 mt-1.5 z-30 rounded-xl bg-surface-1 border border-border-hairline shadow-2xl overflow-hidden divide-y divide-border-hairline/70">
                  {suggestions.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => addSymbol(item.symbol)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-surface-2 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-mono-num text-xs font-semibold text-signal-lime mr-2">
                          {item.symbol}
                        </span>
                        <span className="text-xs text-bone">{item.name}</span>
                      </div>
                      <span className="text-[10px] font-mono-num text-text-secondary shrink-0">
                        {item.exchange}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {symbols.length < 2 && (
          <p className="text-xs text-hold font-mono-num">
            Add at least one more symbol to render the comparison chart.
          </p>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-loss/10 border border-loss/40 text-xs sm:text-sm text-loss">
          {error}
        </div>
      )}

      {/* Normalized 1Y % Return Chart */}
      <section className="rounded-2xl bg-surface-1 border border-border-hairline p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-xs font-mono-num uppercase tracking-wider text-text-secondary">
            Normalized 1-Year Return (%)
          </h2>
          <div className="flex items-center gap-3">
            {results.map((r, idx) => (
              <div key={r.symbol} className="flex items-center gap-1.5 text-xs font-mono-num">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length] }}
                />
                <span className="text-bone font-semibold">{r.symbol}</span>
                <span className={r.ytd_return >= 0 ? 'text-gain' : 'text-loss'}>
                  {formatPercent(r.ytd_return)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="h-64 sm:h-80 w-full">
          {loading ? (
            <div className="h-full w-full rounded-xl skeleton-shimmer" />
          ) : mergedChart.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={mergedChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#262B27" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => formatChartDate(v, '1Y')}
                  tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={36}
                />
                <YAxis
                  tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
                  tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <ReferenceLine y={0} stroke="#262B27" />
                <Tooltip content={<CompareTooltip />} />
                {results.map((r, idx) => (
                  <Line
                    key={r.symbol}
                    type="monotone"
                    dataKey={r.symbol}
                    stroke={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-text-secondary">
              Select at least 2 symbols to view normalized 1Y returns.
            </div>
          )}
        </div>
      </section>

      {/* Comparison Table */}
      {results.length > 0 && (
        <section className="rounded-2xl bg-surface-1 border border-border-hairline overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-hairline text-[11px] font-mono-num uppercase tracking-wider text-text-secondary">
                  <th className="py-3 px-4">Ticker</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">1Y Return</th>
                  <th className="py-3 px-4">Volatility</th>
                  <th className="py-3 px-4">P/E</th>
                  <th className="py-3 px-4">Market Cap</th>
                  <th className="py-3 px-4">Sector</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70 text-xs sm:text-sm">
                {results.map((r, idx) => (
                  <tr
                    key={r.symbol}
                    onClick={() => onSelectStock?.({ symbol: r.symbol, companyName: r.name })}
                    className="hover:bg-surface-2/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length] }}
                        />
                        <div>
                          <div className="font-mono-num font-semibold text-bone">
                            {r.symbol}
                          </div>
                          <div className="text-[11px] text-text-secondary truncate max-w-[140px]">
                            {r.name}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-bone">
                      {formatPrice(r.current_price, r.currency_symbol)}
                    </td>
                    <td
                      className={`py-3.5 px-4 font-mono-num font-medium ${
                        r.ytd_return >= 0 ? 'text-gain' : 'text-loss'
                      }`}
                    >
                      {formatPercent(r.ytd_return)}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-bone">
                      {formatRatioPercent(r.volatility, { signed: false })}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-bone">
                      {formatNumber(r.pe, 2)}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-bone">
                      {formatCompactNumber(r.market_cap, r.currency_symbol)}
                    </td>
                    <td className="py-3.5 px-4 text-text-secondary">{r.sector || 'N/A'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
