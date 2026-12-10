import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, RefreshCw, XCircle } from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import MainLayout from './MainLayout';
import LocationPreview from './LocationPreview';

type HazardStatus = 'pending' | 'verified' | 'rejected' | 'resolved';
type HazardType = 'flood' | 'building-collapse' | 'fire' | 'gas-leak' | 'electric' | 'road-accident';

interface Hazard {
  id: string;
  type: HazardType;
  status: HazardStatus;
  location: { lat: number; lng: number };
  address: string;
  landmark: string;
  water_entered_home: boolean | null;
  note: string;
  photo: string | null;
  created_at: string;
  expired: boolean;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

const HAZARD_LABELS: Record<HazardType, string> = {
  flood: 'سيول وأمطار',
  'building-collapse': 'انهيار عقار',
  fire: 'حريق',
  'gas-leak': 'تسرب غاز',
  electric: 'عمود أو سلك كهربا',
  'road-accident': 'حادث طريق',
};

const AdminHazardsPage: React.FC = () => {
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchHazards = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${API_BASE_URL}/api/admin/hazards`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.data.success) setHazards(response.data.data);
    } catch (error) {
      console.error('Admin hazards fetch error:', error);
      toast.error('تعذر تحميل بلاغات المخاطر');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHazards();
  }, [fetchHazards]);

  const updateStatus = async (hazard: Hazard, status: Exclude<HazardStatus, 'pending'>) => {
    try {
      await axios.patch(`${API_BASE_URL}/api/admin/hazards/${hazard.id}`, { status }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      toast.success(status === 'verified' ? 'تم اعتماد البلاغ' : status === 'rejected' ? 'تم رفض البلاغ' : 'تم حل البلاغ');
      await fetchHazards();
    } catch (error) {
      console.error('Hazard status update error:', error);
      toast.error(axios.isAxiosError(error) ? error.response?.data?.message || 'تعذر تحديث البلاغ' : 'تعذر تحديث البلاغ');
    }
  };

  return (
    <MainLayout>
      <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center justify-between gap-3 mb-6">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">مراجعة بلاغات المخاطر</h1>
              <p className="text-sm text-slate-500">اعتماد البلاغات أو رفضها، ثم تحديد البلاغات المعتمدة كمحلولة.</p>
            </div>
            <button onClick={fetchHazards} disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              تحديث
            </button>
          </div>
          {hazards.length === 0 ? (
            <div className="rounded-2xl bg-white p-8 text-center text-slate-500 shadow-sm">لا توجد بلاغات.</div>
          ) : (
            <div className="space-y-4">
              {hazards.map((hazard) => (
                <article key={hazard.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2 items-center">
                        <h2 className="font-bold text-slate-900">{HAZARD_LABELS[hazard.type]}</h2>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{hazard.status}</span>
                        {hazard.expired && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs text-amber-800">انتهت صلاحية البلاغ</span>}
                      </div>
                      <p className="text-sm text-slate-600">{hazard.address} · {hazard.landmark}</p>
                      {hazard.type === 'flood' && (
                        <p className="text-sm text-slate-600">
                          المية دخلت البيت؟ {hazard.water_entered_home ? 'أيوه' : 'لأ'}
                        </p>
                      )}
                      <p className="text-sm text-slate-600">{hazard.note || 'بدون ملاحظة'}</p>
                      <p className="text-xs text-slate-500">{new Date(hazard.created_at).toLocaleString('ar-EG')}</p>
                      {hazard.photo && <img src={hazard.photo} alt="صورة مرفقة بالبلاغ" className="max-h-64 rounded-xl border border-slate-200 object-contain" />}
                    </div>
                    <LocationPreview
                      location={{ ...hazard.location, address: hazard.address, landmark: hazard.landmark }}
                      className="w-full sm:max-w-56"
                    />
                    <div className="flex flex-wrap gap-2 shrink-0">
                      {hazard.status === 'pending' && (
                        <>
                          <button onClick={() => updateStatus(hazard, 'verified')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white"><CheckCircle className="h-4 w-4" /> اعتماد</button>
                          <button onClick={() => updateStatus(hazard, 'rejected')} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white"><XCircle className="h-4 w-4" /> رفض</button>
                        </>
                      )}
                      {hazard.status === 'verified' && (
                        <button onClick={() => updateStatus(hazard, 'resolved')} className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white">تحديد كمحلول</button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </MainLayout>
  );
};

export default AdminHazardsPage;
