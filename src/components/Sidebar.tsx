import {
  Ban,
  FileCode2,
  FlaskConical,
  Send,
  Table2,
  X,
} from 'lucide-react';
import type { ActiveView } from '../types';

interface SidebarProps {
  activeView: ActiveView;
  onSelect: (view: ActiveView) => void;
  counts: {
    leads: number;
    researchPending: number;
    readyToSend: number;
    suppression: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
  timezone: string;
  dailyLimit: number;
}

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof Table2;
}> = [
  { id: 'leads', label: 'Leads', icon: Table2 },
  { id: 'research', label: 'Research', icon: FlaskConical },
  { id: 'sequence', label: 'Sequence', icon: Send },
  { id: 'suppression', label: 'Suppression', icon: Ban },
  { id: 'settings', label: 'Settings', icon: FileCode2 },
];

export function Sidebar({
  activeView,
  onSelect,
  counts,
  mobileOpen,
  onCloseMobile,
  timezone,
  dailyLimit,
}: SidebarProps) {
  const getCount = (id: ActiveView): number | null => {
    if (id === 'leads') return counts.leads;
    if (id === 'research') return counts.researchPending;
    if (id === 'sequence') return counts.readyToSend;
    if (id === 'suppression') return counts.suppression;
    return null;
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-surface border-r border-border-hairline">
      <div>
        <div className="flex h-16 items-center justify-between px-6 border-b border-border-hairline">
          <button
            type="button"
            onClick={() => {
              onSelect('leads');
              onCloseMobile();
            }}
            className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
          >
            Outreach Ledger
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden p-1.5 text-ink-muted hover:text-ink rounded-md"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Primary workspace navigation" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            const count = getCount(item.id);

            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2.1 : 1.8} />
                  <span>{item.label}</span>
                </span>
                {count !== null && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-accent' : 'text-ink-muted'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-5 border-t border-border-hairline text-xs text-ink-muted space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span>Daily cap</span>
          <span className="font-mono tabular-nums text-ink-secondary">{dailyLimit} / day</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span>Schedule</span>
          <span className="truncate font-mono text-[11px] text-ink-secondary">{timezone}</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block w-60 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
