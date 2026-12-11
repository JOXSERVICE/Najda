import React, { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Building2, ShieldCheck } from 'lucide-react';
import CitizenNavbar from './CitizenNavbar';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

const RoadAuthorityPortalPage: React.FC = () => {
  const [language] = useState<'ar' | 'en'>((localStorage.getItem('najda-language') as 'ar' | 'en') || 'ar');
  const ar = language === 'ar';
  const [form, setForm] = useState({
    name: '',
    organization_type: 'road_authority',
    registration_number: '',
    website: '',
    contact_email: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = localStorage.getItem('citizen_token');
    if (!token) {
      toast.error(ar ? 'يجب تسجيل الدخول أولًا.' : 'Sign in first.');
      window.location.href = '/citizen/login';
      return;
    }
    setSubmitting(true);
    try {
      const response = await axios.post(
        `${API_BASE_URL}/api/public/road-authorities/register`,
        form,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setResult(response.data?.data || null);
      toast.success(ar ? 'تم إرسال طلب الاعتماد للمراجعة.' : 'Verification request submitted.');
    } catch (error: any) {
      toast.error(error.response?.data?.message || (ar ? 'تعذر إرسال الطلب.' : 'Failed to submit request.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24" dir={ar ? 'rtl' : 'ltr'}>
      <CitizenNavbar />
      <main className="max-w-3xl mx-auto px-4 py-6">
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-indigo-50 p-3"><Building2 className="h-6 w-6 text-indigo-700" /></div>
            <div>
              <h1 className="text-2xl font-bold">{ar ? 'بوابة جهات الطرق المعتمدة' : 'Verified Road Authority Portal'}</h1>
              <p className="text-sm text-slate-600">{ar ? 'تسجيل المؤسسة لا يمنح صلاحية نشر تحديثات رسمية حتى تحقق المراجعة.' : 'Registration does not grant publishing rights until administrator verification.'}</p>
            </div>
          </div>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-bold mb-2">{ar ? 'اسم المؤسسة' : 'Organization name'} *</label>
              <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="w-full border rounded-xl px-3 py-3" />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2">{ar ? 'نوع المؤسسة' : 'Organization type'} *</label>
              <select value={form.organization_type} onChange={e => setForm({ ...form, organization_type: e.target.value })} className="w-full border rounded-xl px-3 py-3">
                <option value="road_authority">{ar ? 'جهة طرق' : 'Road authority'}</option>
                <option value="traffic_authority">{ar ? 'جهة مرور' : 'Traffic authority'}</option>
                <option value="emergency_agency">{ar ? 'جهة طوارئ' : 'Emergency agency'}</option>
                <option value="maintenance_organization">{ar ? 'منظمة صيانة' : 'Maintenance organization'}</option>
              </select>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold mb-2">{ar ? 'رقم التسجيل' : 'Registration number'}</label>
                <input value={form.registration_number} onChange={e => setForm({ ...form, registration_number: e.target.value })} className="w-full border rounded-xl px-3 py-3" />
              </div>
              <div>
                <label className="block text-sm font-bold mb-2">{ar ? 'الموقع الرسمي' : 'Official website'}</label>
                <input type="url" value={form.website} onChange={e => setForm({ ...form, website: e.target.value })} className="w-full border rounded-xl px-3 py-3" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold mb-2">{ar ? 'البريد الرسمي' : 'Official email'}</label>
              <input type="email" value={form.contact_email} onChange={e => setForm({ ...form, contact_email: e.target.value })} className="w-full border rounded-xl px-3 py-3" />
            </div>
            <button disabled={submitting || !form.name.trim()} className="w-full bg-indigo-600 disabled:bg-slate-300 text-white rounded-xl px-4 py-3 font-bold">
              {submitting ? (ar ? 'جارٍ التسجيل...' : 'Submitting...') : (ar ? 'تسجيل طلب الاعتماد' : 'Submit verification request')}
            </button>
          </form>

          {result && (
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-center gap-2 font-bold text-amber-900"><ShieldCheck className="h-5 w-5" />{ar ? 'تم إرسال الطلب' : 'Request submitted'}</div>
              <p className="mt-2 text-sm text-amber-900">{ar ? 'حالة الاعتماد:' : 'Verification status:'} <b>{result.verification_status}</b></p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default RoadAuthorityPortalPage;
