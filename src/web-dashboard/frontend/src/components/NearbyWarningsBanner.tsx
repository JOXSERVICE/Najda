import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ChevronDown, ChevronUp, MapPin } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { citizenAuthService } from '../services/citizenAuthService';

type HazardType = 'flood' | 'building-collapse' | 'fire' | 'gas-leak' | 'electric' | 'road-accident' | 'road-hazard';
type DangerLevel = 'low' | 'medium' | 'high' | 'critical';
type LocationPoint = { lat: number; lng: number };

interface NearbyHazard {
  id: string;
  type: HazardType;
  area: string;
  confirmed_at: string;
  distance_m: number;
  danger_level: DangerLevel;
  water_depth?: number;
}

interface NearbyResponse {
  success: boolean;
  data: NearbyHazard[];
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
const HAZARD_ICONS: Record<HazardType, string> = {
  electric: '⚡',
  'gas-leak': '💨',
  flood: '🌧️',
  'building-collapse': '🏚️',
  fire: '🔥',
  'road-accident': '🚗',
  'road-hazard': '🚧'
};
const DANGER_COLORS: Record<DangerLevel, string> = {
  low: 'border-sky-300 bg-sky-50 text-sky-900',
  medium: 'border-amber-300 bg-amber-50 text-amber-950',
  high: 'border-orange-300 bg-orange-50 text-orange-950',
  critical: 'border-red-300 bg-red-50 text-red-950'
};

const formatTimeSince = (timestamp: string, language: string) => {
  const confirmedAt = Date.parse(timestamp);
  if (!Number.isFinite(confirmedAt)) return '';
  const elapsedSeconds = Math.max(0, (Date.now() - confirmedAt) / 1000);
  const formatter = new Intl.RelativeTimeFormat(language === 'ar' ? 'ar-EG' : 'en', { numeric: 'auto' });
  if (elapsedSeconds < 60) return formatter.format(0, 'second');
  if (elapsedSeconds < 3600) return formatter.format(-Math.floor(elapsedSeconds / 60), 'minute');
  if (elapsedSeconds < 86400) return formatter.format(-Math.floor(elapsedSeconds / 3600), 'hour');
  return formatter.format(-Math.floor(elapsedSeconds / 86400), 'day');
};

const formatDistance = (distanceMeters: number, language: string) => {
  const formatter = new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en', {
    maximumFractionDigits: distanceMeters >= 1000 ? 1 : 0
  });
  return distanceMeters >= 1000
    ? `${formatter.format(distanceMeters / 1000)} ${language === 'ar' ? 'كم' : 'km'}`
    : `${formatter.format(distanceMeters)} ${language === 'ar' ? 'م' : 'm'}`;
};

