import {useCallback, useEffect, useState} from 'react';
import {DEFAULT_APPS, DEFAULT_SETTINGS, DEFAULT_STATE} from '../data/defaults';
import {
  AppItem,
  ApprovalStatus,
  EduNovaSettings,
  EduNovaState,
  PaymentSubmission,
} from '../types';
import {deleteCookie, getCookie, setCookie} from '../utils/cookies';

const STORAGE_KEY = 'edunova_app_state_v1';
const SESSION_KEY = 'edunova_session_v1';
const COOKIE_ACCESS_KEY = 'edunova_access';
const COOKIE_SUBMISSION_KEY = 'edunova_sub_id';
const COOKIE_ENABLED_KEY = 'edunova_cookies';

export interface SessionState {
  accessUnlocked: boolean;
  submissionId: string | null;
}

const DEFAULT_SESSION: SessionState = {
  accessUnlocked: false,
  submissionId: null,
};

function loadState(): EduNovaState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<EduNovaState>;
    return {
      settings: {...DEFAULT_SETTINGS, ...(parsed.settings ?? {})},
      apps: Array.isArray(parsed.apps) && parsed.apps.length > 0 ? parsed.apps : DEFAULT_APPS,
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
    };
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

export function useEduNovaStore() {
  const [state, setState] = useState<EduNovaState>(() => loadState());
  const [session, setSession] = useState<SessionState>(() => loadSession());
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  useEffect(() => {
    setCookie(COOKIE_ENABLED_KEY, '1');
  }, []);

  const commitState = useCallback((updater: (prev: EduNovaState) => EduNovaState) => {
    setState((prev) => {
      const next = updater(prev);
      const ok = safeWrite(STORAGE_KEY, next);
      if (!ok) {
        setStorageWarning(
          'Browser storage is nearly full. Use smaller images or delete old screenshots.'
        );
      } else {
        setStorageWarning(null);
      }
      return next;
    });
  }, []);

  const commitSession = useCallback((updater: (prev: SessionState) => SessionState) => {
    setSession((prev) => {
      const next = updater(prev);
      safeWrite(SESSION_KEY, next);
      writeSessionCookies(next);
      return next;
    });
  }, []);

  // Cross-tab live sync so Admin approvals unlock the student screen immediately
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
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const refreshFromStorage = useCallback(() => {
    setState(loadState());
    setSession(loadSession());
  }, []);

  const unlockAccess = useCallback(() => {
    commitSession((prev) => ({...prev, accessUnlocked: true}));
  }, [commitSession]);

  const submitPayment = useCallback(
    (payload: {name: string; phone: string; screenshotDataUrl: string}) => {
      const id = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entry: PaymentSubmission = {
        id,
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        screenshotDataUrl: payload.screenshotDataUrl,
        status: 'pending',
        submittedAt: new Date().toISOString(),
      };
      commitState((prev) => ({
        ...prev,
        submissions: [entry, ...prev.submissions],
      }));
      commitSession((prev) => ({
        ...prev,
        accessUnlocked: true,
        submissionId: id,
      }));
      return entry;
    },
    [commitState, commitSession]
  );

  const resetSubmission = useCallback(() => {
    commitSession((prev) => ({...prev, submissionId: null}));
  }, [commitSession]);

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
    },
    [commitState]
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
    },
    [commitState]
  );

  const updateSettings = useCallback(
    (patch: Partial<EduNovaSettings>) => {
      commitState((prev) => ({
        ...prev,
        settings: {...prev.settings, ...patch},
      }));
    },
    [commitState]
  );

  const updateApp = useCallback(
    (id: string, patch: Partial<AppItem>) => {
      commitState((prev) => ({
        ...prev,
        apps: prev.apps.map((app) => (app.id === id ? {...app, ...patch} : app)),
      }));
    },
    [commitState]
  );

  const addApp = useCallback(
    (app: Omit<AppItem, 'id'>) => {
      const id = `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      commitState((prev) => ({
        ...prev,
        apps: [...prev.apps, {...app, id}],
      }));
    },
    [commitState]
  );

  const deleteApp = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        apps: prev.apps.filter((app) => app.id !== id),
      }));
    },
    [commitState]
  );

  const resetAppsToDefault = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      apps: DEFAULT_APPS,
    }));
  }, [commitState]);

  const currentSubmission =
    state.submissions.find((s) => s.id === session.submissionId) ?? null;

  return {
    settings: state.settings,
    apps: state.apps,
    submissions: state.submissions,
    session,
    currentSubmission,
    storageWarning,
    unlockAccess,
    submitPayment,
    resetSubmission,
    updateSubmissionStatus,
    deleteSubmission,
    updateSettings,
    updateApp,
    addApp,
    deleteApp,
    resetAppsToDefault,
    refreshFromStorage,
  };
}
