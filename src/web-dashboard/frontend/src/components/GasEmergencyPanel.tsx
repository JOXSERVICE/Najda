import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type GasCompany = 'townGas' | 'natgas' | 'other';

interface ContactNumber {
  number: string;
  labelKey: string;
}

const STORAGE_KEY = 'najda-gas-company';
const GAS_COMPANIES: GasCompany[] = ['townGas', 'natgas', 'other'];

const CONTACT_NUMBERS: Record<GasCompany, ContactNumber[]> = {
  townGas: [
    { number: '129', labelKey: 'citizen.gasCompany.emergency' },
    { number: '19129', labelKey: 'citizen.gasCompany.customerService' },
  ],
  natgas: [
    { number: '19990', labelKey: 'citizen.gasCompany.emergency' },
    { number: '19390', labelKey: 'citizen.gasCompany.hotline' },
  ],
  other: [
    { number: '123', labelKey: 'citizen.gasCompany.ambulanceIfUnwell' },
    { number: '16528', labelKey: 'citizen.gasCompany.unifiedComplaints' },
  ],
};

const isGasCompany = (value: string | null): value is GasCompany =>
  value !== null && GAS_COMPANIES.includes(value as GasCompany);

const getSavedCompany = (): GasCompany => {
  try {
    const savedCompany = localStorage.getItem(STORAGE_KEY);
    return isGasCompany(savedCompany) ? savedCompany : 'other';
  } catch (error) {
    console.warn('Could not read the saved gas company from local storage:', error);
    return 'other';
  }
};

const GasEmergencyPanel: React.FC = () => {
  const { t } = useTranslation();
  const [company, setCompany] = useState<GasCompany>(getSavedCompany);

  const handleCompanyChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const nextCompany = event.target.value;
    if (!isGasCompany(nextCompany)) return;

    setCompany(nextCompany);
    try {
      localStorage.setItem(STORAGE_KEY, nextCompany);
    } catch (error) {
      console.warn('Could not save the selected gas company to local storage:', error);
    }
  };

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 sm:p-5" aria-labelledby="gas-emergency-heading">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="gas-emergency-heading" className="text-base font-extrabold text-red-950 sm:text-lg">
              {t('citizen.gasCompany.safetyTitle')}
            </h2>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-sm leading-6 text-red-900">
              <li>{t('citizen.gasCompany.leave')}</li>
              <li>{t('citizen.gasCompany.openIfPossible')}</li>
              <li>{t('citizen.gasCompany.noIgnitionSourcesInside')}</li>
              <li>{t('citizen.gasCompany.callFromOutside')}</li>
            </ol>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <label className="block text-sm font-bold text-slate-800">
          {t('citizen.gasCompany.title')}
          <select
            value={company}
            onChange={handleCompanyChange}
            className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            {GAS_COMPANIES.map((option) => (
              <option key={option} value={option}>{t(`citizen.gasCompany.options.${option}`)}</option>
            ))}
          </select>
        </label>

        {company === 'other' && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold leading-6 text-amber-950">
            {t('citizen.gasCompany.unknownGuidance')}
          </p>
        )}

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {CONTACT_NUMBERS[company].map(({ number, labelKey }) => (
            <a
              key={number}
              href={`tel:${number}`}
              className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 font-semibold text-indigo-900 transition hover:bg-indigo-100"
            >
              <span className="text-sm">{t(labelKey)}</span>
              <span dir="ltr" className="shrink-0 text-lg font-extrabold">{number}</span>
            </a>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-600">{t('citizen.gasCompany.regionNote')}</p>
      </section>
    </div>
  );
};

export default GasEmergencyPanel;
