import React, {useRef, useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  ImagePlus,
  Phone,
  User,
} from 'lucide-react';
import {EduNovaSettings} from '../types';
import {readAndCompressImage} from '../utils/image';
import {TopCheckPopup} from './TopCheckPopup';

interface PaymentViewProps {
  settings: EduNovaSettings;
  onSubmit: (payload: {
    name: string;
    phone: string;
    screenshotDataUrl: string;
  }) => Promise<{ok: boolean; error?: string}>;
}

export const PaymentView: React.FC<PaymentViewProps> = ({
  settings,
  onSubmit,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [screenshot, setScreenshot] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upiUri = `upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(
    settings.upiPayeeName
  )}&am=${encodeURIComponent(settings.paymentAmount)}&cu=INR`;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const compressed = await readAndCompressImage(file, 640, 0.58, false);
      setScreenshot(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload screenshot.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(settings.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      setCopiedUpi(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screenshot) {
      setError('Please upload your payment screenshot first.');
      return;
    }
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const result = await onSubmit({
        name: name.trim(),
        phone: phone.trim(),
        screenshotDataUrl: screenshot,
      });
      if (!result.ok) {
        setError(result.error || 'Could not submit payment request. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh nova-canvas-bg pb-10">
      <TopCheckPopup
        message="Access Code Verified — Complete Payment & Upload Screenshot for Approval"
        showCheckmark={settings.showPopupCheckmark}
      />

      <header className="w-full max-w-2xl mx-auto px-4 pt-4 pb-2 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white tracking-wide uppercase">
            {settings.appName} Payment
          </h1>
          <p className="text-xs text-sky-200/80">Step 2 of 3 · Scan QR & Submit Proof</p>
        </div>
      </header>

      <main className="w-full max-w-2xl mx-auto px-4 mt-4">
        <div className="nova-store-card rounded-3xl p-5 sm:p-7 space-y-6">
          {/* 1. Payment QR Code at Top */}
          <div className="flex flex-col items-center text-center">
            <div className="nova-vip-badge px-4 py-1 rounded-full text-xs font-extrabold uppercase tracking-widest text-white mb-4">
              Pay ₹{settings.paymentAmount}
            </div>

            <div className="bg-white p-3.5 rounded-2xl ring-2 ring-amber-300/60 shadow-[0_14px_34px_rgba(0,0,0,0.55)]">
              {settings.paymentQrDataUrl ? (
                <img
                  src={settings.paymentQrDataUrl}
                  alt="Payment QR Code"
                  referrerPolicy="no-referrer"
                  className="w-48 h-48 sm:w-56 sm:h-56 object-contain rounded-lg"
                />
              ) : (
                <div className="w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center">
                  <QRCodeSVG
                    value={upiUri}
                    size={210}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#060914"
                  />
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-amber-100/85">
              <span className="font-mono tabular-nums">{settings.upiId}</span>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-sky-200 font-semibold transition-colors"
              >
                {copiedUpi ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy UPI
                  </>
                )}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-300">
              Scan with PhonePe, Google Pay, Paytm, or any UPI app.
            </p>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            {/* 2. Screenshot Upload Button */}
            <div>
              <span className="block text-xs font-semibold text-amber-100/90 mb-2 tracking-wide">
                Payment Screenshot
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="w-full min-h-[112px] rounded-2xl border-2 border-dashed border-sky-400/45 bg-[#070b18]/80 hover:bg-[#0d1428] hover:border-amber-400/65 transition-all p-4 flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                {screenshot ? (
                  <div className="flex items-center gap-4 w-full">
                    <img
                      src={screenshot}
                      alt="Uploaded payment proof"
                      className="w-20 h-20 object-cover rounded-xl border border-emerald-400/60 shrink-0"
                    />
                    <div className="text-left min-w-0 flex-1">
                      <p className="text-sm font-semibold text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Screenshot Uploaded
                      </p>
                      <p className="text-xs text-slate-300 mt-1">
                        Tap to replace image if needed.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="w-11 h-11 rounded-full bg-sky-500/15 border border-sky-400/35 flex items-center justify-center">
                      <ImagePlus className="w-5 h-5 text-sky-300" />
                    </div>
                    <p className="text-sm font-semibold text-white">
                      {uploading ? 'Processing screenshot...' : 'Upload Payment Screenshot'}
                    </p>
                    <p className="text-xs text-slate-400">PNG, JPG or WEBP accepted</p>
                  </>
                )}
              </button>
            </div>

            {/* 3. Name and Number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="payer-name"
                  className="block text-xs font-semibold text-amber-100/90 mb-2 tracking-wide"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="payer-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter your name"
                    className="w-full h-12 rounded-xl bg-[#090d1a]/90 border border-sky-400/35 pl-10 pr-4 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/25 transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="payer-phone"
                  className="block text-xs font-semibold text-amber-100/90 mb-2 tracking-wide"
                >
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="payer-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="10-digit mobile number"
                    className="w-full h-12 rounded-xl bg-[#090d1a]/90 border border-sky-400/35 pl-10 pr-4 text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/25 transition"
                  />
                </div>
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5" role="alert">
                {error}
              </p>
            )}

            {/* 4. Submit Button */}
            <button
              type="submit"
              disabled={submitting || uploading}
              className="w-full h-12 rounded-full nova-open-btn text-white text-sm font-bold tracking-wide uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? 'Submitting...' : 'Submit Payment Details'}
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
