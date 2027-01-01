import { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LEAD_STATUS_LABELS,
  LEAD_STATUS_ORDER,
  type Lead,
  type LeadStatus,
} from '../types';
import { parseLeadsCsv, safeHttpUrl, serializeLeadsCsv } from '../utils/engine';
import { STATUS_TEXT_CLASS } from './statusStyle';
import { FindStoresPanel } from './FindStoresPanel';

interface LeadsViewProps {
  leads: Lead[];
  suppressedEmails: string[];
  appPassword: string;
  eligibleTodayCount: number;
  isDemoData: boolean;
  onAddLead: (lead: Lead) => void;
  onImportLeads: (leads: Lead[]) => void;
  onUpdateLead: (leadId: string, changes: Partial<Lead>) => void;
  onDeleteLead: (leadId: string) => void;
  onLoadDemoData: () => void;
  addModalOpen: boolean;
  onCloseAddModal: () => void;
  onOpenAddModal: () => void;
}

type StatusFilter = 'ALL' | 'NEW' | 'REVIEW' | 'READY' | 'SENT' | 'REPLIED' | 'STOPPED';

const FILTER_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'NEW', label: 'New' },
  { id: 'REVIEW', label: 'Review' },
  { id: 'READY', label: 'Ready' },
  { id: 'SENT', label: 'Sent' },
  { id: 'REPLIED', label: 'Replied' },
  { id: 'STOPPED', label: 'Held' },
];

function matchesFilter(status: LeadStatus, filter: StatusFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'NEW') return status === 'NEW';
  if (filter === 'REVIEW') return status === 'REVIEW';
  if (filter === 'READY') return status === 'READY';
  if (filter === 'SENT') return status === 'SENT1' || status === 'SENT2' || status === 'SENT3';
  if (filter === 'REPLIED') return status === 'REPLIED';
  return status === 'NO_EMAIL' || status === 'INVALID' || status === 'BOUNCED' || status === 'UNSUB';
}

