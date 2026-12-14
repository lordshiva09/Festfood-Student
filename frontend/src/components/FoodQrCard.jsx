import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Utensils, ShieldAlert } from 'lucide-react';
import {
  FestPassLogoMark,
  CardHeaderWave,
  CardFooterWave,
  CardBackdropDecor,
} from './FestPassArtwork';

export default function FoodQrCard({ student, foodQr, wrapperClassName = '' }) {
  const maxScans = foodQr?.maxScans ?? 3;
  const scanCount = foodQr?.scanCount ?? 0;
  const remainingScans = Math.max(foodQr?.remainingScans ?? maxScans - scanCount, 0);
  const isExhausted = remainingScans === 0 || !foodQr?.isActive || foodQr?.status === 'EXHAUSTED';
  const remainingLabel =
    remainingScans === 1 ? '1 scan remaining' : `${remainingScans} scans remaining`;

  return (
    <div className={`print-qr-wrapper ${wrapperClassName}`}>
      <article className="print-card-container relative w-full max-w-[420px] mx-auto bg-white rounded-[28px] shadow-[0_22px_55px_rgba(15,23,42,0.18)] border border-indigo-950/10 overflow-hidden select-none">
        {/* Midnight Navy & Royal Indigo Curved Header */}
        <div className="relative h-[126px] px-6 pt-5 pb-8 text-white">
          <CardHeaderWave theme="royal" />
          <div className="relative z-10 flex items-center gap-3">
            <FestPassLogoMark className="w-9 h-9 shrink-0" color="#FDE68A" />
            <div>
              <div className="text-[23px] font-extrabold leading-tight tracking-tight">
                FestPass
              </div>
              <div className="text-xs text-indigo-100/95 font-medium">
                College Fest Food Collection Pass
              </div>
            </div>
          </div>
        </div>

        {/* Main Card Body */}
        <div className="relative px-7 pt-1 pb-6">
          <CardBackdropDecor crowdBottom="bottom-0" />

          <div className="relative z-10">
            {/* Heading flanked by lines */}
            <div className="flex items-center gap-3">
              <div className="h-[1px] flex-1 bg-indigo-200" />
              <h2 className="text-lg font-extrabold text-[#0F172A] tracking-tight">
                Food Collection QR
              </h2>
              <div className="h-[1px] flex-1 bg-indigo-200" />
            </div>

            <p className="text-center text-xs font-medium text-slate-500 mt-1">
              Show this QR at food counter
            </p>
            <p className="text-center text-xs font-extrabold text-[#1E1B4B] mt-1">
              {student.fullName} &middot;{' '}
              <span className="font-mono text-[#4338CA]">{student.registrationCode}</span>
            </p>

            {/* QR Frame with 4 Royal Indigo / Navy Corner Brackets */}
            <div className="mt-5 flex justify-center">
              <div className="relative p-4">
                <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-[#4338CA] rounded-tl-xl" />
                <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-[#4338CA] rounded-tr-xl" />
                <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-[#0F172A] rounded-bl-xl" />
                <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-[#0F172A] rounded-br-xl" />

                <div className="bg-white rounded-2xl p-3 shadow-[0_8px_25px_rgba(15,23,42,0.07)] border border-slate-100 relative overflow-hidden">
                  {!isExhausted && foodQr?.qrPayload ? (
                    <QRCodeSVG
                      value={foodQr.qrPayload}
                      size={212}
                      level="M"
                      bgColor="#FFFFFF"
                      fgColor="#0F172A"
                    />
                  ) : (
                    <div className="w-[212px] h-[212px] rounded-xl bg-red-50 border-2 border-dashed border-red-300 flex flex-col items-center justify-center p-4 text-center">
                      <ShieldAlert className="w-12 h-12 text-red-600 mb-2" />
                      <div className="text-sm font-extrabold text-red-700 tracking-wide">
                        SCAN LIMIT REACHED
                      </div>
                      <p className="text-xs text-red-600 mt-1.5 leading-relaxed">
                        This QR code has already been used 3 times today and will reset tomorrow.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Valid for Food Collection Callout */}
            <div className="mt-5">
              <div
                className={`rounded-2xl border p-4 flex items-center gap-4 ${
                  isExhausted
                    ? 'bg-red-50 border-red-200'
                    : 'bg-[#EEF2FF] border-[#4F46E5]/25'
                }`}
              >
                <div
                  className={`pr-3.5 border-r flex items-center justify-center shrink-0 ${
                    isExhausted ? 'border-red-200' : 'border-[#4F46E5]/25'
                  }`}
                >
                  <Utensils
                    className={`w-7 h-7 ${isExhausted ? 'text-red-700' : 'text-[#1E1B4B]'}`}
                    strokeWidth={2}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div
                    className={`text-sm font-extrabold ${
                      isExhausted ? 'text-red-800' : 'text-[#0F172A]'
                    }`}
                  >
                    {isExhausted ? 'SCAN LIMIT REACHED' : 'Valid for Food Collection'}
                  </div>
                  <p
                    className={`text-xs mt-0.5 leading-snug ${
                      isExhausted ? 'text-red-700' : 'text-slate-600'
                    }`}
                  >
                    {isExhausted
                      ? 'This QR code has already been used 3 times today and resets tomorrow.'
                      : 'Max 3 scans/day · Resets daily on next date.'}
                  </p>

                  {/* Remaining scans indicator */}
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        isExhausted
                          ? 'bg-red-600 text-white'
                          : remainingScans === 1
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-[#0F172A] text-amber-200'
                      }`}
                    >
                      {remainingLabel}
                    </span>

                    <div className="flex items-center gap-1.5" aria-label="Scan progress">
                      {[1, 2, 3].map((slot) => {
                        const used = slot <= scanCount;
                        return (
                          <span
                            key={slot}
                            className={`w-2.5 h-2.5 rounded-full border ${
                              used
                                ? isExhausted
                                  ? 'bg-red-600 border-red-600'
                                  : 'bg-[#4F46E5] border-[#4F46E5]'
                                : 'bg-white border-[#4F46E5]/40'
                            }`}
                            title={used ? `Scan ${slot} used` : `Scan ${slot} available`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Midnight Navy & Gold Curved Footer */}
        <div className="relative h-[96px] flex flex-col items-center justify-end pb-4 px-6 text-white">
          <CardFooterWave theme="royal" />
          <div className="relative z-10 text-center">
            <div className="text-base font-extrabold tracking-tight text-amber-100">FestPass</div>
            <div className="text-[11px] text-indigo-100/95 font-medium mt-0.5">
              Official Food Pass &middot;{' '}
              <span className="font-mono font-bold text-amber-200">{student.registrationCode}</span>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
