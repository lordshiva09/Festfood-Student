import React from 'react';

export function FestPassLogoMark({ className = 'w-8 h-8', color = '#FFFFFF' }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M36.5 8.5L14.5 34.5C13.2 36.1 14.3 38.5 16.4 38.5H28.2L24.5 53.8C24 56.1 26.8 57.6 28.4 55.8L50.5 29.8C51.8 28.2 50.7 25.8 48.6 25.8H36.8L40.5 10.5C41 8.2 38.1 6.7 36.5 8.5Z"
        fill={color}
      />
    </svg>
  );
}

export function CardHeaderWave({ theme = 'royal' }) {
  const palette =
    theme === 'royal'
      ? {
          base: '#0F172A',
          deep: '#1E1B4B',
          accent: '#4F46E5',
          highlight: '#F59E0B',
        }
      : {
          base: '#004D32',
          deep: '#004129',
          accent: '#00845A',
          highlight: '#34D399',
        };

  return (
    <svg
      viewBox="0 0 420 128"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    >
      <rect width="420" height="128" fill={palette.base} />
      <path
        d="M275 0 C320 45, 370 55, 420 25 L420 100 C340 95, 220 125, 0 128 L0 0 Z"
        fill={palette.deep}
        opacity="0.92"
      />
      <path
        d="M0 108 C125 78, 240 120, 420 70 L420 128 L0 128 Z"
        fill={palette.accent}
        opacity="0.7"
      />
      <path
        d="M0 116 C135 72, 270 114, 420 83 L420 128 L0 128 Z"
        fill={palette.highlight}
        opacity="0.85"
      />
      <path
        d="M0 121 C132 76, 272 119, 420 89 L420 128 L0 128 Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function CardFooterWave({ theme = 'royal' }) {
  const palette =
    theme === 'royal'
      ? {
          base: '#0F172A',
          deep: '#1E1B4B',
          accent: '#4F46E5',
          highlight: '#F59E0B',
        }
      : {
          base: '#004D32',
          deep: '#006944',
          accent: '#00845A',
          highlight: '#34D399',
        };

  return (
    <svg
      viewBox="0 0 420 106"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    >
      <path
        d="M0 14 C140 56, 290 4, 420 26 L420 106 L0 106 Z"
        fill={palette.highlight}
        opacity="0.75"
      />
      <path
        d="M0 19 C142 60, 290 8, 420 30 L420 106 L0 106 Z"
        fill={palette.accent}
        opacity="0.78"
      />
      <path
        d="M0 26 C155 69, 285 23, 420 13 L420 106 L0 106 Z"
        fill={palette.base}
      />
      <path
        d="M220 106 C285 60, 355 56, 420 68 L420 106 Z"
        fill={palette.deep}
        opacity="0.8"
      />
    </svg>
  );
}

export function CardBackdropDecor({ crowdBottom = 'bottom-16' }) {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
      {/* Subtle 4-point sparkles */}
      <svg
        viewBox="0 0 24 24"
        className="absolute top-32 right-7 w-7 h-7 text-slate-300/60"
        fill="currentColor"
      >
        <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        className="absolute top-36 left-14 w-5 h-5 text-slate-300/50"
        fill="currentColor"
      >
        <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        className="absolute bottom-28 left-12 w-6 h-6 text-slate-300/45"
        fill="currentColor"
      >
        <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        className="absolute bottom-36 right-9 w-4 h-4 text-slate-300/45"
        fill="currentColor"
      >
        <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
      </svg>

      {/* Subtle festival crowd silhouette */}
      <svg
        viewBox="0 0 420 75"
        className={`absolute left-0 right-0 ${crowdBottom} w-full h-16 text-slate-200/55`}
        preserveAspectRatio="none"
        fill="currentColor"
      >
        <path d="M0 75 L0 48 L14 35 L18 48 L28 24 L35 45 L46 30 L52 46 L68 18 L74 44 L86 28 L94 48 L110 22 L118 44 L132 32 L140 50 L158 20 L166 46 L180 30 L188 47 L205 19 L213 45 L228 27 L236 48 L254 22 L262 46 L276 31 L284 48 L302 18 L310 46 L325 28 L334 48 L352 21 L360 45 L376 30 L385 47 L402 24 L410 46 L420 35 L420 75 Z" />
      </svg>
    </div>
  );
}
