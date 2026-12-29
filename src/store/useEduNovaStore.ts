import {useCallback, useEffect, useRef, useState} from 'react';
import {
  DEFAULT_APPS,
  DEFAULT_HERO_SLIDES,
  DEFAULT_SETTINGS,
  DEFAULT_STATE,
} from '../data/defaults';
import {
  AppItem,
  ApprovalStatus,
  EduNovaSettings,
  EduNovaState,
  LinkHealthResult,
  PaymentSubmission,
} from '../types';
import {
  BulkAppOp,
  BulkSubmissionOp,
  clearAdminBearerToken,
  fetchCloudState,
  hasAdminBearerToken,
  postCloudAction,
} from '../utils/cloudSync';
import {deleteCookie, getCookie, setCookie} from '../utils/cookies';
import {getDeviceProfile} from '../utils/deviceLock';
import {
  browserPopupRedirectResolver,
  getRedirectResult,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import {
  ADMIN_EMAIL,
  auth,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  adminDeleteSubmission,
  adminUpdateSubmission,
  adminUpsertApprovedSubmission,
  bindDeviceInFirestore,
  getStatusMirrorByPhone,
  savePortalSettingsToFirestore,
  submitPaymentToFirestore,
  subscribeAdminSubmissions,
  subscribePortalSettings,
  subscribeStatusMirror,
} from '../lib/firestoreStore';
import {normalizePhoneDigits} from '../utils/image';

const LEGACY_STATE_KEY = 'ksl_portal_state_v3';
const SESSION_KEY = 'ksl_portal_session_v3';
const MY_SUBMISSION_KEY = 'ksl_my_sub_v1';
const COOKIE_ACCESS_KEY = 'ksl_access_v3';
const COOKIE_SUBMISSION_KEY = 'ksl_sub_id_v3';
const SYNC_CHANNEL = 'ksl_sync_v3';

export type SyncMode = 'checking' | 'cloud';

export interface SessionState {
  accessUnlocked: boolean;
  submissionId: string | null;
}

const DEFAULT_SESSION: SessionState = {
  accessUnlocked: false,
  submissionId: null,
};

function normalizeAppItem(app: AppItem, idx: number): AppItem {
  const category = app.category || 'Apps';
  const cardStyle =
    app.cardStyle || (category === 'Apps' ? 'icon' : 'thumbnail');
  const viewerMode = 'proxy';
  const servers =
    Array.isArray(app.servers) && app.servers.length > 0
      ? app.servers.filter(
          (s) =>
            s &&
            ((typeof s.url === 'string' && s.url.trim()) ||
              (typeof s.id === 'string' && s.id.trim()))
        )
      : app.url?.trim()
        ? [{id: 'srv-1', label: 'Server', url: app.url.trim()}]
        : [];
  return {
    ...app,
    servers,
    openType: 'webview',
    category,
    cardStyle,
    viewerMode,
    useProxy: true,
    enabled: app.enabled !== false,
    sortOrder: typeof app.sortOrder === 'number' ? app.sortOrder : (idx + 1) * 10,
  };
}

function mergeState(raw?: Partial<EduNovaState> | null): EduNovaState {
  if (!raw) return DEFAULT_STATE;
  const mergedSettings: EduNovaSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw.settings ?? {}),
  };

  if (
    !mergedSettings.appName ||
    mergedSettings.appName.toLowerCase().includes('edunova')
  ) {
    mergedSettings.appName = DEFAULT_SETTINGS.appName;
  }
  if (
    !mergedSettings.ownerName ||
    mergedSettings.ownerName.toLowerCase().includes('edunova') ||
    mergedSettings.ownerName.toLowerCase().includes('ramdev')
  ) {
    mergedSettings.ownerName = DEFAULT_SETTINGS.ownerName;
  }
  if (
    !mergedSettings.adminCode ||
    mergedSettings.adminCode === 'Ramdev123@'
  ) {
    mergedSettings.adminCode = DEFAULT_SETTINGS.adminCode;
  }
  if (
    !mergedSettings.telegramLink ||
    mergedSettings.telegramLink.includes('khatushyamlearning')
  ) {
    mergedSettings.telegramLink = DEFAULT_SETTINGS.telegramLink;
  }
  if (
    !mergedSettings.telegramSupportLink ||
    mergedSettings.telegramSupportLink.includes('khatushyamlearning')
  ) {
    mergedSettings.telegramSupportLink = DEFAULT_SETTINGS.telegramSupportLink;
  }
  if (
    !Array.isArray(mergedSettings.heroSlides) ||
    mergedSettings.heroSlides.length === 0
  ) {
    mergedSettings.heroSlides = DEFAULT_HERO_SLIDES;
  }
  if (typeof mergedSettings.gateEnabled !== 'boolean') {
    mergedSettings.gateEnabled = true;
  }
  if (typeof mergedSettings.deviceLockEnabled !== 'boolean') {
    mergedSettings.deviceLockEnabled = true;
  }
  if (typeof mergedSettings.blockSocialLinks !== 'boolean') {
    mergedSettings.blockSocialLinks = true;
  }

  const apps = Array.isArray(raw.apps)
    ? raw.apps.map((a, i) => normalizeAppItem(a, i))
    : [];

  return {
    settings: mergedSettings,
    apps,
    submissions: Array.isArray(raw.submissions) ? raw.submissions : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    appStats:
      raw.appStats && typeof raw.appStats === 'object'
        ? {
            totals: raw.appStats.totals ?? {},
            daily: raw.appStats.daily ?? {},
          }
        : {totals: {}, daily: {}},
  };
}

