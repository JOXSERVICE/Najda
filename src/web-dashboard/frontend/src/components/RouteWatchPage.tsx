import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { AlertTriangle, MapPin, Navigation, Clock, TrendingUp, Globe2 } from 'lucide-react';
import CitizenNavbar from './CitizenNavbar';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
const GOVERNORATES = [
  ['Alexandria','الإسكندرية'],['Aswan','أسوان'],['Asyut','أسيوط'],['Beheira','البحيرة'],
  ['Beni Suef','بني سويف'],['Cairo','القاهرة'],['Dakahlia','الدقهلية'],['Damietta','دمياط'],
  ['Faiyum','الفيوم'],['Gharbia','الغربية'],['Giza','الجيزة'],['Ismailia','الإسماعيلية'],
  ['Kafr El Sheikh','كفر الشيخ'],['Luxor','الأقصر'],['Matrouh','مطروح'],['Minya','المنيا'],
  ['Monufia','المنوفية'],['New Valley','الوادي الجديد'],['North Sinai','شمال سيناء'],
  ['Port Said','بور سعيد'],['Qalyubia','القليوبية'],['Qena','قنا'],['Red Sea','البحر الأحمر'],
  ['Sharqia','الشرقية'],['Sohag','سوهاج'],['South Sinai','جنوب سيناء'],['Suez','السويس']
];
const CONDITIONS = ['blocked','flooded','damaged','landslide','hazardous','accident','debris','electric','other'];

const copy = {
  ar: { title:'نجدة للطرق', subtitle:'مراقبة أحوال الطرق في مصر', community:'بيانات المجتمع', national:'حالة شبكة الطرق الوطنية',
    total:'إجمالي البلاغات', active:'المشكلات النشطة', governors:'المحافظات المتأثرة', resolved:'تم حلها',
    contributors:'المساهمون', pending:'بانتظار المراجعة', noReports:'لا توجد بيانات حالية مؤكدة بعد',
    report:'بلاغ عن مشكلة طريق', find:'تخطيط المسار والتحقق منه', map:'عرض خريطة الطرق', view:'العرض',
    statistics:'الإحصائيات', reports:'البلاغات', governorate:'المحافظة', allGov:'كل المحافظات',
    condition:'الحالة', all:'كل الحالات', verified:'مؤكد', waiting:'بانتظار المراجعة',
    empty:'لا توجد بلاغات مؤكدة تطابق هذه المرشحات.', updated:'آخر تحديث', blocked:'مغلق', flooded:'غمر',
    damaged:'تضرر', landslide:'انهيار', hazardous:'خطير', accident:'حادث', debris:'عائق', electric:'كهربائي', other:'أخرى' },
  en: { title:'Najda Routes', subtitle:'Egypt road-condition monitoring', community:'Community data', national:'National Road Network Status',
    total:'Total Reports', active:'Active Issues', governors:'Governorates Affected', resolved:'Resolved',
    contributors:'Contributors', pending:'Pending Review', noReports:'No confirmed road data yet',
    report:'Report Road Issue', find:'Plan and check a route', map:'View Route Map', view:'View',
    statistics:'Statistics', reports:'Reports', governorate:'Governorate', allGov:'All Governorates',
    condition:'Condition', all:'All Conditions', verified:'Verified', waiting:'Pending review',
    empty:'No verified reports match these filters.', updated:'Latest update', blocked:'Blocked', flooded:'Flooded',
    damaged:'Damaged', landslide:'Landslide', hazardous:'Hazardous', accident:'Accident', debris:'Debris', electric:'Electrical', other:'Other' }
};

interface Stats {
  total_reports:number; active_reports:number; pending_reports:number; resolved_reports:number;
  contributors:number; affected_districts:number;
  by_condition:Record<string,number>;
}
interface Report {
  _id:string;
  road_name:string;
  location_name:string;
  readable_address?:{display?:string};
  district:string;
  condition:string;
  severity:string;
  description:string;
  status:string;
  verification_status?:string;
  is_confirmed:boolean;
  reporter_count:number;
  citizen_message_ar:string;
  citizen_status_ar:string;
  source?:{name?:string;type?:string};
  expected_resolution_at?:string;
  createdAt:string;
  updatedAt:string;
}

