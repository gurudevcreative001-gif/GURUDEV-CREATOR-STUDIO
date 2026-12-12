import { UI_LANGUAGES, type UiLanguage } from '../types/design.ts';

export const UI_LANGUAGE_STORAGE_KEY = 'gd_ui_language';

export interface UiTranslationDictionary {
  navHome: string;
  navDemoGallery: string;
  navHistory: string;
  navCreateOrder: string;
  navMenu: string;
  navProfile: string;
  drawerTitle: string;
  drawerHome: string;
  drawerAdminPanel: string;
  drawerChangeLanguage: string;
  drawerHelpSupport: string;
  drawerTerms: string;
  drawerLogOut: string;
  drawerGuestName: string;
  drawerGuestSub: string;
  logoutConfirmTitle: string;
  logoutConfirmMessage: string;
  logoutConfirmAction: string;
  cancelLabel: string;
  supportCta: string;
  categoriesHeading: string;
  categoriesSubheading: string;
  heroBadge: string;
  heroActionExplore: string;
  heroActionTrack: string;
  heroActionDemo: string;
  demoGalleryTitle: string;
  demoGallerySubtitle: string;
  filterAll: string;
  filterPhotos: string;
  filterVideos: string;
  noDemoMediaTitle: string;
  noDemoMediaDesc: string;
  historyHeading: string;
  profileHeading: string;
  profileSubheading: string;
  customerSectionTitle: string;
  ownerSectionTitle: string;
  ownerVerifiedLabel: string;
  ownerRoleLabel: string;
  installAppLabel: string;
  signInGoogleLabel: string;
  myOrdersLabel: string;
  backToHomeLabel: string;
}

