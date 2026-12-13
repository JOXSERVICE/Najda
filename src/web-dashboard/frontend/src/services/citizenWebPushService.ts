const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export interface CitizenNotification {
  id: string;
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
  url: string;
  createdAt: string;
  read: boolean;
}

interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  publicKey?: string;
}

const VAPID_CACHE_KEY = 'citizenPush.vapidPublicKey.v1';
const VAPID_UNAVAILABLE = 'unavailable';
let vapidPublicKeyRequest: Promise<string | null> | null = null;

const request = async <T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<ApiResponse<T>> => {
  const response = await fetch(`${API_BASE_URL}/api/citizen-push${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...init.headers
    }
  });
  const result = await response.json() as ApiResponse<T>;
  if (!response.ok) {
    throw new Error(result.message || 'The notification request failed.');
  }
  return result;
};

export const getVapidPublicKey = (): Promise<string | null> => {
  if (vapidPublicKeyRequest) return vapidPublicKeyRequest;

  vapidPublicKeyRequest = (async () => {
    const cached = window.sessionStorage.getItem(VAPID_CACHE_KEY);
    if (cached === VAPID_UNAVAILABLE) return null;
    if (cached?.startsWith('key:')) return cached.slice(4);

    try {
      const response = await fetch(`${API_BASE_URL}/api/citizen-push/vapid-public-key`);
      const result = await response.json() as ApiResponse<never>;
      if (response.status === 503) {
        window.sessionStorage.setItem(VAPID_CACHE_KEY, VAPID_UNAVAILABLE);
        return null;
      }
      if (!response.ok || !result.success || !result.publicKey) {
        throw new Error(result.message || 'Web Push configuration could not be loaded.');
      }
      window.sessionStorage.setItem(VAPID_CACHE_KEY, `key:${result.publicKey}`);
      return result.publicKey;
    } catch (error) {
      window.sessionStorage.setItem(VAPID_CACHE_KEY, VAPID_UNAVAILABLE);
      throw error;
    }
  })();

  return vapidPublicKeyRequest;
};

const decodeVapidKey = (key: string): Uint8Array => {
  const padding = '='.repeat((4 - key.length % 4) % 4);
  const base64 = (key + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
};

export const enableCitizenPush = async (publicKey: string, token: string): Promise<void> => {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('هذا المتصفح لا يدعم إشعارات الويب.');
  }

  const permissionRequest = Notification.requestPermission();
  const permission = await permissionRequest;
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'إذن الإشعارات مرفوض. غيّر الإذن من إعدادات المتصفح.'
      : 'لم يتم السماح بالإشعارات.');
  }

  const registration = await navigator.serviceWorker.register('/service-worker.js', { scope: '/' });
  const subscription = await registration.pushManager.getSubscription() ||
    await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(publicKey)
    });
  const result = await request<never>('/subscriptions', token, {
    method: 'POST',
    body: JSON.stringify({ subscription: subscription.toJSON() })
  });
  if (!result.success) throw new Error('تعذر حفظ إعداد الإشعارات.');
};

export const removeCurrentCitizenPush = async (token: string): Promise<void> => {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;

  const result = await request<{ removed: number }>('/subscriptions', token, {
    method: 'DELETE',
    body: JSON.stringify({ endpoint: subscription.endpoint })
  });
  if (!result.success) throw new Error('تعذر إزالة اشتراك الإشعارات من الحساب.');
  await subscription.unsubscribe();
};

export const getCitizenNotifications = async (token: string): Promise<CitizenNotification[]> => {
  const result = await request<CitizenNotification[]>('/notifications', token);
  if (!result.success || !result.data) throw new Error('تعذر تحميل الإشعارات.');
  return result.data;
};

export const markCitizenNotificationRead = async (id: string, token: string): Promise<void> => {
  const result = await request<never>(`/notifications/${encodeURIComponent(id)}/read`, token, {
    method: 'PATCH',
    body: JSON.stringify({})
  });
  if (!result.success) throw new Error('تعذر تحديث الإشعار.');
};
