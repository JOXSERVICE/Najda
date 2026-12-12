import { useState, useEffect } from 'react';
import { AlertCircle, Users, Search } from 'lucide-react';
import MainLayout from './MainLayout';
import { useTranslation } from 'react-i18next';

export default function MissingPersonsDashboard() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Simulate loading for better UX
    const timer = setTimeout(() => setLoading(false), 500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <MainLayout>
    <div className="p-6 bg-gray-50 min-h-screen">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">{t('admin.missing.dashboardTitle')}</h1>
            <p className="text-gray-600 mt-1">{t('admin.missing.dashboardSubtitle')}</p>
          </div>
        </div>

        {/* Empty State - Feature Not Available */}
        <div className="bg-white rounded-lg shadow-lg p-12">
          {loading ? (
            <div className="text-center">
              <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
              <p className="text-gray-600">{t('admin.incidents.loading')}</p>
            </div>
          ) : (
            <div className="text-center max-w-2xl mx-auto">
              <div className="mb-6">
                <AlertCircle className="h-24 w-24 text-blue-500 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-gray-900 mb-2">
                  {t('admin.missing.unavailable')}
                </h2>
                <p className="text-gray-600 mb-6">
                  {t('admin.missing.officialSources')}
                </p>
              </div>

              <div className="bg-blue-50 rounded-lg p-6 mb-6">
                <h3 className="font-semibold text-gray-900 mb-3">{t('admin.missing.unavailableReason')}</h3>
                <ul className="text-left text-gray-700 space-y-2">
                  <li className="flex items-start">
                    <span className="mr-2">•</span>
                    <span>{t('admin.missing.verifiedOnly')}</span>
                  </li>
                  <li className="flex items-start">
                    <span className="mr-2">•</span>
                    <span>{t('admin.missing.integrationRequirement')}</span>
                  </li>
                  <li className="flex items-start">
                    <span className="mr-2">•</span>
                    <span>{t('admin.missing.foreignFeedsDisabled')}</span>
                  </li>
                </ul>
              </div>

              <div className="bg-gray-50 rounded-lg p-6">
                <h3 className="font-semibold text-gray-900 mb-3">{t('admin.missing.availableFeatures')}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                  <div className="bg-white p-4 rounded-lg">
                    <Users className="h-6 w-6 text-blue-600 mb-2" />
                    <h4 className="font-semibold text-gray-900">{t('admin.missing.reliefCamps')}</h4>
                    <p className="text-sm text-gray-600">{t('admin.missing.noData')}</p>
                  </div>
                  <div className="bg-white p-4 rounded-lg">
                    <Search className="h-6 w-6 text-blue-600 mb-2" />
                    <h4 className="font-semibold text-gray-900">{t('admin.missing.floodMonitoring')}</h4>
                    <p className="text-sm text-gray-600">{t('admin.missing.noData')}</p>
                  </div>
                </div>
              </div>

              <div className="mt-6 text-sm text-gray-500">
                <p>
                  {t('admin.missing.officialContact')}<br />
                  <strong>{t('admin.missing.police')}: 122</strong> | <strong>{t('admin.missing.civilProtection')}: 180</strong> | <strong>{t('admin.missing.ambulance')}: 123</strong>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    </MainLayout>
  );
}
