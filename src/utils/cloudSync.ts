import {
  AppItem,
  ApprovalStatus,
  EduNovaSettings,
  EduNovaState,
  LinkHealthResult,
  PaymentSubmission,
} from '../types';

// Held strictly in JS memory (never written to localStorage / sessionStorage)
let adminBearerToken = '';
let lastCloudError = '';
let lastCloudStatus = 0;

export function setAdminBearerToken(token: string) {
  adminBearerToken = token.trim();
}

export function clearAdminBearerToken() {
  adminBearerToken = '';
}

export function hasAdminBearerToken(): boolean {
  return Boolean(adminBearerToken);
}

export function getLastCloudError(): string {
  return lastCloudError;
}

export function getLastCloudStatus(): number {
  return lastCloudStatus;
}

function recordCloudOutcome(status: number, error?: string) {
  lastCloudStatus = status;
  lastCloudError = error ? error.trim() : '';
}

function notifyAuthExpired(message: string) {
  clearAdminBearerToken();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('ksl-admin-auth-expired', {detail: message})
    );
  }
}

export interface CloudResponse {
  configured: boolean;
  status?: number;
  isAdmin?: boolean;
  token?: string;
  state: Partial<EduNovaState> | null;
  submission?: PaymentSubmission | null;
  deleted?: boolean;
  activeMembers?: number | null;
  healthResults?: LinkHealthResult[];
  modeResult?: {
    status: number;
    ok: boolean;
    latencyMs: number;
    mode: 'SAFE-INNER' | 'SPA-PROXY' | 'MEDIA' | 'BLOCKED' | 'ERROR';
    error?: string;
    urlHost?: string;
    recommendedLabel: string;
    recommendedViewerMode: 'proxy' | 'direct' | 'video' | 'pdf';
  };
  checkedAt?: string;
  error?: string;
}

export type BulkSubmissionOp =
  | 'approve'
  | 'reject'
  | 'block'
  | 'unblock'
  | 'unlockDevice'
  | 'extend30d'
  | 'clearExpiry'
  | 'delete';

export type BulkAppOp =
  | 'enable'
  | 'disable'
  | 'feature'
  | 'unfeature'
  | 'setCategory'
  | 'setBadge'
  | 'forceProxy'
  | 'delete';

export type CloudAction =
  | {action: 'adminLogin'; passcode: string}
  | {action: 'heartbeat'; deviceId: string}
  | {action: 'trackOpen'; appId: string}
  | {action: 'checkStatus'; phone?: string; id?: string}
  | {action: 'bindDevice'; id: string; deviceId: string}
  | {action: 'submitPayment'; submission: PaymentSubmission}
  | {action: 'updateSubmissionStatus'; id: string; status: ApprovalStatus}
  | {action: 'updateSubmission'; id: string; patch: Partial<PaymentSubmission>}
  | {action: 'deleteSubmission'; id: string}
  | {action: 'bulkUpdateSubmissions'; ids: string[]; op: BulkSubmissionOp}
  | {action: 'updateSettings'; settings: Partial<EduNovaSettings>}
  | {action: 'updateApp'; id: string; app: Partial<AppItem>}
  | {action: 'addApp'; app: AppItem}
  | {action: 'deleteApp'; id: string}
  | {action: 'bulkUpdateApps'; ids: string[]; op: BulkAppOp; value?: string}
  | {action: 'detectMode'; url: string}
  | {action: 'checkLinks'; appIds?: string[]}
  | {action: 'clearAuditLogs'}
  | {action: 'resetApps'; apps: AppItem[]}
  | {action: 'replaceAll'; state: EduNovaState};

function buildHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-KSL-Client': '1',
  };
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (adminBearerToken) {
    headers.Authorization = `Bearer ${adminBearerToken}`;
  }
  return headers;
}

const RETRYABLE_ACTIONS = new Set<CloudAction['action']>([
  'adminLogin',
  'checkStatus',
  'heartbeat',
  'submitPayment',
  'updateSubmission',
  'updateSubmissionStatus',
  'bulkUpdateSubmissions',
]);

export async function fetchCloudState(): Promise<CloudResponse> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetch(`/api/store?_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: {
          ...buildHeaders(false),
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok) {
        if ((resp.status === 502 || resp.status === 503 || resp.status === 504) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        const errMsg = `HTTP ${resp.status}`;
        recordCloudOutcome(resp.status, errMsg);
        return {
          configured: false,
          status: resp.status,
          state: null,
          error: errMsg,
        };
      }
      if (!contentType.includes('application/json')) {
        const errMsg = resp.redirected ? 'Auth redirect' : 'Non-JSON response';
        recordCloudOutcome(resp.status, errMsg);
        return {
          configured: false,
          status: resp.status,
          state: null,
          error: errMsg,
        };
      }
      const data = (await resp.json()) as CloudResponse;
      if (!data.configured && !data.error) {
        const errMsg = 'Server storage unavailable. Kripya Retry karein.';
        recordCloudOutcome(resp.status, errMsg);
        return {...data, status: resp.status, error: errMsg};
      }
      recordCloudOutcome(resp.status, data.error);
      return {...data, status: resp.status};
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      recordCloudOutcome(0, 'Network error');
      return {configured: false, status: 0, state: null, error: 'Network error'};
    }
  }
  recordCloudOutcome(0, 'Network error');
  return {configured: false, status: 0, state: null, error: 'Network error'};
}

export async function postCloudAction(payload: CloudAction): Promise<CloudResponse> {
  const maxAttempts = RETRYABLE_ACTIONS.has(payload.action) ? 2 : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const resp = await fetch('/api/store', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: buildHeaders(true),
        body: JSON.stringify(payload),
      });
      if (
        (resp.status === 502 || resp.status === 503 || resp.status === 504) &&
        attempt + 1 < maxAttempts
      ) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const errMsg =
          resp.status === 413
            ? 'Data size too large. Please delete old large screenshots or compress.'
            : `HTTP ${resp.status}`;
        recordCloudOutcome(resp.status, errMsg);
        return {configured: false, status: resp.status, state: null, error: errMsg};
      }
      const data = (await resp.json()) as CloudResponse;
      if (!data.configured && !data.error) {
        const errMsg = 'Server storage unavailable. Kripya Retry karein.';
        recordCloudOutcome(resp.status, errMsg);
        return {...data, status: resp.status, error: errMsg};
      }
      if (resp.status === 401 && data.configured) {
        const errMsg =
          payload.action === 'adminLogin'
            ? data.error || 'Invalid admin passcode'
            : 'Admin session expire ho gaya. Kripya dubara passcode enter karein.';
        recordCloudOutcome(401, errMsg);
        if (payload.action !== 'adminLogin') {
          notifyAuthExpired(errMsg);
        }
        return {...data, status: 401, error: errMsg};
      }
      if (!resp.ok && !data.error) {
        const errMsg = `HTTP ${resp.status}`;
        recordCloudOutcome(resp.status, errMsg);
        return {...data, status: resp.status, error: errMsg};
      }
      recordCloudOutcome(resp.status, data.error);
      return {...data, status: resp.status};
    } catch {
      if (attempt + 1 < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      recordCloudOutcome(0, 'Network error');
      return {configured: false, status: 0, state: null, error: 'Network error'};
    }
  }
  recordCloudOutcome(0, 'Network error');
  return {configured: false, status: 0, state: null, error: 'Network error'};
}
