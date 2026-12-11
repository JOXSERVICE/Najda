import React,{useEffect,useState}from'react';
import axios from'axios';
import toast from'react-hot-toast';
import {CheckCircle,ExternalLink,Trash2,XCircle,Building2,Database}from'lucide-react';
import {MapContainer,Marker,Polyline,TileLayer,useMapEvents}from'react-leaflet';
import MainLayout from './MainLayout';
import 'leaflet/dist/leaflet.css';

const API_BASE_URL=import.meta.env.VITE_API_BASE_URL||'http://localhost:5000';

const getErrorMessage=(error:unknown,fallback:string)=>{
  if(axios.isAxiosError(error)){
    const message=error.response?.data?.message;
    return typeof message==='string'?message:error.message||fallback;
  }
  return error instanceof Error?error.message:fallback;
};

const SegmentMapClick:React.FC<{onPoint:(point:[number,number])=>void}>=({onPoint})=>{
  useMapEvents({click:event=>onPoint([event.latlng.lat,event.latlng.lng])});
  return null;
};

const IncidentMap:React.FC<{center:[number,number];segment?:[number,number][]}>=({center,segment})=>(
  <div className="mt-4 h-56 overflow-hidden rounded-xl border">
    <MapContainer center={center} zoom={15} style={{height:'100%',width:'100%'}}>
      <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
      <Marker position={center}/>
      {segment&&segment.length>1&&<Polyline positions={segment.map(([longitude,latitude])=>[latitude,longitude] as [number,number])} pathOptions={{color:'#dc2626',weight:6}}/>}
    </MapContainer>
  </div>
);

