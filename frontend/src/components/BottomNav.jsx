import { Activity, GitCompareArrows, Search } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'analyze', label: 'Analyze', icon: Activity },
  { id: 'compare', label: 'Compare', icon: GitCompareArrows },
  { id: 'search', label: 'Search', icon: Search },
];

export default function BottomNav({ activeTab, onTabChange, activeSymbol }) {
  return (
    <nav
      aria-label="Primary Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface-1/95 backdrop-blur-lg border-t border-border-hairline pb-[env(safe-area-inset-bottom)]"
    >
      <div className="max-w-md mx-auto grid grid-cols-3 h-16">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isActive ? 'text-signal-lime' : 'text-text-secondary hover:text-bone'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 w-10 h-0.5 rounded-b-full bg-signal-lime" />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'analyze' && activeSymbol && !isActive && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-signal-lime" />
                )}
              </div>
              <span className="text-[11px] font-medium tracking-tight">
                {item.id === 'analyze' && activeSymbol ? activeSymbol : item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
