import React, { useState } from 'react';
import { Phone, Navigation, Info, X, Users, Droplets, Battery, MapPin, Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface EnhancedMapCardProps {
  type: 'sos' | 'flood' | 'disaster' | 'relief';
  priority?: 'HIGH' | 'MEDIUM' | 'LOW' | 'URGENT' | 'CRITICAL' | 'HIGHLY_CRITICAL';
  title: string;
  reference?: string;
  location: {
    lat: number;
    lng: number;
    address?: string;
  };
  data: Record<string, any>;
  onClose?: () => void;
}

const priorityConfig = {
  'HIGH': { color: 'bg-red-50 text-red-700 border-red-200' },
  'HIGHLY_CRITICAL': { color: 'bg-red-50 text-red-700 border-red-200' },
  'CRITICAL': { color: 'bg-red-50 text-red-700 border-red-200' },
  'URGENT': { color: 'bg-orange-50 text-orange-700 border-orange-200' },
  'MEDIUM': { color: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  'LOW': { color: 'bg-green-50 text-green-700 border-green-200' },
};

const typeConfig = {
  sos: { icon: '🚨', color: 'text-red-600' },
  flood: { icon: '💧', color: 'text-blue-600' },
  disaster: { icon: '⚠️', color: 'text-orange-600' },
  relief: { icon: '🏕️', color: 'text-green-600' },
};

export const EnhancedMapCard: React.FC<EnhancedMapCardProps> = ({
  type,
  priority = 'MEDIUM',
  title,
  reference,
  location,
  data,
  onClose,
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
  const formatNumber = (value: number) => new Intl.NumberFormat(language).format(value);
  const localizedStatus = (value?: string) => {
    if (!value) return t('citizen.map.card.active');
    const status = value.toLowerCase().replace(/[\s-]+/g, '_');
    return t(`citizen.map.status.${status}`, { defaultValue: t('citizen.map.status.unknown') });
  };
  const localizedToken = (value: string) => {
    const token = value.toLowerCase().replace(/[\s/-]+/g, '_');
    return t(`citizen.map.tokens.${token}`, { defaultValue: t('citizen.map.unknownType') });
  };
  const localizedPlace = (value?: string) => value
    ? t(`citizen.map.governorates.${value.toLowerCase().replace(/[\s-]+/g, '_')}`, { defaultValue: value })
    : '';

  const config = typeConfig[type];
  const priorityStyle = priorityConfig[priority] || priorityConfig['MEDIUM'];
  const typeLabel = t(`citizen.map.card.type.${type}`);
  const priorityLabel = t(`citizen.map.card.priority.${priority.toLowerCase()}`, {
    defaultValue: t('citizen.map.card.priority.medium')
  });

  const handleCall = () => {
    if (data.phoneNumber || data.phone) {
      window.location.href = `tel:${data.phoneNumber || data.phone}`;
    } else {
      alert(t('citizen.map.card.noPhone'));
    }
  };

  const handleDirections = () => {
    // Open Google Maps with directions
    const destination = `${location.lat},${location.lng}`;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
    window.open(url, '_blank');
  };

  const DetailModal = () => (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-[10000] flex items-center justify-center p-4 animate-fadeIn">
      <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl animate-slideUp">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between rounded-t-2xl">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{config.icon}</span>
            <div>
              <h2 className={`text-xl font-bold ${config.color}`}>{title}</h2>
              {reference && (
                <p className="text-sm text-gray-500">{t('citizen.map.card.ref')}: {reference}</p>
              )}
            </div>
          </div>
          <button
            onClick={() => setShowDetails(false)}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
            aria-label={t('citizen.map.card.close')}
          >
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Emergency Details Section */}
          <div className="bg-red-50 border border-red-100 rounded-xl p-4">
            <h3 className="font-bold text-red-900 mb-3 flex items-center gap-2">
              <Info className="h-4 w-4" />
              {t('citizen.map.card.emergencyDetails')}
            </h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-gray-600 mb-1">{t('citizen.map.card.typeLabel')}</p>
                  <p className="font-semibold text-sm text-gray-900">
                    {data.emergencyType ? localizedToken(data.emergencyType) : data.type ? localizedToken(data.type) : typeLabel}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-600 mb-1">{t('citizen.map.card.status')}</p>
                  <span className="inline-block px-2 py-1 rounded text-xs font-bold bg-green-100 text-green-800">
                    {localizedStatus(data.status)}
                  </span>
                </div>
              </div>

              {data.numberOfPeople && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-gray-600 mb-1">{t('citizen.map.card.people')}</p>
                    <p className="font-semibold text-sm text-gray-900 flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      {formatNumber(data.numberOfPeople)}
                    </p>
                  </div>
                </div>
              )}

              {data.waterLevel && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-gray-600 mb-1">{t('citizen.map.card.waterLevel')}</p>
                    <p className="font-semibold text-sm text-gray-900 flex items-center gap-1">
                      <Droplets className="h-3 w-3" />
                      {typeof data.waterLevel === 'string' && !/[0-9]/.test(data.waterLevel) ? localizedToken(data.waterLevel) : data.waterLevel}
                    </p>
                  </div>
                  {data.batteryPercentage !== undefined && (
                    <div>
                      <p className="text-xs text-gray-600 mb-1">{t('citizen.map.card.battery')}</p>
                      <p className="font-semibold text-sm text-gray-900 flex items-center gap-1">
                        <Battery className="h-3 w-3" />
                        {formatNumber(data.batteryPercentage)}%
                      </p>
                    </div>
                  )}
                </div>
              )}

              {data.safeForHours !== undefined && (
                <div>
                  <p className="text-xs text-gray-600 mb-1">{t('citizen.map.card.safeFor')}</p>
                  <p className="font-semibold text-sm text-red-600 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatNumber(data.safeForHours)} {t('citizen.map.card.hours')}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Location Section */}
          <div>
            <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              {t('citizen.map.card.location')}
            </h3>
            <div className="space-y-2">
              <p className="text-sm text-gray-700">
                {location.address || data.address || data.location || t('citizen.map.card.locationUnavailable')}
              </p>
              {data.landmark && (
                <p className="text-xs text-gray-500">{data.landmark}</p>
              )}
              {data.district && (
                <p className="text-xs text-gray-500">{localizedPlace(data.district)}</p>
              )}
            </div>
          </div>

          {/* Conditions */}
          {(data.hasChildren || data.hasElderly || data.hasDisabled || data.hasMedicalEmergency || data.hasFood || data.hasWater) && (
            <div>
              <h3 className="font-bold text-gray-900 mb-3">{t('citizen.map.card.conditions')}</h3>
              <div className="flex flex-wrap gap-2">
                {data.hasChildren && (
                  <span className="px-3 py-1 bg-orange-50 text-orange-700 rounded-full text-xs font-medium flex items-center gap-1">
                    👶 {t('citizen.map.card.children')}
                  </span>
                )}
                {data.hasElderly && (
                  <span className="px-3 py-1 bg-purple-50 text-purple-700 rounded-full text-xs font-medium flex items-center gap-1">
                    👴 {t('citizen.map.card.elderly')}
                  </span>
                )}
                {data.hasDisabled && (
                  <span className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium flex items-center gap-1">
                    ♿ {t('citizen.map.card.disabled')}
                  </span>
                )}
                {data.hasMedicalEmergency && (
                  <span className="px-3 py-1 bg-red-50 text-red-700 rounded-full text-xs font-medium flex items-center gap-1">
                    🏥 {t('citizen.map.card.medicalEmergency')}
                  </span>
                )}
                {data.hasFood && (
                  <span className="px-3 py-1 bg-green-50 text-green-700 rounded-full text-xs font-medium flex items-center gap-1">
                    🍽️ {t('citizen.map.card.hasFood')}
                  </span>
                )}
                {data.hasWater && (
                  <span className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium flex items-center gap-1">
                    💧 {t('citizen.map.card.hasWater')}
                  </span>
                )}
                {!data.hasFood && type === 'sos' && (
                  <span className="px-3 py-1 bg-red-50 text-red-700 rounded-full text-xs font-medium flex items-center gap-1">
                    ❌ {t('citizen.map.card.noFood')}
                  </span>
                )}
                {!data.hasWater && type === 'sos' && (
                  <span className="px-3 py-1 bg-red-50 text-red-700 rounded-full text-xs font-medium flex items-center gap-1">
                    ❌ {t('citizen.map.card.noWater')}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Description/Message */}
          {(data.description || data.message || data.remarks) && (
            <div>
              <h3 className="font-bold text-gray-900 mb-2">{t('citizen.map.card.details')}</h3>
              <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg">
                {data.description || data.message || data.remarks}
              </p>
            </div>
          )}

          {/* Additional Info */}
          {data.medicalDetails && (
            <div>
              <h3 className="font-bold text-red-900 mb-2">{t('citizen.map.card.medicalDetails')}</h3>
              <p className="text-sm text-gray-700 bg-red-50 p-3 rounded-lg border border-red-100">
                {data.medicalDetails}
              </p>
            </div>
          )}

          {/* Timestamp */}
          {(data.createdAt || data.timestamp) && (
            <p className="text-xs text-gray-400 text-center pt-4 border-t">
              {new Date(data.createdAt || data.timestamp).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="bg-white rounded-xl shadow-lg overflow-hidden min-w-[280px] max-w-[320px] sm:max-w-[380px] animate-slideUp">
        {/* Header */}
        <div className="relative">
          {/* Priority Badge */}
          <div className="absolute top-3 left-3 rtl:left-auto rtl:right-3 z-10">
            <span className={`px-3 py-1 rounded-lg text-xs font-bold border ${priorityStyle.color}`}>
              {priorityLabel}
            </span>
          </div>

          {/* Close Button */}
          {onClose && (
            <button
              onClick={onClose}
              className="absolute top-3 right-3 z-10 p-1.5 bg-white rounded-full shadow-md hover:bg-gray-100 transition-colors"
              aria-label={t('citizen.map.card.close')}
            >
              <X className="h-4 w-4 text-gray-600" />
            </button>
          )}

          {/* Icon & Title */}
          <div className="bg-gradient-to-br from-orange-50 to-red-50 px-6 py-4 pt-12">
            <div className="flex items-start gap-3">
              <span className="text-4xl">{config.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">{typeLabel}</p>
                <h3 className={`text-lg font-bold ${config.color} leading-tight`}>{title}</h3>
                {reference && (
                  <p className="text-xs text-gray-500 mt-1">SOS-{reference}</p>
                )}
                {(data.createdAt || data.timestamp) && (
                  <p className="text-xs text-gray-400 mt-1">
                    {(() => {
                      const date = new Date(data.createdAt || data.timestamp);
                      const now = new Date();
                      const diffMs = now.getTime() - date.getTime();
                      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
                      
                      if (diffDays === 0) return t('citizen.map.card.today');
                      if (diffDays === 1) return t('citizen.map.card.yesterday');
                      return t('citizen.map.card.daysAgo', { count: formatNumber(diffDays) });
                    })()}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="px-6 py-4 space-y-3">
          {/* People Count */}
          {data.numberOfPeople && (
            <div className="flex items-center justify-between py-2 px-3 bg-orange-50 rounded-lg">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-orange-600" />
                <span className="text-sm font-semibold text-gray-700">{t('citizen.map.card.people')}</span>
              </div>
              <span className="text-2xl font-bold text-orange-600">{formatNumber(data.numberOfPeople)}</span>
            </div>
          )}

          {/* Location */}
          <div className="flex items-start gap-2">
            <MapPin className="h-4 w-4 text-gray-400 mt-0.5 flex-shrink-0" />
            <p className="text-sm text-gray-700 line-clamp-2">
              {location.address || data.address || data.location || t('citizen.map.card.locationUnavailable')}
            </p>
          </div>

          {/* Quick Stats */}
          <div className="grid grid-cols-4 gap-2">
            <div className="text-center p-2 bg-gray-50 rounded-lg">
              <Droplets className="h-4 w-4 mx-auto text-blue-500 mb-1" />
              <p className="text-xs font-semibold text-gray-900">
                {data.waterLevel ? (typeof data.waterLevel === 'string' && !/[0-9]/.test(data.waterLevel) ? localizedToken(data.waterLevel) : data.waterLevel) : t('citizen.map.card.na')}
              </p>
              <p className="text-[10px] text-gray-500">{t('citizen.map.card.water')}</p>
            </div>
            <div className="text-center p-2 bg-gray-50 rounded-lg">
              <MapPin className="h-4 w-4 mx-auto text-gray-500 mb-1" />
              <p className="text-xs font-semibold text-gray-900">
                {data.floorLevel ? formatNumber(data.floorLevel) : data.buildingType || t('citizen.map.card.na')}
              </p>
              <p className="text-[10px] text-gray-500">{t('citizen.map.card.floor')}</p>
            </div>
            <div className="text-center p-2 bg-gray-50 rounded-lg">
              <Battery className="h-4 w-4 mx-auto text-green-500 mb-1" />
              <p className="text-xs font-semibold text-gray-900">
                {data.batteryPercentage !== undefined ? `${formatNumber(data.batteryPercentage)}%` : t('citizen.map.card.na')}
              </p>
              <p className="text-[10px] text-gray-500">{t('citizen.map.card.battery')}</p>
            </div>
            <div className="text-center p-2 bg-red-50 rounded-lg border border-red-100">
              <Clock className="h-4 w-4 mx-auto text-red-500 mb-1" />
              <p className="text-xs font-semibold text-red-600">
                {data.safeForHours !== undefined ? `${formatNumber(data.safeForHours)} ${t('citizen.map.card.hours')}` : t('citizen.map.card.na')}
              </p>
              <p className="text-[10px] text-gray-500">{t('citizen.map.card.safe')}</p>
            </div>
          </div>

          {/* Quick Conditions */}
          {(data.hasFood || data.hasWater || data.hasChildren) && (
            <div className="flex flex-wrap gap-1.5">
              {data.hasFood && (
                <span className="px-2 py-0.5 bg-green-50 text-green-700 rounded text-[10px] font-medium">
                  ✓ {t('citizen.map.card.hasFood')}
                </span>
              )}
              {!data.hasFood && type === 'sos' && (
                <span className="px-2 py-0.5 bg-red-50 text-red-700 rounded text-[10px] font-medium">
                  ✗ {t('citizen.map.card.noFood')}
                </span>
              )}
              {data.hasWater && (
                <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-[10px] font-medium">
                  ✓ {t('citizen.map.card.hasWater')}
                </span>
              )}
              {!data.hasWater && type === 'sos' && (
                <span className="px-2 py-0.5 bg-red-50 text-red-700 rounded text-[10px] font-medium">
                  ✗ {t('citizen.map.card.noWater')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-3 gap-2 p-4 bg-gray-50 border-t border-gray-100">
          <button
            onClick={handleCall}
            disabled={!data.phoneNumber && !data.phone}
            className="flex flex-col items-center gap-1.5 py-3 px-2 bg-green-500 hover:bg-green-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-xl transition-all transform hover:scale-105 active:scale-95 shadow-sm"
          >
            <Phone className="h-5 w-5" />
            <span className="text-xs font-semibold">{t('citizen.map.card.call')}</span>
          </button>
          <button
            onClick={handleDirections}
            className="flex flex-col items-center gap-1.5 py-3 px-2 bg-blue-500 hover:bg-blue-600 text-white rounded-xl transition-all transform hover:scale-105 active:scale-95 shadow-sm"
          >
            <Navigation className="h-5 w-5" />
            <span className="text-xs font-semibold">{t('citizen.map.card.navigate')}</span>
          </button>
          <button
            onClick={() => setShowDetails(true)}
            className="flex flex-col items-center gap-1.5 py-3 px-2 bg-gray-800 hover:bg-gray-900 text-white rounded-xl transition-all transform hover:scale-105 active:scale-95 shadow-sm"
          >
            <Info className="h-5 w-5" />
            <span className="text-xs font-semibold">{t('citizen.map.card.detailsButton')}</span>
          </button>
        </div>
      </div>

      {/* Details Modal */}
      {showDetails && <DetailModal />}
    </>
  );
};