function clearLegacyLocalState(): void {
  try {
    window.localStorage.removeItem(LEGACY_STATE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function writeSessionCookies(session: SessionState): void {
  if (session.accessUnlocked) {
    setCookie(COOKIE_ACCESS_KEY, '1', 60 * 60 * 24 * 30);
  } else {
    deleteCookie(COOKIE_ACCESS_KEY);
  }
  if (session.submissionId) {
    setCookie(COOKIE_SUBMISSION_KEY, session.submissionId, 60 * 60 * 24 * 90);
  } else {
    deleteCookie(COOKIE_SUBMISSION_KEY);
  }
}

function loadSession(): SessionState {
  const cookieAccess = getCookie(COOKIE_ACCESS_KEY) === '1';
  const cookieSubId = getCookie(COOKIE_SUBMISSION_KEY);
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) {
      return {
        accessUnlocked: cookieAccess,
        submissionId: cookieSubId || null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<SessionState>;
    return {
      accessUnlocked: Boolean(parsed.accessUnlocked) || cookieAccess,
      submissionId:
        typeof parsed.submissionId === 'string'
          ? parsed.submissionId
          : cookieSubId || null,
    };
  } catch {
    return {
      accessUnlocked: cookieAccess,
      submissionId: cookieSubId || null,
    };
  }
}

function safeWrite(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function loadMySubmission(): PaymentSubmission | null {
  try {
    const raw = window.localStorage.getItem(MY_SUBMISSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PaymentSubmission;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id.trim()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveMySubmission(sub: PaymentSubmission | null): void {
  try {
    if (!sub) {
      window.localStorage.removeItem(MY_SUBMISSION_KEY);
      return;
    }
    const {screenshotDataUrl: _dropShot, adminNote: _dropNote, ...safe} = sub;
    window.localStorage.setItem(
      MY_SUBMISSION_KEY,
      JSON.stringify({...safe, screenshotDataUrl: ''})
    );
  } catch {
    // Ignore storage errors
  }
}

function broadcastChange(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL);
    ch.postMessage({type: 'state_updated', ts: Date.now()});
    ch.close();
  } catch {
    // Ignore channel errors
  }
}

function computeLocalActiveMembers(submissions: PaymentSubmission[]): number {
  const approved = submissions.filter(
    (s) => s.status === 'approved' && !s.blocked
  ).length;
  return Math.max(1, approved);
}

export function useEduNovaStore() {
  const [state, setState] = useState<EduNovaState>(() => {
    clearLegacyLocalState();
    const initialSub = loadMySubmission();
    return initialSub
      ? {...DEFAULT_STATE, submissions: [initialSub]}
      : DEFAULT_STATE;
  });
  const [session, setSession] = useState<SessionState>(() => loadSession());
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [syncMode, setSyncMode] = useState<SyncMode>('checking');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudActiveMembers, setCloudActiveMembers] = useState<number | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const mutationSeqRef = useRef(0);
  const syncReqSeqRef = useRef(0);
  const resyncedPendingIdsRef = useRef<Set<string>>(new Set());
  const isFirestoreAdmin = Boolean(
    firebaseUser?.emailVerified &&
      firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const isFirestoreAdminRef = useRef(isFirestoreAdmin);
  isFirestoreAdminRef.current = isFirestoreAdmin;
  const firestoreSubsRef = useRef<PaymentSubmission[]>([]);
  const firestoreHasLoadedRef = useRef(false);

  const applyLocalState = useCallback((next: EduNovaState, broadcast = false) => {
    stateRef.current = next;
    setState(next);
    setStorageWarning(null);
    if (broadcast) broadcastChange();
    return true;
  }, []);

  const applyAdminLoginState = useCallback(
    (rawState: Partial<EduNovaState>) => {
      mutationSeqRef.current += 1;
      const merged = mergeState(rawState);
      applyLocalState(merged, false);
      setSyncMode('cloud');
      setSyncError(null);
      setLastSyncedAt(new Date().toISOString());
    },
    [applyLocalState]
  );

  const commitState = useCallback(
    (updater: (prev: EduNovaState) => EduNovaState) => {
      const next = updater(stateRef.current);
      const ok = applyLocalState(next, true);
      return {ok, next};
    },
    [applyLocalState]
  );

  const commitSession = useCallback(
    (updater: (prev: SessionState) => SessionState) => {
      setSession((prev) => {
        const next = updater(prev);
        sessionRef.current = next;
        safeWrite(SESSION_KEY, next);
        writeSessionCookies(next);
        return next;
      });
    },
    []
  );

  const syncFromCloud = useCallback(async (options?: {preserveError?: boolean}): Promise<EduNovaState> => {
    const startMutSeq = mutationSeqRef.current;
    const reqId = (syncReqSeqRef.current += 1);
    let resp = await fetchCloudState();
    if (!resp.configured) {
      resp = await fetchCloudState();
    }
    if (!resp.configured) {
      setSyncMode('checking');
      setSyncError(resp.error || 'Reconnecting to server');
      return stateRef.current;
    }

    // Never let an older background poll overwrite a newer poll or fresh mutation!
    if (reqId < syncReqSeqRef.current || startMutSeq !== mutationSeqRef.current) {
      return stateRef.current;
    }

    setSyncMode('cloud');
    if (!options?.preserveError) {
      setSyncError(null);
    }
    setLastSyncedAt(new Date().toISOString());
    if (typeof resp.activeMembers === 'number') {
      setCloudActiveMembers(resp.activeMembers);
    }

    if (resp.state) {
      const merged = mergeState(resp.state);
      // When Firebase Firestore Admin listener is active, Firestore is the single
      // permanent source of truth — NEVER let /api/store overwrite submissions!
      if (isFirestoreAdminRef.current && firestoreHasLoadedRef.current) {
        merged.submissions = firestoreSubsRef.current;
      } else if (!resp.isAdmin) {
        // If Admin thinks they are logged in via passcode but server rejected the token,
        // NEVER wipe the visible admin members list — trigger clean re-login instead!
        if (hasAdminBearerToken() && !isFirestoreAdminRef.current) {
          clearAdminBearerToken();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('ksl-admin-auth-expired', {
                detail:
                  'Admin session expire ho gaya. Kripya dubara sign in karein.',
              })
            );
          }
          return stateRef.current;
        }

        // Preserve student's own Firestore-backed record (synced live by onSnapshot below)
        const activeSubId =
          sessionRef.current.submissionId || loadSession().submissionId;
        if (activeSubId) {
          const prevOwner =
            stateRef.current.submissions.find((s) => s.id === activeSubId) ??
            loadMySubmission();
          if (prevOwner && prevOwner.id === activeSubId) {
            merged.submissions = [prevOwner];
          }
        }
      }
      if (reqId < syncReqSeqRef.current || startMutSeq !== mutationSeqRef.current) {
        return stateRef.current;
      }
      applyLocalState(merged, false);
      return merged;
    }

    if (resp.isAdmin) {
      const seeded = await postCloudAction({
        action: 'replaceAll',
        state: DEFAULT_STATE,
      });
      if (typeof seeded.activeMembers === 'number') {
        setCloudActiveMembers(seeded.activeMembers);
      }
      if (seeded.state) {
        const merged = mergeState(seeded.state);
        applyLocalState(merged, false);
        return merged;
      }
    }
    return stateRef.current;
  }, [applyLocalState, commitSession]);

  // Firebase Auth readiness, redirect-result completion & connection check
  useEffect(() => {
    void testFirestoreConnection();
    void getRedirectResult(auth, browserPopupRedirectResolver)
      .then(async (cred) => {
        if (!cred?.user) return;
        const email = (cred.user.email || '').toLowerCase();
        if (!cred.user.emailVerified || email !== ADMIN_EMAIL.toLowerCase()) {
          await signOut(auth);
          window.dispatchEvent(
            new CustomEvent('ksl-admin-auth-error', {
              detail: `Sirf authorized admin Google account (${ADMIN_EMAIL}) allowed hai.`,
            })
          );
        }
      })
      .catch((err) => {
        const code = (err as {code?: string})?.code || '';
        window.dispatchEvent(
          new CustomEvent('ksl-admin-auth-error', {
            detail: code
              ? `Google sign-in fail hua (${code}). Kripya dubara try karein.`
              : 'Google sign-in nahi ho paya. Kripya dubara try karein.',
          })
        );
      });
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setFirebaseAuthReady(true);
    });
    return unsub;
  }, []);

  // Real-time public portal settings from Firestore
  useEffect(() => {
    const unsub = subscribePortalSettings((partial) => {
      setState((prev) => {
        const next: EduNovaState = {
          ...prev,
          settings: {...prev.settings, ...partial},
        };
        stateRef.current = next;
        return next;
      });
      setSyncMode('cloud');
      setLastSyncedAt(new Date().toISOString());
    });
    return unsub;
  }, []);

  // Real-time Admin submissions listener directly from Firestore (single source of truth!)
  useEffect(() => {
    if (!firebaseAuthReady || !isFirestoreAdmin) return;
    const unsub = subscribeAdminSubmissions(
      (list) => {
        firestoreHasLoadedRef.current = true;
        firestoreSubsRef.current = list;
        mutationSeqRef.current += 1;
        setState((prev) => {
          const next = {...prev, submissions: list};
          stateRef.current = next;
          return next;
        });
        setSyncMode('cloud');
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
      },
      (err) => {
        console.error('Admin Firestore listener error:', err);
        setSyncError('Firestore permissions error. Please sign in with admin Google account.');
      }
    );
    return () => {
      firestoreHasLoadedRef.current = false;
      unsub();
    };
  }, [firebaseAuthReady, isFirestoreAdmin]);

  // Real-time zero-PII student status mirror listener (instant approval unlock!)
  const activeSubIdForMirror = session.submissionId;
  useEffect(() => {
    if (isFirestoreAdmin || !activeSubIdForMirror) return;
    const unsub = subscribeStatusMirror(activeSubIdForMirror, (exists, mirror) => {
      if (!exists) {
        // Explicit delete from Firestore removes local record
        saveMySubmission(null);
        setState((prev) => {
          const next = {
            ...prev,
            submissions: prev.submissions.filter((s) => s.id !== activeSubIdForMirror),
          };
          stateRef.current = next;
          return next;
        });
        commitSession((prev) =>
          prev.submissionId === activeSubIdForMirror
            ? {...prev, submissionId: null}
            : prev
        );
        return;
      }
      if (!mirror) return;
      setState((prev) => {
        const existing =
          prev.submissions.find((s) => s.id === activeSubIdForMirror) ??
          loadMySubmission();
        const updated: PaymentSubmission = {
          id: activeSubIdForMirror,
          name: existing?.name || 'VIP Member',
          phone: existing?.phone || '',
          telegramUsername: existing?.telegramUsername || '',
          screenshotDataUrl: existing?.screenshotDataUrl || '',
          submittedAt: existing?.submittedAt || new Date().toISOString(),
          deviceLabel: existing?.deviceLabel || '',
          status: mirror.status,
          blocked: mirror.blocked,
          deviceId: mirror.deviceId,
          deviceLocked: mirror.deviceLocked,
          expiresAt: mirror.expiresAt,
        };
        saveMySubmission(updated);
        const next = {...prev, submissions: [updated]};
        stateRef.current = next;
        return next;
      });
      setSyncMode('cloud');
      setLastSyncedAt(new Date().toISOString());
    });
    return unsub;
  }, [activeSubIdForMirror, isFirestoreAdmin, commitSession]);

  // Real-time cloud sync & active member presence heartbeat (for hidden app catalog & live count)
  useEffect(() => {
    const sendHeartbeat = async () => {
      const device = getDeviceProfile();
      const res = await postCloudAction({
        action: 'heartbeat',
        deviceId: device.deviceId,
      });
      if (res.configured && typeof res.activeMembers === 'number') {
        setCloudActiveMembers(res.activeMembers);
      }
    };

    void syncFromCloud().then(() => sendHeartbeat());

    const syncInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncFromCloud();
      }
    }, 15000);

    const hbInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void sendHeartbeat();
      }
    }, 30000);

    return () => {
      window.clearInterval(syncInterval);
      window.clearInterval(hbInterval);
    };
  }, [syncFromCloud]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SESSION_KEY) setSession(loadSession());
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(SYNC_CHANNEL);
        channel.onmessage = () => {
          setSession(loadSession());
          void syncFromCloud();
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
    };
  }, [syncFromCloud]);

  const refreshFromStorage = useCallback(async () => {
    setSession(loadSession());
    return syncFromCloud();
  }, [syncFromCloud]);

  const getFreshSubmissions = useCallback(async (): Promise<PaymentSubmission[]> => {
    const fresh = await syncFromCloud();
    return fresh.submissions;
  }, [syncFromCloud]);

  const checkStatusByPhone = useCallback(
    async (phone: string): Promise<PaymentSubmission | null> => {
      const digits = normalizePhoneDigits(phone);
      if (digits.length !== 10) return null;
      try {
        const mirror = await getStatusMirrorByPhone(digits);
        if (mirror && mirror.submissionId) {
          const prev =
            stateRef.current.submissions.find((s) => s.id === mirror.submissionId) ??
            loadMySubmission();
          const reconstructed: PaymentSubmission = {
            id: mirror.submissionId,
            name:
              prev && normalizePhoneDigits(prev.phone) === digits
                ? prev.name
                : 'VIP Member',
            phone: digits,
            telegramUsername:
              prev && normalizePhoneDigits(prev.phone) === digits
                ? prev.telegramUsername || ''
                : '',
            screenshotDataUrl:
              prev && normalizePhoneDigits(prev.phone) === digits
                ? prev.screenshotDataUrl || ''
                : '',
            submittedAt:
              prev && normalizePhoneDigits(prev.phone) === digits
                ? prev.submittedAt
                : new Date().toISOString(),
            status: mirror.status,
            blocked: mirror.blocked,
            deviceId: mirror.deviceId,
            deviceLocked: mirror.deviceLocked,
            expiresAt: mirror.expiresAt,
          };
          setSyncMode('cloud');
          mutationSeqRef.current += 1;
          saveMySubmission(reconstructed);
          commitState((prevState) => ({
            ...prevState,
            submissions: [
              reconstructed,
              ...prevState.submissions.filter(
                (s) =>
                  normalizePhoneDigits(s.phone) !== digits &&
                  s.id !== reconstructed.id
              ),
            ],
          }));
          return reconstructed;
        }
      } catch (err) {
        console.warn('Firestore phone status check:', err);
      }
      return null;
    },
    [commitState]
  );

  const unlockAccess = useCallback(() => {
    commitSession((prev) => ({...prev, accessUnlocked: true}));
  }, [commitSession]);

  const logoutSession = useCallback(() => {
    saveMySubmission(null);
    commitSession(() => ({accessUnlocked: false, submissionId: null}));
  }, [commitSession]);

  const submitPayment = useCallback(
    async (payload: {
      name: string;
      phone: string;
      telegramUsername?: string;
      screenshotDataUrl: string;
    }): Promise<{ok: boolean; entry?: PaymentSubmission; error?: string}> => {
      const device = getDeviceProfile();
      const targetDigits = normalizePhoneDigits(payload.phone);

      const existing = stateRef.current.submissions.find(
        (s) => normalizePhoneDigits(s.phone) === targetDigits
      );
      if (
        existing &&
        existing.status === 'approved' &&
        existing.deviceLocked !== false &&
        stateRef.current.settings.deviceLockEnabled &&
        existing.deviceId &&
        existing.deviceId !== device.deviceId
      ) {
        return {
          ok: false,
          error: `Ye mobile number pehle se doosre device (${existing.deviceLabel || existing.deviceId}) se locked hai. Admin se Device Reset karwayein.`,
        };
      }

      const id = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entry: PaymentSubmission = {
        id,
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        telegramUsername: payload.telegramUsername?.trim() || '',
        screenshotDataUrl: payload.screenshotDataUrl,
        status: 'pending',
        submittedAt: new Date().toISOString(),
        deviceId: device.deviceId,
        deviceLabel: device.summary,
        deviceLocked: true,
        blocked: false,
      };

      mutationSeqRef.current += 1;
      const fsRes = await submitPaymentToFirestore(entry);
      mutationSeqRef.current += 1;

      if (!fsRes.ok || !fsRes.entry) {
        return {
          ok: false,
          error:
            fsRes.error ||
            'Request save nahi ho paya. Kripya dubara try karein.',
        };
      }

      setSyncMode('cloud');
      const savedSub = fsRes.entry;
      saveMySubmission(savedSub);
      commitState((prev) => ({
        ...prev,
        submissions: [
          savedSub,
          ...prev.submissions.filter(
            (s) =>
              normalizePhoneDigits(s.phone) !== targetDigits &&
              s.id !== savedSub.id
          ),
        ],
      }));
      commitSession(() => ({accessUnlocked: true, submissionId: savedSub.id}));
      return {ok: true, entry: savedSub};
    },
    [commitSession, commitState]
  );

  const updateSubmission = useCallback(
    async (id: string, patch: Partial<PaymentSubmission>): Promise<boolean> => {
      mutationSeqRef.current += 1;
      const prevSubs = stateRef.current.submissions;
      const targetSub = prevSubs.find((item) => item.id === id);
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.map((item) =>
          item.id === id ? {...item, ...patch} : item
        ),
      }));

      if (isFirestoreAdminRef.current && targetSub) {
        try {
          await adminUpdateSubmission(targetSub, patch);
          mutationSeqRef.current += 1;
          setSyncError(null);
          return true;
        } catch {
          mutationSeqRef.current += 1;
          commitState((prev) => ({...prev, submissions: prevSubs}));
          setSyncError('Could not update member in Firestore');
          return false;
        }
      }

      const res = await postCloudAction({action: 'updateSubmission', id, patch});
      mutationSeqRef.current += 1;
      if (!res.configured || res.error) {
        commitState((prev) => ({...prev, submissions: prevSubs}));
        setSyncError(res.error || 'Could not update member on server');
        if (res.status === 404) {
          void syncFromCloud({preserveError: true});
        }
        return false;
      }
      setSyncError(null);
      if (res.state) {
        applyLocalState(mergeState(res.state), true);
      }
      if (typeof res.activeMembers === 'number') {
        setCloudActiveMembers(res.activeMembers);
      }
      return true;
    },
    [applyLocalState, commitState, syncFromCloud]
  );

  const bindCurrentDevice = useCallback(
    (id: string) => {
      mutationSeqRef.current += 1;
      const device = getDeviceProfile();
      const target = stateRef.current.submissions.find((item) => item.id === id);
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.map((item) => {
          if (item.id !== id) return item;
          const updated = {
            ...item,
            deviceId: device.deviceId,
            deviceLabel: device.summary,
            deviceLocked: true,
          };
          if (sessionRef.current.submissionId === id) {
            saveMySubmission(updated);
          }
          return updated;
        }),
      }));
      void bindDeviceInFirestore(id, target?.phone || '', device.deviceId).finally(
        () => {
          mutationSeqRef.current += 1;
        }
      );
    },
    [commitState]
  );

  const manualApproveByPhone = useCallback(
    async (
      name: string,
      phone: string,
      customDeviceId?: string
    ): Promise<boolean> => {
      const targetDigits = normalizePhoneDigits(phone);
      const existing = stateRef.current.submissions.find(
        (s) => normalizePhoneDigits(s.phone) === targetDigits
      );

      if (existing) {
        const patch: Partial<PaymentSubmission> = {
          status: 'approved',
          blocked: false,
          reviewedAt: new Date().toISOString(),
          ...(customDeviceId?.trim()
            ? {
                deviceId: customDeviceId.trim().toUpperCase(),
                deviceLabel: 'Admin Bound Device',
                deviceLocked: true,
              }
            : {}),
        };
        return updateSubmission(existing.id, patch);
      }

      const id = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entry: PaymentSubmission = {
        id,
        name: name.trim() || 'Student',
        phone: phone.trim(),
        screenshotDataUrl: '',
        status: 'approved',
        submittedAt: new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        deviceId: customDeviceId?.trim()
          ? customDeviceId.trim().toUpperCase()
          : '',
        deviceLabel: customDeviceId?.trim()
          ? 'Admin Bound Device'
          : 'Auto-locks on first login',
        deviceLocked: true,
        blocked: false,
      };
      mutationSeqRef.current += 1;
      const prevSubs = stateRef.current.submissions;
      commitState((prev) => ({
        ...prev,
        submissions: [entry, ...prev.submissions],
      }));
      if (isFirestoreAdminRef.current) {
        try {
          await adminUpsertApprovedSubmission(entry);
          mutationSeqRef.current += 1;
          setSyncError(null);
          return true;
        } catch {
          mutationSeqRef.current += 1;
          commitState((prev) => ({...prev, submissions: prevSubs}));
          setSyncError('Could not save approved member to Firestore');
          return false;
        }
      }
      const res = await postCloudAction({
        action: 'submitPayment',
        submission: entry,
      });
      mutationSeqRef.current += 1;
      if (!res.configured || res.error) {
        commitState((prev) => ({...prev, submissions: prevSubs}));
        setSyncError(res.error || 'Could not approve member on server');
        return false;
      }
      setSyncError(null);
      if (res.state) {
        applyLocalState(mergeState(res.state), true);
      }
      if (typeof res.activeMembers === 'number') {
        setCloudActiveMembers(res.activeMembers);
      }
      return true;
    },
    [applyLocalState, commitState, updateSubmission]
  );

  const resetSubmission = useCallback(() => {
    saveMySubmission(null);
    commitSession((prev) => ({...prev, submissionId: null}));
  }, [commitSession]);

  const selectSubmission = useCallback(
    (id: string) => {
      const found = stateRef.current.submissions.find((s) => s.id === id);
      if (found) saveMySubmission(found);
      commitSession(() => ({
        accessUnlocked: true,
        submissionId: id,
      }));
    },
    [commitSession]
  );

  const updateSubmissionStatus = useCallback(
    async (id: string, status: ApprovalStatus): Promise<boolean> => {
      mutationSeqRef.current += 1;
      const prevSubs = stateRef.current.submissions;
      const targetSub = prevSubs.find((item) => item.id === id);
      const patch: Partial<PaymentSubmission> = {
        status,
        ...(status === 'approved' ? {blocked: false} : {}),
        reviewedAt: new Date().toISOString(),
      };
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.map((item) =>
          item.id === id ? {...item, ...patch} : item
        ),
      }));
      if (isFirestoreAdminRef.current && targetSub) {
        try {
          await adminUpdateSubmission(targetSub, patch);
          mutationSeqRef.current += 1;
          setSyncError(null);
          return true;
        } catch {
          mutationSeqRef.current += 1;
          commitState((prev) => ({...prev, submissions: prevSubs}));
          setSyncError('Could not update member status in Firestore');
          return false;
        }
      }
      const res = await postCloudAction({
        action: 'updateSubmissionStatus',
        id,
        status,
      });
      mutationSeqRef.current += 1;
      if (!res.configured || res.error) {
        commitState((prev) => ({...prev, submissions: prevSubs}));
        setSyncError(res.error || 'Could not update status on server');
        if (res.status === 404) {
          void syncFromCloud({preserveError: true});
        }
        return false;
      }
      setSyncError(null);
      if (res.state) {
        applyLocalState(mergeState(res.state), true);
      }
      if (typeof res.activeMembers === 'number') {
        setCloudActiveMembers(res.activeMembers);
      }
      return true;
    },
    [applyLocalState, commitState, syncFromCloud]
  );

  const resetDeviceLock = useCallback(
    (id: string) => {
      return updateSubmission(id, {
        deviceId: '',
        deviceLabel: 'Unlocked — binds on next login',
        deviceLocked: true,
      });
    },
    [updateSubmission]
  );

  const bulkApprovePending = useCallback(async (): Promise<boolean> => {
    const targets = stateRef.current.submissions.filter(
      (item) => item.status === 'pending' && !item.blocked
    );
    if (targets.length === 0) return true;
    if (isFirestoreAdminRef.current) {
      mutationSeqRef.current += 1;
      try {
        await Promise.all(
          targets.map((sub) =>
            adminUpdateSubmission(sub, {
              status: 'approved',
              blocked: false,
              reviewedAt: new Date().toISOString(),
            })
          )
        );
        mutationSeqRef.current += 1;
        setSyncError(null);
        return true;
      } catch {
        mutationSeqRef.current += 1;
        setSyncError('Could not approve pending requests in Firestore');
        return false;
      }
    }
    const ids = targets.map((item) => item.id);
    mutationSeqRef.current += 1;
    const res = await postCloudAction({
      action: 'bulkUpdateSubmissions',
      ids,
      op: 'approve',
    });
    mutationSeqRef.current += 1;
    if (!res.configured || res.error) {
      setSyncError(res.error || 'Could not approve pending requests');
      return false;
    }
    setSyncError(null);
    if (res.state) applyLocalState(mergeState(res.state), true);
    if (typeof res.activeMembers === 'number') setCloudActiveMembers(res.activeMembers);
    return true;
  }, [applyLocalState]);

  const bulkUnlockAllDevices = useCallback(async (): Promise<boolean> => {
    const targets = stateRef.current.submissions;
    if (targets.length === 0) return true;
    if (isFirestoreAdminRef.current) {
      mutationSeqRef.current += 1;
      try {
        await Promise.all(
          targets.map((sub) =>
            adminUpdateSubmission(sub, {
              deviceId: '',
              deviceLabel: 'Unlocked — binds on next login',
              deviceLocked: true,
            })
          )
        );
        mutationSeqRef.current += 1;
        setSyncError(null);
        return true;
      } catch {
        mutationSeqRef.current += 1;
        setSyncError('Could not unlock devices in Firestore');
        return false;
      }
    }
    const ids = targets.map((item) => item.id);
    mutationSeqRef.current += 1;
    const res = await postCloudAction({
      action: 'bulkUpdateSubmissions',
      ids,
      op: 'unlockDevice',
    });
    mutationSeqRef.current += 1;
    if (!res.configured || res.error) {
      setSyncError(res.error || 'Could not unlock devices');
      return false;
    }
    setSyncError(null);
    if (res.state) applyLocalState(mergeState(res.state), true);
    return true;
  }, [applyLocalState]);

  const bulkUnblockAll = useCallback(async (): Promise<boolean> => {
    const targets = stateRef.current.submissions.filter((item) => item.blocked);
    if (targets.length === 0) return true;
    if (isFirestoreAdminRef.current) {
      mutationSeqRef.current += 1;
      try {
        await Promise.all(
          targets.map((sub) => adminUpdateSubmission(sub, {blocked: false}))
        );
        mutationSeqRef.current += 1;
        setSyncError(null);
        return true;
      } catch {
        mutationSeqRef.current += 1;
        setSyncError('Could not unblock members in Firestore');
        return false;
      }
    }
    const ids = targets.map((item) => item.id);
    mutationSeqRef.current += 1;
    const res = await postCloudAction({
      action: 'bulkUpdateSubmissions',
      ids,
      op: 'unblock',
    });
    mutationSeqRef.current += 1;
    if (!res.configured || res.error) {
      setSyncError(res.error || 'Could not unblock members');
      return false;
    }
    setSyncError(null);
    if (res.state) applyLocalState(mergeState(res.state), true);
    return true;
  }, [applyLocalState]);

  const bulkSetCategoryBadge = useCallback(
    async (category: string, badgeText: string) => {
      const prevApps = stateRef.current.apps;
      const {next} = commitState((prev) => ({
        ...prev,
        apps: prev.apps.map((a) =>
          category === 'ALL' || (a.category || 'Apps') === category
            ? {...a, badgeText}
            : a
        ),
      }));
      const res = await postCloudAction({action: 'resetApps', apps: next.apps});
      if (!res.configured || res.error) {
        commitState((prev) => ({...prev, apps: prevApps}));
        setSyncError(res.error || 'Could not update badges on server');
        return;
      }
      setSyncError(null);
      if (res.state) applyLocalState(mergeState(res.state), true);
    },
    [applyLocalState, commitState]
  );

  const bulkSetAppsEnabled = useCallback(
    async (category: string, enabled: boolean) => {
      const prevApps = stateRef.current.apps;
      const {next} = commitState((prev) => ({
        ...prev,
        apps: prev.apps.map((a) =>
          category === 'ALL' || (a.category || 'Apps') === category
            ? {...a, enabled}
            : a
        ),
      }));
      const res = await postCloudAction({action: 'resetApps', apps: next.apps});
      if (!res.configured || res.error) {
        commitState((prev) => ({...prev, apps: prevApps}));
        setSyncError(res.error || 'Could not update app visibility on server');
        return;
      }
      setSyncError(null);
      if (res.state) applyLocalState(mergeState(res.state), true);
    },
    [applyLocalState, commitState]
  );

  const deleteSubmission = useCallback(
    (id: string) => {
      mutationSeqRef.current += 1;
      const prevSubs = stateRef.current.submissions;
      const targetSub = prevSubs.find((item) => item.id === id);
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.filter((item) => item.id !== id),
      }));
      setSession((prev) => {
        if (prev.submissionId === id) {
          saveMySubmission(null);
          const next = {...prev, submissionId: null};
          sessionRef.current = next;
          safeWrite(SESSION_KEY, next);
          writeSessionCookies(next);
          return next;
        }
        return prev;
      });
      if (isFirestoreAdminRef.current && targetSub) {
        void adminDeleteSubmission(targetSub)
          .then(() => {
            mutationSeqRef.current += 1;
            setSyncError(null);
          })
          .catch(() => {
            mutationSeqRef.current += 1;
            commitState((prev) => ({...prev, submissions: prevSubs}));
            setSyncError('Could not delete member in Firestore');
          });
        return;
      }
      void postCloudAction({action: 'deleteSubmission', id}).then((res) => {
        mutationSeqRef.current += 1;
        if (!res.configured || res.error) {
          commitState((prev) => ({...prev, submissions: prevSubs}));
          setSyncError(res.error || 'Could not delete member on server');
          return;
        }
        setSyncError(null);
        if (res.state) {
          applyLocalState(mergeState(res.state), true);
        }
      });
    },
    [applyLocalState, commitState]
  );

  const updateSettings = useCallback(
    (patch: Partial<EduNovaSettings>) => {
      const prevSettings = stateRef.current.settings;
      const nextSettings = {...prevSettings, ...patch};
      commitState((prev) => ({
        ...prev,
        settings: nextSettings,
      }));
      if (isFirestoreAdminRef.current) {
        void savePortalSettingsToFirestore(nextSettings).catch((err) => {
          console.warn('Firestore settings save failed:', err);
        });
      }
      if (!hasAdminBearerToken() && isFirestoreAdminRef.current) {
        return;
      }
      void postCloudAction({action: 'updateSettings', settings: patch}).then(
        (res) => {
          if (!res.configured || res.error) {
            if (!isFirestoreAdminRef.current) {
              commitState((prev) => ({...prev, settings: prevSettings}));
              setSyncError(res.error || 'Could not save settings on server');
            }
            return;
          }
          setSyncError(null);
          if (res.state) {
            const merged = mergeState(res.state);
            if (isFirestoreAdminRef.current && firestoreHasLoadedRef.current) {
              merged.submissions = firestoreSubsRef.current;
            }
            applyLocalState(merged, true);
          }
        }
      );
    },
    [applyLocalState, commitState]
  );

  const updateApp = useCallback(
    (id: string, patch: Partial<AppItem>) => {
      commitState((prev) => ({
        ...prev,
        apps: prev.apps.map((app) => (app.id === id ? {...app, ...patch} : app)),
      }));
      void postCloudAction({action: 'updateApp', id, app: patch}).then((res) => {
        if (res.configured && res.error) {
          setSyncError(res.error);
          return;
        }
        if (res.configured && res.state) {
          setSyncError(null);
          applyLocalState(mergeState(res.state), true);
        }
      });
    },
    [applyLocalState, commitState]
  );

  const addApp = useCallback(
    (app: Omit<AppItem, 'id'>) => {
      const id = `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const maxOrder = stateRef.current.apps.reduce(
        (acc, it) => Math.max(acc, it.sortOrder ?? 0),
        0
      );
      const newItem = normalizeAppItem(
        {...app, id, sortOrder: app.sortOrder ?? maxOrder + 10},
        stateRef.current.apps.length
      );
      commitState((prev) => ({
        ...prev,
        apps: [...prev.apps, newItem],
      }));
      void postCloudAction({action: 'addApp', app: newItem}).then((res) => {
        if (res.configured && res.error) {
          setSyncError(res.error);
          return;
        }
        if (res.configured && res.state) {
          setSyncError(null);
          applyLocalState(mergeState(res.state), true);
        }
      });
    },
    [applyLocalState, commitState]
  );

  const duplicateApp = useCallback(
    (id: string) => {
      const src = stateRef.current.apps.find((a) => a.id === id);
      if (!src) return;
      const {id: _ignored, ...rest} = src;
      addApp({
        ...rest,
        name: `${src.name} Copy`,
        sortOrder: (src.sortOrder ?? 0) + 1,
      });
    },
    [addApp]
  );

  const moveAppOrder = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const sorted = [...stateRef.current.apps].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
      );
      const idx = sorted.findIndex((a) => a.id === id);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return;
      const copy = [...sorted];
      const temp = copy[idx];
      copy[idx] = copy[swapIdx];
      copy[swapIdx] = temp;
      const reindexed = copy.map((item, i) => ({...item, sortOrder: (i + 1) * 10}));
      commitState((prev) => ({...prev, apps: reindexed}));
      void postCloudAction({action: 'resetApps', apps: reindexed}).then((res) => {
        if (res.configured && res.error) {
          setSyncError(res.error);
          return;
        }
        if (res.configured && res.state) {
          setSyncError(null);
          applyLocalState(mergeState(res.state), true);
        }
      });
    },
    [applyLocalState, commitState]
  );

  const deleteApp = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        apps: prev.apps.filter((app) => app.id !== id),
      }));
      void postCloudAction({action: 'deleteApp', id}).then((res) => {
        if (res.configured && res.error) {
          setSyncError(res.error);
          return;
        }
        if (res.configured && res.state) {
          setSyncError(null);
          applyLocalState(mergeState(res.state), true);
        }
      });
    },
    [applyLocalState, commitState]
  );

  const resetAppsToDefault = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      apps: DEFAULT_APPS,
    }));
    void postCloudAction({action: 'resetApps', apps: DEFAULT_APPS}).then((res) => {
      if (res.configured && res.error) {
        setSyncError(res.error);
        return;
      }
      if (res.configured && res.state) {
        setSyncError(null);
        applyLocalState(mergeState(res.state), true);
      }
    });
  }, [applyLocalState, commitState]);

  const factoryResetAll = useCallback(async () => {
    applyLocalState(DEFAULT_STATE, true);
    commitSession(() => DEFAULT_SESSION);
    await postCloudAction({action: 'replaceAll', state: DEFAULT_STATE});
  }, [applyLocalState, commitSession]);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(stateRef.current, null, 2);
  }, []);

  const importBackupJson = useCallback(
    async (raw: string): Promise<boolean> => {
      try {
        const parsed = JSON.parse(raw) as Partial<EduNovaState>;
        const merged = mergeState(parsed);
        const res = await postCloudAction({action: 'replaceAll', state: merged});
        if (!res.configured || res.error) {
          setSyncError(res.error || 'Could not restore backup on server');
          return false;
        }
        setSyncError(null);
        applyLocalState(res.state ? mergeState(res.state) : merged, true);
        return true;
      } catch {
        setSyncError('Invalid backup JSON file');
        return false;
      }
    },
    [applyLocalState]
  );

  const bulkUpdateSubmissions = useCallback(
    async (ids: string[], op: BulkSubmissionOp): Promise<boolean> => {
      if (ids.length === 0) return false;
      if (isFirestoreAdminRef.current) {
        mutationSeqRef.current += 1;
        const targets = stateRef.current.submissions.filter((s) =>
          ids.includes(s.id)
        );
        const nowIso = new Date().toISOString();
        try {
          await Promise.all(
            targets.map((sub) => {
              if (op === 'delete') return adminDeleteSubmission(sub);
              switch (op) {
                case 'approve':
                  return adminUpdateSubmission(sub, {
                    status: 'approved',
                    blocked: false,
                    reviewedAt: nowIso,
                  });
                case 'reject':
                  return adminUpdateSubmission(sub, {
                    status: 'rejected',
                    reviewedAt: nowIso,
                  });
                case 'block':
                  return adminUpdateSubmission(sub, {blocked: true});
                case 'unblock':
                  return adminUpdateSubmission(sub, {blocked: false});
                case 'unlockDevice':
                  return adminUpdateSubmission(sub, {
                    deviceId: '',
                    deviceLabel: '',
                    deviceLocked: false,
                  });
                case 'extend30d': {
                  const cur = sub.expiresAt ? Date.parse(sub.expiresAt) : 0;
                  const base = cur > Date.now() ? cur : Date.now();
                  return adminUpdateSubmission(sub, {
                    expiresAt: new Date(base + 30 * 86400000).toISOString(),
                  });
                }
                case 'clearExpiry':
                  return adminUpdateSubmission(sub, {expiresAt: ''});
                default:
                  return Promise.resolve(true);
              }
            })
          );
          mutationSeqRef.current += 1;
          setSyncError(null);
          return true;
        } catch {
          mutationSeqRef.current += 1;
          setSyncError('Could not update selected members in Firestore');
          return false;
        }
      }
      mutationSeqRef.current += 1;
      const res = await postCloudAction({action: 'bulkUpdateSubmissions', ids, op});
      mutationSeqRef.current += 1;
      if (!res.configured || res.error) {
        setSyncError(res.error || 'Could not update selected members');
        return false;
      }
      if (res.state) {
        setSyncError(null);
        applyLocalState(mergeState(res.state), true);
        return true;
      }
      return false;
    },
    [applyLocalState]
  );

  const bulkUpdateApps = useCallback(
    async (ids: string[], op: BulkAppOp, value?: string): Promise<boolean> => {
      if (ids.length === 0) return false;
      const res = await postCloudAction({action: 'bulkUpdateApps', ids, op, value});
      if (!res.configured || res.error) {
        setSyncError(res.error || 'Could not update selected apps');
        return false;
      }
      if (res.state) {
        setSyncError(null);
        applyLocalState(mergeState(res.state), true);
        return true;
      }
      return false;
    },
    [applyLocalState]
  );

  const checkLinksHealth = useCallback(
    async (appIds?: string[]): Promise<{results: LinkHealthResult[]; checkedAt: string; error?: string}> => {
      const res = await postCloudAction({action: 'checkLinks', appIds});
      if (res.configured && res.state) {
        applyLocalState(mergeState(res.state), true);
      }
      if (res.error) {
        return {results: [], checkedAt: new Date().toISOString(), error: res.error};
      }
      return {
        results: Array.isArray(res.healthResults) ? res.healthResults : [],
        checkedAt: res.checkedAt || new Date().toISOString(),
      };
    },
    [applyLocalState]
  );

  const clearAuditLogs = useCallback(async () => {
    const res = await postCloudAction({action: 'clearAuditLogs'});
    if (res.configured && res.state) {
      applyLocalState(mergeState(res.state), true);
    }
  }, [applyLocalState]);

  const trackAppOpen = useCallback((appId: string) => {
    if (!appId) return;
    void postCloudAction({action: 'trackOpen', appId}).catch(() => undefined);
  }, []);

  const savedMySub = session.submissionId ? loadMySubmission() : null;
  const currentSubmission =
    state.submissions.find((s) => s.id === session.submissionId) ??
    (savedMySub && savedMySub.id === session.submissionId ? savedMySub : null);

  const activeMembers =
    cloudActiveMembers !== null
      ? Math.max(1, cloudActiveMembers)
      : computeLocalActiveMembers(state.submissions);

  return {
    settings: state.settings,
    apps: state.apps,
    submissions: state.submissions,
    auditLogs: state.auditLogs ?? [],
    appStats: state.appStats ?? {totals: {}, daily: {}},
    session,
    currentSubmission,
    activeMembers,
    storageWarning,
    syncMode,
    syncError,
    lastSyncedAt,
    unlockAccess,
    logoutSession,
    submitPayment,
    updateSubmission,
    bindCurrentDevice,
    manualApproveByPhone,
    bulkApprovePending,
    bulkUnlockAllDevices,
    bulkUnblockAll,
    bulkSetCategoryBadge,
    bulkSetAppsEnabled,
    bulkUpdateSubmissions,
    bulkUpdateApps,
    checkLinksHealth,
    clearAuditLogs,
    trackAppOpen,
    resetSubmission,
    selectSubmission,
    updateSubmissionStatus,
    resetDeviceLock,
    deleteSubmission,
    updateSettings,
    updateApp,
    addApp,
    duplicateApp,
    moveAppOrder,
    deleteApp,
    resetAppsToDefault,
    factoryResetAll,
    refreshFromStorage,
    applyAdminLoginState,
    getFreshSubmissions,
    checkStatusByPhone,
    firebaseUser,
    firebaseAuthReady,
    isFirestoreAdmin,
    exportBackupJson,
    importBackupJson,
  };
}
