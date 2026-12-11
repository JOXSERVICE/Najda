import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Locate, MapPin, Search } from 'lucide-react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  formatReverseGeocodeName,
  PlaceSearchResult,
  reverseGeocodeCoordinates,
  ReverseGeocodeResult,
  searchPlaces,
} from '../services/geocodingService';
import 'leaflet/dist/leaflet.css';

export interface SelectedLocation {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  source: 'gps' | 'map';
  capturedAt?: number;
  address: {
    governorate: string;
    area: string;
    street: string;
    landmark: string;
    display: string;
  };
}

interface SharedLocationPickerProps {
  language: 'ar' | 'en';
  value: SelectedLocation | null;
  onChange: (location: SelectedLocation) => void;
}

interface Point {
  lat: number;
  lng: number;
}

const MAP_CENTER: [number, number] = [26.8206, 30.8025];
const governorates = [
  ['Alexandria', 'الإسكندرية'], ['Aswan', 'أسوان'], ['Asyut', 'أسيوط'],
  ['Beheira', 'البحيرة'], ['Beni Suef', 'بني سويف'], ['Cairo', 'القاهرة'],
  ['Dakahlia', 'الدقهلية'], ['Damietta', 'دمياط'], ['Faiyum', 'الفيوم'],
  ['Gharbia', 'الغربية'], ['Giza', 'الجيزة'], ['Ismailia', 'الإسماعيلية'],
  ['Kafr El Sheikh', 'كفر الشيخ'], ['Luxor', 'الأقصر'], ['Matrouh', 'مطروح'],
  ['Minya', 'المنيا'], ['Monufia', 'المنوفية'], ['New Valley', 'الوادي الجديد'],
  ['North Sinai', 'شمال سيناء'], ['Port Said', 'بور سعيد'], ['Qalyubia', 'القليوبية'],
  ['Qena', 'قنا'], ['Red Sea', 'البحر الأحمر'], ['Sharqia', 'الشرقية'],
  ['Sohag', 'سوهاج'], ['South Sinai', 'جنوب سيناء'], ['Suez', 'السويس'],
] as const;

const locationIcon = L.divIcon({
  className: 'najda-shared-location-pin',
  html: '<div style="width:30px;height:30px;border:3px solid white;border-radius:50% 50% 50% 0;background:#2563eb;transform:rotate(-45deg);box-shadow:0 2px 8px #0005"></div>',
  iconSize: [30, 30],
  iconAnchor: [15, 30],
});

const getReadableAddress = (
  result: ReverseGeocodeResult,
  language: 'ar' | 'en'
): SelectedLocation['address'] => {
  const parts = result.address_parts || {};
  return {
    governorate: parts.state || '',
    area: parts.village || parts.hamlet || parts.suburb || parts.town ||
      parts.city || parts.municipality || '',
    street: parts.road || parts.pedestrian || parts.residential || '',
    landmark: result.landmark || parts.neighbourhood || parts.quarter || '',
    display: formatReverseGeocodeName(result, language),
  };
};

