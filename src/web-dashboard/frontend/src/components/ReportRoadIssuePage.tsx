import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { AlertTriangle, ArrowLeft, Camera, MapPin, Navigation } from 'lucide-react';
import CitizenNavbar from './CitizenNavbar';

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
  ['flooded','غمر شارع','Flooded street'],['blocked','طريق مغلق بالكامل','Completely blocked road'],
  ['damaged','طريق تالف/حفرة','Damaged road or pothole'],['debris','شجرة ساقطة أو عائق','Fallen tree or obstacle'],
  ['electric','عمود كهرباء أو سلك ساقط','Dangerous electrical pole or wire'],
  ['landslide','انهيار أرضي أو حالة طريق خطرة','Landslide or dangerous road'],
  ['other','خطر طريق آخر','Other road hazard']
] as const;

const ReportRoadIssuePage:React.FC=()=>{
  const navigate=useNavigate();
  const [language]=useState<'ar'|'en'>((localStorage.getItem('najda-language') as 'ar'|'en')||'ar');
  const [gps,setGps]=useState<{latitude:number;longitude:number;accuracy:number}|null>(null);
  const [gpsError,setGpsError]=useState('');
  const [address,setAddress]=useState<any>(null);
  const [condition,setCondition]=useState('blocked');
  const [severity,setSeverity]=useState('medium');
  const [roadName,setRoadName]=useState('');
  const [description,setDescription]=useState('');
  const [photo,setPhoto]=useState('');
  const [cameraError,setCameraError]=useState('');
  const [cameraOn,setCameraOn]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const videoRef=useRef<HTMLVideoElement>(null);
  const streamRef=useRef<MediaStream|null>(null);
  const ar=language==='ar';

  useEffect(()=>{
    requestLocation();
    return()=>stopCamera();
  },[]);

  const requestLocation=()=>{
    setGpsError('');
    if(!navigator.geolocation){
      setGpsError(ar?'الموقع الجغرافي غير مدعوم على هذا الجهاز.':'GPS is not supported by this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(async position=>{
      const current={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy};
      setGps(current);
      if(!Number.isFinite(current.accuracy)||current.accuracy>100){
        setGpsError(ar?'دقة الموقع ضعيفة ولا يُسمح بإرسال بلاغ كموقع مؤكد. انتقل لمكان مفتوح وحاول مجددًا.':'GPS accuracy is poor and this report cannot be submitted as verified location. Move outdoors and retry.');
      }
      try{
        const response=await axios.get(`${API_BASE_URL}/api/geocode/reverse`,{params:{lat:current.latitude,lon:current.longitude}});
        const data=response.data?.data;
        setAddress(data?.address_parts?{
          governorate:normalizeGovernorate(data.address_parts.state||data.address_parts.state_district||data.address_parts.county||''),
          area:data.address_parts.city||data.address_parts.town||data.address_parts.suburb||data.address_parts.village||'',
          street:data.address_parts.road||'',
          landmark:data.landmark||'',
          display:data.address||data.display_name||''
        }:null);
      }catch{
        setAddress(null);
        setGpsError(ar?'تعذر تحويل الموقع إلى عنوان مقروء. لا يمكن تأكيد الموقع حتى تتوفر بيانات عنوان موثوقة.':'The location could not be converted to a readable address. It cannot be submitted as a verified location until address data is available.');
      }
    },error=>{
      setGpsError(error.code===1?(ar?'تم رفض إذن الموقع. فعّل GPS لإرسال البلاغ.':'Location permission was denied. Enable GPS to submit this report.')
        :(ar?'الموقع غير متاح حاليًا. تحقق من GPS وحاول مجددًا.':'Location is unavailable. Check GPS and try again.'));
    },{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  };

  const startCamera=async()=>{
    setCameraError('');
    try{
      if(!navigator.mediaDevices?.getUserMedia) throw new Error('not-supported');
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      streamRef.current=stream;
      if(videoRef.current) videoRef.current.srcObject=stream;
      setCameraOn(true);
    }catch{
      setCameraError(ar?'الكاميرا غير متاحة أو فُعّل الإذن للكاميرا. البلاغ سيحتوي دليلًا أضعف بدون صورة مباشرة. لا تقترِب من خطر لالتقاط صورة.':'The camera is unavailable or permission was denied. The report will have weaker evidence without a live photo. Do not approach a hazard to take a picture.');
    }
  };
  const stopCamera=()=>{
    streamRef.current?.getTracks().forEach(track=>track.stop());
    streamRef.current=null;
    setCameraOn(false);
  };
  const capturePhoto=()=>{
    const video=videoRef.current;
    if(!video) return;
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

  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!gps) return toast.error(ar?'الموقع الجغرافي مطلوب قبل الإرسال.':'GPS location is required before submission.');
    if(gps.accuracy>100) return toast.error(ar?'دقة GPS ضعيفة جدًا. لا يمكن إرسال الموقع كموقع مؤكد.':'GPS accuracy is too poor to submit as a verified location.');
    if(!address?.display||!address.governorate) return toast.error(ar?'تعذر تأكيد عنوانك المقروء. حاول مجددًا.':'A readable address could not be confirmed. Please retry.');
    if(!roadName.trim()||description.trim().length<10) return toast.error(ar?'أدخل اسم الطريق ووصفًا واضحًا.':'Enter a road name and a clear description.');
    setSubmitting(true);
    try{
      const hash=await deviceHash();
      await axios.post(`${API_BASE_URL}/api/public/road-reports`,{
        latitude:gps.latitude,longitude:gps.longitude,gps_accuracy_m:gps.accuracy,
        captured_at:new Date().toISOString(),readable_address:address,location_name:address.area||address.street||'',
        district:address.governorate,city:address.area,road_name:roadName,condition,severity,description,
        affected_lanes:'all',traffic_status:condition==='blocked'?'completely_blocked':'slow_moving',
        photo:photo||undefined,device_hash:hash
      });
      toast.success(ar?'تم إرسال البلاغ بانتظار المراجعة.':'Report submitted and marked Pending.');
      navigate('/citizen/route-watch');
    }catch(error:any){
      toast.error(error.response?.data?.message||(ar?'تعذر إرسال البلاغ.':'Failed to submit report.'));
    }finally{setSubmitting(false);}
  };

  return(
    <div className="min-h-screen bg-slate-50 pb-24" dir={ar?'rtl':'ltr'}>
      <CitizenNavbar/>
      <div className="max-w-3xl mx-auto px-4 py-6">
        <button onClick={()=>navigate('/citizen/route-watch')} className="flex items-center gap-2 text-indigo-700 mb-5"><ArrowLeft className="h-4 w-4"/>{ar?'العودة إلى نجدة للطرق':'Back to Najda Routes'}</button>
        <div className="bg-white border rounded-3xl shadow-sm p-5 sm:p-7">
          <h1 className="text-2xl font-bold flex gap-2 items-center"><AlertTriangle className="text-red-600"/>{ar?'بلاغ عن مشكلة طريق':'Report Road Issue'}</h1>
          <p className="text-sm text-slate-500 mt-2">{ar?'سيظهر البلاغ بانتظار المراجعة ولن يُعرض كخطر مؤكد تلقائيًا.':'This report will remain Pending and will not appear as a confirmed hazard automatically.'}</p>
          <form onSubmit={submit} className="mt-6 space-y-6">
            <section className="border rounded-2xl p-4">
              <h2 className="font-bold flex items-center gap-2"><MapPin className="h-5 w-5 text-blue-600"/>{ar?'الموقع الحالي':'Current location'}</h2>
              {gps&&!gpsError&&<div className="mt-3 text-sm"><p className="font-bold">{address?.display||address?.area||address?.street||''}</p><p>{address?.governorate}{address?.area?' • '+address.area:''}</p><p className="text-xs text-slate-500 mt-1">{ar?'دقة GPS':'GPS accuracy'}: {Math.round(gps.accuracy)} m</p></div>}
              {gpsError&&<p className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{gpsError}</p>}
              {!gps&&!gpsError&&<p className="mt-3 text-sm">{ar?'جارٍ طلب إذن الموقع وقراءة موقعك الحالي...':'Requesting location permission and reading your current position...'}</p>}
              <button type="button" onClick={requestLocation} className="mt-3 text-sm border rounded-lg px-3 py-2 flex gap-2"><Navigation className="h-4 w-4"/>{ar?'إعادة تحديد الموقع':'Retry location'}</button>
            </section>

            <section>
              <label className="block text-sm font-bold mb-2">{ar?'نوع المشكلة':'Issue type'} *</label>
              <select value={condition} onChange={e=>setCondition(e.target.value)} className="w-full border rounded-xl px-3 py-3">
                {IssueTypes.map(([value,arabic,english])=><option key={value} value={value}>{ar?arabic:english}</option>)}
              </select>
            </section>
            <section className="grid sm:grid-cols-2 gap-4">
              <div><label className="block text-sm font-bold mb-2">{ar?'اسم الطريق':'Road name'} *</label><input value={roadName} onChange={e=>setRoadName(e.target.value)} className="w-full border rounded-xl px-3 py-3" required/></div>
              <div><label className="block text-sm font-bold mb-2">{ar?'درجة الخطورة':'Severity'}</label><select value={severity} onChange={e=>setSeverity(e.target.value)} className="w-full border rounded-xl px-3 py-3"><option value="low">{ar?'منخفضة':'Low'}</option><option value="medium">{ar?'متوسطة':'Medium'}</option><option value="high">{ar?'عالية':'High'}</option><option value="critical">{ar?'حرجة':'Critical'}</option></select></div>
            </section>
            <section><label className="block text-sm font-bold mb-2">{ar?'الوصف':'Description'} *</label><textarea value={description} onChange={e=>setDescription(e.target.value)} minLength={10} rows={4} className="w-full border rounded-xl px-3 py-3" required/></section>

            <section className="border rounded-2xl p-4">
              <h2 className="font-bold flex items-center gap-2"><Camera className="h-5 w-5"/>{ar?'صورة بالكاميرا المباشرة':'Live camera photo'}</h2>
              <p className="text-xs text-slate-500 mt-1">{ar?'الصورة اختيارية؛ لا نزعم أنها تثبت صحة الواقعة بشكل قطعي.':'Photo is optional; it does not guarantee report authenticity.'}</p>
              {!cameraOn&&!photo&&<button type="button" onClick={startCamera} className="mt-3 border rounded-xl px-4 py-2 text-sm">{ar?'فتح الكاميرا':'Open camera'}</button>}
              {cameraOn&&<div className="mt-3"><video ref={videoRef} autoPlay playsInline muted className="w-full rounded-xl bg-black"/><button type="button" onClick={capturePhoto} className="mt-3 bg-red-600 text-white rounded-xl px-4 py-2 text-sm">{ar?'التقاط الصورة':'Capture photo'}</button></div>}
              {photo&&<div className="mt-3"><img src={photo} alt="Captured evidence" className="w-full max-h-80 object-contain rounded-xl border"/><button type="button" onClick={()=>setPhoto('')} className="mt-2 text-sm underline">{ar?'حذف وإعادة الالتقاط':'Remove and capture again'}</button></div>}
              {cameraError&&<p className="mt-3 text-sm text-amber-800 bg-amber-50 border rounded-xl p-3">{cameraError}</p>}
            </section>
            <button type="submit" disabled={submitting||!gps||gps.accuracy>100||!address?.governorate} className="w-full rounded-xl bg-red-600 disabled:bg-slate-300 text-white py-3 font-bold">{submitting?(ar?'جارٍ الإرسال...':'Submitting...'):(ar?'إرسال البلاغ كـ Pending':'Submit as Pending')}</button>
          </form>
        </div>
      </div>
    </div>
  );
};
export default ReportRoadIssuePage;
