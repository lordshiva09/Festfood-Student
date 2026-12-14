import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Printer,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Utensils,
  CreditCard,
  QrCode,
} from 'lucide-react';
import { api } from '../lib/api';
import StudentIdCard from '../components/StudentIdCard';
import FoodQrCard from '../components/FoodQrCard';

export default function VerifyPassPage() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [passData, setPassData] = useState(null);
  const [mobileTab, setMobileTab] = useState('both'); // 'both' | 'id' | 'qr'

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    api
      .verifyPass(token)
      .then((data) => {
        if (!active) return;
        setPassData(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Verification link is invalid or expired.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handlePrintCard = (mode) => {
    const className = mode === 'id' ? 'printing-id-card' : 'printing-qr-card';
    document.body.classList.remove('printing-id-card', 'printing-qr-card');
    document.body.classList.add(className);

    const cleanup = () => {
      document.body.classList.remove('printing-id-card', 'printing-qr-card');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    setTimeout(() => {
      window.print();
      // Fallback cleanup in case browser does not fire afterprint
      setTimeout(cleanup, 1500);
    }, 80);
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4">
        <div className="w-11 h-11 rounded-full border-4 border-[#DDF8EC] border-t-[#00845A] animate-spin" />
        <p className="mt-4 text-sm font-semibold text-[#004D32]">
          Verifying your FestPass credentials...
        </p>
      </div>
    );
  }

  if (error || !passData) {
    return (
      <div className="max-w-lg mx-auto px-4 mt-14">
        <div className="bg-white rounded-3xl shadow-xl border border-red-100 p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#172033] mt-4">
            Verification Link Unavailable
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">{error}</p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white text-sm font-bold transition"
            >
              Back to Registration Form
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { student, foodQr, expiresAt } = passData;
  const remainingScans = foodQr?.remainingScans ?? 0;
  const isExhausted = remainingScans === 0;

  return (
    <div className="min-h-screen pb-16 bg-slate-50">
      {/* Top Status Banner (hidden in print) */}
      <div className="no-print bg-gradient-to-r from-[#0F172A] via-[#1E1B4B] to-[#4338CA] text-white py-6 px-4 shadow-md">
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/30 text-xs font-bold text-amber-200">
              <ShieldCheck className="w-3.5 h-3.5" />
              VERIFIED FESTPASS PORTAL
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold mt-2 tracking-tight">
              Welcome, {student.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-indigo-100/90 mt-1">
              Registration <span className="font-mono font-bold text-amber-200">{student.registrationCode}</span>{' '}
              &middot; Link valid until {new Date(expiresAt).toLocaleDateString()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`px-4 py-2.5 rounded-2xl border flex items-center gap-2.5 ${
                isExhausted
                  ? 'bg-red-500/20 border-red-200/40 text-red-50'
                  : 'bg-white/10 border-amber-300/30 text-white'
              }`}
            >
              <Utensils className="w-5 h-5 text-amber-300" />
              <div className="text-left">
                <div className="text-[11px] uppercase tracking-wider opacity-85 font-semibold">
                  Food Collection Balance
                </div>
                <div className="text-sm font-extrabold">
                  {isExhausted
                    ? '0 scans remaining (Exhausted)'
                    : `${remainingScans} of ${foodQr.maxScans} scans remaining`}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Exhausted Alert Banner (hidden in print) */}
      {isExhausted && (
        <div className="no-print max-w-5xl mx-auto px-4 mt-6">
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-red-900">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-extrabold text-sm">SCAN LIMIT REACHED</div>
              <p className="text-xs text-red-700 mt-0.5">
                This QR code has already been used 3 times today and will reset automatically on
                the next date. Your Digital Student ID Card remains valid for fest entry.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Mobile View Switcher (hidden in print) */}
      <div className="no-print max-w-5xl mx-auto px-4 mt-6 flex md:hidden justify-center">
        <div className="inline-flex p-1 rounded-2xl bg-white border border-indigo-100 shadow-xs">
          <button
            type="button"
            onClick={() => setMobileTab('both')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              mobileTab === 'both' ? 'bg-[#0F172A] text-white' : 'text-slate-600'
            }`}
          >
            Both Cards
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('id')}
            className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              mobileTab === 'id' ? 'bg-[#0F172A] text-white' : 'text-slate-600'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            ID Card
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('qr')}
            className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              mobileTab === 'qr' ? 'bg-[#0F172A] text-white' : 'text-slate-600'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            Food QR
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="max-w-5xl mx-auto px-4 mt-7 grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        {/* Digital Student ID Card Column */}
        <div className={mobileTab === 'qr' ? 'hidden md:block' : 'block'}>
          <div className="no-print flex items-center justify-between max-w-[420px] mx-auto mb-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1E1B4B]">
              Digital Student ID Card
            </h2>
            <button
              type="button"
              onClick={() => handlePrintCard('id')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#4338CA] text-white text-xs font-bold shadow-sm transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              PRINT ID CARD
            </button>
          </div>

          <StudentIdCard student={student} foodQr={foodQr} />
        </div>

        {/* Food Collection QR Card Column */}
        <div className={mobileTab === 'id' ? 'hidden md:block' : 'block'}>
          <div className="no-print flex items-center justify-between max-w-[420px] mx-auto mb-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1E1B4B]">
              Food Collection QR Card
            </h2>
            <button
              type="button"
              onClick={() => handlePrintCard('qr')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4338CA] hover:bg-[#0F172A] text-white text-xs font-bold shadow-sm transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              PRINT QR CARD
            </button>
          </div>

          <FoodQrCard student={student} foodQr={foodQr} />
        </div>
      </div>

      {/* Redemption History & Registered Events (hidden in print) */}
      <div className="no-print max-w-5xl mx-auto px-4 mt-10 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-indigo-100">
          <h3 className="text-base font-extrabold text-[#0F172A] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#4338CA]" />
            Food Collection Log
          </h3>
          {foodQr.redemptions && foodQr.redemptions.length > 0 ? (
            <ul className="mt-4 space-y-2.5">
              {foodQr.redemptions.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#EEF2FF]/70 border border-indigo-100 text-xs"
                >
                  <span className="inline-flex items-center gap-2 font-bold text-[#1E1B4B]">
                    <CheckCircle2 className="w-4 h-4 text-[#4338CA]" />
                    Meal Collection {item.scan_number}/3
                  </span>
                  <span className="text-slate-600">
                    {new Date(item.scanned_at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 mt-3">
              No food scans redeemed yet. Present your Food Collection QR at the food counter.
            </p>
          )}
        </div>

        <div className="bg-white rounded-3xl p-6 shadow-sm border border-indigo-100">
          <h3 className="text-base font-extrabold text-[#0F172A]">
            Registered Fest Participation
          </h3>
          <div className="mt-3 text-xs text-slate-600 space-y-2">
            <div>
              <span className="font-semibold text-slate-500">Year &amp; Roll No:</span>{' '}
              <strong className="text-[#0F172A]">
                {student.yearOfStudy} &middot; {student.rollNumber}
              </strong>
            </div>
            <div>
              <span className="font-semibold text-slate-500">Registration Type:</span>{' '}
              <strong className="text-[#0F172A]">
                {student.registrationType}
                {student.teamName ? ` (${student.teamName})` : ''}
              </strong>
            </div>
            <div>
              <span className="font-semibold text-slate-500 block mb-1.5">Events:</span>
              <div className="flex flex-wrap gap-1.5">
                {(student.events || []).map((ev) => (
                  <span
                    key={ev}
                    className="px-2.5 py-1 rounded-full bg-[#EEF2FF] text-[#3730A3] font-bold text-[11px]"
                  >
                    {ev}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
