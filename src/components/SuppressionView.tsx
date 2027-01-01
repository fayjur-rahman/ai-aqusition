import { useMemo, useState } from 'react';
import { Download, Plus, Search, Trash2 } from 'lucide-react';
import type { SuppressionEntry } from '../types';
import { formatDateInTz, serializeSuppressionCsv } from '../utils/engine';

interface SuppressionViewProps {
  entries: SuppressionEntry[];
  timezone: string;
  isDemoData: boolean;
  onAdd: (entry: SuppressionEntry) => void;
  onRemove: (email: string) => void;
}

export function SuppressionView({
  entries,
  timezone,
  isDemoData,
  onAdd,
  onRemove,
}: SuppressionViewProps) {
  const [search, setSearch] = useState('');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('opt-out');
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) => e.email.toLowerCase().includes(q) || e.reason.toLowerCase().includes(q)
    );
  }, [entries, search]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (entries.some((item) => item.email.toLowerCase() === cleaned)) {
      setError('That email is already on the suppression list.');
      return;
    }
    onAdd({
      email: cleaned,
      reason: reason.trim() || 'manual',
      date: formatDateInTz(new Date(), timezone),
    });
    setEmail('');
    setError('');
  };

  const handleExport = () => {
    if (isDemoData) return;
    const blob = new Blob([serializeSuppressionCsv(entries)], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'suppression-export.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-surface border border-border-hairline rounded-lg p-6">
        <h2 className="text-base font-semibold text-ink">Add suppressed address</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Addresses listed here are automatically excluded from daily outreach runs.
        </p>

        <form onSubmit={handleAdd} className="mt-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label htmlFor="supp-email" className="block text-xs font-medium text-ink-secondary mb-1">
              Email
            </label>
            <input
              id="supp-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@store.example.com"
              className="w-full px-3 py-2 text-sm font-mono border border-border-hairline rounded-md focus:border-accent focus:outline-none"
            />
          </div>
          <div className="sm:w-44">
            <label htmlFor="supp-reason" className="block text-xs font-medium text-ink-secondary mb-1">
              Reason
            </label>
            <select
              id="supp-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md bg-surface focus:border-accent focus:outline-none"
            >
              <option value="opt-out">opt-out</option>
              <option value="bounce">bounce</option>
              <option value="manual">manual</option>
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add address</span>
          </button>
        </form>
        {error && (
          <p role="alert" className="mt-2.5 text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </div>

      <div className="bg-surface border border-border-hairline rounded-lg overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-6 py-4 border-b border-border-hairline">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search suppression list"
              placeholder="Filter email or reason"
              className="w-full sm:w-64 pl-9 pr-3 py-1.5 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={isDemoData}
            onClick={handleExport}
            title={isDemoData ? 'Clear demo data before exporting CSV' : undefined}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
        {isDemoData && (
          <div className="px-6 py-2.5 text-xs text-amber-800 bg-amber-50 border-b border-amber-200">
            CSV export is disabled while demo data is loaded. Clear demo data to export your own list.
          </div>
        )}

        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-border-hairline bg-canvas/70 text-[12px] font-medium text-ink-muted">
              <th className="py-2.5 px-6">Email</th>
              <th className="py-2.5 px-4">Reason</th>
              <th className="py-2.5 px-4">Date added</th>
              <th className="py-2.5 px-6 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {filtered.map((item) => (
              <tr key={item.email} className="hover:bg-canvas/60">
                <td className="py-3 px-6 font-mono text-xs text-ink">{item.email}</td>
                <td className="py-3 px-4 text-xs text-ink-secondary">{item.reason}</td>
                <td className="py-3 px-4 font-mono text-xs tabular-nums text-ink-muted">
                  {item.date}
                </td>
                <td className="py-3 px-6 text-right">
                  <button
                    type="button"
                    aria-label={`Remove ${item.email} from suppression`}
                    onClick={() => onRemove(item.email)}
                    className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={4} className="py-10 px-6 text-center text-xs text-ink-muted">
                  No suppressed emails match this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
