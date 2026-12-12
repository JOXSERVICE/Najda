import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './LanguageSwitcher';

const LoginPage: React.FC = () => {
  const [individualId, setIndividualId] = useState('');
  const [otp, setOtp] = useState('');
  const [showOtp, setShowOtp] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!individualId || !otp) {
      toast.error(t('auth.fillFields'));
      return;
    }

    setIsLoading(true);
    
    try {
      const success = await login(individualId, otp);
      
      if (success) {
        toast.success(t('auth.loginSuccess'));
        navigate('/dashboard');
      }
    } catch (error) {
      console.error('Login failed:', error);
      toast.error(t('auth.loginError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-blue-50">
      <div className="absolute top-4 right-4 rtl:right-auto rtl:left-4 sm:top-6 sm:right-6 sm:rtl:right-auto sm:rtl:left-6 z-10">
        <LanguageSwitcher />
      </div>
      {/* Back to Citizen Portal Link - Mobile Responsive */}
      <button
        onClick={() => navigate('/citizen')}
        className="absolute top-4 left-4 rtl:left-auto rtl:right-4 sm:top-6 sm:left-6 rtl:sm:left-auto rtl:sm:right-6 flex items-center gap-1 sm:gap-2 text-blue-600 hover:text-blue-800 font-medium transition-colors text-sm sm:text-base"
      >
        <svg className="h-4 w-4 sm:h-5 sm:w-5 rtl:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        <span className="hidden sm:inline">{t('auth.backToCitizenPortal')}</span>
        <span className="sm:hidden">{t('auth.back')}</span>
      </button>

      {/* Centered Login Container - Mobile Responsive */}
      <div className="max-w-md w-full px-4 sm:px-6">
        {/* Header Section - Mobile Responsive */}
        <div className="mb-6 sm:mb-8 text-center">
          <div className="flex items-center justify-center mb-3 sm:mb-4">
            <img
              src="/najda.svg"
              alt={t('brand.logoAlt')}
              className="w-10 h-10 sm:w-12 sm:h-12 mr-2 rtl:mr-0 rtl:ml-2 sm:mr-3"
            />
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">
              {t('brand.name')}
            </h1>
          </div>
          <h2 className="text-lg sm:text-xl font-semibold text-gray-800 mb-1 sm:mb-2">
            {t('auth.staffLoginTitle')}
          </h2>
          <p className="text-gray-500 text-xs sm:text-sm">
            {t('auth.platformSubtitle')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
          {/* Individual ID Field - Mobile Responsive */}
          <div>
            <label htmlFor="individualId" className="sr-only">{t('auth.individualId')}</label>
            <input
              id="individualId"
              type="text"
              value={individualId}
              onChange={(e) => setIndividualId(e.target.value)}
              className="w-full px-3 py-2 sm:px-4 sm:py-3 bg-white border border-gray-200 rounded-full focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 text-sm sm:text-base text-gray-700 placeholder-gray-400 shadow-sm"
              placeholder={t('auth.individualIdPlaceholder')}
              disabled={isLoading}
            />
          </div>

          {/* OTP Field - Mobile Responsive */}
          <div>
            <div className="relative">
              <label htmlFor="otp" className="sr-only">{t('auth.password')}</label>
              <input
                id="otp"
                type={showOtp ? 'text' : 'password'}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className="w-full px-3 py-2 sm:px-4 sm:py-3 pr-10 sm:pr-12 rtl:pr-3 rtl:pl-10 sm:rtl:pr-4 sm:rtl:pl-12 bg-white border border-gray-200 rounded-full focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 text-sm sm:text-base text-gray-700 placeholder-gray-400 shadow-sm"
                placeholder={t('auth.passwordPlaceholder')}
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowOtp(!showOtp)}
                className="absolute right-3 rtl:right-auto rtl:left-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                disabled={isLoading}
                aria-label={showOtp ? t('auth.hidePassword') : t('auth.showPassword')}
              >
                {showOtp ? <EyeOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Eye className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>
            </div>
          </div>

          {/* Submit Button - Mobile Responsive */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-blue-600 text-white py-2.5 px-4 sm:py-3 rounded-full font-medium text-sm sm:text-base hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                {t('auth.signingIn')}
              </>
            ) : (
              t('auth.login')
            )}
          </button>
        </form>

        {/* Footer - Mobile Responsive */}
        <div className="text-center mt-4 sm:mt-6 text-xs sm:text-sm text-gray-500">
          <p>{t('brand.name')} - {t('auth.emergencyResponsePlatform')} © 2025</p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
