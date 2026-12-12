import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { AlertTriangle, ArrowLeft, Camera } from 'lucide-react';
import SharedLocationPicker, { SelectedLocation } from './SharedLocationPicker';
import CitizenNavbar from './CitizenNavbar';
import { useTranslation } from 'react-i18next';

const API_BASE_URL=import.meta.env.VITE_API_BASE_URL||'http://localhost:5000';
const governoratePairs=[
  ['Alexandria','الإسكندرية','alexandria'],['Aswan','أسوان','aswan'],['Asyut','أسيوط','asyut'],
  ['Beheira','البحيرة','beheira'],['Beni Suef','بني سويف','beni suef'],['Cairo','القاهرة','cairo'],
  ['Dakahlia','الدقهلية','dakahlia'],['Damietta','دمياط','damietta'],['Faiyum','الفيوم','faiyum'],
  ['Gharbia','الغربية','gharbia'],['Giza','الجيزة','giza'],['Ismailia','الإسماعيلية','ismailia'],
  ['Kafr El Sheikh','كفر الشيخ','kafr el sheikh'],['Luxor','الأقصر','luxor'],['Matrouh','مطروح','matrouh'],
  ['Minya','المنيا','minya'],['Monufia','المنوفية','monufia'],['New Valley','الوادي الجديد','new valley'],
  ['North Sinai','شمال سيناء','north sinai'],['Port Said','بور سعيد','port said'],['Qalyubia','القليوبية','qalyubia'],
  ['Qena','قنا','qena'],['Red Sea','البحر الأحمر','red sea'],['Sharqia','الشرقية','sharqia'],
  ['Sohag','سوهاج','sohag'],['South Sinai','جنوب سيناء','south sinai'],['Suez','السويس','suez']
] as const;

const normalizeGovernorate=(value:string)=>{
  const normalized=value.trim().toLowerCase();
  const found=governoratePairs.find(([,ar,en])=>normalized.includes(ar)||normalized.includes(en));
  return found?.[0]||'';
};

const IssueTypes=[
  ['accident','citizen.road.accident'],
  ['closed','citizen.road.closed'],
  ['flooded','citizen.road.flooded'],
  ['blocked','citizen.road.blocked'],
  ['damaged','citizen.road.damaged'],
  ['debris','citizen.road.debris'],
  ['construction','citizen.road.construction'],
  ['traffic','citizen.road.traffic'],
  ['electric','citizen.road.electric'],
  ['landslide','citizen.road.landslide'],
  ['other','citizen.road.other']
] as const;

