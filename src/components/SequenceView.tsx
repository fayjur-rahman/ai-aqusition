import { useMemo, useState } from 'react';
import { Inbox, Play } from 'lucide-react';
import {
  LEAD_STATUS_LABELS,
  type EngineConfig,
  type InboxMessage,
  type Lead,
  type LeadStatus,
  type SendLogEntry,
  type SuppressionEntry,
} from '../types';
import {
  STEP_GAPS_DAYS,
  addDaysToDateString,
  buildEmailMessage,
  classifyInboxMatch,
  evaluateSequenceQueue,
  formatDateInTz,
  isWeekendInTz,
} from '../utils/engine';
import { STATUS_TEXT_CLASS } from './statusStyle';

interface SequenceViewProps {
  leads: Lead[];
  suppression: SuppressionEntry[];
  config: EngineConfig;
  sendLogs: SendLogEntry[];
  inboxMessages: InboxMessage[];
  onAddInboxMessage: (msg: InboxMessage) => void;
  onApplySendBatch: (
    updates: Array<{ leadId: string; changes: Partial<Lead> }>,
    logs: SendLogEntry[]
  ) => void;
  onApplyInboxMatches: (
    updates: Array<{ leadId: string; changes: Partial<Lead> }>,
    newSuppressions: SuppressionEntry[]
  ) => void;
}

