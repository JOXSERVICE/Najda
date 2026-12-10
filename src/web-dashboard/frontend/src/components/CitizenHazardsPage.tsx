import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapPin, Upload, Waves, Zap } from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import CitizenNavbar from './CitizenNavbar';

type HazardType = 'flood' | 'electric';

interface Hazard {
  id: string;
  type: HazardType;
  status: string;
  created_at: string;
  location: { lat: number; lng: number };
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

const isEgyptLocation = (lat: number, lng: number) => (
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= 22 &&
  lat <= 32.2 &&
  lng >= 24.5 &&
  lng <= 36.9
);

const CitizenHazardsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get('type') === 'electric' ? 'electric' : 'flood';
  const [type, setType] = useState<HazardType>(initialType);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState('');
  const [loading, setLoading] = useState(false);
  const [hazards, setHazards] = useState<Hazard[]>([]);

  const fetchHazards = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/api/hazards`);
      if (response.data.success) setHazards(response.data.data);
    } catch (error) {
      console.error('Hazard list fetch error:', error);
      toast.error('تعذر تحميل البلاغات المؤكدة');
    }
  };

  useEffect(() => {
    fetchHazards();
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (isEgyptLocation(coords.latitude, coords.longitude)) {
          setLat(coords.latitude.toFixed(6));
          setLng(coords.longitude.toFixed(6));
        }
      },
      (error) => console.warn('Hazard location permission unavailable:', error.message)
    );
  }, []);

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      setPhoto(null);
      setPhotoName('');
      return;
    }
    if (!file.type.startsWith('image/') || file.size > 1_500_000) {
      toast.error('اختر صورة لا يتجاوز حجمها 1.5 ميجابايت');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhoto(reader.result);
        setPhotoName(file.name);
      }
    };
    reader.onerror = () => toast.error('تعذر قراءة الصورة');
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!isEgyptLocation(latitude, longitude)) {
      toast.error('أدخل إحداثيات موقع داخل مصر');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_BASE_URL}/api/hazards`, {
        type,
        location: { lat: latitude, lng: longitude },
        note,
        photo
      });
      if (!response.data.success) throw new Error(response.data.message || 'تعذر إرسال البلاغ');
      toast.success('تم إرسال البلاغ للمراجعة');
      setNote('');
      setPhoto(null);
      setPhotoName('');
      await fetchHazards();
    } catch (error) {
      console.error('Hazard report submission error:', error);
      toast.error(axios.isAxiosError(error) ? error.response?.data?.message || 'تعذر إرسال البلاغ' : 'تعذر إرسال البلاغ');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <CitizenNavbar />
      <main className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-7">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600">
              {type === 'flood' ? <Waves className="h-6 w-6" /> : <Zap className="h-6 w-6" />}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">الإبلاغ عن خطر</h1>
              <p className="text-sm text-slate-500">البلاغات لا تظهر للعامة إلا بعد التحقق منها</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-5">
            <button type="button" onClick={() => setType('flood')} className={`rounded-xl border p-3 font-semibold ${type === 'flood' ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>
              سيول / تجمع مياه
            </button>
            <button type="button" onClick={() => setType('electric')} className={`rounded-xl border p-3 font-semibold ${type === 'electric' ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>
              عمود / سلك كهرباء
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-sm font-medium text-slate-700">
                خط العرض داخل مصر
                <input required type="number" step="any" min="22" max="32.2" value={lat} onChange={(event) => setLat(event.target.value)} placeholder="مثال: 30.0444" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                خط الطول داخل مصر
                <input required type="number" step="any" min="24.5" max="36.9" value={lng} onChange={(event) => setLng(event.target.value)} placeholder="مثال: 31.2357" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <MapPin className="h-4 w-4" />
              <span>يمكن استخدام الموقع الحالي أو إدخال الإحداثيات يدويًا.</span>
            </div>

            <label className="block text-sm font-medium text-slate-700">
              ملاحظة قصيرة (اختياري)
              <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} rows={3} placeholder="صف الخطر باختصار" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 resize-y" />
            </label>
            <label className="flex items-center gap-2 w-fit cursor-pointer rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <Upload className="h-4 w-4" />
              <span>{photoName || 'إضافة صورة اختيارية'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} className="sr-only" />
            </label>
            <p className="text-xs text-slate-500">صور JPG أو PNG أو WebP حتى 1.5 ميجابايت.</p>
            <button disabled={loading} type="submit" className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold py-3 transition-colors">
              {loading ? 'جارٍ الإرسال...' : 'إرسال البلاغ'}
            </button>
          </form>
        </section>

        <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-7">
          <h2 className="text-lg font-bold text-slate-900 mb-1">المخاطر المؤكدة</h2>
          <p className="text-xs text-slate-500 mb-4">تظهر هنا وعلى خريطة المواطنين بعد اعتمادها، وتختفي عند الحل أو انتهاء المدة.</p>
          {hazards.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">لا توجد بلاغات مؤكدة حاليًا.</p>
          ) : (
            <ul className="space-y-2">
              {hazards.map((hazard) => (
                <li key={hazard.id} className="flex justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                  <span className="font-semibold text-slate-800">{hazard.type === 'flood' ? 'سيول / تجمع مياه' : 'عمود / سلك كهرباء'}</span>
                  <span className="text-slate-500">{hazard.location.lat.toFixed(2)}, {hazard.location.lng.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
};

export default CitizenHazardsPage;
