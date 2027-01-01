import { useState } from 'react';
import { Check, Loader2, Play, RotateCcw, XCircle } from 'lucide-react';
import {
  LEAD_STATUS_LABELS,
  type EngineConfig,
  type Lead,
  type LeadStatus,
  type ResearchLogEntry,
  type ServerIntegrationStatus,
} from '../types';
import { STATUS_TEXT_CLASS } from './statusStyle';

interface ResearchViewProps {
  leads: Lead[];
  config: EngineConfig;
  integrationStatus: ServerIntegrationStatus;
  appPassword: string;
  researchLogs: ResearchLogEntry[];
  onAppendLog: (entry: ResearchLogEntry) => void;
  onUpdateLead: (leadId: string, changes: Partial<Lead>) => void;
  onRetryNoEmailLeads: () => void;
}

export function ResearchView({
  leads,
  config,
  integrationStatus,
  appPassword,
  researchLogs,
  onAppendLog,
  onUpdateLead,
  onRetryNoEmailLeads,
}: ResearchViewProps) {
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pastedLeadId, setPastedLeadId] = useState<string>('');
  const [pastedText, setPastedText] = useState('');
  const [testingSingle, setTestingSingle] = useState(false);

  const newLeads = leads.filter((l) => l.status === 'NEW' && l.website);
  const noEmailCount = leads.filter((l) => l.status === 'NO_EMAIL').length;
  const batchQueue = newLeads.slice(0, Math.max(1, config.RESEARCH_LIMIT));
  const reviewQueue = leads.filter((l) => l.status === 'REVIEW');

  const selectedTestLead =
    newLeads.find((l) => l.lead_id === pastedLeadId) || newLeads[0] || null;

  const runResearchRequest = async (lead: Lead, manualText = '') => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (appPassword) {
      headers['X-App-Password'] = appPassword;
    }
    const res = await fetch('/api/research', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        website: lead.website,
        existingEmail: lead.email,
        model: config.GEMINI_MODEL,
        requireReview: config.REQUIRE_REVIEW,
        pastedText: manualText || undefined,
      }),
    });

    const data = (await res.json()) as {
      error?: string;
      outcome?: LeadStatus | 'RETRY';
      email?: string;
      source?: string;
      verification?: string;
      ai_line?: string;
      message?: string;
      notes?: string;
    };

    if (!res.ok) {
      throw new Error(data.error || `Research request failed (${res.status})`);
    }

    const timestamp = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    if (data.outcome === 'RETRY') {
      onUpdateLead(lead.lead_id, {
        email: data.email || lead.email,
        notes: data.notes || 'verify failed, will retry',
      });
    } else if (data.outcome) {
      onUpdateLead(lead.lead_id, {
        email: data.email || lead.email,
        ai_line: data.ai_line || '',
        status: data.outcome,
        step: data.outcome === 'READY' || data.outcome === 'REVIEW' ? 0 : lead.step,
        notes: data.notes || lead.notes,
      });
    }

    onAppendLog({
      lead_id: lead.lead_id,
      company: lead.company,
      website: lead.website,
      outcome: data.outcome || 'ERROR',
      email: data.email || lead.email,
      source: data.source || '',
      verification: data.verification || '—',
      ai_line: data.ai_line || '',
      message: data.message || '',
      timestamp,
    });
  };

  const handleRunBatch = async () => {
    if (!batchQueue.length || running) return;
    setRunning(true);
    setErrorMsg('');
    try {
      for (const lead of batchQueue) {
        await runResearchRequest(lead);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Batch research failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleTestWithCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTestLead) return;
    if (!pastedText.trim()) {
      setErrorMsg('Paste sample homepage or contact page text first.');
      return;
    }
    setTestingSingle(true);
    setErrorMsg('');
    try {
      await runResearchRequest(selectedTestLead, pastedText.trim());
      setPastedText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Research test failed.');
    } finally {
      setTestingSingle(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-surface border border-border-hairline rounded-lg p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-ink">Research queue</h2>
            <p className="mt-1 text-xs text-ink-muted">
              <span className="tabular-nums">{newLeads.length}</span> new {newLeads.length === 1 ? 'lead' : 'leads'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              Batch limit <span className="font-mono tabular-nums">{config.RESEARCH_LIMIT}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              Model <span className="font-mono">{config.GEMINI_MODEL}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              {integrationStatus.geminiConfigured ? 'Gemini ready' : 'Gemini key unset'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {integrationStatus.reoonConfigured ? 'Reoon active' : 'Reoon optional (unset)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={noEmailCount === 0 || running}
              onClick={onRetryNoEmailLeads}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retry no-email leads ({noEmailCount})</span>
            </button>

            <button
              type="button"
              disabled={batchQueue.length === 0 || running}
              onClick={handleRunBatch}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              {running ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Researching...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Run batch ({batchQueue.length})</span>
                </>
              )}
            </button>
          </div>
        </div>

        {integrationStatus.appPasswordRequired && !appPassword && (
          <div className="mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-4 py-2.5">
            An app password is required for research requests. Enter it under Settings (kept in memory only).
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-4 py-3"
          >
            {errorMsg}
          </div>
        )}

        {batchQueue.length > 0 ? (
          <div className="mt-5 border-t border-border-hairline divide-y divide-border-hairline">
            {batchQueue.map((lead) => (
              <div key={lead.lead_id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                <div>
                  <span className="font-medium text-ink">{lead.company}</span>
                  <span className="mx-2 text-ink-muted" aria-hidden="true">·</span>
                  <span className="font-mono text-xs text-ink-muted">{lead.website}</span>
                </div>
                <span className="text-xs text-ink-muted font-mono">
                  {lead.email || 'Lookup on site'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 pt-4 border-t border-border-hairline text-xs text-ink-muted">
            No leads currently have status New with a website URL. Add a lead to queue another research batch.
          </p>
        )}
      </div>

      {/* Review Queue */}
      <div className="bg-surface border border-border-hairline rounded-lg">
        <div className="px-6 py-4 border-b border-border-hairline flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-ink">Draft review queue</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Edit opening lines before moving stores to Ready for daily outreach.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-ink-muted">
            {reviewQueue.length} pending
          </span>
        </div>

        <div className="divide-y divide-border-hairline">
          {reviewQueue.map((lead) => (
            <div key={lead.lead_id} className="p-6 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <div>
                  <span className="font-medium text-sm text-ink">{lead.company}</span>
                  <span className="mx-2 text-ink-muted text-xs" aria-hidden="true">·</span>
                  <span className="font-mono text-xs text-ink-muted">{lead.email || 'No email'}</span>
                </div>
                <span className="text-xs text-ink-muted">{lead.notes || 'Pending review'}</span>
              </div>

              <div>
                <label
                  htmlFor={`review-line-${lead.lead_id}`}
                  className="sr-only"
                >
                  AI opening line for {lead.company}
                </label>
                <textarea
                  id={`review-line-${lead.lead_id}`}
                  rows={2}
                  value={lead.ai_line}
                  onChange={(e) =>
                    onUpdateLead(lead.lead_id, { ai_line: e.target.value })
                  }
                  placeholder="Write one factual sentence (max 25 words) about store operations."
                  className="w-full px-3 py-2 text-sm leading-relaxed border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLead(lead.lead_id, {
                      status: 'READY',
                      step: 0,
                      notes: lead.notes || 'Approved for send',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Approve to Ready</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLead(lead.lead_id, {
                      status: 'NO_EMAIL',
                      notes: 'Skipped during review',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Skip store</span>
                </button>
              </div>
            </div>
          ))}

          {reviewQueue.length === 0 && (
            <div className="py-10 px-6 text-center text-xs text-ink-muted">
              No drafts waiting for review. Approved stores appear in the Sequence queue.
            </div>
          )}
        </div>
      </div>

      {/* Paste Store Copy Tester */}
      <div className="bg-surface border border-border-hairline rounded-lg p-6">
        <h2 className="text-base font-semibold text-ink">Test with pasted site text</h2>
        <p className="mt-1 text-xs text-ink-muted">
          If a storefront blocks automated requests, paste its homepage or contact copy here to run the exact Gemini prompt and email extraction rules.
        </p>

        {selectedTestLead ? (
          <form onSubmit={handleTestWithCopy} className="mt-4 space-y-4">
            <div className="max-w-sm">
              <label htmlFor="paste-lead" className="block text-xs font-medium text-ink-secondary mb-1">
                Target lead (New)
              </label>
              <select
                id="paste-lead"
                value={selectedTestLead.lead_id}
                onChange={(e) => setPastedLeadId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md bg-surface focus:border-accent focus:outline-none"
              >
                {newLeads.map((l) => (
                  <option key={l.lead_id} value={l.lead_id}>
                    {l.company} ({l.website})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="paste-copy" className="block text-xs font-medium text-ink-secondary mb-1">
                Website text
              </label>
              <textarea
                id="paste-copy"
                rows={4}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste store description, shipping policy, product listings, and contact email..."
                className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={testingSingle}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {testingSingle ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <span>Generate AI line</span>
              )}
            </button>
          </form>
        ) : (
          <p className="mt-4 text-xs text-ink-muted">
            Add a lead with status New to test pasted store copy.
          </p>
        )}
      </div>

      {/* Recent research log */}
      {researchLogs.length > 0 && (
        <div className="bg-surface border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-6 py-3.5 border-b border-border-hairline">
            <h3 className="text-sm font-semibold text-ink">Recent research runs</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[640px]">
              <thead>
                <tr className="border-b border-border-hairline bg-canvas/70 text-ink-muted">
                  <th className="py-2 px-4">Time</th>
                  <th className="py-2 px-3">Company</th>
                  <th className="py-2 px-3">Outcome</th>
                  <th className="py-2 px-3">Email</th>
                  <th className="py-2 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {researchLogs.map((log, idx) => (
                  <tr key={`${log.lead_id}-${idx}`}>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-ink">{log.company}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={
                          log.outcome === 'ERROR' || log.outcome === 'RETRY'
                            ? 'text-red-700 font-medium'
                            : STATUS_TEXT_CLASS[log.outcome]
                        }
                      >
                        {log.outcome === 'ERROR'
                          ? 'Error'
                          : log.outcome === 'RETRY'
                          ? 'Retry'
                          : LEAD_STATUS_LABELS[log.outcome]}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-ink-secondary">
                      <div>{log.email || '—'}</div>
                      {log.source && (
                        <div className="text-[11px] text-ink-muted font-sans mt-0.5">
                          from {log.source}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-ink-secondary">
                      {log.ai_line || log.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
