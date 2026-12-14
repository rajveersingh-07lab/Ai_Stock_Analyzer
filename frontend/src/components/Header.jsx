import { Search, Activity, GitCompareArrows, Sparkles } from 'lucide-react';

const TABS = [
  { id: 'search', label: 'Search', icon: Search },
  { id: 'analyze', label: 'Analyze', icon: Activity },
  { id: 'compare', label: 'Compare', icon: GitCompareArrows },
];

export default function Header({
  activeTab,
  onTabChange,
  activeSymbol,
  enableAgent,
  onToggleAgent,
}) {
  return (
    <header className="sticky top-0 z-40 bg-ink/85 backdrop-blur-md border-b border-border-hairline">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onTabChange('search')}
          className="flex items-center gap-2.5 group focus:outline-none cursor-pointer"
          aria-label="Stockwise Home"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-signal-lime opacity-40" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-signal-lime" />
          </span>
          <span className="font-serif-display text-2xl tracking-tight text-bone leading-none">
            Stockwise
          </span>
          <span className="text-[10px] font-mono-num uppercase tracking-widest px-1.5 py-0.5 rounded bg-surface-2 border border-border-hairline text-signal-lime">
            AI
          </span>
        </button>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1 bg-surface-1 border border-border-hairline rounded-full p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-signal-lime text-ink font-semibold'
                    : 'text-text-secondary hover:text-bone'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'analyze' && activeSymbol && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded text-[10px] font-mono-num ${
                      isActive
                        ? 'bg-ink/15 text-ink'
                        : 'bg-surface-2 text-bone border border-border-hairline'
                    }`}
                  >
                    {activeSymbol}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <button
          type="button"
          onClick={onToggleAgent}
          title="Toggle Gemini AI Verdict"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
            enableAgent
              ? 'bg-surface-1 border-signal-lime/40 text-bone'
              : 'bg-surface-1 border-border-hairline text-text-secondary'
          }`}
        >
          <Sparkles
            className={`w-3.5 h-3.5 ${enableAgent ? 'text-signal-lime' : 'text-text-secondary'}`}
          />
          <span className="hidden sm:inline">Gemini AI</span>
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              enableAgent ? 'bg-gain' : 'bg-text-secondary/50'
            }`}
          />
        </button>
      </div>
    </header>
  );
}