export const UI_TRANSLATIONS: Record<UiLanguage, UiTranslationDictionary> = {
  English: {
    navHome: 'Home',
    navDemoGallery: 'Demo Gallery',
    navHistory: 'My Orders',
    navCreateOrder: 'Create Order',
    navMenu: 'Menu',
    navProfile: 'Profile',
    drawerTitle: 'Menu',
    drawerHome: 'Home',
    drawerAdminPanel: 'Admin Panel',
    drawerChangeLanguage: 'Change Language',
    drawerHelpSupport: 'Help & Support',
    drawerTerms: 'Terms & Conditions',
    drawerLogOut: 'Log Out',
    drawerGuestName: 'Guest Customer',
    drawerGuestSub: 'Tap Profile to view or sign in',
    logoutConfirmTitle: 'Log Out?',
    logoutConfirmMessage:
      'Are you sure you want to log out and clear your active customer session on this device?',
    logoutConfirmAction: 'Yes, Log Out',
    cancelLabel: 'Cancel',
    supportCta: 'Support',
    categoriesHeading: 'Select Your Services',
    categoriesSubheading: 'Choose a category to explore packages and place your order cleanly.',
    heroBadge: 'Creative Design & Video Studio',
    heroActionExplore: 'Explore Services',
    heroActionTrack: 'Order History',
    heroActionDemo: 'Demo Gallery',
    demoGalleryTitle: 'Demo Gallery',
    demoGallerySubtitle:
      'Explore real sample designs, social posters, invitation cards, and edited videos from our studio.',
    filterAll: 'All',
    filterPhotos: 'Photos',
    filterVideos: 'Videos',
    noDemoMediaTitle: 'No Demo Samples Available Yet',
    noDemoMediaDesc: 'New design photos and edited video demos uploaded by our studio appear here live.',
    historyHeading: 'Order History & Live Tracking',
    profileHeading: 'My Profile',
    profileSubheading: 'Manage your customer profile, saved WhatsApp number, and studio owner verification.',
    customerSectionTitle: 'Customer Account',
    ownerSectionTitle: 'Official Website Owner',
    ownerVerifiedLabel: 'Verified Admin',
    ownerRoleLabel: 'Website Owner / Super Admin',
    installAppLabel: 'Install Mobile App',
    signInGoogleLabel: 'Sign In with Google',
    myOrdersLabel: 'View My Orders',
    backToHomeLabel: 'Back to Home',
  },
  Gujarati: {
    navHome: 'હોમ',
    navDemoGallery: 'ડેમો ગેલેરી',
    navHistory: 'મારા ઓર્ડર',
    navCreateOrder: 'નવો ઓર્ડર',
    navMenu: 'મેનુ',
    navProfile: 'પ્રોફાઇલ',
    drawerTitle: 'મેનુ',
    drawerHome: 'હોમ',
    drawerAdminPanel: 'એડમિન પેનલ',
    drawerChangeLanguage: 'ભાષા બદલો',
    drawerHelpSupport: 'મદદ અને સપોર્ટ',
    drawerTerms: 'નિયમો અને શરતો',
    drawerLogOut: 'લૉગ આઉટ',
    drawerGuestName: 'ગ્રાહક ખાતું',
    drawerGuestSub: 'પ્રોફાઇલ જોવા અથવા સાઇન ઇન કરવા ટૅપ કરો',
    logoutConfirmTitle: 'લૉગ આઉટ કરવું છે?',
    logoutConfirmMessage:
      'શું તમે ચોક્કસ લૉગ આઉટ કરીને આ ડિવાઇસ પરથી તમારું સક્રિય સેશન દૂર કરવા માંગો છો?',
    logoutConfirmAction: 'હા, લૉગ આઉટ કરો',
    cancelLabel: 'રદ કરો',
    supportCta: 'સપોર્ટ',
    categoriesHeading: 'તમારી સેવાઓ પસંદ કરો',
    categoriesSubheading: 'સેવાઓ જોવા અને ઓર્ડર આપવા માટે કેટેગરી પસંદ કરો.',
    heroBadge: 'ક્રિએટિવ ડિઝાઇન અને વિડિઓ સ્ટુડિયો',
    heroActionExplore: 'સેવાઓ જુઓ',
    heroActionTrack: 'ઓર્ડર હિસ્ટ્રી',
    heroActionDemo: 'ડેમો ગેલેરી',
    demoGalleryTitle: 'ડેમો ગેલેરી',
    demoGallerySubtitle:
      'અમારા સ્ટુડિયોની સોશિયલ પોસ્ટ્સ, આમંત્રણ કાર્ડ્સ, અને એડિટ કરેલા વિડિઓ ડેમો જુઓ.',
    filterAll: 'બધા',
    filterPhotos: 'ફોટા',
    filterVideos: 'વિડિઓ',
    noDemoMediaTitle: 'હજી કોઈ ડેમો ઉપલબ્ધ નથી',
    noDemoMediaDesc: 'સ્ટુડિયો દ્વારા અપલોડ કરાયેલ નવા ફોટા અને વિડિઓ અહીં લાઇવ દેખાશે.',
    historyHeading: 'ઓર્ડર હિસ્ટ્રી અને લાઇવ ટ્રેકિંગ',
    profileHeading: 'મારી પ્રોફાઇલ',
    profileSubheading: 'તમારી ગ્રાહક પ્રોફાઇલ, WhatsApp નંબર અને સ્ટુડિયો માલિક વિગતો.',
    customerSectionTitle: 'ગ્રાહક ખાતું',
    ownerSectionTitle: 'ઓફિશિયલ વેબસાઇટ માલિક',
    ownerVerifiedLabel: 'વેરિફાઇડ એડમિન',
    ownerRoleLabel: 'વેબસાઇટ માલિક / સુપર એડમિન',
    installAppLabel: 'મોબાઇલ એપ ઇન્સ્ટોલ કરો',
    signInGoogleLabel: 'Google વડે સાઇન ઇન કરો',
    myOrdersLabel: 'મારા ઓર્ડર્સ જુઓ',
    backToHomeLabel: 'હોમ પર પાછા જાઓ',
  },
  Hindi: {
    navHome: 'होम',
    navDemoGallery: 'डेमो गैलरी',
    navHistory: 'मेरे ऑर्डर',
    navCreateOrder: 'नया ऑर्डर',
    navMenu: 'मेनू',
    navProfile: 'प्रोफ़ाइल',
    drawerTitle: 'मेनू',
    drawerHome: 'होम',
    drawerAdminPanel: 'एडमिन पैनल',
    drawerChangeLanguage: 'भाषा बदलें',
    drawerHelpSupport: 'सहायता और सपोर्ट',
    drawerTerms: 'नियम एवं शर्तें',
    drawerLogOut: 'लॉग आउट',
    drawerGuestName: 'ग्राहक खाता',
    drawerGuestSub: 'प्रोफ़ाइल देखने या साइन इन करने के लिए टैप करें',
    logoutConfirmTitle: 'लॉग आउट करें?',
    logoutConfirmMessage:
      'क्या आप वाकई लॉग आउट करना और इस डिवाइस से सक्रिय ग्राहक सत्र साफ़ करना चाहते हैं?',
    logoutConfirmAction: 'हाँ, लॉग आउट करें',
    cancelLabel: 'रद्द करें',
    supportCta: 'सपोर्ट',
    categoriesHeading: 'अपनी सेवाएं चुनें',
    categoriesSubheading: 'पैकेज देखने और ऑर्डर करने के लिए श्रेणी चुनें।',
    heroBadge: 'क्रिएटिव डिज़ाइन और वीडियो स्टूडियो',
    heroActionExplore: 'सेवाएँ देखें',
    heroActionTrack: 'ऑर्डर हिस्ट्री',
    heroActionDemo: 'डेमो गैलरी',
    demoGalleryTitle: 'डेमो गैलरी',
    demoGallerySubtitle:
      'हमारे स्टूडियो के असली डिज़ाइन सैंपल, पोस्टर, आमंत्रण कार्ड और एडिट किए गए वीडियो देखें।',
    filterAll: 'सभी',
    filterPhotos: 'फ़ोटो',
    filterVideos: 'वीडियो',
    noDemoMediaTitle: 'अभी कोई डेमो उपलब्ध नहीं है',
    noDemoMediaDesc: 'स्टूडियो द्वारा अपलोड किए गए नए डिज़ाइन फ़ोटो और वीडियो यहाँ लाइव दिखाई देंगे।',
    historyHeading: 'ऑर्डर हिस्ट्री और लाइव ट्रैकिंग',
    profileHeading: 'मेरी प्रोफ़ाइल',
    profileSubheading: 'अपना ग्राहक खाता, सहेजा गया WhatsApp नंबर और स्टूडियो मालिक जानकारी देखें।',
    customerSectionTitle: 'ग्राहक खाता',
    ownerSectionTitle: 'आधिकारिक वेबसाइट मालिक',
    ownerVerifiedLabel: 'सत्यापित एडमिन',
    ownerRoleLabel: 'वेबसाइट मालिक / सुपर एडमिन',
    installAppLabel: 'मोबाइल ऐप इंस्टॉल करें',
    signInGoogleLabel: 'Google से साइन इन करें',
    myOrdersLabel: 'मेरे ऑर्डर देखें',
    backToHomeLabel: 'होम पर वापस जाएँ',
  },
};

export function normalizeUiLanguage(raw: unknown): UiLanguage {
  const val = String(raw || '').trim();
  if ((UI_LANGUAGES as readonly string[]).includes(val)) {
    return val as UiLanguage;
  }
  return 'English';
}

export function getUiTranslations(lang: UiLanguage): UiTranslationDictionary {
  return UI_TRANSLATIONS[normalizeUiLanguage(lang)];
}

export function loadSavedUiLanguage(): UiLanguage {
  if (typeof window === 'undefined') return 'English';
  try {
    return normalizeUiLanguage(window.localStorage.getItem(UI_LANGUAGE_STORAGE_KEY));
  } catch {
    return 'English';
  }
}

export function saveUiLanguage(lang: UiLanguage): UiLanguage {
  const safe = normalizeUiLanguage(lang);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, safe);
    } catch {
      // Ignore storage quota errors
    }
  }
  return safe;
}
