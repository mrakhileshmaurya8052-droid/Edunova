import type {AppItem, EduNovaSettings, EduNovaState, HeroSlide} from '../types';

export const GENERATED_ASSETS = {
  heroMain: '/src/assets/images/ksl_hero_main_1798362654827.jpg',
  entryBackdrop: '/src/assets/images/ksl_entry_backdrop_1798362656082.jpg',
  booksThumb: '/src/assets/images/ksl_cat_books_thumb_1798362657693.jpg',
  liveThumb: '/src/assets/images/ksl_cat_live_thumb_1798362656928.jpg',
  logoMark: '/src/assets/images/khatu_shyam_logo_1797769824987.jpg',
};

export const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    image: GENERATED_ASSETS.heroMain,
    title: 'Khatu Shyam Learning',
    subtitle: 'All Study Apps, Batches, Books, Tests & Live Updates in One Vault',
  },
  {
    id: 'slide-2',
    image: GENERATED_ASSETS.entryBackdrop,
    title: 'Education Must Be Free',
    subtitle: 'Device-Protected In-App Viewer · Hidden Links · Zero Clutter',
  },
  {
    id: 'slide-3',
    image: GENERATED_ASSETS.liveThumb,
    title: 'Daily Live & Premium Hub',
    subtitle: 'Cricket, Movies, Newspapers, Current Affairs & Premium Numbers',
  },
];

export const DEFAULT_SETTINGS: EduNovaSettings = {
  appName: 'Khatu Shyam Learning',
  entryTitle: 'Khatu Shyam Learning',
  entrySubtitle: 'Education Must Be Free For Everyone',
  popupText:
    'Khatu Shyam Learning Official Portal · Complete verification to unlock all study sections',
  limitedOfferText: 'LIMITED OFFER',
  referRewardText: 'Refer & Earn ₹50',
  referNote:
    'Apne dosto ko Khatu Shyam Learning share karein aur har verified join par reward paayein. Support ke liye Telegram par message karein.',
  showPopupCheckmark: true,
  gateEnabled: true,
  deviceLockEnabled: true,
  blockSocialLinks: true,
  securityShieldEnabled: true,
  watermarkEnabled: false,
  accessCode: 'KSL2026',
  adminCode: 'Shivkumari872@',
  paymentAmount: '199',
  upiId: 'khatushyam@upi',
  upiPayeeName: 'Khatu Shyam Learning',
  entryBannerDataUrl: GENERATED_ASSETS.entryBackdrop,
  heroBannerDataUrl: GENERATED_ASSETS.heroMain,
  heroSlides: DEFAULT_HERO_SLIDES,
  telegramText:
    'Latest Batch Alerts & Daily Notes ke liye Telegram join karein · Khatu Shyam Learning Official Updates',
  telegramLink: 'https://t.me/Cheatestbatchwallah',
  telegramSupportLink: 'https://t.me/Cheatestbatchwallah',
  showTelegramStrip: true,
  webDownloadUrl: '',
  ownerName: 'Khatu Shyam Learning',
  ownerNote:
    'Official approval help, device reset requests, and daily batch updates directly on Telegram.',
  footerText: 'Khatu Shyam Learning · Official Education Hub',
  maintenanceMode: false,
  maintenanceTitle: 'App Under Maintenance',
  maintenanceMessage:
    'Hum app ko aur fast aur better bana rahe hain. Kripya thodi der baad wapas check karein — latest updates ke liye Telegram join karein.',
  maintenanceEta: '',
};

export const DEFAULT_APPS: AppItem[] = [];

export const UPCOMING_APPS = [
  {
    name: 'Smart Formula Sheet Bank',
    subtitle: 'One-tap revision PDFs for Physics, Chemistry & Maths',
    eta: 'Coming Soon',
  },
  {
    name: 'Audio Revision Library',
    subtitle: 'Fast chapter summaries & current affairs podcasts',
    eta: 'In Progress',
  },
  {
    name: 'Live Exam Countdown & Planner',
    subtitle: 'Daily study targets synced with your approved account',
    eta: 'Next Update',
  },
];

export const DEFAULT_STATE: EduNovaState = {
  settings: DEFAULT_SETTINGS,
  apps: DEFAULT_APPS,
  submissions: [],
};
