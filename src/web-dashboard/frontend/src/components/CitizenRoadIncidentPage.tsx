import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, CheckCircle, Clock, MapPin } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import CitizenNavbar from './CitizenNavbar';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

interface RoadIncident {
  incident_id: string;
  road_name: string;
  location_name: string;
  readable_address?: { display?: string };
  condition: string;
  severity: string;
  description: string;
  status: string;
  reporter_count: number;
  citizen_message_ar: string;
  citizen_status_ar: string;
  is_confirmed: boolean;
  createdAt?: string;
  updatedAt?: string;
}

const CitizenRoadIncidentPage: React.FC = () => {
  const { incidentId } = useParams<{ incidentId: string }>();
  const navigate = useNavigate();
  const [incident, setIncident] = useState<RoadIncident | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const ar = (localStorage.getItem('najda-language') || 'ar') !== 'en';

  useEffect(() => {
    if (!incidentId) {
      setError(ar ? 'معرّف البلاغ غير صالح.' : 'Invalid incident identifier.');
      setLoading(false);
      return;
    }
    let active = true;
    axios.get(`${API_BASE_URL}/api/public/road-reports/${encodeURIComponent(incidentId)}/incident`)
      .then((response) => {
        if (active && response.data?.success) setIncident(response.data.data as RoadIncident);
        else if (active) setError(ar ? 'لم نعثر على البلاغ.' : 'Incident not found.');
      })
      .catch(() => {
        if (active) setError(ar ? 'تعذر تحميل تفاصيل البلاغ.' : 'Could not load incident details.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [incidentId, ar]);

  const address = incident?.readable_address?.display || incident?.location_name;
  const resolved = incident?.status === 'resolved';

  return (
    <div className="min-h-screen bg-slate-50 pb-20" dir={ar ? 'rtl' : 'ltr'}>
      <CitizenNavbar />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <button
          type="button"
          onClick={() => navigate('/citizen/route-watch')}
          className="mb-5 inline-flex items-center gap-2 font-semibold text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {ar ? 'العودة إلى نجدة للطرق' : 'Back to Najda Routes'}
        </button>

        {loading ? (
          <p className="rounded-2xl bg-white p-6 text-slate-600">{ar ? 'جارٍ تحميل البلاغ...' : 'Loading incident...'}</p>
        ) : error ? (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">{error}</p>
        ) : incident && (
          <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-800">
                  <CheckCircle className="h-4 w-4" />
                  {resolved
                    ? (ar ? 'تم حل البلاغ' : 'Incident resolved')
                    : (ar ? incident.citizen_status_ar : incident.is_confirmed ? 'Staff confirmed' : 'Unconfirmed')}
                </p>
                <h1 className="text-2xl font-extrabold text-slate-900">
                  {incident.road_name || incident.location_name || (ar ? 'بلاغ طريق' : 'Road report')}
                </h1>
              </div>
            </div>

            {address && (
              <p className="mt-4 flex items-center gap-2 text-sm text-slate-600">
                <MapPin className="h-4 w-4 shrink-0" />
                {address}
              </p>
            )}
            <p className="mt-4 rounded-2xl bg-indigo-50 p-4 font-semibold text-indigo-950">
              {ar ? incident.citizen_message_ar : `${incident.reporter_count} people reported a problem here.`}
            </p>
            <p className="mt-4 leading-7 text-slate-700">{incident.description}</p>
            {incident.updatedAt && (
              <p className="mt-5 flex items-center gap-2 text-xs text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                {ar ? 'آخر تحديث:' : 'Last updated:'}{' '}
                {new Date(incident.updatedAt).toLocaleString(ar ? 'ar-EG' : 'en-EG')}
              </p>
            )}
          </article>
        )}
      </main>
    </div>
  );
};

export default CitizenRoadIncidentPage;