function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function LeadsView({
  leads,
  suppressedEmails,
  appPassword,
  eligibleTodayCount,
  isDemoData,
  onAddLead,
  onImportLeads,
  onUpdateLead,
  onDeleteLead,
  onLoadDemoData,
  addModalOpen,
  onCloseAddModal,
  onOpenAddModal,
}: LeadsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const [newCompany, setNewCompany] = useState('');
  const [newWebsite, setNewWebsite] = useState('');
  const [newCountry, setNewCountry] = useState('US');
  const [newFirstName, setNewFirstName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [formError, setFormError] = useState('');

  const [csvDraft, setCsvDraft] = useState('');
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [importNotice, setImportNotice] = useState<string>('');

  const selectedLead = useMemo(
    () => leads.find((l) => l.lead_id === selectedLeadId) || null,
    [leads, selectedLeadId]
  );

  const summary = useMemo(() => {
    const review = leads.filter((l) => l.status === 'REVIEW').length;
    const sent = leads.filter((l) => l.status === 'SENT1' || l.status === 'SENT2' || l.status === 'SENT3').length;
    const replied = leads.filter((l) => l.status === 'REPLIED').length;
    return { total: leads.length, review, sent, replied };
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (!matchesFilter(lead.status, statusFilter)) return false;
      if (!q) return true;
      return (
        lead.company.toLowerCase().includes(q) ||
        lead.email.toLowerCase().includes(q) ||
        lead.website.toLowerCase().includes(q) ||
        lead.first_name.toLowerCase().includes(q) ||
        lead.lead_id.toLowerCase().includes(q)
      );
    });
  }, [leads, search, statusFilter]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany.trim()) {
      setFormError('Enter a company or store name.');
      return;
    }
    if (!newWebsite.trim()) {
      setFormError('Enter the store website URL.');
      return;
    }
    const normalizedUrl = safeHttpUrl(newWebsite);
    if (!normalizedUrl) {
      setFormError('Enter a valid http or https website URL.');
      return;
    }

    const nextNumber = leads.length + 101;
    const id = `L-${nextNumber}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
    onAddLead({
      lead_id: id,
      company: newCompany.trim(),
      website: normalizedUrl,
      country: (newCountry.trim() || 'US').toUpperCase(),
      first_name: newFirstName.trim(),
      email: newEmail.trim().toLowerCase(),
      status: 'NEW',
      ai_line: '',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: newNotes.trim(),
    });
    setNewCompany('');
    setNewWebsite('');
    setNewCountry('US');
    setNewFirstName('');
    setNewEmail('');
    setNewNotes('');
    setFormError('');
    onCloseAddModal();
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvDraft(String(reader.result || ''));
      setCsvErrors([]);
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { leads: parsed, errors, skipped } = parseLeadsCsv(csvDraft, {
      existingEmails: leads.map((l) => l.email),
      suppressedEmails,
    });

    const reasons: string[] = [];
    if (skipped.duplicatesExisting > 0) {
      reasons.push(`${skipped.duplicatesExisting} already in Leads`);
    }
    if (skipped.duplicatesInFile > 0) {
      reasons.push(`${skipped.duplicatesInFile} duplicate in file`);
    }
    if (skipped.suppressed > 0) {
      reasons.push(`${skipped.suppressed} in Suppression`);
    }
    if (skipped.empty > 0) {
      reasons.push(`${skipped.empty} empty`);
    }

    if (!parsed.length) {
      setCsvErrors(
        errors.length
          ? [
              skipped.total > 0
                ? `Skipped ${skipped.total} row${skipped.total === 1 ? '' : 's'} (${reasons.join(', ')}).`
                : 'No valid leads found in CSV.',
              ...errors.slice(0, 8),
            ]
          : ['No valid leads found in CSV.']
      );
      return;
    }

    onImportLeads(parsed);
    const skippedSuffix =
      skipped.total > 0
        ? ` Skipped ${skipped.total} (${reasons.join(', ')}).`
        : '';
    setImportNotice(
      `Imported ${parsed.length} lead${parsed.length === 1 ? '' : 's'}.${skippedSuffix}`
    );
    setCsvDraft('');
    setCsvErrors([]);
    setImportOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-border-hairline rounded-lg bg-surface divide-x divide-y lg:divide-y-0 divide-border-hairline">
        <div className="px-5 py-4">
          <div className="text-xs text-ink-muted">Total leads</div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">
            {summary.total}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-ink-muted">Awaiting review</div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-amber-700">
            {summary.review}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-ink-muted">Eligible today</div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-teal-700">
            {eligibleTodayCount}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-ink-muted">Active / replied</div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">
            {summary.sent}
            <span className="mx-1.5 text-ink-muted font-normal">/</span>
            <span className="text-emerald-700">{summary.replied}</span>
          </div>
        </div>
      </div>

      <FindStoresPanel
        leads={leads}
        suppressedEmails={suppressedEmails}
        appPassword={appPassword}
        onAddLeads={onImportLeads}
      />

      <div className="bg-surface border border-border-hairline rounded-lg">
        <div className="flex flex-col gap-3 p-4 border-b border-border-hairline lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filter leads by status"
            className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0"
          >
            {FILTER_TABS.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search leads"
                placeholder="Search store or email"
                className="w-full sm:w-56 pl-9 pr-3 py-1.5 text-sm border border-border-hairline rounded-md bg-surface text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import CSV</span>
            </button>

            <button
              type="button"
              disabled={isDemoData}
              onClick={() => {
                if (isDemoData) return;
                downloadTextFile('leads-export.csv', serializeLeadsCsv(filteredLeads));
              }}
              title={isDemoData ? 'Clear demo data before exporting CSV' : undefined}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {importNotice && (
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-teal-800 bg-accent-soft border-b border-teal-200">
            <span>{importNotice}</span>
            <button
              type="button"
              onClick={() => setImportNotice('')}
              aria-label="Dismiss import summary"
              className="text-teal-700 hover:text-teal-900 font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {isDemoData && (
          <div className="px-4 py-2.5 text-xs text-amber-800 bg-amber-50 border-b border-amber-200">
            CSV export is disabled while demo data is loaded. Clear demo data to export your own list.
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/70 text-[12px] font-medium text-ink-muted">
                <th className="py-2.5 px-4">Company</th>
                <th className="py-2.5 px-3">Contact</th>
                <th className="py-2.5 px-3">Country</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Step</th>
                <th className="py-2.5 px-3">Next due</th>
                <th className="py-2.5 px-4">AI opening line</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-sm">
              {filteredLeads.map((lead) => {
                const isSelected = lead.lead_id === selectedLeadId;
                return (
                  <tr
                    key={lead.lead_id}
                    onClick={() => setSelectedLeadId(lead.lead_id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-accent-soft/70' : 'hover:bg-canvas/70'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLeadId(lead.lead_id);
                        }}
                        className="text-left font-medium text-ink hover:text-accent cursor-pointer block"
                      >
                        {lead.company}
                      </button>
                      <div className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                        {lead.lead_id}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-ink-secondary">{lead.first_name || '—'}</div>
                      <div className="font-mono text-xs text-ink-muted truncate max-w-[260px]">
                        {lead.email || 'Pending lookup'}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-ink-secondary">
                      {lead.country}
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span className={STATUS_TEXT_CLASS[lead.status]}>
                        {LEAD_STATUS_LABELS[lead.status]}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-ink-secondary">
                      {lead.step}/3
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-ink-muted whitespace-nowrap">
                      {lead.next_due || '—'}
                    </td>
                    <td className="py-3 px-4 max-w-[280px]">
                      <p className="text-xs text-ink-secondary truncate">
                        {lead.ai_line || lead.notes || '—'}
                      </p>
                    </td>
                  </tr>
                );
              })}

              {filteredLeads.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="text-sm font-medium text-ink">
                      {leads.length === 0 ? 'No leads yet' : 'No matching leads'}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {leads.length === 0
                        ? 'Add a lead, import a CSV, or load demo data to explore the workflow.'
                        : 'Adjust your search or status filter, or add a new store to the pipeline.'}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setStatusFilter('ALL');
                          if (leads.length === 0) onOpenAddModal();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover cursor-pointer"
                      >
                        {leads.length === 0 ? (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add first lead</span>
                          </>
                        ) : (
                          <span>Clear filters</span>
                        )}
                      </button>
                      {leads.length === 0 && (
                        <button
                          type="button"
                          onClick={onLoadDemoData}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink cursor-pointer"
                        >
                          <span>Load demo data</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Lead Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-lead-title"
        >
          <div className="w-full max-w-lg rounded-lg bg-surface border border-border-hairline shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-hairline">
              <h2 id="add-lead-title" className="text-base font-semibold text-ink">
                Add lead
              </h2>
              <button
                type="button"
                aria-label="Close add lead dialog"
                onClick={() => {
                  setFormError('');
                  onCloseAddModal();
                }}
                className="p-1 text-ink-muted hover:text-ink rounded-md cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="p-6 space-y-4">
              {formError && (
                <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 px-3 py-2 rounded-md border border-red-200">
                  {formError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="lead-company" className="block text-xs font-medium text-ink-secondary mb-1">
                    Company
                  </label>
                  <input
                    id="lead-company"
                    type="text"
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="Pinewood Goods"
                    className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="lead-country" className="block text-xs font-medium text-ink-secondary mb-1">
                    Country code
                  </label>
                  <input
                    id="lead-country"
                    type="text"
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    placeholder="US"
                    maxLength={4}
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="lead-website" className="block text-xs font-medium text-ink-secondary mb-1">
                  Website URL
                </label>
                <input
                  id="lead-website"
                  type="text"
                  value={newWebsite}
                  onChange={(e) => setNewWebsite(e.target.value)}
                  placeholder="https://store.example.com"
                  className="w-full px-3 py-2 text-sm font-mono border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="lead-firstname" className="block text-xs font-medium text-ink-secondary mb-1">
                    First name (optional)
                  </label>
                  <input
                    id="lead-firstname"
                    type="text"
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    placeholder="Jordan"
                    className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="lead-email" className="block text-xs font-medium text-ink-secondary mb-1">
                    Email (optional)
                  </label>
                  <input
                    id="lead-email"
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="hello@store.example.com"
                    className="w-full px-3 py-2 text-sm font-mono border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="lead-notes" className="block text-xs font-medium text-ink-secondary mb-1">
                  Notes
                </label>
                <input
                  id="lead-notes"
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Shopify store, 140 SKUs"
                  className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormError('');
                    onCloseAddModal();
                  }}
                  className="px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover cursor-pointer"
                >
                  Save lead
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import CSV Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-csv-title"
        >
          <div className="w-full max-w-xl rounded-lg bg-surface border border-border-hairline shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-hairline">
              <h2 id="import-csv-title" className="text-base font-semibold text-ink">
                Import Leads CSV
              </h2>
              <button
                type="button"
                aria-label="Close import CSV dialog"
                onClick={() => setImportOpen(false)}
                className="p-1 text-ink-muted hover:text-ink rounded-md cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleImportSubmit} className="p-6 space-y-4">
              <p className="text-xs text-ink-muted leading-relaxed">
                Upload or paste rows matching the Google Sheet columns:
                <span className="font-mono text-ink-secondary">
                  {' '}
                  lead_id,company,website,country,first_name,email,status,ai_line,step,last_sent,next_due,notes
                </span>
              </p>

              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFile}
                aria-label="Choose CSV file"
                className="block w-full text-xs text-ink-secondary file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border-hairline file:text-xs file:font-medium file:bg-canvas file:text-ink hover:file:bg-surface-subtle"
              />

              <textarea
                rows={7}
                value={csvDraft}
                onChange={(e) => setCsvDraft(e.target.value)}
                aria-label="CSV content"
                placeholder="company,website,country,first_name,email&#10;Oak & Mill,https://oakandmill.example.com,US,Maya,maya@oakandmill.example.com"
                className="w-full px-3 py-2 text-xs font-mono border border-border-hairline rounded-md focus:border-accent focus:outline-none"
              />

              {csvErrors.length > 0 && (
                <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-3 space-y-1">
                  {csvErrors.map((err) => (
                    <div key={err}>{err}</div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover cursor-pointer"
                >
                  Import leads
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lead Detail Side Drawer */}
      {selectedLead && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/25"
            onClick={() => setSelectedLeadId(null)}
            aria-hidden="true"
          />
          <aside
            aria-label={`Edit ${selectedLead.company}`}
            className="relative z-10 w-full max-w-md bg-surface h-full border-l border-border-hairline shadow-xl flex flex-col"
          >
            <div className="flex items-start justify-between px-6 py-4 border-b border-border-hairline">
              <div className="min-w-0 pr-3">
                <div className="font-mono text-[11px] text-ink-muted">{selectedLead.lead_id}</div>
                <h2 className="text-base font-semibold text-ink truncate">{selectedLead.company}</h2>
              </div>
              <button
                type="button"
                aria-label="Close lead details"
                onClick={() => setSelectedLeadId(null)}
                className="p-1.5 text-ink-muted hover:text-ink rounded-md cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-border-hairline">
                <div>
                  <label htmlFor="detail-status" className="block text-xs text-ink-muted mb-1">
                    Status
                  </label>
                  <select
                    id="detail-status"
                    value={selectedLead.status}
                    onChange={(e) =>
                      onUpdateLead(selectedLead.lead_id, { status: e.target.value as LeadStatus })
                    }
                    className="px-3 py-1.5 text-sm font-medium border border-border-hairline rounded-md bg-surface focus:border-accent focus:outline-none"
                  >
                    {LEAD_STATUS_ORDER.map((st) => (
                      <option key={st} value={st}>
                        {LEAD_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                {safeHttpUrl(selectedLead.website) && (
                  <a
                    href={safeHttpUrl(selectedLead.website)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline mt-4"
                  >
                    <span>Visit site</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="detail-first-name" className="block text-xs text-ink-muted mb-1">
                    First name
                  </label>
                  <input
                    id="detail-first-name"
                    type="text"
                    value={selectedLead.first_name}
                    onChange={(e) =>
                      onUpdateLead(selectedLead.lead_id, { first_name: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="detail-country" className="block text-xs text-ink-muted mb-1">
                    Country
                  </label>
                  <input
                    id="detail-country"
                    type="text"
                    value={selectedLead.country}
                    onChange={(e) =>
                      onUpdateLead(selectedLead.lead_id, { country: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="detail-email" className="block text-xs text-ink-muted mb-1">
                  Email
                </label>
                <input
                  id="detail-email"
                  type="email"
                  value={selectedLead.email}
                  onChange={(e) =>
                    onUpdateLead(selectedLead.lead_id, { email: e.target.value.toLowerCase() })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="detail-ai-line" className="block text-xs text-ink-muted mb-1">
                  AI opening line
                </label>
                <textarea
                  id="detail-ai-line"
                  rows={4}
                  value={selectedLead.ai_line}
                  onChange={(e) =>
                    onUpdateLead(selectedLead.lead_id, { ai_line: e.target.value })
                  }
                  placeholder="One specific, factual sentence (max 25 words)."
                  className="w-full px-3 py-2 text-sm leading-relaxed border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <label htmlFor="detail-step" className="block text-ink-muted mb-1">
                    Step
                  </label>
                  <select
                    id="detail-step"
                    value={selectedLead.step}
                    onChange={(e) =>
                      onUpdateLead(selectedLead.lead_id, { step: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 font-mono border border-border-hairline rounded-md bg-surface"
                  >
                    <option value={0}>0</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="detail-last-sent" className="block text-ink-muted mb-1">
                    Last sent
                  </label>
                  <input
                    id="detail-last-sent"
                    type="text"
                    value={selectedLead.last_sent}
                    onChange={(e) =>
                      onUpdateLead(selectedLead.lead_id, { last_sent: e.target.value })
                    }
                    placeholder="YYYY-MM-DD"
                    className="w-full px-2.5 py-1.5 font-mono border border-border-hairline rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="detail-next-due" className="block text-ink-muted mb-1">
                    Next due
                  </label>
                  <input
                    id="detail-next-due"
                    type="text"
                    value={selectedLead.next_due}
                    onChange={(e) =>
                      onUpdateLead(selectedLead.lead_id, { next_due: e.target.value })
                    }
                    placeholder="YYYY-MM-DD"
                    className="w-full px-2.5 py-1.5 font-mono border border-border-hairline rounded-md"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="detail-notes" className="block text-xs text-ink-muted mb-1">
                  Notes
                </label>
                <input
                  id="detail-notes"
                  type="text"
                  value={selectedLead.notes}
                  onChange={(e) =>
                    onUpdateLead(selectedLead.lead_id, { notes: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border-hairline flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  onDeleteLead(selectedLead.lead_id);
                  setSelectedLeadId(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-800 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete lead</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedLeadId(null)}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
