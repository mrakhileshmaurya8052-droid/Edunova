import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  writeBatch,
} from 'firebase/firestore';
import {
  ApprovalStatus,
  EduNovaSettings,
  PaymentSubmission,
} from '../types';
import {normalizePhoneDigits} from '../utils/image';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  sha256Hex,
} from './firebase';

const MAX_SHOT_LEN = 445000;

export interface StatusMirrorDoc {
  submissionId: string;
  status: ApprovalStatus;
  blocked: boolean;
  deviceId: string;
  deviceLocked: boolean;
  expiresAt?: string;
}

function docToSubmission(id: string, data: Record<string, unknown>): PaymentSubmission {
  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    name: String(data.name ?? 'Student'),
    phone: String(data.phone ?? ''),
    telegramUsername:
      typeof data.telegramUsername === 'string' ? data.telegramUsername : '',
    screenshotDataUrl:
      typeof data.screenshotDataUrl === 'string' ? data.screenshotDataUrl : '',
    status:
      data.status === 'approved' || data.status === 'rejected'
        ? data.status
        : 'pending',
    submittedAt:
      typeof data.submittedAt === 'string' && data.submittedAt
        ? data.submittedAt
        : new Date().toISOString(),
    reviewedAt:
      typeof data.reviewedAt === 'string' ? data.reviewedAt : undefined,
    deviceId: typeof data.deviceId === 'string' ? data.deviceId : '',
    deviceLabel: typeof data.deviceLabel === 'string' ? data.deviceLabel : '',
    deviceLocked: data.deviceLocked !== false,
    blocked: Boolean(data.blocked),
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : undefined,
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
  };
}

function docToMirror(data: Record<string, unknown>): StatusMirrorDoc {
  return {
    submissionId: String(data.submissionId ?? ''),
    status:
      data.status === 'approved' || data.status === 'rejected'
        ? data.status
        : 'pending',
    blocked: Boolean(data.blocked),
    deviceId: typeof data.deviceId === 'string' ? data.deviceId : '',
    deviceLocked: data.deviceLocked !== false,
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
  };
}

function clampStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

export function sanitizePortalSettingsForFirestore(
  settings: EduNovaSettings
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    appName: clampStr(settings.appName || 'Khatu Shyam Learning', 100),
    gateEnabled: Boolean(settings.gateEnabled),
    deviceLockEnabled: Boolean(settings.deviceLockEnabled),
    updatedAt: serverTimestamp(),
  };

  const strLimits: Array<[keyof EduNovaSettings, number]> = [
    ['entryTitle', 120],
    ['entrySubtitle', 200],
    ['popupText', 400],
    ['limitedOfferText', 80],
    ['referRewardText', 120],
    ['referNote', 400],
    ['accessCode', 40],
    ['paymentAmount', 20],
    ['upiId', 120],
    ['upiPayeeName', 120],
    ['paymentQrDataUrl', 350000],
    ['storeLogoDataUrl', 200000],
    ['heroBannerDataUrl', 300000],
    ['entryBannerDataUrl', 300000],
    ['telegramText', 300],
    ['telegramLink', 300],
    ['telegramSupportLink', 300],
    ['webDownloadUrl', 400],
    ['ownerName', 120],
    ['ownerNote', 400],
    ['footerText', 200],
    ['maintenanceTitle', 120],
    ['maintenanceMessage', 500],
    ['maintenanceEta', 80],
  ];

  for (const [k, max] of strLimits) {
    const v = settings[k];
    if (typeof v === 'string') {
      out[k] = v.length <= max ? v : v.slice(0, max);
    }
  }

  const boolKeys: Array<keyof EduNovaSettings> = [
    'showPopupCheckmark',
    'blockSocialLinks',
    'securityShieldEnabled',
    'watermarkEnabled',
    'showTelegramStrip',
    'maintenanceMode',
  ];
  for (const k of boolKeys) {
    const v = settings[k];
    if (typeof v === 'boolean') out[k] = v;
  }

  if (Array.isArray(settings.heroSlides)) {
    out.heroSlides = settings.heroSlides.slice(0, 10);
  }
  if (settings.broadcast && typeof settings.broadcast === 'object') {
    out.broadcast = settings.broadcast;
  }
  // Never store adminCode in public portal doc
  delete out.adminCode;
  return out;
}

