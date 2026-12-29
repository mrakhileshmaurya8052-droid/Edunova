import React, {useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {EduNovaSettings, PaymentSubmission} from '../types';
import {
  normalizePhoneDigits,
  normalizeTelegramUrl,
  readAndCompressImage,
} from '../utils/image';

interface PaymentViewProps {
  settings: EduNovaSettings;
  onBack: () => void;
  onSubmit: (payload: {
    name: string;
    phone: string;
    telegramUsername?: string;
    screenshotDataUrl: string;
  }) => Promise<{ok: boolean; entry?: PaymentSubmission; error?: string}>;
}

export const PaymentView: React.FC<PaymentViewProps> = ({
  settings,
  onBack,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [telegramUsername, setTelegramUsername] = useState('');
  const [screenshot, setScreenshot] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [error, setError] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const amount = settings.paymentAmount?.trim() || '199';
  const upiId = settings.upiId?.trim() || 'khatushyam@upi';
  const telegramUrl = normalizeTelegramUrl(
    settings.telegramSupportLink || settings.telegramLink
  );
  const telegramHandle = useMemo(() => {
    const clean = telegramUrl.replace(/\/+$/, '');
    const part = clean.split('/').pop() || 'support';
    return `@ ${part.toUpperCase()}`;
  }, [telegramUrl]);

  const qrSrc = useMemo(() => {
    if (settings.paymentQrDataUrl) return settings.paymentQrDataUrl;
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
      settings.upiPayeeName || settings.appName
    )}&am=${encodeURIComponent(amount)}&cu=INR`;
    return `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=10&data=${encodeURIComponent(
      upiUri
    )}`;
  }, [settings.paymentQrDataUrl, upiId, settings.upiPayeeName, settings.appName, amount]);

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      setCopiedUpi(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      let compressed = await readAndCompressImage(file, 720, 0.65);
      if (compressed.length > 380000) {
        compressed = await readAndCompressImage(file, 560, 0.5);
      }
      setScreenshot(compressed);
      setFileName(file.name);
    } catch {
      setError('Screenshot read nahi hua. Kripya PNG ya JPG image upload karein.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!screenshot) {
      setError('Kripya payment screenshot upload karein.');
      return;
    }
    if (name.trim().length < 2) {
      setError('Kripya apna poora naam likhein.');
      return;
    }
    const digits = normalizePhoneDigits(phone);
    if (digits.length !== 10) {
      setError('Kripya sahi 10-digit mobile number likhein.');
      return;
    }

    setSubmitting(true);
    const result = await onSubmit({
      name: name.trim(),
      phone: digits,
      telegramUsername: telegramUsername.trim(),
      screenshotDataUrl: screenshot,
    });
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || 'Submit failed. Kripya dobara koshish karein.');
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#090806] text-white relative overflow-x-hidden pb-12">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_70%_40%_at_50%_10%,rgba(245,158,11,0.18)_0%,transparent_70%)]"
      />

      <div className="relative z-10 w-full max-w-md mx-auto px-4 pt-4 space-y-4">
        {/* Header Back */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[38px] px-3.5 rounded-full bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <span className="font-display text-sm font-extrabold text-amber-100">
            Payment
          </span>
        </div>

        {/* Big Golden Membership Fee Banner */}
        <div className="rounded-[24px] bg-gradient-to-br from-amber-300 via-amber-500 to-orange-500 p-5 text-center text-slate-950 shadow-[0_14px_40px_-10px_rgba(245,158,11,0.6)]">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-slate-900/80">
            Membership Fee
          </p>
          <p className="font-display text-4xl font-extrabold mt-1 leading-none">
            ₹ {amount}
          </p>
          <p className="text-xs font-bold text-slate-900/80 mt-1.5">
            One-time Registration Fee
          </p>
        </div>

        {/* Scan & Pay QR Card */}
        <div className="rounded-[24px] bg-[#13100b] border border-amber-500/35 p-5 text-center space-y-3.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-extrabold text-emerald-300 uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>SECURE UPI PAYMENT</span>
          </div>

          <div>
            <h2 className="font-display text-lg font-extrabold text-white">
              Scan & Pay ₹{amount}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Use any UPI app to scan securely
            </p>
          </div>

          <div className="mx-auto w-56 h-56 sm:w-60 sm:h-60 rounded-2xl bg-white p-3 shadow-xl flex items-center justify-center">
            <img
              src={qrSrc}
              alt="UPI Payment QR"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>

          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/12 border border-amber-400/30 text-xs font-extrabold text-amber-300">
            Access Code: <span className="text-white">{settings.accessCode}</span>
          </div>

          <div className="rounded-2xl bg-black/45 border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 uppercase">
                UPI ID
              </p>
              <p className="font-mono text-xs font-bold text-amber-100 truncate">
                {upiId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyUpi()}
              className="shrink-0 min-h-[34px] px-3 rounded-xl bg-amber-500/18 hover:bg-amber-500/30 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
            >
              {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUpi ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        {/* After Payment Telegram Card */}
        <div className="rounded-[22px] bg-[#10131c] border border-sky-500/30 p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-sky-400" />
            <h3 className="font-display text-sm font-extrabold text-white">
              After Payment
            </h3>
          </div>
          <p className="text-xs text-slate-300">
            Payment screenshot leke Telegram pe forward karein:
          </p>
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[42px] rounded-full bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-xs font-extrabold flex items-center justify-center gap-2"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{telegramHandle}</span>
          </a>
        </div>

        {/* Upload Screenshot Card */}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="rounded-[22px] bg-[#13100b] border border-amber-500/30 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <ImagePlus className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-sm font-extrabold text-white">
                Upload Payment Screenshot
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Payment karne ke baad apna screenshot yahan upload karein. Admin ko
              verify karne mein madad milegi.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />

            {screenshot ? (
              <div className="relative rounded-2xl overflow-hidden border border-amber-400/45 bg-black">
                <img
                  src={screenshot}
                  alt="Uploaded payment screenshot"
                  className="w-full max-h-64 object-contain"
                />
                <button
                  type="button"
                  onClick={() => {
                    setScreenshot('');
                    setFileName('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label="Remove screenshot"
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="px-3 py-2 bg-black/70 text-[11px] text-emerald-300 font-semibold truncate">
                  Uploaded: {fileName || 'screenshot.jpg'}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="w-full rounded-2xl border-2 border-dashed border-amber-500/45 bg-amber-500/6 hover:bg-amber-500/12 py-8 px-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {uploading ? (
                  <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
                ) : (
                  <ImagePlus className="w-7 h-7 text-amber-400" />
                )}
                <span className="font-display text-sm font-bold text-amber-100">
                  {uploading ? 'Processing image...' : 'Tap to upload screenshot'}
                </span>
                <span className="text-[11px] text-slate-400">
                  PNG, JPG up to 50 MB
                </span>
              </button>
            )}
          </div>

          {/* Register Your Details Card */}
          <div className="rounded-[22px] bg-[#13100b] border border-amber-500/30 p-4 space-y-3.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-sm font-extrabold text-white">
                Register Your Details
              </h3>
            </div>

            <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/35 px-3 py-2.5 flex items-start gap-2 text-xs text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Security: Your number will be locked to this device only. One
                number works on one device only.
              </span>
            </div>

            <div>
              <label className="block text-[10px] font-extrabold tracking-wider text-amber-300 uppercase mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Apna naam likhen"
                className="w-full min-h-[46px] rounded-xl bg-black/55 border border-white/15 focus:border-amber-400 px-3.5 text-sm text-white placeholder:text-slate-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-extrabold tracking-wider text-amber-300 uppercase mb-1.5">
                Mobile Number *
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit mobile number"
                className="w-full min-h-[46px] rounded-xl bg-black/55 border border-white/15 focus:border-amber-400 px-3.5 text-sm text-white placeholder:text-slate-500 outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-[10px] font-extrabold tracking-wider text-amber-300 uppercase mb-1.5">
                Telegram Username (Optional)
              </label>
              <input
                type="text"
                value={telegramUsername}
                onChange={(e) => setTelegramUsername(e.target.value)}
                placeholder="@ your_username"
                className="w-full min-h-[46px] rounded-xl bg-black/55 border border-white/15 focus:border-amber-400 px-3.5 text-sm text-white placeholder:text-slate-500 outline-none"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-200"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[50px] rounded-full bg-gradient-to-r from-amber-300 via-amber-500 to-orange-500 hover:brightness-105 text-slate-950 font-display text-sm font-extrabold tracking-wide shadow-[0_10px_28px_-8px_rgba(245,158,11,0.7)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                'Submit & Wait for Approval'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
