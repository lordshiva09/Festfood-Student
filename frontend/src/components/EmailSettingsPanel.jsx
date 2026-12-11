import React, { useEffect, useState } from 'react';
import {
  Mail,
  Save,
  Send,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Info,
} from 'lucide-react';
import { api } from '../lib/api';

export default function EmailSettingsPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [provider, setProvider] = useState('preview');
  const [emailFrom, setEmailFrom] = useState('FestPass <noreply@festpass.local>');
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [hasSmtpPass, setHasSmtpPass] = useState(false);
  const [resendApiKey, setResendApiKey] = useState('');
  const [hasResendApiKey, setHasResendApiKey] = useState(false);

  const [testRecipient, setTestRecipient] = useState('');
  const [recentLogs, setRecentLogs] = useState([]);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadSettings = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getEmailSettings();
      const s = res.settings;
      setProvider(s.provider || 'preview');
      setEmailFrom(s.emailFrom || '');
      setSmtpHost(s.smtpHost || 'smtp.gmail.com');
      setSmtpPort(s.smtpPort || 587);
      setSmtpSecure(Boolean(s.smtpSecure));
      setSmtpUser(s.smtpUser || '');
      setHasSmtpPass(Boolean(s.hasSmtpPass));
      setHasResendApiKey(Boolean(s.hasResendApiKey));
      setRecentLogs(res.recentLogs || []);
      if (!testRecipient && s.smtpUser) {
        setTestRecipient(s.smtpUser);
      }
    } catch (err) {
      setError(err.message || 'Could not load email settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const res = await api.saveEmailSettings({
        provider,
        emailFrom,
        smtpHost,
        smtpPort: Number(smtpPort),
        smtpSecure,
        smtpUser,
        smtpPass: smtpPass || undefined,
        resendApiKey: resendApiKey || undefined,
      });
      setSmtpPass('');
      setResendApiKey('');
      setHasSmtpPass(Boolean(res.settings?.hasSmtpPass));
      setHasResendApiKey(Boolean(res.settings?.hasResendApiKey));
      setEmailFrom(res.settings?.emailFrom || emailFrom);
      setFeedback(
        provider === 'preview'
          ? 'Saved in Preview Mode (emails logged locally only).'
          : `Live email settings saved (${provider.toUpperCase()}). Now send a Test Email below to verify!`
      );
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Failed to save email settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestSend = async () => {
    setTesting(true);
    setError('');
    setFeedback('');
    try {
      const res = await api.sendTestEmail(testRecipient);
      setFeedback(
        `Test email delivered to ${testRecipient} via ${res.provider?.toUpperCase()}!`
      );
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Test email failed.');
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-emerald-900/10 p-10 text-center text-sm text-slate-500">
        Loading email settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center shrink-0">
              <Mail className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#172033]">
                Live Email Delivery Configuration (Gmail SMTP / Resend)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure Gmail SMTP or Resend so clicking <strong>APPROVE</strong> or{' '}
                <strong>Resend Pass Email</strong> delivers real verification links to students.
              </p>
            </div>
          </div>

          {provider === 'preview' && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-950">
              <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Currently in Preview Mode:</strong> Emails are only logged in the database
                and not sent to students&apos; Gmail inboxes yet. Select <strong>Gmail / SMTP</strong>{' '}
                or <strong>Resend</strong> below to enable real email delivery.
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-xs text-red-800">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {feedback && (
            <div className="rounded-2xl bg-[#DDF8EC] border border-emerald-300 p-4 flex items-center gap-2.5 text-xs font-bold text-[#004D32]">
              <CheckCircle2 className="w-4 h-4 text-[#00845A] shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            {/* Provider Picker */}
            <div>
              <label className="block text-xs font-bold text-[#172033] mb-2">
                Email Provider
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: 'smtp', label: 'Gmail / SMTP' },
                  { id: 'resend', label: 'Resend API' },
                  { id: 'preview', label: 'Preview Only' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setProvider(opt.id)}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                      provider === opt.id
                        ? 'bg-[#004D32] text-white border-[#004D32]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {provider === 'smtp' && (
              <div className="space-y-4 p-4 rounded-2xl bg-[#F4FAF7] border border-emerald-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#172033] mb-1">
                      Gmail / SMTP Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={smtpUser}
                      onChange={(e) => setSmtpUser(e.target.value)}
                      placeholder="yourfestemail@gmail.com"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#172033] mb-1">
                      16-Digit Gmail App Password{' '}
                      {hasSmtpPass && (
                        <span className="text-[#00845A]">(Saved — leave blank to keep)</span>
                      )}
                    </label>
                    <div className="relative">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        value={smtpPass}
                        onChange={(e) => setSmtpPass(e.target.value)}
                        placeholder={hasSmtpPass ? '••••••••••••' : 'abcd efgh ijkl mnop'}
                        className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">SMTP Host</label>
                    <input
                      type="text"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Port</label>
                    <input
                      type="number"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={smtpSecure}
                        onChange={(e) => setSmtpSecure(e.target.checked)}
                        className="accent-[#00845A]"
                      />
                      SSL (Port 465)
                    </label>
                  </div>
                </div>
              </div>
            )}

            {provider === 'resend' && (
              <div className="space-y-3 p-4 rounded-2xl bg-[#F4FAF7] border border-emerald-100">
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1">
                    Resend API Key{' '}
                    {hasResendApiKey && (
                      <span className="text-[#00845A]">(Saved — leave blank to keep)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={resendApiKey}
                    onChange={(e) => setResendApiKey(e.target.value)}
                    placeholder={hasResendApiKey ? 're_••••••••••••' : 're_xxxxxxxxxxxxx'}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#172033] mb-1">
                Sender &ldquo;From&rdquo; Header
              </label>
              <input
                type="text"
                value={emailFrom}
                onChange={(e) => setEmailFrom(e.target.value)}
                placeholder="FestPass <yourfestemail@gmail.com>"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#004D32] hover:bg-[#00845A] disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Email Settings'}
            </button>
          </form>

          {/* Send Test Email */}
          <div className="pt-4 border-t border-slate-100">
            <label className="block text-xs font-bold text-[#172033] mb-2">
              Send Live Test Email
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="Enter email to receive test message"
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs"
              />
              <button
                type="button"
                disabled={testing || !testRecipient.trim()}
                onClick={handleTestSend}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00845A] hover:bg-[#004D32] disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {testing ? 'Sending...' : 'Send Test Email'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Gmail App Password Guide */}
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4 self-start">
          <h3 className="text-sm font-extrabold text-[#172033]">
            Gmail SMTP Setup (30 Seconds)
          </h3>
          <ol className="text-xs text-slate-600 space-y-2.5 list-decimal list-inside leading-relaxed">
            <li>
              Open your Google Account → <strong>Security</strong> and turn ON{' '}
              <strong>2-Step Verification</strong>.
            </li>
            <li>
              Visit{' '}
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-[#00845A] underline"
              >
                myaccount.google.com/apppasswords
              </a>{' '}
              and create an App Password named <code>FestPass</code>.
            </li>
            <li>
              Copy the 16-character code Google gives you (normal Gmail login password does{' '}
              <strong>NOT</strong> work for SMTP).
            </li>
            <li>
              Select <strong>Gmail / SMTP</strong> here, enter your Gmail + that 16-character App
              Password, click <strong>Save Email Settings</strong>, and test!
            </li>
          </ol>
          <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-3">
            Your App Password / API key is encrypted with AES-256-GCM before being stored in
            PostgreSQL.
          </p>
        </div>
      </div>

      {/* Recent Email Logs */}
      <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 font-extrabold text-sm text-[#172033]">
          Recent Email Delivery Logs
        </div>
        {recentLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No email logs yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4FAF7] text-slate-500 font-bold">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Error Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {new Date(log.sent_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold">{log.recipient_email}</td>
                    <td className="px-4 py-3">{log.subject}</td>
                    <td className="px-4 py-3 uppercase font-mono text-[11px]">{log.provider}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                          log.delivery_status === 'SENT'
                            ? 'bg-[#DDF8EC] text-[#004D32]'
                            : log.delivery_status === 'FAILED'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {log.delivery_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-red-600 max-w-xs truncate">
                      {log.error_message || '—'}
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
