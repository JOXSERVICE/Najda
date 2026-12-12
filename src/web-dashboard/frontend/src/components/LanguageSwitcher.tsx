import React from 'react';
import { useTranslation } from 'react-i18next';

interface LanguageSwitcherProps {
  className?: string;
}

const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ className = '' }) => {
  const { i18n, t } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';

  return (
    <div
      role="group"
      aria-label={language === 'ar' ? t('language.switchToEnglish') : t('language.switchToArabic')}
      className={`inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold ${className}`}
    >
      <button
        type="button"
        onClick={() => { if (language !== 'ar') void i18n.changeLanguage('ar'); }}
        aria-pressed={language === 'ar'}
        aria-label={t('language.arabic')}
        className={`rounded-md px-1.5 py-1 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${
          language === 'ar' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
        }`}
      >
        AR
      </button>
      <span aria-hidden="true" className="text-slate-300">|</span>
      <button
        type="button"
        onClick={() => { if (language !== 'en') void i18n.changeLanguage('en'); }}
        aria-pressed={language === 'en'}
        aria-label={t('language.english')}
        className={`rounded-md px-1.5 py-1 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${
          language === 'en' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
        }`}
      >
        EN
      </button>
    </div>
  );
};

export default LanguageSwitcher;
