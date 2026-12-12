import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, AlertTriangle, MapPin, X, RefreshCw, Navigation, Search } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { formatReverseGeocodeName, reverseGeocodeCoordinates, searchPlaces } from '../services/geocodingService';
import SharedLocationPicker, { SelectedLocation } from './SharedLocationPicker';
import CitizenNavbar from './CitizenNavbar';
import { buildBypassViaPointPairs, selectFastestHazardFreeDetour } from '../services/routeDetourPlanner.js';
import 'leaflet/dist/leaflet.css';
import { useTranslation } from 'react-i18next';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

interface LocationSuggestion {
  place_id: string | number;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  address?: {
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    hamlet?: string;
    village?: string;
    town?: string;
    city?: string;
    county?: string;
    state?: string;
  };
}

interface RouteSegment {
  geometry: [number, number][];
  distance: number;
  duration: number;
  steps?: any[];
  candidateIndex: number;
  alternatives?: {geometry:[number,number][];distance:number;duration:number;candidateIndex:number}[];
}

interface DangerZone {
  id: string;
  type: 'road_report';
  severity: 'low' | 'medium' | 'high' | 'critical';
  condition: string;
  location: [number, number];
  routePoint: [number, number];
  affectedSegment?: [number, number][];
  description: string;
  road_name?: string;
  district?: string;
  status: 'pending' | 'verified' | 'in_progress';
  updatedAt?: string;
  createdAt?: string;
  duplicateGroupId?: string;
  verificationStatus?: string;
  reporterCount?: number;
  citizenMessageAr?: string;
  sourceName?: string;
  sourceType?: string;
}

interface SafetyAnalysis {
  confirmedHazards: DangerZone[];
  unconfirmedWarnings: DangerZone[];
  noHazardousAlternative: boolean;
}

interface RouteImpactReport {
  _id: string;
  location: { coordinates: [number, number] };
  route_point: [number, number];
  hazard_point: [number, number];
  route_distance_m: number;
  affected_segment?: { coordinates?: [number, number][] };
  condition: string;
  severity: DangerZone['severity'];
  description: string;
  road_name?: string;
  district?: string;
  status: DangerZone['status'];
  updatedAt?: string;
  createdAt?: string;
  duplicate_group_id?: string;
  verification_status?: string;
  reporter_count?: number;
  citizen_message_ar?: string;
  source?: { name?: string; type?: string };
}

interface RouteCandidateImpact {
  route_index: number;
  confirmed_hazards: RouteImpactReport[];
  unconfirmed_warnings: RouteImpactReport[];
}

interface RouteImpactResponse {
  routes: RouteCandidateImpact[];
  selected_route_index: number | null;
  no_hazardous_alternative: boolean;
}

interface DetourComparison {
  original: RouteSegment;
  detour: RouteSegment;
  extraDistance: number;
  extraDuration: number;
}

const createPointIcon = (kind: 'origin' | 'destination') =>
  L.divIcon({
    className: 'najda-route-point',
    html: kind === 'origin'
      ? '<div style="width:32px;height:32px;border:3px solid white;border-radius:50%;background:#2563eb;box-shadow:0 3px 10px #1e3a8a55;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:14px">A</div>'
      : '<div style="width:32px;height:32px;border:3px solid white;border-radius:50%;background:#16a34a;box-shadow:0 3px 10px #16653455;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:14px">B</div>',
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });

