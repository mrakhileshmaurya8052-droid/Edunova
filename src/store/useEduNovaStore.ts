import {useCallback, useEffect, useRef, useState} from 'react';
import {DEFAULT_APPS, DEFAULT_SETTINGS, DEFAULT_STATE} from '../data/defaults';
import {
  AppItem,
  ApprovalStatus,
  EduNovaSettings,
  EduNovaState,
  PaymentSubmission,
} from '../types';
import {fetchCloudState, postCloudAction} from '../utils/cloudSync';
import {deleteCookie, getCookie, setCookie} from '../utils/cookies';
import {normalizePhoneDigits} from '../utils/image';

const STORAGE_KEY = 'edunova_app_state_v1';
const SESSION_KEY = 'edunova_session_v1';
const COOKIE_ACCESS_KEY = 'edunova_access';
const COOKIE_SUBMISSION_KEY = 'edunova_sub_id';
const COOKIE_ENABLED_KEY = 'edunova_cookies';
const SYNC_CHANNEL = 'edunova_sync_v1';

export type SyncMode = 'checking' | 'cloud' | 'local';

export interface SessionState {
  accessUnlocked: boolean;
  submissionId: string | null;
}

const DEFAULT_SESSION: SessionState = {
  accessUnlocked: false,
  submissionId: null,
};

function mergeState(raw?: Partial<EduNovaState> | null): EduNovaState {
  if (!raw) return DEFAULT_STATE;
  const mergedSettings = {...DEFAULT_SETTINGS, ...(raw.settings ?? {})};
  if (
    !mergedSettings.appName ||
    mergedSettings.appName.toLowerCase().includes('edunova')
  ) {
    mergedSettings.appName = DEFAULT_SETTINGS.appName;
  }
  if (
    mergedSettings.popupText.toLowerCase().includes('edunova') ||
    mergedSettings.popupText.includes('Enter Access Code to Continue')
  ) {
    mergedSettings.popupText = DEFAULT_SETTINGS.popupText;
  }
  if (
    !mergedSettings.ownerName ||
    mergedSettings.ownerName.toLowerCase().includes('edunova') ||
    mergedSettings.ownerName.toLowerCase().includes('ramdev')
  ) {
    mergedSettings.ownerName = DEFAULT_SETTINGS.ownerName;
  }
  if (
    mergedSettings.upiId.toLowerCase().includes('edunova') ||
    mergedSettings.upiPayeeName.toLowerCase().includes('edunova')
  ) {
    mergedSettings.upiId = DEFAULT_SETTINGS.upiId;
    mergedSettings.upiPayeeName = DEFAULT_SETTINGS.upiPayeeName;
  }
  if (mergedSettings.telegramText.toLowerCase().includes('edunova')) {
    mergedSettings.telegramText = DEFAULT_SETTINGS.telegramText;
  }
  if (
    mergedSettings.storeLogoDataUrl &&
    mergedSettings.storeLogoDataUrl.includes('edunova_logo_mark')
  ) {
    mergedSettings.storeLogoDataUrl = undefined;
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
  return {
    settings: mergedSettings,
    apps:
      Array.isArray(raw.apps) && raw.apps.length > 0
        ? raw.apps.map((app) => ({...app, openType: 'webview' as const}))
        : DEFAULT_APPS,
    submissions: Array.isArray(raw.submissions) ? raw.submissions : [],
  };
}

function loadState(): EduNovaState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    return mergeState(JSON.parse(raw) as Partial<EduNovaState>);
  } catch {
    return DEFAULT_STATE;
  }
}

function writeSessionCookies(session: SessionState): void {
  setCookie(COOKIE_ENABLED_KEY, '1');
  if (session.accessUnlocked) {
    setCookie(COOKIE_ACCESS_KEY, '1');
  } else {
    deleteCookie(COOKIE_ACCESS_KEY);
  }
  if (session.submissionId) {
    setCookie(COOKIE_SUBMISSION_KEY, session.submissionId);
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
      if (cookieAccess || cookieSubId) {
        return {
          accessUnlocked: cookieAccess,
          submissionId: cookieSubId || null,
        };
      }
      return DEFAULT_SESSION;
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

function broadcastChange(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL);
    ch.postMessage({type: 'state_updated', ts: Date.now()});
    ch.close();
  } catch {
    // Ignore channel errors in restricted contexts
  }
}