const RouteWatchPage:React.FC=()=>{
  const navigate=useNavigate();
  const [language,setLanguage]=useState<'ar'|'en'>((localStorage.getItem('najda-language') as 'ar'|'en')||'ar');
  const [stats,setStats]=useState<Stats|null>(null);
  const [reports,setReports]=useState<Report[]>([]);
  const [district,setDistrict]=useState('');
  const [condition,setCondition]=useState('');
  const [view,setView]=useState<'statistics'|'reports'|'map'>('statistics');
  const [loading,setLoading]=useState(true);
  const t=copy[language];

  useEffect(()=>{
    localStorage.setItem('najda-language',language);
    document.documentElement.lang=language;
    document.documentElement.dir=language==='ar'?'rtl':'ltr';
  },[language]);

  useEffect(()=>{ fetchData(); },[district,condition]);

  const fetchData=async()=>{
    setLoading(true);
    try{
      const params:any={limit:500};
      if(district) params.district=district;
      if(condition) params.condition=condition;
      const [statsRes,reportsRes]=await Promise.all([
        axios.get(`${API_BASE_URL}/api/public/route-stats`,{params:{district:district||undefined,condition:condition||undefined}}),
        axios.get(`${API_BASE_URL}/api/public/road-reports`,{params})
      ]);
      setStats(statsRes.data?.data||null);
      setReports(reportsRes.data?.data||[]);
    }catch(error){ setStats(null); setReports([]); }
    finally{setLoading(false);}
  };

  const label=(key:string)=>t[key as keyof typeof t]||key;

  return(
    <div className="min-h-screen bg-slate-50/80 pb-24 lg:pb-8" dir={language==='ar'?'rtl':'ltr'}>
      <CitizenNavbar/>
      <div className="bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-50"><img src="/icons/map-route.png" alt="" className="h-8 w-8"/></div>
            <div><h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{t.title}</h1><p className="text-xs text-slate-500">{t.subtitle}</p></div>
          </div>
          <button onClick={()=>setLanguage(language==='ar'?'en':'ar')} className="flex items-center gap-2 border rounded-full px-3 py-2 text-sm font-bold">
            <Globe2 className="h-4 w-4"/>{language==='ar'?'English':'العربية'}
          </button>
        </div>
      </div>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {stats && (
          <section className="bg-white rounded-3xl border shadow-sm p-5">
            <div className="flex items-center gap-2 mb-5"><TrendingUp className="h-5 w-5 text-indigo-600"/><h2 className="text-lg font-bold">{t.national}</h2></div>
            {stats.total_reports===0 ? (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-6 text-center"><p className="font-bold">{t.noReports}</p></div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  {[
                    [t.total,stats.total_reports,'blue'],[t.active,stats.active_reports,'orange'],[t.governors,stats.affected_districts,'purple'],
                    [t.resolved,stats.resolved_reports,'emerald'],[t.contributors,stats.contributors,'indigo']
                  ].map(([name,value,color])=>(
                    <div key={String(name)} className={`bg-${color}-50 border rounded-2xl p-4 text-center`}><p className="text-xs text-slate-600">{name}</p><p className={`text-2xl font-extrabold text-${color}-600`}>{value}</p></div>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {CONDITIONS.map(key=><div key={key} className="border rounded-xl p-3 flex justify-between"><span className="text-xs">{label(key)}</span><b>{stats.by_condition?.[key]||0}</b></div>)}
                  <div className="border rounded-xl p-3 flex justify-between"><span className="text-xs">{t.pending}</span><b>{stats.pending_reports||0}</b></div>
                </div>
              </>
            )}
          </section>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button onClick={()=>navigate('/citizen/report-road')} className="bg-white border rounded-2xl p-5 text-right flex gap-4"><div className="p-3 rounded-xl bg-red-50"><AlertTriangle className="text-red-600"/></div><div><h3 className="font-bold">{t.report}</h3></div></button>
          <button onClick={()=>navigate('/citizen/safe-routes')} className="bg-white border rounded-2xl p-5 text-right flex gap-4"><div className="p-3 rounded-xl bg-emerald-50"><Navigation className="text-emerald-600"/></div><div><h3 className="font-bold">{t.find}</h3></div></button>
          <button onClick={()=>navigate('/citizen/safe-routes')} className="bg-white border rounded-2xl p-5 text-right flex gap-4"><div className="p-3 rounded-xl bg-indigo-50"><MapPin className="text-indigo-600"/></div><div><h3 className="font-bold">{t.map}</h3></div></button>
        </div>
        <section className="bg-white rounded-3xl border p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><label className="text-xs font-bold text-slate-500">{t.view}</label><select value={view} onChange={e=>{const next=e.target.value as 'statistics'|'reports'|'map'; if(next==='map') navigate('/citizen/safe-routes'); else setView(next)}} className="mt-1 w-full border rounded-xl px-3 py-2"><option value="statistics">{t.statistics}</option><option value="reports">{t.reports}</option><option value="map">{t.map}</option></select></div>
            <div><label className="text-xs font-bold text-slate-500">{t.governorate}</label><select value={district} onChange={e=>setDistrict(e.target.value)} className="mt-1 w-full border rounded-xl px-3 py-2"><option value="">{t.allGov}</option>{GOVERNORATES.map(([en,ar])=> <option key={en} value={en}>{language==='ar'?ar:en}</option>)}</select></div>
            <div><label className="text-xs font-bold text-slate-500">{t.condition}</label><select value={condition} onChange={e=>setCondition(e.target.value)} className="mt-1 w-full border rounded-xl px-3 py-2"><option value="">{t.all}</option>{CONDITIONS.map(key=><option key={key} value={key}>{label(key)}</option>)}</select></div>
          </div>
        </section>
        {view==='reports'&&(
          <section className="space-y-3">
            {loading?<p>{language==='ar'?'جارٍ التحميل...':'Loading...'}</p>:reports.length===0?<div className="bg-blue-50 border rounded-2xl p-10 text-center">{t.empty}</div>:reports.map(report=>
              <article key={report._id} className="bg-white border rounded-2xl p-5">
                <div className="flex justify-between gap-3">                <div><h3 className="font-bold">{report.road_name||report.location_name}</h3><p className="text-sm text-slate-500">{report.readable_address?.display||report.location_name}</p></div><span className={`text-xs font-bold px-3 py-1 rounded-full ${report.is_confirmed?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}`}>{language==='ar'?report.citizen_status_ar:(report.is_confirmed?'Staff confirmed':'Unconfirmed')}</span></div>
                <p className="mt-3 font-semibold text-slate-700">{language==='ar'?report.citizen_message_ar:`${report.reporter_count} ${report.reporter_count===1?'person':'people'} reported a problem here`}</p>
                <p className="mt-3 text-sm">{report.description}</p>
                <p className="mt-2 text-xs text-slate-600">{language==='ar'?'المصدر:':'Source:'} {report.source?.name|| (language==='ar'?'بلاغ مجتمعي من نجدة — غير موثق':'Najda community report — unverified')} ({report.source?.type||'COMMUNITY'})</p>
                {report.expected_resolution_at&&<p className="mt-1 text-xs text-slate-600">{language==='ar'?'الفتح المتوقع:':'Expected reopening:'} {new Date(report.expected_resolution_at).toLocaleString(language==='ar'?'ar-EG':'en-EG')}</p>}
                <p className="mt-2 text-xs text-slate-500 flex gap-1"><Clock className="h-3 w-3"/>{t.updated}: {new Date(report.updatedAt||report.createdAt).toLocaleString(language==='ar'?'ar-EG':'en-EG')}</p>
              </article>)}
          </section>
        )}
      </main>
    </div>
  );
};
export default RouteWatchPage;
