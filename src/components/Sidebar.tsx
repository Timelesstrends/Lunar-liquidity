import React from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  CandlestickChart,
  Database,
  LayoutDashboard,
  Settings,
  X,
} from 'lucide-react';
import { MoonPhaseSvg } from './MoonPhaseSvg.tsx';

export type PageId =
  | 'overview'
  | 'calendar'
  | 'explorer'
  | 'backtesting'
  | 'statistics'
  | 'data'
  | 'settings';

interface NavItem {
  id: PageId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', subtitle: 'Research context', icon: LayoutDashboard },
  { id: 'calendar', label: 'Lunar Calendar', subtitle: 'Astronomical timeline', icon: Calendar },
  { id: 'explorer', label: 'Market Explorer', subtitle: 'Interactive XAUUSD chart', icon: CandlestickChart },
  { id: 'backtesting', label: 'Backtesting', subtitle: 'Configure experiments', icon: Activity },
  { id: 'statistics', label: 'Statistics', subtitle: 'Quantitative findings', icon: BarChart3 },
  { id: 'data', label: 'Data Centre', subtitle: 'Sources and quality', icon: Database },
  { id: 'settings', label: 'Settings', subtitle: 'Parameters and timezone', icon: Settings },
];

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  phaseAngleDeg: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  phaseAngleDeg,
  mobileOpen,
  onCloseMobile,
}) => {
  const handleNav = (id: PageId) => {
    onSelectPage(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#10151D] border-r border-[#253447] w-64 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-[#253447]">
        <div className="flex items-center gap-3 min-w-0">
          <MoonPhaseSvg phaseAngleDeg={phaseAngleDeg} size={32} className="shrink-0" />
          <div className="min-w-0">
            <div className="font-display font-semibold text-sm tracking-tight text-[#D9DDE4] truncate">
              Lunar Liquidity
            </div>
            <div className="text-[11px] text-[#8D99AE] truncate">
              XAUUSD Research Terminal
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded text-[#8D99AE] hover:text-[#D9DDE4] hover:bg-[#192535]"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors ${
                active
                  ? 'bg-[#192535] text-[#D9DDE4] border border-[#2D4059]'
                  : 'text-[#8D99AE] hover:text-[#D9DDE4] hover:bg-[#141D29] border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-[#C6A66A]' : 'text-[#6D7B91]'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium leading-tight whitespace-nowrap truncate">
                  {item.label}
                </div>
                <div className="text-[11px] text-[#6D7B91] leading-tight mt-0.5 truncate">
                  {item.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Footer note */}
      <div className="px-5 py-4 border-t border-[#253447] text-[11px] text-[#6D7B91] space-y-1">
        <div className="text-[#8D99AE] font-medium">Scope &amp; Boundaries</div>
        <div>XAUUSD · 10-Year Research Only</div>
        <div>No live execution or signals</div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block shrink-0">{navContent}</aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{navContent}</div>
        </div>
      )}
    </>
  );
};
