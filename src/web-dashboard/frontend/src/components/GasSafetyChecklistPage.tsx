import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, ClipboardList } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import CitizenNavbar from './CitizenNavbar';
import GasEmergencyPanel from './GasEmergencyPanel';

const QUESTION_KEYS = [
  'heaterClosedBathroom',
  'unlicensedConnectionWork',
  'oldOrCrackedHose',
  'gasSmell',
  'kitchenNoVentilation',
  'symptomsWhenHeaterRuns',
  'noRegularInspection',
] as const;

const GasSafetyChecklistPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [answers, setAnswers] = useState<(boolean | null)[]>(QUESTION_KEYS.map(() => null));
  const [showResult, setShowResult] = useState(false);
  const isArabic = i18n.resolvedLanguage !== 'en';
  const answeredCount = answers.filter((answer) => answer !== null).length;
  const gasSmellReported = answers[3] === true;
  const positiveAnswers = QUESTION_KEYS.filter((_, index) => answers[index] === true);

  const answerQuestion = (index: number, answer: boolean) => {
    setAnswers((current) => current.map((value, currentIndex) => (
      currentIndex === index ? answer : value
    )));
    setShowResult(false);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <CitizenNavbar />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-8">
        <GasEmergencyPanel />

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <header className="mb-5">
            <p className="text-sm font-bold text-indigo-700">{t('citizen.gasSafety.eyebrow')}</p>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-950 sm:text-3xl">
              {t('citizen.gasSafety.title')}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{t('citizen.gasSafety.description')}</p>
            <p className="mt-3 text-xs font-semibold text-slate-500" aria-live="polite">
              {t('citizen.gasSafety.progress', { answered: answeredCount, total: QUESTION_KEYS.length })}
            </p>
          </header>

          <div className="space-y-3">
            {QUESTION_KEYS.map((questionKey, index) => (
              <fieldset key={questionKey} className="rounded-2xl border border-slate-200 p-4">
                <legend className="max-w-full px-1 text-sm font-bold leading-6 text-slate-800">
                  <span className="me-2 text-indigo-700">{index + 1}.</span>
                  {t(`citizen.gasSafety.questions.${questionKey}`)}
                </legend>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[true, false].map((answer) => (
                    <button
                      key={String(answer)}
                      type="button"
                      aria-pressed={answers[index] === answer}
                      onClick={() => answerQuestion(index, answer)}
                      className={`rounded-xl border px-4 py-2.5 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                        answers[index] === answer
                          ? answer
                            ? 'border-amber-500 bg-amber-50 text-amber-900'
                            : 'border-indigo-600 bg-indigo-50 text-indigo-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {answer ? t('citizen.gasSafety.yes') : t('citizen.gasSafety.no')}
                    </button>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>

          <button
            type="button"
            disabled={answeredCount !== QUESTION_KEYS.length}
            onClick={() => setShowResult(true)}
            className="mt-5 w-full rounded-xl bg-indigo-700 px-5 py-3 font-bold text-white transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {t('citizen.gasSafety.showResult')}
          </button>

          {showResult && (
            <section
              className={`mt-5 rounded-2xl border p-4 sm:p-5 ${
                gasSmellReported
                  ? 'border-red-300 bg-red-50'
                  : positiveAnswers.length > 0
                    ? 'border-amber-300 bg-amber-50'
                    : 'border-indigo-200 bg-indigo-50'
              }`}
              role="status"
              aria-live="polite"
            >
              <div className="flex items-start gap-3">
                <ClipboardList
                  className={`mt-0.5 h-5 w-5 shrink-0 ${gasSmellReported ? 'text-red-700' : 'text-indigo-700'}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h3 className="font-extrabold text-slate-950">{t('citizen.gasSafety.resultTitle')}</h3>
                  {positiveAnswers.length > 0 ? (
                    <>
                      <p className="mt-2 text-sm leading-6 text-slate-800">
                        {t(gasSmellReported
                          ? 'citizen.gasSafety.resultGasSmell'
                          : 'citizen.gasSafety.resultFindings')}
                      </p>
                      <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-slate-800">
                        {positiveAnswers.map((questionKey) => (
                          <li key={questionKey}>{t(`citizen.gasSafety.questions.${questionKey}`)}</li>
                        ))}
                      </ul>
                      {!gasSmellReported && (
                        <p className="mt-3 text-sm font-semibold leading-6 text-slate-800">
                          {t('citizen.gasSafety.inspectionAction')}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-2 text-sm leading-6 text-slate-800">
                      {t('citizen.gasSafety.resultNoFindings')}
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}
        </section>

        <footer className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-600">
          <h2 className="font-bold text-slate-800">{t('citizen.gasSafety.sourcesTitle')}</h2>
          <ul className="mt-2 list-inside list-disc space-y-1">
            <li>
              <a className="font-semibold text-indigo-700 underline" href="https://www.natgas.com.eg" target="_blank" rel="noreferrer">
                {t('citizen.gasSafety.natgasSource')}
              </a>
            </li>
            <li>
              <a className="font-semibold text-indigo-700 underline" href="https://egyptgas.com.eg" target="_blank" rel="noreferrer">
                {t('citizen.gasSafety.egyptGasSource')}
              </a>
            </li>
          </ul>
        </footer>

        <Link
          to="/citizen"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          {isArabic ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : <ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          {t('citizen.gasSafety.backHome')}
        </Link>
      </main>
    </div>
  );
};

export default GasSafetyChecklistPage;
