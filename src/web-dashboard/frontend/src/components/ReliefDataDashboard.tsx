import { useState, useEffect } from 'react';
import {
  externalDataService,
  ReliefCamp,
  EmergencyRequest,
  Contribution,
} from '../services/externalDataService';
import toast from 'react-hot-toast';
import MainLayout from './MainLayout';
import axios from 'axios';
import { useTranslation } from 'react-i18next';

type TabType = 'camps' | 'requests' | 'contributions';

export default function ReliefDataDashboard() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'en' ? 'en-US' : 'ar-EG';
  const formatNumber = (value: number) => new Intl.NumberFormat(locale).format(value);
  const [activeTab, setActiveTab] = useState<TabType>('camps');
  const [camps, setCamps] = useState<ReliefCamp[]>([]);
  const [requests, setRequests] = useState<EmergencyRequest[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [loading, setLoading] = useState(false);
  const [location, setLocation] = useState<{ lat?: number; lng?: number } | null>(null);
  const [radius, setRadius] = useState(50);
  const [campType, setCampType] = useState<'emergency' | 'temporary' | 'permanent'>('emergency');

  useEffect(() => {
    fetchData();
  }, [activeTab, radius, campType, location]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setLocation({ lat: coords.latitude, lng: coords.longitude }),
      (error) => {
        console.error('Relief data location unavailable:', error);
        toast.error(error.code === error.PERMISSION_DENIED
          ? t('admin.relief.locationDenied')
          : t('admin.relief.locationUnavailable'));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, []);

  const fetchData = async () => {
    setLoading(true);
    const locationParams = location &&
      typeof location.lat === 'number' && Number.isFinite(location.lat) &&
      typeof location.lng === 'number' && Number.isFinite(location.lng)
      ? { lat: location.lat, lng: location.lng, radius }
      : {};
    try {
      switch (activeTab) {
        case 'camps':
          const campsResponse = await externalDataService.getReliefCamps(campType, {
            ...locationParams,
          });
          setCamps(campsResponse.data || []);
          break;
        case 'requests':
          const requestsResponse = await externalDataService.getEmergencyRequests({
            ...locationParams,
          });
          setRequests(requestsResponse.data || []);
          break;
        case 'contributions':
          const contributionsResponse = await externalDataService.getNearbyContributions({
            ...locationParams,
          });
          setContributions(contributionsResponse.data || []);
          break;
      }
    } catch (error: unknown) {
      const code = axios.isAxiosError(error) ? error.response?.data?.messageCode || error.response?.data?.code : undefined;
      toast.error(typeof code === 'string'
        ? t(`server.${code}`, { defaultValue: t('admin.relief.loadError') })
        : t('admin.relief.loadError'));
    } finally {
      setLoading(false);
    }
  };

  const getUrgencyBadge = (urgency: string) => {
    const colors: Record<string, string> = {
      critical: 'bg-red-500 text-white',
      high: 'bg-orange-500 text-white',
      medium: 'bg-yellow-500 text-white',
      low: 'bg-green-500 text-white',
    };
    return colors[urgency] || 'bg-gray-500 text-white';
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <MainLayout>
      <div className="p-3 sm:p-4 md:p-6 bg-gray-50 min-h-screen">
        <div className="max-w-7xl mx-auto">
          {/* Header - Mobile Responsive */}
          <div className="mb-4 sm:mb-6">
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-gray-900">{t('admin.relief.title')}</h1>
            <p className="text-xs sm:text-sm md:text-base text-gray-600 mt-1">
              {t('admin.relief.subtitle')}
            </p>
          </div>

        {/* Location & Radius Controls */}
        <div className="bg-white rounded-lg shadow p-4 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('admin.relief.latitude')}
              </label>
              <input
                type="number"
                value={location?.lat ?? ''}
                onChange={(e) => setLocation(prev => ({
                  ...prev,
                  lat: e.target.value === '' ? undefined : Number(e.target.value)
                }))}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                step="any"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('admin.relief.longitude')}
              </label>
              <input
                type="number"
                value={location?.lng ?? ''}
                onChange={(e) => setLocation(prev => ({
                  ...prev,
                  lng: e.target.value === '' ? undefined : Number(e.target.value)
                }))}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                step="any"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('admin.relief.radius')}
              </label>
              <input
                type="number"
                value={radius}
                onChange={(e) => setRadius(parseInt(e.target.value))}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                min="1"
                max="500"
              />
            </div>
          </div>
          <button
            onClick={fetchData}
            className="mt-4 bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg font-semibold transition-colors"
          >
            {t('common.refresh')}
          </button>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-lg shadow mb-6">
          <div className="border-b border-gray-200">
            <nav className="flex -mb-px">
              <button
                onClick={() => setActiveTab('camps')}
                className={`py-4 px-6 text-center border-b-2 font-medium text-sm ${
                  activeTab === 'camps'
                    ? 'border-blue-500 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {t('admin.relief.camps')}
              </button>
              <button
                onClick={() => setActiveTab('requests')}
                className={`py-4 px-6 text-center border-b-2 font-medium text-sm ${
                  activeTab === 'requests'
                    ? 'border-blue-500 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {t('admin.relief.requests')}
              </button>
              <button
                onClick={() => setActiveTab('contributions')}
                className={`py-4 px-6 text-center border-b-2 font-medium text-sm ${
                  activeTab === 'contributions'
                    ? 'border-blue-500 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {t('admin.relief.contributions')}
              </button>
            </nav>
          </div>

          {/* Content */}
          <div className="p-6">
            {loading ? (
              <div className="text-center py-12">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                <p className="mt-4 text-gray-600">{t('admin.relief.loading')}</p>
              </div>
            ) : (
              <>
                {/* Relief Camps Tab */}
                {activeTab === 'camps' && (
                  <>
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('admin.relief.campType')}
                      </label>
                      <select
                        value={campType}
                        onChange={(e) =>
                          setCampType(e.target.value as 'emergency' | 'temporary' | 'permanent')
                        }
                        className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="emergency">{t('admin.relief.campType.emergency')}</option>
                        <option value="temporary">{t('admin.relief.campType.temporary')}</option>
                        <option value="permanent">{t('admin.relief.campType.permanent')}</option>
                      </select>
                    </div>
                    {camps.length === 0 ? (
                      <p className="text-gray-500 text-center py-8">{t('admin.relief.empty')}</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {camps.map((camp) => (
                          <div key={camp.id} className="border border-gray-200 rounded-lg p-4">
                            <h3 className="font-semibold text-gray-900 mb-2">{camp.name}</h3>
                            <p className="text-sm text-gray-600 mb-2">{camp.location.address}</p>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">
                                {t('admin.relief.type')}: <span className="font-medium">{t(`admin.relief.campType.${camp.type}`, { defaultValue: t('admin.relief.unknown') })}</span>
                              </span>
                              {camp.capacity && (
                                <span className="text-gray-500">
                                  {t('admin.relief.capacity')}: {formatNumber(camp.current_occupancy || 0)}/{formatNumber(camp.capacity)}
                                </span>
                              )}
                            </div>
                            {camp.contact_phone && (
                              <p className="text-sm text-blue-600 mt-2">📞 {camp.contact_phone}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {/* Emergency Requests Tab */}
                {activeTab === 'requests' && (
                  <>
                    {requests.length === 0 ? (
                      <p className="text-gray-500 text-center py-8">{t('admin.relief.empty')}</p>
                    ) : (
                      <div className="space-y-4">
                        {requests.map((request) => (
                          <div
                            key={request.id}
                            className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow"
                          >
                            <div className="flex justify-between items-start mb-2">
                              <h3 className="font-semibold text-gray-900">{t(`admin.relief.requestType.${request.type}`, { defaultValue: t('admin.relief.unknown') })}</h3>
                              <span
                                className={`px-2 py-1 text-xs font-semibold rounded-full ${getUrgencyBadge(
                                  request.urgency
                                )}`}
                              >
                                {t(`admin.relief.urgency.${request.urgency}`, { defaultValue: t('admin.relief.unknown') })}
                              </span>
                            </div>
                            <p className="text-sm text-gray-600 mb-2">{request.description}</p>
                            <div className="flex justify-between items-center text-sm">
                              <div>
                                <p className="text-gray-500">{request.location.address}</p>
                                <p className="text-gray-500">
                                  {t('admin.relief.contact')}: {request.requester_name} - {request.requester_phone}
                                </p>
                              </div>
                              <span className="text-gray-400">{formatDate(request.created_at)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {/* Volunteer Contributions Tab */}
                {activeTab === 'contributions' && (
                  <>
                    {contributions.length === 0 ? (
                      <p className="text-gray-500 text-center py-8">
                        {t('admin.relief.empty')}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {contributions.map((contribution) => (
                          <div
                            key={contribution.id}
                            className="border border-gray-200 rounded-lg p-4"
                          >
                            <h3 className="font-semibold text-gray-900 mb-2">
                              {t(`admin.relief.contributionType.${contribution.type}`, { defaultValue: t('admin.relief.unknown') })}
                            </h3>
                            <p className="text-sm text-gray-600 mb-2">{contribution.description}</p>
                            {contribution.quantity && (
                              <p className="text-sm font-medium text-blue-600 mb-2">
                                {t('admin.relief.quantity')}: {formatNumber(contribution.quantity)} {contribution.unit}
                              </p>
                            )}
                            <div className="text-sm text-gray-500">
                              <p>{t('admin.relief.contributor')}: {contribution.contributor_name}</p>
                              <p>{contribution.location.address}</p>
                              <p className="text-gray-400">{formatDate(contribution.created_at)}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      </div>
    </MainLayout>
  );
};
