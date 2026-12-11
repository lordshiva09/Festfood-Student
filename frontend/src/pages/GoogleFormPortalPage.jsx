import React from 'react';
import { ExternalLink, Sparkles, UserCheck, ShieldCheck, QrCode, Mail } from 'lucide-react';
import { FestPassLogoMark } from '../components/FestPassArtwork';

const GOOGLE_FORM_URL =
  import.meta.env.VITE_GOOGLE_FORM_URL ||
  'https://docs.google.com/forms/d/e/1FAIpQLSeKxwfXjiAFn4KV5ZwlM0j8ejdy9F_4IjPoJArxDJu2rLQw7A/viewform';

export default function GoogleFormPortalPage() {
  return (
    <div className="min-h-[85vh] pb-16">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#004D32] via-[#006341] to-[#00845A] text-white">
        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-14 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/15 text-xs font-semibold text-emerald-100 mb-5">
            <Sparkles className="w-3.5 h-3.5" />
            Dream &middot; Participate &middot; Celebrate
          </div>

          <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center mx-auto mb-4 shadow-lg">
            <FestPassLogoMark className="w-9 h-9" />
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            College Fest Official Registration
          </h1>
          <p className="text-sm sm:text-base text-emerald-100/90 mt-3 max-w-xl mx-auto leading-relaxed">
            Submit your registration through our official Google Form. Once our fest coordinators
            verify your details, your Digital Student ID Card and Food Collection QR Pass will be
            sent directly to your Gmail.
          </p>

          <div className="mt-8">
            <a
              href={GOOGLE_FORM_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2.5 px-8 py-4 rounded-2xl bg-white text-[#004D32] hover:bg-[#DDF8EC] font-extrabold text-sm sm:text-base shadow-xl transition"
            >
              Open Official Google Form
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>
      </section>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 -mt-8 relative z-10">
        <div className="bg-white rounded-3xl shadow-xl border border-emerald-900/10 p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-100 p-5">
            <div className="w-10 h-10 rounded-xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center mb-3">
              <UserCheck className="w-5 h-5" />
            </div>
            <h2 className="font-extrabold text-sm text-[#172033]">1. Fill Google Form</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Enter your name, Gmail address, college, department, roll number, and events in the
              official Google Form.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-100 p-5">
            <div className="w-10 h-10 rounded-xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center mb-3">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="font-extrabold text-sm text-[#172033]">2. Coordinator Review</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Responses sync directly from Google Sheets into FestPass as Pending for coordinator
              verification.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-100 p-5">
            <div className="w-10 h-10 rounded-xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center mb-3">
              <div className="flex items-center gap-0.5">
                <Mail className="w-4 h-4" />
                <QrCode className="w-4 h-4" />
              </div>
            </div>
            <h2 className="font-extrabold text-sm text-[#172033]">3. Receive Email Pass</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              After approval, click <strong>VIEW MY FESTPASS</strong> in your email to access your
              Digital ID Card &amp; 3-scan Food Collection QR.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
