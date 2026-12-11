import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { AlertTriangle, ArrowLeft, Camera, Globe2 } from 'lucide-react';
import SharedLocationPicker, { SelectedLocation } from './SharedLocationPicker';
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
  ['accident','حادث طريق','Road accident'],
  ['closed','طريق مغلق','Road closure'],
  ['flooded','غمر شارع','Flooded street'],['blocked','طريق مغلق بالكامل','Completely blocked road'],
  ['damaged','طريق تالف/حفرة','Damaged road or pothole'],['debris','شجرة ساقطة أو عائق','Fallen tree or obstacle'],
  ['construction','إنشاءات أو صيانة','Construction or maintenance'],
  ['traffic','تعطل مروري','Traffic disruption'],
  ['electric','عمود كهرباء أو سلك ساقط','Dangerous electrical pole or wire'],
  ['landslide','انهيار أرضي أو حالة طريق خطرة','Landslide or dangerous road'],
  ['other','خطر طريق آخر','Other road hazard']
] as const;

const ReportRoadIssuePage:React.FC=()=>{
  const navigate=useNavigate();
  const [language,setLanguage]=useState<'ar'|'en'>((localStorage.getItem('najda-language') as 'ar'|'en')||'ar');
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
  const ar=language==='ar';

  useEffect(()=>{
    localStorage.setItem('najda-language',language);
    document.documentElement.lang=language;
    document.documentElement.dir=ar?'rtl':'ltr';
  },[language,ar]);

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
    if(!video||video.readyState<2||!video.videoWidth||!video.videoHeight){
      setCameraError(ar?'الكاميرا لم تصبح جاهزة بعد. انتظر ثانية ثم أعد الالتقاط.':'The camera is not ready yet. Wait a moment and capture again.');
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
    if(!location) return toast.error(ar?'حدد موقع البلاغ من الخريطة أو ابحث عن المكان.':'Choose the report location on the map or search for a place.');
    const governorate=normalizeGovernorate(location.address.governorate);
    if(!location.address.display||!governorate) return toast.error(ar?'أدخل عنوانًا مقروءًا واختر المحافظة.':'Enter a readable address and select the governorate.');
    if(!roadName.trim()||description.trim().length<10) return toast.error(ar?'أدخل اسم الطريق ووصفًا واضحًا.':'Enter a road name and a clear description.');
    setSubmitting(true);
    try{
      const citizenToken=localStorage.getItem('citizen_token');
      if(!citizenToken){
        toast.error(ar?'يجب تسجيل الدخول أولًا لإرسال بلاغ طريق.':'Sign in before submitting a road incident.');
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
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold flex gap-2 items-center"><AlertTriangle className="text-red-600"/>{ar?'بلاغ عن مشكلة طريق':'Report Road Issue'}</h1>
            <button type="button" onClick={()=>setLanguage(ar?'en':'ar')} className="flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm font-bold">
              <Globe2 className="h-4 w-4"/>{ar?'English':'العربية'}
            </button>
          </div>
          <p className="text-sm text-slate-500 mt-2">{ar?'سيظهر البلاغ بانتظار المراجعة ولن يُعرض كخطر مؤكد تلقائيًا.':'This report will remain Pending and will not appear as a confirmed hazard automatically.'}</p>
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
              <label className="block text-sm font-bold mb-2">{ar?'نوع المشكلة':'Issue type'} *</label>
              <select value={condition} onChange={e=>setCondition(e.target.value)} className="w-full border rounded-xl px-3 py-3">
                {IssueTypes.map(([value,arabic,english])=><option key={value} value={value}>{ar?arabic:english}</option>)}
              </select>
            </section>
            <section className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold mb-2">{ar?'اسم الطريق':'Road name'} *</label>
                <input
                  value={roadName}
                  onChange={e=>{roadNameEditedRef.current=true;setRoadName(e.target.value);}}
                  className={`w-full border rounded-xl px-3 py-3 ${submittedAttempt&&!roadName.trim()?'border-red-500 bg-red-50':'border-slate-300'}`}
                  placeholder={ar?'مثال: طريق القاهرة الإسكندرية الصحراوي':'Example: Cairo-Alexandria Desert Road'}
                  aria-invalid={submittedAttempt&&!roadName.trim()}
                  required
                />
                {submittedAttempt&&!roadName.trim()&&<p className="mt-1 text-xs text-red-700">{ar?'اسم الطريق مطلوب.':'Road name is required.'}</p>}
              </div>
              <div><label className="block text-sm font-bold mb-2">{ar?'درجة الخطورة':'Severity'}</label><select value={severity} onChange={e=>setSeverity(e.target.value)} className="w-full border rounded-xl px-3 py-3"><option value="low">{ar?'منخفضة':'Low'}</option><option value="medium">{ar?'متوسطة':'Medium'}</option><option value="high">{ar?'عالية':'High'}</option><option value="critical">{ar?'حرجة':'Critical'}</option></select></div>
            </section>
            <section className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold mb-2">{ar?'الاتجاه':'Direction'}</label>
                <input value={direction} onChange={e=>setDirection(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-3" placeholder={ar?'مثال: اتجاه القاهرة':'Example: toward Cairo'} />
              </div>
              <div>
                <label className="block text-sm font-bold mb-2">{ar?'المقطع المتأثر':'Affected section'}</label>
                <input value={affectedSection} onChange={e=>setAffectedSection(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-3" placeholder={ar?'مثال: الكيلو 40-42':'Example: km 40-42'} />
              </div>
              <div>
                <label className="block text-sm font-bold mb-2">{ar?'مدى التأثر':'Affected extent'}</label>
                <select value={affectedExtent} onChange={e=>setAffectedExtent(e.target.value as 'unknown'|'partial'|'complete')} className="w-full border border-slate-300 rounded-xl px-3 py-3">
                  <option value="unknown">{ar?'غير محدد':'Unknown'}</option>
                  <option value="partial">{ar?'جزئي':'Partial'}</option>
                  <option value="complete">{ar?'كامل':'Complete'}</option>
                </select>
              </div>
            </section>
            <section>
              <label className="block text-sm font-bold mb-2">{ar?'الوصف':'Description'} *</label>
              <textarea
                value={description}
                onChange={e=>setDescription(e.target.value)}
                minLength={10}
                rows={4}
                className={`w-full border rounded-xl px-3 py-3 ${submittedAttempt&&description.trim().length<10?'border-red-500 bg-red-50':'border-slate-300'}`}
                placeholder={ar?'اكتب ما حدث، مثل عدد الحارات المتأثرة أو طبيعة العائق...':'Describe what happened, affected lanes, or the type of obstruction...'}
                aria-invalid={submittedAttempt&&description.trim().length<10}
                required
              />
              {submittedAttempt&&description.trim().length<10&&<p className="mt-1 text-xs text-red-700">{ar?'اكتب وصفًا واضحًا لا يقل عن 10 أحرف.':'Write a clear description of at least 10 characters.'}</p>}
            </section>

            <section className="border rounded-2xl p-4">
              <h2 className="font-bold flex items-center gap-2"><Camera className="h-5 w-5"/>{ar?'صورة بالكاميرا المباشرة':'Live camera photo'}</h2>
              <p className="text-xs text-slate-500 mt-1">{ar?'الصورة اختيارية؛ لا نزعم أنها تثبت صحة الواقعة بشكل قطعي.':'Photo is optional; it does not guarantee report authenticity.'}</p>
              {!cameraOn&&!photo&&<button type="button" onClick={startCamera} className="mt-3 border rounded-xl px-4 py-2 text-sm">{ar?'فتح الكاميرا':'Open camera'}</button>}
              {cameraOn&&<div className="mt-3"><video ref={videoRef} autoPlay playsInline muted className="w-full rounded-xl bg-black"/><button type="button" onClick={capturePhoto} className="mt-3 bg-red-600 text-white rounded-xl px-4 py-2 text-sm">{ar?'التقاط الصورة':'Capture photo'}</button></div>}
              {photo&&<div className="mt-3"><img src={photo} alt="Captured evidence" className="w-full max-h-80 object-contain rounded-xl border"/><button type="button" onClick={()=>setPhoto('')} className="mt-2 text-sm underline">{ar?'حذف وإعادة الالتقاط':'Remove and capture again'}</button></div>}
              {cameraError&&<p className="mt-3 text-sm text-amber-800 bg-amber-50 border rounded-xl p-3">{cameraError}</p>}
            </section>
            <button
              type="submit"
              disabled={submitting||!location||!normalizeGovernorate(location.address.governorate)||!location.address.display||!roadName.trim()||description.trim().length<10}
              className="w-full rounded-xl bg-red-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white py-3 font-bold"
            >
              {submitting?(ar?'جارٍ الإرسال...':'Submitting...'):(ar?'إرسال البلاغ كـ Pending':'Submit as Pending')}
            </button>
            {(!roadName.trim()||description.trim().length<10)&&(
              <p className="text-center text-xs text-slate-500">
                {ar?'أكمل اسم الطريق والوصف قبل الإرسال.':'Complete the road name and description before submitting.'}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
export default ReportRoadIssuePage;
