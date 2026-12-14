import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  GitCompareArrows,
  Sparkles,
  TrendingDown,
  TrendingUp,
  CheckCircle2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  formatChartDate,
  formatCompactNumber,
  formatNumber,
  formatPercent,
  formatPrice,
  formatRatioPercent,
  formatUpdatedTime,
  formatVolume,
  isNA,
} from '../lib/format';

const CHART_TABS = ['Price', 'Volume', 'RSI'];
const RANGES = [
  { label: '1M', days: 22 },
  { label: '3M', days: 64 },
  { label: '6M', days: 128 },
  { label: '1Y', days: 252 },
  { label: '2Y', days: Infinity },
];

const ACCORDION_META = [
  { key: 'trend', label: 'Trend' },
  { key: 'momentum', label: 'Momentum' },
  { key: 'risk', label: 'Risk' },
  { key: 'watch', label: 'Watch' },
];

function ChartTooltip({ active, payload, label, currencySymbol, tab }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-xl bg-surface-2/95 backdrop-blur-md border border-border-hairline px-3 py-2 text-xs shadow-xl">
      <div className="font-mono-num text-text-secondary mb-1">{label}</div>
      {tab === 'Price' && (
        <div className="space-y-0.5 font-mono-num">
          <div className="text-bone font-semibold">
            Close: {formatPrice(row.price, currencySymbol)}
          </div>
          <div className="text-text-secondary text-[11px]">
            H: {formatPrice(row.high, currencySymbol)} · L: {formatPrice(row.low, currencySymbol)}
          </div>
        </div>
      )}
      {tab === 'Volume' && (
        <div className="font-mono-num text-bone font-semibold">
          Vol: {formatVolume(row.volume)}
        </div>
      )}
      {tab === 'RSI' && (
        <div className="font-mono-num text-bone font-semibold">
          RSI (14): {formatNumber(row.rsi, 1)}
        </div>
      )}
    </div>
  );
}

