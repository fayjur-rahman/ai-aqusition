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

const STORAGE_KEY = 'outreach_ledger_state_v2';

interface StoredState {
  leads: Lead[];
  suppression: SuppressionEntry[];
  config: EngineConfig;
  sendLogs: SendLogEntry[];
  researchLogs: ResearchLogEntry[];
  inboxMessages: InboxMessage[];
  isDemoData: boolean;
}

function createEmptyState(config: EngineConfig = DEFAULT_CONFIG): StoredState {
  return {
    leads: [],
    suppression: [],
    config,
    sendLogs: [],
    researchLogs: [],
    inboxMessages: [],
    isDemoData: false,
  };
}

function loadInitialState(): StoredState {
  const fallback = createEmptyState(DEFAULT_CONFIG);

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return {
      leads: Array.isArray(parsed.leads) ? parsed.leads : [],
      suppression: Array.isArray(parsed.suppression) ? parsed.suppression : [],
      config: parsed.config ? { ...DEFAULT_CONFIG, ...parsed.config } : DEFAULT_CONFIG,
      sendLogs: Array.isArray(parsed.sendLogs) ? parsed.sendLogs : [],
      researchLogs: Array.isArray(parsed.researchLogs) ? parsed.researchLogs : [],
      inboxMessages: Array.isArray(parsed.inboxMessages) ? parsed.inboxMessages : [],
      isDemoData: Boolean(parsed.isDemoData),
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
  // Held strictly in memory; never written to localStorage or exports.
  const [appPassword, setAppPassword] = useState('');
  const [integrationStatus, setIntegrationStatus] = useState<ServerIntegrationStatus>({
    geminiConfigured: false,
    reoonConfigured: false,
    appPasswordRequired: false,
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
      .then((data: Partial<ServerIntegrationStatus> | null) => {
        if (active && data) {
          setIntegrationStatus({
            geminiConfigured: Boolean(data.geminiConfigured),
            reoonConfigured: Boolean(data.reoonConfigured),
            appPasswordRequired: Boolean(data.appPasswordRequired),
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

  const suppressedEmails = useMemo(
    () => state.suppression.map((s) => s.email),
    [state.suppression]
  );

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

  const handleRetryNoEmailLeads = () => {
    setState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) =>
        l.status === 'NO_EMAIL' ? { ...l, status: 'NEW' } : l
      ),
    }));
  };

  const handleAppendResearchLog = (entry: ResearchLogEntry) => {
    setState((prev) => ({
      ...prev,
      researchLogs: [entry, ...prev.researchLogs].slice(0, 50),
    }));
  };

  const handleAppendSendLogs = (logs: SendLogEntry[]) => {
    setState((prev) => ({
      ...prev,
      sendLogs: [...logs, ...prev.sendLogs].slice(0, 100),
    }));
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

  const handleLoadDemoData = () => {
    const today = formatDateInTz(new Date(), state.config.TZ);
    setState((prev) => ({
      ...prev,
      leads: createSeedLeads(today),
      suppression: createSeedSuppression(today),
      sendLogs: [],
      researchLogs: [],
      inboxMessages: createSampleInboxMessages(today),
      isDemoData: true,
    }));
  };

  const handleClearDemoData = () => {
    setState((prev) => createEmptyState(prev.config));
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

          <div className="flex items-center gap-3 shrink-0">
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
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <p className="text-sm text-ink-muted">{meta.subtitle}</p>
            {state.isDemoData && (
              <div className="flex items-center gap-3 text-xs">
                <span className="text-amber-800 font-medium">Demo data loaded</span>
                <button
                  type="button"
                  onClick={handleClearDemoData}
                  className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-md bg-surface hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear demo data
                </button>
              </div>
            )}
          </div>

          {activeView === 'leads' && (
            <LeadsView
              leads={state.leads}
              suppressedEmails={suppressedEmails}
              appPassword={appPassword}
              eligibleTodayCount={counts.readyToSend}
              isDemoData={state.isDemoData}
              onAddLead={handleAddLead}
              onImportLeads={handleImportLeads}
              onUpdateLead={handleUpdateLead}
              onDeleteLead={handleDeleteLead}
              onLoadDemoData={handleLoadDemoData}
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
              appPassword={appPassword}
              researchLogs={state.researchLogs}
              onAppendLog={handleAppendResearchLog}
              onUpdateLead={handleUpdateLead}
              onRetryNoEmailLeads={handleRetryNoEmailLeads}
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
              onAppendSendLogs={handleAppendSendLogs}
              onApplyInboxMatches={handleApplyInboxMatches}
            />
          )}

          {activeView === 'suppression' && (
            <SuppressionView
              entries={state.suppression}
              timezone={state.config.TZ}
              isDemoData={state.isDemoData}
              onAdd={handleAddSuppression}
              onRemove={handleRemoveSuppression}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              config={state.config}
              appPassword={appPassword}
              onChangeAppPassword={setAppPassword}
              isDemoData={state.isDemoData}
              onChangeConfig={(next) => setState((prev) => ({ ...prev, config: next }))}
              onLoadDemoData={handleLoadDemoData}
              onClearDemoData={handleClearDemoData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
