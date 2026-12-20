import React, {useState} from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Phone,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import {PaymentSubmission} from '../types';
import {formatShortDate, normalizePhoneDigits} from '../utils/image';

interface StatusCheckModalProps {
  currentSubmission: PaymentSubmission | null;
  getFreshSubmissions: () => Promise<PaymentSubmission[]>;
  onSelectSubmission: (submission: PaymentSubmission) => void;
  onClose: () => void;
}

export const StatusCheckModal: React.FC<StatusCheckModalProps> = ({
  currentSubmission,
  getFreshSubmissions,
  onSelectSubmission,
  onClose,
}) => {
  const [phoneInput, setPhoneInput] = useState(currentSubmission?.phone ?? '');
  const [result, setResult] = useState<PaymentSubmission | null>(currentSubmission);
  const [searched, setSearched] = useState(Boolean(currentSubmission));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runLookup = async (rawPhone: string) => {
    const cleaned = normalizePhoneDigits(rawPhone);
    if (cleaned.length < 10) {
      setError('Please enter your 10-digit mobile number.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const freshList = await getFreshSubmissions();
      const matched =
        freshList.find((item) => normalizePhoneDigits(item.phone) === cleaned) ?? null;
      setResult(matched);
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(phoneInput);
  };

  const handleOpenMatched = (sub: PaymentSubmission) => {
    onSelectSubmission(sub);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Check My Status"
    >
      <div className="w-full max-w-md nova-store-card rounded-3xl p-5 sm:p-6 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close status checker"
          className="absolute top-4 right-4 min-w-[38px] min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 className="font-display text-xl font-extrabold text-white uppercase tracking-wide pr-10">
          Check My Status
        </h2>
        <p className="text-xs text-amber-100/75 mt-1">
          Enter your registered mobile number to check payment approval status.
        </p>

        <form onSubmit={handleLookup} className="mt-4 flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="10-digit mobile number"
              autoFocus
              className="w-full h-11 rounded-xl bg-[#090d1a] border border-sky-400/35 pl-10 pr-3 text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="h-11 px-4 rounded-xl nova-open-btn text-white text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-70"
          >
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            Check
          </button>
        </form>

        {error && (
          <p className="mt-2.5 text-xs font-medium text-rose-400" role="alert">
            {error}
          </p>
        )}

        {searched && (
          <div className="mt-5">
            {result ? (
              <div className="rounded-2xl bg-[#070b18]/90 border border-amber-400/30 p-4 space-y-3.5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-white/5 border border-white/10">
                    {result.status === 'approved' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    ) : result.status === 'rejected' ? (
                      <XCircle className="w-5 h-5 text-rose-400" />
                    ) : (
                      <Clock className="w-5 h-5 text-amber-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white truncate">{result.name}</p>
                    <p className="text-xs text-sky-300 font-mono tabular-nums">
                      {result.phone}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Submitted {formatShortDate(result.submittedAt)}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-between bg-white/5">
                  <span className="text-slate-300">Current Status</span>
                  <span
                    className={
                      result.status === 'approved'
                        ? 'text-emerald-400 uppercase'
                        : result.status === 'rejected'
                        ? 'text-rose-400 uppercase'
                        : 'text-amber-300 uppercase'
                    }
                  >
                    {result.status === 'approved'
                      ? 'Approved'
                      : result.status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Approval'}
                  </span>
                </div>

                {result.status === 'approved' ? (
                  <button
                    type="button"
                    onClick={() => handleOpenMatched(result)}
                    className="w-full h-11 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    Open App Store
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenMatched(result)}
                      className="flex-1 h-10 rounded-xl nova-open-btn text-white text-xs font-bold uppercase tracking-wide cursor-pointer"
                    >
                      View Status Page
                    </button>
                    <button
                      type="button"
                      onClick={() => void runLookup(phoneInput)}
                      disabled={loading}
                      aria-label="Refresh status"
                      className="h-10 w-10 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#070b18]/85 border border-slate-700/70 p-4 text-center">
                <p className="text-sm font-semibold text-slate-200">
                  No submission found
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Check your mobile number or enter the access code to submit your payment proof.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
