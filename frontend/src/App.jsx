import { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search } from 'lucide-react';
import Header from './components/Header';
import BottomNav from './components/BottomNav';
import HomeSearchView from './components/HomeSearchView';
import AnalysisView from './components/AnalysisView';
import CompareView from './components/CompareView';
import LoadingSkeleton from './components/LoadingSkeleton';
import { analyzeStock, extractErrorMessage } from './lib/api';

const MotionDiv = motion.div;

const PAGE_VARIANTS = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.22, ease: 'easeOut' } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.16, ease: 'easeIn' } },
};

export default function App() {
  const [activeTab, setActiveTab] = useState('search');
  const [enableAgent, setEnableAgent] = useState(true);

  const [analysisData, setAnalysisData] = useState(null);
  const [loadingSymbol, setLoadingSymbol] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [compareSeed, setCompareSeed] = useState(['NVDA', 'AAPL']);

  const handleAnalyze = useCallback(
    async ({ symbol = null, companyName = '' }) => {
      const displayTarget = symbol || companyName;
      if (!displayTarget) return;

      setErrorMessage('');
      setLoadingSymbol(displayTarget);
      setIsAnalyzing(true);
      setActiveTab('analyze');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        const res = await analyzeStock({
          companyName,
          symbol,
          enableAgent,
        });
        setAnalysisData(res);
      } catch (err) {
        setErrorMessage(extractErrorMessage(err));
        setActiveTab('search');
      } finally {
        setIsAnalyzing(false);
        setLoadingSymbol('');
      }
    },
    [enableAgent]
  );

  const handleCompareWith = useCallback((sym) => {
    if (sym) {
      const peer = sym.toUpperCase() === 'AAPL' ? 'MSFT' : 'AAPL';
      setCompareSeed([sym.toUpperCase(), peer]);
    }
    setActiveTab('compare');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const viewKey = isAnalyzing ? 'loading' : activeTab;

  return (
    <div className="min-h-screen bg-ink text-bone flex flex-col">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        activeSymbol={analysisData?.symbol}
        enableAgent={enableAgent}
        onToggleAgent={() => setEnableAgent((prev) => !prev)}
      />

      <main className="flex-1">
        <AnimatePresence mode="wait">
          {viewKey === 'loading' && (
            <MotionDiv key="loading" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
              <LoadingSkeleton symbol={loadingSymbol} />
            </MotionDiv>
          )}

          {viewKey === 'search' && (
            <MotionDiv key="search" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
              <HomeSearchView
                onAnalyze={handleAnalyze}
                onOpenCompare={() => setActiveTab('compare')}
                errorMessage={errorMessage}
                onClearError={() => setErrorMessage('')}
              />
            </MotionDiv>
          )}

          {viewKey === 'analyze' && (
            <MotionDiv key="analyze" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
              {analysisData ? (
                <AnalysisView
                  data={analysisData}
                  onBack={() => setActiveTab('search')}
                  onCompareWith={handleCompareWith}
                />
              ) : (
                <div className="max-w-md mx-auto px-4 py-20 text-center space-y-5">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-surface-1 border border-border-hairline flex items-center justify-center text-signal-lime">
                    <Search className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="font-serif-display text-3xl text-bone">No stock selected</h2>
                    <p className="text-xs sm:text-sm text-text-secondary">
                      Search for any global ticker or jump straight into a featured analysis.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {['NVDA', 'AAPL', 'TSLA', 'RELIANCE.NS'].map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => handleAnalyze({ symbol: sym, companyName: sym })}
                        className="px-3.5 py-2 rounded-xl bg-surface-1 border border-border-hairline hover:border-signal-lime/60 font-mono-num text-xs text-bone cursor-pointer"
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('search')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-signal-lime text-ink font-semibold text-xs sm:text-sm cursor-pointer"
                  >
                    Go to Search
                  </button>
                </div>
              )}
            </MotionDiv>
          )}

          {viewKey === 'compare' && (
            <MotionDiv key="compare" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
              <CompareView key={compareSeed.join(',')} initialSymbols={compareSeed} onSelectStock={handleAnalyze} />
            </MotionDiv>
          )}
        </AnimatePresence>
      </main>

      <BottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        activeSymbol={analysisData?.symbol}
      />
    </div>
  );
}
