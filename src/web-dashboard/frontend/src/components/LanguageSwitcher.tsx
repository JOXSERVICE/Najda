import React from 'react';
import { useTranslation } from 'react-i18next';

interface LanguageSwitcherProps {
  className?: string;
}

const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ className = '' }) => {
  const { i18n, t } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';

  return (
    <button
      type="button"
      onClick={() => { void i18n.changeLanguage(language === 'ar' ? 'en' : 'ar'); }}
      aria-label={language === 'ar' ? t('language.switchToEnglish') : t('language.switchToArabic')}
      title={language === 'ar' ? t('language.switchToEnglish') : t('language.switchToArabic')}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${className}`}
    >
      عربي / English
    </button>
  );
};

export default LanguageSwitcher;
