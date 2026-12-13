import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { AlertTriangle, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getSavedGasEmergencyCallNumber } from './gasCompany';

type HazardType = 'flood' | 'building-collapse' | 'fire' | 'gas-leak' | 'electric' | 'road-accident';
type NearbyQuery = { lat: number; lng: number };
type SearchState = 'idle' | 'loading' | 'ready' | 'error';
type LocationState = 'checking' | 'locating' | 'located' | 'approximate' | 'country' | 'manual' | 'error';
type LocationPoint = { lat: number; lng: number };

interface NearbyHazard {
  id: string;
  type: HazardType;
  area: string;
  confirmed_at: string;
}

interface PinMapEventsProps {
  point: LocationPoint | null;
  onSelect: (point: LocationPoint) => void;
}

interface NearbyResponse {
  success: boolean;
  data: unknown;
  scope?: 'point' | 'approximate' | 'country' | 'governorate';
  location?: { kind: 'approximate'; label: string; radius_km: number } | null;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
const EGYPT_CENTER: [number, number] = [26.8206, 30.8025];
const PRIORITY_TYPES = new Set<HazardType>(['electric', 'gas-leak']);
const HAZARD_TYPES: HazardType[] = [
  'flood', 'building-collapse', 'fire', 'gas-leak', 'electric', 'road-accident'
];
const LOCATION_ICON = L.divIcon({
  className: 'najda-nearby-location-pin',
  html: '<div style="width:28px;height:28px;border:3px solid white;border-radius:50% 50% 50% 0;background:#4f46e5;transform:rotate(-45deg);box-shadow:0 2px 6px #0005"></div>',
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

const isNearbyHazard = (value: unknown): value is NearbyHazard => {
  if (typeof value !== 'object' || value === null) return false;
  const hazard = value as Partial<NearbyHazard>;
  return typeof hazard.id === 'string' &&
    typeof hazard.type === 'string' &&
    HAZARD_TYPES.includes(hazard.type as HazardType) &&
    typeof hazard.area === 'string' &&
    typeof hazard.confirmed_at === 'string';
};

const isEgyptLocation = ({ lat, lng }: LocationPoint) =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= 22 &&
  lat <= 32.2 &&
  lng >= 24.5 &&
  lng <= 36.9;

const distanceMeters = (first: LocationPoint, second: LocationPoint) => {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(second.lat - first.lat);
  const longitudeDelta = radians(second.lng - first.lng);
  const haversine = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) *
    Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

const formatTimeSince = (timestamp: string, language: string) => {
  const confirmedAt = Date.parse(timestamp);
  if (!Number.isFinite(confirmedAt)) return '';

  const elapsedSeconds = Math.max(0, (Date.now() - confirmedAt) / 1000);
  const formatter = new Intl.RelativeTimeFormat(language === 'ar' ? 'ar-EG' : 'en', { numeric: 'auto' });
  if (elapsedSeconds < 60) return formatter.format(0, 'second');
  if (elapsedSeconds < 60 * 60) return formatter.format(-Math.floor(elapsedSeconds / 60), 'minute');
  if (elapsedSeconds < 24 * 60 * 60) return formatter.format(-Math.floor(elapsedSeconds / (60 * 60)), 'hour');
  return formatter.format(-Math.floor(elapsedSeconds / (24 * 60 * 60)), 'day');
};

const PinMapEvents: React.FC<PinMapEventsProps> = ({ point, onSelect }) => {
  const map = useMap();

  useEffect(() => {
    if (point) map.flyTo([point.lat, point.lng], Math.max(map.getZoom(), 13));
  }, [map, point]);

  useMapEvents({
    click(event) {
      onSelect({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });

  return null;
};

const NearbyWarningsBanner: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchState, setSearchState] = useState<SearchState>('idle');
  const [locationState, setLocationState] = useState<LocationState>('checking');
  const [permissionPromptShown, setPermissionPromptShown] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [approximateArea, setApproximateArea] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPoint, setManualPoint] = useState<LocationPoint | null>(null);
  const [hazards, setHazards] = useState<NearbyHazard[]>([]);
  const [isReadingLocation, setIsReadingLocation] = useState(true);
  const locationRequested = useRef(false);
  const manualOverride = useRef(false);
  const latestAutomaticPoint = useRef<LocationPoint | null>(null);
  const lastWatchUpdateAt = useRef(0);
  const watchId = useRef<number | null>(null);
  const watchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWatchPosition = useRef<GeolocationPosition | null>(null);
  const nearbyRequestId = useRef(0);
  const lastNearbyRequest = useRef<{ query?: NearbyQuery; fromIpFallback: boolean } | null>(null);
  const permissionQuery = useRef<Promise<PermissionStatus> | null>(null);
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';

  const fetchHazards = useCallback(async (query?: NearbyQuery, fromIpFallback = false) => {
    const requestId = ++nearbyRequestId.current;
    lastNearbyRequest.current = { query, fromIpFallback };
    setSearchState('loading');
    try {
      const response = await axios.get<NearbyResponse>(`${API_BASE_URL}/api/public/hazards/nearby`, {
        params: query,
      });
      if (!response.data?.success || !Array.isArray(response.data.data)) {
        throw new Error('Nearby hazards response has an invalid shape.');
      }

      const publicHazards = response.data.data.filter(isNearbyHazard);
      publicHazards.sort((first, second) =>
        Number(PRIORITY_TYPES.has(second.type)) - Number(PRIORITY_TYPES.has(first.type))
      );
      if (requestId !== nearbyRequestId.current) return false;
      setHazards(publicHazards.slice(0, 3));
      setSearchState('ready');

      if (fromIpFallback && !manualOverride.current) {
        if (response.data.scope === 'approximate' &&
            response.data.location?.kind === 'approximate' &&
            typeof response.data.location.label === 'string' &&
            response.data.location.label.trim() &&
            response.data.location.radius_km === 10) {
          setApproximateArea(response.data.location.label);
          setLocationState('approximate');
        } else {
          setApproximateArea('');
          setLocationState('country');
        }
        setIsReadingLocation(false);
      }
      return true;
    } catch {
      if (requestId !== nearbyRequestId.current) return false;
      setSearchState('error');
      if (fromIpFallback && !manualOverride.current && !latestAutomaticPoint.current) {
        setLocationState('country');
        setIsReadingLocation(false);
      }
      console.error('Could not load nearby public hazards.');
      return false;
    }
  }, []);

  const fallbackToIp = useCallback((notice?: string) => {
    if (manualOverride.current) return;
    setPermissionPromptShown(false);
    setLocationNotice(notice || null);
    setLocationState('locating');
    setIsReadingLocation(true);
    void fetchHazards(undefined, true);
  }, [fetchHazards]);

  const stopWatching = useCallback(() => {
    if (watchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    if (watchTimer.current !== null) {
      clearTimeout(watchTimer.current);
      watchTimer.current = null;
    }
    pendingWatchPosition.current = null;
  }, []);

  const applyAutomaticPosition = useCallback((position: GeolocationPosition) => {
    if (manualOverride.current) return false;
    const point = { lat: position.coords.latitude, lng: position.coords.longitude };
    if (!isEgyptLocation(point)) return false;

    latestAutomaticPoint.current = point;
    lastWatchUpdateAt.current = Date.now();
    setPermissionPromptShown(false);
    setApproximateArea('');
    setLocationState('located');
    setLocationNotice(null);
    setIsReadingLocation(false);
    void fetchHazards(point);
    return true;
  }, [fetchHazards]);

  const applyWatchedPosition = useCallback((position: GeolocationPosition) => {
    if (manualOverride.current) return;
    const point = { lat: position.coords.latitude, lng: position.coords.longitude };
    const previousPoint = latestAutomaticPoint.current;
    if (!isEgyptLocation(point) || !previousPoint || distanceMeters(previousPoint, point) <= 300) return;

    const apply = (nextPosition: GeolocationPosition) => {
      watchTimer.current = null;
      pendingWatchPosition.current = null;
      if (!manualOverride.current) applyAutomaticPosition(nextPosition);
    };
    const elapsed = Date.now() - lastWatchUpdateAt.current;
    if (elapsed >= 5000) {
      apply(position);
      return;
    }

    pendingWatchPosition.current = position;
    if (watchTimer.current === null) {
      watchTimer.current = setTimeout(() => {
        if (pendingWatchPosition.current) apply(pendingWatchPosition.current);
      }, 5000 - elapsed);
    }
  }, [applyAutomaticPosition]);

  const startWatching = useCallback(() => {
    if (!navigator.geolocation || watchId.current !== null || manualOverride.current) return;
    watchId.current = navigator.geolocation.watchPosition(
      applyWatchedPosition,
      (error) => {
        if (error.code === 1 && !manualOverride.current) stopWatching();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, [applyWatchedPosition, stopWatching]);

  const requestLocation = useCallback((initialAttempt: 'high' | 'retry') => {
    if (locationRequested.current || manualOverride.current) return;
    locationRequested.current = true;

    if (!navigator.geolocation) {
      fallbackToIp();
      return;
    }

    setLocationState(initialAttempt === 'high' ? 'locating' : 'checking');
    setIsReadingLocation(true);

    const readPosition = (retry: boolean) => {
      const options: PositionOptions = retry || initialAttempt === 'retry'
        ? { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 }
        : { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 };

      try {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (manualOverride.current) return;
            if (applyAutomaticPosition(position)) {
              startWatching();
            } else {
              fallbackToIp();
            }
          },
          () => {
            if (manualOverride.current) return;
            if (!retry && initialAttempt === 'high') {
              readPosition(true);
              return;
            }
            fallbackToIp();
          },
          options
        );
      } catch {
        if (!retry && initialAttempt === 'high') {
          readPosition(true);
          return;
        }
        fallbackToIp();
      }
    };

    readPosition(false);
  }, [applyAutomaticPosition, fallbackToIp, startWatching]);

  useEffect(() => {
    let cancelled = false;
    let permissionStatus: PermissionStatus | null = null;

    const initializeLocation = async () => {
      if (!window.isSecureContext) {
        fallbackToIp('citizen.home.nearby.insecureContext');
        return;
      }

      if (!navigator.permissions?.query) {
        requestLocation('high');
        return;
      }

      try {
        permissionQuery.current ??= navigator.permissions.query({ name: 'geolocation' });
        const status = await permissionQuery.current;
        if (cancelled) return;
        permissionStatus = status;
        status.onchange = () => {
          if (cancelled || manualOverride.current || status.state !== 'denied') return;
          stopWatching();
          if (!locationRequested.current) requestLocation('retry');
        };

        if (status.state === 'denied') {
          requestLocation('retry');
        } else {
          if (status.state === 'prompt') {
            setPermissionPromptShown(true);
            requestLocation('high');
          } else {
            requestLocation('high');
          }
        }
      } catch {
        if (!cancelled) requestLocation('high');
      }
    };

    void initializeLocation();
    return () => {
      cancelled = true;
      if (permissionStatus) permissionStatus.onchange = null;
      stopWatching();
    };
  }, [fallbackToIp, requestLocation, stopWatching]);

  const chooseManualLocation = (point: LocationPoint) => {
    if (!isEgyptLocation(point)) return;
    manualOverride.current = true;
    stopWatching();
    setManualPoint(point);
    setApproximateArea('');
    setLocationState('manual');
    setLocationNotice(null);
    setIsReadingLocation(false);
    void fetchHazards(point);
  };

  const retryNearby = () => {
    const lastRequest = lastNearbyRequest.current;
    if (!lastRequest) return;
    void fetchHazards(lastRequest.query, lastRequest.fromIpFallback);
  };

  const getCallNumber = (type: HazardType) =>
    type === 'electric' ? '121' : getSavedGasEmergencyCallNumber();

  const mapPoint = manualPoint ?? latestAutomaticPoint.current;

  const locationSummary = (() => {
    if (locationState === 'located') {
      return t('citizen.home.nearby.youAreAt', { area: t('citizen.home.nearby.currentLocation') });
    }
    if (locationState === 'manual') {
      return t('citizen.home.nearby.youAreAt', { area: t('citizen.home.nearby.mapSelected') });
    }
    if (locationState === 'approximate') {
      return t('citizen.home.nearby.approximateLocation', { area: approximateArea });
    }
    if (locationState === 'country') return t('citizen.home.nearby.locationUnresolved');
    if (locationState === 'error') return t('citizen.home.nearby.error');
    return null;
  })();

  return (
    <section
      aria-labelledby="nearby-warnings-heading"
      className="rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-1 h-6 w-6 shrink-0 text-sky-700" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="nearby-warnings-heading" className="text-lg font-extrabold text-slate-950">
                {t('citizen.home.nearby.title')}
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">{t('citizen.home.nearby.description')}</p>
            </div>
          </div>

          {permissionPromptShown && (
            <p className="mt-3 text-sm text-slate-700" role="status">
              {t('citizen.home.nearby.permissionPrompt')}
            </p>
          )}

          {isReadingLocation && (
            <div className="mt-4 flex items-center gap-3" role="status" aria-label={t('citizen.home.nearby.locating')}>
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" aria-hidden="true" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-slate-700">{t('citizen.home.nearby.locating')}</p>
                <div className="mt-2 h-2 w-3/4 animate-pulse rounded bg-slate-200" />
                <div className="mt-1.5 h-2 w-1/2 animate-pulse rounded bg-slate-200" />
              </div>
            </div>
          )}

          {locationSummary && (
            <p
              className={`mt-3 text-sm font-semibold ${locationState === 'error' || locationState === 'country' ? 'text-amber-900' : 'text-slate-800'}`}
              role="status"
              aria-live="polite"
            >
              {locationSummary}
            </p>
          )}

          {locationNotice && (
            <p className="mt-2 text-xs text-amber-900" role="status">
              {t(locationNotice)}
            </p>
          )}

          {(locationState === 'located' || locationState === 'manual' ||
            locationState === 'approximate' || locationState === 'country' ||
            locationState === 'error') && (
            <button
              type="button"
              onClick={() => setManualOpen((open) => !open)}
              className="mt-2 text-xs font-semibold text-indigo-800 underline underline-offset-2"
            >
              {t('citizen.home.nearby.preciseLocation')}
            </button>
          )}

          {manualOpen && (
            <div className="mt-3">
              <p className="mb-2 text-xs text-slate-600">{t('citizen.home.nearby.pinHelp')}</p>
              <div className="relative h-48 overflow-hidden rounded-xl border border-slate-200">
                <MapContainer
                  center={mapPoint ? [mapPoint.lat, mapPoint.lng] : EGYPT_CENTER}
                  zoom={mapPoint ? 15 : 5}
                  className="h-full w-full"
                  aria-label={t('citizen.home.nearby.mapLabel')}
                >
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  />
                  <PinMapEvents point={mapPoint} onSelect={chooseManualLocation} />
                  {mapPoint && (
                    <Marker
                      position={[mapPoint.lat, mapPoint.lng]}
                      icon={LOCATION_ICON}
                      draggable
                      eventHandlers={{
                        dragend(event) {
                          const point = (event.target as L.Marker).getLatLng();
                          chooseManualLocation({ lat: point.lat, lng: point.lng });
                        },
                      }}
                    />
                  )}
                </MapContainer>
                <span className="pointer-events-none absolute start-2 top-2 z-[1000] rounded-md bg-white/90 px-2 py-1 text-[11px] font-semibold text-slate-600">
                  {t('citizen.home.nearby.localMapNotice')}
                </span>
              </div>
            </div>
          )}

          {searchState === 'loading' && !isReadingLocation && (
            <p className="mt-4 text-sm font-semibold text-slate-700" role="status" aria-live="polite">
              {t('citizen.home.nearby.loading')}
            </p>
          )}

          {searchState === 'error' && (
            <div className="mt-4 flex flex-wrap items-center gap-3" role="alert">
              <p className="text-sm font-semibold text-red-700">
                {t('citizen.home.nearby.error')}
              </p>
              <button
                type="button"
                onClick={retryNearby}
                className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-50"
              >
                {t('citizen.home.nearby.retry')}
              </button>
            </div>
          )}

          {searchState === 'ready' && (
            hazards.length === 0 ? (
              <p className="mt-4 rounded-xl bg-white/80 px-3 py-3 text-sm text-slate-700" role="status">
                {t(locationState === 'country' ? 'citizen.home.nearby.noCountryResults' : 'citizen.home.nearby.noResults')}
              </p>
            ) : (
              <ul className="mt-4 space-y-3" aria-label={t('citizen.home.nearby.title')}>
                {hazards.map((hazard) => {
                  const hasCallButton = hazard.type === 'electric' || hazard.type === 'gas-leak';
                  const callNumber = hasCallButton ? getCallNumber(hazard.type) : '';
                  const callLabel = hazard.type === 'electric'
                    ? 'citizen.home.nearby.callElectricity'
                    : 'citizen.home.nearby.callGas';

                  return (
                    <li key={hazard.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900">
                            {t(`citizen.map.hazards.${hazard.type}`, { defaultValue: t('citizen.home.nearby.unknownType') })}
                          </p>
                          <p className="mt-1 text-sm text-slate-700">
                            {hazard.area || t('citizen.home.nearby.areaUnavailable')}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {t('citizen.home.nearby.confirmedAgo', {
                              time: formatTimeSince(hazard.confirmed_at, language)
                            })}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {hasCallButton && (
                            <a
                              href={`tel:${callNumber}`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-sm font-bold text-red-800 hover:bg-red-100"
                            >
                              <Phone className="h-4 w-4" aria-hidden="true" />
                              {t(callLabel)} <span dir="ltr">{callNumber}</span>
                            </a>
                          )}
                          <Link
                            to="/citizen/map"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <MapPin className="h-4 w-4" aria-hidden="true" />
                            {t('citizen.home.nearby.openMap')}
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          )}
        </div>
      </div>
    </section>
  );
};

export default NearbyWarningsBanner;
