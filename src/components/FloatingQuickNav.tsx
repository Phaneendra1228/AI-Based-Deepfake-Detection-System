import React, { useState, useEffect } from 'react';
import { ArrowUp, Scan, FileText, Globe, Award, BarChart3 } from 'lucide-react';
import { sounds } from '../utils/soundEffects';
import { scrollToTop } from '../utils/smoothScroll';
import type { PageId } from './PagePagination';

interface FloatingQuickNavProps {
  currentPage?: PageId;
  onNavigate?: (page: PageId) => void;
}

export const FloatingQuickNav: React.FC<FloatingQuickNavProps> = ({
  currentPage = 'home',
  onNavigate,
}) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          const visible = window.scrollY > 350;
          setIsVisible((prev) => (prev !== visible ? visible : prev));
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleGo = (pageId: PageId | 'top') => {
    sounds.playBlip();
    if (pageId === 'top') {
      scrollToTop(false);
      return;
    }
    if (onNavigate) {
      onNavigate(pageId);
      scrollToTop(false);
    }
  };

  return (
    <aside
      aria-label="Quick Section Navigation"
      aria-hidden={!isVisible}
      className={`fixed bottom-6 right-6 z-20 flex items-center gap-1.5 p-1.5 rounded-full bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-2xl shadow-blue-500/10 dark:shadow-cyan-950/50 backdrop-blur-xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] transform-gpu will-change-transform ${
        isVisible
          ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
          : 'opacity-0 translate-y-4 scale-95 pointer-events-none'
      }`}
    >
      <button
        onClick={() => handleGo('top')}
        className="flex items-center gap-1 px-3 py-2 rounded-full text-xs font-mono font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-cyan-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        title="Scroll to Top"
      >
        <ArrowUp className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
        <span className="hidden sm:inline">Top</span>
      </button>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-800" />

      <button
        onClick={() => handleGo('scanner')}
        className={`flex items-center gap-1 px-3 py-2 rounded-full text-xs font-mono font-medium transition-all ${
          currentPage === 'scanner'
            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold shadow-sm shadow-blue-500/30'
            : 'text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-cyan-400 hover:bg-blue-50 dark:hover:bg-slate-800/80'
        }`}
      >
        <Scan className={`w-3.5 h-3.5 ${currentPage === 'scanner' ? 'text-white' : 'text-cyan-600 dark:text-cyan-400'}`} />
        <span>Scanner</span>
      </button>

      <button
        onClick={() => handleGo('forensics')}
        className={`flex items-center gap-1 px-3 py-2 rounded-full text-xs font-mono font-medium transition-all ${
          currentPage === 'forensics'
            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold shadow-sm shadow-blue-500/30'
            : 'text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-cyan-400 hover:bg-indigo-50 dark:hover:bg-slate-800/80'
        }`}
      >
        <FileText className={`w-3.5 h-3.5 ${currentPage === 'forensics' ? 'text-white' : 'text-indigo-600 dark:text-indigo-400'}`} />
        <span className="hidden sm:inline">Forensics</span>
      </button>

      <button
        onClick={() => handleGo('applications')}
        className={`flex items-center gap-1 px-3 py-2 rounded-full text-xs font-mono font-medium transition-all ${
          currentPage === 'applications'
            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold shadow-sm shadow-blue-500/30'
            : 'text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-cyan-400 hover:bg-emerald-50 dark:hover:bg-slate-800/80'
        }`}
      >
        <Globe className={`w-3.5 h-3.5 ${currentPage === 'applications' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
        <span className="hidden md:inline">Apps</span>
      </button>

      <button
        onClick={() => handleGo('dashboard')}
        className={`flex items-center gap-1 px-3 py-2 rounded-full text-xs font-mono font-medium transition-all ${
          currentPage === 'dashboard'
            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold shadow-sm shadow-blue-500/30'
            : 'text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-cyan-400 hover:bg-blue-50 dark:hover:bg-slate-800/80'
        }`}
      >
        <BarChart3 className={`w-3.5 h-3.5 ${currentPage === 'dashboard' ? 'text-white' : 'text-blue-600 dark:text-cyan-400'}`} />
        <span className="hidden md:inline">Dashboard</span>
      </button>
    </aside>
  );
};
