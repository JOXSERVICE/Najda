import React, { useState, useEffect } from 'react';
import { AlertTriangle, MapPin, Users, Send, CheckCircle } from 'lucide-react';
import { externalDataService } from '../services/externalDataService';
import toast from 'react-hot-toast';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import CitizenNavbar from './CitizenNavbar';

const SubmitSOSEmergencyPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [referenceNumber, setReferenceNumber] = useState('');

  const [formData, setFormData] = useState({
    fullName: '',
    phoneNumber: '',
    alternatePhone: '',
    latitude: undefined as number | undefined,
    longitude: undefined as number | undefined,
    address: '',
    landmark: '',
    district: '',
    emergencyType: 'TRAPPED' as any,
    numberOfPeople: 1,
    hasChildren: false,
    hasElderly: false,
    hasDisabled: false,
    hasMedicalEmergency: false,
    medicalDetails: '',
    waterLevel: '' as any,
    buildingType: '',
    floorLevel: undefined as number | undefined,
    safeForHours: undefined as number | undefined,
    description: '',
    hasFood: false,
    hasWater: false,
    hasPowerBank: false,
    batteryPercentage: undefined as number | undefined,
    title: '',
  });

  useEffect(() => {
    // Try to get user's location
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setFormData(prev => ({
            ...prev,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }));
          toast.success(t('citizen.sosForm.locationDetected'));
        },
        (error) => {
          console.error('Location error:', error);
          setFormData(prev => ({ ...prev, latitude: undefined, longitude: undefined }));
          toast.error(error.code === error.PERMISSION_DENIED
            ? t('citizen.sosForm.locationPermissionDenied')
            : t('citizen.sosForm.locationDetectionFailed'));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    }
  }, [t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validation
    if (!formData.fullName || !formData.phoneNumber) {
      toast.error(t('citizen.sosForm.requiredFields'));
      return;
    }

    if (formData.latitude == null || formData.longitude == null) {
      toast.error(t('citizen.sosForm.locationRequired'));
      return;
    }

    try {
      setLoading(true);

      const submissionData = {
        ...formData,
        source: 'PUBLIC',
      };

      const response = await externalDataService.submitSOSEmergency(submissionData);

      if (response.success) {
        setSubmitted(true);
        setReferenceNumber(response.data.referenceNumber);
        toast.success(t('citizen.sosForm.submittedTitle'));
      } else {
        toast.error(t('citizen.sosForm.submitFailed'));
      }
    } catch (error: unknown) {
      console.error('Submission error:', error);
      const code=axios.isAxiosError(error)
        ? error.response?.data?.messageCode||error.response?.data?.code
        : undefined;
      toast.error(typeof code==='string'
        ? t(`server.${code}`,{defaultValue:t('citizen.sosForm.submissionError')})
        : t('citizen.sosForm.submissionError'));
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else if (type === 'number') {
      setFormData(prev => ({ ...prev, [name]: value ? parseInt(value) : undefined }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 via-white to-green-50">
        <CitizenNavbar />
        <div className="p-4 md:p-8 flex items-center justify-center">
        <div className="max-w-2xl w-full bg-white rounded-2xl shadow-2xl p-8 md:p-12 border border-green-200">
          <div className="text-center">
            <div className="mx-auto w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-6">
              <CheckCircle className="h-12 w-12 text-green-600" />
            </div>
            
            <h1 className="text-3xl md:text-4xl font-bold text-gray-800 mb-4">
              {t('citizen.sosForm.submittedTitle')}
            </h1>
            
            <div className="bg-green-50 border-2 border-green-200 rounded-xl p-6 mb-6">
              <p className="text-sm text-gray-600 mb-2">{t('citizen.sosForm.referenceNumber')}</p>
              <p className="text-2xl font-bold text-green-700">{referenceNumber}</p>
            </div>

            <div className="text-left rtl:text-right bg-blue-50 border border-blue-200 rounded-xl p-6 mb-6">
              <h3 className="font-bold text-gray-800 mb-3 flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-blue-600" />
                {t('citizen.sosForm.whatNext')}
              </h3>
              <ul className="space-y-2 text-sm text-gray-700">
                <li className="flex items-start gap-2">
                  <span className="text-blue-600 font-bold">1.</span>
                  <span>{t('citizen.sosForm.requestSent')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-blue-600 font-bold">2.</span>
                  <span>{t('citizen.sosForm.respondersNotified')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-blue-600 font-bold">3.</span>
                  <span>{t('citizen.sosForm.keepPhoneCharged')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-blue-600 font-bold">4.</span>
                  <span>{t('citizen.sosForm.saveReference')} <strong>{referenceNumber}</strong></span>
                </li>
              </ul>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6">
              <p className="text-sm text-red-700 font-medium">
                ⚠️ {t('citizen.sosForm.immediateDanger')}
              </p>
            </div>

            <button
              onClick={() => {
                setSubmitted(false);
                setFormData({
                  fullName: '',
                  phoneNumber: '',
                  alternatePhone: '',
                  latitude: formData.latitude,
                  longitude: formData.longitude,
                  address: '',
                  landmark: '',
                  district: '',
                  emergencyType: 'TRAPPED',
                  numberOfPeople: 1,
                  hasChildren: false,
                  hasElderly: false,
                  hasDisabled: false,
                  hasMedicalEmergency: false,
                  medicalDetails: '',
                  waterLevel: '',
                  buildingType: '',
                  floorLevel: undefined,
                  safeForHours: undefined,
                  description: '',
                  hasFood: false,
                  hasWater: false,
                  hasPowerBank: false,
                  batteryPercentage: undefined,
                  title: '',
                });
              }}
              className="px-8 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
            >
              {t('citizen.sosForm.submitAnother')}
            </button>
          </div>
        </div></div>
      </div>
    );
  }

  const egyptDistricts = [
    ['Alexandria', 'الإسكندرية'], ['Aswan', 'أسوان'], ['Asyut', 'أسيوط'], ['Beheira', 'البحيرة'],
    ['Beni Suef', 'بني سويف'], ['Cairo', 'القاهرة'], ['Dakahlia', 'الدقهلية'], ['Damietta', 'دمياط'],
    ['Faiyum', 'الفيوم'], ['Gharbia', 'الغربية'], ['Giza', 'الجيزة'], ['Ismailia', 'الإسماعيلية'],
    ['Kafr El Sheikh', 'كفر الشيخ'], ['Luxor', 'الأقصر'], ['Matrouh', 'مطروح'], ['Minya', 'المنيا'],
    ['Monufia', 'المنوفية'], ['New Valley', 'الوادي الجديد'], ['North Sinai', 'شمال سيناء'],
    ['Port Said', 'بور سعيد'], ['Qalyubia', 'القليوبية'], ['Qena', 'قنا'], ['Red Sea', 'البحر الأحمر'],
    ['Sharqia', 'الشرقية'], ['Sohag', 'سوهاج'], ['South Sinai', 'جنوب سيناء'], ['Suez', 'السويس']
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-red-50 via-white to-orange-50">
      <CitizenNavbar />
      <div className="p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-2xl shadow-2xl p-6 md:p-10 border border-red-100">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="mx-auto w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mb-4">
              <AlertTriangle className="h-10 w-10 text-red-600" />
            </div></div>
            <h1 className="text-3xl md:text-4xl font-bold text-gray-800 mb-3">
              {t('citizen.sosForm.title')}
            </h1>
            <p className="text-gray-600 mb-4">
              {t('citizen.sosForm.subtitle')}
            </p>
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 inline-block">
              <p className="text-sm text-red-700 font-medium">
                ⚠️ {t('citizen.sosForm.immediateWarning')}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Personal Information */}
            <div className="bg-gray-50 rounded-xl p-6 border border-gray-200">
              <h2 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
                <Users className="h-5 w-5 text-blue-600" />
                {t('citizen.sosForm.personalInformation')}
              </h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sos.fullName')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sos.fullName')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.phoneNumber')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    name="phoneNumber"
                    value={formData.phoneNumber}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="01XXXXXXXXX"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sos.alternatePhone')}
                  </label>
                  <input
                    type="tel"
                    name="alternatePhone"
                    value={formData.alternatePhone}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="01XXXXXXXXX"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.titleSummary')}
                  </label>
                  <input
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.briefSummary')}
                  />
                </div>
              </div>
            </div>

            {/* Location Information */}
            <div className="bg-gray-50 rounded-xl p-6 border border-gray-200">
              <h2 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
                <MapPin className="h-5 w-5 text-blue-600" />
                {t('citizen.sosForm.locationInformation')}
              </h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.governorate')}
                  </label>
                  <select
                    name="district"
                    value={formData.district}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">{t('citizen.sos.selectGovernorate')}</option>
                    {egyptDistricts.map(([english,arabic]) => (
                      <option key={english} value={english}>{language==='ar'?arabic:english}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.landmark')}
                  </label>
                  <input
                    type="text"
                    name="landmark"
                    value={formData.landmark}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sos.nearbyLandmark')}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.fullAddress')}
                  </label>
                  <textarea
                    name="address"
                    value={formData.address}
                    onChange={handleChange}
                    rows={2}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.enterAddress')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sos.latitude')} {formData.latitude && '✓'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    name="latitude"
                    value={formData.latitude || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.autoDetected')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sos.longitude')} {formData.longitude && '✓'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    name="longitude"
                    value={formData.longitude || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.autoDetected')}
                  />
                </div>
              </div>
            </div>

            {/* Emergency Details */}
            <div className="bg-gray-50 rounded-xl p-6 border border-gray-200">
              <h2 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-red-600" />
                {t('citizen.sos.emergencyDetails')}
              </h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.emergencyType')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    name="emergencyType"
                    value={formData.emergencyType}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="TRAPPED">{t('citizen.sosForm.trapped')}</option>
                    <option value="MEDICAL">{t('citizen.sos.medicalEmergency')}</option>
                    <option value="FOOD_WATER">{t('citizen.sosForm.needFoodWater')}</option>
                    <option value="RESCUE_NEEDED">{t('citizen.sosForm.rescueNeeded')}</option>
                    <option value="SHELTER_NEEDED">{t('citizen.sosForm.shelterNeeded')}</option>
                    <option value="MISSING_PERSON">{t('citizen.sosForm.missingPerson')}</option>
                    <option value="RESCUE_ASSISTANCE_H">{t('citizen.sosForm.rescueAssistanceHigh')}</option>
                    <option value="MEDICAL_ASSISTANCE_H">{t('citizen.sosForm.medicalAssistanceHigh')}</option>
                    <option value="COOKED_FOOD_H">{t('citizen.sosForm.cookedFood')}</option>
                    <option value="DRINKING_WATER_H">{t('citizen.sosForm.drinkingWater')}</option>
                    <option value="DRY_FOOD_H">{t('citizen.sosForm.dryFood')}</option>
                    <option value="SHELTER_H">{t('citizen.sosForm.shelter')}</option>
                    <option value="CLOTHING_H">{t('citizen.sosForm.clothing')}</option>
                    <option value="SANITARY_MATERIALS_H">{t('citizen.sosForm.sanitaryMaterials')}</option>
                    <option value="OTHER">{t('citizen.sos.otherEmergency')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.numberOfPeople')}
                  </label>
                  <input
                    type="number"
                    name="numberOfPeople"
                    value={formData.numberOfPeople}
                    onChange={handleChange}
                    min="1"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sos.waterLevel')}
                  </label>
                  <select
                    name="waterLevel"
                    value={formData.waterLevel}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">{t('citizen.sosForm.selectWaterLevel')}</option>
                    <option value="ANKLE">{t('citizen.sos.ankle')}</option>
                    <option value="KNEE">{t('citizen.sos.knee')}</option>
                    <option value="WAIST">{t('citizen.sos.waist')}</option>
                    <option value="CHEST">{t('citizen.sos.chest')}</option>
                    <option value="NECK">{t('citizen.sos.neck')}</option>
                    <option value="ROOF">{t('citizen.sosForm.roof')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sos.buildingType')}
                  </label>
                  <input
                    type="text"
                    name="buildingType"
                    value={formData.buildingType}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.buildingPlaceholder')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.floorLevel')}
                  </label>
                  <input
                    type="number"
                    name="floorLevel"
                    value={formData.floorLevel || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.floorPlaceholder')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.safeForHours')}
                  </label>
                  <input
                    type="number"
                    name="safeForHours"
                    value={formData.safeForHours || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.hoursPlaceholder')}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.description')}
                  </label>
                  <textarea
                    name="description"
                    value={formData.description}
                    onChange={handleChange}
                    rows={3}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.describeEmergency')}
                  />
                </div>
              </div>

              {/* Checkboxes */}
              <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="hasChildren"
                    checked={formData.hasChildren}
                    onChange={handleChange}
                    className="rounded"
                  />
                  <span className="text-sm">{t('citizen.sosForm.hasChildren')}</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="hasElderly"
                    checked={formData.hasElderly}
                    onChange={handleChange}
                    className="rounded"
                  />
                  <span className="text-sm">{t('citizen.sosForm.hasElderly')}</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="hasDisabled"
                    checked={formData.hasDisabled}
                    onChange={handleChange}
                    className="rounded"
                  />
                  <span className="text-sm">{t('citizen.sosForm.hasDisabled')}</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="hasMedicalEmergency"
                    checked={formData.hasMedicalEmergency}
                    onChange={handleChange}
                    className="rounded"
                  />
                  <span className="text-sm">{t('citizen.sosForm.hasMedical')}</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="hasFood"
                    checked={formData.hasFood}
                    onChange={handleChange}
                    className="rounded"
                  />
                  <span className="text-sm">{t('citizen.sosForm.hasFood')}</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="hasWater"
                    checked={formData.hasWater}
                    onChange={handleChange}
                    className="rounded"
                  />
                  <span className="text-sm">{t('citizen.sosForm.hasWater')}</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="hasPowerBank"
                    checked={formData.hasPowerBank}
                    onChange={handleChange}
                    className="rounded"
                  />
                  <span className="text-sm">{t('citizen.sosForm.hasPowerBank')}</span>
                </label>

                <div>
                  <input
                    type="number"
                    name="batteryPercentage"
                    value={formData.batteryPercentage || ''}
                    onChange={handleChange}
                    min="0"
                    max="100"
                    className="w-full px-3 py-1 border border-gray-300 rounded text-sm"
                    placeholder={t('citizen.sosForm.batteryPercentage')}
                  />
                </div>
              </div>

              {formData.hasMedicalEmergency && (
                <div className="mt-4">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('citizen.sosForm.medicalDetails')}
                  </label>
                  <textarea
                    name="medicalDetails"
                    value={formData.medicalDetails}
                    onChange={handleChange}
                    rows={2}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={t('citizen.sosForm.describeMedical')}
                  />
                </div>
              )}
            </div>

            {/* Submit Button */}
            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
              <button
                type="submit"
                disabled={loading}
                className="px-8 py-4 bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors font-bold text-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg"
              >
                {loading ? (
                  <>
                    <div className="animate-spin h-5 w-5 border-2 border-white border-t-transparent rounded-full" />
                    {t('citizen.sosForm.submitting')}
                  </>
                ) : (
                  <>
                    <Send className="h-5 w-5" />
                    {t('citizen.sosForm.submit')}
                  </>
                )}
              </button>
            </div>

            <p className="text-center text-sm text-gray-500 mt-4">
              {t('citizen.sosForm.confirmGenuine')}
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};

export default SubmitSOSEmergencyPage;
