import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, QrCode, LogIn, LogOut } from 'lucide-react';
import { FestPassLogoMark } from './FestPassArtwork';
import { api, clearAuthSession, getStoredUser, isNativeApp } from '../lib/api';

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = getStoredUser();
  const nativeApp = isNativeApp();

  if (location.pathname.startsWith('/verify')) {
    return null;
  }

  const handleLogout = async () => {
    await api.logout();
    clearAuthSession();
    navigate('/login');
  };

  const navLinkClass = (active) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
      active
        ? 'bg-[#DDF8EC] text-[#004D32]'
        : 'text-emerald-50/90 hover:bg-white/10 hover:text-white'
    }`;

  const homeDestination = nativeApp
    ? '/scanner'
    : user?.role === 'admin'
    ? '/admin'
    : user?.role === 'scanner'
    ? '/scanner'
    : '/';

  return (
    <header className="no-print sticky top-0 z-40 bg-[#004D32] border-b border-emerald-900/60 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to={homeDestination} className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-[#00845A] flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
            <FestPassLogoMark className="w-5 h-5" />
          </div>
          <div>
            <span className="text-white font-extrabold text-lg tracking-tight block leading-none">
              FestPass
            </span>
            <span className="text-[11px] text-emerald-200/90 font-medium tracking-wide">
              College Fest &amp; Food Pass
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          {!nativeApp && (
            <Link
              to="/admin"
              className={navLinkClass(location.pathname.startsWith('/admin'))}
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          )}

          <Link
            to="/scanner"
            className={navLinkClass(location.pathname.startsWith('/scanner'))}
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">Scanner</span>
          </Link>

          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
              title={`Signed in as ${user.fullName} (${user.role})`}
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          ) : (
            <Link
              to="/login"
              className={navLinkClass(location.pathname === '/login')}
            >
              <LogIn className="w-4 h-4" />
              <span className="hidden sm:inline">Staff Login</span>
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
