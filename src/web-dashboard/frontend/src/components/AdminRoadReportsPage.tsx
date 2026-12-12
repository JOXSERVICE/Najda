import React,{useEffect,useState}from'react';
import axios from'axios';
import toast from'react-hot-toast';
import {CheckCircle,ExternalLink,Trash2,XCircle,Building2,Database}from'lucide-react';
import {MapContainer,Marker,Polyline,TileLayer,useMapEvents}from'react-leaflet';
import MainLayout from './MainLayout';
import 'leaflet/dist/leaflet.css';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

const API_BASE_URL=import.meta.env.VITE_API_BASE_URL||'http://localhost:5000';

const getErrorMessage=(error:unknown,fallback:string,t:TFunction)=>{
  const code=axios.isAxiosError(error)?error.response?.data?.messageCode||error.response?.data?.code:undefined;
  return typeof code==='string'?t(`server.${code}`,{defaultValue:fallback}):fallback;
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
  const{t,i18n}=useTranslation();
  const locale=i18n.resolvedLanguage==='en'?'en-US':'ar-EG';
  const formatNumber=(value:number)=>new Intl.NumberFormat(locale).format(value);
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
      const message=getErrorMessage(error,t('admin.road.loadError'),t);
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
      const message=getErrorMessage(authorityResult.reason,t('admin.road.authoritiesError'),t);
      setAuthorities([]);
      setAuthorityError(message);
      toast.error(message);
    }
    if(sourceResult.status==='fulfilled'){
      setExternalSources(sourceResult.value.data?.data||[]);
      setExternalSourcesError(null);
    }else{
      const message=getErrorMessage(sourceResult.reason,t('admin.road.sourcesError'),t);
      setExternalSources([]);
      setExternalSourcesError(message);
      toast.error(message);
    }
    setAuthorityLoading(false);
    setExternalSourcesLoading(false);
  };
  useEffect(()=>{load();loadAuthorities();},[status,i18n.resolvedLanguage]);

  const action=async(id:string,type:'verify'|'reject'|'resolve',reason='')=>{
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${id}/${type}`,type==='reject'?{reason}:type==='resolve'?{notes:reason}:{reason},config);
      toast.success(t(`admin.road.updated.${type}`));
      await load();
    }catch(error:unknown){toast.error(getErrorMessage(error,t('admin.road.actionError'),t));}
  };

  const verifyAuthority=async(id:string,verificationStatus:'VERIFIED'|'REJECTED'|'SUSPENDED')=>{
    const reason=window.prompt(t('admin.road.authorityReasonPrompt',{status:t(`admin.road.authorityStatus.${verificationStatus.toLowerCase()}`)}));
    if(!reason?.trim()) return;
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-authorities/${id}/verification`,{status:verificationStatus,reason:reason.trim()},config);
      toast.success(t('admin.road.authorityUpdated'));
      await loadAuthorities();
    }catch(error:unknown){toast.error(getErrorMessage(error,t('admin.road.authorityActionError'),t));}
  };

  const updateVerificationStatus=async(id:string,status:string)=>{
    const reason=window.prompt(t('admin.road.statusReasonPrompt',{status:t(`admin.road.status.${status.toLowerCase()}`,{defaultValue:t('admin.road.unknownStatus')})}));
    if(!reason?.trim()) return;
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${id}/status`,{status,reason:reason.trim()},config);
      toast.success(t('admin.road.statusUpdated'));
      await load();
    }catch(error:unknown){toast.error(getErrorMessage(error,t('admin.road.statusUpdateError'),t));}
  };

  const saveAffectedSegment=async(reportId:string)=>{
    if(affectedSegment.length<2){
      toast.error(t('admin.road.drawHelp'));
      return;
    }
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${reportId}/affected-segment`,{
        coordinates:affectedSegment.map(([latitude,longitude])=>[longitude,latitude])
      },config);
      toast.success(t('admin.road.segmentSaved'));
      setDrawingReportId(null);
      setAffectedSegment([]);
      await load();
    }catch(error:unknown){
      toast.error(getErrorMessage(error,t('admin.road.segmentSaveError'),t));
    }
  };

  const renewReport=async(id:string)=>{
    const reason=window.prompt(t('admin.road.renewReasonPrompt'));
    if(!reason?.trim()) return;
    try{
      await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${id}/renew`,{reason:reason.trim()},config);
      toast.success(t('admin.road.renewed'));
      await load();
    }catch(error:unknown){
      toast.error(getErrorMessage(error,t('admin.road.renewError'),t));
    }
  };

  const publishAuthorityUpdate=async(id:string)=>{
    const road_name=window.prompt(t('admin.road.officialRoadNamePrompt'));
    const latitude=Number(window.prompt(t('admin.road.latitudePrompt')));
    const longitude=Number(window.prompt(t('admin.road.longitudePrompt')));
    const description=window.prompt(t('admin.road.officialDescriptionPrompt'));
    if(!road_name?.trim()||!description?.trim()||!Number.isFinite(latitude)||!Number.isFinite(longitude)) return;
    const condition=window.prompt(t('admin.road.conditionPrompt'),'closed')||'closed';
    const reason=window.prompt(t('admin.road.publicationReasonPrompt'),t('admin.road.authorizedReasonDefault'))||t('admin.road.authorizedReasonDefault');
    const expectedResolution=window.prompt(t('admin.road.reopeningPrompt'))||undefined;
    try{
      await axios.post(`${API_BASE_URL}/api/public/staff/road-authorities/${id}/incidents`,{
        latitude,longitude,road_name,description,condition,reason,
        affected_extent:'complete',
        traffic_status:'completely_blocked',
        severity:'high',
        expected_resolution_at:expectedResolution
      },config);
      toast.success(t('admin.road.published'));
      await load();
    }catch(error:unknown){toast.error(getErrorMessage(error,t('admin.road.publishError'),t));}
  };

  return(
    <MainLayout>
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-5">
            <h1 className="text-2xl font-bold">{t('admin.road.title')}</h1>
            <select value={status} onChange={e=>setStatus(e.target.value)} className="border rounded-xl px-3 py-2">
              <option value="pending">{t('admin.hazards.status.pending')}</option>
              <option value="verified">{t('admin.hazards.status.verified')}</option>
              <option value="resolved">{t('admin.hazards.status.resolved')}</option>
              <option value="rejected">{t('admin.hazards.status.rejected')}</option>
              <option value="all">{t('admin.review.all')}</option>
            </select>
          </div>
          <div className="grid lg:grid-cols-2 gap-4 mb-5">
            <section className="bg-white border rounded-2xl p-5">
              <h2 className="flex items-center gap-2 font-bold"><Building2 className="h-5 w-5 text-indigo-600"/>{t('admin.road.verifiedAuthorities')}</h2>
              {authorityLoading?<p className="mt-3 text-sm text-slate-500">{t('admin.road.loadingAuthorities')}</p>:authorityError?<p role="alert" className="mt-3 text-sm text-red-700">{authorityError}</p>:authorities.length===0?<p className="mt-3 text-sm text-slate-500">{t('admin.road.noAuthorities')}</p>:<div className="mt-3 space-y-3">
                {authorities.map(authority=>(
                  <article key={authority._id} className="border rounded-xl p-3">
                    <div className="flex justify-between gap-3">
                      <div><b>{authority.name}</b><p className="text-xs text-slate-500">{t(`admin.road.organizationType.${String(authority.organization_type).toLowerCase()}`,{defaultValue:t('admin.road.organizationType.unknown')})} • {t(`admin.road.authorityStatus.${String(authority.verification_status).toLowerCase()}`,{defaultValue:t('admin.road.unknownStatus')})}</p></div>
                    </div>
                    {authority.verification_status==='PENDING'&&<div className="mt-3 flex gap-2">
                      <button onClick={()=>verifyAuthority(authority._id,'VERIFIED')} className="bg-emerald-600 text-white rounded-lg px-3 py-2 text-xs">{t('admin.road.verify')}</button>
                      <button onClick={()=>verifyAuthority(authority._id,'REJECTED')} className="bg-red-600 text-white rounded-lg px-3 py-2 text-xs">{t('admin.hazards.reject')}</button>
                    </div>}
                    {authority.verification_status==='VERIFIED'&&<button onClick={()=>publishAuthorityUpdate(authority._id)} className="mt-3 bg-indigo-600 text-white rounded-lg px-3 py-2 text-xs">{t('admin.road.publishOfficialUpdate')}</button>}
                  </article>
                ))}
              </div>}
            </section>
            <section className="bg-white border rounded-2xl p-5">
              <h2 className="flex items-center gap-2 font-bold"><Database className="h-5 w-5 text-blue-600"/>{t('admin.road.externalSources')}</h2>
              {externalSourcesLoading?<p className="mt-3 text-sm text-slate-500">{t('admin.road.loadingSources')}</p>:externalSourcesError?<p role="alert" className="mt-3 text-sm text-red-700">{externalSourcesError}</p>:externalSources.length===0?<p className="mt-3 text-sm text-slate-500">{t('admin.road.noSources')}</p>:<div className="mt-3 space-y-2">
                {externalSources.map(source=>(
                  <article key={source._id} className="border rounded-xl p-3">
                    <b>{source.name}</b><p className="text-xs text-slate-500">{t(`admin.road.sourceType.${String(source.source_type).toLowerCase()}`,{defaultValue:t('admin.road.sourceType.unknown')})} • {t(`admin.road.sourceStatus.${String(source.status).toLowerCase()}`,{defaultValue:t('admin.road.unknownStatus')})} • {t(`admin.road.freshness.${String(source.freshness||'unknown').toLowerCase()}`,{defaultValue:t('admin.road.freshness.unknown')})}</p>
                    {source.last_successful_sync&&<p className="text-xs text-slate-500">{t('admin.road.lastSync')}: {new Date(source.last_successful_sync).toLocaleString(locale)}</p>}
                  </article>
                ))}
              </div>}
            </section>
          </div>
          {loading?<p>{t('admin.incidents.loading')}</p>:reportsError?<p role="alert" className="bg-white border border-red-200 text-red-700 rounded-2xl p-6">{reportsError}</p>:reports.length===0?
            <div className="bg-white border rounded-2xl p-10 text-center">{t('admin.road.empty')}</div>:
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
                        <p className="text-xs mt-1">{t('admin.incidents.statusLabel')}: <b>{t(`admin.road.status.${String(report.status).toLowerCase()}`,{defaultValue:t('admin.road.unknownStatus')})}</b> • {t('admin.road.reporterCount',{count:formatNumber(report.reporter_count)})} • {t('admin.road.reportCount',{count:formatNumber(report.report_count)})}</p>
                        <p className="text-xs mt-1 text-slate-500">
                          {t('admin.road.firstReported')}: {report.createdAt?new Date(report.createdAt).toLocaleString(locale):'—'} •
                          {t('admin.road.lastUpdated')}: {report.updatedAt?new Date(report.updatedAt).toLocaleString(locale):'—'}
                        </p>
                      </div>
                      {lat&&lng&&<a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} className="h-fit flex gap-2 border rounded-xl px-3 py-2 text-sm"><ExternalLink className="h-4 w-4"/>{t('admin.road.navigate')}</a>}
                    </div>
                    {lat!==undefined&&lng!==undefined&&<IncidentMap center={[lat,lng]} segment={segment}/>}
                    <div className="mt-4 space-y-3">
                      {(report.report_details||[]).map((detail:any,index:number)=>(
                        <div key={`${report._id}-detail-${index}`} className="rounded-xl border bg-slate-50 p-4">
                          <p className="text-xs font-bold text-slate-600">{t('admin.road.reportNumber',{number:formatNumber(index+1)})} • {detail.reported_at?new Date(detail.reported_at).toLocaleString(locale):'—'}</p>
                          <p className="mt-2 text-sm">{detail.note||t('admin.hazards.noNote')}</p>
                          {detail.photos?.length>0
                            ? <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                                {detail.photos.map((photo:any,photoIndex:number)=>photo.url&&<img key={`${report._id}-photo-${index}-${photoIndex}`} src={photo.url} alt={t('admin.road.reportPhotoAlt')} className="max-h-56 w-full object-contain bg-white rounded-xl"/>)}
                              </div>
                            : <p className="mt-2 text-xs text-slate-500">{t('admin.road.noPhoto')}</p>}
                        </div>
                      ))}
                    </div>
                    {(report.trust_reasons||[]).length>0&&(
                      <ul className="mt-3 text-xs bg-slate-50 rounded-xl p-3 list-disc px-7">
                        {report.trust_reasons.map((reason:string)=><li key={reason}>{t(`admin.road.trustReason.${reason.toLowerCase()}`,{defaultValue:t('admin.road.unknownTrustReason')})}</li>)}
                      </ul>
                    )}
                    {(report.review_flags||[]).includes('REPORTER_FAR_FROM_REPORTED_SPOT')&&(
                      <p role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                        {t('admin.road.reporterFarWarning')}
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {report.status==='pending'&&<button onClick={()=>updateVerificationStatus(report._id,'UNDER_REVIEW')} className="border border-amber-300 bg-amber-50 text-amber-800 rounded-xl px-3 py-2 text-sm">{t('admin.road.underReview')}</button>}
                      {report.status==='pending'&&<button onClick={()=>{const reason=window.prompt(t('admin.road.officialVerificationReason'));if(reason?.trim())action(report._id,'verify',reason)}} className="flex gap-2 bg-emerald-600 text-white rounded-xl px-3 py-2 text-sm"><CheckCircle className="h-4 w-4"/>{t('admin.road.officiallyVerify')}</button>}
                      {report.status==='pending'&&<button onClick={()=>{const reason=window.prompt(t('admin.road.rejectionReason'));if(reason!==null)action(report._id,'reject',reason)}} className="flex gap-2 bg-red-600 text-white rounded-xl px-3 py-2 text-sm"><XCircle className="h-4 w-4"/>{t('admin.hazards.reject')}</button>}
                      {['verified','in_progress'].includes(report.status)&&<button onClick={()=>{const notes=window.prompt(t('admin.road.resolutionNotes'))||'';action(report._id,'resolve',notes)}} className="flex gap-2 bg-blue-600 text-white rounded-xl px-3 py-2 text-sm"><Trash2 className="h-4 w-4"/>{t('admin.road.resolve')}</button>}
                      {report.verification_status==='OFFICIALLY_VERIFIED'&&<button onClick={()=>void renewReport(report._id)} className="border border-indigo-300 bg-indigo-50 text-indigo-800 rounded-xl px-3 py-2 text-sm">{t('admin.road.renew12h')}</button>}
                      {report.verification_status==='OFFICIALLY_VERIFIED'&&<button onClick={()=>{
                        const points=(report.affected_segment?.coordinates||[]).map(([longitude,latitude]:[number,number])=>[latitude,longitude] as [number,number]);
                        setAffectedSegment(points);
                        setDrawingReportId(drawingReportId===report._id?null:report._id);
                      }} className="border border-red-300 bg-red-50 text-red-800 rounded-xl px-3 py-2 text-sm">{t('admin.road.drawSegment')}</button>}
                      <button onClick={async()=>{const sourceId=window.prompt(t('admin.road.mergeSourcePrompt'));if(!sourceId) return;try{await axios.patch(`${API_BASE_URL}/api/public/staff/road-reports/${report._id}/merge`,{source_report_id:sourceId},config);toast.success(t('admin.road.merged'));await load();}catch(error:unknown){toast.error(getErrorMessage(error,t('admin.road.mergeError'),t));}}} className="border border-slate-300 text-slate-700 rounded-xl px-3 py-2 text-sm">{t('admin.road.mergeDuplicate')}</button>
                    </div>
                    {drawingReportId===report._id&&lat&&lng&&(
                      <div className="mt-4">
                        <p className="mb-2 text-sm text-slate-600">{t('admin.road.drawHelp')}</p>
                        <div className="h-72 overflow-hidden rounded-xl border">
                          <MapContainer center={[lat,lng]} zoom={15} style={{height:'100%',width:'100%'}}>
                            <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
                            <SegmentMapClick onPoint={point=>setAffectedSegment(points=>[...points,point])}/>
                            <Marker position={[lat,lng]}/>
                            {affectedSegment.length>1&&<Polyline positions={affectedSegment} pathOptions={{color:'#dc2626',weight:6}}/>}
                          </MapContainer>
                        </div>
                        <div className="mt-2 flex gap-2">
                          <button type="button" onClick={()=>setAffectedSegment([])} className="rounded-lg border px-3 py-2 text-sm">{t('admin.road.clearLine')}</button>
                          <button type="button" onClick={()=>void saveAffectedSegment(report._id)} disabled={affectedSegment.length<2} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{t('admin.road.saveSegment')}</button>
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
