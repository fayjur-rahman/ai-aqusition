import { useMemo, useState } from 'react';
import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import type { EngineConfig } from '../types';
import { generateAppsScript } from '../utils/engine';

interface SettingsViewProps {
  config: EngineConfig;
  appPassword: string;
  onChangeAppPassword: (value: string) => void;
  isDemoData: boolean;
  onChangeConfig: (next: EngineConfig) => void;
  onLoadDemoData: () => void;
  onClearDemoData: () => void;
}

export function SettingsView({
  config,
  appPassword,
  onChangeAppPassword,
  isDemoData,
  onChangeConfig,
  onLoadDemoData,
  onClearDemoData,
}: SettingsViewProps) {
  const [tab, setTab] = useState<'config' | 'script'>('config');
  const [copied, setCopied] = useState(false);

  const scriptText = useMemo(() => generateAppsScript(config), [config]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scriptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([scriptText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'client-acquisition-engine.gs';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border-hairline rounded-lg">
        <button
          type="button"
          onClick={() => setTab('config')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'config'
              ? 'bg-slate-900 text-white'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Campaign settings
        </button>
        <button
          type="button"
          onClick={() => setTab('script')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'script'
              ? 'bg-slate-900 text-white'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Apps Script export
        </button>
      </div>

      {tab === 'config' ? (
        <div className="bg-surface border border-border-hairline rounded-lg p-6 max-w-3xl space-y-6">
          <div>
            <h2 className="text-base font-semibold text-ink">Sender profile & footer</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Used in every Step 1, Step 2, and Step 3 preview as well as the exported Apps Script.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cfg-name" className="block text-xs font-medium text-ink-secondary mb-1">
                Sender name
              </label>
              <input
                id="cfg-name"
                type="text"
                value={config.MY_NAME}
                onChange={(e) => onChangeConfig({ ...config, MY_NAME: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="cfg-portfolio" className="block text-xs font-medium text-ink-secondary mb-1">
                Portfolio link
              </label>
              <input
                id="cfg-portfolio"
                type="text"
                value={config.PORTFOLIO}
                onChange={(e) => onChangeConfig({ ...config, PORTFOLIO: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cfg-address" className="block text-xs font-medium text-ink-secondary mb-1">
              Postal address
            </label>
            <input
              id="cfg-address"
              type="text"
              value={config.POSTAL_ADDRESS}
              onChange={(e) => onChangeConfig({ ...config, POSTAL_ADDRESS: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
            />
          </div>

          <div className="pt-4 border-t border-border-hairline">
            <h3 className="text-sm font-semibold text-ink">Engine limits & schedule</h3>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label htmlFor="cfg-model" className="block text-xs font-medium text-ink-secondary mb-1">
                  Gemini model
                </label>
                <select
                  id="cfg-model"
                  value={config.GEMINI_MODEL}
                  onChange={(e) => onChangeConfig({ ...config, GEMINI_MODEL: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-border-hairline rounded-md bg-surface focus:border-accent focus:outline-none"
                >
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                  <option value="gemini-helium">gemini-helium</option>
                </select>
              </div>
              <div>
                <label htmlFor="cfg-research-limit" className="block text-xs font-medium text-ink-secondary mb-1">
                  Research per run
                </label>
                <input
                  id="cfg-research-limit"
                  type="number"
                  min={1}
                  max={50}
                  value={config.RESEARCH_LIMIT}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      RESEARCH_LIMIT: Math.max(1, Math.min(50, Number(e.target.value) || 8)),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-daily-limit" className="block text-xs font-medium text-ink-secondary mb-1">
                  Daily send cap
                </label>
                <input
                  id="cfg-daily-limit"
                  type="number"
                  min={1}
                  max={20}
                  value={config.DAILY_LIMIT}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      DAILY_LIMIT: Math.max(1, Math.min(20, Number(e.target.value) || 5)),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-border-hairline rounded-md focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-tz" className="block text-xs font-medium text-ink-secondary mb-1">
                  Timezone
                </label>
                <select
                  id="cfg-tz"
                  value={config.TZ}
                  onChange={(e) => onChangeConfig({ ...config, TZ: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-border-hairline rounded-md bg-surface focus:border-accent focus:outline-none"
                >
                  <option value="America/New_York">America/New_York</option>
                  <option value="America/Chicago">America/Chicago</option>
                  <option value="America/Denver">America/Denver</option>
                  <option value="America/Los_Angeles">America/Los_Angeles</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-border-hairline space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.REQUIRE_REVIEW}
                onChange={(e) =>
                  onChangeConfig({ ...config, REQUIRE_REVIEW: e.target.checked })
                }
                className="mt-1 accent-teal-700"
              />
              <span>
                <span className="block text-sm font-medium text-ink">Require review before Ready</span>
                <span className="block text-xs text-ink-muted">
                  When checked, generated AI opening lines land in Review instead of jumping straight to Ready.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.SEND_ENABLED}
                onChange={(e) =>
                  onChangeConfig({ ...config, SEND_ENABLED: e.target.checked })
                }
                className="mt-1 accent-teal-700"
              />
              <span>
                <span className="block text-sm font-medium text-ink">Enable sending in exported Apps Script</span>
                <span className="block text-xs text-ink-muted">
                  Only changes SEND_ENABLED in the exported .gs file. Running Sequence inside this app always creates dry-run previews and never marks leads as sent.
                </span>
              </span>
            </label>
          </div>

          <div className="pt-4 border-t border-border-hairline space-y-2">
            <label htmlFor="cfg-app-password" className="block text-sm font-medium text-ink">
              App password (research requests)
            </label>
            <input
              id="cfg-app-password"
              type="password"
              autoComplete="off"
              value={appPassword}
              onChange={(e) => onChangeAppPassword(e.target.value)}
              placeholder="Matches server APP_PASSWORD"
              className="w-full max-w-sm px-3 py-2 text-sm border border-border-hairline rounded-md focus:border-accent focus:outline-none"
            />
            <p className="text-xs text-ink-muted">
              Sent only in the X-App-Password header to /api/research. Stored in memory only and never saved or included in exports.
            </p>
          </div>

          <div className="pt-4 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-ink-muted">Campaign settings save automatically to this browser.</span>
            <div className="flex items-center gap-2">
              {isDemoData ? (
                <button
                  type="button"
                  onClick={onClearDemoData}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Clear demo data</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLoadDemoData}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Load demo data</span>
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-surface border border-border-hairline rounded-lg overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-6 py-4 border-b border-border-hairline">
            <div>
              <h2 className="text-base font-semibold text-ink">Google Apps Script</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Generated directly from your current sender profile, limits, and timezone. Set REOON_KEY and GEMINI_KEY in Apps Script Project Settings.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary border border-border-hairline rounded-md hover:bg-surface-subtle hover:text-ink whitespace-nowrap cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy script'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .gs</span>
              </button>
            </div>
          </div>

          <pre className="p-6 text-xs font-mono leading-relaxed text-slate-800 bg-canvas overflow-x-auto max-h-[620px]">
            {scriptText}
          </pre>
        </div>
      )}
    </div>
  );
}
