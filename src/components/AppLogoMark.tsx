import React, {useState} from 'react';
import {BookOpen} from 'lucide-react';
import {AppItem} from '../types';

interface AppLogoMarkProps {
  app: Pick<AppItem, 'name' | 'iconKey' | 'logoDataUrl'>;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'w-11 h-11',
  md: 'w-16 h-16',
  lg: 'w-20 h-20',
};

export const AppLogoMark: React.FC<AppLogoMarkProps> = ({app, size = 'md'}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (app.logoDataUrl && !imgFailed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden ring-2 ring-indigo-300/60 bg-white flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.45)]`}
      >
        <img
          src={app.logoDataUrl}
          alt={app.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  switch (app.iconKey) {
    case 'pw':
      return (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full bg-white ring-2 ring-indigo-300/70 flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.5)]`}
        >
          <svg viewBox="0 0 64 64" className="w-[88%] h-[88%]" aria-hidden="true">
            <circle cx="32" cy="32" r="28" fill="#111111" stroke="#ffffff" strokeWidth="2.5" />
            <text
              x="26"
              y="29"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="20"
              fontWeight="700"
              fontFamily="Georgia, serif"
            >
              P
            </text>
            <text
              x="38"
              y="47"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="19"
              fontWeight="700"
              fontFamily="Georgia, serif"
            >
              W
            </text>
            <path d="M18 42L46 21" stroke="#ffffff" strokeWidth="1.4" opacity="0.45" />
          </svg>
        </div>
      );

    case 'vidyagram':
      return (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full bg-black ring-2 ring-indigo-300/70 flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.5)]`}
        >
          <svg viewBox="0 0 64 64" className="w-[90%] h-[90%]" aria-hidden="true">
            <circle cx="32" cy="32" r="28" fill="#09090b" stroke="#f5c542" strokeWidth="2.5" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#f5c542" strokeWidth="1" strokeDasharray="3 2" />
            <path d="M32 18L35 28L32 25L29 28Z" fill="#fbbf24" />
            <path d="M19 34L29 31L27 34L29 37Z" fill="#fbbf24" opacity="0.8" />
            <path d="M45 34L35 31L37 34L35 37Z" fill="#fbbf24" opacity="0.8" />
            <circle cx="32" cy="33" r="6" fill="#f59e0b" />
            <path d="M20 42C25 39 29 39 32 41C35 39 39 39 44 42L42 46C38 43 35 43 32 45C29 43 26 43 22 46Z" fill="#fde68a" />
            <text x="32" y="15" textAnchor="middle" fill="#fde68a" fontSize="5" fontWeight="700" letterSpacing="0.8">
              VIDYAGRAM
            </text>
          </svg>
        </div>
      );

    case 'nexttopper':
      return (
        <div
          className={`${SIZE_CLASSES[size]} rounded-2xl bg-[#27272e] ring-2 ring-slate-500/60 flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.5)]`}
        >
          <svg viewBox="0 0 64 64" className="w-[78%] h-[78%]" aria-hidden="true">
            <path
              d="M15 18H27L40 32L27 46H15L28 32Z"
              fill="#10b981"
              opacity="0.72"
            />
            <path
              d="M27 18H39L52 32L39 46H27L40 32Z"
              fill="#34d399"
            />
          </svg>
        </div>
      );

    case 'khangs':
      return (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full bg-[#1e2d8f] ring-2 ring-indigo-300/70 flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.5)]`}
        >
          <svg viewBox="0 0 64 64" className="w-[90%] h-[90%]" aria-hidden="true">
            <circle cx="32" cy="32" r="28" fill="#1d2f94" stroke="#93c5fd" strokeWidth="2" />
            <circle cx="32" cy="31" r="14" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.2" />
            <ellipse cx="32" cy="31" rx="7" ry="14" fill="none" stroke="#1e40af" strokeWidth="1" opacity="0.55" />
            <path d="M18 31H46" stroke="#1e40af" strokeWidth="1" opacity="0.55" />
            <path d="M26 24C29 22 33 25 36 24C39 26 39 30 35 32C32 34 29 36 26 35C24 31 24 27 26 24Z" fill="#2563eb" opacity="0.8" />
            <rect x="17" y="45" width="30" height="7" rx="3.5" fill="#16a34a" />
            <text x="32" y="50" textAnchor="middle" fill="#ffffff" fontSize="4.6" fontWeight="700" letterSpacing="0.5">
              KHAN GS
            </text>
          </svg>
        </div>
      );

    case 'vidyakul':
      return (
        <div
          className={`${SIZE_CLASSES[size]} rounded-2xl bg-white ring-2 ring-indigo-300/70 flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.5)]`}
        >
          <svg viewBox="0 0 64 64" className="w-[86%] h-[86%]" aria-hidden="true">
            <path d="M14 19L29 44L36 33L25 19Z" fill="#4f46e5" />
            <path d="M36 33L50 18L47 31L33 44Z" fill="#6366f1" />
            <circle cx="44" cy="18" r="3" fill="#4338ca" />
            <text
              x="32"
              y="55"
              textAnchor="middle"
              fill="#312e81"
              fontSize="7.5"
              fontWeight="800"
              letterSpacing="0.4"
            >
              VIDYAKUL
            </text>
          </svg>
        </div>
      );

    case 'careerwill':
      return (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full bg-white ring-2 ring-indigo-300/70 flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.5)]`}
        >
          <svg viewBox="0 0 64 64" className="w-[86%] h-[86%]" aria-hidden="true">
            <path d="M22 18H44V24H28V39H22Z" fill="#0d9488" />
            <path d="M30 27H44V46H38V33H30Z" fill="#e11d48" />
            <path d="M19 36H34V42H19Z" fill="#0ea5e9" opacity="0.9" />
            <text
              x="32"
              y="55"
              textAnchor="middle"
              fill="#0f172a"
              fontSize="6.5"
              fontWeight="800"
              letterSpacing="0.3"
            >
              CAREER W
            </text>
          </svg>
        </div>
      );

    default: {
      const initials = app.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');
      return (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full bg-gradient-to-br from-indigo-500 to-amber-600 ring-2 ring-indigo-200/70 flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.5)]`}
        >
          {initials ? (
            <span className="font-display text-lg font-extrabold text-white tracking-tight">
              {initials}
            </span>
          ) : (
            <BookOpen className="w-7 h-7 text-white" />
          )}
        </div>
      );
    }
  }
};