const MapViewport: React.FC<{ point: Point | null; onSelect: (point: Point) => void }> = ({
  point,
  onSelect,
}) => {
  const map = useMap();
  const latitude = point?.lat;
  const longitude = point?.lng;

  useEffect(() => {
    if (latitude !== undefined && longitude !== undefined) {
      map.flyTo([latitude, longitude], Math.max(map.getZoom(), 15));
    }
  }, [latitude, longitude, map]);

  useMapEvents({
    click(event) {
      onSelect({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });

  return null;
};

const SharedLocationPicker: React.FC<SharedLocationPickerProps> = ({ language, value, onChange }) => {
  const ar = language === 'ar';
  const [point, setPoint] = useState<Point | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [changeOpen, setChangeOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const requestIdRef = useRef(0);
  const searchRequestIdRef = useRef(0);
  const requestCurrentLocationRef = useRef<() => void>(() => {});
  const valueRef = useRef(value);
  const previousLanguageRef = useRef(language);
  const applyPointRef = useRef<(
    point: Point,
    source: SelectedLocation['source'],
    accuracy: number | null,
    capturedAt?: number
  ) => Promise<void>>(async () => {});
  valueRef.current = value;

  const emitLocation = useCallback((location: SelectedLocation) => {
    valueRef.current = location;
    onChange(location);
  }, [onChange]);

  useEffect(() => {
    setPoint(value ? { lat: value.latitude, lng: value.longitude } : null);
  }, [value]);

  const applyPoint = useCallback(async (
    selectedPoint: Point,
    source: SelectedLocation['source'],
    accuracy: number | null,
    capturedAt?: number,
    searchResult?: PlaceSearchResult
  ) => {
    const requestId = ++requestIdRef.current;
    setPoint(selectedPoint);
    setLoading(true);
    setError('');
    emitLocation({
      latitude: selectedPoint.lat,
      longitude: selectedPoint.lng,
      accuracy,
      source,
      capturedAt,
      address: { governorate: '', area: '', street: '', landmark: '', display: '' },
    });

    try {
      const reverseResult: ReverseGeocodeResult = searchResult || await reverseGeocodeCoordinates(
        selectedPoint.lat,
        selectedPoint.lng,
        language
      );
      if (requestId !== requestIdRef.current) return;
      const address = getReadableAddress(reverseResult, language);
      if (!address.display) throw new Error('No readable address was returned.');
      const current = valueRef.current;
      const manualLandmark = current?.latitude === selectedPoint.lat && current.longitude === selectedPoint.lng
        ? current.address.landmark
        : '';
      const manualGovernorate = current?.latitude === selectedPoint.lat && current.longitude === selectedPoint.lng
        ? current.address.governorate
        : '';
      if (manualLandmark) address.landmark = manualLandmark;
      if (manualGovernorate) address.governorate = manualGovernorate;
      if (manualLandmark || manualGovernorate) {
        const displayedParts = address.display.split(/[،,]/).map((part) => part.trim()).filter(Boolean);
        address.display = [...displayedParts, manualLandmark, manualGovernorate]
          .filter((part, index, list) => part && list.indexOf(part) === index)
          .join(language === 'ar' ? '، ' : ', ');
      }
      emitLocation({
        latitude: selectedPoint.lat,
        longitude: selectedPoint.lng,
        accuracy,
        source,
        capturedAt,
        address,
      });
      setLoading(false);
    } catch (geocodeError) {
      if (requestId !== requestIdRef.current) return;
      console.error('Unable to resolve selected location:', geocodeError);
      const address = searchResult ? getReadableAddress(searchResult, language) : {
        governorate: '',
        area: '',
        street: '',
        landmark: '',
        display: '',
      };
      emitLocation({
        latitude: selectedPoint.lat,
        longitude: selectedPoint.lng,
        accuracy,
        source,
        capturedAt,
        address,
      });
      setError(ar
        ? 'تعذر تحميل العنوان. يمكنك تثبيت العلامة وإدخال معلم والمحافظة يدويًا.'
        : 'The address could not be loaded. Keep the pin and enter a landmark and governorate manually.');
      setLoading(false);
    }
  }, [ar, emitLocation, language]);
  applyPointRef.current = applyPoint;

  useEffect(() => {
    if (previousLanguageRef.current === language) return;
    previousLanguageRef.current = language;
    const current = valueRef.current;
    if (current) {
      void applyPointRef.current(
        { lat: current.latitude, lng: current.longitude },
        current.source,
        current.accuracy,
        current.capturedAt
      );
    }
  }, [language]);

  const requestCurrentLocation = useCallback(() => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    if (!navigator.geolocation) {
      setError(ar ? 'خدمة تحديد الموقع غير متاحة في هذا المتصفح.' : 'Location is unavailable in this browser.');
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (requestId !== requestIdRef.current) return;
        const currentPoint = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        void applyPoint(
          currentPoint,
          'gps',
          position.coords.accuracy,
          position.timestamp
        );
      },
      (positionError) => {
        if (requestId !== requestIdRef.current) return;
        setError(positionError.code === 1
          ? (ar ? 'تم رفض إذن الموقع. اختر مكانًا من البحث أو حرّك العلامة على الخريطة.' : 'Location permission was denied. Search for a place or move the pin on the map.')
          : (ar ? 'تعذر تحديد موقعك. اختر مكانًا من البحث أو حرّك العلامة على الخريطة.' : 'Your location could not be detected. Search for a place or move the pin on the map.'));
        setLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, [applyPoint, ar]);

  requestCurrentLocationRef.current = requestCurrentLocation;
  useEffect(() => {
    requestCurrentLocationRef.current();
  }, []);

  const search = async () => {
    if (query.trim().length < 3) {
      setSearchError(ar ? 'اكتب 3 أحرف على الأقل للبحث.' : 'Enter at least 3 characters to search.');
      return;
    }
    const searchRequestId = ++searchRequestIdRef.current;
    setSearching(true);
    setSearchError('');
    try {
      const results = await searchPlaces(query, language);
      if (searchRequestId !== searchRequestIdRef.current) return;
      setSuggestions(results);
      if (results.length === 0) setSearchError(ar ? 'لم يتم العثور على أماكن مطابقة.' : 'No matching places were found.');
    } catch (searchRequestError) {
      if (searchRequestId !== searchRequestIdRef.current) return;
      console.error('Place search failed:', searchRequestError);
      setSearchError(ar ? 'تعذر البحث عن المكان. تحقق من الاتصال بالإنترنت.' : 'Place search failed. Check your internet connection.');
    } finally {
      if (searchRequestId === searchRequestIdRef.current) setSearching(false);
    }
  };

  const selectSearchResult = (result: PlaceSearchResult) => {
    const lat = Number(result.lat);
    const lng = Number(result.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setSearchError(ar ? 'بيانات المكان المختار غير صالحة.' : 'The selected place has invalid location data.');
      return;
    }
    searchRequestIdRef.current += 1;
    setSearching(false);
    setSuggestions([]);
    setQuery(result.display_name || '');
    void applyPoint({ lat, lng }, 'map', null, undefined, result);
  };

  const updateAddress = (field: 'landmark' | 'governorate', text: string) => {
    const current = valueRef.current;
    if (!current) return;
    const address = { ...current.address, [field]: text };
    const displayParts = [
      address.street,
      address.landmark,
      address.area,
      address.governorate,
    ].filter((part, index, list) => part.trim() && list.indexOf(part) === index);
    emitLocation({
      ...current,
      address: { ...address, display: displayParts.join(ar ? '، ' : ', ') },
    });
  };

  const approximate = Boolean(value && (
    value.accuracy === null || !Number.isFinite(value.accuracy) || value.accuracy > 100
  ));
  const needsAddressInput = Boolean(value && (
    approximate || !value.address.display || !value.address.governorate
  ));
  const markerPoint = point || (value ? { lat: value.latitude, lng: value.longitude } : null);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" dir={ar ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <MapPin className="h-5 w-5 shrink-0 text-blue-600" />
          <p className="min-w-0 text-lg font-bold leading-relaxed sm:text-xl" aria-live="polite">
            {loading && !value
              ? (ar ? 'جارٍ تحديد موقعك' : 'Finding your location')
              : value?.address.display || (ar ? 'لم يتم تحديد المكان بعد' : 'No place selected yet')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setChangeOpen((open) => !open)}
          className="shrink-0 rounded-lg border border-blue-200 px-3 py-2 text-sm font-bold text-blue-700 hover:bg-blue-50"
        >
          {ar ? 'تغيير' : 'Change'}
        </button>
      </div>

      {error && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
      {loading && <p className="mt-2 text-sm text-slate-600">{ar ? 'جارٍ تحديد موقعك' : 'Finding your location'}</p>}

      {needsAddressInput && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
          {approximate && <p className="text-sm font-bold text-amber-900">
            {ar ? 'الموقع تقريبي، حرّك العلامة' : 'Location is approximate; move the pin'}
          </p>}
          <label className="mt-3 block text-sm font-semibold text-slate-700">
            {ar ? 'معلم قريب' : 'Nearby landmark'}
            <input
              value={value?.address.landmark || ''}
              onChange={(event) => updateAddress('landmark', event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              placeholder={ar ? 'اكتب معلمًا تعرفه بالقرب من الموقع' : 'Enter a landmark near the selected place'}
            />
          </label>
          {!value?.address.governorate && (
            <label className="mt-3 block text-sm font-semibold text-slate-700">
              {ar ? 'المحافظة' : 'Governorate'}
              <select
                value=""
                onChange={(event) => updateAddress('governorate', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="">{ar ? 'اختر المحافظة' : 'Select governorate'}</option>
                {governorates.map(([english, arabic]) => (
                  <option value={english} key={english}>{ar ? arabic : english}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {changeOpen && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <label className="block text-sm font-semibold text-slate-700">
            {ar ? 'ابحث عن مكان' : 'Search for a place'}
            <div className="mt-1 flex flex-col gap-2 sm:flex-row">
              <input
                value={query}
                onChange={(event) => {
                  searchRequestIdRef.current += 1;
                  setSearching(false);
                  setSuggestions([]);
                  setQuery(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void search();
                  }
                }}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2"
                placeholder={ar ? 'اسم الشارع أو القرية أو المنطقة' : 'Street, village, or area name'}
              />
              <button
                type="button"
                onClick={() => void search()}
                disabled={searching}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-60"
              >
                <Search className="h-4 w-4" />
                {searching ? (ar ? 'جارٍ البحث...' : 'Searching...') : (ar ? 'بحث' : 'Search')}
              </button>
            </div>
          </label>
          {searchError && <p className="mt-2 text-sm text-red-700">{searchError}</p>}
          {suggestions.length > 0 && (
            <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border bg-white">
              {suggestions.map((result) => (
                <button
                  type="button"
                  key={result.place_id}
                  onClick={() => selectSearchResult(result)}
                  className="block w-full border-b px-3 py-2 text-start text-sm last:border-b-0 hover:bg-blue-50"
                >
                  {result.display_name}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={requestCurrentLocation}
            className="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
          >
            <Locate className="h-4 w-4" />
            {ar ? 'إعادة تحديد موقعي' : 'Detect my location again'}
          </button>
        </div>
      )}

      <p className="mt-4 text-sm text-slate-600">
        {ar ? 'ابحث عن مكان أو اضغط على الخريطة أو حرّك العلامة لتحديد الموقع.' : 'Search for a place, tap the map, or drag the pin to select a location.'}
      </p>
      <div className="mt-2 h-64 overflow-hidden rounded-xl border border-slate-200 sm:h-80">
        <MapContainer
          center={markerPoint ? [markerPoint.lat, markerPoint.lng] : MAP_CENTER}
          zoom={markerPoint ? 15 : 6}
          style={{ height: '100%', width: '100%' }}
          aria-label={ar ? 'خريطة اختيار الموقع' : 'Location selection map'}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapViewport point={markerPoint} onSelect={(nextPoint) => void applyPoint(nextPoint, 'map', null)} />
          {markerPoint && (
            <Marker
              position={[markerPoint.lat, markerPoint.lng]}
              icon={locationIcon}
              draggable
              eventHandlers={{
                dragend: (event) => {
                  const position = (event.target as L.Marker).getLatLng();
                  void applyPoint({ lat: position.lat, lng: position.lng }, 'map', null);
                },
              }}
            />
          )}
        </MapContainer>
      </div>
    </section>
  );
};

export default SharedLocationPicker;