const AdminRoadReportsPage:React.FC=()=>{
  const[reports,setReports]=useState<any[]>([]);
  const[status,setStatus]=useState('pending');
  const[authorities,setAuthorities]=useState<any[]>([]);
  const[externalSources,setExternalSources]=useState<any[]>([]);
  const[loading,setLoading]=useState(true);
  const[reportsError,setReportsError]=useState<string|null>(null);
  const[authorityError,setAuthorityError]=useState<string|null>(null);
  const[externalSourcesError,setExternalSourcesError]=useState<string|null>(null);
  const[authorityLoading,setAuthorityLoading]=useState(true);
  const[externalSourcesLoading,setExternalSourcesLoading]=useState(true);
  const[drawingReportId,setDrawingReportId]=useState<string|null>(null);
  const[affectedSegment,setAffectedSegment]=useState<[number,number][]>([]);
  const token=localStorage.getItem('token');
  const config={headers:{Authorization:`Bearer ${token}`}};

  const load=async()=>{
    setLoading(true);
    setReportsError(null);
    try{
      const res=await axios.get(`${API_BASE_URL}/api/public/staff/road-reports`,{...config,params:{status}});
      setReports(res.data?.data||[]);
    }catch(error:unknown){
      const message=getErrorMessage(error,'Failed to load road reports');
      setReportsError(message);
      toast.error(message);
    }
    finally{setLoading(false);}
  };
  const loadAuthorities=async()=>{
    setAuthorityLoading(true);
    setExternalSourcesLoading(true);
    const [authorityResult,sourceResult]=await Promise.allSettled([
      axios.get(`${API_BASE_URL}/api/public/staff/road-authorities`,config),
      axios.get(`${API_BASE_URL}/api/public/external-sources`,config)
    ]);
    if(authorityResult.status==='fulfilled'){
      setAuthorities(authorityResult.value.data?.data||[]);
      setAuthorityError(null);
    }else{
      const message=getErrorMessage(authorityResult.reason,'Failed to load road authorities');
      setAuthorities([]);
      setAuthorityError(message);
      toast.error(message);
    }
    if(sourceResult.status==='fulfilled'){
      setExternalSources(sourceResult.value.data?.data||[]);
      setExternalSourcesError(null);
    }else{
      const message=getErrorMessage(sourceResult.reason,'Failed to load external data sources');
      setExternalSources([]);
      setExternalSourcesError(message);
      toast.error(message);
    }
    setAuthorityLoading(false);
    setExternalSourcesLoading(false);
  };
  useEffect(()=>{load();loadAuthorities();},[status]);

  const action=async(id:string,type:'verify'|'reject'|'resolve',reason='')=>{
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${id}/${type}`,type==='reject'?{reason}:type==='resolve'?{notes:reason}:{reason},config);
      toast.success(type==='verify'?'Report verified':type==='reject'?'Report rejected':'Report resolved');
      await load();
    }catch(error:any){toast.error(error.response?.data?.message||'Action failed');}
  };

  const verifyAuthority=async(id:string,verificationStatus:'VERIFIED'|'REJECTED'|'SUSPENDED')=>{
    const reason=window.prompt(`${verificationStatus} road authority reason`);
    if(!reason?.trim()) return;
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-authorities/${id}/verification`,{status:verificationStatus,reason:reason.trim()},config);
      toast.success('Authority verification updated');
      await loadAuthorities();
    }catch(error:any){toast.error(error.response?.data?.message||'Authority action failed');}
  };

  const updateVerificationStatus=async(id:string,status:string)=>{
    const reason=window.prompt(`${status} reason`);
    if(!reason?.trim()) return;
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${id}/status`,{status,reason:reason.trim()},config);
      toast.success('Verification status updated');
      await load();
    }catch(error:any){toast.error(error.response?.data?.message||'Status update failed');}
  };

  const saveAffectedSegment=async(reportId:string)=>{
    if(affectedSegment.length<2){
      toast.error('Draw the affected road segment with at least two map points.');
      return;
    }
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${reportId}/affected-segment`,{
        coordinates:affectedSegment.map(([latitude,longitude])=>[longitude,latitude])
      },config);
      toast.success('Affected segment saved');
      setDrawingReportId(null);
      setAffectedSegment([]);
      await load();
    }catch(error:unknown){
      toast.error(getErrorMessage(error,'Failed to save affected segment'));
    }
  };

  const renewReport=async(id:string)=>{
    const reason=window.prompt('Reason for renewing the confirmed report');
    if(!reason?.trim()) return;
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${id}/renew`,{reason:reason.trim()},config);
      toast.success('Confirmed report renewed for 12 hours');
      await load();
    }catch(error:unknown){
      toast.error(getErrorMessage(error,'Failed to renew report'));
    }
  };

  const publishAuthorityUpdate=async(id:string)=>{
    const road_name=window.prompt('Official road name');
    const latitude=Number(window.prompt('Latitude'));
    const longitude=Number(window.prompt('Longitude'));
    const description=window.prompt('Official update description');
    if(!road_name?.trim()||!description?.trim()||!Number.isFinite(latitude)||!Number.isFinite(longitude)) return;
    const condition=window.prompt('Condition (closed, blocked, construction, damaged, flooded, accident, traffic, hazardous, debris, other)','closed')||'closed';
    const reason=window.prompt('Official publication reason','Authorized maintenance or closure update')||'Authorized maintenance or closure update';
    const expectedResolution=window.prompt('Expected reopening time (ISO 8601, optional)')||undefined;
    try{
      await axios.post(`${API_BASE_URL}/api/public/staff/road-authorities/${id}/incidents`,{
        latitude,longitude,road_name,description,condition,reason,
        affected_extent:'complete',
        traffic_status:'completely_blocked',
        severity:'high',
        expected_resolution_at:expectedResolution
      },config);
      toast.success('Official road update published');
      await load();
    }catch(error:any){toast.error(error.response?.data?.message||'Official update failed');}
  };

  return(
    <MainLayout>
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-5">
            <h1 className="text-2xl font-bold">مراجعة بلاغات الطرق</h1>
            <select value={status} onChange={e=>setStatus(e.target.value)} className="border rounded-xl px-3 py-2">
              <option value="pending">Pending / بانتظار المراجعة</option>
              <option value="verified">Verified / مؤكد</option>
              <option value="resolved">Resolved / محلول</option>
              <option value="rejected">Rejected / مرفوض</option>
              <option value="all">All / الكل</option>
            </select>
          </div>
          <div className="grid lg:grid-cols-2 gap-4 mb-5">
            <section className="bg-white border rounded-2xl p-5">
              <h2 className="flex items-center gap-2 font-bold"><Building2 className="h-5 w-5 text-indigo-600"/>Verified Road Authorities</h2>
              {authorityLoading?<p className="mt-3 text-sm text-slate-500">Loading road authorities...</p>:authorityError?<p role="alert" className="mt-3 text-sm text-red-700">{authorityError}</p>:authorities.length===0?<p className="mt-3 text-sm text-slate-500">No organization registrations.</p>:<div className="mt-3 space-y-3">
                {authorities.map(authority=>(
                  <article key={authority._id} className="border rounded-xl p-3">
                    <div className="flex justify-between gap-3">
                      <div><b>{authority.name}</b><p className="text-xs text-slate-500">{authority.organization_type} • {authority.verification_status}</p></div>
                    </div>
                    {authority.verification_status==='PENDING'&&<div className="mt-3 flex gap-2">
                      <button onClick={()=>verifyAuthority(authority._id,'VERIFIED')} className="bg-emerald-600 text-white rounded-lg px-3 py-2 text-xs">Verify</button>
                      <button onClick={()=>verifyAuthority(authority._id,'REJECTED')} className="bg-red-600 text-white rounded-lg px-3 py-2 text-xs">Reject</button>
                    </div>}
                    {authority.verification_status==='VERIFIED'&&<button onClick={()=>publishAuthorityUpdate(authority._id)} className="mt-3 bg-indigo-600 text-white rounded-lg px-3 py-2 text-xs">Publish official update</button>}
                  </article>
                ))}
              </div>}
            </section>
            <section className="bg-white border rounded-2xl p-5">
              <h2 className="flex items-center gap-2 font-bold"><Database className="h-5 w-5 text-blue-600"/>External Data Sources</h2>
              {externalSourcesLoading?<p className="mt-3 text-sm text-slate-500">Loading external data sources...</p>:externalSourcesError?<p role="alert" className="mt-3 text-sm text-red-700">{externalSourcesError}</p>:externalSources.length===0?<p className="mt-3 text-sm text-slate-500">No external integrations configured. Community and manual administrator sources remain available.</p>:<div className="mt-3 space-y-2">
                {externalSources.map(source=>(
                  <article key={source._id} className="border rounded-xl p-3">
                    <b>{source.name}</b><p className="text-xs text-slate-500">{source.source_type} • {source.status} • {source.freshness||'UNKNOWN'}</p>
                    {source.last_successful_sync&&<p className="text-xs text-slate-500">Last sync: {new Date(source.last_successful_sync).toLocaleString()}</p>}
                  </article>
                ))}
              </div>}
            </section>
          </div>
          {loading?<p>Loading...</p>:reportsError?<p role="alert" className="bg-white border border-red-200 text-red-700 rounded-2xl p-6">{reportsError}</p>:reports.length===0?
            <div className="bg-white border rounded-2xl p-10 text-center">لا توجد بلاغات في هذه الحالة.</div>:
            <div className="space-y-4">
              {reports.map(report=>{
                const coords=report.location?.coordinates;
                const lat=coords?.[1];
                const lng=coords?.[0];
                const segment=(report.affected_segment?.coordinates||[]) as [number,number][];
                return(
                  <article key={report._id} className="bg-white border rounded-2xl p-5">
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <h2 className="font-bold">{report.road_name||report.location_name}</h2>
                        <p className="text-sm text-slate-600">{report.readable_address?.display||report.location_name}, {report.district}</p>
                        <p className="text-xs mt-1">Status: <b>{report.status}</b> • {report.reporter_count} distinct reporters • {report.report_count} reports</p>
                        <p className="text-xs mt-1 text-slate-500">
                          First: {report.createdAt?new Date(report.createdAt).toLocaleString('ar-EG'):'—'} •
                          Last: {report.updatedAt?new Date(report.updatedAt).toLocaleString('ar-EG'):'—'}
                        </p>
                      </div>
                      {lat&&lng&&<a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} className="h-fit flex gap-2 border rounded-xl px-3 py-2 text-sm"><ExternalLink className="h-4 w-4"/>وديني هناك / Navigate</a>}
                    </div>
                    {lat!==undefined&&lng!==undefined&&<IncidentMap center={[lat,lng]} segment={segment}/>}
                    <div className="mt-4 space-y-3">
                      {(report.report_details||[]).map((detail:any,index:number)=>(
                        <div key={`${report._id}-detail-${index}`} className="rounded-xl border bg-slate-50 p-4">
                          <p className="text-xs font-bold text-slate-600">بلاغ {index+1} • {detail.reported_at?new Date(detail.reported_at).toLocaleString('ar-EG'):'—'}</p>
                          <p className="mt-2 text-sm">{detail.note||'لا توجد ملاحظة.'}</p>
                          {detail.photos?.length>0
                            ? <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                                {detail.photos.map((photo:any,photoIndex:number)=>photo.url&&<img key={`${report._id}-photo-${index}-${photoIndex}`} src={photo.url} alt="صورة البلاغ" className="max-h-56 w-full object-contain bg-white rounded-xl"/>)}
                              </div>
                            : <p className="mt-2 text-xs text-slate-500">لا توجد صورة مرفقة.</p>}
                        </div>
                      ))}
                    </div>
                    {(report.trust_reasons||[]).length>0&&(
                      <ul className="mt-3 text-xs bg-slate-50 rounded-xl p-3 list-disc px-7">
                        {report.trust_reasons.map((reason:string)=><li key={reason}>{reason}</li>)}
                      </ul>
                    )}
                    {(report.review_flags||[]).includes('REPORTER_FAR_FROM_REPORTED_SPOT')&&(
                      <p role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                        Reporter location was far from the reported spot. Review before confirming.
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {report.status==='pending'&&<button onClick={()=>updateVerificationStatus(report._id,'UNDER_REVIEW')} className="border border-amber-300 bg-amber-50 text-amber-800 rounded-xl px-3 py-2 text-sm">Under Review</button>}
                      {report.status==='pending'&&<button onClick={()=>{const reason=window.prompt('Official or administrator verification reason');if(reason?.trim())action(report._id,'verify',reason)}} className="flex gap-2 bg-emerald-600 text-white rounded-xl px-3 py-2 text-sm"><CheckCircle className="h-4 w-4"/>Verify / تأكيد رسمي</button>}
                      {report.status==='pending'&&<button onClick={()=>{const reason=window.prompt('Rejection reason');if(reason!==null)action(report._id,'reject',reason)}} className="flex gap-2 bg-red-600 text-white rounded-xl px-3 py-2 text-sm"><XCircle className="h-4 w-4"/>Reject / رفض</button>}
                      {['verified','in_progress'].includes(report.status)&&<button onClick={()=>{const notes=window.prompt('Resolution notes')||'';action(report._id,'resolve',notes)}} className="flex gap-2 bg-blue-600 text-white rounded-xl px-3 py-2 text-sm"><Trash2 className="h-4 w-4"/>Resolve / حل</button>}
                      {report.verification_status==='OFFICIALLY_VERIFIED'&&<button onClick={()=>void renewReport(report._id)} className="border border-indigo-300 bg-indigo-50 text-indigo-800 rounded-xl px-3 py-2 text-sm">Renew 12h / تجديد</button>}
                      {report.verification_status==='OFFICIALLY_VERIFIED'&&<button onClick={()=>{
                        const points=(report.affected_segment?.coordinates||[]).map(([longitude,latitude]:[number,number])=>[latitude,longitude] as [number,number]);
                        setAffectedSegment(points);
                        setDrawingReportId(drawingReportId===report._id?null:report._id);
                      }} className="border border-red-300 bg-red-50 text-red-800 rounded-xl px-3 py-2 text-sm">Draw affected segment / تحديد المقطع</button>}
                      <button onClick={async()=>{const sourceId=window.prompt('Source report ID to merge into this report');if(!sourceId) return;try{await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${report._id}/merge`,{source_report_id:sourceId},config);toast.success('Reports merged');await load();}catch(error:any){toast.error(error.response?.data?.message||'Merge failed');}}} className="border border-slate-300 text-slate-700 rounded-xl px-3 py-2 text-sm">Merge duplicate</button>
                    </div>
                    {drawingReportId===report._id&&lat&&lng&&(
                      <div className="mt-4">
                        <p className="mb-2 text-sm text-slate-600">Click the map to trace the closed or affected road section (at least two points).</p>
                        <div className="h-72 overflow-hidden rounded-xl border">
                          <MapContainer center={[lat,lng]} zoom={15} style={{height:'100%',width:'100%'}}>
                            <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
                            <SegmentMapClick onPoint={point=>setAffectedSegment(points=>[...points,point])}/>
                            <Marker position={[lat,lng]}/>
                            {affectedSegment.length>1&&<Polyline positions={affectedSegment} pathOptions={{color:'#dc2626',weight:6}}/>}
                          </MapContainer>
                        </div>
                        <div className="mt-2 flex gap-2">
                          <button type="button" onClick={()=>setAffectedSegment([])} className="rounded-lg border px-3 py-2 text-sm">Clear line</button>
                          <button type="button" onClick={()=>void saveAffectedSegment(report._id)} disabled={affectedSegment.length<2} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Save affected segment</button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          }
        </div>
      </div>
    </MainLayout>
  );
};

export default AdminRoadReportsPage;
