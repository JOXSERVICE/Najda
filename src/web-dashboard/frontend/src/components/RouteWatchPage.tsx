import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { AlertTriangle, MapPin, Navigation, Clock, TrendingUp } from 'lucide-react';
import CitizenNavbar from './CitizenNavbar';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';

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
  const { t, i18n } = useTranslation();
  const language=i18n.resolvedLanguage==='en'?'en':'ar';
  const [stats,setStats]=useState<Stats|null>(null);
  const [reports,setReports]=useState<Report[]>([]);
  const [district,setDistrict]=useState('');
  const [condition,setCondition]=useState('');
  const [view,setView]=useState<'statistics'|'reports'|'map'>('statistics');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{ fetchData(); },[district,condition,t]);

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
    }catch(error){ console.error('Could not load route reports:',error); setStats(null); setReports([]); toast.error(t('common.loadError')); }
    finally{setLoading(false);}
  };

  const formatNumber=(value:number)=>new Intl.NumberFormat(language).format(value);
  const label=(key:string)=>t(`citizen.condition.${key}`);

  return(
    <div className="min-h-screen bg-slate-50/80 pb-24 lg:pb-8">
      <CitizenNavbar/>
      <div className="bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-50"><img src="/icons/map-route.png" alt="" className="h-8 w-8"/></div>
            <div><h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{t('citizen.routes.title')}</h1><p className="text-xs text-slate-500">{t('citizen.routes.subtitle')}</p></div>
          </div>
        </div>
      </div>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {stats && (
          <section className="bg-white rounded-3xl border shadow-sm p-5">
            <div className="flex items-center gap-2 mb-5"><TrendingUp className="h-5 w-5 text-indigo-600"/><h2 className="text-lg font-bold">{t('citizen.routes.nationalStatus')}</h2></div>
            {stats.total_reports===0 ? (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-6 text-center"><p className="font-bold">{t('citizen.routes.noData')}</p></div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  {[
                    [t('citizen.routes.totalReports'),stats.total_reports,'blue'],[t('citizen.routes.activeIssues'),stats.active_reports,'orange'],[t('citizen.routes.affectedGovernorates'),stats.affected_districts,'purple'],
                    [t('citizen.routes.resolved'),stats.resolved_reports,'emerald'],[t('citizen.routes.contributors'),stats.contributors,'indigo']
                  ].map(([name,value,color])=>(
                    <div key={String(name)} className={`bg-${color}-50 border rounded-2xl p-4 text-center`}><p className="text-xs text-slate-600">{name}</p><p className={`text-2xl font-extrabold text-${color}-600`}>{formatNumber(Number(value))}</p></div>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {CONDITIONS.map(key=><div key={key} className="border rounded-xl p-3 flex justify-between"><span className="text-xs">{label(key)}</span><b>{stats.by_condition?.[key]||0}</b></div>)}
                  <div className="border rounded-xl p-3 flex justify-between"><span className="text-xs">{t('citizen.routes.pendingReview')}</span><b>{formatNumber(stats.pending_reports||0)}</b></div>
                </div>
              </>
            )}
          </section>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button onClick={()=>navigate('/citizen/report-road')} className="bg-white border rounded-2xl p-5 text-start flex gap-4"><div className="p-3 rounded-xl bg-red-50"><AlertTriangle className="text-red-600"/></div><div><h3 className="font-bold">{t('citizen.routes.report')}</h3></div></button>
          <button onClick={()=>navigate('/citizen/safe-routes')} className="bg-white border rounded-2xl p-5 text-start flex gap-4"><div className="p-3 rounded-xl bg-emerald-50"><Navigation className="text-emerald-600"/></div><div><h3 className="font-bold">{t('citizen.routes.plan')}</h3></div></button>
          <button onClick={()=>navigate('/citizen/safe-routes')} className="bg-white border rounded-2xl p-5 text-start flex gap-4"><div className="p-3 rounded-xl bg-indigo-50"><MapPin className="text-indigo-600"/></div><div><h3 className="font-bold">{t('citizen.routes.map')}</h3></div></button>
        </div>
        <section className="bg-white rounded-3xl border p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><label className="text-xs font-bold text-slate-500">{t('common.view')}</label><select value={view} onChange={e=>{const next=e.target.value as 'statistics'|'reports'|'map'; if(next==='map') navigate('/citizen/safe-routes'); else setView(next)}} className="mt-1 w-full border rounded-xl px-3 py-2"><option value="statistics">{t('citizen.routes.statistics')}</option><option value="reports">{t('citizen.routes.reports')}</option><option value="map">{t('citizen.routes.map')}</option></select></div>
            <div><label className="text-xs font-bold text-slate-500">{t('citizen.routes.governorate')}</label><select value={district} onChange={e=>setDistrict(e.target.value)} className="mt-1 w-full border rounded-xl px-3 py-2"><option value="">{t('citizen.routes.allGovernorates')}</option>{GOVERNORATES.map(([en,ar])=> <option key={en} value={en}>{language==='ar'?ar:en}</option>)}</select></div>
            <div><label className="text-xs font-bold text-slate-500">{t('citizen.routes.condition')}</label><select value={condition} onChange={e=>setCondition(e.target.value)} className="mt-1 w-full border rounded-xl px-3 py-2"><option value="">{t('citizen.routes.allConditions')}</option>{CONDITIONS.map(key=><option key={key} value={key}>{label(key)}</option>)}</select></div>
          </div>
        </section>
        {view==='reports'&&(
          <section className="space-y-3">
            {loading?<p>{t('common.loading')}</p>:reports.length===0?<div className="bg-blue-50 border rounded-2xl p-10 text-center">{t('citizen.routes.empty')}</div>:reports.map(report=>
              <article key={report._id} className="bg-white border rounded-2xl p-5">
                <div className="flex justify-between gap-3">                <div><h3 className="font-bold">{report.road_name||report.location_name}</h3><p className="text-sm text-slate-500">{report.readable_address?.display||report.location_name}</p></div><span className={`text-xs font-bold px-3 py-1 rounded-full ${report.is_confirmed?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}`}>{report.is_confirmed?t('citizen.routes.staffConfirmed'):t('citizen.routes.unconfirmed')}</span></div>
                <p className="mt-3 font-semibold text-slate-700">{t('citizen.routes.peopleReported',{count:formatNumber(report.reporter_count)})}</p>
                <p className="mt-3 text-sm">{report.description}</p>
                <p className="mt-2 text-xs text-slate-600">{t('citizen.routes.source')}: {report.source?.name||t('citizen.routes.communitySource')}</p>
                {report.expected_resolution_at&&<p className="mt-1 text-xs text-slate-600">{t('citizen.routes.expectedReopening')}: {new Date(report.expected_resolution_at).toLocaleString(language==='ar'?'ar-EG':'en-EG')}</p>}
                <p className="mt-2 text-xs text-slate-500 flex gap-1"><Clock className="h-3 w-3"/>{t('citizen.routes.updated')}: {new Date(report.updatedAt||report.createdAt).toLocaleString(language==='ar'?'ar-EG':'en-EG')}</p>
              </article>)}
          </section>
        )}
      </main>
    </div>
  );
};
export default RouteWatchPage;
