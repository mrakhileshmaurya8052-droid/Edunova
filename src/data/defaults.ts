import {AppItem, EduNovaSettings, EduNovaState} from '../types';

export const GENERATED_ASSETS = {
  heroBannerPrimary: '/src/assets/images/edunova_hero_banner_1797702064503.jpg',
  heroBannerAlt: '/src/assets/images/edunova_hero_banner_alt_1797702067702.jpg',
  entryBanner: '/src/assets/images/edunova_entry_banner_1797702064996.jpg',
  logoMark: '/src/assets/images/edunova_logo_mark_1797702070876.jpg',
};

export const DEFAULT_SETTINGS: EduNovaSettings = {
  appName: 'EduNova',
  popupText: 'EduNova Official Study Portal Verified — Enter Access Code to Continue',
  showPopupCheckmark: true,
  accessCode: 'Ramdev123',
  adminCode: 'Ramdev123@',
  paymentAmount: '99',
  upiId: 'edunova@upi',
  upiPayeeName: 'EduNova Education',
  telegramText: 'OUR LATEST UPDATES KE LIYE TELEGRAM JOIN KAREIN  •  EDUNOVA VIP STUDY APPS  •  DAILY NOTES & BATCH ALERTS',
  telegramLink: 'https://t.me/edunova_official',
  telegramSupportLink: 'https://t.me/edunova_support',
  showTelegramStrip: true,
  webDownloadUrl: '',
  ownerName: 'Ramdev EduNova',
  ownerNote: 'Official support, batch updates, and instant approval help on Telegram.',
};

export const DEFAULT_APPS: AppItem[] = [
  {
    id: 'physics-w',
    name: 'PHYSICS W',
    url: 'https://www.pw.live',
    openType: 'browser',
    badgeText: 'VIP',
    iconKey: 'pw',
    category: 'JEE / NEET / Boards',
  },
  {
    id: 'vidyagram',
    name: 'VIDYAGRAM',
    url: 'https://www.google.com/search?q=Vidyagram+learning',
    openType: 'browser',
    badgeText: 'VIP',
    iconKey: 'vidyagram',
    category: 'Foundation & Courses',
  },
  {
    id: 'next-topper',
    name: 'NEXT TOPPER',
    url: 'https://nexttoppers.com',
    openType: 'browser',
    badgeText: 'VIP',
    iconKey: 'nexttopper',
    category: 'Class 9–12 Boards',
  },
  {
    id: 'khan-gs',
    name: 'KHAN G S',
    url: 'https://khanglobalstudies.com',
    openType: 'browser',
    badgeText: 'VIP',
    iconKey: 'khangs',
    category: 'GS & Competitive Exams',
  },
  {
    id: 'vidyakul',
    name: 'VIDYAKUL',
    url: 'https://www.vidyakul.com',
    openType: 'browser',
    badgeText: 'VIP',
    iconKey: 'vidyakul',
    category: 'State Boards Live',
  },
  {
    id: 'career-w',
    name: 'CAREER W',
    url: 'https://careerwill.com',
    openType: 'browser',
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
