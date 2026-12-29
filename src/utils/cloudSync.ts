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

export function setAdminBearerToken(token: string) {
  adminBearerToken = token.trim();
}

export function clearAdminBearerToken() {
  adminBearerToken = '';
}

export function hasAdminBearerToken(): boolean {
  return Boolean(adminBearerToken);
}

export interface CloudResponse {
  configured: boolean;
  isAdmin?: boolean;
  token?: string;
  state: Partial<EduNovaState> | null;
  submission?: PaymentSubmission | null;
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

export async function fetchCloudState(): Promise<CloudResponse> {
  try {
    const resp = await fetch('/api/store', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: buildHeaders(false),
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!resp.ok) {
      return {
        configured: false,
        state: null,
        error: `HTTP ${resp.status}`,
      };
    }
    if (!contentType.includes('application/json')) {
      return {
        configured: false,
        state: null,
        error: resp.redirected ? 'Auth redirect' : 'Non-JSON response',
      };
    }
    const data = (await resp.json()) as CloudResponse;
    if (!data.configured && !data.error) {
      return {...data, error: 'KV_REST_API_URL not set'};
    }
    return data;
  } catch {
    return {configured: false, state: null, error: 'Network error'};
  }
}

export async function postCloudAction(payload: CloudAction): Promise<CloudResponse> {
  try {
    const resp = await fetch('/api/store', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(true),
      body: JSON.stringify(payload),
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {configured: false, state: null, error: `HTTP ${resp.status}`};
    }
    const data = (await resp.json()) as CloudResponse;
    if (resp.status === 401 && data.configured) {
      return {...data, error: data.error || 'Admin login required'};
    }
    return data;
  } catch {
    return {configured: false, state: null, error: 'Network error'};
  }
}
