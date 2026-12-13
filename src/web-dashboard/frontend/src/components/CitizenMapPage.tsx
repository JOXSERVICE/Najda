import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import axios from 'axios';
import toast from 'react-hot-toast';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { EnhancedMapCard } from './EnhancedMapCard';
import CitizenNavbar from './CitizenNavbar';
import { useTranslation } from 'react-i18next';

// Fix for default markers
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface Location {
  lat: number;
  lng: number;
}

interface Disaster {
  _id: string;
  name: string;
  type: string;
  severity: string;
  location: {
    lat: number;
    lng: number;
  };
  affected_radius: number;
  status: string;
}

interface FloodData {
  id: string;
  location: string;
  severity: string;
  water_level: number;
  lat: number;
  lng: number;
  timestamp: string;
  alert_status?: string;
  rising_or_falling?: string;
  remarks?: string;
}

interface ReliefCamp {
  id: string;
  full_name: string;
  address: string;
  latitude: number;
  longitude: number;
  establishment_type: string;
  num_men?: number;
  num_women?: number;
  num_children?: number;
  urgency: string;
  status: string;
  assistance_types: string[];
  distance_km?: number;
}

interface SOSSignal {
  id: string;
  location: {
    lat: number;
    lng: number;
  };
  priority: string;
  status: string;
  timestamp: string;
}

interface UserReport {
  id: string;
  location: {
    lat: number;
    lng: number;
  };
  type: string;
  status: string;
  timestamp: string;
}

interface RoadIncident {
  _id: string;
  incident_id?: string;
  location?: {
    coordinates?: [number, number];
  };
  road_name?: string;
  district?: string;
  condition: string;
  severity: string;
  status: string;
  verification_status: string;
  is_confirmed: boolean;
  expires_at?: string;
}

interface Hazard {
  id: string;
  type: 'flood' | 'building-collapse' | 'fire' | 'gas-leak' | 'electric' | 'road-accident';
  location: Location;
  status: 'verified';
  created_at: string;
}

const HAZARD_MAP_ICONS: Record<Hazard['type'], string> = {
  flood: '🌊',
  'building-collapse': '🏚️',
  fire: '🔥',
  'gas-leak': '💨',
  electric: '⚡',
  'road-accident': '🚗',
};

// Component to update map view
const ChangeView: React.FC<{ center: [number, number]; zoom: number }> = ({ center, zoom }) => {
  const map = useMap();
  const [latitude, longitude] = center;
  useEffect(() => {
    map.setView([latitude, longitude], zoom);
  }, [latitude, longitude, map, zoom]);
  return null;
};

const FocusIncidentMarker: React.FC<{
  point: [number, number] | null;
  markerRef: React.MutableRefObject<L.Marker | null>;
}> = ({ point, markerRef }) => {
  const latitude = point?.[0];
  const longitude = point?.[1];

  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return;
    const timer = window.setTimeout(() => markerRef.current?.openPopup(), 0);
    return () => window.clearTimeout(timer);
  }, [latitude, longitude, markerRef]);

  return null;
};

const CitizenMapPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
  const formatNumber = (value: number, maximumFractionDigits = 2) =>
    new Intl.NumberFormat(language, { maximumFractionDigits }).format(value);
  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(new Date(value));
  const localizedStatus = (value?: string) => {
    if (!value) return t('citizen.map.status.unknown');
    const status = value.toLowerCase().replace(/[\s-]+/g, '_');
    const knownStatuses = ['pending', 'investigating', 'verified', 'resolved', 'active', 'closed', 'rejected', 'approved', 'completed', 'in_progress'];
    return knownStatuses.includes(status) ? t(`citizen.map.status.${status}`) : t('citizen.map.status.unknown');
  };
  const [userLocation, setUserLocation] = useState<Location | null>(null);
  const [disasters, setDisasters] = useState<Disaster[]>([]);
  const [floodData, setFloodData] = useState<FloodData[]>([]);
  const [reliefCamps, setReliefCamps] = useState<ReliefCamp[]>([]);
  const [sosSignals, setSOSSignals] = useState<SOSSignal[]>([]);
  const [externalSOSSignals, setExternalSOSSignals] = useState<any[]>([]);
  const [userReports, setUserReports] = useState<UserReport[]>([]);
  const [roadIncidents, setRoadIncidents] = useState<RoadIncident[]>([]);
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [loading, setLoading] = useState(true);
  const [locationError, setLocationError] = useState('');
  const [showFloods, setShowFloods] = useState(true);
  const [showDisasters, setShowDisasters] = useState(true);
  const [showReliefCamps, setShowReliefCamps] = useState(true);
  const [showSOSSignals, setShowSOSSignals] = useState(true);
  const [showExternalSOS, setShowExternalSOS] = useState(true);
  const [showUserReports, setShowUserReports] = useState(true);
  const [showRoadIncidents, setShowRoadIncidents] = useState(true);
  const [showHazards, setShowHazards] = useState(true);
  const selectedIncidentId = searchParams.get('incident');
  const selectedIncidentKind = searchParams.get('kind');
  const selectedIncidentMarker = useRef<L.Marker | null>(null);

  useEffect(() => {
    getCurrentLocation();
    fetchDisasters();
    fetchFloodData();
    fetchReliefCamps();
    fetchSOSSignals();
    fetchExternalSOSSignals();
    fetchUserReports();
    fetchRoadIncidents();
    fetchHazards();
  }, []);

  const getCurrentLocation = () => {
    setUserLocation(null);
    setLocationError('');
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => {
          console.error('Location error:', error);
          setLocationError(error.code === error.PERMISSION_DENIED
            ? t('citizen.map.locationPermissionDenied')
            : error.code === error.TIMEOUT
              ? t('citizen.map.locationTimeout')
              : t('citizen.map.locationUnavailable'));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    } else {
      setLocationError(t('citizen.map.locationUnsupported'));
    }
  };

  const fetchDisasters = async () => {
    try {
      // HYBRID DATA MODEL: Fetch from MongoDB disasters
      const response = await axios.get(
        `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'}/api/public/disasters`
      );

      if (response.data.success) {
        const mongoDisasters = response.data.data.filter((d: Disaster) => d.status === 'active');
        setDisasters(mongoDisasters);
        console.log(`✅ Loaded ${mongoDisasters.length} disasters from MongoDB`);
      }
    } catch (error) {
      console.error('Disasters fetch error:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchFloodData = async () => {
    setFloodData([]);
  };

  const fetchSOSSignals = async () => {
    try {
      const response = await axios.get(
        `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'}/api/public/sos-signals?limit=100`
      );
      if (response.data.success) {
        const validSignals = response.data.data.filter((sos: SOSSignal) => {
          const hasValidLocation = sos.location && 
                                  typeof sos.location.lat === 'number' && 
                                  typeof sos.location.lng === 'number' &&
                                  !isNaN(sos.location.lat) &&
                                  !isNaN(sos.location.lng);
          
          if (!hasValidLocation) {
            console.warn('⚠️ Invalid public SOS signal location:', sos.id);
          }
          return hasValidLocation;
        });

        setSOSSignals(validSignals);
        console.log(`✅ Loaded ${validSignals.length} valid SOS signals from MongoDB (${response.data.data.length} total)`);
      }
    } catch (error) {
      console.error('SOS signals fetch error:', error);
    }
  };

  const fetchExternalSOSSignals = async () => {
    setExternalSOSSignals([]);
  };

  const fetchUserReports = async () => {
    try {
      const response = await axios.get(
        `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'}/api/public/user-reports?limit=100`
      );
      if (response.data.success) {
        setUserReports(response.data.data);
        console.log(`✅ Loaded ${response.data.data.length} user reports from MongoDB`);
      }
    } catch (error) {
      console.error('User reports fetch error:', error);
    }
  };

  const fetchRoadIncidents = async () => {
    try {
      const response = await axios.get(
        `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'}/api/public/road-reports`,
        { params: { limit: 100, status: 'verified,in_progress' } }
      );
      if (response.data.success) {
        setRoadIncidents(response.data.data.filter((incident: RoadIncident) => incident.is_confirmed));
      }
    } catch (error) {
      console.error('Road incident fetch error:', error);
    }
  };

  const fetchHazards = async () => {
    try {
      const response = await axios.get(
        `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'}/api/hazards`
      );
      if (response.data.success) setHazards(response.data.data);
    } catch (error) {
      console.error('Hazard fetch error:', error);
    }
  };

  const fetchReliefCamps = async () => {
    setReliefCamps([]);
  };

  const getSeverityColor = (severity: string): string => {
    switch (severity.toLowerCase()) {
      case 'critical':
      case 'high':
        return '#dc2626'; // red-600
      case 'medium':
        return '#f59e0b'; // amber-500
      case 'low':
        return '#3b82f6'; // blue-600
      default:
        return '#6b7280'; // gray-500
    }
  };

  const getRadiusMultiplier = (severity: string): number => {
    switch (severity.toLowerCase()) {
      case 'critical':
        return 3000;
      case 'high':
        return 2000;
      case 'medium':
        return 1000;
      default:
        return 500;
    }
  };

  // Custom icons
  const createCustomIcon = (color: string, icon: string) => {
    return L.divIcon({
      html: `<div style="background-color: ${color}; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 3px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3); font-size: 18px;">${icon}</div>`,
      className: '',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -16],
    });
  };

  const userIcon = createCustomIcon('#3b82f6', '📍');
  const floodIcon = (severity: string) => createCustomIcon(getSeverityColor(severity), '🌊');
  const reliefIcon = (urgency: string) => {
    const color = urgency === 'emergency' ? '#dc2626' : 
                  urgency === 'high' ? '#f59e0b' : 
                  urgency === 'medium' ? '#3b82f6' : '#10b981';
    return createCustomIcon(color, '⛺');
  };
  const disasterIcon = (type: string) => {
    const icons: { [key: string]: string } = {
      flood: '🌊',
      earthquake: '🌍',
      cyclone: '🌪️',
      landslide: '⛰️',
      fire: '🔥',
    };
    return createCustomIcon('#dc2626', icons[type.toLowerCase()] || '⚠️');
  };

  const defaultCenter: [number, number] = userLocation
    ? [userLocation.lat, userLocation.lng]
    : [26.8206, 30.8025];
  const selectedRoadIncident = selectedIncidentKind === 'road'
    ? roadIncidents.find((incident) => (incident.incident_id || incident._id) === selectedIncidentId)
    : undefined;
  const selectedHazard = selectedIncidentKind !== 'road'
    ? hazards.find((hazard) => hazard.id === selectedIncidentId)
    : undefined;
  const selectedCoordinates = selectedRoadIncident?.location?.coordinates;
  const selectedPoint: [number, number] | null = selectedCoordinates
    ? [selectedCoordinates[1], selectedCoordinates[0]]
    : selectedHazard
      ? [selectedHazard.location.lat, selectedHazard.location.lng]
      : null;
  const mapCenter = selectedPoint || defaultCenter;
  const mapZoom = selectedPoint ? 15 : 6;

  return (
    <div className="min-h-screen bg-slate-50/80 flex flex-col pb-24 lg:pb-0">
      <CitizenNavbar />

      {/* Page Subheader */}
      <header className="bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/citizen')}
              className="p-2 hover:bg-slate-100 text-slate-600 rounded-xl transition-colors"
              aria-label={t('citizen.map.backHome')}
            >
              <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
            </button>
            <div className="p-2 rounded-2xl bg-sky-50 shrink-0">
              <img src="/icons/flood.png" alt={t('citizen.map.alt')} className="h-7 w-7 object-contain" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">{t('citizen.map.title')}</h1>
              <p className="text-slate-500 text-xs">{t('citizen.map.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              fetchDisasters();
              fetchFloodData();
              fetchReliefCamps();
              fetchSOSSignals();
              fetchExternalSOSSignals();
              fetchUserReports();
              fetchRoadIncidents();
              fetchHazards();
              toast.success(t('citizen.map.refreshSuccess'));
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors shadow-sm shrink-0"
          >
            {t('citizen.map.refresh')}
          </button>
        </div>
      </header>

      {locationError && (
        <div role="alert" className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-sm text-amber-900">
          {locationError}
          <button type="button" onClick={getCurrentLocation} className="ml-3 font-semibold underline">
            {t('citizen.map.redetectLocation')}
          </button>
        </div>
      )}

      {/* Layer Controls */}
      <div className="bg-white/90 border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showDisasters}
                onChange={(e) => setShowDisasters(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded"
              />
              <span>{t('citizen.map.disasters')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showFloods}
                onChange={(e) => setShowFloods(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded"
              />
              <span>{t('citizen.map.floods')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showSOSSignals}
                onChange={(e) => setShowSOSSignals(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded"
              />
              <span>{t('citizen.map.localSos')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showExternalSOS}
                onChange={(e) => setShowExternalSOS(e.target.checked)}
                className="w-3.5 h-3.5 text-red-600 rounded"
              />
              <span>{t('citizen.map.externalSos')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showUserReports}
                onChange={(e) => setShowUserReports(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded"
              />
              <span>{t('citizen.map.userReports')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showHazards}
                onChange={(e) => setShowHazards(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded"
              />
              <span>{t('citizen.map.verifiedHazards')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showRoadIncidents}
                onChange={(e) => setShowRoadIncidents(e.target.checked)}
                className="w-3.5 h-3.5 text-amber-600 rounded"
              />
              <span>{t('citizen.map.roadHazards')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showReliefCamps}
                onChange={(e) => setShowReliefCamps(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded"
              />
              <span>{t('citizen.map.reliefCamps')}</span>
            </label>
          </div>
        </div>
      </div>

      {/* Map */}
      <div className="flex-1 relative" style={{ minHeight: '600px' }}>
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-100">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
              <p className="text-gray-600">{t('citizen.map.loading')}</p>
            </div>
          </div>
        ) : (
          <MapContainer
            center={mapCenter}
            zoom={mapZoom}
            style={{ height: '100%', width: '100%', minHeight: '600px' }}
          >
            <ChangeView center={mapCenter} zoom={mapZoom} />
            <FocusIncidentMarker point={selectedPoint} markerRef={selectedIncidentMarker} />
            <TileLayer
              attribution={t('citizen.map.attribution')}
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {/* User Location */}
            {userLocation && (
              <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon}>
                <Popup>
                  <div className="text-center">
                    <p className="font-bold text-blue-600">{t('citizen.map.yourLocation')}</p>
                    <p className="text-xs text-gray-600">
                      {formatNumber(userLocation.lat,4)}, {formatNumber(userLocation.lng,4)}
                    </p>
                  </div>
                </Popup>
              </Marker>
            )}

            {/* Disasters */}
            {showDisasters &&
              disasters.map((disaster) => (
                <React.Fragment key={disaster._id}>
                  <Circle
                    center={[disaster.location.lat, disaster.location.lng]}
                    radius={disaster.affected_radius || getRadiusMultiplier(disaster.severity)}
                    pathOptions={{
                      color: getSeverityColor(disaster.severity),
                      fillColor: getSeverityColor(disaster.severity),
                      fillOpacity: 0.2,
                    }}
                  />
                  <Marker
                    position={[disaster.location.lat, disaster.location.lng]}
                    icon={disasterIcon(disaster.type)}
                  >
                    <Popup maxWidth={400} minWidth={280} closeButton={false}>
                      <EnhancedMapCard
                        type="disaster"
                        priority={disaster.severity?.toUpperCase() as any}
                        title={disaster.name}
                        reference={disaster._id}
                        location={{
                          lat: disaster.location.lat,
                          lng: disaster.location.lng,
                          address: t('citizen.map.affectedRadius', { distance: formatNumber(((disaster.affected_radius || 1000) / 1000),1) }),
                        }}
                        data={{
                          type: disaster.type,
                          severity: disaster.severity,
                          status: disaster.status,
                          affected_radius: disaster.affected_radius,
                        }}
                      />
                    </Popup>
                  </Marker>
                </React.Fragment>
              ))}

            {/* Flood Data */}
            {showFloods &&
              floodData.map((flood) => (
                <Marker
                  key={flood.id}
                  position={[flood.lat, flood.lng]}
                  icon={floodIcon(flood.severity)}
                >
                  <Popup maxWidth={400} minWidth={280} closeButton={false}>
                    <EnhancedMapCard
                      type="flood"
                      priority={flood.severity?.toUpperCase() as any}
                      title={flood.location || t('citizen.map.floodAlert')}
                      reference={flood.id}
                      location={{
                        lat: flood.lat,
                        lng: flood.lng,
                        address: flood.location,
                      }}
                      data={{
                        waterLevel: t('citizen.map.waterLevel', {
                          level: formatNumber(flood.water_level),
                          trend: flood.rising_or_falling === 'rising' ? t('citizen.map.rising') : flood.rising_or_falling === 'falling' ? t('citizen.map.falling') : flood.rising_or_falling ? t('citizen.map.stable') : ''
                        }),
                        alert_status: flood.alert_status || flood.severity,
                        severity: flood.severity,
                        remarks: flood.remarks,
                        timestamp: flood.timestamp,
                      }}
                    />
                  </Popup>
                </Marker>
              ))}

            {/* SOS Signals - HYBRID DATA MODEL: MongoDB user submissions - CLUSTERED for overlapping markers */}
            {showSOSSignals && (
              <MarkerClusterGroup
                chunkedLoading
                maxClusterRadius={70}
                spiderfyOnMaxZoom={true}
                showCoverageOnHover={true}
                zoomToBoundsOnClick={true}
              >
                {sosSignals
                  .filter(sos => 
                    sos.location && 
                    typeof sos.location.lat === 'number' && 
                    typeof sos.location.lng === 'number' &&
                    !isNaN(sos.location.lat) && 
                    !isNaN(sos.location.lng) &&
                    Math.abs(sos.location.lat) <= 90 && 
                    Math.abs(sos.location.lng) <= 180
                  )
                  .map((sos) => (
                  <Marker
                    key={sos.id}
                    position={[sos.location.lat, sos.location.lng]}
                    icon={createCustomIcon('#ef4444', '🚨')}
                  >
                  <Popup maxWidth={400} minWidth={280} closeButton={false}>
                    <EnhancedMapCard
                      type="sos"
                      priority={(sos.priority?.toUpperCase() as any) || 'HIGH'}
                      title={t('citizen.map.sosSignal')}
                      reference={sos.id}
                      location={{
                        lat: sos.location.lat,
                        lng: sos.location.lng,
                        address: t('citizen.map.userLocation'),
                      }}
                      data={{
                        status: sos.status,
                        timestamp: sos.timestamp,
                      }}
                    />
                  </Popup>
                </Marker>
                  ))}
              </MarkerClusterGroup>
            )}

            {/* External SOS data is unavailable */}
            {showExternalSOS &&
              externalSOSSignals
                .filter((req) => req.latitude && req.longitude)
                .map((req, index) => (
                  <Marker
                    key={`external-sos-${req.id || req.referenceNumber}-${index}`}
                    position={[req.latitude, req.longitude]}
                    icon={createCustomIcon('#dc2626', '⚠️')}
                  >
                    <Popup maxWidth={400} minWidth={280} closeButton={false}>
                      <EnhancedMapCard
                        type="sos"
                        priority={req.priority as any}
                        title={req.fullName || t('citizen.map.emergency')}
                        reference={req.referenceNumber}
                        location={{
                          lat: req.latitude,
                          lng: req.longitude,
                          address: req.address || req.district || t('citizen.map.locationUnavailableShort'),
                        }}
                        data={req}
                      />
                    </Popup>
                  </Marker>
                ))}

            {/* User Reports - HYBRID DATA MODEL: MongoDB incident reports */}
            {showUserReports &&
              userReports.map((report) => (
                <Marker
                  key={report.id}
                  position={[report.location.lat, report.location.lng]}
                  icon={createCustomIcon('#f59e0b', '📝')}
                >
                  <Popup>
                    <div className="min-w-[200px]">
                      <h3 className="font-bold text-amber-600 mb-2 flex items-center">
                        📝 {t('citizen.map.userReport')}
                      </h3>
                      <div className="space-y-1 text-sm">
                        <p>
                          <span className="font-semibold">{t('citizen.map.type')}:</span>{' '}
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-purple-100 text-purple-800">
                            {t(`citizen.map.reportTypes.${(report.type || '').toLowerCase().replace(/[\s-]+/g,'_')}`, { defaultValue: t('citizen.map.unknownType') })}
                          </span>
                        </p>
                        <p>
                          <span className="font-semibold">{t('citizen.map.status')}:</span>{' '}
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold ${
                              report.status === 'pending'
                                ? 'bg-yellow-100 text-yellow-800'
                                : report.status === 'investigating'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-green-100 text-green-800'
                            }`}
                          >
                            {localizedStatus(report.status)}
                          </span>
                        </p>
                        {report.timestamp && (
                          <p className="text-xs text-gray-500 mt-2">
                            {formatDate(report.timestamp)}
                          </p>
                        )}
                        <div className="mt-2 pt-2 border-t border-gray-200">
                          <span className="text-xs text-blue-600 font-medium">📡 {t('citizen.map.userSubmitted')}</span>
                        </div>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              ))}

            {/* Relief Camps */}
            {showHazards &&
              hazards.map((hazard) => (
                <Marker
                  key={`hazard-${hazard.id}`}
                  position={[hazard.location.lat, hazard.location.lng]}
                  ref={hazard.id === selectedIncidentId && selectedIncidentKind !== 'road'
                    ? selectedIncidentMarker
                    : undefined}
                  eventHandlers={hazard.id === selectedIncidentId && selectedIncidentKind !== 'road'
                    ? {
                      add(event) {
                        window.setTimeout(() => event.target.openPopup(), 0);
                      }
                    }
                    : undefined}
                  icon={createCustomIcon(
                    hazard.type === 'flood' ? '#2563eb' : hazard.type === 'electric' ? '#f59e0b' : '#e11d48',
                    HAZARD_MAP_ICONS[hazard.type]
                  )}
                >
                  <Popup>
                    <div className="min-w-[180px]">
                      <h3 className="font-bold text-slate-900">
                        {t('citizen.map.hazardVerified', { type: t(`citizen.map.hazards.${hazard.type}`) })}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {formatDate(hazard.created_at)}
                      </p>
                    </div>
                  </Popup>
                </Marker>
              ))}

            {showRoadIncidents &&
              roadIncidents.map((incident) => {
                const coordinates = incident.location?.coordinates;
                if (!coordinates || coordinates.length !== 2) return null;
                const incidentId = incident.incident_id || incident._id;
                return (
                  <Marker
                    key={`road-incident-${incidentId}`}
                    position={[coordinates[1], coordinates[0]]}
                    ref={incidentId === selectedIncidentId && selectedIncidentKind === 'road'
                      ? selectedIncidentMarker
                      : undefined}
                    eventHandlers={incidentId === selectedIncidentId && selectedIncidentKind === 'road'
                      ? {
                        add(event) {
                          window.setTimeout(() => event.target.openPopup(), 0);
                        }
                      }
                      : undefined}
                    icon={createCustomIcon(getSeverityColor(incident.severity), '🚧')}
                  >
                    <Popup>
                      <div className="min-w-[180px]">
                        <h3 className="font-bold text-slate-900">{t('citizen.map.roadHazards')}</h3>
                        <p className="mt-1 text-sm text-slate-700">
                          {incident.road_name || incident.district || t('citizen.map.locationUnavailableShort')}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">{localizedStatus(incident.status)}</p>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}

            {/* Relief Camps */}
            {showReliefCamps &&
              reliefCamps.map((camp) => (
                <Marker
                  key={camp.id}
                  position={[camp.latitude, camp.longitude]}
                  icon={reliefIcon(camp.urgency)}
                >
                  <Popup maxWidth={400} minWidth={280} closeButton={false}>
                    <EnhancedMapCard
                      type="relief"
                      priority={camp.urgency?.toUpperCase() as any}
                      title={camp.full_name || t('citizen.map.reliefCamp')}
                      reference={camp.id}
                      location={{
                        lat: camp.latitude,
                        lng: camp.longitude,
                        address: camp.address,
                      }}
                      data={{
                        establishment_type: camp.establishment_type,
                        urgency: camp.urgency,
                        numberOfPeople: (camp.num_men || 0) + (camp.num_women || 0) + (camp.num_children || 0),
                        num_men: camp.num_men,
                        num_women: camp.num_women,
                        num_children: camp.num_children,
                        assistance_types: camp.assistance_types?.join(', '),
                        distance_km: camp.distance_km,
                        status: camp.status,
                      }}
                    />
                  </Popup>
                </Marker>
              ))}
          </MapContainer>
        )}
      </div>

      {/* Legend */}
      <div className="bg-white border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-slate-900">{t('citizen.map.legend')}</h3>
            <div className="text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{t('citizen.map.dataSources')}</span> {t('citizen.map.noData')}
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs sm:text-sm text-slate-700">
            <div className="flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-blue-600 shrink-0"></div>
              <span>{t('citizen.map.yourLocation')}</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-red-600 shrink-0"></div>
              <span>{t('citizen.map.criticalFlood')}</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-amber-500 shrink-0"></div>
              <span>{t('citizen.map.mediumRisk')}</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-emerald-600 shrink-0"></div>
              <span>{t('citizen.map.reliefCamp')}</span>
            </div>
            <div className="flex items-center">
              <span className="text-xs bg-slate-100 text-slate-600 font-medium px-2.5 py-1 rounded-full">
                {t('citizen.map.liveControls')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CitizenMapPage;