export function SequenceView({
  leads,
  suppression,
  config,
  sendLogs,
  inboxMessages,
  onAddInboxMessage,
  onApplySendBatch,
  onApplyInboxMatches,
}: SequenceViewProps) {
  const now = new Date();
  const today = formatDateInTz(now, config.TZ);
  const actualWeekend = isWeekendInTz(now, config.TZ);

  const [simulateWeekday, setSimulateWeekday] = useState(actualWeekend);
  const [selectedLeadId, setSelectedLeadId] = useState<string>('');
  const [inboxResult, setInboxResult] = useState<string>('');

  const [simFrom, setSimFrom] = useState('');
  const [simSubject, setSimSubject] = useState('Re: ops help');
  const [simBody, setSimBody] = useState('No thanks, please remove me.');

  const effectiveWeekend = actualWeekend && !simulateWeekday;

  const evaluation = useMemo(
    () => evaluateSequenceQueue(leads, suppression, config, today, effectiveWeekend),
    [leads, suppression, config, today, effectiveWeekend]
  );

  const previewLead =
    evaluation.eligible.find((l) => l.lead_id === selectedLeadId) ||
    evaluation.eligible[0] ||
    null;

  const previewMessage = previewLead
    ? buildEmailMessage(previewLead, previewLead.step, config)
    : null;

  const handleRunSequence = () => {
    if (evaluation.eligible.length === 0) return;
    const isDryRun = !config.SEND_ENABLED;
    const timestamp = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const logs: SendLogEntry[] = [];
    const updates: Array<{ leadId: string; changes: Partial<Lead> }> = [];

    for (const lead of evaluation.eligible) {
      const step = Number(lead.step || 0);
      const msg = buildEmailMessage(lead, step, config);

      logs.push({
        id: `${lead.lead_id}-${Date.now()}-${step}`,
        timestamp,
        lead_id: lead.lead_id,
        company: lead.company,
        email: lead.email,
        step: step + 1,
        mode: isDryRun ? 'DRY_RUN' : 'QUEUED',
        subject: msg.subject,
        body: msg.body,
      });

      if (!isDryRun) {
        const gap = STEP_GAPS_DAYS[step] ?? 0;
        const nextStatus = `SENT${step + 1}` as LeadStatus;
        updates.push({
          leadId: lead.lead_id,
          changes: {
            status: nextStatus,
            step: step + 1,
            last_sent: today,
            next_due: gap ? addDaysToDateString(today, gap) : '',
            notes: gap ? `Queued step ${step + 1}` : 'Sequence complete',
          },
        });
      }
    }

    onApplySendBatch(updates, logs);
  };

  const handleScanInbox = () => {
    const candidates = leads.filter(
      (l) =>
        Boolean(l.email) &&
        (['READY', 'SENT1', 'SENT2', 'SENT3'] as LeadStatus[]).includes(l.status)
    );
    const updates: Array<{ leadId: string; changes: Partial<Lead> }> = [];
    const newSuppressions: SuppressionEntry[] = [];

    for (const lead of candidates) {
      const match = classifyInboxMatch(lead, inboxMessages);
      if (match) {
        updates.push({
          leadId: lead.lead_id,
          changes: {
            status: match.status,
            next_due: '',
            notes: `Inbox rule: ${match.reason} from ${match.message.from}`,
          },
        });
        if (match.status === 'BOUNCED' || match.status === 'UNSUB') {
          newSuppressions.push({
            email: lead.email.toLowerCase(),
            reason: match.reason,
            date: today,
          });
        }
      }
    }

    if (updates.length === 0) {
      setInboxResult('No active leads matched bounces, replies, or opt-outs in the simulated inbox.');
    } else {
      onApplyInboxMatches(updates, newSuppressions);
      setInboxResult(
        `Updated ${updates.length} lead${updates.length === 1 ? '' : 's'} and added ${newSuppressions.length} suppression entr${newSuppressions.length === 1 ? 'y' : 'ies'}.`
      );
    }
  };

  const handleAddSimulatedMsg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!simFrom.trim() || !simBody.trim()) return;
    onAddInboxMessage({
      id: `msg-${Date.now()}`,
      from: simFrom.trim().toLowerCase(),
      subject: simSubject.trim() || 'Re: ops help',
      body: simBody.trim(),
      receivedAt: today,
    });
    setSimFrom('');
    setInboxResult('Message added. Click "Check inbox rules" to classify leads.');
  };

  return (
    <div className="space-y-6">
      {/* Control Banner */}
      <div className="bg-surface border border-border-hairline rounded-lg p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Daily outreach queue
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Today <span className="font-mono tabular-nums">{today}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              Mode <span className="font-medium text-ink-secondary">{config.SEND_ENABLED ? 'Advance sequence' : 'Dry run'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="tabular-nums">{evaluation.eligible.length}</span> of{' '}
              <span className="tabular-nums">{config.DAILY_LIMIT}</span> daily cap
              <span className="mx-1.5" aria-hidden="true">·</span>
              Follow-ups prioritized first
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {actualWeekend && (
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateWeekday}
                  onChange={(e) => setSimulateWeekday(e.target.checked)}
                  className="rounded border-border-strong accent-teal-700"
                />
                <span>Preview weekday run</span>
              </label>
            )}

            <button
              type="button"
              disabled={evaluation.eligible.length === 0}
              onClick={handleRunSequence}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>
                {config.SEND_ENABLED
                  ? `Queue & advance (${evaluation.eligible.length})`
                  : `Run dry preview (${evaluation.eligible.length})`}
              </span>
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs text-ink-muted">
          Emails are not dispatched from the browser. When SEND_ENABLED is enabled in Settings, running this advances lead steps with the exact 3 / 5 / 0 day cadence so you can export or mirror your live Gmail Apps Script.
        </p>
      </div>

      {/* Queue + Preview Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-surface border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-border-hairline flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Eligible today</h3>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {evaluation.eligible.length} queued
            </span>
          </div>

          <div className="divide-y divide-border-hairline">
            {evaluation.eligible.map((lead) => {
              const selected = previewLead?.lead_id === lead.lead_id;
              return (
                <button
                  key={lead.lead_id}
                  type="button"
                  onClick={() => setSelectedLeadId(lead.lead_id)}
                  className={`w-full text-left px-6 py-3.5 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                    selected ? 'bg-accent-soft/75' : 'hover:bg-canvas/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink truncate">
                      {lead.company}
                    </div>
                    <div className="font-mono text-xs text-ink-muted truncate mt-0.5">
                      {lead.email}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-xs ${STATUS_TEXT_CLASS[lead.status]}`}>
                      {LEAD_STATUS_LABELS[lead.status]}
                    </div>
                    <div className="font-mono text-[11px] text-ink-muted tabular-nums">
                      Will send step {lead.step + 1}
                    </div>
                  </div>
                </button>
              );
            })}

            {evaluation.eligible.length === 0 && (
              <div className="py-10 px-6 text-center text-xs text-ink-muted">
                {effectiveWeekend
                  ? 'Weekend pause is active (Saturday–Sunday). Toggle "Preview weekday run" to inspect Monday’s queue.'
                  : 'No leads are currently eligible for today’s send window.'}
              </div>
            )}
          </div>

          {evaluation.skipped.length > 0 && (
            <div className="border-t border-border-hairline">
              <div className="px-6 py-2.5 bg-canvas/70 text-[12px] font-medium text-ink-muted">
                Held back by guards ({evaluation.skipped.length})
              </div>
              <div className="divide-y divide-border-hairline">
                {evaluation.skipped.map(({ lead, reason }) => (
                  <div
                    key={lead.lead_id}
                    className="px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs"
                  >
                    <span className="text-ink-secondary font-medium">{lead.company}</span>
                    <span className="text-ink-muted">{reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Message Preview */}
        <div className="xl:col-span-5 bg-surface border border-border-hairline rounded-lg p-6">
          <h3 className="text-sm font-semibold text-ink">Message preview</h3>
          {previewLead && previewMessage ? (
            <div className="mt-4 space-y-4">
              <div className="text-xs space-y-1.5 pb-4 border-b border-border-hairline">
                <div className="flex gap-2">
                  <span className="text-ink-muted w-16 shrink-0">To</span>
                  <span className="font-mono text-ink truncate">{previewLead.email}</span>
                </div>
                <div className="flex gap-2">
                  <span className="text-ink-muted w-16 shrink-0">Step</span>
                  <span className="font-mono tabular-nums text-ink">
                    {previewLead.step + 1} of 3
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="text-ink-muted w-16 shrink-0">Subject</span>
                  <span className="font-medium text-ink">{previewMessage.subject}</span>
                </div>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink-secondary">
                {previewMessage.body}
              </pre>
            </div>
          ) : (
            <p className="mt-3 text-xs text-ink-muted">
              Select an eligible lead from the queue to inspect the rendered subject line, AI opener, and CAN-SPAM footer.
            </p>
          )}
        </div>
      </div>

      {/* Inbox Classifier Simulator */}
      <div className="bg-surface border border-border-hairline rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Inbox reply & bounce classifier</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Test the exact Apps Script detection rules for mailer-daemon bounces, opt-out keywords (no, stop, unsubscribe, remove), and domain replies.
            </p>
          </div>
          <button
            type="button"
            onClick={handleScanInbox}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Inbox className="h-3.5 w-3.5" />
            <span>Check inbox rules</span>
          </button>
        </div>

        {inboxResult && (
          <p className="mt-3 text-xs font-medium text-teal-800 bg-accent-soft border border-teal-200 rounded-md px-3 py-2">
            {inboxResult}
          </p>
        )}

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="divide-y divide-border-hairline border border-border-hairline rounded-md">
            {inboxMessages.map((msg) => (
              <div key={msg.id} className="p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-ink truncate">{msg.from}</span>
                  <span className="font-mono text-ink-muted shrink-0">{msg.receivedAt}</span>
                </div>
                <div className="font-medium text-ink-secondary">{msg.subject}</div>
                <p className="text-ink-muted leading-relaxed">{msg.body}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddSimulatedMsg} className="space-y-3">
            <div>
              <label htmlFor="sim-from" className="block text-xs font-medium text-ink-secondary mb-1">
                From address
              </label>
              <input
                id="sim-from"
                type="text"
                value={simFrom}
                onChange={(e) => setSimFrom(e.target.value)}
                placeholder="hannah@cedarandloom.example.com"
                className="w-full px-3 py-1.5 text-sm font-mono border border-border-hairline rounded-md focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sim-subject" className="block text-xs font-medium text-ink-secondary mb-1">
                Subject
              </label>
              <input
                id="sim-subject"
                type="text"
                value={simSubject}
                onChange={(e) => setSimSubject(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sim-body" className="block text-xs font-medium text-ink-secondary mb-1">
                Message body
              </label>
              <textarea
                id="sim-body"
                rows={2}
                value={simBody}
                onChange={(e) => setSimBody(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink cursor-pointer"
            >
              Add test message
            </button>
          </form>
        </div>
      </div>

      {/* Run Log */}
      {sendLogs.length > 0 && (
        <div className="bg-surface border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-6 py-3.5 border-b border-border-hairline">
            <h3 className="text-sm font-semibold text-ink">Run history</h3>
          </div>
          <div className="divide-y divide-border-hairline">
            {sendLogs.map((log) => (
              <div key={log.id} className="px-6 py-3.5 text-xs space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-mono tabular-nums text-ink-muted">{log.timestamp}</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className={log.mode === 'DRY_RUN' ? 'text-amber-700 font-medium' : 'text-teal-700 font-medium'}>
                    {log.mode === 'DRY_RUN' ? 'Dry run' : 'Queued'}
                  </span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-medium text-ink">{log.company}</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-mono text-ink-secondary">{log.email}</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-mono tabular-nums text-ink-muted">Step {log.step}</span>
                </div>
                <div className="text-ink-secondary font-medium">{log.subject}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
