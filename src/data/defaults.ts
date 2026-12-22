import {AppItem, EduNovaSettings, EduNovaState} from '../types';

export const GENERATED_ASSETS = {
  heroBannerPrimary: '/src/assets/images/edunova_hero_banner_1797702064503.jpg',
  heroBannerAlt: '/src/assets/images/edunova_hero_banner_alt_1797702067702.jpg',
  entryBanner: '/src/assets/images/edunova_entry_banner_1797702064996.jpg',
  logoMark: '/src/assets/images/khatu_shyam_logo_1797769824987.jpg',
};

export const DEFAULT_SETTINGS: EduNovaSettings = {
  appName: 'Khatu Shyam Learning',
  popupText:
    'Khatu Shyam Learning Official Study Portal Verified — Daily Batches & Notes',
  showPopupCheckmark: true,
  accessCode: 'Ramdev123',
  adminCode: 'Ramdev123@',
  paymentAmount: '99',
  upiId: 'khatushyam@upi',
  upiPayeeName: 'Khatu Shyam Learning',
  telegramText:
    'OUR LATEST UPDATES KE LIYE TELEGRAM JOIN KAREIN  •  KHATU SHYAM LEARNING VIP STUDY APPS  •  DAILY NOTES & BATCH ALERTS',
  telegramLink: 'https://t.me/khatushyamlearning',
  telegramSupportLink: 'https://t.me/khatushyamlearning_support',
  showTelegramStrip: true,
  webDownloadUrl: '',
  ownerName: 'Khatu Shyam Learning',
  ownerNote: 'Official support, batch updates, and instant approval help on Telegram.',
  keySystemEnabled: true,
  keyDurationHours: 48,
  keyGeneratorUrl: '',
  keyTutorialUrl: '',
  keyPrefix: 'KSL',
  keyValidCodes: 'KSL-FREE-2026',
  keyScope: 'global',
  vipKey: '',
};

export const DEFAULT_APPS: AppItem[] = [
  {
    id: 'physics-w',
    name: 'PHYSICS W',
    url: 'https://www.pw.live',
    openType: 'webview',
    badgeText: 'VIP',
    iconKey: 'pw',
    category: 'JEE / NEET / Boards',
  },
  {
    id: 'vidyagram',
    name: 'VIDYAGRAM',
    url: 'https://www.google.com/search?q=Vidyagram+learning',
    openType: 'webview',
    badgeText: 'VIP',
    iconKey: 'vidyagram',
    category: 'Foundation & Courses',
  },
  {
    id: 'next-topper',
    name: 'NEXT TOPPER',
    url: 'https://nexttoppers.com',
    openType: 'webview',
    badgeText: 'VIP',
    iconKey: 'nexttopper',
    category: 'Class 9–12 Boards',
  },
  {
    id: 'khan-gs',
    name: 'KHAN G S',
    url: 'https://khanglobalstudies.com',
    openType: 'webview',
    badgeText: 'VIP',
    iconKey: 'khangs',
    category: 'GS & Competitive Exams',
  },
  {
    id: 'vidyakul',
    name: 'VIDYAKUL',
    url: 'https://www.vidyakul.com',
    openType: 'webview',
    badgeText: 'VIP',
    iconKey: 'vidyakul',
    category: 'State Boards Live',
  },
  {
    id: 'career-w',
    name: 'CAREER W',
    url: 'https://careerwill.com',
    openType: 'webview',
    badgeText: 'VIP',
    iconKey: 'careerwill',
    category: 'SSC / Banking / Railways',
  },
];

export const UPCOMING_APPS = [
  {
    name: 'TEST SERIES HUB',
    subtitle: 'Full-length mock tests & instant rank analysis',
    eta: 'Coming Soon',
  },
  {
    name: 'NCERT SMART LIBRARY',
    subtitle: 'Chapter-wise PDF notes, PYQs & formulas',
    eta: 'In Progress',
  },
  {
    name: 'LIVE DOUBT ROOM',
    subtitle: 'Quick concept explanations & study groups',
    eta: 'Next Release',
  },
];

export const DEFAULT_STATE: EduNovaState = {
  settings: DEFAULT_SETTINGS,
  apps: DEFAULT_APPS,
  submissions: [],
};
