import React from 'react';
import { Github, Heart, ShieldAlert, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const Footer: React.FC = () => {
  const { t, i18n } = useTranslation();
  return (
    <footer className="bg-slate-950 text-slate-300 mt-auto border-t border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-28 lg:pb-10">
        {/* Main Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-8">
          {/* Brand Info */}
          <div className="md:col-span-5">
            <div className="flex items-center gap-3 mb-3.5">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 p-1.5 flex items-center justify-center shadow-sm">
                <img
                  src="/najda.svg"
                  alt={t('brand.logoAlt')}
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-white tracking-tight">
                  {i18n.resolvedLanguage === 'en' ? 'Najda' : 'نجدة'}
                </h3>
                <p className="text-xs text-slate-400">{t('footer.platform')}</p>
              </div>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-md">
              {t('footer.description')}
            </p>
          </div>

          {/* Development Team */}
          <div className="md:col-span-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3.5">
              {t('footer.developmentTeam')}
            </h4>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              <div>
                <p className="font-semibold text-slate-100">JOXSERVICE</p>
                <p className="text-xs text-slate-400">{t('footer.developer')}</p>
              </div>
            </div>
          </div>

          {/* Platform & Data */}
          <div className="md:col-span-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3.5">
              {t('footer.platformData')}
            </h4>
            <div className="space-y-2.5 text-xs">
              <div>
                <span className="text-slate-400 block">{t('footer.dataAvailability')}</span>
                <p className="text-slate-500">{t('footer.noData')}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Notice & Open Source Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
          <div className="bg-amber-950/30 border border-amber-700/30 rounded-2xl p-4 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-1">
                {t('footer.privacyNotice')}
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                {t('footer.privacyDescription')}
              </p>
            </div>
          </div>

          <div className="bg-emerald-950/25 border border-emerald-700/30 rounded-2xl p-4 flex items-center justify-between gap-4">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-300 mb-1">
                {t('footer.openSource')}
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                {t('footer.openSourceDescription')}
              </p>
            </div>
            <a
              href="https://github.com/JOXSERVICE/Najda"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors shrink-0"
            >
              <Github className="h-4 w-4" />
              <span>{t('footer.contribute')}</span>
            </a>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-slate-800/80 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              {t('footer.madeWith')} <Heart className="w-3.5 h-3.5 text-rose-500 fill-current" /> {t('footer.by')} JOXSERVICE
            </span>
            <span className="hidden sm:inline text-slate-600">•</span>
            <a
              href="mailto:aldalyabdh327@gmail.com"
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>aldalyabdh327@gmail.com</span>
            </a>
          </div>

          <p className="text-center text-slate-500">
            © 2026 {i18n.resolvedLanguage === 'en' ? 'Najda' : 'نجدة'} • {t('footer.builtForEgypt')}
          </p>

          <a
            href="https://github.com/JOXSERVICE/Najda"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
          >
            <Github className="w-4 h-4" />
            <span>{t('footer.github')}</span>
          </a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