const NearbyWarningsBanner: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [token, setToken] = useState(() => citizenAuthService.getToken());
  const [point, setPoint] = useState<LocationPoint | null>(null);
  const [hazards, setHazards] = useState<NearbyHazard[]>([]);
  const [loading, setLoading] = useState(() => Boolean(citizenAuthService.getToken()));
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const locationRequested = useRef(false);
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';

  const loadNearby = useCallback(async (location: LocationPoint, authToken: string) => {
    setLoading(true);
    setError(false);
    try {
      const response = await axios.post<NearbyResponse>(
        `${API_BASE_URL}/api/hazards/nearby`,
        location,
        { headers: { Authorization: `Bearer ${authToken}` } }
      );
      if (!response.data?.success || !Array.isArray(response.data.data)) {
        throw new Error('Nearby hazards response has an invalid shape.');
      }
      setHazards(response.data.data.slice(0, 5));
    } catch (requestError) {
      if (axios.isAxiosError(requestError) && requestError.response?.status === 401) {
        citizenAuthService.logout();
        setToken(null);
      }
      setError(true);
      console.error('Could not load nearby warnings.');
    } finally {
      setLoading(false);
    }
  }, []);

  const detectLocation = useCallback(async () => {
    const authToken = citizenAuthService.getToken();
    if (!authToken) {
      setToken(null);
      return;
    }
    setToken(authToken);
    setError(false);
    setLoading(true);
    try {
      const profile = await citizenAuthService.getProfile();
      if (!profile.success || !profile.citizen) {
        citizenAuthService.logout();
        setToken(null);
        setLoading(false);
        return;
      }
    } catch {
      setLoading(false);
      setError(true);
      return;
    }
    if (!navigator.geolocation) {
      setLoading(false);
      setError(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const detectedPoint = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
        setPoint(detectedPoint);
        void loadNearby(detectedPoint, authToken);
      },
      () => {
        setLoading(false);
        setError(true);
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 15_000 }
    );
  }, [loadNearby]);

  useEffect(() => {
    if (!token || locationRequested.current) return;
    locationRequested.current = true;
    detectLocation();
  }, [detectLocation, token]);

  const openIncident = (hazard: NearbyHazard) => {
    const kind = hazard.type === 'road-hazard' ? 'road' : 'hazard';
    navigate(`/citizen/map?incident=${encodeURIComponent(hazard.id)}&kind=${kind}`);
  };

  const hazardLabel = (hazard: NearbyHazard) => hazard.type === 'road-hazard'
    ? t('citizen.home.nearby.roadHazard')
    : t(`citizen.map.hazards.${hazard.type}`, { defaultValue: t('citizen.home.nearby.unknownType') });

  if (!token) {
    return (
      <section className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <p className="text-sm font-semibold text-slate-700">{t('citizen.home.nearby.loginPrompt')}</p>
        <button
          type="button"
          onClick={() => navigate('/citizen/login')}
          className="shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700"
        >
          {t('auth.login')}
        </button>
      </section>
    );
  }

  if (!loading && !error && point && hazards.length === 0) {
    return (
      <p className="py-2 text-sm text-slate-600" role="status">
        {t('citizen.home.nearby.noResults')}
      </p>
    );
  }

  const topHazard = hazards[0];
  const toggleLabel = hazards.length === 1
    ? t('citizen.home.nearby.count_one', { count: 1 })
    : t('citizen.home.nearby.count', { count: hazards.length });

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex min-h-14 items-center gap-2 px-2.5 py-1.5">
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={toggleLabel}
          onClick={() => setExpanded((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-2 text-start"
        >
          <MapPin className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          <span className="min-w-0 truncate text-xs font-semibold text-slate-600">
            {topHazard?.area || t('citizen.home.nearby.currentArea')}
          </span>
          <span className="shrink-0 text-xs font-extrabold text-slate-900">{toggleLabel}</span>
          {expanded
            ? <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            : <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />}
        </button>
        {topHazard && (
          <button
            type="button"
            onClick={() => openIncident(topHazard)}
            className={`inline-flex max-w-[42%] shrink-0 items-center gap-1 truncate rounded-full border px-2 py-1 text-[11px] font-bold ${DANGER_COLORS[topHazard.danger_level]}`}
          >
            <span aria-hidden="true">{HAZARD_ICONS[topHazard.type]}</span>
            <span className="truncate">{hazardLabel(topHazard)}</span>
            <span className="whitespace-nowrap" dir="auto">{formatDistance(topHazard.distance_m, language)}</span>
          </button>
        )}
      </div>

      {loading && (
        <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500" role="status">
          {t('citizen.home.nearby.loading')}
        </p>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2" role="alert">
          <p className="text-xs font-semibold text-red-700">{t('citizen.home.nearby.error')}</p>
          <button
            type="button"
            onClick={() => point ? void loadNearby(point, token) : detectLocation()}
            className="rounded-md border border-red-300 px-2.5 py-1 text-xs font-bold text-red-800 hover:bg-red-50"
          >
            {t('citizen.home.nearby.retry')}
          </button>
        </div>
      )}

      {expanded && hazards.length > 0 && (
        <ul className="max-h-64 space-y-1 overflow-y-auto border-t border-slate-100 p-2" aria-label={t('citizen.home.nearby.title')}>
          {hazards.map((hazard) => (
            <li key={`${hazard.type}-${hazard.id}`}>
              <button
                type="button"
                onClick={() => openIncident(hazard)}
                className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-start ${DANGER_COLORS[hazard.danger_level]}`}
              >
                <span className="shrink-0 text-base" aria-hidden="true">{HAZARD_ICONS[hazard.type]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold">{hazardLabel(hazard)}</span>
                  <span className="block truncate text-[11px] opacity-80">
                    {hazard.area || t('citizen.home.nearby.areaUnavailable')}
                  </span>
                  {hazard.type === 'flood' && (
                    <span className="block text-[11px] font-semibold">
                      {t('citizen.home.nearby.waterDepth', {
                        depth: typeof hazard.water_depth === 'number' && Number.isFinite(hazard.water_depth)
                          ? `${new Intl.NumberFormat(language).format(hazard.water_depth)} ${language === 'ar' ? 'م' : 'm'}`
                          : t('citizen.home.nearby.depthUnavailable')
                      })}
                    </span>
                  )}
                  <span className="block text-[11px] opacity-80">
                    {t('citizen.home.nearby.confirmedAgo', {
                      time: formatTimeSince(hazard.confirmed_at, language)
                    })}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] font-bold" dir="auto">
                  {t('citizen.home.nearby.distance', { distance: formatDistance(hazard.distance_m, language) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default NearbyWarningsBanner;