export async function savePortalSettingsToFirestore(
  settings: EduNovaSettings
): Promise<boolean> {
  if (!auth.currentUser) return false;
  const path = 'portal/public';
  try {
    await setDoc(
      doc(db, 'portal', 'public'),
      sanitizePortalSettingsForFirestore(settings)
    );
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribePortalSettings(
  onData: (partial: Partial<EduNovaSettings>) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'portal', 'public'),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() as Record<string, unknown>;
      const {updatedAt: _drop, ...rest} = d;
      onData(rest as Partial<EduNovaSettings>);
    },
    (error) => {
      console.warn('Portal settings listener:', error.message);
    }
  );
}

export async function submitPaymentToFirestore(
  entry: PaymentSubmission
): Promise<{ok: boolean; entry?: PaymentSubmission; error?: string}> {
  const digits = normalizePhoneDigits(entry.phone);
  if (digits.length !== 10) {
    return {ok: false, error: 'Kripya sahi 10-digit mobile number likhein.'};
  }
  const shot = entry.screenshotDataUrl || '';
  if (!shot.startsWith('data:image/')) {
    return {ok: false, error: 'Kripya valid payment screenshot upload karein.'};
  }
  if (shot.length > MAX_SHOT_LEN) {
    return {
      ok: false,
      error: 'Screenshot size thoda bada hai. Kripya dubara upload karein.',
    };
  }

  const phoneHash = await sha256Hex(digits);
  const existingPhoneSnap = await getDoc(doc(db, 'phoneStatus', phoneHash)).catch(
    () => null
  );
  if (existingPhoneSnap && existingPhoneSnap.exists()) {
    const existingData = docToMirror(
      existingPhoneSnap.data() as Record<string, unknown>
    );
    if (existingData.blocked) {
      return {
        ok: false,
        error: 'Ye mobile number restricted/blocked hai. Admin se Telegram par sampark karein.',
      };
    }
    if (
      existingData.status === 'approved' &&
      existingData.deviceLocked &&
      existingData.deviceId &&
      existingData.deviceId !== (entry.deviceId || '')
    ) {
      return {
        ok: false,
        error: `Ye mobile number pehle se doosre device (${existingData.deviceId}) se locked hai. Admin se Device Reset karwayein.`,
      };
    }
    if (existingData.status === 'approved') {
      return {
        ok: false,
        error:
          'Ye mobile number pehle se Approved hai! Home screen par Check Status se apna store kholein.',
      };
    }
  }

  const safeEntry: PaymentSubmission = {
    ...entry,
    id: clampStr(entry.id, 80),
    name: clampStr(entry.name || 'Student', 80),
    phone: digits,
    telegramUsername: clampStr(entry.telegramUsername || '', 60),
    screenshotDataUrl: shot,
    status: 'pending',
    submittedAt: clampStr(entry.submittedAt || new Date().toISOString(), 40),
    deviceId: clampStr(entry.deviceId || '', 64),
    deviceLabel: clampStr(entry.deviceLabel || 'Android Browser', 80),
    deviceLocked: true,
    blocked: false,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'submissions', safeEntry.id), {
      id: safeEntry.id,
      name: safeEntry.name,
      phone: digits,
      phoneHash,
      telegramUsername: safeEntry.telegramUsername || '',
      screenshotDataUrl: safeEntry.screenshotDataUrl,
      status: 'pending',
      submittedAt: safeEntry.submittedAt,
      deviceId: safeEntry.deviceId || '',
      deviceLabel: safeEntry.deviceLabel || 'Android Browser',
      deviceLocked: true,
      blocked: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'submissionStatus', safeEntry.id), {
      submissionId: safeEntry.id,
      status: 'pending',
      blocked: false,
      deviceId: safeEntry.deviceId || '',
      deviceLocked: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'phoneStatus', phoneHash), {
      submissionId: safeEntry.id,
      status: 'pending',
      blocked: false,
      deviceId: safeEntry.deviceId || '',
      deviceLocked: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {ok: true, entry: safeEntry};
  } catch (err) {
    console.error('Firestore submitPayment error:', err);
    return {
      ok: false,
      error:
        err instanceof Error && err.message.includes('permission')
          ? 'Request save permission error. Kripya Retry karein.'
          : 'Database save failed. Kripya internet check karke dubara try karein.',
    };
  }
}

