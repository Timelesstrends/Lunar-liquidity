import React from 'react';
import type { User } from 'firebase/auth';
import { LogIn, LogOut, Menu } from 'lucide-react';
import type { PageId } from './Sidebar.tsx';

const PAGE_TITLES: Record<PageId, string> = {
  overview: 'Overview',
  calendar: 'Lunar Calendar',
  explorer: 'Market Explorer',
  backtesting: 'Backtesting Engine',
  statistics: 'Statistical Intelligence',
  data: 'Data Centre',
  settings: 'Research Settings',
};

interface TopBarProps {
  activePage: PageId;
  coverageSummary: string;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenMobileMenu: () => void;
  alertsControl?: React.ReactNode;
}

export const TopBar: React.FC<TopBarProps> = ({
  activePage,
  coverageSummary,
  user,
  authLoading,
  onSignIn,
  onSignOut,
  onOpenMobileMenu,
  alertsControl,
}) => {
  return (
    <header className="h-14 shrink-0 bg-[#10151D] border-b border-[#253447] px-4 lg:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-1 rounded-md text-[#8D99AE] hover:text-[#D9DDE4] hover:bg-[#192535]"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2.5 min-w-0 text-sm">
          <span className="font-display font-semibold text-[#D9DDE4] whitespace-nowrap shrink-0">
            {PAGE_TITLES[activePage]}
          </span>
          <span className="hidden sm:inline text-[#4A596E]" aria-hidden="true">
            /
          </span>
          <span className="hidden sm:inline text-xs font-mono tabular-nums text-[#8D99AE] truncate">
            {coverageSummary}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {alertsControl}
        {user ? (
          <div className="flex items-center gap-3">
            <span className="hidden md:inline text-xs text-[#8D99AE] max-w-[180px] truncate">
              {user.email}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              disabled={authLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#192535] border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A]/60 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 text-[#8D99AE]" />
              Sign Out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In to Sync
          </button>
        )}
      </div>
    </header>
  );
};
