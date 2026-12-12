import React, { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, clearAuthSession, getStoredToken, getStoredUser, isNativeApp } from '../lib/api';

export default function ProtectedRoute({ allowedRoles, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const token = getStoredToken();
  const cachedUser = getStoredUser();

  const [status, setStatus] = useState(token ? 'checking' : 'unauthorized');
  const [user, setUser] = useState(cachedUser);

  useEffect(() => {
    let active = true;
    if (!token) {
      setStatus('unauthorized');
      return;
    }

    api
      .getMe()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        if (allowedRoles.includes(res.user.role)) {
          setStatus('authorized');
        } else if (isNativeApp()) {
          clearAuthSession();
          setStatus('unauthorized');
        } else {
          setStatus('forbidden');
        }
      })
      .catch(() => {
        if (!active) return;
        clearAuthSession();
        setStatus('unauthorized');
      });

    return () => {
      active = false;
    };
  }, [token, allowedRoles]);

  const handleSwitchAccount = async () => {
    await api.logout();
    clearAuthSession();
    navigate(`/login?redirect=${encodeURIComponent(location.pathname)}`, { replace: true });
  };

  if (status === 'checking') {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 rounded-full border-4 border-[#DDF8EC] border-t-[#00845A] animate-spin" />
          <p className="text-sm font-medium text-slate-600">Verifying staff session...</p>
        </div>
      </div>
    );
  }

  if (status === 'unauthorized') {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(location.pathname)}`}
        replace
      />
    );
  }

  if (status === 'forbidden') {
    return (
      <div className="max-w-lg mx-auto mt-16 p-8 bg-white rounded-3xl shadow-sm border border-red-100 text-center">
        <h2 className="text-xl font-bold text-[#172033]">Access Restricted</h2>
        <p className="text-sm text-slate-600 mt-2">
          Your signed-in role (<strong>{user?.role}</strong>) is not authorized for this portal.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={handleSwitchAccount}
            className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
          >
            Sign Out &amp; Switch Role
          </button>
          {user?.role === 'scanner' && (
            <a
              href="/scanner"
              className="px-4 py-2 rounded-xl bg-[#00845A] text-white text-sm font-semibold"
            >
              Go to Food Scanner
            </a>
          )}
          {user?.role === 'admin' && (
            <a
              href="/admin"
              className="px-4 py-2 rounded-xl bg-[#00845A] text-white text-sm font-semibold"
            >
              Go to Admin Dashboard
            </a>
          )}
        </div>
      </div>
    );
  }

  return children;
}