export function useEduNovaStore() {
  const [state, setState] = useState<EduNovaState>(() => loadState());
  const [session, setSession] = useState<SessionState>(() => loadSession());
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [syncMode, setSyncMode] = useState<SyncMode>('checking');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    setCookie(COOKIE_ENABLED_KEY, '1');
  }, []);

  const applyLocalState = useCallback((next: EduNovaState, broadcast = false) => {
    stateRef.current = next;
    setState(next);
    const ok = safeWrite(STORAGE_KEY, next);
    if (!ok) {
      setStorageWarning(
        'Browser storage is nearly full. Delete old screenshots or upload smaller images.'
      );
    } else {
      setStorageWarning(null);
    }
    if (broadcast) broadcastChange();
    return ok;
  }, []);

  const commitState = useCallback(
    (updater: (prev: EduNovaState) => EduNovaState) => {
      let ok = true;
      const next = updater(stateRef.current);
      ok = applyLocalState(next, true);
      return {ok, next};
    },
    [applyLocalState]
  );

  const commitSession = useCallback((updater: (prev: SessionState) => SessionState) => {
    setSession((prev) => {
      const next = updater(prev);
      safeWrite(SESSION_KEY, next);
      writeSessionCookies(next);
      return next;
    });
  }, []);

  const syncFromCloud = useCallback(async (): Promise<EduNovaState> => {
    const localSnapshot = loadState();
    const resp = await fetchCloudState();
    if (!resp.configured) {
      setSyncMode('local');
      setState(localSnapshot);
      setLastSyncedAt(new Date().toISOString());
      return localSnapshot;
    }

    setSyncMode('cloud');
    setLastSyncedAt(new Date().toISOString());

    if (resp.state) {
      const merged = mergeState(resp.state);
      applyLocalState(merged, false);
      return merged;
    }

    // First-time cloud initialization: seed defaults once
    const seeded = await postCloudAction({
      action: 'replaceAll',
      state: localSnapshot,
    });
    if (seeded.state) {
      const merged = mergeState(seeded.state);
      applyLocalState(merged, false);
      return merged;
    }
    return localSnapshot;
  }, [applyLocalState]);

  // Initial sync on mount + gentle 10s background sync so admin edits appear live on student phones
  useEffect(() => {
    void syncFromCloud();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncFromCloud();
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [syncFromCloud]);

  // Cross-tab live sync via storage event AND BroadcastChannel
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setState(loadState());
      }
      if (e.key === SESSION_KEY) {
        setSession(loadSession());
      }
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(SYNC_CHANNEL);
        channel.onmessage = () => {
          setState(loadState());
          setSession(loadSession());
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
    };
  }, []);

  const refreshFromStorage = useCallback(async () => {
    setSession(loadSession());
    return syncFromCloud();
  }, [syncFromCloud]);

  const getFreshSubmissions = useCallback(async (): Promise<PaymentSubmission[]> => {
    const fresh = await syncFromCloud();
    return fresh.submissions;
  }, [syncFromCloud]);

  const unlockAccess = useCallback(() => {
    commitSession((prev) => ({...prev, accessUnlocked: true}));
  }, [commitSession]);

  const submitPayment = useCallback(
    async (payload: {
      name: string;
      phone: string;
      screenshotDataUrl: string;
    }): Promise<{ok: boolean; entry?: PaymentSubmission; error?: string}> => {
      const id = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entry: PaymentSubmission = {
        id,
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        screenshotDataUrl: payload.screenshotDataUrl,
        status: 'pending',
        submittedAt: new Date().toISOString(),
      };

      const {ok} = commitState((prev) => ({
        ...prev,
        submissions: [entry, ...prev.submissions],
      }));

      // Attempt cross-device cloud save when Vercel KV / Upstash Redis is configured
      const cloudRes = await postCloudAction({
        action: 'submitPayment',
        submission: entry,
      });

      if (cloudRes.configured) {
        setSyncMode('cloud');
        if (cloudRes.error) {
          return {
            ok: false,
            error: `Could not sync payment request: ${cloudRes.error}`,
          };
        }
        if (cloudRes.state) {
          applyLocalState(mergeState(cloudRes.state), true);
        }
        commitSession((prev) => ({
          ...prev,
          accessUnlocked: true,
          submissionId: id,
        }));
        return {ok: true, entry};
      }

      if (!ok) {
        return {
          ok: false,
          error:
            'Could not save screenshot because browser storage is full. Please upload a smaller image.',
        };
      }

      commitSession((prev) => ({
        ...prev,
        accessUnlocked: true,
        submissionId: id,
      }));
      return {ok: true, entry};
    },
    [applyLocalState, commitSession, commitState]
  );

  const manualApproveByPhone = useCallback(
    async (name: string, phone: string) => {
      const targetDigits = normalizePhoneDigits(phone);
      const existing = stateRef.current.submissions.find(
        (s) => normalizePhoneDigits(s.phone) === targetDigits
      );

      if (existing) {
        commitState((prev) => ({
          ...prev,
          submissions: prev.submissions.map((item) =>
            item.id === existing.id
              ? {...item, status: 'approved', reviewedAt: new Date().toISOString()}
              : item
          ),
        }));
        const res = await postCloudAction({
          action: 'updateSubmissionStatus',
          id: existing.id,
          status: 'approved',
        });
        if (res.configured && res.state) {
          applyLocalState(mergeState(res.state), true);
        }
        return;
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
      };
      commitState((prev) => ({
        ...prev,
        submissions: [entry, ...prev.submissions],
      }));
      const res = await postCloudAction({
        action: 'submitPayment',
        submission: entry,
      });
      if (res.configured && res.state) {
        applyLocalState(mergeState(res.state), true);
      }
    },
    [applyLocalState, commitState]
  );

  const resetSubmission = useCallback(() => {
    commitSession((prev) => ({...prev, submissionId: null}));
  }, [commitSession]);

  const selectSubmission = useCallback(
    (id: string) => {
      commitSession(() => ({
        accessUnlocked: true,
        submissionId: id,
      }));
    },
    [commitSession]
  );

  const updateSubmissionStatus = useCallback(
    (id: string, status: ApprovalStatus) => {
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.map((item) =>
          item.id === id
            ? {...item, status, reviewedAt: new Date().toISOString()}
            : item
        ),
      }));
      void postCloudAction({action: 'updateSubmissionStatus', id, status}).then(
        (res) => {
          if (res.configured && res.state) {
            applyLocalState(mergeState(res.state), true);
          }
        }
      );
    },
    [applyLocalState, commitState]
  );

  const deleteSubmission = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.filter((item) => item.id !== id),
      }));
      setSession((prev) => {
        if (prev.submissionId === id) {
          const next = {...prev, submissionId: null};
          safeWrite(SESSION_KEY, next);
          writeSessionCookies(next);
          return next;
        }
        return prev;
      });
      void postCloudAction({action: 'deleteSubmission', id}).then((res) => {
        if (res.configured && res.state) {
          applyLocalState(mergeState(res.state), true);
        }
      });
    },
    [applyLocalState, commitState]
  );

  const updateSettings = useCallback(
    (patch: Partial<EduNovaSettings>) => {
      commitState((prev) => ({
        ...prev,
        settings: {...prev.settings, ...patch},
      }));
      void postCloudAction({action: 'updateSettings', settings: patch}).then(
        (res) => {
          if (res.configured && res.state) {
            applyLocalState(mergeState(res.state), true);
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
        if (res.configured && res.state) {
          applyLocalState(mergeState(res.state), true);
        }
      });
    },
    [applyLocalState, commitState]
  );

  const addApp = useCallback(
    (app: Omit<AppItem, 'id'>) => {
      const id = `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newItem: AppItem = {...app, id};
      commitState((prev) => ({
        ...prev,
        apps: [...prev.apps, newItem],
      }));
      void postCloudAction({action: 'addApp', app: newItem}).then((res) => {
        if (res.configured && res.state) {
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
        if (res.configured && res.state) {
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
      if (res.configured && res.state) {
        applyLocalState(mergeState(res.state), true);
      }
    });
  }, [applyLocalState, commitState]);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(stateRef.current, null, 2);
  }, []);

  const importBackupJson = useCallback(
    async (raw: string): Promise<boolean> => {
      try {
        const parsed = JSON.parse(raw) as Partial<EduNovaState>;
        const merged = mergeState(parsed);
        applyLocalState(merged, true);
        const res = await postCloudAction({action: 'replaceAll', state: merged});
        if (res.configured && res.state) {
          applyLocalState(mergeState(res.state), true);
        }
        return true;
      } catch {
        return false;
      }
    },
    [applyLocalState]
  );

  const currentSubmission =
    state.submissions.find((s) => s.id === session.submissionId) ?? null;

  return {
    settings: state.settings,
    apps: state.apps,
    submissions: state.submissions,
    session,
    currentSubmission,
    storageWarning,
    syncMode,
    lastSyncedAt,
    unlockAccess,
    submitPayment,
    manualApproveByPhone,
    resetSubmission,
    selectSubmission,
    updateSubmissionStatus,
    deleteSubmission,
    updateSettings,
    updateApp,
    addApp,
    deleteApp,
    resetAppsToDefault,
    refreshFromStorage,
    getFreshSubmissions,
    exportBackupJson,
    importBackupJson,
  };
}
