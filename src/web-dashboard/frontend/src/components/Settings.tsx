import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Shield, Users, User } from 'lucide-react';
import MainLayout from './MainLayout';
import { useTranslation } from 'react-i18next';

const Settings: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();

  const getRoleColor = (role: string) => {
    switch (role) {
      case 'admin': return 'bg-red-100 text-red-800 border-red-200';
      case 'responder': return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'citizen': return 'bg-green-100 text-green-800 border-green-200';
      default: return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'admin': return <Shield className="w-5 h-5" />;
      case 'responder': return <Users className="w-5 h-5" />;
      case 'citizen': return <User className="w-5 h-5" />;
      default: return <User className="w-5 h-5" />;
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(word => word.charAt(0))
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <MainLayout>
      <div className="p-4 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <h1 className="text-2xl font-bold text-gray-900">{t('staff.settings')}</h1>
          <section className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-medium text-gray-900 mb-6">{t('admin.settings.profile')}</h2>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Profile Avatar & Basic Info */}
            <div className="lg:col-span-1 flex flex-col items-center text-center">
              <div className="w-24 h-24 bg-gradient-to-br from-blue-500 to-blue-700 rounded-full flex items-center justify-center text-white text-3xl font-bold mb-4">
                {getInitials(user?.name || t('admin.settings.unknownUser'))}
              </div>
              <h3 className="text-xl font-medium text-gray-900 mb-2">{user?.name || t('admin.settings.unknownUser')}</h3>
              <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium border ${getRoleColor(user?.role || '')}`}>
                {getRoleIcon(user?.role || '')}
                {user?.role ? t(`admin.settings.role.${user.role}`, { defaultValue: t('admin.settings.unknownRole') }) : ''}
              </div>
            </div>

            {/* Profile Details */}
            <div className="lg:col-span-2">
              <h4 className="text-lg font-medium text-gray-900 mb-4">{t('admin.settings.accountInformation')}</h4>
              <div className="space-y-3">
                <div className="flex items-center justify-between py-2 border-b border-gray-100">
                  <span className="text-gray-600 font-normal">{t('admin.settings.individualId')}</span>
                  <span className="text-gray-900 font-medium">{user?.individualId || t('admin.review.notAvailable')}</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-gray-100">
                  <span className="text-gray-600 font-normal">{t('admin.review.fullName')}</span>
                  <span className="text-gray-900 font-medium">{user?.name || t('admin.review.notProvided')}</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-gray-100">
                  <span className="text-gray-600 font-normal">{t('admin.settings.emailAddress')}</span>
                  <span className="text-gray-900 font-medium">{user?.email || t('admin.review.notProvided')}</span>
                </div>
                {user?.phone && (
                  <div className="flex items-center justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-600 font-normal">{t('admin.missingVerification.phone')}</span>
                    <span className="text-gray-900 font-medium">{user.phone}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          </section>
        </div>
      </div>
    </MainLayout>
  );
};

export default Settings;
