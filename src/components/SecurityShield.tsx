import React, {useEffect} from 'react';

interface SecurityShieldProps {
  enabled: boolean;
  watermarkEnabled?: boolean;
  userName?: string;
  userPhone?: string;
  deviceId?: string;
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

/**
 * Silent, zero-friction anti-copy / anti-inspect shield.
 * Does NOT show blackout overlays or watermarks so the app stays fast & smooth.
 */
export const SecurityShield: React.FC<SecurityShieldProps> = ({enabled}) => {
  useEffect(() => {
    if (!enabled) return;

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

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = (e.key || '').toLowerCase();
      if (
        k === 'f12' ||
        k === 'printscreen' ||
        ((e.ctrlKey || e.metaKey) && (k === 'u' || k === 's' || k === 'p')) ||
        ((e.ctrlKey || e.metaKey) &&
          e.shiftKey &&
          (k === 'i' || k === 'j' || k === 'c' || k === 'k'))
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('dragstart', handleDragStart, true);
    document.addEventListener('copy', handleCopyOrCut, true);
    document.addEventListener('cut', handleCopyOrCut, true);
    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      document.removeEventListener('copy', handleCopyOrCut, true);
      document.removeEventListener('cut', handleCopyOrCut, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [enabled]);

  return null;
};
