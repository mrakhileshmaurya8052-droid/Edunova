import {AppItem, ApprovalStatus, EduNovaSettings, EduNovaState, PaymentSubmission} from '../types';

export interface CloudResponse {
  configured: boolean;
  state: Partial<EduNovaState> | null;
  activeMembers?: number | null;
  error?: string;
}

export type CloudAction =
  | {action: 'heartbeat'; deviceId: string}
  | {action: 'submitPayment'; submission: PaymentSubmission}
  | {action: 'updateSubmissionStatus'; id: string; status: ApprovalStatus}
  | {action: 'updateSubmission'; id: string; patch: Partial<PaymentSubmission>}
  | {action: 'deleteSubmission'; id: string}
  | {action: 'updateSettings'; settings: Partial<EduNovaSettings>}
  | {action: 'updateApp'; id: string; app: Partial<AppItem>}
  | {action: 'addApp'; app: AppItem}
  | {action: 'deleteApp'; id: string}
  | {action: 'resetApps'; apps: AppItem[]}
  | {action: 'replaceAll'; state: EduNovaState};

export async function fetchCloudState(): Promise<CloudResponse> {
  try {
    const resp = await fetch('/api/store', {
      method: 'GET',
      cache: 'no-store',
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!resp.ok || !contentType.includes('application/json')) {
      return {configured: false, state: null};
    }
    return (await resp.json()) as CloudResponse;
  } catch {
    return {configured: false, state: null};
  }
}

export async function postCloudAction(payload: CloudAction): Promise<CloudResponse> {
  try {
    const resp = await fetch('/api/store', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!resp.ok || !contentType.includes('application/json')) {
      return {configured: false, state: null};
    }
    return (await resp.json()) as CloudResponse;
  } catch {
    return {configured: false, state: null};
  }
}
