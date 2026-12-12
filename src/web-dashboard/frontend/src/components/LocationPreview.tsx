import React, { useEffect, useState } from 'react';
import { MapPin, Navigation } from 'lucide-react';
import axios from 'axios';
import { googleMapsDirectionsUrl, openStreetMapEmbedUrl } from '../utils/locationLinks';
import { useTranslation } from 'react-i18next';

export interface LocationDetails {
  lat: number;
  lng: number;
  address?: string;
  landmark?: string;
}

interface LocationPreviewProps {
  location: LocationDetails;
  className?: string;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

const LocationPreview: React.FC<LocationPreviewProps> = ({ location, className = '' }) => {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
  const [address, setAddress] = useState(location.address?.trim() || '');
  const [landmark, setLandmark] = useState(location.landmark?.trim() || '');
  const [lookupComplete, setLookupComplete] = useState(false);

  useEffect(() => {
    let active = true;
    if (location.address?.trim() && location.landmark?.trim()) {
      setLookupComplete(true);
      return () => {
        active = false;
      };
    }

    axios.get(`${API_BASE_URL}/api/geocode/reverse`, {
      params: { lat: location.lat, lon: location.lng, lang: language },
      timeout: 10000,
    }).then(({ data }) => {
      if (!active || !data.success) return;
      const parts = data.data?.address_parts || data.data?.address || {};
      const formattedAddress = data.data?.formatted_address || data.data?.address;
      setAddress(
        typeof formattedAddress === 'string'
          ? formattedAddress
          : [parts.road, parts.neighbourhood || parts.suburb, parts.city || parts.town || parts.village]
            .filter(Boolean)
            .join('، ')
      );
      setLandmark(data.data?.landmark || parts.neighbourhood || parts.suburb || '');
    }).catch((error: unknown) => {
      if (active && !axios.isAxiosError(error)) {
        console.error('Location address lookup failed:', error);
      }
    }).finally(() => {
      if (active) setLookupComplete(true);
    });

    return () => {
      active = false;
    };
  }, [language, location.address, location.landmark, location.lat, location.lng]);

  return (
    <section className={`min-w-0 space-y-2 ${className}`} aria-label={t('locationPreview.ariaLabel')}>
      <div className="flex items-start gap-2 text-sm text-slate-700">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <div className="min-w-0">
          <p className="font-semibold">{address || (lookupComplete ? t('locationPreview.unavailable') : t('locationPreview.searching'))}</p>
          {landmark && <p className="text-xs text-slate-500">{landmark}</p>}
        </div>
      </div>
      <iframe
        title={t('locationPreview.mapTitle', { location: address || t('locationPreview.unavailable') })}
        src={openStreetMapEmbedUrl(location.lat, location.lng)}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-32 w-full rounded-xl border border-slate-200"
      />
      <a
        href={googleMapsDirectionsUrl(location.lat, location.lng)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-indigo-700"
      >
        <Navigation className="h-3.5 w-3.5" />
        {t('locationPreview.goThere')}
      </a>
    </section>
  );
};

export default LocationPreview;