const ReportRoadIssuePage:React.FC=()=>{
  const navigate=useNavigate();
  const { t, i18n } = useTranslation();
  const language=i18n.resolvedLanguage==='en'?'en':'ar';
  const [location,setLocation]=useState<SelectedLocation|null>(null);
  const [condition,setCondition]=useState('blocked');
  const [severity,setSeverity]=useState('medium');
  const [roadName,setRoadName]=useState('');
  const [description,setDescription]=useState('');
  const [direction,setDirection]=useState('');
  const [affectedSection,setAffectedSection]=useState('');
  const [affectedExtent,setAffectedExtent]=useState<'unknown'|'partial'|'complete'>('unknown');
  const [photo,setPhoto]=useState('');
  const [cameraError,setCameraError]=useState('');
  const [cameraOn,setCameraOn]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const [submittedAttempt,setSubmittedAttempt]=useState(false);
  const videoRef=useRef<HTMLVideoElement>(null);
  const streamRef=useRef<MediaStream|null>(null);
  const roadNameEditedRef=useRef(false);
  useEffect(()=>()=>stopCamera(),[]);

  const startCamera=async()=>{
    setCameraError('');
    try{
      if(!navigator.mediaDevices?.getUserMedia) throw new Error('not-supported');
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      streamRef.current=stream;
      if(videoRef.current){
        videoRef.current.srcObject=stream;
        await videoRef.current.play().catch(()=>undefined);
      }
      setCameraOn(true);
    }catch{
      setCameraError(t('citizen.road.cameraUnavailable'));
    }
  };
  const stopCamera=()=>{
    streamRef.current?.getTracks().forEach(track=>track.stop());
    streamRef.current=null;
    setCameraOn(false);
  };
  const capturePhoto=()=>{
    const video=videoRef.current;
    if(!video||video.readyState<2||!video.videoWidth||!video.videoHeight){
      setCameraError(t('citizen.road.cameraNotReady'));
      return;
    }
    const canvas=document.createElement('canvas');
    canvas.width=video.videoWidth||1280; canvas.height=video.videoHeight||720;
    const ctx=canvas.getContext('2d');
    if(!ctx) return;
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/jpeg',0.82);
    setPhoto(data);
    stopCamera();
  };

  const deviceHash=async()=>{
    const seed=`${navigator.userAgent}|${navigator.language}|${screen.width}x${screen.height}`;
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed));
    return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
  };

  const getReporterPosition=():Promise<{latitude:number;longitude:number;accuracy:number}|undefined>=>new Promise(resolve=>{
    if(!navigator.geolocation){
      resolve(undefined);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({coords})=>resolve({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy}),
      ()=>resolve(undefined),
      {enableHighAccuracy:true,maximumAge:0,timeout:5000}
    );
  });

  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    setSubmittedAttempt(true);
    if(!location) return toast.error(t('citizen.road.submitLocation'));
    const governorate=normalizeGovernorate(location.address.governorate);
    if(!location.address.display||!governorate) return toast.error(t('citizen.road.addressRequired'));
    if(!roadName.trim()||description.trim().length<10) return toast.error(t('citizen.road.nameDescriptionRequired'));
    setSubmitting(true);
    try{
      const citizenToken=localStorage.getItem('citizen_token');
      if(!citizenToken){
        toast.error(t('citizen.road.loginRequired'));
        navigate('/citizen/login');
        return;
      }
      const hash=await deviceHash();
      const reporterPosition=location.source==='gps'
        ? {latitude:location.latitude,longitude:location.longitude,accuracy:location.accuracy||undefined}
        : await getReporterPosition();
      await axios.post(`${API_BASE_URL}/api/public/road-reports`,{
        latitude:location.latitude,longitude:location.longitude,
        reporter_position:reporterPosition,
        location_source:location.source,
        language,
        gps_accuracy_m:location.source==='gps'?location.accuracy:undefined,
        captured_at:location.capturedAt?new Date(location.capturedAt).toISOString():undefined,
        readable_address:{...location.address,governorate},location_name:location.address.area||location.address.landmark||location.address.street||'',
        district:governorate,city:location.address.area,road_name:roadName,condition,severity,description,
        affected_lanes:'all',traffic_status:condition==='blocked'?'completely_blocked':'slow_moving',
        direction,direction_affected:affectedSection,affected_section:affectedSection,affected_extent:affectedExtent,
        photo:photo||undefined,device_hash:hash
      },{headers:{Authorization:`Bearer ${citizenToken}`}});
      toast.success(t('citizen.road.submitted'));
      navigate('/citizen/route-watch');
    }catch(error:unknown){
      console.error('Road report submission failed:', error);
      const code=axios.isAxiosError(error)
        ? error.response?.data?.messageCode||error.response?.data?.code
        : null;
      toast.error(typeof code==='string'
        ? t(`server.${code}`,{defaultValue:t('citizen.road.reportError')})
        : t('citizen.road.reportError'));
    }finally{setSubmitting(false);}
  };

  return(
    <div className="min-h-screen bg-slate-50 pb-24">
      <CitizenNavbar/>
      <div className="max-w-3xl mx-auto px-4 py-6">
        <button onClick={()=>navigate('/citizen/route-watch')} className="flex items-center gap-2 text-indigo-700 mb-5"><ArrowLeft className="h-4 w-4 rtl:rotate-180"/>{t('citizen.road.back')}</button>
        <div className="bg-white border rounded-3xl shadow-sm p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold flex gap-2 items-center"><AlertTriangle className="text-red-600"/>{t('citizen.routes.report')}</h1>
          </div>
          <p className="text-sm text-slate-500 mt-2">{t('citizen.road.pendingNotice')}</p>
          <form onSubmit={submit} className="mt-6 space-y-6">
            <SharedLocationPicker
              language={language}
              value={location}
              onChange={(selected) => {
                setLocation(selected);
                if(!roadNameEditedRef.current) setRoadName(selected.address.street);
              }}
            />

            <section>
              <label className="block text-sm font-bold mb-2">{t('citizen.road.issueType')} *</label>
              <select value={condition} onChange={e=>setCondition(e.target.value)} className="w-full border rounded-xl px-3 py-3">
                {IssueTypes.map(([value,key])=><option key={value} value={value}>{t(key)}</option>)}
              </select>
            </section>
            <section className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold mb-2">{t('citizen.road.roadName')} *</label>
                <input
                  value={roadName}
                  onChange={e=>{roadNameEditedRef.current=true;setRoadName(e.target.value);}}
                  className={`w-full border rounded-xl px-3 py-3 ${submittedAttempt&&!roadName.trim()?'border-red-500 bg-red-50':'border-slate-300'}`}
                  placeholder={t('citizen.road.roadNamePlaceholder')}
                  aria-invalid={submittedAttempt&&!roadName.trim()}
                  required
                />
                {submittedAttempt&&!roadName.trim()&&<p className="mt-1 text-xs text-red-700">{t('citizen.road.nameRequired')}</p>}
              </div>
              <div><label className="block text-sm font-bold mb-2">{t('citizen.road.severity')}</label><select value={severity} onChange={e=>setSeverity(e.target.value)} className="w-full border rounded-xl px-3 py-3"><option value="low">{t('citizen.road.low')}</option><option value="medium">{t('citizen.road.medium')}</option><option value="high">{t('citizen.road.high')}</option><option value="critical">{t('citizen.road.critical')}</option></select></div>
            </section>
            <section className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold mb-2">{t('citizen.road.direction')}</label>
                <input value={direction} onChange={e=>setDirection(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-3" placeholder={t('citizen.road.directionPlaceholder')} />
              </div>
              <div>
                <label className="block text-sm font-bold mb-2">{t('citizen.road.affectedSection')}</label>
                <input value={affectedSection} onChange={e=>setAffectedSection(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-3" placeholder={t('citizen.road.sectionPlaceholder')} />
              </div>
              <div>
                <label className="block text-sm font-bold mb-2">{t('citizen.road.affectedExtent')}</label>
                <select value={affectedExtent} onChange={e=>setAffectedExtent(e.target.value as 'unknown'|'partial'|'complete')} className="w-full border border-slate-300 rounded-xl px-3 py-3">
                  <option value="unknown">{t('citizen.road.unknown')}</option>
                  <option value="partial">{t('citizen.road.partial')}</option>
                  <option value="complete">{t('citizen.road.complete')}</option>
                </select>
              </div>
            </section>
            <section>
              <label className="block text-sm font-bold mb-2">{t('citizen.road.description')} *</label>
              <textarea
                value={description}
                onChange={e=>setDescription(e.target.value)}
                minLength={10}
                rows={4}
                className={`w-full border rounded-xl px-3 py-3 ${submittedAttempt&&description.trim().length<10?'border-red-500 bg-red-50':'border-slate-300'}`}
                placeholder={t('citizen.road.descriptionPlaceholder')}
                aria-invalid={submittedAttempt&&description.trim().length<10}
                required
              />
              {submittedAttempt&&description.trim().length<10&&<p className="mt-1 text-xs text-red-700">{t('citizen.road.descriptionRequired')}</p>}
            </section>

            <section className="border rounded-2xl p-4">
              <h2 className="font-bold flex items-center gap-2"><Camera className="h-5 w-5"/>{t('citizen.road.cameraPhoto')}</h2>
              <p className="text-xs text-slate-500 mt-1">{t('citizen.road.photoAuthenticity')}</p>
              {!cameraOn&&!photo&&<button type="button" onClick={startCamera} className="mt-3 border rounded-xl px-4 py-2 text-sm">{t('citizen.road.openCamera')}</button>}
              {cameraOn&&<div className="mt-3"><video ref={videoRef} autoPlay playsInline muted className="w-full rounded-xl bg-black"/><button type="button" onClick={capturePhoto} className="mt-3 bg-red-600 text-white rounded-xl px-4 py-2 text-sm">{t('citizen.road.capturePhoto')}</button></div>}
              {photo&&<div className="mt-3"><img src={photo} alt={t('citizen.road.photoPreview')} className="w-full max-h-80 object-contain rounded-xl border"/><button type="button" onClick={()=>setPhoto('')} className="mt-2 text-sm underline">{t('citizen.road.removePhoto')}</button></div>}
              {cameraError&&<p className="mt-3 text-sm text-amber-800 bg-amber-50 border rounded-xl p-3">{cameraError}</p>}
            </section>
            <button
              type="submit"
              disabled={submitting||!location||!normalizeGovernorate(location.address.governorate)||!location.address.display||!roadName.trim()||description.trim().length<10}
              className="w-full rounded-xl bg-red-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white py-3 font-bold"
            >
              {submitting?t('citizen.hazards.submitting'):t('citizen.road.submitAsPending')}
            </button>
            {(!roadName.trim()||description.trim().length<10)&&(
              <p className="text-center text-xs text-slate-500">
                {t('citizen.road.submitMissingFields')}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
export default ReportRoadIssuePage;
