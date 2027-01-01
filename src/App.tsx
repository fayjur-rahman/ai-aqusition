import { useEffect, useMemo, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import {
  type ActiveView,
  type EngineConfig,
  type InboxMessage,
  type Lead,
  type ResearchLogEntry,
  type SendLogEntry,
  type ServerIntegrationStatus,
  type SuppressionEntry,
} from './types';
import { evaluateSequenceQueue, formatDateInTz, isWeekendInTz } from './utils/engine';
import {
  DEFAULT_CONFIG,
  createSampleInboxMessages,
  createSeedLeads,
  createSeedSuppression,
} from './utils/seed';
import { Sidebar } from './components/Sidebar';
import { LeadsView } from './components/LeadsView';
import { ResearchView } from './components/ResearchView';
import { SequenceView } from './components/SequenceView';
import { SuppressionView } from './components/SuppressionView';
import { SettingsView } from './components/SettingsView';

const STORAGE_KEY = 'outreach_ledger_state_v1';

interface StoredState {
  leads: Lead[];
  suppression: SuppressionEntry[];
  config: EngineConfig;
  sendLogs: SendLogEntry[];
  researchLogs: ResearchLogEntry[];
  inboxMessages: InboxMessage[];
}

function loadInitialState(): StoredState {
  const today = formatDateInTz(new Date(), DEFAULT_CONFIG.TZ);
  const fallback: StoredState = {
    leads: createSeedLeads(today),
    suppression: createSeedSuppression(today),
    config: DEFAULT_CONFIG,
    sendLogs: [],
    researchLogs: [],
    inboxMessages: createSampleInboxMessages(today),
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return {
      leads: Array.isArray(parsed.leads) ? parsed.leads : fallback.leads,
      suppression: Array.isArray(parsed.suppression)
        ? parsed.suppression
        : fallback.suppression,
      config: parsed.config ? { ...DEFAULT_CONFIG, ...parsed.config } : DEFAULT_CONFIG,
      sendLogs: Array.isArray(parsed.sendLogs) ? parsed.sendLogs : [],
      researchLogs: Array.isArray(parsed.researchLogs) ? parsed.researchLogs : [],
      inboxMessages: Array.isArray(parsed.inboxMessages)
        ? parsed.inboxMessages
        : fallback.inboxMessages,
    };
  } catch {
    return fallback;
  }
}

const VIEW_META: Record<ActiveView, { title: string; subtitle: string }> = {
  leads: {
    title: 'Leads',
    subtitle: 'Manage e-commerce prospects across all 12 Apps Script columns.',
  },
  research: {
    title: 'Research',
    subtitle: 'Extract store emails, screen for no-solicitation notices, and draft opening lines.',
  },
  sequence: {
    title: 'Sequence',
    subtitle: 'Preview daily follow-ups, run dry checks, and classify inbox replies.',
  },
  suppression: {
    title: 'Suppression',
    subtitle: 'Blocked addresses from bounces, opt-outs, and manual exclusions.',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Configure sender details, rate limits, and export your Google Apps Script.',
  },
};

export default function App() {
  const [state, setState] = useState<StoredState>(() => loadInitialState());
  const [activeView, setActiveView] = useState<ActiveView>('leads');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [integrationStatus, setIntegrationStatus] = useState<ServerIntegrationStatus>({
    geminiConfigured: false,
    reoonConfigured: false,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    let active = true;
    fetch('/api/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerIntegrationStatus | null) => {
        if (active && data) {
          setIntegrationStatus({
            geminiConfigured: Boolean(data.geminiConfigured),
            reoonConfigured: Boolean(data.reoonConfigured),
          });
        }
      })
      .catch(() => {
        // Keep defaults if status endpoint is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const counts = useMemo(() => {
    const now = new Date();
    const today = formatDateInTz(now, state.config.TZ);
    const weekend = isWeekendInTz(now, state.config.TZ);
    const seq = evaluateSequenceQueue(
      state.leads,
      state.suppression,
      state.config,
      today,
      weekend
    );
    return {
      leads: state.leads.length,
      researchPending: state.leads.filter(
        (l) => l.status === 'NEW' || l.status === 'REVIEW'
      ).length,
      readyToSend: seq.eligible.length,
      suppression: state.suppression.length,
    };
  }, [state.leads, state.suppression, state.config]);

  const handleAddLead = (lead: Lead) => {
    setState((prev) => ({ ...prev, leads: [lead, ...prev.leads] }));
  };

  const handleImportLeads = (incoming: Lead[]) => {
    setState((prev) => {
      const existingIds = new Set(prev.leads.map((l) => l.lead_id));
      const deduped = incoming.map((lead, idx) =>
        existingIds.has(lead.lead_id)
          ? { ...lead, lead_id: `${lead.lead_id}-${idx + 1}` }
          : lead
      );
      return { ...prev, leads: [...deduped, ...prev.leads] };
    });
  };

  const handleUpdateLead = (leadId: string, changes: Partial<Lead>) => {
    setState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) => (l.lead_id === leadId ? { ...l, ...changes } : l)),
    }));
  };

  const handleDeleteLead = (leadId: string) => {
    setState((prev) => ({
      ...prev,
      leads: prev.leads.filter((l) => l.lead_id !== leadId),
    }));
  };

  const handleAppendResearchLog = (entry: ResearchLogEntry) => {
    setState((prev) => ({
      ...prev,
      researchLogs: [entry, ...prev.researchLogs].slice(0, 50),
    }));
  };

  const handleApplySendBatch = (
    updates: Array<{ leadId: string; changes: Partial<Lead> }>,
    logs: SendLogEntry[]
  ) => {
    setState((prev) => {
      const updateMap = new Map(updates.map((u) => [u.leadId, u.changes]));
      return {
        ...prev,
        leads: prev.leads.map((l) => {
          const patch = updateMap.get(l.lead_id);
          return patch ? { ...l, ...patch } : l;
        }),
        sendLogs: [...logs, ...prev.sendLogs].slice(0, 100),
      };
    });
  };

  const handleApplyInboxMatches = (
    updates: Array<{ leadId: string; changes: Partial<Lead> }>,
    newSuppressions: SuppressionEntry[]
  ) => {
    setState((prev) => {
      const updateMap = new Map(updates.map((u) => [u.leadId, u.changes]));
      const existingBlocked = new Set(prev.suppression.map((s) => s.email.toLowerCase()));
      const additions = newSuppressions.filter(
        (item) => !existingBlocked.has(item.email.toLowerCase())
      );
      return {
        ...prev,
        leads: prev.leads.map((l) => {
          const patch = updateMap.get(l.lead_id);
          return patch ? { ...l, ...patch } : l;
        }),
        suppression: [...additions, ...prev.suppression],
      };
    });
  };

  const handleAddInboxMessage = (msg: InboxMessage) => {
    setState((prev) => ({
      ...prev,
      inboxMessages: [msg, ...prev.inboxMessages],
    }));
  };

  const handleAddSuppression = (entry: SuppressionEntry) => {
    setState((prev) => ({
      ...prev,
      suppression: [entry, ...prev.suppression],
    }));
  };

  const handleRemoveSuppression = (email: string) => {
    setState((prev) => ({
      ...prev,
      suppression: prev.suppression.filter((s) => s.email !== email),
    }));
  };

  const handleResetDemoData = () => {
    const today = formatDateInTz(new Date(), DEFAULT_CONFIG.TZ);
    setState({
      leads: createSeedLeads(today),
      suppression: createSeedSuppression(today),
      config: DEFAULT_CONFIG,
      sendLogs: [],
      researchLogs: [],
      inboxMessages: createSampleInboxMessages(today),
    });
  };

  const meta = VIEW_META[activeView];

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      <Sidebar
        activeView={activeView}
        onSelect={setActiveView}
        counts={counts}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        timezone={state.config.TZ}
        dailyLimit={state.config.DAILY_LIMIT}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-surface border-b border-border-hairline px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 -ml-1.5 text-ink-secondary hover:text-ink rounded-md cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight text-ink truncate">
                {meta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveView('leads');
                setAddModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add lead</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1280px] w-full">
          <p className="text-sm text-ink-muted mb-6">{meta.subtitle}</p>

          {activeView === 'leads' && (
            <LeadsView
              leads={state.leads}
              eligibleTodayCount={counts.readyToSend}
              onAddLead={handleAddLead}
              onImportLeads={handleImportLeads}
              onUpdateLead={handleUpdateLead}
              onDeleteLead={handleDeleteLead}
              addModalOpen={addModalOpen}
              onOpenAddModal={() => setAddModalOpen(true)}
              onCloseAddModal={() => setAddModalOpen(false)}
            />
          )}

          {activeView === 'research' && (
            <ResearchView
              leads={state.leads}
              config={state.config}
              integrationStatus={integrationStatus}
              researchLogs={state.researchLogs}
              onAppendLog={handleAppendResearchLog}
              onUpdateLead={handleUpdateLead}
            />
          )}

          {activeView === 'sequence' && (
            <SequenceView
              leads={state.leads}
              suppression={state.suppression}
              config={state.config}
              sendLogs={state.sendLogs}
              inboxMessages={state.inboxMessages}
              onAddInboxMessage={handleAddInboxMessage}
              onApplySendBatch={handleApplySendBatch}
              onApplyInboxMatches={handleApplyInboxMatches}
            />
          )}

          {activeView === 'suppression' && (
            <SuppressionView
              entries={state.suppression}
              timezone={state.config.TZ}
              onAdd={handleAddSuppression}
              onRemove={handleRemoveSuppression}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              config={state.config}
              onChangeConfig={(next) => setState((prev) => ({ ...prev, config: next }))}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
