import React, { useState } from 'react';
import { Hash, Mail, Phone, Landmark, Check } from 'lucide-react';
import {
  FestPassLogoMark,
  CardHeaderWave,
  CardFooterWave,
  CardBackdropDecor,
} from './FestPassArtwork';
import { resolveUploadUrl } from '../lib/api';

export default function StudentIdCard({ student, foodQr, wrapperClassName = '' }) {
  const photoUrl = resolveUploadUrl(student?.photoPath);
  const [photoError, setPhotoError] = useState(false);
  const remaining = foodQr?.remainingScans ?? 3;
  const isExhausted = remaining <= 0;

  return (
    <div className={`print-id-wrapper ${wrapperClassName}`}>
      <article className="print-card-container relative w-full max-w-[420px] mx-auto bg-white rounded-[28px] shadow-[0_22px_55px_rgba(15,23,42,0.18)] border border-indigo-950/10 overflow-hidden select-none">
        {/* Midnight Navy & Royal Indigo Curved Header */}
        <div className="relative h-[126px] px-6 pt-5 pb-8 text-white">
          <CardHeaderWave theme="royal" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FestPassLogoMark className="w-7 h-7 shrink-0" color="#FDE68A" />
              <div className="min-w-0">
                <div className="text-[20px] font-extrabold leading-tight tracking-tight">
                  FestPass
                </div>
                <div className="text-[10.5px] text-indigo-100/95 font-medium whitespace-nowrap">
                  College Fest ID
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="w-[1px] h-7 bg-amber-300/40" />
              <div className="text-[10.5px] italic font-medium text-amber-100 whitespace-nowrap">
                Dream &middot; Participate &middot; Celebrate
              </div>
            </div>
          </div>
        </div>

        {/* Main Card Body */}
        <div className="relative px-7 pt-2 pb-7">
          <CardBackdropDecor crowdBottom="bottom-0" />

          <div className="relative z-10">
            {photoUrl && !photoError && (
              <div className="flex justify-center mb-3">
                <img
                  src={photoUrl}
                  alt={student.fullName}
                  onError={() => setPhotoError(true)}
                  className="w-16 h-16 rounded-full object-cover border-2 border-[#4F46E5] shadow-sm"
                />
              </div>
            )}

            <h2 className="text-center text-[26px] leading-tight font-extrabold text-[#0F172A] tracking-tight">
              {student.fullName}
            </h2>

            <div className="w-36 h-[3px] bg-gradient-to-r from-[#4F46E5] via-[#6366F1] to-[#F59E0B] rounded-full mx-auto my-2.5" />

            <div className="text-center">
              <div className="text-[15px] font-bold text-[#1E1B4B] uppercase tracking-wide">
                {student.course}
              </div>
              {student.department &&
                student.department.toLowerCase() !== student.course?.toLowerCase() && (
                  <div className="text-xs font-medium text-slate-500 mt-0.5">
                    {student.department}
                  </div>
                )}
            </div>

            {/* Clean Info Rows */}
            <dl className="mt-6 space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-full bg-[#EEF2FF] border border-indigo-100 flex items-center justify-center shrink-0">
                  <Hash className="w-4 h-4 text-[#4338CA]" strokeWidth={2.3} />
                </div>
                <dt className="w-16 shrink-0 text-sm font-medium text-slate-500">Reg. No.</dt>
                <dd className="text-sm font-bold text-[#0F172A] tracking-wide font-mono">
                  {student.registrationCode}
                </dd>
              </div>

              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-full bg-[#EEF2FF] border border-indigo-100 flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4 text-[#4338CA]" strokeWidth={2.2} />
                </div>
                <dt className="w-16 shrink-0 text-sm font-medium text-slate-500">Email</dt>
                <dd className="text-sm font-bold text-[#0F172A] break-all">
                  {student.email}
                </dd>
              </div>

              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-full bg-[#EEF2FF] border border-indigo-100 flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4 text-[#4338CA]" strokeWidth={2.2} />
                </div>
                <dt className="w-16 shrink-0 text-sm font-medium text-slate-500">Phone</dt>
                <dd className="text-sm font-bold text-[#0F172A]">
                  {student.phone}
                </dd>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-full bg-[#EEF2FF] border border-indigo-100 flex items-center justify-center shrink-0 mt-0.5">
                  <Landmark className="w-4 h-4 text-[#4338CA]" strokeWidth={2.2} />
                </div>
                <dt className="w-16 shrink-0 text-sm font-medium text-slate-500 pt-1">College</dt>
                <dd className="text-sm font-bold text-[#0F172A] leading-snug">
                  {student.collegeName}
                </dd>
              </div>
            </dl>

            {/* Food Collection Eligible Badge */}
            <div className="mt-7">
              <div
                className={`w-full rounded-full border px-4 py-3 flex items-center justify-center gap-2.5 ${
                  isExhausted
                    ? 'bg-amber-50 border-amber-300/80'
                    : 'bg-[#EEF2FF] border-[#4F46E5]/25'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                    isExhausted ? 'bg-amber-600' : 'bg-[#0F172A]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 text-[#FDE68A]" strokeWidth={3} />
                </span>
                <span
                  className={`text-sm font-bold ${
                    isExhausted ? 'text-amber-900' : 'text-[#1E1B4B]'
                  }`}
                >
                  Food Collection Eligible
                  {isExhausted ? ' (All 3 Scans Used)' : ''}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Midnight Navy & Gold Curved Footer */}
        <div className="relative h-[96px] flex flex-col items-center justify-end pb-4 px-6 text-white">
          <CardFooterWave theme="royal" />
          <div className="relative z-10 text-center">
            <div className="font-fest-script text-[32px] leading-none font-bold tracking-wide text-amber-100 drop-shadow-sm">
              Enjoy the Fest!
            </div>
            <svg
              viewBox="0 0 180 12"
              className="w-36 h-2.5 mx-auto mt-0.5 text-amber-300/80"
              fill="none"
            >
              <path
                d="M4 9 C55 2, 125 2, 176 7"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      </article>
    </div>
  );
}
