import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, MapPin, AlertCircle, ArrowLeft, CheckCircle, ChevronDown, ChevronUp, User, Users, Home } from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { citizenAuthService } from '../services/citizenAuthService';
import CitizenNavbar from './CitizenNavbar';
import { useTranslation } from 'react-i18next';

interface Location {
  lat: number;
  lng: number;
}

const CitizenSOSPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
  const [location, setLocation] = useState<Location | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  // Contact Information (Optional)
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  
  // Location Details (Optional)
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [district, setDistrict] = useState('');
  
  // Emergency Details (Optional)
  const [emergencyType, setEmergencyType] = useState('');
  const [numberOfPeople, setNumberOfPeople] = useState('');
  const [hasChildren, setHasChildren] = useState(false);
  const [hasElderly, setHasElderly] = useState(false);
  const [hasDisabled, setHasDisabled] = useState(false);
  const [hasMedical, setHasMedical] = useState(false);
  
  // Current Situation (Optional)
  const [waterLevel, setWaterLevel] = useState('');
  const [safeDuration, setSafeDuration] = useState('');
  const [buildingType, setBuildingType] = useState('');
  const [floorLevel, setFloorLevel] = useState('');
  
  // Resources (Optional)
  const [hasFood, setHasFood] = useState(false);
  const [hasWater, setHasWater] = useState(false);
  const [hasPower, setHasPower] = useState(false);
  const [batteryPercent, setBatteryPercent] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);

  const districts = [
    ['Alexandria', 'الإسكندرية'], ['Aswan', 'أسوان'], ['Asyut', 'أسيوط'], ['Beheira', 'البحيرة'],
    ['Beni Suef', 'بني سويف'], ['Cairo', 'القاهرة'], ['Dakahlia', 'الدقهلية'], ['Damietta', 'دمياط'],
    ['Faiyum', 'الفيوم'], ['Gharbia', 'الغربية'], ['Giza', 'الجيزة'], ['Ismailia', 'الإسماعيلية'],
    ['Kafr El Sheikh', 'كفر الشيخ'], ['Luxor', 'الأقصر'], ['Matrouh', 'مطروح'], ['Minya', 'المنيا'],
    ['Monufia', 'المنوفية'], ['New Valley', 'الوادي الجديد'], ['North Sinai', 'شمال سيناء'],
    ['Port Said', 'بور سعيد'], ['Qalyubia', 'القليوبية'], ['Qena', 'قنا'], ['Red Sea', 'البحر الأحمر'],
    ['Sharqia', 'الشرقية'], ['Sohag', 'سوهاج'], ['South Sinai', 'جنوب سيناء'], ['Suez', 'السويس']
  ];

  useEffect(() => {
    getCurrentLocation();
  }, []);

  const getCurrentLocation = () => {
    setLocation(null);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => {
          console.error('Location error:', error);
          setLocation(null);
          toast.error(error.code === error.PERMISSION_DENIED
            ? t('citizen.sos.locationPermissionDenied')
            : t('citizen.sos.locationUnavailable'));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    } else {
      setLocation(null);
      toast.error(t('citizen.sos.locationUnavailable'));
    }
  };

  const handleSendSOS = async () => {
    if (!location) {
      toast.error(t('citizen.sos.locationRetry'));
      return;
    }

    if (!privacyConsent) {
      toast.error(t('citizen.sos.privacyConsentWarning'));
      // Allow submission anyway for emergency purposes
    }

    setSending(true);

    try {
      // Get token if user is logged in
      const token = citizenAuthService.getToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      console.log('[CITIZEN SOS] Token:', token ? 'Present' : 'Not found');
      console.log('[CITIZEN SOS] Sending with headers:', headers);

      const response = await axios.post(
        `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'}/api/public/sos`,
        {
          location: {
            lat: location.lat,
            lng: location.lng,
          },
          message: message || t('citizen.sos.defaultMessage'),
          priority: 'high',
          // Optional contact details
          contact: fullName || phoneNumber || alternatePhone ? {
            fullName: fullName || undefined,
            phoneNumber: phoneNumber || undefined,
            alternatePhone: alternatePhone || undefined,
          } : undefined,
          // Optional location details
          locationDetails: address || landmark || district ? {
            address: address || undefined,
            landmark: landmark || undefined,
            district: district || undefined,
          } : undefined,
          // Optional emergency details
          emergencyDetails: emergencyType || numberOfPeople || hasChildren || hasElderly || hasDisabled || hasMedical ? {
            type: emergencyType || undefined,
            numberOfPeople: numberOfPeople ? parseInt(numberOfPeople) : undefined,
            hasChildren,
            hasElderly,
            hasDisabled,
            hasMedical,
          } : undefined,
          // Optional current situation
          currentSituation: waterLevel || safeDuration || buildingType || floorLevel ? {
            waterLevel: waterLevel || undefined,
            safeDuration: safeDuration || undefined,
            buildingType: buildingType || undefined,
            floorLevel: floorLevel || undefined,
          } : undefined,
          // Optional resources
          resources: {
            hasFood,
            hasWater,
            hasPower,
            batteryPercent: batteryPercent ? parseInt(batteryPercent) : undefined,
          },
        },
        { headers }
      );

      if (response.data.success) {
        setSent(true);
        toast.success(t('citizen.sos.sentTitle'));
        
        // Reset after 5 seconds
        setTimeout(() => {
          setSent(false);
          setMessage('');
          setFullName('');
          setPhoneNumber('');
          setAlternatePhone('');
          setAddress('');
          setLandmark('');
          setDistrict('');
          setEmergencyType('');
          setNumberOfPeople('');
          setHasChildren(false);
          setHasElderly(false);
          setHasDisabled(false);
          setHasMedical(false);
          setWaterLevel('');
          setSafeDuration('');
          setBuildingType('');
          setFloorLevel('');
          setHasFood(false);
          setHasWater(false);
          setHasPower(false);
          setBatteryPercent('');
          setShowDetails(false);
        }, 5000);
      } else {
        toast.error(t('citizen.sos.submitError'));
      }
    } catch (error: any) {
      console.error('SOS send error:', error);
      const code=error.response?.data?.messageCode||error.response?.data?.code;
      toast.error(typeof code==='string'
        ? t(`server.${code}`,{defaultValue:t('citizen.sos.submitError')})
        : t('citizen.sos.submitError'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/80 pb-24 lg:pb-8">
      <CitizenNavbar />

      {/* Page Subheader */}
      <div className="bg-white border-b border-slate-200/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/citizen')}
              className="p-2 hover:bg-slate-100 text-slate-600 rounded-xl transition-colors"
              aria-label={t('citizen.sos.backHome')}
            >
              <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
            </button>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-2xl bg-red-50 shrink-0">
                <img src="/icons/sos.png" alt="SOS" className="h-8 w-8 object-contain" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{t('citizen.sos.title')}</h1>
                <p className="text-slate-500 text-xs sm:text-sm">{t('citizen.sos.subtitle')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="max-w-2xl mx-auto space-y-5">
          {/* Emergency Contacts */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-3">{t('citizen.sos.directNumbers')}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <a
                href="tel:123"
                className="flex items-center justify-between bg-slate-50 hover:bg-emerald-50/60 border border-slate-200/80 hover:border-emerald-200 rounded-2xl p-4 transition-all"
              >
                <div>
                  <p className="font-bold text-slate-900 text-sm">{t('citizen.sos.ambulance')}</p>
                  <p className="text-xs text-slate-500">{t('citizen.sos.medicalEmergency')}</p>
                </div>
                <span className="text-xl font-extrabold text-emerald-600">123</span>
              </a>
              <a
                href="tel:122"
                className="flex items-center justify-between bg-slate-50 hover:bg-red-50/60 border border-slate-200/80 hover:border-red-200 rounded-2xl p-4 transition-all"
              >
                <div>
                  <p className="font-bold text-slate-900 text-sm">{t('citizen.sos.police')}</p>
                  <p className="text-xs text-slate-500">{t('citizen.sos.emergency')}</p>
                </div>
                <span className="text-xl font-extrabold text-red-600">122</span>
              </a>
              <a
                href="tel:180"
                className="flex items-center justify-between bg-slate-50 hover:bg-orange-50/60 border border-slate-200/80 hover:border-orange-200 rounded-2xl p-4 transition-all"
              >
                <div>
                  <p className="font-bold text-slate-900 text-sm">{t('citizen.sos.civilProtection')}</p>
                  <p className="text-xs text-slate-500">{t('citizen.sos.fireRescue')}</p>
                </div>
                <span className="text-xl font-extrabold text-orange-600">180</span>
              </a>
            </div>
          </div>

          {/* Warning Banner */}
          <div className="bg-rose-50 border border-rose-200/90 p-4 rounded-2xl">
            <div className="flex items-start space-x-3">
              <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-red-800 text-sm mb-0.5">{t('citizen.sos.warningTitle')}</h3>
                <p className="text-red-700 text-xs sm:text-sm leading-relaxed">
                  {t('citizen.sos.warning')}
                </p>
              </div>
            </div>
          </div>

          {/* Location Card */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <div className="flex items-center space-x-2 mb-3">
              <div className="p-1.5 rounded-xl bg-indigo-50 text-indigo-600">
                <MapPin className="h-4 w-4" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">{t('citizen.sos.location')}</h3>
            </div>
            {location ? (
              <div className="bg-indigo-50/70 border border-indigo-100 rounded-2xl p-4">
                <p className="text-xs font-medium text-indigo-800 mb-1.5">{t('citizen.sos.locationSent')}</p>
                <div className="font-mono text-xs sm:text-sm text-slate-800 space-y-0.5">
                  <p>{t('citizen.sos.latitude')}: {new Intl.NumberFormat(language,{maximumFractionDigits:6}).format(location.lat)}</p>
                  <p>{t('citizen.sos.longitude')}: {new Intl.NumberFormat(language,{maximumFractionDigits:6}).format(location.lng)}</p>
                </div>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                <p className="text-sm text-amber-900 mb-3">
                  {t('citizen.sos.locationCallDirect')}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { number: '123', label: t('citizen.sos.ambulance') },
                    { number: '122', label: t('citizen.sos.police') },
                    { number: '180', label: t('citizen.sos.civilProtection') },
                  ].map(({ number, label }) => (
                    <a
                      key={number}
                      href={`tel:${number}`}
                      className="text-center bg-white border border-amber-200 rounded-xl py-2 px-1 hover:bg-amber-100 transition-colors"
                    >
                      <span className="block font-extrabold text-slate-900">{number}</span>
                      <span className="block text-[11px] text-slate-600">{label}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Message Card */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-3">{t('citizen.sos.quickMessage')}</h3>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('citizen.sos.messagePlaceholder')}
              className="w-full px-4 py-3 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none text-sm"
              rows={3}
              maxLength={500}
              disabled={sending || sent}
            />
            <p className="text-xs text-slate-400 mt-2">{t('citizen.sos.characters',{count:new Intl.NumberFormat(language).format(message.length)})}</p>
          </div>

          {/* Expandable Detailed Form */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <button
              onClick={() => setShowDetails(!showDetails)}
              className="w-full px-5 sm:px-6 py-4 flex items-center justify-between text-left rtl:text-right hover:bg-slate-50 transition-colors"
              type="button"
              disabled={sending || sent}
            >
              <div className="flex items-center space-x-2.5">
                <AlertCircle className="h-5 w-5 text-indigo-600" />
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  {t('citizen.sos.moreDetails')}
                </h3>
              </div>
              {showDetails ? (
                <ChevronUp className="h-5 w-5 text-slate-500" />
              ) : (
                <ChevronDown className="h-5 w-5 text-slate-500" />
              )}
            </button>

            {showDetails && (
              <div className="px-6 pb-6 space-y-6">
                {/* Contact Information */}
                <div>
                  <div className="flex items-center space-x-2 mb-3">
                    <User className="h-5 w-5 text-blue-600" />
                    <h4 className="font-semibold text-gray-800">{t('citizen.sos.contactInformation')}</h4>
                  </div>
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('citizen.sos.fullName')}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                    <input
                      type="tel"
                      value={alternatePhone}
                      onChange={(e) => setAlternatePhone(e.target.value)}
                      placeholder={t('citizen.sos.alternatePhone')}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                  </div>
                </div>

                {/* Location Details */}
                <div>
                  <div className="flex items-center space-x-2 mb-3">
                    <MapPin className="h-5 w-5 text-blue-600" />
                    <h4 className="font-semibold text-gray-800">{t('citizen.sos.locationDetails')}</h4>
                  </div>
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={t('citizen.sos.addressArea')}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                    <input
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder={t('citizen.sos.nearbyLandmark')}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    >
                      <option value="">{t('citizen.sos.selectGovernorate')}</option>
                      {districts.map(([english,arabic]) => (
                        <option key={english} value={english}>{language==='ar'?arabic:english}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Emergency Details */}
                <div>
                  <div className="flex items-center space-x-2 mb-3">
                    <AlertCircle className="h-5 w-5 text-red-600" />
                    <h4 className="font-semibold text-gray-800">{t('citizen.sos.emergencyDetails')}</h4>
                  </div>
                  <div className="space-y-3">
                    <select
                      value={emergencyType}
                      onChange={(e) => setEmergencyType(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    >
                      <option value="">{t('citizen.sos.selectEmergencyType')}</option>
                      <option value="flood">{t('citizen.sos.trappedFlood')}</option>
                      <option value="landslide">{t('citizen.sos.landslide')}</option>
                      <option value="cyclone">{t('citizen.sos.cyclone')}</option>
                      <option value="fire">{t('citizen.sos.fire')}</option>
                      <option value="building_collapse">{t('citizen.sos.buildingCollapse')}</option>
                      <option value="medical">{t('citizen.sos.medicalEmergency')}</option>
                      <option value="other">{t('citizen.sos.otherEmergency')}</option>
                    </select>
                    <input
                      type="number"
                      value={numberOfPeople}
                      onChange={(e) => setNumberOfPeople(e.target.value)}
                      placeholder={t('citizen.sos.peopleAffected')}
                      min="1"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasChildren}
                          onChange={(e) => setHasChildren(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                          disabled={sending || sent}
                        />
                        <span className="text-sm text-gray-700">{t('citizen.sos.children')}</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasElderly}
                          onChange={(e) => setHasElderly(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                          disabled={sending || sent}
                        />
                        <span className="text-sm text-gray-700">{t('citizen.sos.elderly')}</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasDisabled}
                          onChange={(e) => setHasDisabled(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                          disabled={sending || sent}
                        />
                        <span className="text-sm text-gray-700">{t('citizen.sos.disabledPerson')}</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasMedical}
                          onChange={(e) => setHasMedical(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                          disabled={sending || sent}
                        />
                        <span className="text-sm text-gray-700">{t('citizen.sos.medicalNeeds')}</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Current Situation */}
                <div>
                  <div className="flex items-center space-x-2 mb-3">
                    <Home className="h-5 w-5 text-blue-600" />
                    <h4 className="font-semibold text-gray-800">{t('citizen.sos.currentSituation')}</h4>
                  </div>
                  <div className="space-y-3">
                    <select
                      value={waterLevel}
                      onChange={(e) => setWaterLevel(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    >
                      <option value="">{t('citizen.sos.waterLevel')}</option>
                      <option value="ankle">{t('citizen.sos.ankle')}</option>
                      <option value="knee">{t('citizen.sos.knee')}</option>
                      <option value="waist">{t('citizen.sos.waist')}</option>
                      <option value="chest">{t('citizen.sos.chest')}</option>
                      <option value="neck">{t('citizen.sos.neck')}</option>
                    </select>
                    <input
                      type="text"
                      value={safeDuration}
                      onChange={(e) => setSafeDuration(e.target.value)}
                      placeholder={t('citizen.sos.safeDurationPlaceholder')}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                    <select
                      value={buildingType}
                      onChange={(e) => setBuildingType(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    >
                      <option value="">{t('citizen.sos.buildingType')}</option>
                      <option value="concrete">{t('citizen.sos.concrete')}</option>
                      <option value="brick">{t('citizen.sos.brick')}</option>
                      <option value="wood">{t('citizen.sos.wood')}</option>
                      <option value="tin">{t('citizen.sos.tin')}</option>
                    </select>
                    <input
                      type="text"
                      value={floorLevel}
                      onChange={(e) => setFloorLevel(e.target.value)}
                      placeholder={t('citizen.sos.floorPlaceholder')}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                  </div>
                </div>

                {/* Available Resources */}
                <div>
                  <div className="flex items-center space-x-2 mb-3">
                    <Users className="h-5 w-5 text-blue-600" />
                    <h4 className="font-semibold text-gray-800">{t('citizen.sos.resources')}</h4>
                  </div>
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasFood}
                          onChange={(e) => setHasFood(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                          disabled={sending || sent}
                        />
                        <span className="text-sm text-gray-700">{t('citizen.sos.food')}</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasWater}
                          onChange={(e) => setHasWater(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                          disabled={sending || sent}
                        />
                        <span className="text-sm text-gray-700">{t('citizen.sos.water')}</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasPower}
                          onChange={(e) => setHasPower(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                          disabled={sending || sent}
                        />
                        <span className="text-sm text-gray-700">{t('citizen.sos.power')}</span>
                      </label>
                    </div>
                    <input
                      type="number"
                      value={batteryPercent}
                      onChange={(e) => setBatteryPercent(e.target.value)}
                      placeholder={t('citizen.sos.battery')}
                      min="0"
                      max="100"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      disabled={sending || sent}
                    />
                  </div>
                </div>

                <p className="text-sm text-gray-500 bg-blue-50 p-3 rounded-lg">
                  💡 {t('citizen.sos.optionalFields')}
                </p>
              </div>
            )}
          </div>

          {/* Privacy Consent */}
          <div className="flex items-start space-x-3 p-4 bg-amber-50/80 rounded-2xl border border-amber-200/80">
            <input
              type="checkbox"
              id="privacy-consent"
              checked={privacyConsent}
              onChange={(e) => setPrivacyConsent(e.target.checked)}
              className="mt-1 h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-slate-300 rounded"
            />
            <label htmlFor="privacy-consent" className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {t('citizen.sos.privacyPrefix')}{' '}
              <a
                href="https://github.com/JOXSERVICE/Najda/blob/main/docs/PRIVACY_AND_SECURITY.md"
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 hover:text-indigo-700 underline font-semibold"
              >
                Privacy Policy
              </a>
              {t('citizen.sos.privacySuffix')}
              <span className="block mt-1.5 text-xs text-amber-800 font-medium">
                {t('citizen.sos.privacyOptional')}
              </span>
            </label>
          </div>

          {/* SOS Button */}
          {!sent ? (
            <button
              onClick={handleSendSOS}
              disabled={sending || !location}
              className={`w-full py-5 sm:py-6 rounded-2xl shadow-lg text-white text-lg sm:text-xl font-extrabold transition-all transform ${
                sending
                  ? 'bg-slate-400 cursor-not-allowed'
                  : 'bg-red-600 hover:bg-red-700 active:scale-[0.99]'
              } ${!location ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {sending ? (
                <div className="flex items-center justify-center space-x-3">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white"></div>
                  <span>{t('citizen.sos.sending')}</span>
                </div>
              ) : (
                <div className="flex items-center justify-center space-x-3">
                  <Phone className="h-7 w-7" />
                  <span>{t('citizen.sos.sendButton')}</span>
                </div>
              )}
            </button>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-7 text-center">
              <CheckCircle className="h-14 w-14 text-emerald-600 mx-auto mb-3" />
              <h3 className="text-xl font-extrabold text-emerald-900 mb-1.5">{t('citizen.sos.sentTitle')}</h3>
              <p className="text-sm text-emerald-700">
                {t('citizen.sos.sentBody')}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CitizenSOSPage;
