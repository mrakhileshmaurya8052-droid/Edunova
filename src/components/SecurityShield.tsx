import React, {useEffect, useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {maskPhoneNumber} from '../utils/deviceLock';

interface SecurityShieldProps {
  enabled: boolean;
  watermarkEnabled: boolean;
  userName?: string;
  userPhone?: string;
  deviceId: string;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable
  );
}

export const SecurityShield: React.FC<SecurityShieldProps> = ({
  enabled,
  watermarkEnabled,
  userName,
  userPhone,
  deviceId,
}) => {
  const [obscured, setObscured] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setObscured(false);
      return;
    }

    let blurTimer: number | null = null;
    let printTimer: number | null = null;

    const triggerTemporaryBlackout = (ms = 2200) => {
      setObscured(true);
      if (printTimer) window.clearTimeout(printTimer);
      printTimer = window.setTimeout(() => {
        if (!document.hidden && document.hasFocus()) {
          setObscured(false);
        }
      }, ms);
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (!isEditableElement(e.target)) {
        e.preventDefault();
      }
    };

    const handleDragStart = (e: DragEvent) => {
      e.preventDefault();
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      if (!isEditableElement(e.target)) {
        e.preventDefault();
      }
    };

    const handleSelectStart = (e: Event) => {
      if (!isEditableElement(e.target)) {
        e.preventDefault();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = (e.key || '').toLowerCase();
      if (k === 'printscreen') {
        e.preventDefault();
        triggerTemporaryBlackout(2600);
        try {
          void navigator.clipboard.writeText('');
        } catch {
          // Ignore clipboard permission errors
        }
        return;
      }
      if (
        k === 'f12' ||
        ((e.ctrlKey || e.metaKey) &&
          (k === 'u' || k === 's' || k === 'p')) ||
        ((e.ctrlKey || e.metaKey) &&
          e.shiftKey &&
          (k === 'i' || k === 'j' || k === 'c' || k === 'k'))
      ) {
        e.preventDefault();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        setObscured(true);
      } else {
        setObscured(false);
      }
    };

    const handleBlur = () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        setObscured(true);
      }, 120);
    };

    const handleFocus = () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      setObscured(false);
    };

    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('dragstart', handleDragStart, true);
    document.addEventListener('copy', handleCopyOrCut, true);
    document.addEventListener('cut', handleCopyOrCut, true);
    document.addEventListener('selectstart', handleSelectStart, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    return () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      if (printTimer) window.clearTimeout(printTimer);
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      document.removeEventListener('copy', handleCopyOrCut, true);
      document.removeEventListener('cut', handleCopyOrCut, true);
      document.removeEventListener('selectstart', handleSelectStart, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [enabled]);

  if (!enabled) return null;

  const wmLabel = [
    userName ? userName.slice(0, 18) : 'VERIFIED MEMBER',
    userPhone ? maskPhoneNumber(userPhone) : '',
    deviceId,
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <>
      {/* Faint repeating anti-leak watermark identifying screenshots / phone camera photos */}
      {watermarkEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[55] overflow-hidden select-none opacity-[0.065]"
        >
          <div className="w-[180%] h-[180%] -translate-x-[20%] -translate-y-[20%] -rotate-[24deg] flex flex-wrap content-start gap-x-12 gap-y-16">
            {Array.from({length: 28}).map((_, idx) => (
              <span
                key={idx}
                className="font-mono text-[11px] font-bold tracking-widest text-amber-200 whitespace-nowrap uppercase"
              >
                {wmLabel}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Privacy blackout shield on blur / hidden / PrintScreen */}
      {obscured && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[9999] bg-[#040404] flex flex-col items-center justify-center p-6 text-center select-none"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/45 flex items-center justify-center text-amber-300 mb-4">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <p className="font-display text-lg font-extrabold text-white">
            Protected Content
          </p>
          <p className="text-xs text-slate-400 mt-1.5 max-w-xs">
            Screenshots, screen recording, and cloning are disabled on this portal.
          </p>
        </div>
      )}
    </>
  );
};
