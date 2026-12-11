import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

export interface ReverseGeocodeAddressParts {
  road?: string;
  pedestrian?: string;
  residential?: string;
  neighbourhood?: string;
  quarter?: string;
  hamlet?: string;
  suburb?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  state_district?: string;
  county?: string;
  state?: string;
}

export interface ReverseGeocodeResult {
  address?: string;
  address_parts?: ReverseGeocodeAddressParts;
  display_name?: string;
  landmark?: string;
}

export interface PlaceSearchResult extends ReverseGeocodeResult {
  place_id: string | number;
  lat: string;
  lon: string;
}

interface ReverseGeocodeResponse {
  success: boolean;
  data?: ReverseGeocodeResult;
}

interface PlaceSearchResponse {
  success: boolean;
  data?: PlaceSearchResult[];
}

export const searchPlaces = async (
  query: string,
  language: 'ar' | 'en'
): Promise<PlaceSearchResult[]> => {
  const normalizedQuery = query.trim();
  if (normalizedQuery.length < 3) return [];

  const { data } = await axios.get<PlaceSearchResponse>(
    `${API_BASE_URL}/api/geocode/search`,
    {
      params: { q: normalizedQuery, lang: language },
      timeout: 15000,
    }
  );

  if (!data.success || !data.data) {
    throw new Error('Place search did not return results.');
  }
  return data.data;
};

export const reverseGeocodeCoordinates = async (
  latitude: number,
  longitude: number,
  language: 'ar' | 'en'
): Promise<ReverseGeocodeResult> => {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error('Valid latitude and longitude are required.');
  }

  const { data } = await axios.get<ReverseGeocodeResponse>(
    `${API_BASE_URL}/api/geocode/reverse`,
    {
      params: { lat: latitude, lon: longitude, fresh: true, lang: language },
      timeout: 15000,
    }
  );

  if (!data.success || !data.data) {
    throw new Error('Reverse geocoding did not return an address.');
  }
  return data.data;
};

export const formatReverseGeocodeName = (
  result: ReverseGeocodeResult,
  language: 'ar' | 'en'
): string => {
  const address = result.address_parts || {};
  const parts = [
    address.road || address.pedestrian || address.residential,
    address.neighbourhood || address.quarter,
    address.village || address.hamlet || address.suburb || address.town ||
      address.city || address.municipality,
    address.state_district || address.county,
    address.state,
  ].filter((part): part is string => Boolean(part?.trim()));
  const uniqueParts = parts.filter((part, index) => parts.indexOf(part) === index);

  if (uniqueParts.length > 0) {
    return uniqueParts.join(language === 'ar' ? '، ' : ', ');
  }
  return result.address?.trim() || result.display_name?.trim() || '';
};
