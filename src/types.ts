export type OpenType = 'webview' | 'browser';

export type ViewerMode = 'proxy' | 'direct' | 'video' | 'pdf';

export type CardStyle = 'icon' | 'thumbnail';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type UserFlowStep = 'access' | 'payment' | 'pending' | 'store';

export type StoreCategory =
  | 'Apps'
  | 'Batch'
  | 'Books'
  | 'Test'
  | 'Quiz'
  | 'Newspaper'
  | 'Cricket'
  | 'Movie'
  | 'Current Affairs'
  | 'Khatu Premium Number';

export const STORE_CATEGORIES: StoreCategory[] = [
  'Apps',
  'Batch',
  'Books',
  'Test',
  'Quiz',
  'Newspaper',
  'Cricket',
  'Movie',
  'Current Affairs',
  'Khatu Premium Number',
];

export type StoreNavTab = 'store' | 'apps' | 'account' | 'updates';

export interface HeroSlide {
  id: string;
  image: string;
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

export interface ServerLink {
  id: string;
  label: string;
  url: string;
}

export interface AppItem {
  id: string;
  name: string;
  url: string;
  servers?: ServerLink[];
  openType: OpenType;
  viewerMode?: ViewerMode;
  cardStyle?: CardStyle;
  useProxy?: boolean;
  keyUrl?: string;
  badgeText: string;
  iconKey: string;
  logoDataUrl?: string;
  thumbnailDataUrl?: string;
  category?: string;
  subtitle?: string;
  enabled?: boolean;
  featured?: boolean;
  sortOrder?: number;
}

export interface PaymentSubmission {
  id: string;
  name: string;
  phone: string;
  telegramUsername?: string;
  screenshotDataUrl: string;
  status: ApprovalStatus;
  submittedAt: string;
  reviewedAt?: string;
  deviceId?: string;
  deviceLabel?: string;
  deviceLocked?: boolean;
  blocked?: boolean;
  adminNote?: string;
  expiresAt?: string;
}

export type BroadcastLevel = 'info' | 'promo' | 'urgent';

export interface BroadcastNotice {
  enabled: boolean;
  title: string;
  message: string;
  level: BroadcastLevel;
  ctaLabel?: string;
  ctaUrl?: string;
  dismissible?: boolean;
  updatedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  category: 'auth' | 'members' | 'apps' | 'settings' | 'broadcast' | 'backup';
  target?: string;
  detail?: string;
  at: string;
}

export interface AppStats {
  totals: Record<string, number>;
  daily: Record<string, number>;
}

export interface LinkHealthResult {
  appId: string;
  appName: string;
  serverId: string;
  serverLabel: string;
  status: number;
  ok: boolean;
  latencyMs: number;
  mode: 'SAFE-INNER' | 'SPA-PROXY' | 'MEDIA' | 'BLOCKED' | 'ERROR';
  error?: string;
  checkedAt: string;
  urlHost?: string;
  isDuplicate?: boolean;
}

export interface EduNovaSettings {
  appName: string;
  entryTitle: string;
  entrySubtitle: string;
  popupText: string;
  limitedOfferText?: string;
  referRewardText?: string;
  referNote?: string;
  showPopupCheckmark: boolean;
  gateEnabled: boolean;
  deviceLockEnabled: boolean;
  blockSocialLinks?: boolean;
  securityShieldEnabled?: boolean;
  watermarkEnabled?: boolean;
  accessCode: string;
  adminCode: string;
  paymentAmount: string;
  upiId: string;
  upiPayeeName: string;
  paymentQrDataUrl?: string;
  storeLogoDataUrl?: string;
  heroBannerDataUrl?: string;
  entryBannerDataUrl?: string;
  heroSlides?: HeroSlide[];
  telegramText: string;
  telegramLink: string;
  telegramSupportLink: string;
  showTelegramStrip: boolean;
  webDownloadUrl?: string;
  ownerName: string;
  ownerNote: string;
  footerText: string;
  maintenanceMode?: boolean;
  maintenanceTitle?: string;
  maintenanceMessage?: string;
  maintenanceEta?: string;
  broadcast?: BroadcastNotice;
}

export interface EduNovaState {
  settings: EduNovaSettings;
  apps: AppItem[];
  submissions: PaymentSubmission[];
  auditLogs?: AuditLogEntry[];
  appStats?: AppStats;
}
