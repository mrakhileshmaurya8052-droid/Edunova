import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {PaymentSubmission} from '../types';
import {checkSubmissionAccess, getDeviceProfile} from '../utils/deviceLock';
import {normalizePhoneDigits} from '../utils/image';

interface StatusCheckModalProps {
  currentSubmission: PaymentSubmission | null;
  deviceLockEnabled: boolean;
  getFreshSubmissions: () => Promise<PaymentSubmission[]>;
  onBindDevice: (id: string) => void;
  onSelectSubmission: (submission: PaymentSubmission) => void;
  onClose: () => void;
}

export const StatusCheckModal: React.FC<StatusCheckModalProps> = ({
  currentSubmission,
  deviceLockEnabled,
  getFreshSubmissions,
  onBindDevice,
  onSelectSubmission,
  onClose,
}) => {
  const [phone, setPhone] = useState(
    currentSubmission ? normalizePhoneDigits(currentSubmission.phone) : ''
  );
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{
    kind: 'approved' | 'pending' | 'rejected' | 'blocked' | 'mismatch' | 'not-found';
    message: string;
    name?: string;
  } | null>(null);

  const device = useMemo(() => getDeviceProfile(), []);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = normalizePhoneDigits(phone);
    if (digits.length !== 10) {
      setResult({
        kind: 'not-found',
        message: 'Kripya sahi 10-digit registered mobile number enter karein.',
      });
      return;
    }

    setChecking(true);
    setResult(null);
    const list = await getFreshSubmissions();
    setChecking(false);

    const matched = list.find(
      (s) => normalizePhoneDigits(s.phone) === digits
    );

    if (!matched) {
      setResult({
        kind: 'not-found',
        message: 'Is mobile number se koi payment request nahi mila.',
      });
      return;
    }

    const access = checkSubmissionAccess(
      matched,
      device.deviceId,
      deviceLockEnabled
    );

    if (access.allowed) {
      if (access.needsBind) {
        onBindDevice(matched.id);
      }
      setResult({
        kind: 'approved',
        name: matched.name,
        message: 'Approved! Store open ho raha hai...',
      });
      window.setTimeout(() => {
        onSelectSubmission(matched);
        onClose();
      }, 500);
      return;
    }

    if (access.reason === 'blocked') {
      setResult({kind: 'blocked', name: matched.name, message: access.message});
      return;
    }
    if (access.reason === 'device-mismatch') {
      setResult({kind: 'mismatch', name: matched.name, message: access.message});
      return;
    }
    if (access.reason === 'rejected') {
      setResult({kind: 'rejected', name: matched.name, message: access.message});
      return;
    }

    setResult({kind: 'pending', name: matched.name, message: access.message});
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#090806] text-white flex flex-col overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Check Status"
    >
      {/* Warm Golden Ambient Halo matching Video 1 (0:05–0:06, 0:48–0:53) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_85%_48%_at_50%_40%,rgba(245,158,11,0.22)_0%,rgba(120,53,15,0.08)_46%,rgba(9,8,6,0)_78%)]"
      />

      <div className="relative z-10 w-full max-w-md mx-auto px-5 pt-5 pb-10 flex-1 flex flex-col">
        <button
          type="button"
          onClick={onClose}
          className="self-start min-h-[38px] px-4 rounded-full bg-white/10 hover:bg-white/16 border border-white/12 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>

        <div className="flex-1 flex flex-col items-center justify-center py-8">
          {/* Glowing White Search Circle */}
          <div className="w-20 h-20 rounded-full bg-white shadow-[0_0_55px_rgba(255,255,255,0.35)] flex items-center justify-center mb-6">
            <Search className="w-8 h-8 text-amber-500" strokeWidth={2.5} />
          </div>

          <h2 className="font-display text-3xl font-extrabold text-white text-center">
            Check Status
          </h2>
          <p className="text-sm text-amber-100/75 text-center mt-1.5 mb-7">
            Enter your registered mobile number
          </p>

          {/* Elevated Card with Dark Input */}
          <form
            onSubmit={(e) => void handleCheck(e)}
            className="w-full rounded-[26px] bg-white/95 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.65)] space-y-4"
          >
            <div>
              <label className="block text-[11px] font-extrabold tracking-[0.12em] text-slate-600 uppercase mb-2">
                Mobile Number
              </label>
              <div className="flex items-center gap-2.5 rounded-2xl bg-[#110e0a] border border-amber-500/35 px-3.5 min-h-[52px]">
                <Phone className="w-4 h-4 text-amber-400 shrink-0" />
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) =>
                    setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  placeholder="10-digit mobile number"
                  autoFocus
                  className="flex-1 min-w-0 bg-transparent text-base font-bold text-white placeholder:text-slate-500 outline-none font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={checking}
              className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 hover:brightness-105 text-slate-950 font-display text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-[0_10px_24px_-8px_rgba(245,158,11,0.75)] disabled:opacity-65"
            >
              {checking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Checking...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" strokeWidth={2.5} />
                  <span>Check My Status</span>
                </>
              )}
            </button>
          </form>

          {result && (
            <div
              role="status"
              className={`w-full mt-4 rounded-2xl border p-3.5 flex items-start gap-2.5 text-xs font-semibold ${
                result.kind === 'approved'
                  ? 'bg-emerald-950/80 border-emerald-400/45 text-emerald-100'
                  : result.kind === 'pending'
                    ? 'bg-amber-950/80 border-amber-400/45 text-amber-100'
                    : 'bg-rose-950/80 border-rose-400/45 text-rose-100'
              }`}
            >
              {result.kind === 'approved' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : result.kind === 'pending' ? (
                <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              ) : result.kind === 'mismatch' || result.kind === 'blocked' ? (
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                {result.name && (
                  <p className="font-extrabold text-white mb-0.5">{result.name}</p>
                )}
                <p className="leading-relaxed">{result.message}</p>
              </div>
            </div>
          )}

          <p className="text-[11px] font-mono text-amber-200/50 mt-5 text-center">
            Device ID: {device.deviceId}
          </p>
        </div>
      </div>
    </div>
  );
};
