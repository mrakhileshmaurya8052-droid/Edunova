import React from 'react';
import {CheckCircle2, X} from 'lucide-react';

interface TopCheckPopupProps {
  message: string;
  showCheckmark?: boolean;
  onDismiss?: () => void;
}

export const TopCheckPopup: React.FC<TopCheckPopupProps> = ({
  message,
  showCheckmark = true,
  onDismiss,
}) => {
  return (
    <div
      role="status"
      className="w-full max-w-2xl mx-auto px-3 sm:px-4 pt-3 sm:pt-4"
    >
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/45 bg-gradient-to-r from-[#071f1a]/95 via-[#0b2722]/95 to-[#0b192d]/95 px-4 py-3 shadow-[0_10px_28px_-10px_rgba(16,185,129,0.35)] backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          {showCheckmark && (
            <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" strokeWidth={2.4} />
            </div>
          )}
          <p className="text-xs sm:text-sm font-semibold text-emerald-50 leading-snug tracking-wide">
            {message}
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-emerald-200/70 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