export default function AnalysisView({ data, onBack, onCompareWith }) {
  const [chartTab, setChartTab] = useState('Price');
  const [range, setRange] = useState('1Y');
  const [openAccordions, setOpenAccordions] = useState({
    trend: true,
    momentum: false,
    risk: false,
    watch: false,
  });
  const [summaryExpanded, setSummaryExpanded] = useState(false);

  const {
    symbol,
    name,
    currency_symbol: curSym = '$',
    updated_at: updatedAt,
    metrics = {},
    company_info: companyInfo = {},
    ai = {},
    chart_data: chartData = [],
  } = data || {};

  const slicedChart = useMemo(() => {
    const r = RANGES.find((item) => item.label === range) || RANGES[3];
    if (!Array.isArray(chartData) || chartData.length === 0) return [];
    if (r.days === Infinity) return chartData;
    return chartData.slice(-r.days);
  }, [chartData, range]);

  const isPositive = (metrics.change_pct ?? 0) >= 0;
  const verdict = (ai.verdict || 'HOLD').toUpperCase();

  const verdictStyle =
    verdict === 'BUY'
      ? {
          badge: 'bg-gain/15 text-gain border-gain/40',
          text: 'text-gain',
          activeSeg: 2,
        }
      : verdict === 'SELL'
        ? {
            badge: 'bg-loss/15 text-loss border-loss/40',
            text: 'text-loss',
            activeSeg: 0,
          }
        : {
            badge: 'bg-hold/15 text-hold border-hold/40',
            text: 'text-hold',
            activeSeg: 1,
          };

  // 52W range progress %
  const low52 = Number(metrics.low_52w);
  const high52 = Number(metrics.high_52w);
  const curPrice = Number(metrics.current_price);
  const rangePct =
    !isNA(low52) && !isNA(high52) && high52 > low52
      ? Math.min(100, Math.max(0, ((curPrice - low52) / (high52 - low52)) * 100))
      : 50;

  const rsiVal = Number(metrics.rsi);
  const rsiLabel = isNA(rsiVal)
    ? 'N/A'
    : rsiVal >= 70
      ? 'Overbought'
      : rsiVal <= 30
        ? 'Oversold'
        : 'Neutral';

  const summaryText = companyInfo.summary || 'No company overview available.';
  const isLongSummary = summaryText.length > 240;
  const displayedSummary =
    summaryExpanded || !isLongSummary ? summaryText : `${summaryText.slice(0, 240).trim()}...`;

  const toggleAccordion = (key) => {
    setOpenAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const secondaryMetrics = [
    { label: 'Market Cap', value: formatCompactNumber(metrics.market_cap, curSym) },
    { label: 'P/E Ratio', value: formatNumber(metrics.pe, 2) },
    { label: 'EPS (TTM)', value: isNA(metrics.eps) ? 'N/A' : formatPrice(metrics.eps, curSym) },
    { label: 'Beta', value: formatNumber(metrics.beta, 2) },
    { label: '50D SMA', value: formatPrice(metrics.sma_50, curSym) },
    { label: '200D SMA', value: formatPrice(metrics.sma_200, curSym) },
    { label: 'Avg Volume', value: formatVolume(metrics.volume) },
    {
      label: 'Div. Yield',
      value: isNA(metrics.dividend_yield) ? 'N/A' : formatPercent(metrics.dividend_yield, { signed: false }),
    },
    { label: 'Open', value: formatPrice(metrics.open, curSym) },
    {
      label: 'Day Range',
      value:
        isNA(metrics.day_low) || isNA(metrics.day_high)
          ? 'N/A'
          : `${formatPrice(metrics.day_low, curSym)} – ${formatPrice(metrics.day_high, curSym)}`,
    },
    {
      label: 'Rev. Growth',
      value: isNA(metrics.revenue_growth)
        ? 'N/A'
        : formatRatioPercent(metrics.revenue_growth, { signed: true }),
    },
    {
      label: 'Profit Margin',
      value: isNA(metrics.profit_margin)
        ? 'N/A'
        : formatRatioPercent(metrics.profit_margin, { signed: false }),
    },
  ];

  return (
    <div className="pb-28 md:pb-16">
      {/* Sticky Stock Header */}
      <div className="sticky top-14 z-30 bg-ink/90 backdrop-blur-md border-b border-border-hairline">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Search"
              className="p-2 -ml-1 rounded-xl bg-surface-1 border border-border-hairline text-text-secondary hover:text-bone hover:border-signal-lime/40 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-mono-num text-base sm:text-lg font-semibold text-bone">
                  {symbol}
                </h1>
                {companyInfo.exchange && companyInfo.exchange !== 'N/A' && (
                  <span className="hidden sm:inline text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded bg-surface-1 border border-border-hairline text-text-secondary">
                    {companyInfo.exchange}
                  </span>
                )}
              </div>
              <p className="text-xs text-text-secondary truncate">{name}</p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="flex items-center justify-end gap-2">
              <span className="font-mono-num text-base sm:text-xl font-semibold text-bone">
                {formatPrice(metrics.current_price, curSym)}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono-num text-xs font-medium ${
                  isPositive ? 'bg-gain/15 text-gain' : 'bg-loss/15 text-loss'
                }`}
              >
                {isPositive ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                {formatPercent(metrics.change_pct)}
              </span>
            </div>
            <div className="text-[11px] font-mono-num text-text-secondary mt-0.5">
              Updated {formatUpdatedTime(updatedAt)}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Gemini Verdict Hero Card */}
        <section className="rounded-2xl bg-surface-1 border border-border-hairline p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-signal-lime" />
              <span className="text-xs font-mono-num uppercase tracking-wider text-text-secondary">
                {ai.source === 'gemini' ? 'Gemini AI Verdict' : 'Quantitative Verdict'}
              </span>
            </div>
            <span
              className={`px-3 py-1 rounded-full border font-mono-num text-xs font-bold tracking-wider ${verdictStyle.badge}`}
            >
              {verdict}
            </span>
          </div>

          {/* 3-Segment Meter */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'SELL', color: 'bg-loss', text: 'text-loss' },
                { label: 'HOLD', color: 'bg-hold', text: 'text-hold' },
                { label: 'BUY', color: 'bg-gain', text: 'text-gain' },
              ].map((seg, idx) => {
                const active = idx === verdictStyle.activeSeg;
                return (
                  <div key={seg.label} className="space-y-1">
                    <div
                      className={`h-2 rounded-full transition-all ${
                        active ? seg.color : 'bg-surface-2'
                      }`}
                    />
                    <div
                      className={`text-[10px] font-mono-num text-center ${
                        active ? `${seg.text} font-semibold` : 'text-text-secondary/60'
                      }`}
                    >
                      {seg.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-sm sm:text-base text-bone leading-relaxed">
            {ai.thesis || 'Analysis complete.'}
          </p>
        </section>

        {/* Interactive Chart Card */}
        <section className="rounded-2xl bg-surface-1 border border-border-hairline p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Metric Tabs */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-2 border border-border-hairline self-start">
              {CHART_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setChartTab(tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    chartTab === tab
                      ? 'bg-signal-lime text-ink font-semibold'
                      : 'text-text-secondary hover:text-bone'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* Range Chips */}
            <div className="inline-flex items-center gap-1 self-start sm:self-auto">
              {RANGES.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => setRange(r.label)}
                  className={`px-2.5 py-1 rounded-lg font-mono-num text-xs transition-colors cursor-pointer ${
                    range === r.label
                      ? 'bg-surface-2 text-signal-lime border border-signal-lime/50 font-semibold'
                      : 'text-text-secondary hover:text-bone border border-transparent'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full">
            {slicedChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                {chartTab === 'Price' ? (
                  <AreaChart data={slicedChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D4FF3F" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#D4FF3F" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#262B27" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => formatChartDate(v, range)}
                      tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={32}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tickFormatter={(v) => `${curSym}${v}`}
                      tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                    />
                    <Tooltip
                      content={<ChartTooltip currencySymbol={curSym} tab="Price" />}
                    />
                    <Area
                      type="monotone"
                      dataKey="price"
                      stroke="#D4FF3F"
                      strokeWidth={2}
                      fill="url(#priceFill)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                ) : chartTab === 'Volume' ? (
                  <BarChart data={slicedChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#262B27" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => formatChartDate(v, range)}
                      tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={32}
                    />
                    <YAxis
                      tickFormatter={(v) => formatVolume(v)}
                      tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                    />
                    <Tooltip
                      content={<ChartTooltip currencySymbol={curSym} tab="Volume" />}
                    />
                    <Bar
                      dataKey="volume"
                      fill="#7AA2FF"
                      radius={[3, 3, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                ) : (
                  <LineChart data={slicedChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#262B27" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => formatChartDate(v, range)}
                      tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={32}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[30, 50, 70]}
                      tick={{ fill: '#9A9F96', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      width={36}
                    />
                    <Tooltip
                      content={<ChartTooltip currencySymbol={curSym} tab="RSI" />}
                    />
                    <ReferenceLine y={70} stroke="#FF5D5D" strokeDasharray="4 4" />
                    <ReferenceLine y={30} stroke="#2EE6A6" strokeDasharray="4 4" />
                    <Line
                      type="monotone"
                      dataKey="rsi"
                      stroke="#D4FF3F"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-text-secondary">
                No chart data available for this range.
              </div>
            )}
          </div>
        </section>

        {/* Key Metrics: Horizontal snap-scroll hero tiles + 2-col grid */}
        <section className="space-y-3">
          <h2 className="text-xs font-mono-num uppercase tracking-wider text-text-secondary">
            Key Metrics
          </h2>

          {/* Hero Tiles */}
          <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar md:grid md:grid-cols-3">
            {/* RSI Tile */}
            <div className="min-w-[230px] snap-start rounded-2xl bg-surface-1 border border-border-hairline p-4 space-y-2.5 shrink-0 md:min-w-0">
              <div className="flex items-center justify-between text-xs">
                <span className="text-text-secondary">RSI (14)</span>
                <span
                  className={`font-mono-num text-[11px] px-2 py-0.5 rounded-full ${
                    rsiVal >= 70
                      ? 'bg-loss/15 text-loss'
                      : rsiVal <= 30
                        ? 'bg-gain/15 text-gain'
                        : 'bg-surface-2 text-text-secondary'
                  }`}
                >
                  {rsiLabel}
                </span>
              </div>
              <div className="font-mono-num text-2xl font-semibold text-bone">
                {formatNumber(metrics.rsi, 1)}
              </div>
              <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <div
                  className="h-full bg-signal-lime rounded-full"
                  style={{ width: `${Math.min(100, Math.max(0, rsiVal || 50))}%` }}
                />
              </div>
            </div>

            {/* Volatility Tile */}
            <div className="min-w-[230px] snap-start rounded-2xl bg-surface-1 border border-border-hairline p-4 space-y-2.5 shrink-0 md:min-w-0">
              <div className="flex items-center justify-between text-xs">
                <span className="text-text-secondary">Volatility (Ann.)</span>
                <span className="font-mono-num text-[11px] text-text-secondary">252D</span>
              </div>
              <div className="font-mono-num text-2xl font-semibold text-bone">
                {formatRatioPercent(metrics.volatility, { signed: false })}
              </div>
              <div className="text-[11px] text-text-secondary">
                Annualized daily return std dev
              </div>
            </div>

            {/* 52W Range Tile */}
            <div className="min-w-[250px] snap-start rounded-2xl bg-surface-1 border border-border-hairline p-4 space-y-2.5 shrink-0 md:min-w-0">
              <div className="flex items-center justify-between text-xs">
                <span className="text-text-secondary">52-Week Range</span>
                <span className="font-mono-num text-[11px] text-signal-lime">
                  {Math.round(rangePct)}%
                </span>
              </div>
              <div className="flex items-center justify-between font-mono-num text-xs text-bone">
                <span>{formatPrice(metrics.low_52w, curSym)}</span>
                <span>{formatPrice(metrics.high_52w, curSym)}</span>
              </div>
              <div className="relative h-1.5 rounded-full bg-surface-2">
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-signal-lime border-2 border-ink"
                  style={{ left: `calc(${rangePct}% - 5px)` }}
                />
              </div>
            </div>
          </div>

          {/* 2-Col Secondary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {secondaryMetrics.map((m) => (
              <div
                key={m.label}
                className="rounded-xl bg-surface-1 border border-border-hairline px-3.5 py-3"
              >
                <div className="text-[11px] text-text-secondary">{m.label}</div>
                <div className="font-mono-num text-sm font-semibold text-bone mt-1 truncate">
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* AI Analysis Accordions & Why Reasons */}
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          {/* Collapsible Accordions */}
          <div className="lg:col-span-3 space-y-2.5">
            <h2 className="text-xs font-mono-num uppercase tracking-wider text-text-secondary">
              AI Breakdown
            </h2>
            <div className="rounded-2xl bg-surface-1 border border-border-hairline divide-y divide-border-hairline overflow-hidden">
              {ACCORDION_META.map((sec) => {
                const isOpen = !!openAccordions[sec.key];
                const body = ai.sections?.[sec.key] || 'No details available.';
                return (
                  <div key={sec.key}>
                    <button
                      type="button"
                      onClick={() => toggleAccordion(sec.key)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-surface-2/60 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-semibold text-bone">{sec.label}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-text-secondary transition-transform ${
                          isOpen ? 'rotate-180 text-signal-lime' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 text-xs sm:text-sm text-text-secondary leading-relaxed">
                        {body}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Why Reasons List */}
          <div className="lg:col-span-2 space-y-2.5">
            <h2 className="text-xs font-mono-num uppercase tracking-wider text-text-secondary">
              Why This Verdict
            </h2>
            <div className="rounded-2xl bg-surface-1 border border-border-hairline p-4 space-y-3">
              {(ai.reasons && ai.reasons.length > 0
                ? ai.reasons
                : ['Quantitative technicals evaluated against recent price action.']
              ).map((reason, idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-signal-lime shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm text-bone leading-relaxed">{reason}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Company Overview */}
        <section className="rounded-2xl bg-surface-1 border border-border-hairline p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xs font-mono-num uppercase tracking-wider text-text-secondary">
              Company Overview
            </h2>
            {companyInfo.website && (
              <a
                href={companyInfo.website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-signal-lime hover:underline"
              >
                <span>Website</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-text-secondary block">Sector</span>
              <span className="text-bone font-medium">{companyInfo.sector || 'N/A'}</span>
            </div>
            <div>
              <span className="text-text-secondary block">Industry</span>
              <span className="text-bone font-medium">{companyInfo.industry || 'N/A'}</span>
            </div>
            <div>
              <span className="text-text-secondary block">Headquarters</span>
              <span className="text-bone font-medium">{companyInfo.hq || 'N/A'}</span>
            </div>
            <div>
              <span className="text-text-secondary block">CEO</span>
              <span className="text-bone font-medium">{companyInfo.ceo || 'N/A'}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-border-hairline text-xs sm:text-sm text-text-secondary leading-relaxed">
            <p>{displayedSummary}</p>
            {isLongSummary && (
              <button
                type="button"
                onClick={() => setSummaryExpanded((v) => !v)}
                className="mt-2 text-xs font-medium text-signal-lime hover:underline cursor-pointer"
              >
                {summaryExpanded ? 'Show less' : 'Read more'}
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Floating Compare Button */}
      <button
        type="button"
        onClick={() => onCompareWith(symbol)}
        className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-30 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-signal-lime text-ink font-semibold text-xs sm:text-sm shadow-[0_8px_30px_rgba(212,255,63,0.28)] hover:brightness-95 active:scale-95 transition-all cursor-pointer"
      >
        <GitCompareArrows className="w-4 h-4" />
        <span>Compare with...</span>
      </button>
    </div>
  );
}
