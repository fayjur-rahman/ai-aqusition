import { useMemo, useState } from 'react';
import { ExternalLink, Loader2, Search } from 'lucide-react';
import type { Lead } from '../types';
import {
  buildDiscoverQuery,
  extractKnownDomains,
  type DiscoveryCandidate,
} from '../utils/discover';
import { safeHttpUrl } from '../utils/engine';

interface DiscoverSkippedStats {
  invalid?: number;
  excluded?: number;
  duplicate?: number;
  existing?: number;
  suppressed?: number;
  notShopify?: number;
}

interface DiscoverResponse {
  query?: string;
  results?: DiscoveryCandidate[];
  skipped?: DiscoverSkippedStats;
  error?: string;
}

interface FindStoresPanelProps {
  leads: Lead[];
  suppressedEmails: string[];
  appPassword: string;
  onAddLeads: (leads: Lead[]) => void;
}

function formatSkippedSummary(skipped: DiscoverSkippedStats | null): string {
  if (!skipped) return '';
  const parts: string[] = [];
  if (skipped.excluded) parts.push(`${skipped.excluded} excluded site${skipped.excluded === 1 ? '' : 's'}`);
  if (skipped.duplicate) parts.push(`${skipped.duplicate} duplicate${skipped.duplicate === 1 ? '' : 's'}`);
  if (skipped.existing) parts.push(`${skipped.existing} already in Leads`);
  if (skipped.suppressed) parts.push(`${skipped.suppressed} suppressed domain${skipped.suppressed === 1 ? '' : 's'}`);
  if (skipped.notShopify) parts.push(`${skipped.notShopify} non-Shopify/unreachable`);
  return parts.length ? `Skipped ${parts.join(', ')}.` : '';
}

