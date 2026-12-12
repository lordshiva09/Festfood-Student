import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, QrCode, Lock, User, AlertCircle, Settings, Wifi, CheckCircle2 } from 'lucide-react';
import { api, getApiBase, isNativeApp, saveAuthSession, setCustomApiBase } from '../lib/api';
import { FestPassLogoMark } from '../components/FestPassArtwork';

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectPath = searchParams.get('redirect') || '';

  const nativeApp = isNativeApp();
  const [role, setRole] = useState(
    nativeApp || redirectPath.startsWith('/scanner') ? 'scanner' : 'admin'
  );
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showServerBox, setShowServerBox] = useState(false);
  const [serverUrl, setServerUrl] = useState(getApiBase());
  const [checkingServer, setCheckingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState(null);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login({ identifier, password, role });
      saveAuthSession(res.token, res.user);
      if (redirectPath && ((res.user.role === 'admin' && redirectPath.startsWith('/admin')) || (res.user.role === 'scanner' && redirectPath.startsWith('/scanner')))) {
        navigate(redirectPath, { replace: true });
      } else {
        navigate(res.user.role === 'admin' ? '/admin' : '/scanner', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Invalid credentials');
      if (err.isNetworkError) {
        setShowServerBox(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveServerUrl = () => {
    setCustomApiBase(serverUrl);
    const active = getApiBase();
    setServerUrl(active);
    setServerStatus({
      ok: true,
      message: `Saved active backend URL: ${active || window.location.origin}`,
    });
  };

  const handleTestConnection = async () => {
    setCheckingServer(true);
    setServerStatus(null);
    setCustomApiBase(serverUrl);
    const active = getApiBase();
    setServerUrl(active);
    try {
      const res = await api.checkHealth();
      setServerStatus({
        ok: true,
        message: `Connected to ${res?.service || 'FestPass Backend'} at ${active || window.location.origin}`,
      });
    } catch (err) {
      setServerStatus({
        ok: false,
        message: err.message || 'Unable to connect to backend server.',
      });
    } finally {
      setCheckingServer(false);
    }
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-emerald-900/10 overflow-hidden">
        <div className="bg-gradient-to-br from-[#004D32] to-[#00845A] px-7 py-7 text-white text-center">
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center mx-auto mb-3">
            <FestPassLogoMark className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {nativeApp ? 'FestPass Food Scanner' : 'FestPass Staff Portal'}
          </h1>
          <p className="text-xs text-emerald-100 mt-1">
            {nativeApp
              ? 'Sign in with your Food Counter Scanner credentials'
              : 'Role-based access for Fest Administrators and Food Counter Staff'}
          </p>
        </div>

        <div className="p-7">
          {/* Role Selector (web only; native APK is dedicated to Food Scanner) */}
          {!nativeApp && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F4FAF7] border border-emerald-100 mb-6">
              <button
                type="button"
                onClick={() => {
                  setRole('admin');
                  setError('');
                }}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  role === 'admin'
                    ? 'bg-[#004D32] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#004D32]'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  setRole('scanner');
                  setError('');
                }}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  role === 'scanner'
                    ? 'bg-[#00845A] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#004D32]'
                }`}
              >
                <QrCode className="w-4 h-4" />
                Food Scanner
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-medium text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#172033] mb-1.5">
                Username or Email
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter username or email"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-[#00845A] focus:ring-3 focus:ring-[#DDF8EC]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172033] mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-[#00845A] focus:ring-3 focus:ring-[#DDF8EC]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#00845A] hover:bg-[#004D32] disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-emerald-900/15 transition cursor-pointer mt-2"
            >
              {loading
                ? 'Signing In...'
                : role === 'admin'
                ? 'Sign In to Admin Dashboard'
                : 'Sign In to Scanner App'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowServerBox((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#004D32] cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                {showServerBox ? 'Hide Server URL Settings' : 'Mobile APK: Configure Server API URL'}
              </button>
              <span className="text-[11px] font-mono text-slate-400 truncate max-w-[160px]" title={getApiBase() || 'Same Origin'}>
                {getApiBase() || 'Same Origin'}
              </span>
            </div>

            {showServerBox && (
              <div className="mt-2.5 space-y-2">
                <div className="text-[11px] text-slate-500">
                  Active Backend URL: <span className="font-mono text-slate-700">{getApiBase() || window.location.origin}</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="http://10.235.4.220:5000 or http://localhost:5000"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleSaveServerUrl}
                    className="px-3.5 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-bold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={checkingServer}
                    onClick={handleTestConnection}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-60 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Wifi className="w-3.5 h-3.5 text-[#00845A]" />
                    {checkingServer ? 'Testing...' : 'Test Connection'}
                  </button>
                  <span className="text-[11px] text-slate-400">Clear & Save to reset</span>
                </div>
                {serverStatus && (
                  <div
                    className={`rounded-xl px-3 py-2 flex items-start gap-2 text-xs font-medium ${
                      serverStatus.ok
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border border-red-200 text-red-800'
                    }`}
                  >
                    {serverStatus.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <span>{serverStatus.message}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
