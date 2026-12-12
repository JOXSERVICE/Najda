import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ar from './locales/ar.json';
import en from './locales/en.json';

const getInitialLanguage = (): 'ar' | 'en' => {
  try {
    return localStorage.getItem('najda-language') === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
};

const applyDocumentLanguage = (language: string) => {
  const selectedLanguage = language === 'en' ? 'en' : 'ar';
  document.documentElement.lang = selectedLanguage;
  document.documentElement.dir = selectedLanguage === 'ar' ? 'rtl' : 'ltr';
  document.title = selectedLanguage === 'ar' ? 'نجدة | الاستجابة للطوارئ' : 'Najda | Emergency Response';
  try {
    localStorage.setItem('najda-language', selectedLanguage);
  } catch {
    console.warn('Could not persist the selected language in local storage.');
  }
};

void i18n
  .use(initReactI18next)
  .init({
    resources: {
      ar: { translation: ar },
      en: { translation: en }
    },
    lng: getInitialLanguage(),
    fallbackLng: 'en',
    supportedLngs: ['ar', 'en'],
    interpolation: { escapeValue: false },
    returnNull: false
  });

i18n.on('languageChanged', applyDocumentLanguage);
applyDocumentLanguage(i18n.resolvedLanguage || getInitialLanguage());

export default i18n;