export async function getStatusMirrorById(
  submissionId: string
): Promise<{exists: boolean; mirror: StatusMirrorDoc | null}> {
  if (!submissionId) return {exists: false, mirror: null};
  try {
    const snap = await getDoc(doc(db, 'submissionStatus', submissionId));
    if (!snap.exists()) return {exists: false, mirror: null};
    return {
      exists: true,
      mirror: docToMirror(snap.data() as Record<string, unknown>),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `submissionStatus/${submissionId}`);
  }
}

export async function getStatusMirrorByPhone(
  phone: string
): Promise<StatusMirrorDoc | null> {
  const digits = normalizePhoneDigits(phone);
  if (digits.length !== 10) return null;
  const phoneHash = await sha256Hex(digits);
  try {
    const snap = await getDoc(doc(db, 'phoneStatus', phoneHash));
    if (!snap.exists()) return null;
    return docToMirror(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `phoneStatus/${phoneHash}`);
  }
}

export function subscribeStatusMirror(
  submissionId: string,
  onUpdate: (exists: boolean, mirror: StatusMirrorDoc | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'submissionStatus', submissionId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(false, null);
        return;
      }
      onUpdate(true, docToMirror(snap.data() as Record<string, unknown>));
    },
    (error) => {
      console.warn('Status mirror listener:', error.message);
    }
  );
}

export async function bindDeviceInFirestore(
  submissionId: string,
  phone: string,
  deviceId: string
): Promise<boolean> {
  const safeDev = clampStr(deviceId, 64);
  if (!submissionId || safeDev.length < 4) return false;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'submissionStatus', submissionId), {
      deviceId: safeDev,
      updatedAt: serverTimestamp(),
    });
    const digits = normalizePhoneDigits(phone);
    if (digits.length === 10) {
      const phoneHash = await sha256Hex(digits);
      batch.update(doc(db, 'phoneStatus', phoneHash), {
        deviceId: safeDev,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return true;
  } catch {
    return false;
  }
}

export function subscribeAdminSubmissions(
  onData: (submissions: PaymentSubmission[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'submissions'),
    orderBy('submittedAt', 'desc'),
    limit(250)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        docToSubmission(d.id, d.data() as Record<string, unknown>)
      );
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'submissions');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(error)));
      }
    }
  );
}

