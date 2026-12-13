import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, MapPin } from 'lucide-react';
import CitizenNavbar from './CitizenNavbar';
import { useTranslation } from 'react-i18next';
import NearbyWarningsBanner from './NearbyWarningsBanner';

const HAZARDS = [
  { type: 'flood', label: 'citizen.hazards.flood', icon: '🌧️', color: 'bg-sky-50 border-sky-200' },
  { type: 'building-collapse', label: 'citizen.hazards.collapse', icon: '🏚️', color: 'bg-amber-50 border-amber-200' },
  { type: 'fire', label: 'citizen.hazards.fire', icon: '🔥', color: 'bg-rose-50 border-rose-200' },
  { type: 'gas-leak', label: 'citizen.hazards.gas', icon: '💨', color: 'bg-violet-50 border-violet-200' },
  { type: 'electric', label: 'citizen.hazards.electric', icon: '⚡', color: 'bg-yellow-50 border-yellow-200' },
  { type: 'road-accident', label: 'citizen.hazards.roadAccident', icon: '🚗', color: 'bg-indigo-50 border-indigo-200' },
];

const EMERGENCY_NUMBERS = [
  { number: '123', key: 'citizen.sos.ambulance', color: 'text-emerald-700 bg-emerald-50' },
  { number: '122', key: 'citizen.sos.police', color: 'text-blue-700 bg-blue-50' },
  { number: '180', key: 'citizen.sos.civilProtection', color: 'text-red-700 bg-red-50' },
  { number: '121', key: 'citizen.home.electricity', color: 'text-amber-700 bg-amber-50' },
];

const CitizenDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-slate-50/80">
      <CitizenNavbar />
      <main className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        <header className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-7">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{t('citizen.home.title')}</h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600">
            {t('citizen.home.subtitle')}
          </p>
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
            {t('citizen.home.communityNotice')}
          </p>
        </header>

        <NearbyWarningsBanner />

        <section aria-labelledby="hazard-types-heading">
          <h2 id="hazard-types-heading" className="mb-3 text-lg font-bold text-slate-900">
            {t('citizen.home.hazardPrompt')}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {HAZARDS.map((hazard) => (
              <article
                key={hazard.type}
                className={`rounded-2xl border p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${hazard.color}`}
              >
                <button
                  type="button"
                  onClick={() => navigate(`/citizen/hazards?type=${hazard.type}`)}
                  className="min-h-32 w-full text-start"
                >
                  <span className="block text-3xl" aria-hidden="true">{hazard.icon}</span>
                  <span className="mt-2 block font-bold text-slate-900">{t(hazard.label)}</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700">
                    {t('citizen.home.reportNow')} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </span>
                </button>
                {hazard.type === 'gas-leak' && (
                  <Link
                    to="/citizen/gas-safety"
                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-indigo-800 underline underline-offset-2"
                  >
                    {t('citizen.gasSafety.cardLink')}
                    <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                  </Link>
                )}
              </article>
            ))}
          </div>
        </section>

        <button
          type="button"
          onClick={() => navigate('/citizen/sos')}
          className="flex w-full items-center justify-between rounded-2xl bg-red-600 px-5 py-4 text-start font-bold text-white shadow-sm transition hover:bg-red-700"
        >
          <span className="flex items-center gap-2"><AlertTriangle className="h-5 w-5" /> {t('citizen.home.emergencySos')}</span>
          <ArrowRight className="h-5 w-5 rtl:rotate-180" />
        </button>

        <section aria-labelledby="emergency-numbers-heading" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="emergency-numbers-heading" className="font-bold text-slate-900">{t('citizen.home.emergencyNumbers')}</h2>
            <span className="text-xs text-slate-500">{t('citizen.home.tapToCall')}</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {EMERGENCY_NUMBERS.map((item) => (
              <a
                key={item.number}
                href={`tel:${item.number}`}
                className={`rounded-xl px-2 py-2.5 text-center ${item.color}`}
              >
                <span className="block text-lg font-extrabold" dir="ltr">{item.number}</span>
                <span className="block text-[11px] font-medium">{t(item.key)}</span>
              </a>
            ))}
          </div>
        </section>

        <button
          type="button"
          onClick={() => navigate('/citizen/map')}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
        >
          <MapPin className="h-4 w-4 text-indigo-600" />
          {t('citizen.home.openMap')}
          <ArrowRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      </main>
    </div>
  );
};

export default CitizenDashboard;
