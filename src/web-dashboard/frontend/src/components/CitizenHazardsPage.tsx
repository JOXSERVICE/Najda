import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { ArrowRight, Camera, MapPin, X } from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import 'leaflet/dist/leaflet.css';
import CitizenNavbar from './CitizenNavbar';

type HazardType = 'flood' | 'building-collapse' | 'fire' | 'gas-leak' | 'electric' | 'road-accident';

interface MapPoint {
  lat: number;
  lng: number;
}

interface HazardOption {
  type: HazardType;
  title: string;
  icon: string;
}

interface EmergencyCall {
  number: string;
  service: string;
  safetyNote?: string;
}

const HAZARD_OPTIONS: HazardOption[] = [
  { type: 'flood', title: 'سيول وأمطار', icon: '🌧️' },
  { type: 'building-collapse', title: 'انهيار عقار', icon: '🏚️' },
  { type: 'fire', title: 'حريق', icon: '🔥' },
  { type: 'gas-leak', title: 'تسرب غاز', icon: '💨' },
  { type: 'electric', title: 'عمود أو سلك كهربا', icon: '⚡' },
  { type: 'road-accident', title: 'حادث طريق', icon: '🚗' },
];

const EMERGENCY_CALLS: Partial<Record<HazardType, EmergencyCall>> = {
  'building-collapse': { number: '180', service: 'الحماية المدنية' },
  fire: { number: '180', service: 'الحماية المدنية' },
  'gas-leak': {
    number: '129',
    service: 'طوارئ الغاز',
    safetyNote: 'اخرج الأول، وما تستخدمش الموبايل جنب التسريب.',
  },
  'road-accident': { number: '123', service: 'الإسعاف' },
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
const EGYPT_CENTER: MapPoint = { lat: 26.8206, lng: 30.8025 };
const MAX_PHOTO_LENGTH = 2_000_000;

const isHazardType = (value: string | null): value is HazardType =>
  HAZARD_OPTIONS.some((option) => option.type === value);

const isEgyptLocation = ({ lat, lng }: MapPoint) =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= 22 &&
  lat <= 32.2 &&
  lng >= 24.5 &&
  lng <= 36.9;

const markerIcon = L.divIcon({
  className: 'najda-location-pin',
  html: '<div style="width:28px;height:28px;border:3px solid white;border-radius:50% 50% 50% 0;background:#4f46e5;transform:rotate(-45deg);box-shadow:0 2px 6px #0005"></div>',
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

interface LocationPinProps {
  location: MapPoint | null;
  onSelect: (location: MapPoint) => void;
}

const LocationPin: React.FC<LocationPinProps> = ({ location, onSelect }) => {
  const map = useMap();

  useEffect(() => {
    if (location) {
      map.flyTo([location.lat, location.lng], Math.max(map.getZoom(), 15));
    }
  }, [location, map]);

  useMapEvents({
    click(event) {
      onSelect({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });

  if (!location) return null;

  return (
    <Marker
      position={[location.lat, location.lng]}
      icon={markerIcon}
      draggable
      eventHandlers={{
        dragend(event) {
          const point = (event.target as L.Marker).getLatLng();
          onSelect({ lat: point.lat, lng: point.lng });
        },
      }}
    />
  );
};

const CitizenHazardsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get('type');
  const [type, setType] = useState<HazardType>(isHazardType(initialType) ? initialType : 'flood');
  const [location, setLocation] = useState<MapPoint | null>(null);
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [note, setNote] = useState('');
  const [waterEnteredHome, setWaterEnteredHome] = useState<boolean | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const geocodeRequestRef = useRef(0);
  const locationRequestRef = useRef(0);
  const initialLocationRequestedRef = useRef(false);
  const addressEditedRef = useRef(false);

  useEffect(() => {
    const requestedType = searchParams.get('type');
    setType(isHazardType(requestedType) ? requestedType : 'flood');
  }, [searchParams]);

  useEffect(() => {
    if (!location) return;
    const requestId = ++geocodeRequestRef.current;
    setGeocoding(true);
    axios.get(`${API_BASE_URL}/api/geocode/reverse`, {
      params: { lat: location.lat, lon: location.lng, fresh: true },
      timeout: 10000,
    }).then((response) => {
      if (requestId !== geocodeRequestRef.current || addressEditedRef.current) return;
      const data = response.data.data;
      if (typeof data?.address === 'string') {
        if (response.data.success) setAddress(data.address);
        return;
      }
      const parts = [
        data?.address_parts?.road || data?.address?.road,
        data?.address_parts?.neighbourhood || data?.address_parts?.suburb || data?.address_parts?.hamlet || data?.address?.neighbourhood || data?.address?.suburb,
        data?.address_parts?.village || data?.address_parts?.hamlet || data?.address_parts?.suburb || data?.address_parts?.town || data?.address_parts?.city ||
          data?.address?.village || data?.address?.hamlet || data?.address?.suburb || data?.address?.town || data?.address?.city,
        data?.address_parts?.state_district || data?.address_parts?.county || data?.address?.state_district,
      ].filter((part): part is string => typeof part === 'string' && part.length > 0);
      if (response.data.success && parts.length > 0) setAddress(parts.join('، '));
    }).catch((error: unknown) => {
      if (requestId === geocodeRequestRef.current) {
        console.warn('Arabic reverse geocoding unavailable:', error);
      }
    }).finally(() => {
      if (requestId === geocodeRequestRef.current) setGeocoding(false);
    });

    return () => {
      geocodeRequestRef.current += 1;
    };
  }, [location]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
    }
  }, [cameraOpen]);

  useEffect(() => () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const selectLocation = useCallback((point: MapPoint) => {
    if (!isEgyptLocation(point)) {
      toast.error('اختار موقعًا داخل مصر');
      return;
    }
    locationRequestRef.current += 1;
    setLocation(point);
    setAddress('');
    addressEditedRef.current = false;
  }, []);

  const useCurrentLocation = useCallback(() => {
    const requestId = ++locationRequestRef.current;
    geocodeRequestRef.current += 1;
    setLocation(null);
    setAddress('');
    setLandmark('');
    setGeocoding(false);
    setLocating(true);
    addressEditedRef.current = false;
    if (!navigator.geolocation) {
      setLocating(false);
      toast.error('تحديد الموقع غير متاح على هذا الجهاز');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (requestId !== locationRequestRef.current) return;
        setLocating(false);
        selectLocation({ lat: coords.latitude, lng: coords.longitude });
      },
      (error) => {
        if (requestId !== locationRequestRef.current) return;
        setLocating(false);
        console.warn('Location permission unavailable:', error.message);
        toast.error(error.code === error.PERMISSION_DENIED
          ? 'تم رفض إذن الموقع. فعّل الإذن أو حرّك العلامة على الخريطة.'
          : error.code === error.TIMEOUT
            ? 'انتهت مهلة تحديد الموقع. حاول مجددًا أو حرّك العلامة على الخريطة.'
            : 'تعذر تحديد موقعك. تحقق من GPS أو حرّك العلامة على الخريطة.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, [selectLocation]);

  useEffect(() => {
    if (initialLocationRequestedRef.current) return;
    initialLocationRequestedRef.current = true;
    useCurrentLocation();
  }, [useCurrentLocation]);

  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraOpen(false);
  };

  const openCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('الكاميرا المباشرة غير متاحة في هذا المتصفح');
      return;
    }
    try {
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      setCameraOpen(true);
    } catch (error) {
      console.error('Camera access error:', error);
      toast.error('تعذر فتح الكاميرا. يمكنك إرسال البلاغ من غير صورة.');
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      toast.error('الكاميرا لم تصبح جاهزة بعد');
      return;
    }
    const scale = Math.min(1, 1280 / video.videoWidth, 1280 / video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      toast.error('تعذر تجهيز الصورة');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const capturedPhoto = canvas.toDataURL('image/jpeg', 0.72);
    if (capturedPhoto.length > MAX_PHOTO_LENGTH) {
      toast.error('الصورة كبيرة. حاول التقاطها مرة أخرى.');
      return;
    }
    setPhoto(capturedPhoto);
    stopCamera();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!location || !isEgyptLocation(location)) {
      toast.error('حدد مكان البلاغ داخل مصر على الخريطة');
      return;
    }
    if (!address.trim() || !landmark.trim()) {
      toast.error('اكتب العنوان وأقرب علامة مميزة للمكان');
      return;
    }
    if (type === 'flood' && waterEnteredHome === null) {
      toast.error('جاوب على سؤال دخول المياه إلى البيت');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_BASE_URL}/api/hazards`, {
        type,
        location,
        address: address.trim(),
        landmark: landmark.trim(),
        water_entered_home: type === 'flood' ? waterEnteredHome : null,
        note: note.trim(),
        photo,
      });
      if (!response.data.success) throw new Error(response.data.message || 'تعذر إرسال البلاغ');
      toast.success('تم إرسال البلاغ للمراجعة');
      setNote('');
      setLandmark('');
      setWaterEnteredHome(null);
      setPhoto(null);
    } catch (error) {
      console.error('Hazard report submission error:', error);
      toast.error(
        axios.isAxiosError(error)
          ? error.response?.data?.message || 'تعذر إرسال البلاغ'
          : error instanceof Error ? error.message : 'تعذر إرسال البلاغ'
      );
    } finally {
      setLoading(false);
    }
  };

  const selectedHazard = HAZARD_OPTIONS.find((option) => option.type === type)!;
  const emergencyCall = EMERGENCY_CALLS[type];

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50">
      <CitizenNavbar />
      <main className="max-w-3xl mx-auto px-4 py-6 sm:py-8 space-y-5">
        {emergencyCall && (
          <section className="rounded-2xl border border-red-200 bg-red-50 p-4 sm:p-5">
            {emergencyCall.safetyNote && (
              <p className="mb-3 text-base font-extrabold text-red-900">{emergencyCall.safetyNote}</p>
            )}
            <a
              href={`tel:${emergencyCall.number}`}
              className="flex items-center justify-between rounded-xl bg-red-600 px-4 py-3.5 font-bold text-white shadow-sm transition hover:bg-red-700"
            >
              <span>اتصل بـ {emergencyCall.service}</span>
              <span dir="ltr">{emergencyCall.number}</span>
            </a>
            <p className="mt-2 text-xs text-red-800">نجدة لا ترسل خدمات الطوارئ الرسمية.</p>
          </section>
        )}

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <span className="text-3xl" aria-hidden="true">{selectedHazard.icon}</span>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">الإبلاغ عن {selectedHazard.title}</h1>
              <p className="mt-1 text-sm text-slate-500">البلاغ يراجعه الفريق قبل ظهوره على الخريطة.</p>
            </div>
          </div>

          <label className="mb-5 block text-sm font-semibold text-slate-700">
            نوع البلاغ
            <select
              value={type}
              onChange={(event) => {
                if (isHazardType(event.target.value)) {
                  setType(event.target.value);
                  setWaterEnteredHome(null);
                }
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3"
            >
              {HAZARD_OPTIONS.map((option) => (
                <option key={option.type} value={option.type}>{option.title}</option>
              ))}
            </select>
          </label>

          {type === 'electric' && (
            <p className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-900">
              ما تلمسش العمود أو السلك، وابعد عنهم وعن أي مياه حواليهم.
            </p>
          )}

          {type === 'flood' && (
            <fieldset className="mb-5">
              <legend className="mb-2 text-sm font-semibold text-slate-800">المية دخلت البيت؟</legend>
              <div className="grid grid-cols-2 gap-2">
                {[true, false].map((answer) => (
                  <button
                    key={String(answer)}
                    type="button"
                    aria-pressed={waterEnteredHome === answer}
                    onClick={() => setWaterEnteredHome(answer)}
                    className={`rounded-xl border px-4 py-3 font-semibold ${
                      waterEnteredHome === answer
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {answer ? 'أيوه، دخلت' : 'لأ'}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <section aria-labelledby="location-heading">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                  <h2 id="location-heading" className="font-bold text-slate-900">مكان البلاغ</h2>
                  <p className="text-xs text-slate-500">حرّك العلامة أو اضغط على الخريطة لتحديد المكان.</p>
                </div>
                <button
                  type="button"
                  onClick={useCurrentLocation}
                  disabled={locating}
                  className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 disabled:opacity-50"
                >
                  {locating ? 'جارٍ تحديد الموقع...' : 'إعادة تحديد موقعي'}
                </button>
              </div>
              <div className="h-64 overflow-hidden rounded-2xl border border-slate-200">
                <MapContainer
                  center={[EGYPT_CENTER.lat, EGYPT_CENTER.lng]}
                  zoom={12}
                  className="h-full w-full"
                  scrollWheelZoom
                >
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  />
                  <LocationPin location={location} onSelect={selectLocation} />
                </MapContainer>
              </div>
              <p className="mt-2 flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="h-3.5 w-3.5" />
                {location ? 'تم تحديد الموقع داخل مصر' : 'حدد الموقع على الخريطة أو استخدم موقعك الحالي'}
              </p>
            </section>

            <label className="block text-sm font-semibold text-slate-700">
              العنوان بالعربي
              <input
                required
                maxLength={250}
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value);
                  addressEditedRef.current = true;
                }}
                placeholder={geocoding ? 'جارٍ البحث عن العنوان...' : 'مثال: شارع التحرير، الدقي، الجيزة'}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <label className="block text-sm font-semibold text-slate-700">
              أقرب علامة مميزة
              <input
                required
                maxLength={150}
                value={landmark}
                onChange={(event) => setLandmark(event.target.value)}
                placeholder="مثال: بجوار محطة المترو أو أمام المدرسة"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <section aria-label="Optional live photo">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-700">صورة مباشرة (اختياري)</p>
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setPhoto(null);
                  }}
                  className="text-xs font-semibold text-slate-600 underline"
                >
                  من غير صورة
                </button>
              </div>
              {photo ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                  <img src={photo} alt="معاينة الصورة الملتقطة" className="h-16 w-16 rounded-lg object-cover" />
                  <span className="flex-1 text-sm text-slate-700">تم التقاط الصورة</span>
                  <button type="button" onClick={() => setPhoto(null)} aria-label="إزالة الصورة" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : cameraOpen ? (
                <div className="space-y-2">
                  <video ref={videoRef} autoPlay playsInline className="max-h-72 w-full rounded-xl bg-slate-900 object-contain" />
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={capturePhoto} className="rounded-xl bg-indigo-600 px-4 py-3 font-bold text-white">التقط الصورة</button>
                    <button type="button" onClick={stopCamera} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700">إغلاق الكاميرا</button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openCamera}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Camera className="h-4 w-4" />
                  افتح الكاميرا لالتقاط صورة
                </button>
              )}
            </section>

            <label className="block text-sm font-semibold text-slate-700">
              ملاحظة قصيرة (اختياري)
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={300}
                rows={3}
                placeholder="تفاصيل تساعد الفريق على فهم الخطر"
                className="mt-1 w-full resize-y rounded-xl border border-slate-300 px-3 py-3"
              />
            </label>

            <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              بيانات البلاغ يراجعها الفريق المختص، ولا تُعرض للناس قبل التحقق. نجدة لا ترسل خدمات الطوارئ الرسمية.
            </p>
            <button
              disabled={loading}
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3.5 font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? 'جارٍ الإرسال...' : 'إرسال البلاغ للمراجعة'}
              {!loading && <ArrowRight className="h-4 w-4 rotate-180" />}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};

export default CitizenHazardsPage;
