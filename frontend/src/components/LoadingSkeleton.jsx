import { useEffect, useState } from 'react';

export default function LoadingSkeleton({ symbol }) {
  const [showColdStartNote, setShowColdStartNote] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowColdStartNote(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Cold-start notice after 4s */}
      {showColdStartNote && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-surface-1 border border-signal-lime/30 text-xs sm:text-sm text-bone">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-signal-lime opacity-60" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-signal-lime" />
          </span>
          <span>
            Waking up the Stockwise market engine on Render
            {symbol ? ` for ${symbol}` : ''} — cold starts can take 15–30 seconds.
          </span>
        </div>
      )}

      {/* Header Skeleton */}
      <div className="flex items-center justify-between py-2 border-b border-border-hairline">
        <div className="space-y-2">
          <div className="h-6 w-32 rounded-md skeleton-shimmer" />
          <div className="h-3.5 w-48 rounded-md skeleton-shimmer" />
        </div>
        <div className="text-right space-y-2">
          <div className="h-7 w-24 rounded-md skeleton-shimmer ml-auto" />
          <div className="h-4 w-16 rounded-full skeleton-shimmer ml-auto" />
        </div>
      </div>

      {/* Gemini Verdict Hero Card Skeleton */}
      <div className="rounded-2xl bg-surface-1 border border-border-hairline p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-4 w-28 rounded skeleton-shimmer" />
          <div className="h-7 w-20 rounded-full skeleton-shimmer" />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="h-2 rounded-full skeleton-shimmer" />
          <div className="h-2 rounded-full skeleton-shimmer" />
          <div className="h-2 rounded-full skeleton-shimmer" />
        </div>
        <div className="space-y-2">
          <div className="h-4 w-full rounded skeleton-shimmer" />
          <div className="h-4 w-5/6 rounded skeleton-shimmer" />
        </div>
      </div>

      {/* Chart Skeleton */}
      <div className="rounded-2xl bg-surface-1 border border-border-hairline p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="h-8 w-44 rounded-lg skeleton-shimmer" />
          <div className="h-8 w-52 rounded-lg skeleton-shimmer" />
        </div>
        <div className="h-64 w-full rounded-xl skeleton-shimmer" />
      </div>

      {/* Metric Tiles Skeleton */}
      <div className="grid grid-cols-3 gap-3">
        <div className="h-24 rounded-xl skeleton-shimmer" />
        <div className="h-24 rounded-xl skeleton-shimmer" />
        <div className="h-24 rounded-xl skeleton-shimmer" />
      </div>
    </div>
  );
}
