import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Code2,
  ExternalLink,
  Clock,
} from 'lucide-react';
import { api } from '../lib/api';

export default function GoogleSheetSyncPanel({ onSyncCompleted }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [sheetUrl, setSheetUrl] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [syncIntervalSeconds, setSyncIntervalSeconds] = useState(60);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const [syncRuns, setSyncRuns] = useState([]);
  const [appsScriptCode, setAppsScriptCode] = useState('');
  const [webhookEndpoint, setWebhookEndpoint] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');

  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [showWebhookSection, setShowWebhookSection] = useState(false);
  const [suppressedCount, setSuppressedCount] = useState(0);
  const [resettingSuppressed, setResettingSuppressed] = useState(false);

  const loadConfig = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getGoogleSheetConfig();
      setSheetUrl(res.settings?.sheetUrl || '');
      setFormUrl(res.settings?.formUrl || '');
      setAutoSyncEnabled(Boolean(res.settings?.autoSyncEnabled));
      setSyncIntervalSeconds(res.settings?.syncIntervalSeconds || 60);
      setLastSyncedAt(res.settings?.lastSyncedAt || null);
      setSyncRuns(res.syncRuns || []);
      setSuppressedCount(res.suppressedCount || 0);
      setAppsScriptCode(res.appsScriptCode || '');
      setWebhookEndpoint(res.webhookEndpoint || '');
      setWebhookSecret(res.webhookSecret || '');
    } catch (err) {
      setError(err.message || 'Failed to load Google Sheet sync settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback(null);
    try {
      await api.saveGoogleSheetConfig({
        sheetUrl,
        formUrl,
        autoSyncEnabled,
        syncIntervalSeconds: Number(syncIntervalSeconds),
      });
      setFeedback({
        title: 'Sync settings saved',
        details: autoSyncEnabled
          ? `Auto-sync is enabled every ${syncIntervalSeconds} seconds.`
          : 'Auto-sync is disabled. You can still sync manually anytime.',
      });
      await loadConfig();
    } catch (err) {
      setError(err.message || 'Could not save Google Sheet settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setError('');
    setFeedback(null);
    try {
      const res = await api.syncGoogleSheetNow(sheetUrl);
      setFeedback({
        title: `Sync complete (${res.rowsImported} new PENDING registrations imported)`,
        details: `Rows read: ${res.rowsTotal} · Imported: ${res.rowsImported} · Skipped (already synced): ${res.rowsSkipped} · Row errors: ${res.rowsFailed}`,
        errors: res.errors || [],
      });
      await loadConfig();
      if (onSyncCompleted) onSyncCompleted();
    } catch (err) {
      setError(err.message || 'Sync from Google Sheet failed.');
      await loadConfig();
    } finally {
      setSyncing(false);
    }
  };

  const handleResetSuppressed = async () => {
    setResettingSuppressed(true);
    setError('');
    try {
      const res = await api.resetSuppressedSheetRows();
      setFeedback({
        title: `Cleared deleted-row skip memory (${res.clearedCount} rows)`,
        details: 'Previously deleted Google Sheet rows can now be re-imported on your next Sync.',
      });
      await loadConfig();
    } catch (err) {
      setError(err.message || 'Could not reset deleted-row skip memory.');
    } finally {
      setResettingSuppressed(false);
    }
  };

  const copyScript = () => {
    navigator.clipboard.writeText(appsScriptCode);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-emerald-900/10 p-10 text-center text-sm text-slate-500">
        Loading Google Form / Sheet integration...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Configuration & Sync Controls */}
        <div className="lg:col-span-2 bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-[#172033]">
                  Google Form &amp; Google Sheet Live Sync
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Import student responses directly from your linked Google Sheet into FestPass as{' '}
                  <strong>PENDING</strong> for admin verification.
                </p>
              </div>
            </div>

            {lastSyncedAt && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4FAF7] border border-emerald-200 text-[11px] font-semibold text-[#004D32]">
                <Clock className="w-3.5 h-3.5" />
                Last synced: {new Date(lastSyncedAt).toLocaleString()}
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-xs text-red-800">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Sync Error</div>
                <div className="mt-0.5 leading-relaxed">{error}</div>
              </div>
            </div>
          )}

          {feedback && (
            <div className="rounded-2xl bg-[#DDF8EC] border border-emerald-300 p-4 text-xs text-[#004D32] space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold">
                <CheckCircle2 className="w-4 h-4 text-[#00845A]" />
                {feedback.title}
              </div>
              <div className="text-slate-700">{feedback.details}</div>
              {feedback.errors && feedback.errors.length > 0 && (
                <ul className="mt-2 space-y-1 text-red-700 list-disc list-inside">
                  {feedback.errors.slice(0, 5).map((e, idx) => (
                    <li key={idx}>
                      Row {e.rowNumber} ({e.email}): {e.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#172033] mb-1.5">
                Linked Google Sheet URL (Responses Sheet)
              </label>
              <input
                type="url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit#gid=0"
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs focus:outline-none focus:border-[#00845A] focus:ring-3 focus:ring-[#DDF8EC]"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                In Google Forms → <strong>Responses</strong> → <strong>Link to Sheets</strong>.
                Then in that Google Sheet click <strong>Share → Anyone with the link (Viewer)</strong>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172033] mb-1.5">
                Google Form URL (Reference)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 px-4 py-2 text-xs text-slate-600"
                />
                {formUrl && (
                  <a
                    href={formUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#004D32] hover:bg-emerald-50"
                  >
                    Open <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#F4FAF7] border border-emerald-100">
              <label className="flex items-center gap-2.5 text-xs font-bold text-[#172033] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncEnabled}
                  onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                  className="accent-[#00845A] w-4 h-4"
                />
                Enable Automatic Background Polling
              </label>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 font-semibold">Interval:</span>
                <select
                  value={syncIntervalSeconds}
                  onChange={(e) => setSyncIntervalSeconds(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
                >
                  <option value={15}>Every 15 sec</option>
                  <option value={30}>Every 30 sec</option>
                  <option value={60}>Every 1 min</option>
                  <option value={300}>Every 5 min</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={syncing || !sheetUrl.trim()}
                onClick={handleSyncNow}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00845A] hover:bg-[#004D32] disabled:opacity-50 text-white text-xs font-extrabold shadow-sm cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing Sheet...' : 'Sync Now from Google Sheet'}
              </button>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-[#004D32] text-xs font-bold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>

            {suppressedCount > 0 && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
                <span>
                  <strong>{suppressedCount}</strong> deleted Google Sheet entry(ies) are hidden so
                  they do not come back to <strong>PENDING</strong>.
                </span>
                <button
                  type="button"
                  disabled={resettingSuppressed}
                  onClick={handleResetSuppressed}
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 font-bold text-[#004D32] cursor-pointer"
                >
                  {resettingSuppressed ? 'Clearing...' : 'Allow Deleted Rows to Re-Sync'}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Right: Quick Setup Guide & Apps Script Push Option */}
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4">
          <h3 className="text-sm font-extrabold text-[#172033]">How Google Sheet Sync Works</h3>
          <ol className="text-xs text-slate-600 space-y-2.5 list-decimal list-inside leading-relaxed">
            <li>
              Students submit your <strong>Google Form</strong>.
            </li>
            <li>
              Google Forms writes every response to your linked <strong>Google Sheet</strong>.
            </li>
            <li>
              FestPass pulls new rows from the Sheet (or receives instant webhook pushes) and stores
              each student as <strong>PENDING</strong> — never auto-approved.
            </li>
            <li>
              Already-synced rows are automatically skipped; you approve students in the{' '}
              <strong>Registrations</strong> tab to email their Digital ID &amp; 3-Scan Food QR.
            </li>
          </ol>

          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowWebhookSection((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00845A] hover:underline cursor-pointer"
            >
              <Code2 className="w-4 h-4" />
              {showWebhookSection
                ? 'Hide Instant Push Apps Script'
                : 'Optional: Instant Push via Apps Script (Production)'}
            </button>

            {showWebhookSection && (
              <div className="mt-3 space-y-2.5">
                <div className="text-[11px] text-slate-500">
                  Use this when your backend is deployed on a public HTTPS URL (Google Apps Script
                  cannot call <code>localhost</code> directly):
                </div>
                <div className="text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-mono break-all">
                  <div>
                    <strong>Webhook:</strong> {webhookEndpoint}
                  </div>
                  <div className="mt-1">
                    <strong>Header:</strong> x-webhook-secret: {webhookSecret}
                  </div>
                </div>
                <div className="relative">
                  <pre className="text-[10px] bg-slate-900 text-emerald-100 rounded-xl p-3 overflow-x-auto max-h-48">
                    {appsScriptCode}
                  </pre>
                  <button
                    type="button"
                    onClick={copyScript}
                    className="absolute top-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold cursor-pointer"
                  >
                    {copiedScript ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedScript ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sync Runs History */}
      <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 font-extrabold text-sm text-[#172033]">
          Recent Google Sheet Sync History
        </div>
        {syncRuns.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No Google Sheet sync runs recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4FAF7] text-slate-500 font-bold">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Trigger</th>
                  <th className="px-4 py-3">Sheet ID</th>
                  <th className="px-4 py-3">Total Rows</th>
                  <th className="px-4 py-3">Imported</th>
                  <th className="px-4 py-3">Skipped</th>
                  <th className="px-4 py-3">Errors</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {syncRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {new Date(run.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-bold">{run.trigger_type}</td>
                    <td className="px-4 py-3 font-mono text-[11px] max-w-[140px] truncate">
                      {run.sheet_id}
                    </td>
                    <td className="px-4 py-3">{run.rows_total}</td>
                    <td className="px-4 py-3 font-extrabold text-[#00845A]">
                      {run.rows_imported}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{run.rows_skipped}</td>
                    <td className="px-4 py-3 text-red-600 font-bold">{run.rows_failed}</td>
                    <td className="px-4 py-3">
                      {run.error_message ? (
                        <span className="text-red-600 font-semibold">{run.error_message}</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#DDF8EC] text-[#004D32] font-bold text-[11px]">
                          OK
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
