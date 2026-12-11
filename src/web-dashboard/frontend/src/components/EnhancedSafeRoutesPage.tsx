import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, AlertTriangle, MapPin, X, Locate, Globe2, RefreshCw, Navigation } from 'lucide-react';
import * as turf from '@turf/turf';
import { MapContainer, TileLayer, Marker, Polyline, Circle, Popup, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { formatReverseGeocodeName, reverseGeocodeCoordinates } from '../services/geocodingService';
import 'leaflet/dist/leaflet.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

interface LocationSuggestion {
  place_id: string;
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
  steps: any[];
  alternatives?: {geometry:[number,number][];distance:number;duration:number}[];
}

interface DangerZone {
  id: string;
  type: 'road_report';
  severity: 'low' | 'medium' | 'high' | 'critical';
  condition: string;
  location: [number, number];
  radius: number;
  description: string;
  road_name?: string;
  district?: string;
  status: 'verified' | 'in_progress';
  updatedAt?: string;
  createdAt?: string;
  duplicateGroupId?: string;
  verificationStatus?: string;
  sourceName?: string;
  sourceType?: string;
}

interface SafetyAnalysis {
  isSafe: boolean;
  riskLevel: 'insufficient_data' | 'low' | 'moderate' | 'high' | 'critical';
  dangerZones: DangerZone[];
  intersections: {
    zone: DangerZone;
    distanceKm: number;
  }[];
  totalDistance: number;
  estimatedDuration: number;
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
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [fromCoords, setFromCoords] = useState<[number, number] | null>(null);
  const [toCoords, setToCoords] = useState<[number, number] | null>(null);
  const [fromSuggestions, setFromSuggestions] = useState<LocationSuggestion[]>([]);
  const [toSuggestions, setToSuggestions] = useState<LocationSuggestion[]>([]);
  const [showFromSuggestions, setShowFromSuggestions] = useState(false);
  const [showToSuggestions, setShowToSuggestions] = useState(false);
  const [searchingFrom, setSearchingFrom] = useState(false);
  const [searchingTo, setSearchingTo] = useState(false);
  const [route, setRoute] = useState<RouteSegment | null>(null);
  const [safetyAnalysis, setSafetyAnalysis] = useState<SafetyAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [language,setLanguage]=useState<'ar'|'en'>((localStorage.getItem('najda-language') as 'ar'|'en')||'ar');
  const [fromSource,setFromSource]=useState<'gps'|'manual'|'suggestion'|null>(null);
  const [toSource,setToSource]=useState<'gps'|'manual'|'suggestion'|null>(null);
  const [fromGpsAccuracy,setFromGpsAccuracy]=useState<number|null>(null);
  const [toGpsAccuracy,setToGpsAccuracy]=useState<number|null>(null);
  const [locationError,setLocationError]=useState('');
  const [hazardLastUpdated,setHazardLastUpdated]=useState<string|null>(null);
  const [hazardDataAvailable,setHazardDataAvailable]=useState<boolean|null>(null);
  const [lastRefreshed,setLastRefreshed]=useState<string|null>(null);
  const [dangerZones,setDangerZones]=useState<DangerZone[]>([]);
  const [selectionMode,setSelectionMode]=useState<'origin'|'destination'|null>(null);
  const ar=language==='ar';
  
  const fromInputRef = useRef<HTMLInputElement>(null);
  const toInputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout>();
  const locationRequestRef = useRef(0);
  const skipFromSearchRef = useRef(false);
  const skipToSearchRef = useRef(false);
  const initialLocationRequestedRef = useRef(false);

  useEffect(()=>{
    localStorage.setItem('najda-language',language);
    document.documentElement.lang=language;
    document.documentElement.dir=language==='ar'?'rtl':'ltr';
  },[language]);

  // Debounced location search with Nominatim
  useEffect(() => {
    if (skipFromSearchRef.current) {
      skipFromSearchRef.current = false;
      setFromSuggestions([]);
      setShowFromSuggestions(false);
      return;
    }
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    
    if (fromLocation.length > 2) {
      searchTimeoutRef.current = setTimeout(() => {
        searchLocation(fromLocation, 'from');
      }, 300); // 300ms debounce
    } else {
      setFromSuggestions([]);
    }
    
    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [fromLocation]);

  useEffect(() => {
    if (skipToSearchRef.current) {
      skipToSearchRef.current = false;
      setToSuggestions([]);
      setShowToSuggestions(false);
      return;
    }
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    
    if (toLocation.length > 2) {
      searchTimeoutRef.current = setTimeout(() => {
        searchLocation(toLocation, 'to');
      }, 300);
    } else {
      setToSuggestions([]);
    }
    
    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [toLocation]);

  // Search location using Nominatim (OpenStreetMap)
  const searchLocation = async (query: string, type: 'from' | 'to') => {
    if (query.length < 3) return;
    
    if (type === 'from') setSearchingFrom(true);
    else setSearchingTo(true);

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?` +
        `format=json` +
        `&q=${encodeURIComponent(query)}` +
        `&limit=8` +
        `&addressdetails=1` +
        `&accept-language=${language}`,
        { 
          headers: { 
            'Accept': 'application/json',
            'User-Agent': 'Najda-Emergency-Platform/2.0'
          } 
        }
      );
      
      if (response.ok) {
        const data = await response.json();
        if (type === 'from') {
          setFromSuggestions(data);
          setShowFromSuggestions(true);
        } else {
          setToSuggestions(data);
          setShowToSuggestions(true);
        }
      }
    } catch (error) {
      console.error('Location search error:', error);
    } finally {
      if (type === 'from') setSearchingFrom(false);
      else setSearchingTo(false);
    }
  };

  // Select location from suggestions
  const selectLocation = (suggestion: LocationSuggestion, type: 'from' | 'to') => {
    locationRequestRef.current += 1;
    const coords: [number, number] = [parseFloat(suggestion.lat), parseFloat(suggestion.lon)];
    if (!coords.every(Number.isFinite)) {
      setLocationError(ar ? 'تعذر قراءة إحداثيات المكان المختار.' : 'The selected place has invalid coordinates.');
      return;
    }
    const displayName = suggestion.display_name.trim();
    
    if (type === 'from') {
      skipFromSearchRef.current = true;
      setFromLocation(displayName);
      setFromCoords(coords);
      setShowFromSuggestions(false);
      setFromSource('suggestion');
      setFromGpsAccuracy(null);
    } else {
      skipToSearchRef.current = true;
      setToLocation(displayName);
      setToCoords(coords);
      setShowToSuggestions(false);
      setToSource('suggestion');
      setToGpsAccuracy(null);
    }
    setLocationError('');
    setLoadingLocation(false);
    setRoute(null);
    setSafetyAnalysis(null);
  };

  // Get current location
  const getCurrentLocation = () => {
    const requestId = ++locationRequestRef.current;
    setLoadingLocation(true);
    setLocationError('');
    setFromGpsAccuracy(null);
    setRoute(null);
    setSafetyAnalysis(null);
    setFromLocation('');
    setFromCoords(null);
    setFromSource(null);
    if (!navigator.geolocation) {
      setLocationError(ar?'الموقع الجغرافي غير مدعوم على هذا الجهاز.':'Geolocation is not supported on this device.');
      setLoadingLocation(false);
      return;
    }
    
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (requestId !== locationRequestRef.current) return;
        const coords: [number, number] = [position.coords.latitude, position.coords.longitude];
        setFromGpsAccuracy(position.coords.accuracy);
        if (!Number.isFinite(position.coords.accuracy) || position.coords.accuracy > 100) {
          setLocationError(ar?'دقة GPS ضعيفة. يمكنك البحث يدويًا أو الانتقال لمكان مفتوح والمحاولة مجددًا.':'GPS accuracy is poor. Search manually or move outdoors and retry.');
          setLoadingLocation(false);
          return;
        }
        
        // Reverse geocode to get address
        try {
          const data = await reverseGeocodeCoordinates(coords[0], coords[1], language);
          if (requestId !== locationRequestRef.current) return;
          const displayName = formatReverseGeocodeName(data, language);
          if (!displayName) throw new Error('Reverse geocoding returned no readable name.');
            
            skipFromSearchRef.current = true;
            setFromLocation(displayName);
            setFromCoords(coords);
            setFromSource('gps');
            
            toast.success(ar?'تم تحديد الموقع الحالي':'Current location detected');
        } catch (error) {
          if (requestId !== locationRequestRef.current) return;
          console.error('Reverse geocode error:', error);
          skipFromSearchRef.current = true;
          setFromLocation(`${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}`);
          setFromCoords(coords);
          setFromSource('gps');
          setLocationError(ar?'تم تحديد الإحداثيات لكن تعذر تحويلها إلى عنوان مقروء.':'Coordinates were detected but could not be converted to a readable address.');
        } finally {
          if (requestId === locationRequestRef.current) setLoadingLocation(false);
        }
      },
      (error) => {
        if (requestId !== locationRequestRef.current) return;
        console.error('Geolocation error:', error);
        setLocationError(error.code===1
          ?(ar?'تم رفض إذن الموقع. فعّل GPS أو ابحث يدويًا.':'Location permission was denied. Enable GPS or search manually.')
          :error.code===3
            ?(ar?'انتهت مهلة الحصول على الموقع. حاول مجددًا في مكان مفتوح.':'Location request timed out. Try again outdoors.')
            :(ar?'الموقع غير متاح حاليًا. تحقق من GPS أو ابحث يدويًا.':'Location is unavailable. Check GPS or search manually.'));
        setLoadingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    if (initialLocationRequestedRef.current) return;
    initialLocationRequestedRef.current = true;
    getCurrentLocation();
  }, []);

  const setMapPoint = async (type: 'origin' | 'destination', coords: [number, number]) => {
    const requestId = ++locationRequestRef.current;
    if (type === 'origin') {
      setFromCoords(coords);
      setFromSource('manual');
      setFromLocation('');
      setFromGpsAccuracy(null);
      setSelectionMode(null);
    } else {
      setToCoords(coords);
      setToSource('manual');
      setToLocation('');
      setToGpsAccuracy(null);
      setSelectionMode(null);
    }

    setRoute(null);
    setSafetyAnalysis(null);
    setLocationError('');
    setLoadingLocation(true);
    const [lat, lng] = coords;
    try {
      const data = await reverseGeocodeCoordinates(lat, lng, language);
      if (requestId !== locationRequestRef.current) return;
      const displayName = formatReverseGeocodeName(data, language) ||
        `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      if (type === 'origin') {
        skipFromSearchRef.current = true;
        setFromLocation(displayName);
      } else {
        skipToSearchRef.current = true;
        setToLocation(displayName);
      }
      if (requestId === locationRequestRef.current) setLoadingLocation(false);
    } catch {
      if (requestId !== locationRequestRef.current) return;
      const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      if (type === 'origin') {
        skipFromSearchRef.current = true;
        setFromLocation(fallback);
      } else {
        skipToSearchRef.current = true;
        setToLocation(fallback);
      }
      setLocationError(ar
        ? 'تم تحديد الإحداثيات، لكن تعذر تحويلها إلى عنوان مقروء.'
        : 'Coordinates were selected, but they could not be converted to a readable address.');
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
        steps: route.legs[0].steps,
        alternatives: data.routes.slice(1).map((alternative:any)=>({
          geometry: alternative.geometry.coordinates.map((coord:number[])=>[coord[1],coord[0]] as [number,number]),
          distance: alternative.distance/1000,
          duration: alternative.duration/60
        }))
      };
    } catch (error) {
      console.error('OSRM routing error:', error);
      return null;
    }
  };

  // Fetch danger zones from backend
  const fetchDangerZones = async (): Promise<DangerZone[]> => {
    const dangerZones: DangerZone[] = [];
    try {
      const roadReportsRes = await axios.get(`${API_BASE_URL}/api/public/road-reports`,{
        params:{limit:1000}
      });
      const roadReports = Array.isArray(roadReportsRes.data?.data) ? roadReportsRes.data.data : 
                         Array.isArray(roadReportsRes.data) ? roadReportsRes.data : [];
      let latest: string | null = null;
      
      roadReports.forEach((report: any) => {
        if (!report.location?.coordinates) return;
        
        const [lon, lat] = report.location.coordinates;
        
        // Determine radius based on condition
        let radius = 1; // Default 1km
        if (report.condition === 'blocked') radius = 2;
        if (report.condition === 'flooded') radius = 3;
        if (report.condition === 'landslide') radius = 2.5;
        
        dangerZones.push({
          id: report._id,
          type: 'road_report',
          severity: report.severity || 'medium',
          condition: report.condition,
          location: [lat, lon],
          radius,
          description: report.description || 'Road hazard reported',
          road_name: report.road_name,
          district: report.district,
          status: report.status,
          updatedAt: report.updatedAt,
          createdAt: report.createdAt,
          duplicateGroupId: report.duplicate_group_id,
          verificationStatus: report.verification_status,
          sourceName: report.source?.name,
          sourceType: report.source?.type
        });
        const updateTime=report.updatedAt||report.createdAt;
        if(updateTime&&(!latest||new Date(updateTime)>new Date(latest))) latest=updateTime;
      });
      setDangerZones(dangerZones);
      setHazardLastUpdated(latest);
      setLastRefreshed(new Date().toISOString());
      setHazardDataAvailable(true);
    } catch (error) {
      console.error('Error fetching danger zones:', error);
      setHazardDataAvailable(false);
      setLastRefreshed(null);
      throw error;
    }
    
    return dangerZones;
  };

  // Analyze route safety using Turf.js
  const analyzeRouteSafety = (routeGeometry: [number, number][], dangerZones: DangerZone[]): SafetyAnalysis => {
    // Create a LineString from route geometry
    const routeLine = turf.lineString(routeGeometry.map(coord => [coord[1], coord[0]]));
    
    const intersections: { zone: DangerZone; distanceKm: number }[] = [];
    let highestRisk: 'insufficient_data' | 'low' | 'moderate' | 'high' | 'critical' = 'low';
    const countedGroups = new Set<string>();
    
    dangerZones.forEach(zone => {
      const groupKey=zone.duplicateGroupId||zone.id;
      if(countedGroups.has(groupKey)) return;
      // Create a circle around the danger zone
      const zoneCircle = turf.circle([zone.location[1], zone.location[0]], zone.radius, {
        steps: 64,
        units: 'kilometers'
      });
      
      // Check if route intersects with danger zone
      try {
        const intersects = turf.booleanIntersects(routeLine, zoneCircle);
        
        if (intersects) {
          countedGroups.add(groupKey);
          // Calculate closest point on route to danger zone
          const zonePoint = turf.point([zone.location[1], zone.location[0]]);
          const nearestPoint = turf.nearestPointOnLine(routeLine, zonePoint);
          const distance = turf.distance(zonePoint, nearestPoint, { units: 'kilometers' });
          
          intersections.push({ zone, distanceKm: distance });
          
          // Update risk level
          if (zone.severity === 'critical' || zone.condition === 'blocked') {
            highestRisk = 'critical';
          } else if (zone.severity === 'high' && highestRisk !== 'critical') {
            highestRisk = 'high';
          } else if (zone.severity === 'medium' && highestRisk !== 'critical' && highestRisk !== 'high') {
            highestRisk = 'moderate';
          } else if (zone.severity === 'low' && highestRisk === 'low') {
            highestRisk = 'low';
          }
        }
      } catch (error) {
        console.error('Error checking intersection:', error);
      }
    });
    
    // Sort intersections by distance (closest first)
    intersections.sort((a, b) => a.distanceKm - b.distanceKm);
    
    return {
      isSafe: intersections.length === 0,
      riskLevel: highestRisk,
      dangerZones,
      intersections,
      totalDistance: turf.length(routeLine, { units: 'kilometers' }),
      estimatedDuration: 0 // Will be set from OSRM
    };
  };

  // Main route check function
  const handleCheckRoute = async () => {
    if (!fromCoords || !toCoords) {
      toast.error('Please select both locations');
      return;
    }
    
    const distanceBetweenLocations = turf.distance(
      turf.point([fromCoords[1], fromCoords[0]]),
      turf.point([toCoords[1], toCoords[0]]),
      { units: 'kilometers' }
    );
    if (distanceBetweenLocations < 0.05) {
      toast.error(ar
        ? 'نقطتا البداية والنهاية متقاربتان جدًا. اختر نقطتين تفصل بينهما 50 مترًا على الأقل.'
        : 'Origin and destination must be at least 50 meters apart.');
      return;
    }
    
    setLoading(true);
    setSafetyAnalysis(null);
    setRoute(null);
    
    try {
      // Step 1: Fetch route from OSRM
      toast.loading('🗺️ Fetching route...', { id: 'route-fetch' });
      const routeData = await fetchRoute(fromCoords, toCoords);
      
      if (!routeData) {
        toast.error('Could not find a route between these locations', { id: 'route-fetch' });
        return;
      }
      
      setRoute(routeData);
      toast.success('✓ Route found', { id: 'route-fetch' });
      
      // Step 2: Fetch danger zones
      toast.loading('🔍 Checking for hazards...', { id: 'hazard-check' });
      const dangerZones = await fetchDangerZones();
      
      // Step 3: Analyze safety with Turf.js
      const analysis = analyzeRouteSafety(routeData.geometry, dangerZones);
      analysis.estimatedDuration = routeData.duration;
      try {
        await axios.post(`${API_BASE_URL}/api/public/route-impact`, {
          route: routeData.geometry.map(([lat, lon]) => [lon, lat])
        });
      } catch (impactError) {
        console.warn('Backend route-impact check unavailable:', impactError);
      }
      
      setSafetyAnalysis(analysis);
      
      if (analysis.isSafe) {
        toast.success(`No known verified hazards on this routing result. ${routeData.distance.toFixed(1)} km, ~${Math.round(routeData.duration)} min`, { 
          id: 'hazard-check',
          duration: 5000 
        });
      } else {
        toast.error(`⚠️ ${analysis.intersections.length} hazard(s) detected on route`, { 
          id: 'hazard-check',
          duration: 5000 
        });
      }
      
    } catch (error) {
      console.error('Route check error:', error);
      if(hazardDataAvailable===false){
        setSafetyAnalysis(null);
        setRoute(null);
        toast.error(ar?'تعذر التحقق من أحوال الطرق. معلومات سلامة المسار غير متاحة.':'Unable to verify current road conditions. Route safety information is unavailable.',{id:'hazard-check'});
      }else{
        toast.error(ar?'تعذر فحص سلامة المسار.':'Failed to check route safety',{id:'route-fetch'});
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(()=>{
    const refresh=async()=>{
      try{
        await fetchDangerZones();
      }catch{
        setHazardDataAvailable(false);
      }
    };
    void refresh();
    const interval=window.setInterval(()=>{void refresh()},5*60*1000);
    return()=>window.clearInterval(interval);
  },[]);

  useEffect(()=>{
    if(route&&hazardDataAvailable&&dangerZones.length>=0){
      const analysis=analyzeRouteSafety(route.geometry,dangerZones);
      analysis.estimatedDuration=route.duration;
      setSafetyAnalysis(analysis);
    }
  },[dangerZones]);

  // Clear location
  const clearLocation = (type: 'from' | 'to') => {
    locationRequestRef.current += 1;
    setLoadingLocation(false);
    setLocationError('');
    if (type === 'from') {
      setFromLocation('');
      setFromCoords(null);
      setFromSource(null);
      setFromGpsAccuracy(null);
      setFromSuggestions([]);
      setSelectionMode(selectionMode === 'origin' ? null : selectionMode);
      setRoute(null);
      setSafetyAnalysis(null);
      fromInputRef.current?.focus();
    } else {
      setToLocation('');
      setToCoords(null);
      setToSource(null);
      setToGpsAccuracy(null);
      setToSuggestions([]);
      setSelectionMode(selectionMode === 'destination' ? null : selectionMode);
      setRoute(null);
      setSafetyAnalysis(null);
      toInputRef.current?.focus();
    }
  };

  // Swap locations
  const swapLocations = () => {
    locationRequestRef.current += 1;
    const tempLocation = fromLocation;
    const tempCoords = fromCoords;
    const tempSource = fromSource;
    const tempFromGpsAccuracy = fromGpsAccuracy;
    
    setFromLocation(toLocation);
    setFromCoords(toCoords);
    setFromSource(toSource);
    setFromGpsAccuracy(toGpsAccuracy);
    setToLocation(tempLocation);
    setToCoords(tempCoords);
    setToSource(tempSource);
    setToGpsAccuracy(tempFromGpsAccuracy);
    setRoute(null);
    setSafetyAnalysis(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-green-50">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-green-600 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <button
            onClick={() => navigate('/citizen/route-watch')}
            className="flex items-center text-white hover:text-blue-100 mb-4 transition-colors"
          >
            <ArrowLeft className="h-5 w-5 mr-2" />
            {ar?'العودة إلى نجدة للطرق':'Back to Najda Routes'}
          </button>
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <MapPin className="h-8 w-8 mr-3" />
              <div>
                <h1 className="text-3xl font-bold">{ar?'مخطط الطرق الذكي':'Smart Route Planner'}</h1>
                <p className="text-blue-100 mt-1">{ar?'بحث ذكي • تحذيرات الطرق • OSRM وTurf.js':'Smart search • Road hazard warnings • OSRM + Turf.js'}</p>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm bg-white/10 border border-white/20 rounded-xl px-4 py-3">
                <span>{ar?'آخر تحديث لبلاغات الطرق:':'Last road-condition update:'} {hazardLastUpdated?new Date(hazardLastUpdated).toLocaleString(language==='ar'?'ar-EG':'en-EG'): (ar?'لا توجد بيانات نشطة':'No active report data')}</span>
                <span>{ar?'آخر تحديث للنظام:':'Data refreshed:'} {lastRefreshed?new Date(lastRefreshed).toLocaleString(language==='ar'?'ar-EG':'en-EG'):(ar?'غير متاح':'Unavailable')}</span>
              </div>
            </div>
            <button type="button" onClick={async()=>{try{await fetchDangerZones();toast.success(ar?'تم تحديث بيانات الطرق':'Road data refreshed')}catch{toast.error(ar?'تعذر تحديث بيانات الطرق':'Unable to refresh road data')}}} className="flex items-center gap-2 bg-white/15 border border-white/30 rounded-full px-3 py-2 text-sm font-bold">
              <RefreshCw className="h-4 w-4"/>{ar?'تحديث':'Refresh'}
            </button>
            <button type="button" onClick={()=>setLanguage(ar?'en':'ar')} className="flex items-center gap-2 bg-white/15 border border-white/30 rounded-full px-3 py-2 text-sm font-bold">
              <Globe2 className="h-4 w-4"/>{ar?'English':'العربي'}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Search Card */}
        <div className="bg-white rounded-2xl shadow-xl p-6 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">{ar?'🗺️ تخطيط المسار':'🗺️ Plan Your Route'}</h2>
          <p className="mb-5 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            {ar
              ? 'قد يتكرر اسم البلدة للبداية والوجهة؛ يتم التمييز بينهما حسب الإحداثيات، وليس اسم المكان.'
              : 'The origin and destination can share a place name; they are distinguished by coordinates, not by name.'}
          </p>
          
          <div className="space-y-4">
            {/* From Location */}
            <div className="relative">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                <span className="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">A</span>
                {ar?'نقطة البداية':'Starting Point'}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    ref={fromInputRef}
                    type="text"
                    value={fromLocation}
                    onChange={(e) => {locationRequestRef.current += 1;skipFromSearchRef.current=false;setLoadingLocation(false);setFromLocation(e.target.value);setFromCoords(null);setFromSource('manual');setFromGpsAccuracy(null);setLocationError('');}}
                    onFocus={() => fromSuggestions.length > 0 && setShowFromSuggestions(true)}
                    placeholder={ar?'اكتب موقعًا في مصر...':'Search a location in Egypt...'}
                    className="w-full px-4 py-3 pr-24 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent text-base"
                  />
                  <div className="absolute right-2 top-1/2 transform -translate-y-1/2 flex items-center gap-1">
                    {searchingFrom && (
                      <div className="animate-spin h-5 w-5 border-2 border-blue-500 border-t-transparent rounded-full"></div>
                    )}
                    {fromLocation && (
                      <button
                        onClick={() => clearLocation('from')}
                        className="p-1.5 hover:bg-gray-100 rounded-full transition-colors"
                        type="button"
                      >
                        <X className="h-4 w-4 text-gray-500" />
                      </button>
                    )}
                  </div>
                  
                  {/* From Suggestions Dropdown */}
                  {showFromSuggestions && fromSuggestions.length > 0 && (
                    <div className="absolute z-50 mt-2 w-full bg-white border-2 border-blue-200 rounded-xl shadow-2xl max-h-80 overflow-y-auto">
                      {fromSuggestions.map((suggestion) => (
                        <button
                          key={suggestion.place_id}
                          onClick={() => selectLocation(suggestion, 'from')}
                          className="w-full text-left px-4 py-3 hover:bg-blue-50 border-b last:border-b-0 transition-colors"
                          type="button"
                        >
                          <div className="flex items-start">
                            <MapPin className="h-5 w-5 text-blue-600 mr-3 mt-0.5 flex-shrink-0" />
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
                  onClick={getCurrentLocation}
                  disabled={loadingLocation}
                  className="px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors disabled:bg-gray-300 flex items-center gap-2"
                  title={ar?'استخدام موقعي الحالي':'Use my current location'}
                >
                  <Locate className="h-5 w-5" />
                  <span>{ar?'موقعي الحالي':'My location'}</span>
                </button>
              </div>
              
              {locationError && <p className="text-xs text-red-700 mt-2">{locationError}</p>}
              {fromCoords && (
                <p className="text-xs text-green-600 mt-2 font-medium">
                  ✓ {fromSource==='gps'?(ar?'موقع GPS فعلي':'From GPS'):(fromSource==='suggestion'? (ar?'مختار من البحث':'From search'):(ar?'مُدخل يدويًا':'Manual location'))} • {fromCoords[0].toFixed(5)}, {fromCoords[1].toFixed(5)}{fromGpsAccuracy?` • ${Math.round(fromGpsAccuracy)} m`:''}
                </p>
              )}
            </div>

            {/* Swap Button */}
            <div className="flex justify-center">
              <button
                onClick={swapLocations}
                disabled={!fromLocation || !toLocation}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors disabled:opacity-30"
                title="Swap locations"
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
                {ar?'الوجهة':'Destination'}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    ref={toInputRef}
                    type="text"
                    value={toLocation}
                    onChange={(e) => {locationRequestRef.current += 1;skipToSearchRef.current=false;setLoadingLocation(false);setToLocation(e.target.value);setToCoords(null);setToSource('manual');setToGpsAccuracy(null);setLocationError('');}}
                    onFocus={() => toSuggestions.length > 0 && setShowToSuggestions(true)}
                    placeholder={ar?'ابحث عن وجهة في مصر...':'Search a destination in Egypt...'}
                    className="w-full px-4 py-3 pr-24 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-green-500 focus:border-transparent text-base"
                  />
                  <div className="absolute right-2 top-1/2 transform -translate-y-1/2 flex items-center gap-1">
                    {searchingTo && (
                      <div className="animate-spin h-5 w-5 border-2 border-green-500 border-t-transparent rounded-full"></div>
                    )}
                    {toLocation && (
                      <button
                        onClick={() => clearLocation('to')}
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
                          onClick={() => selectLocation(suggestion, 'to')}
                          className="w-full text-left px-4 py-3 hover:bg-green-50 border-b last:border-b-0 transition-colors"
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
                
              </div>
              
              {toCoords && (
                <p className="text-xs text-green-600 mt-2 font-medium">
                  ✓ {toSource === 'gps'
                    ? (ar ? 'موقع GPS فعلي' : 'From GPS')
                    : toSource === 'suggestion'
                      ? (ar ? 'مختار من البحث' : 'From search')
                      : (ar ? 'مُدخل يدويًا' : 'Manual location')} · {toCoords[0].toFixed(5)}, {toCoords[1].toFixed(5)}{toGpsAccuracy?` · ${Math.round(toGpsAccuracy)} m`:''}
                </p>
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
                  {ar?'جارٍ تحليل سلامة المسار...':'Analyzing route safety...'}
                </span>
              ) : (
                ar?'عرض المسار والتحقق من الحوادث':'Show Route'
              )}
            </button>
          </div>
        </div>

        <section id="najda-route-map" className="bg-white rounded-2xl shadow-xl p-4 sm:p-6 mb-8" aria-label={ar?'خريطة تحديد المسار':'Route selection map'}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{ar?'الخريطة التفاعلية':'Interactive Map'}</h2>
              <p className="text-sm text-slate-600 mt-1">
                {selectionMode === 'origin'
                  ? (ar?'اضغط على الخريطة لتحديد نقطة البداية، أو اسحب علامة A.':'Tap the map to set the origin, or drag marker A.')
                  : selectionMode === 'destination'
                    ? (ar?'اضغط على الخريطة لتحديد نقطة النهاية، أو اسحب علامة B.':'Tap the map to set the destination, or drag marker B.')
                    : (ar?'اختر وضع تحديد البداية أو النهاية، ثم اضغط على الخريطة. يمكنك أيضًا سحب العلامات.':'Choose an origin or destination mode, then click the map. You can also drag either marker.')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setSelectionMode(selectionMode === 'origin' ? null : 'origin')} className={`px-3 py-2 rounded-lg border text-sm font-bold ${selectionMode === 'origin' ? 'border-blue-600 bg-blue-100 text-blue-800' : 'border-blue-300 bg-blue-50 text-blue-700'}`}>{ar?'تحديد نقطة البداية':'Set origin'} · A</button>
              <button type="button" onClick={() => setSelectionMode(selectionMode === 'destination' ? null : 'destination')} className={`px-3 py-2 rounded-lg border text-sm font-bold ${selectionMode === 'destination' ? 'border-green-600 bg-green-100 text-green-800' : 'border-green-300 bg-green-50 text-green-700'}`}>{ar?'تحديد نقطة النهاية':'Set destination'} · B</button>
              {fromCoords && <button type="button" onClick={() => clearLocation('from')} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm">{ar?'مسح البداية':'Clear origin'}</button>}
              {toCoords && <button type="button" onClick={() => clearLocation('to')} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm">{ar?'مسح الوجهة':'Clear destination'}</button>}
            </div>
          </div>
          <div className="h-[420px] sm:h-[520px] rounded-2xl overflow-hidden border-2 border-slate-200">
            <MapContainer
              center={fromCoords || toCoords || [26.8206, 30.8025]}
              zoom={fromCoords || toCoords ? 12 : 7}
              style={{ height: '100%', width: '100%' }}
              aria-label={ar?'خريطة اختيار المسار':'Route selection map'}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapPointSelector enabled={selectionMode !== null} onPick={(coords) => {
                if (selectionMode === 'origin') void setMapPoint('origin', coords);
                if (selectionMode === 'destination') void setMapPoint('destination', coords);
              }} />
              {fromCoords && toCoords && route
                ? <FitRouteBounds points={[fromCoords, toCoords, ...route.geometry]} />
                : <FitRouteBounds points={[...(fromCoords ? [fromCoords] : []), ...(toCoords ? [toCoords] : [])]} />}

              {fromCoords && (
                <Marker
                  position={fromCoords}
                  icon={createPointIcon('origin')}
                  draggable
                  eventHandlers={{
                    dragend: (event) => {
                      const marker = event.target as L.Marker;
                      const position = marker.getLatLng();
                      void setMapPoint('origin', [position.lat, position.lng]);
                    }
                  }}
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
                      void setMapPoint('destination', [position.lat, position.lng]);
                    }
                  }}
                />
              )}
              {route && (
                <>
                  <Polyline positions={route.geometry} pathOptions={{ color: '#2563eb', weight: 7, opacity: 0.85 }} />
                  {route.alternatives?.map((alternative, index) => (
                    <Polyline
                      key={`alternative-${index}`}
                      positions={alternative.geometry}
                      pathOptions={{ color: '#0891b2', weight: 4, opacity: 0.55, dashArray: '10,8' }}
                      eventHandlers={{
                        click: () => {
                          setRoute({ ...route, geometry: alternative.geometry, distance: alternative.distance, duration: alternative.duration });
                          const analysis = analyzeRouteSafety(alternative.geometry, dangerZones);
                          analysis.estimatedDuration = alternative.duration;
                          setSafetyAnalysis(analysis);
                          toast.success(ar ? 'تم اختيار المسار البديل' : 'Alternative route selected');
                        }
                      }}
                    />
                  ))}
                </>
              )}
              {dangerZones.map(zone => (
                <React.Fragment key={`zone-${zone.id}`}>
                  <Circle
                    center={zone.location}
                    radius={zone.radius * 1000}
                    pathOptions={{
                      color: zone.verificationStatus === 'OFFICIALLY_VERIFIED' ? '#dc2626' : '#f59e0b',
                      fillColor: zone.verificationStatus === 'OFFICIALLY_VERIFIED' ? '#ef4444' : '#fbbf24',
                      fillOpacity: 0.18,
                      weight: 2
                    }}
                  />
                  <Marker position={zone.location} icon={createIncidentIcon(zone)}>
                    <Popup>
                      <div className="min-w-[220px] text-slate-800">
                        <b className="block">{zone.road_name || (ar ? 'حادث طريق' : 'Road incident')}</b>
                        <p className="text-xs mt-1">{zone.description}</p>
                        <p className="text-xs mt-2"><b>{ar ? 'الحالة:' : 'Status:'}</b> {(zone.verificationStatus || 'UNVERIFIED').replace('_', ' ')}</p>
                        <p className="text-xs"><b>{ar ? 'المصدر:' : 'Source:'}</b> {zone.sourceName || (ar ? 'بلاغ مجتمعي — غير مؤكد رسميًا' : 'Community report — not officially confirmed')}</p>
                        {zone.createdAt && <p className="text-xs"><b>{ar ? 'وقت البلاغ:' : 'Reported:'}</b> {new Date(zone.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-EG')}</p>}
                        {zone.updatedAt && <p className="text-xs"><b>{ar ? 'آخر تحديث:' : 'Updated:'}</b> {new Date(zone.updatedAt).toLocaleString(ar ? 'ar-EG' : 'en-EG')}</p>}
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
              safetyAnalysis.isSafe 
                ? 'bg-gradient-to-r from-green-500 to-green-600' 
                : 'bg-gradient-to-r from-orange-500 to-red-500'
            } text-white`}>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  {safetyAnalysis.isSafe ? (
                    <>
                      <h3 className="text-3xl font-bold mb-2">{ar?'لم تُرصد مخاطر في البيانات المتاحة':'No hazards found in available data'}</h3>
                      <p className="text-green-50 text-lg">
                        {ar?'لم تُعثر بيانات نجدة الحالية على مخاطر رصدة لهذا المسار من':'No hazard was found in available Najda data between'} <strong>{fromLocation}</strong> → <strong>{toLocation}</strong>. {ar?'هذا لا يضمن أن الطريق آمن.':'This does not guarantee that the route is safe.'}
                      </p>
                    </>
                  ) : (
                    <>
                      <h3 className="text-3xl font-bold mb-2">⚠️ {ar?'تم العثور على مخاطر':'Hazards detected'}</h3>
                      <p className="text-orange-50 text-lg">
                        {ar?'تم العثور على':'Found'} <strong>{safetyAnalysis.intersections.length}</strong> {ar?'خطرًا على المسار أو بالقرب منه':'hazard(s) on or near the route'}
                      </p>
                    </>
                  )}
                </div>
                <div className={`px-6 py-3 rounded-xl text-sm font-bold border-2 ${
                  safetyAnalysis.isSafe ? 'bg-white/20 border-white/40' : 'bg-white/20 border-white/40'
                }`}>
                  {ar?'المخاطر:':'RISK:'} {({
                    insufficient_data:ar?'بيانات غير كافية':'Insufficient Data',
                    low:ar?'مخاطر منخفضة':'Low Risk',
                    moderate:ar?'مخاطر متوسطة':'Moderate Risk',
                    high:ar?'مخاطر عالية':'High Risk',
                    critical:ar?'مخاطر حرجة':'Critical Risk'
                  } as Record<string,string>)[safetyAnalysis.riskLevel]}
                </div>
              </div>
              
              {/* Route Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{ar?'المسافة':'Distance'}</p>
                  <p className="text-2xl font-bold">{route.distance.toFixed(1)} km</p>
                </div>
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{ar?'المدة المقدرة':'Estimated duration'}</p>
                  <p className="text-2xl font-bold">~{Math.round(route.duration)} min</p>
                </div>
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{ar?'سرعة متوسطة':'Average speed'}</p>
                  <p className="text-2xl font-bold">{Math.round((route.distance / route.duration) * 60)} km/h</p>
                </div>
                <div className="bg-white/20 backdrop-blur rounded-xl p-4">
                  <p className="text-sm opacity-90">{ar?'المخاطر المتاحة':'Available hazards'}</p>
                  <p className="text-2xl font-bold">{safetyAnalysis.intersections.length}</p>
                </div>
              </div>
              {route.alternatives&&route.alternatives.length>0?(
                <div className="mt-4 bg-white/10 border border-white/20 rounded-xl p-4">
                  <p className="font-bold mb-2">{ar?'مسارات بديلة من مزود التوجيه':'Alternative routes from routing provider'}</p>
                  <div className="flex flex-wrap gap-2">
                    {route.alternatives.map((alternative,index)=>(
                      <button key={index} type="button" onClick={()=>{
                        const selected={...route,geometry:alternative.geometry,distance:alternative.distance,duration:alternative.duration};
                        setRoute(selected);
                        const analysis=analyzeRouteSafety(alternative.geometry,dangerZones);
                        analysis.estimatedDuration=alternative.duration;
                        setSafetyAnalysis(analysis);
                        toast.success(ar?'تم اختيار المسار البديل':'Alternative route selected');
                      }} className="bg-white text-slate-800 rounded-lg px-3 py-2 text-sm">
                        {ar?'بديل':'Alternative'} {index+1}: {alternative.distance.toFixed(1)} km • ~{Math.round(alternative.duration)} min
                      </button>
                    ))}
                  </div>
                </div>
              ):<p className="mt-4 text-sm opacity-90">{ar?'لم يُرجع مزود التوجيه مسارات بديلة.':'No alternative routes were returned by the routing provider.'}</p>}
            </div>

            {/* Hazards List */}
            {safetyAnalysis.intersections.length > 0 && (
              <div className="bg-white rounded-2xl shadow-xl p-6">
                <h3 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <AlertTriangle className="h-6 w-6 text-red-600" />
                  Hazards Along Your Route
                </h3>
                
                <div className="space-y-4">
                  {safetyAnalysis.intersections.map((intersection, index) => {
                    const zone = intersection.zone;
                    return (
                      <div key={zone.id} className="bg-red-50 border-2 border-red-200 rounded-xl p-5 hover:shadow-md transition-shadow">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-2xl">{index + 1}</span>
                              <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                                zone.severity === 'critical' ? 'bg-red-600 text-white' :
                                zone.severity === 'high' ? 'bg-orange-600 text-white' :
                                zone.severity === 'medium' ? 'bg-yellow-600 text-white' :
                                'bg-blue-600 text-white'
                              }`}>
                                {zone.severity.toUpperCase()}
                              </span>
                              <span className="px-3 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800">
                                {zone.condition.toUpperCase()}
                              </span>
                              <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-800">
                                {ar?'الحالة:':'Status:'} {(zone.verificationStatus||'UNVERIFIED').replace('_',' ')}
                              </span>
                            </div>
                            <h4 className="text-lg font-bold text-gray-900">
                              {zone.road_name || 'Road Hazard'}
                            </h4>
                            <p className="text-gray-700 mt-1">{zone.description}</p>
                            <p className="text-xs text-slate-600 mt-2">
                              {ar?'المصدر:':'Source:'} {zone.sourceName|| (ar?'بلاغ مجتمعي من نجدة — غير موثق':'Najda community report — unverified')}
                            </p>
                            <div className="flex items-center gap-4 mt-2 text-sm text-gray-600">
                              {zone.district && (
                                <span>📍 {zone.district}</span>
                              )}
                              <span>📏 {intersection.distanceKm.toFixed(2)} km from route</span>
                              <span>⚠️ {zone.radius} km danger zone</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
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
                {ar?'عرض المسار على الخريطة':'View Route on Map'}
              </button>
              {toCoords&&<a
                href={`https://www.google.com/maps/dir/?api=1&destination=${toCoords[0]},${toCoords[1]}${fromCoords?`&origin=${fromCoords[0]},${fromCoords[1]}`:''}&travelmode=driving`}
                target="_blank" rel="noreferrer"
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-4 rounded-xl font-bold text-lg transition-colors shadow-lg flex items-center gap-2"
              >
                <Navigation className="h-6 w-6"/>
                {ar?'فتح الاتجاهات':'Open Directions'}
              </a>}
            </div>
          </div>
        )}

        {/* Instructions */}
        {!route && !safetyAnalysis && (
          <div className="bg-blue-50 border-2 border-blue-200 rounded-2xl p-8">
            <h3 className="text-2xl font-bold text-gray-900 mb-4">🎯 How It Works</h3>
            <div className="grid md:grid-cols-3 gap-6">
              <div className="bg-white rounded-xl p-6">
                <div className="text-4xl mb-3">🔍</div>
                <h4 className="font-bold text-lg mb-2">Smart Search</h4>
                <p className="text-gray-600">Type any location - streets, landmarks, cities. Powered by OpenStreetMap Nominatim.</p>
              </div>
              <div className="bg-white rounded-xl p-6">
                <div className="text-4xl mb-3">🛣️</div>
                <h4 className="font-bold text-lg mb-2">OSRM Routing</h4>
                <p className="text-gray-600">Get accurate driving routes with real distance and duration estimates.</p>
              </div>
              <div className="bg-white rounded-xl p-6">
                <div className="text-4xl mb-3">🛡️</div>
                <h4 className="font-bold text-lg mb-2">Turf.js Safety</h4>
                <p className="text-gray-600">Advanced geospatial analysis checks if your route crosses any reported hazards.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EnhancedSafeRoutesPage;
