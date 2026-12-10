import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, MapPin } from 'lucide-react';
import CitizenNavbar from './CitizenNavbar';

const HAZARDS = [
  { type: 'flood', title: 'سيول وأمطار', icon: '🌧️', color: 'bg-sky-50 border-sky-200' },
  { type: 'building-collapse', title: 'انهيار عقار', icon: '🏚️', color: 'bg-amber-50 border-amber-200' },
  { type: 'fire', title: 'حريق', icon: '🔥', color: 'bg-rose-50 border-rose-200' },
  { type: 'gas-leak', title: 'تسرب غاز', icon: '💨', color: 'bg-violet-50 border-violet-200' },
  { type: 'electric', title: 'عمود أو سلك كهربا', icon: '⚡', color: 'bg-yellow-50 border-yellow-200' },
  { type: 'road-accident', title: 'حادث طريق', icon: '🚗', color: 'bg-indigo-50 border-indigo-200' },
];

const EMERGENCY_NUMBERS = [
  { number: '123', label: 'الإسعاف', color: 'text-emerald-700 bg-emerald-50' },
  { number: '122', label: 'الشرطة', color: 'text-blue-700 bg-blue-50' },
  { number: '180', label: 'المطافي', color: 'text-red-700 bg-red-50' },
  { number: '121', label: 'الكهرباء', color: 'text-amber-700 bg-amber-50' },
];

const CitizenDashboard: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50/80">
      <CitizenNavbar />
      <main className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        <header className="rounded-3xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-7">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">نجدة | بلّغ عن خطر</h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600">
            اختار نوع البلاغ وحدد مكانه على الخريطة.
          </p>
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
            نجدة منصة للإبلاغ المجتمعي، ولا ترسل أو توجّه خدمات الطوارئ الرسمية.
          </p>
        </header>

        <section aria-labelledby="hazard-types-heading">
          <h2 id="hazard-types-heading" className="mb-3 text-lg font-bold text-slate-900">
            اختار نوع البلاغ
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {HAZARDS.map((hazard) => (
              <button
                key={hazard.type}
                type="button"
                onClick={() => navigate(`/citizen/hazards?type=${hazard.type}`)}
                className={`min-h-32 rounded-2xl border p-4 text-right shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${hazard.color}`}
              >
                <span className="block text-3xl" aria-hidden="true">{hazard.icon}</span>
                <span className="mt-2 block font-bold text-slate-900">{hazard.title}</span>
                <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700">
                  بلّغ دلوقتي <ArrowLeft className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>

        <button
          type="button"
          onClick={() => navigate('/citizen/sos')}
          className="flex w-full items-center justify-between rounded-2xl bg-red-600 px-5 py-4 text-right font-bold text-white shadow-sm transition hover:bg-red-700"
        >
          <span className="flex items-center gap-2"><AlertTriangle className="h-5 w-5" /> طلب SOS</span>
          <ArrowLeft className="h-5 w-5" />
        </button>

        <section aria-labelledby="emergency-numbers-heading" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="emergency-numbers-heading" className="font-bold text-slate-900">أرقام الطوارئ في مصر</h2>
            <span className="text-xs text-slate-500">اضغط للاتصال</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {EMERGENCY_NUMBERS.map((item) => (
              <a
                key={item.number}
                href={`tel:${item.number}`}
                className={`rounded-xl px-2 py-2.5 text-center ${item.color}`}
              >
                <span className="block text-lg font-extrabold" dir="ltr">{item.number}</span>
                <span className="block text-[11px] font-medium">{item.label}</span>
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
          فتح خريطة المواطنين
          <ArrowLeft className="h-4 w-4" />
        </button>
      </main>
    </div>
  );
};

export default CitizenDashboard;
