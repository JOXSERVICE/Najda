import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { citizenAuthService } from '../services/citizenAuthService';
import {
  CitizenNotification,
  enableCitizenPush,
  getCitizenNotifications,
  getVapidPublicKey,
  markCitizenNotificationRead
} from '../services/citizenWebPushService';

interface CitizenNotificationControlsProps {
  userId: string;
}

const isIosHomeScreenInstallRequired = (): boolean => {
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isIos && !isStandalone;
};

const CitizenNotificationControls: React.FC<CitizenNotificationControlsProps> = ({ userId }) => {
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);
  const [notifications, setNotifications] = useState<CitizenNotification[]>([]);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const ar = localStorage.getItem('najda-language') !== 'en';

  useEffect(() => {
    let active = true;
    const token = citizenAuthService.getToken();
    const refresh = async () => {
      if (!token) return;
      try {
        const items = await getCitizenNotifications(token);
        if (active) setNotifications(items);
      } catch (error) {
        if (active) console.error('Failed to refresh citizen notifications:', error);
      } finally {
        if (active) setLoading(false);
      }
    };

    void getVapidPublicKey()
      .then((key) => { if (active) setPublicKey(key); })
      .catch((error: Error) => {
        if (active) console.error('Failed to load Web Push configuration:', error.message);
      });

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistration('/')
        .then((registration) => registration?.pushManager.getSubscription())
        .then((subscription) => { if (active) setPushEnabled(Boolean(subscription)); })
        .catch((error: Error) => console.error('Failed to inspect Web Push subscription:', error.message));
    }

    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [userId]);

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setPanelOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, []);

  const enableNotifications = async () => {
    if (isIosHomeScreenInstallRequired()) {
      toast(ar
        ? 'على iPhone: ضيف الموقع للشاشة الرئيسية أولًا، ثم افتحه من الأيقونة وفعّل الإشعارات.'
        : 'On iPhone: Add this website to the Home Screen first, open it from its icon, then enable notifications.');
      return;
    }
    if (!publicKey) {
      toast.error(ar ? 'إشعارات الويب غير مُعدّة على الخادم بعد.' : 'Web Push is not configured on the server yet.');
      return;
    }
    const token = citizenAuthService.getToken();
    if (!token) {
      toast.error(ar ? 'سجّل الدخول أولًا لتفعيل الإشعارات.' : 'Sign in before enabling notifications.');
      return;
    }
    try {
      await enableCitizenPush(publicKey, token);
      setPushEnabled(true);
      toast.success(ar ? 'تم تفعيل إشعارات حل البلاغات.' : 'Resolved-report notifications are enabled.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : (ar ? 'تعذر تفعيل الإشعارات.' : 'Could not enable notifications.'));
    }
  };

  const openNotification = async (notification: CitizenNotification) => {
    const token = citizenAuthService.getToken();
    try {
      if (token && !notification.read) {
        await markCitizenNotificationRead(notification.id, token);
        setNotifications((current) => current.map((item) =>
          item.id === notification.id ? { ...item, read: true } : item
        ));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update notification.');
    }
    if (notification.url.startsWith('/') && !notification.url.startsWith('//')) {
      setPanelOpen(false);
      navigate(notification.url);
    }
  };

  const unreadCount = notifications.filter((notification) => !notification.read).length;

  return (
    <div className="flex items-center gap-2">
      <div className="relative" ref={panelRef}>
        <button
          type="button"
          onClick={() => setPanelOpen((open) => !open)}
          aria-label={ar ? 'إشعارات البلاغات' : 'Report notifications'}
          aria-expanded={panelOpen}
          className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100"
        >
          {unreadCount ? <BellRing className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] text-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
        {panelOpen && (
          <div className="absolute right-0 z-[60] mt-2 max-h-[min(70vh,28rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
            <h2 className="px-3 py-2 text-sm font-bold text-slate-900">
              {ar ? 'إشعاراتك' : 'Your notifications'}
            </h2>
            {loading ? (
              <p className="px-3 py-4 text-sm text-slate-500">{ar ? 'جارٍ التحميل...' : 'Loading...'}</p>
            ) : notifications.length === 0 ? (
              <p className="px-3 py-4 text-sm text-slate-500">{ar ? 'لا توجد إشعارات.' : 'No notifications yet.'}</p>
            ) : notifications.map((notification) => (
              <button
                type="button"
                key={notification.id}
                onClick={() => { void openNotification(notification); }}
                className={`mb-1 w-full rounded-xl p-3 text-left ${notification.read ? 'bg-white' : 'bg-indigo-50'} hover:bg-indigo-100`}
              >
                <span className="block text-sm font-bold text-slate-900">
                  {ar ? notification.title_ar : notification.title_en}
                </span>
                <span className="mt-1 block text-xs text-slate-600">
                  {ar ? notification.body_ar : notification.body_en}
                </span>
                <span className="mt-2 block text-[11px] text-slate-400">
                  {new Date(notification.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-EG')}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col items-start">
        <button
          type="button"
          onClick={() => { void enableNotifications(); }}
          disabled={pushEnabled}
          className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:cursor-default disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-800"
        >
          {pushEnabled
            ? (ar ? 'الإشعارات مفعّلة' : 'Notifications enabled')
            : (ar ? 'فعّل الإشعارات' : 'Enable notifications')}
        </button>
        {isIosHomeScreenInstallRequired() && !pushEnabled && (
          <span className="mt-1 max-w-48 text-[10px] leading-4 text-slate-500">
            {ar ? 'على iPhone: ضيف الموقع للشاشة الرئيسية أولًا.' : 'On iPhone: Add this website to the Home Screen first.'}
          </span>
        )}
        {!publicKey && !pushEnabled && (
          <span className="mt-1 max-w-48 text-[10px] leading-4 text-amber-700">
            {ar ? 'إعداد الخادم مطلوب لتفعيل Web Push.' : 'Server setup is required for Web Push.'}
          </span>
        )}
      </div>
    </div>
  );
};

export default CitizenNotificationControls;