const createIncidentIcon = (zone: DangerZone) =>
  L.divIcon({
    className: 'najda-road-incident',
    html: `<div style="width:26px;height:26px;border:3px solid white;border-radius:50%;background:${zone.verificationStatus === 'OFFICIALLY_VERIFIED' ? '#dc2626' : zone.verificationStatus === 'CORROBORATED' ? '#f59e0b' : '#64748b'};box-shadow:0 3px 8px #33415555"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13]
  });

const FitRouteBounds: React.FC<{ points: [number, number][] }> = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    if (points.length > 0) {
      map.fitBounds(L.latLngBounds(points), { padding: [35, 35], maxZoom: 14 });
    }
  }, [map, points]);
  return null;
};

const MapPointSelector: React.FC<{
  enabled: boolean;
  onPick: (coords: [number, number]) => void;
}> = ({ enabled, onPick }) => {
  useMapEvents({
    click(event) {
      if (enabled) onPick([event.latlng.lat, event.latlng.lng]);
    }
  });
  return null;
};

const EnhancedSafeRoutesPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [toLocation, setToLocation] = useState('');
  const [toCoords, setToCoords] = useState<[number, number] | null>(null);
  const [toSuggestions, setToSuggestions] = useState<LocationSuggestion[]>([]);
  const [showToSuggestions, setShowToSuggestions] = useState(false);
  const [searchingTo, setSearchingTo] = useState(false);
  const [route, setRoute] = useState<RouteSegment | null>(null);
  const [safetyAnalysis, setSafetyAnalysis] = useState<SafetyAnalysis | null>(null);
  const [routeImpact, setRouteImpact] = useState<RouteImpactResponse | null>(null);
  const [detourComparison, setDetourComparison] = useState<DetourComparison | null>(null);
  const [detourLoading, setDetourLoading] = useState(false);
  const [detourMessage, setDetourMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const language=i18n.resolvedLanguage==='en'?'en':'ar';
  const ar=language==='ar';
  const [locationError,setLocationError]=useState('');
  const [hazardLastUpdated,setHazardLastUpdated]=useState<string|null>(null);
  const [lastRefreshed,setLastRefreshed]=useState<string|null>(null);
  const [dangerZones,setDangerZones]=useState<DangerZone[]>([]);
  const [selectionMode,setSelectionMode]=useState<'destination'|null>(null);
  const fromLocation=origin?.address.display||'';
  const fromCoords: [number,number]|null=origin?[origin.latitude,origin.longitude]:null;
  
  const toInputRef = useRef<HTMLInputElement>(null);
  const locationRequestRef = useRef(0);
  const routeRequestRef = useRef(0);

  const formatNumber=(value:number,digits=0)=>new Intl.NumberFormat(language,{maximumFractionDigits:digits}).format(value);

  const searchLocation = async (query: string) => {
    if (query.length < 3) return;
    setSearchingTo(true);
    setLocationError('');
    try {
      const results = await searchPlaces(query, language);
      setToSuggestions(results.map((result) => ({
        place_id: result.place_id,
        display_name: result.display_name || '',
        lat: result.lat,
        lon: result.lon,
        type: '',
        address: result.address_parts,
      })));
      setShowToSuggestions(true);
    } catch (error) {
      console.error('Location search error:', error);
      setLocationError(t('citizen.routes.roadSearchFailed'));
    } finally {
      setSearchingTo(false);
    }
  };

  const selectLocation = (suggestion: LocationSuggestion) => {
    const coords: [number, number] = [parseFloat(suggestion.lat), parseFloat(suggestion.lon)];
    if (!coords.every(Number.isFinite)) {
      setLocationError(t('citizen.routes.invalidPlace'));
      return;
    }
    setToLocation(suggestion.display_name.trim());
    setToCoords(coords);
    setShowToSuggestions(false);
    setToSuggestions([]);
    setLocationError('');
    clearRouteResults();
  };

  const setMapPoint = async (coords: [number, number]) => {
    const requestId = ++locationRequestRef.current;
    setToCoords(coords);
    setToLocation(t('citizen.routes.mapSelected'));
    setSelectionMode(null);

    clearRouteResults();
    setLocationError('');
    setLoadingLocation(true);
    const [lat, lng] = coords;
    try {
      const data = await reverseGeocodeCoordinates(lat, lng, language);
      if (requestId !== locationRequestRef.current) return;
      const displayName = formatReverseGeocodeName(data, language) ||
        t('citizen.routes.mapSelected');
      setToLocation(displayName);
      if (requestId === locationRequestRef.current) setLoadingLocation(false);
    } catch {
      if (requestId !== locationRequestRef.current) return;
      setToLocation(t('citizen.routes.mapSelected'));
      setLocationError(t('citizen.routes.addressLoadFailed'));
      if (requestId === locationRequestRef.current) setLoadingLocation(false);
    }
  };

  // Fetch route from OSRM
  const fetchRoute = async (from: [number, number], to: [number, number]): Promise<RouteSegment | null> => {
    try {
      // OSRM uses lon,lat format (opposite of leaflet)
      const response = await fetch(
        `https://router.project-osrm.org/route/v1/driving/` +
        `${from[1]},${from[0]};${to[1]},${to[0]}?` +
        `overview=full&geometries=geojson&steps=true&alternatives=true`
      );
      
      if (!response.ok) throw new Error('Route not found');
      
      const data = await response.json();
      
      if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
        throw new Error('No route found');
      }
      
      const route = data.routes[0];
      const geometry = route.geometry.coordinates.map((coord: number[]) => 
        [coord[1], coord[0]] as [number, number] // Convert lon,lat to lat,lon
      );
      
      return {
        geometry,
        distance: route.distance / 1000, // Convert to km
        duration: route.duration / 60, // Convert to minutes
        candidateIndex: 0,
        steps: route.legs[0].steps,
        alternatives: data.routes.slice(1).map((alternative:any,index:number)=>({
          geometry: alternative.geometry.coordinates.map((coord:number[])=>[coord[1],coord[0]] as [number,number]),
          distance: alternative.distance/1000,
          duration: alternative.duration/60,
          candidateIndex: index + 1
        }))
      };
    } catch (error) {
      console.error('OSRM routing error:', error);
      return null;
    }
  };

  const snapPointToRoad = async (point: [number, number]): Promise<[number, number] | null> => {
    const response = await fetch(
      `https://router.project-osrm.org/nearest/v1/driving/${point[1]},${point[0]}?number=1`
    );
    if (!response.ok) throw new Error('OSRM could not find a nearby road.');
    const data = await response.json();
    const snapped = data.code === 'Ok' ? data.waypoints?.[0]?.location : null;
    return Array.isArray(snapped) && snapped.length === 2
      ? [Number(snapped[1]), Number(snapped[0])]
      : null;
  };

  const findDetour = async () => {
    if (!route || !origin || !toCoords || !safetyAnalysis || safetyAnalysis.confirmedHazards.length === 0) return;
    const requestId = ++routeRequestRef.current;
    setDetourLoading(true);
    setDetourMessage('');
    setDetourComparison(null);

    try {
      const generatedRoutes: RouteSegment[] = [];
      for (const hazard of safetyAnalysis.confirmedHazards) {
        const incidentStartCount = generatedRoutes.length;
        const viaPairs = buildBypassViaPointPairs(route.geometry, hazard.routePoint, [200, 450], 350);
        for (const pair of viaPairs) {
          const [before, after] = await Promise.all([
            snapPointToRoad(pair.before),
            snapPointToRoad(pair.after)
          ]);
          if (requestId !== routeRequestRef.current) return;
          if (!before || !after) continue;
          const latitudeScale = 111320;
          const longitudeScale = latitudeScale * Math.cos((before[0] + after[0]) / 2 * Math.PI / 180);
          const snappedSeparation = Math.hypot(
            (after[0] - before[0]) * latitudeScale,
            (after[1] - before[1]) * longitudeScale
          );
          if (snappedSeparation < 80) continue;

          const waypoints: [number, number][] = [[origin.latitude, origin.longitude], before, after, toCoords];
          const coordinates = waypoints.map(([latitude, longitude]) => `${longitude},${latitude}`).join(';');
          const response = await fetch(
            `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false&alternatives=3&continue_straight=true`
          );
          if (requestId !== routeRequestRef.current) return;
          if (!response.ok) throw new Error('OSRM could not calculate the detour.');
          const data = await response.json();
          if (data.code !== 'Ok' || !Array.isArray(data.routes)) continue;
          for (const candidate of data.routes) {
            if (generatedRoutes.length >= 40) break;
            generatedRoutes.push({
              geometry: candidate.geometry.coordinates.map(([longitude, latitude]: [number, number]) => [latitude, longitude]),
              distance: candidate.distance / 1000,
              duration: candidate.duration / 60,
              candidateIndex: generatedRoutes.length
            });
          }
          if (generatedRoutes.length >= 40 || generatedRoutes.length - incidentStartCount >= 8) break;
        }
        if (generatedRoutes.length >= 40) break;
      }

      let best: {
        route: RouteSegment;
        impact: RouteCandidateImpact;
        response: RouteImpactResponse;
      } | null = null;
      for (let offset = 0; offset < generatedRoutes.length; offset += 10) {
        const batch = generatedRoutes.slice(offset, offset + 10);
        const response = await axios.post(`${API_BASE_URL}/api/public/route-impact`, {
          routes: batch.map((candidate) =>
            candidate.geometry.map(([latitude, longitude]) => [longitude, latitude])
          )
        });
        if (requestId !== routeRequestRef.current) return;
        if (!response.data?.success || !Array.isArray(response.data.routes)) {
          throw new Error('The road report check failed for the proposed detour.');
        }
        const impacts = response.data.routes as RouteCandidateImpact[];
        const selected = selectFastestHazardFreeDetour(batch, impacts);
        if (selected && (!best || selected.route.duration < best.route.duration)) {
          best = {
            route: selected.route,
            impact: selected.impact,
            response: response.data as RouteImpactResponse
          };
        }
      }

      if (!best) {
        setDetourMessage(t('citizen.routes.detourNotFound'));
        return;
      }

      const original = { ...route, alternatives: [] };
      const detour = { ...best.route, alternatives: [] };
      setRoute(detour);
      applyRouteImpact(best.response, best.impact.route_index);
      setDetourComparison({
        original,
        detour,
        extraDistance: detour.distance - original.distance,
        extraDuration: detour.duration - original.duration
      });
    } catch (error) {
      if (requestId !== routeRequestRef.current) return;
      console.error('Detour search error:', error);
      setDetourMessage(t('citizen.routes.detourSearchFailed'));
    } finally {
      if (requestId === routeRequestRef.current) setDetourLoading(false);
    }
  };

  const clearRouteResults = (invalidatePending = true) => {
    if (invalidatePending) {
      routeRequestRef.current += 1;
      setLoading(false);
    }
    setDetourLoading(false);
    setRoute(null);
    setSafetyAnalysis(null);
    setRouteImpact(null);
    setDangerZones([]);
    setDetourComparison(null);
    setDetourMessage('');
    setHazardLastUpdated(null);
    setLastRefreshed(null);
  };

  const toDangerZone = (report: RouteImpactReport): DangerZone => ({
    id: report._id,
    type: 'road_report',
    severity: report.severity || 'medium',
    condition: report.condition,
    location: [report.location.coordinates[1], report.location.coordinates[0]],
    routePoint: [report.route_point[1], report.route_point[0]],
    affectedSegment: report.affected_segment?.coordinates?.map(([longitude, latitude]) => [latitude, longitude] as [number, number]),
    description: report.description || t('citizen.routes.hazardReport'),
    road_name: report.road_name,
    district: report.district,
    status: report.status,
    updatedAt: report.updatedAt,
    createdAt: report.createdAt,
    duplicateGroupId: report.duplicate_group_id,
    verificationStatus: report.verification_status,
    reporterCount: report.reporter_count,
    citizenMessageAr: report.citizen_message_ar,
    sourceName: report.source?.name,
    sourceType: report.source?.type
  });

  const applyRouteImpact = (impact: RouteImpactResponse, selectedIndex: number) => {
    const selected = impact.routes.find((candidate) => candidate.route_index === selectedIndex);
    if (!selected) throw new Error('The route impact service returned no assessment for the selected route.');
    const confirmedHazards = selected.confirmed_hazards.map(toDangerZone);
    const unconfirmedWarnings = selected.unconfirmed_warnings.map(toDangerZone);
    setRouteImpact(impact);
    setSafetyAnalysis({
      confirmedHazards,
      unconfirmedWarnings,
      noHazardousAlternative: impact.no_hazardous_alternative
    });
    setDangerZones([...confirmedHazards, ...unconfirmedWarnings]);
    const timestamps = [...confirmedHazards, ...unconfirmedWarnings]
      .map((zone) => zone.updatedAt || zone.createdAt)
      .filter((timestamp): timestamp is string => Boolean(timestamp));
    setHazardLastUpdated(timestamps.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] || null);
    setLastRefreshed(new Date().toISOString());
  };

  // Main route check function
  const handleCheckRoute = async () => {
    if (!fromCoords || !toCoords) {
      toast.error(t('citizen.routes.selectEndpoints'));
      return;
    }

    const toRadians = (degrees: number) => degrees * Math.PI / 180;
    const latitudeDelta = toRadians(toCoords[0] - fromCoords[0]);
    const longitudeDelta = toRadians(toCoords[1] - fromCoords[1]);
    const haversine = Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(toRadians(fromCoords[0])) * Math.cos(toRadians(toCoords[0])) *
      Math.sin(longitudeDelta / 2) ** 2;
    if (6371008.8 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine)) < 50) {
      toast.error(t('citizen.routes.pointsTooClose'));
      return;
    }
    
    const requestId = ++routeRequestRef.current;
    setLoading(true);
    clearRouteResults(false);
    
    try {
      toast.loading(t('citizen.routes.findingRoutes'), { id: 'route-fetch' });
      const routeData = await fetchRoute(fromCoords, toCoords);
      if (requestId !== routeRequestRef.current) return;
      
      if (!routeData) {
        toast.error(t('citizen.routes.routeNotFound'), { id: 'route-fetch' });
        return;
      }
      
      toast.loading(t('citizen.routes.checkingReports'), { id: 'hazard-check' });
      const candidates = [routeData, ...(routeData.alternatives || [])];
      const response = await axios.post(`${API_BASE_URL}/api/public/route-impact`, {
        routes: candidates.map((candidate) =>
          candidate.geometry.map(([latitude, longitude]) => [longitude, latitude])
        )
      });
      if (requestId !== routeRequestRef.current) return;
      if (!response.data?.success || !Array.isArray(response.data.routes)) {
        throw new Error('route_report_check_failed');
      }

      const impact = response.data as RouteImpactResponse;
      const selectedIndex = impact.selected_route_index ?? 0;
      const selectedRoute = candidates[selectedIndex];
      if (!selectedRoute) throw new Error('The route impact service selected an unknown route.');
      setRoute({
        ...selectedRoute,
        alternatives: candidates
          .filter((_, index) => index !== selectedIndex)
          .map((candidate) => ({
            geometry: candidate.geometry,
            distance: candidate.distance,
            duration: candidate.duration,
            candidateIndex: candidate.candidateIndex
          }))
      });
      applyRouteImpact(impact, selectedIndex);
      toast.success(
        impact.no_hazardous_alternative
          ? t('citizen.routes.noAlternativeAvoids')
          : t('citizen.routes.noConfirmedAffected'),
        { id: 'hazard-check', duration: 5000 }
      );
    } catch (error) {
      if (requestId !== routeRequestRef.current) return;
      console.error('Route check error:', error);
      clearRouteResults(false);
      toast.error(t('citizen.routes.cannotCheck'), { id: 'hazard-check' });
    } finally {
      if (requestId === routeRequestRef.current) setLoading(false);
    }
  };

  const selectRouteCandidate = (candidateIndex: number) => {
    if (!route || !routeImpact) return;
    const candidateImpact = routeImpact.routes.find((candidate) => candidate.route_index === candidateIndex);
    if (!candidateImpact) {
      toast.error(t('citizen.routes.assessmentMissing'));
      return;
    }
    const selected = route.alternatives?.find((candidate) => candidate.candidateIndex === candidateIndex);
    if (!selected) return;
    setDetourComparison(null);
    setDetourMessage('');
    const nextRoute = {
      ...route,
      geometry: selected.geometry,
      distance: selected.distance,
      duration: selected.duration,
      candidateIndex
    };
    const previousRoute = {
      geometry: route.geometry,
      distance: route.distance,
      duration: route.duration,
      candidateIndex: route.candidateIndex
    };
    setRoute({
      ...nextRoute,
      alternatives: [
        previousRoute,
        ...(route.alternatives || []).filter((candidate) => candidate.candidateIndex !== candidateIndex)
      ]
    });
    applyRouteImpact(routeImpact, candidateIndex);
  };

  const clearLocation = () => {
    locationRequestRef.current += 1;
    setLoadingLocation(false);
    setLocationError('');
    setToLocation('');
    setToCoords(null);
    setToSuggestions([]);
    setSelectionMode(null);
    clearRouteResults();
    toInputRef.current?.focus();
  };

  const swapLocations = () => {
    locationRequestRef.current += 1;
    const previousOrigin = origin;
    setOrigin(toCoords ? {
      latitude: toCoords[0],
      longitude: toCoords[1],
      accuracy: null,
      source: 'map',
      address: {
        governorate: '',
        area: '',
        street: '',
        landmark: '',
        display: toLocation,
      },
    } : null);
    setToLocation(previousOrigin?.address.display || '');
    setToCoords(previousOrigin ? [previousOrigin.latitude, previousOrigin.longitude] : null);
    clearRouteResults();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-green-50">
      <CitizenNavbar/>
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-green-600 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <button
            onClick={() => navigate('/citizen/route-watch')}
            className="flex items-center text-white hover:text-blue-100 mb-4 transition-colors"
          >
            <ArrowLeft className="h-5 w-5 me-2 rtl:rotate-180" />
            {t('citizen.routes.back')}
          </button>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <MapPin className="h-8 w-8 shrink-0" />
              <div>
                  <h1 className="text-2xl font-bold sm:text-3xl">{t('citizen.routes.plannerTitle')}</h1>
                <p className="text-blue-100 mt-1">{t('citizen.routes.plannerSubtitle')}</p>
              </div>
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm bg-white/10 border border-white/20 rounded-xl px-4 py-3">
                <span>{t('citizen.routes.lastRoadUpdate')} {hazardLastUpdated?new Date(hazardLastUpdated).toLocaleString(language==='ar'?'ar-EG':'en-EG'): t('citizen.routes.noActiveData')}</span>
                <span>{t('citizen.routes.dataRefreshed')} {lastRefreshed?new Date(lastRefreshed).toLocaleString(language==='ar'?'ar-EG':'en-EG'):t('citizen.routes.unavailable')}</span>
              </div>
            </div>
            <button type="button" onClick={() => void handleCheckRoute()} disabled={!fromCoords || !toCoords || loading} className="flex items-center gap-2 bg-white/15 border border-white/30 rounded-full px-3 py-2 text-sm font-bold disabled:opacity-50">
              <RefreshCw className="h-4 w-4"/>{t('citizen.routes.refresh')}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Search Card */}
        <div className="bg-white rounded-2xl shadow-xl p-6 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">🗺️ {t('citizen.routes.planTitle')}</h2>
          <p className="mb-5 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            {t('citizen.routes.planHelp')}
          </p>
          
          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-sm font-semibold text-gray-700">
                <span className="me-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">A</span>
                {t('citizen.routes.origin')}
              </h3>
              <SharedLocationPicker
                language={language}
                value={origin}
                onChange={(selected) => {
                  setOrigin(selected);
                  clearRouteResults();
                }}
              />
            </div>

            {/* Swap Button */}
            <div className="flex justify-center">
              <button
                onClick={swapLocations}
                disabled={!fromLocation || !toLocation}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors disabled:opacity-30"
                title={t('citizen.routes.swapLocations')}
              >
                <svg className="h-6 w-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                </svg>
              </button>
            </div>

            {/* To Location */}
            <div className="relative">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                <span className="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-green-600 text-xs font-bold text-white">B</span>
                {t('citizen.routes.destination')}
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <input
                    ref={toInputRef}
                    type="text"
                    value={toLocation}
                    onChange={(e) => {
                      locationRequestRef.current += 1;
                      setLoadingLocation(false);
                      setToLocation(e.target.value);
                      setToCoords(null);
                      setToSuggestions([]);
                      setShowToSuggestions(false);
                      setLocationError('');
                      clearRouteResults();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void searchLocation(toLocation);
                      }
                    }}
                    onFocus={() => toSuggestions.length > 0 && setShowToSuggestions(true)}
                    placeholder={t('citizen.routes.destinationSearch')}
                    className="w-full px-4 py-3 pr-24 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-green-500 focus:border-transparent text-base"
                  />
                  <div className="absolute right-2 top-1/2 transform -translate-y-1/2 flex items-center gap-1">
                    {searchingTo && (
                      <div className="animate-spin h-5 w-5 border-2 border-green-500 border-t-transparent rounded-full"></div>
                    )}
                    {toLocation && (
                      <button
                                onClick={clearLocation}
                        className="p-1.5 hover:bg-gray-100 rounded-full transition-colors"
                        type="button"
                      >
                        <X className="h-4 w-4 text-gray-500" />
                      </button>
                    )}
                  </div>
                  
                  {/* To Suggestions Dropdown */}
                  {showToSuggestions && toSuggestions.length > 0 && (
                    <div className="absolute z-50 mt-2 w-full bg-white border-2 border-green-200 rounded-xl shadow-2xl max-h-80 overflow-y-auto">
                      {toSuggestions.map((suggestion) => (
                        <button
                          key={suggestion.place_id}
                          onClick={() => selectLocation(suggestion)}
                          className="w-full text-start px-4 py-3 hover:bg-green-50 border-b last:border-b-0 transition-colors"
                          type="button"
                        >
                          <div className="flex items-start">
                            <MapPin className="h-5 w-5 text-green-600 mr-3 mt-0.5 flex-shrink-0" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-gray-900 truncate">
                                {suggestion.address?.road || suggestion.address?.neighbourhood || suggestion.address?.village || suggestion.address?.hamlet || suggestion.address?.suburb || suggestion.address?.town || suggestion.address?.city || suggestion.display_name.split(',')[0]}
                              </p>
                              <p className="text-xs text-gray-500 truncate mt-0.5">
                                {suggestion.display_name}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void searchLocation(toLocation)}
                  disabled={searchingTo}
                  className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 font-bold text-white disabled:opacity-60"
                >
                  <Search className="h-5 w-5" />
                  {searchingTo ? t('citizen.location.searching') : t('common.search')}
                </button>
              </div>
              
              {loadingLocation && <p className="mt-2 text-sm text-slate-600">{t('citizen.routes.destinationResolving')}</p>}
              {locationError && <p className="mt-2 text-sm text-red-700">{locationError}</p>}
              {toCoords && (
                <p className="mt-2 text-sm font-medium text-green-700">{t('citizen.routes.destinationSelected')}</p>
              )}
            </div>

            {/* Check Route Button */}
            <button
              onClick={handleCheckRoute}
              disabled={loading || !fromCoords || !toCoords}
              className="w-full bg-gradient-to-r from-blue-600 to-green-600 text-white py-4 rounded-xl hover:from-blue-700 hover:to-green-700 disabled:from-gray-300 disabled:to-gray-400 disabled:cursor-not-allowed font-bold text-lg transition-all transform hover:scale-[1.02] disabled:scale-100 shadow-lg"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="animate-spin h-5 w-5 border-2 border-white border-t-transparent rounded-full"></div>
                  {t('citizen.routes.checkingRoute')}
                </span>
              ) : (
                t('citizen.routes.showRoute')
              )}
            </button>
          </div>
        </div>

        <section id="najda-route-map" className="bg-white rounded-2xl shadow-xl p-4 sm:p-6 mb-8" aria-label={t('citizen.routes.mapSelectLabel')}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{t('citizen.routes.map')}</h2>
              <p className="text-sm text-slate-600 mt-1">
                {selectionMode === 'destination'
                    ? t('citizen.routes.selectDestinationOnMap')
                    : t('citizen.routes.chooseDestination')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setSelectionMode(selectionMode === 'destination' ? null : 'destination')} className={`px-3 py-2 rounded-lg border text-sm font-bold ${selectionMode === 'destination' ? 'border-green-600 bg-green-100 text-green-800' : 'border-green-300 bg-green-50 text-green-700'}`}>{t('citizen.routes.selectDestination')} · B</button>
                {toCoords && <button type="button" onClick={clearLocation} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm">{t('citizen.routes.clearDestination')}</button>}
            </div>
          </div>
          <div className="h-[420px] sm:h-[520px] rounded-2xl overflow-hidden border-2 border-slate-200">
            <MapContainer
              center={fromCoords || toCoords || [26.8206, 30.8025]}
              zoom={fromCoords || toCoords ? 12 : 7}
              style={{ height: '100%', width: '100%' }}
              aria-label={t('citizen.routes.routeSelectionMap')}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapPointSelector enabled={selectionMode === 'destination'} onPick={(coords) => {
                if (selectionMode === 'destination') void setMapPoint(coords);
              }} />
              {fromCoords && toCoords && route
                ? <FitRouteBounds points={[fromCoords, toCoords, ...route.geometry]} />
                : <FitRouteBounds points={[...(fromCoords ? [fromCoords] : []), ...(toCoords ? [toCoords] : [])]} />}

              {fromCoords && (
                <Marker
                  position={fromCoords}
                  icon={createPointIcon('origin')}
                />
              )}
              {toCoords && (
                <Marker
                  position={toCoords}
                  icon={createPointIcon('destination')}
                  draggable
                  eventHandlers={{
                    dragend: (event) => {
                      const marker = event.target as L.Marker;
                      const position = marker.getLatLng();
                      void setMapPoint([position.lat, position.lng]);
                    }
                  }}
                />
              )}
              {route && (
                <>
                  {detourComparison&&<Polyline positions={detourComparison.original.geometry} pathOptions={{color:'#f97316',weight:5,opacity:0.8,dashArray:'8,8'}}/>}
                  <Polyline positions={route.geometry} pathOptions={{ color: '#2563eb', weight: 7, opacity: 0.85 }} />
                  {route.alternatives?.map((alternative, index) => (
                    <Polyline
                      key={`alternative-${alternative.candidateIndex}-${index}`}
                      positions={alternative.geometry}
                      pathOptions={{ color: '#0891b2', weight: 4, opacity: 0.55, dashArray: '10,8' }}
                      eventHandlers={{
                        click: () => selectRouteCandidate(alternative.candidateIndex)
                      }}
                    />
                  ))}
                </>
              )}
              {dangerZones.map(zone => (
                <React.Fragment key={`zone-${zone.id}`}>
                  {zone.affectedSegment && zone.verificationStatus === 'OFFICIALLY_VERIFIED' && (
                    <Polyline positions={zone.affectedSegment} pathOptions={{ color: '#dc2626', weight: 9, opacity: 0.9 }} />
                  )}
                  <Marker position={zone.routePoint} icon={createIncidentIcon(zone)}>
                    <Popup>
                      <div className="min-w-[220px] text-slate-800">
                        <b className="block">{zone.road_name || t('citizen.road.accident')}</b>
                        <p className="text-xs mt-1">{zone.description}</p>
                        <p className="text-xs mt-2">{ar
                          ? (zone.citizenMessageAr || t('citizen.routes.peopleReported', { count: zone.reporterCount || 0 }))
                          : t('citizen.routes.peopleReported', { count: zone.reporterCount || 0 })}</p>
                        <p className="text-xs"><b>{t('citizen.routes.status')}</b> {zone.verificationStatus === 'OFFICIALLY_VERIFIED' ? t('citizen.routes.staffConfirmedShort') : t('citizen.routes.unconfirmedShort')}</p>
                        <p className="text-xs"><b>{t('citizen.routes.sourceShort')}</b> {zone.sourceName || t('citizen.routes.communityUnverified')}</p>
                        <p className="text-xs">{t('citizen.routes.meetingPoint')}</p>
                        {zone.createdAt && <p className="text-xs"><b>{t('citizen.routes.reportedAt')}</b> {new Date(zone.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-EG')}</p>}
                        {zone.updatedAt && <p className="text-xs"><b>{t('citizen.routes.updatedAt')}</b> {new Date(zone.updatedAt).toLocaleString(ar ? 'ar-EG' : 'en-EG')}</p>}
                      </div>
                    </Popup>
                  </Marker>
                </React.Fragment>
              ))}
            </MapContainer>
          </div>
        </section>

        {/* Route Info */}
        {route && safetyAnalysis && (
          <div className="space-y-6">
            {/* Safety Overview Card */}
            <div className={`rounded-2xl shadow-xl p-8 ${
              safetyAnalysis.confirmedHazards.length === 0
                ? 'bg-gradient-to-r from-slate-600 to-slate-700'
                : 'bg-gradient-to-r from-orange-500 to-red-500'
            } text-white`}>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  {safetyAnalysis.confirmedHazards.length === 0 ? (
                    <>
                      <h3 className="text-3xl font-bold mb-2">{t('citizen.routes.noConfirmedReports')}</h3>
                      <p className="text-green-50 text-lg">{t('citizen.routes.noConfirmedImpact')}</p>
                    </>
                  ) : (
                    <>
                      <h3 className="text-3xl font-bold mb-2">⚠️ {t('citizen.routes.confirmedAffect')}</h3>
                      <p className="text-orange-50 text-lg">
                        {safetyAnalysis.noHazardousAlternative
                          ? t('citizen.routes.alternativesNoAvoid')
                          : t('citizen.routes.confirmedAffectDetail')}
                      </p>
                    </>
                  )}
                </div>
              </div>
              
              {/* Route Stats */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-6">
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{t('citizen.routes.distance')}</p>
                  <p className="text-2xl font-bold">{formatNumber(route.distance,1)} {t('citizen.routes.distanceUnit')}</p>
                </div>
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{t('citizen.routes.duration')}</p>
                  <p className="text-2xl font-bold">~{formatNumber(Math.round(route.duration))} {t('citizen.routes.durationUnit')}</p>
                </div>
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{t('citizen.routes.confirmedAffected')}</p>
                  <p className="text-2xl font-bold">{safetyAnalysis.confirmedHazards.length}</p>
                </div>
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{t('citizen.routes.unconfirmedWarnings')}</p>
                  <p className="text-2xl font-bold">{safetyAnalysis.unconfirmedWarnings.length}</p>
                </div>
              </div>
              {route.alternatives&&route.alternatives.length>0?(
                <div className="mt-4 bg-white/10 border border-white/20 rounded-xl p-4">
                  <p className="font-bold mb-2">{t('citizen.routes.alternativesTitle')}</p>
                  <div className="flex flex-wrap gap-2">
                    {route.alternatives.map((alternative)=>(
                      <button key={alternative.candidateIndex} type="button" onClick={() => selectRouteCandidate(alternative.candidateIndex)} className="bg-white text-slate-800 rounded-lg px-3 py-2 text-sm">
                        {t('citizen.routes.alternativeLabel')} {formatNumber(alternative.candidateIndex + 1)}: {formatNumber(alternative.distance,1)} {t('citizen.routes.distanceUnit')} • ~{formatNumber(Math.round(alternative.duration))} {t('citizen.routes.durationUnit')}
                      </button>
                    ))}
                  </div>
                </div>
              ):<p className="mt-4 text-sm opacity-90">{t('citizen.routes.noAlternativesFromProvider')}</p>}
              {safetyAnalysis.confirmedHazards.length>0&&(
                <div className="mt-4">
                  <button type="button" onClick={()=>void findDetour()} disabled={detourLoading} className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 font-bold text-slate-900 disabled:opacity-60">
                    <Navigation className="h-5 w-5"/>
                    {detourLoading?t('citizen.routes.detourSearching'):t('citizen.routes.detourButton')}
                  </button>
                  {detourMessage&&<p role="status" className="mt-3 rounded-xl border border-white/40 bg-white/15 p-3 font-bold">{detourMessage}</p>}
                </div>
              )}
            </div>

            {detourComparison&&(
              <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
                <h3 className="text-xl font-bold text-slate-900">{t('citizen.routes.routeComparison')}</h3>
                <p className="mt-2 text-sm text-slate-600">{t('citizen.routes.routeLegend')}</p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-sm text-slate-500">{t('citizen.routes.previousRoute')}</p>
                    <p className="mt-1 font-bold">{formatNumber(detourComparison.original.distance,1)} {t('citizen.routes.distanceUnit')} • {formatNumber(Math.round(detourComparison.original.duration))} {t('citizen.routes.durationUnit')}</p>
                  </div>
                  <div className="rounded-xl bg-blue-50 p-4">
                    <p className="text-sm text-slate-500">{t('citizen.routes.alternativeRoute')}</p>
                    <p className="mt-1 font-bold">{formatNumber(detourComparison.detour.distance,1)} {t('citizen.routes.distanceUnit')} • {formatNumber(Math.round(detourComparison.detour.duration))} {t('citizen.routes.durationUnit')}</p>
                  </div>
                </div>
                <p className="mt-3 font-semibold text-slate-800">
                  {t('citizen.routes.delta')}
                  {' '}{detourComparison.extraDistance>=0?'+':''}{formatNumber(detourComparison.extraDistance,1)} {t('citizen.routes.distanceUnit')} •
                  {' '}{detourComparison.extraDuration>=0?'+':''}{formatNumber(Math.round(detourComparison.extraDuration))} {t('citizen.routes.durationUnit')}
                </p>
              </section>
            )}

            {/* Hazards List */}
            {safetyAnalysis.confirmedHazards.length > 0 && (
              <div className="bg-white rounded-2xl shadow-xl p-6">
                <h3 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <AlertTriangle className="h-6 w-6 text-red-600" />
                  {t('citizen.routes.confirmedAffected')}
                </h3>
                <div className="space-y-4">
                  {safetyAnalysis.confirmedHazards.map((zone, index) => (
                      <div key={zone.id} className="bg-red-50 border-2 border-red-200 rounded-xl p-5">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-2xl">{index + 1}</span>
                              <span className="px-3 py-1 rounded-full text-xs font-bold bg-red-700 text-white">{t('citizen.routes.staffConfirmedShort')}</span>
                            </div>
                            <h4 className="text-lg font-bold text-gray-900">
                              {zone.road_name || t('citizen.routes.hazardShort')}
                            </h4>
                            <p className="text-gray-700 mt-1">{zone.description}</p>
                            <p className="text-sm text-slate-700 mt-2">{t('citizen.routes.markerPoint')}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {safetyAnalysis.unconfirmedWarnings.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
                <h3 className="font-bold">{t('citizen.routes.unconfirmedWarnings')}</h3>
                <ul className="mt-3 list-disc space-y-1 ps-6">
                  {safetyAnalysis.unconfirmedWarnings.map((zone) => (
                    <li key={zone.id}>{zone.road_name || t('citizen.routes.hazardShort')}: {zone.description}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Map and Directions Buttons */}
            <div className="flex flex-wrap justify-center gap-3">
              <button
                onClick={() => {
                  document.getElementById('najda-route-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-4 rounded-xl font-bold text-lg transition-colors shadow-lg flex items-center gap-2"
              >
                <MapPin className="h-6 w-6" />
                {t('citizen.routes.viewOnMap')}
              </button>
              {toCoords&&<a
                href={`https://www.google.com/maps/dir/?api=1&destination=${toCoords[0]},${toCoords[1]}${fromCoords?`&origin=${fromCoords[0]},${fromCoords[1]}`:''}&travelmode=driving`}
                target="_blank" rel="noreferrer"
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-4 rounded-xl font-bold text-lg transition-colors shadow-lg flex items-center gap-2"
              >
                <Navigation className="h-6 w-6"/>
                {t('citizen.routes.openDirections')}
              </a>}
            </div>
          </div>
        )}

        {/* Instructions */}
        {!route && !safetyAnalysis && (
          <div className="bg-blue-50 border-2 border-blue-200 rounded-2xl p-8">
            <h3 className="text-2xl font-bold text-gray-900 mb-4">🎯 {t('citizen.routes.howItWorks')}</h3>
            <div className="grid md:grid-cols-3 gap-6">
              <div className="bg-white rounded-xl p-6">
                <div className="text-4xl mb-3">🔍</div>
                <h4 className="font-bold text-lg mb-2">{t('citizen.routes.placeSearch')}</h4>
                <p className="text-gray-600">{t('citizen.routes.placeSearchHelp')}</p>
              </div>
              <div className="bg-white rounded-xl p-6">
                <div className="text-4xl mb-3">🛣️</div>
                <h4 className="font-bold text-lg mb-2">{t('citizen.routes.routeOptions')}</h4>
                <p className="text-gray-600">{t('citizen.routes.routeOptionsHelp')}</p>
              </div>
              <div className="bg-white rounded-xl p-6">
                <div className="text-4xl mb-3">🛡️</div>
                <h4 className="font-bold text-lg mb-2">{t('staff.roadReports')}</h4>
                <p className="text-gray-600">{t('citizen.routes.roadReportsHelp')}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EnhancedSafeRoutesPage;
