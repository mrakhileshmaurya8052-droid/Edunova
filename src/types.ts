export type OpenType = 'webview' | 'browser';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type UserFlowStep = 'access' | 'payment' | 'pending' | 'store';

export type StoreTab = 'home' | 'owner' | 'soon';

export interface AppItem {
  id: string;
  name: string;
  url: string;
  openType: OpenType;
  useProxy?: boolean;
  badgeText: string;
  iconKey: string;
  logoDataUrl?: string;
  category?: string;
}

export interface PaymentSubmission {
  id: string;
  name: string;
  phone: string;
  screenshotDataUrl: string;
  status: ApprovalStatus;
  submittedAt: string;
  reviewedAt?: string;
}

export interface EduNovaSettings {
  appName: string;
  popupText: string;
  showPopupCheckmark: boolean;
  accessCode: string;
  adminCode: string;
  paymentAmount: string;
  upiId: string;
  upiPayeeName: string;
  paymentQrDataUrl?: string;
  storeLogoDataUrl?: string;
  heroBannerDataUrl?: string;
  telegramText: string;
  telegramLink: string;
  telegramSupportLink: string;
  showTelegramStrip: boolean;
  webDownloadUrl?: string;
  ownerName: string;
  ownerNote: string;
}

export interface EduNovaState {
  settings: EduNovaSettings;
  apps: AppItem[];
  submissions: PaymentSubmission[];
}
