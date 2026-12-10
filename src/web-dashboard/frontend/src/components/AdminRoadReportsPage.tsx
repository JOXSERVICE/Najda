import React,{useEffect,useState}from'react';
import axios from'axios';
import toast from'react-hot-toast';
import {CheckCircle,ExternalLink,Trash2,XCircle}from'lucide-react';

const API_BASE_URL=import.meta.env.VITE_API_BASE_URL||'http://localhost:5000';

const AdminRoadReportsPage:React.FC=()=>{
  const[reports,setReports]=useState<any[]>([]);
  const[status,setStatus]=useState('pending');
  const[loading,setLoading]=useState(true);
  const token=localStorage.getItem('token');
  const config={headers:{Authorization:`Bearer ${token}`}};

  const load=async()=>{
    setLoading(true);
    try{
      const res=await axios.get(`${API_BASE_URL}/api/public/staff/road-reports`,{...config,params:{status}});
      setReports(res.data?.data||[]);
    }catch(error:any){toast.error(error.response?.data?.message||'Failed to load reports');}
    finally{setLoading(false);}
  };
  useEffect(()=>{load();},[status]);

  const action=async(id:string,type:'verify'|'reject'|'resolve',reason='')=>{
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${id}/${type}`,type==='reject'?{reason}:type==='resolve'?{notes:reason}:{},config);
      toast.success(type==='verify'?'Report verified':type==='reject'?'Report rejected':'Report resolved');
      await load();
    }catch(error:any){toast.error(error.response?.data?.message||'Action failed');}
  };

  return(
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-5"><h1 className="text-2xl font-bold">Road Report Review</h1><select value={status} onChange={e=>setStatus(e.target.value)} className="border rounded-xl px-3 py-2"><option value="pending">Pending</option><option value="verified">Verified</option><option value="resolved">Resolved</option><option value="rejected">Rejected</option><option value="all">All</option></select></div>
        {loading?<p>Loading...</p>:reports.length===0?<div className="bg-white border rounded-2xl p-10 text-center">No reports in this queue.</div>:<div className="space-y-4">{reports.map(report=>{
          const coords=report.location?.coordinates;
          const lat=coords?.[1]; const lng=coords?.[0];
          return <article key={report._id} className="bg-white border rounded-2xl p-5">
            <div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">{report.road_name||report.location_name}</h2><p className="text-sm text-slate-600">{report.readable_address?.display||report.location_name}, {report.district}</p><p className="text-xs mt-1">Status: <b>{report.status}</b> • Trust: <b>{report.trust_level}</b> • GPS accuracy: {report.gps_accuracy_m??'unknown'} m</p></div>
            {lat&&lng&&<a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} className="h-fit flex gap-2 border rounded-xl px-3 py-2 text-sm"><ExternalLink className="h-4 w-4"/>وديني هناك / Navigate</a>}
            </div>
            <p className="mt-3">{report.description}</p>
            {(report.trust_reasons||[]).length>0&&<ul className="mt-3 text-xs bg-slate-50 rounded-xl p-3 list-disc px-7">{report.trust_reasons.map((reason:string)=><li key={reason}>{reason}</li>)}</ul>}
            {report.photos?.[0]?.url&&<img src={report.photos[0].url} alt="Report evidence" className="mt-3 max-h-72 w-full object-contain bg-slate-100 rounded-xl"/>}
            {typeof report.gps_accuracy_m==='number'&&<p className="mt-2 text-xs text-slate-500">Captured: {report.captured_at?new Date(report.captured_at).toLocaleString(): 'unknown'} • Server: {report.server_received_at?new Date(report.server_received_at).toLocaleString(): 'unknown'}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {report.status==='pending'&&<button onClick={()=>action(report._id,'verify')} className="flex gap-2 bg-emerald-600 text-white rounded-xl px-3 py-2 text-sm"><CheckCircle className="h-4 w-4"/>Verify</button>}
              {report.status==='pending'&&<button onClick={()=>{const reason=window.prompt('Rejection reason');if(reason!==null)action(report._id,'reject',reason)}} className="flex gap-2 bg-red-600 text-white rounded-xl px-3 py-2 text-sm"><XCircle className="h-4 w-4"/>Reject</button>}
              {report.status==='verified'&&<button onClick={()=>{const notes=window.prompt('Resolution notes')||'';action(report._id,'resolve',notes)}} className="flex gap-2 bg-blue-600 text-white rounded-xl px-3 py-2 text-sm"><Trash2 className="h-4 w-4"/>Resolve</button>}
              {['pending','verified'].includes(report.status)&&<button onClick={async()=>{const source=window.prompt('Source report ID to merge into this report');if(!source)return;try{await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${report._id}/merge`,{source_report_id:source},config);toast.success('Reports merged');await load();}catch(error:any){toast.error(error.response?.data?.message||'Merge failed')}}} className="border rounded-xl px-3 py-2 text-sm">Merge duplicate</button>}
            </div>
          </article>;
        })}</div>}
      </div>
    </div>
  );
};
export default AdminRoadReportsPage;