export async function adminUpsertApprovedSubmission(
  entry: PaymentSubmission
): Promise<boolean> {
  const digits = normalizePhoneDigits(entry.phone);
  if (digits.length !== 10) return false;
  const phoneHash = await sha256Hex(digits);
  const id = clampStr(entry.id, 80);
  const nowIso = new Date().toISOString();
  const shot =
    entry.screenshotDataUrl && entry.screenshotDataUrl.length <= MAX_SHOT_LEN
      ? entry.screenshotDataUrl
      : '';
  try {
    const batch = writeBatch(db);
    const subRef = doc(db, 'submissions', id);
    const existingSnap = await getDoc(subRef);
    if (existingSnap.exists()) {
      batch.update(subRef, {
        name: clampStr(entry.name || 'VIP Student', 80),
        phone: digits,
        phoneHash,
        status: 'approved',
        blocked: false,
        reviewedAt: entry.reviewedAt || nowIso,
        deviceId: clampStr(entry.deviceId || '', 64),
        deviceLabel: clampStr(entry.deviceLabel || 'Admin Bound Device', 80),
        deviceLocked: entry.deviceLocked !== false,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(subRef, {
        id,
        name: clampStr(entry.name || 'VIP Student', 80),
        phone: digits,
        phoneHash,
        telegramUsername: clampStr(entry.telegramUsername || '', 60),
        screenshotDataUrl: shot,
        status: 'approved',
        submittedAt: clampStr(entry.submittedAt || nowIso, 40),
        reviewedAt: clampStr(entry.reviewedAt || nowIso, 40),
        deviceId: clampStr(entry.deviceId || '', 64),
        deviceLabel: clampStr(entry.deviceLabel || 'Auto-locks on first login', 80),
        deviceLocked: true,
        blocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const mirrorPayload = {
      submissionId: id,
      status: 'approved',
      blocked: false,
      deviceId: clampStr(entry.deviceId || '', 64),
      deviceLocked: entry.deviceLocked !== false,
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'submissionStatus', id), mirrorPayload, {merge: true});
    batch.set(doc(db, 'phoneStatus', phoneHash), mirrorPayload, {merge: true});
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `submissions/${id}`);
  }
}

export async function adminUpdateSubmission(
  sub: PaymentSubmission,
  patch: Partial<PaymentSubmission>
): Promise<boolean> {
  const id = sub.id;
  const digits = normalizePhoneDigits(patch.phone ?? sub.phone);
  const phoneHash = digits.length === 10 ? await sha256Hex(digits) : '';

  const mergedStatus: ApprovalStatus =
    patch.status === 'approved' ||
    patch.status === 'rejected' ||
    patch.status === 'pending'
      ? patch.status
      : sub.status;
  const mergedBlocked =
    typeof patch.blocked === 'boolean' ? patch.blocked : Boolean(sub.blocked);
  const mergedDeviceId = clampStr(
    patch.deviceId !== undefined ? patch.deviceId : sub.deviceId ?? '',
    64
  );
  const mergedDeviceLocked =
    typeof patch.deviceLocked === 'boolean'
      ? patch.deviceLocked
      : sub.deviceLocked !== false;
  const mergedExpiresAt =
    patch.expiresAt !== undefined
      ? clampStr(patch.expiresAt, 40)
      : sub.expiresAt
        ? clampStr(sub.expiresAt, 40)
        : undefined;

  const subPatch: Record<string, unknown> = {
    status: mergedStatus,
    blocked: mergedBlocked,
    deviceId: mergedDeviceId,
    deviceLocked: mergedDeviceLocked,
    updatedAt: serverTimestamp(),
  };
  if (patch.deviceLabel !== undefined) {
    subPatch.deviceLabel = clampStr(patch.deviceLabel, 80);
  }
  if (patch.adminNote !== undefined) {
    subPatch.adminNote = clampStr(patch.adminNote, 300);
  }
  if (patch.reviewedAt !== undefined) {
    subPatch.reviewedAt = clampStr(patch.reviewedAt, 40);
  }
  if (mergedExpiresAt !== undefined) {
    subPatch.expiresAt = mergedExpiresAt;
  }

  const mirrorPatch: Record<string, unknown> = {
    submissionId: id,
    status: mergedStatus,
    blocked: mergedBlocked,
    deviceId: mergedDeviceId,
    deviceLocked: mergedDeviceLocked,
    updatedAt: serverTimestamp(),
  };
  if (mergedExpiresAt !== undefined) {
    mirrorPatch.expiresAt = mergedExpiresAt;
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'submissions', id), subPatch);
    batch.set(doc(db, 'submissionStatus', id), mirrorPatch, {merge: true});
    if (phoneHash) {
      batch.set(doc(db, 'phoneStatus', phoneHash), mirrorPatch, {merge: true});
    }
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `submissions/${id}`);
  }
}

export async function adminDeleteSubmission(
  sub: PaymentSubmission
): Promise<boolean> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'submissions', sub.id));
    batch.delete(doc(db, 'submissionStatus', sub.id));
    const digits = normalizePhoneDigits(sub.phone);
    if (digits.length === 10) {
      const phoneHash = await sha256Hex(digits);
      batch.delete(doc(db, 'phoneStatus', phoneHash));
    }
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `submissions/${sub.id}`);
  }
}