export function FindStoresPanel({
  leads,
  suppressedEmails,
  appPassword,
  onAddLeads,
}: FindStoresPanelProps) {
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [lastQuery, setLastQuery] = useState('');
  const [results, setResults] = useState<DiscoveryCandidate[]>([]);
  const [selectedDomains, setSelectedDomains] = useState<Set<string>>(new Set());
  const [skippedSummary, setSkippedSummary] = useState('');
  const [addedNotice, setAddedNotice] = useState('');

  const queryPreview = useMemo(() => buildDiscoverQuery(keyword), [keyword]);

  const { existingDomains, suppressedDomains } = useMemo(
    () => extractKnownDomains(leads, suppressedEmails),
    [leads, suppressedEmails]
  );

  const visibleResults = useMemo(
    () =>
      results.filter(
        (item) => !existingDomains.has(item.domain) && !suppressedDomains.has(item.domain)
      ),
    [results, existingDomains, suppressedDomains]
  );

  const selectedCount = useMemo(
    () => visibleResults.filter((item) => selectedDomains.has(item.domain)).length,
    [visibleResults, selectedDomains]
  );

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.trim();
    if (!trimmed) {
      setError('Enter a product keyword to search.');
      return;
    }

    setLoading(true);
    setError('');
    setAddedNotice('');
    setSelectedDomains(new Set());

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (appPassword) {
        headers['X-App-Password'] = appPassword;
      }

      const res = await fetch('/api/discover', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          keyword: trimmed,
          existingDomains: Array.from(existingDomains),
          suppressedDomains: Array.from(suppressedDomains),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as DiscoverResponse;
      if (!res.ok) {
        setError(data.error || `Store search failed (HTTP ${res.status}).`);
        return;
      }

      setHasSearched(true);
      setLastQuery(data.query || buildDiscoverQuery(trimmed));
      setResults(Array.isArray(data.results) ? data.results : []);
      setSkippedSummary(formatSkippedSummary(data.skipped || null));
    } catch {
      setError('Could not reach /api/discover. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleDomain = (domain: string) => {
    setSelectedDomains((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) {
        next.delete(domain);
      } else {
        next.add(domain);
      }
      return next;
    });
  };

  const handleToggleAll = () => {
    if (selectedCount === visibleResults.length && visibleResults.length > 0) {
      setSelectedDomains(new Set());
    } else {
      setSelectedDomains(new Set(visibleResults.map((item) => item.domain)));
    }
  };

  const handleAddSelected = () => {
    const toAdd = visibleResults.filter((item) => selectedDomains.has(item.domain));
    if (!toAdd.length) return;

    const stamp = Date.now().toString(36).slice(-4).toUpperCase();
    const newLeads: Lead[] = toAdd.map((store, idx) => ({
      lead_id: `L-${leads.length + idx + 101}-${stamp}${idx}`,
      company: store.title || store.domain,
      website: safeHttpUrl(store.url) || `https://${store.domain}`,
      country: 'US',
      first_name: '',
      email: '',
      status: 'NEW',
      ai_line: '',
      step: 0,
      last_sent: '',
      next_due: '',
      notes: 'verify US location',
    }));

    onAddLeads(newLeads);
    const addedSet = new Set(toAdd.map((item) => item.domain));
    setResults((prev) => prev.filter((item) => !addedSet.has(item.domain)));
    setSelectedDomains(new Set());
    setAddedNotice(
      `Added ${newLeads.length} store${newLeads.length === 1 ? '' : 's'} to Leads with status New.`
    );
  };

  return (
    <section
      aria-labelledby="find-stores-heading"
      className="bg-surface border border-border-hairline rounded-lg p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <form onSubmit={handleSearch} className="flex-1 flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="discover-keyword"
              id="find-stores-heading"
              className="block text-xs font-medium text-ink-secondary mb-1"
            >
              Find stores
            </label>
            <input
              id="discover-keyword"
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="e.g. handmade candles"
              maxLength={120}
              className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md bg-surface text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search className="h-3.5 w-3.5" />
                <span>Find stores</span>
              </>
            )}
          </button>
        </form>
      </div>

      {queryPreview && (
        <p className="text-xs text-ink-muted">
          Query: <span className="font-mono text-ink-secondary">{queryPreview}</span>
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
        >
          {error}
        </div>
      )}

      {addedNotice && (
        <div className="flex items-center justify-between gap-3 text-xs text-teal-800 bg-accent-soft border border-teal-200 rounded-md px-3 py-2">
          <span>{addedNotice}</span>
          <button
            type="button"
            onClick={() => setAddedNotice('')}
            className="text-teal-700 hover:text-teal-900 font-medium cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {hasSearched && !error && (
        <div className="pt-2 border-t border-border-hairline space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-ink-muted">
              <span className="font-medium text-ink">
                {visibleResults.length} Shopify store{visibleResults.length === 1 ? '' : 's'} found
              </span>
              {lastQuery && (
                <span className="hidden sm:inline">
                  {' '}
                  for <span className="font-mono">{lastQuery}</span>
                </span>
              )}
              {skippedSummary && <span className="block sm:inline sm:ml-2">{skippedSummary}</span>}
            </div>

            {visibleResults.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleAll}
                  className="px-2.5 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink cursor-pointer"
                >
                  {selectedCount === visibleResults.length ? 'Clear' : 'Select all'}
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={handleAddSelected}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                >
                  Add selected{selectedCount > 0 ? ` (${selectedCount})` : ''}
                </button>
              </div>
            )}
          </div>

          {visibleResults.length === 0 ? (
            <p className="text-xs text-ink-muted py-2">
              No matching Shopify stores left to add from this search.
            </p>
          ) : (
            <ul className="divide-y divide-border-hairline border border-border-hairline rounded-md">
              {visibleResults.map((store) => {
                const checked = selectedDomains.has(store.domain);
                const href = safeHttpUrl(store.url);
                const checkboxId = `discover-store-${store.domain}`;
                return (
                  <li
                    key={store.domain}
                    className={`flex items-start gap-3 px-3 py-2.5 transition-colors ${
                      checked ? 'bg-accent-soft/50' : 'hover:bg-canvas/70'
                    }`}
                  >
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDomain(store.domain)}
                      className="mt-1 h-4 w-4 rounded border-border-hairline accent-accent cursor-pointer shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <label
                          htmlFor={checkboxId}
                          className="text-sm font-medium text-ink cursor-pointer"
                        >
                          {store.title || store.domain}
                        </label>
                        {href && (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 font-mono text-xs text-accent hover:underline"
                          >
                            <span>{store.domain}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        )}
                      </div>
                      {store.snippet && (
                        <p className="text-xs text-ink-muted truncate mt-0.5">{store.snippet}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
