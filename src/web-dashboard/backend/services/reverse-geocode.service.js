const axios = require('axios');
const GeocodeCache = require('../models/GeocodeCache');

const MIN_REQUEST_INTERVAL_MS = 1100;
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const inFlightLookups = new Map();
let requestQueue = Promise.resolve();
let lastRequestAt = 0;

const queueRequest = (request) => {
  const queued = requestQueue.then(async () => {
    const waitMs = Math.max(0, MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt));
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    lastRequestAt = Date.now();
    return request();
  });
  requestQueue = queued.catch(() => {});
  return queued;
};

const getAddressParts = (data, language = 'ar') => {
  const address = data?.address || {};
  const landmark = address.neighbourhood || address.quarter || address.hamlet || address.suburb || '';
  const locality = address.village || address.hamlet || address.suburb || address.town ||
    address.city || address.municipality || '';
  const road = address.road || address.pedestrian || address.residential || '';
  const parts = [road, landmark, locality, address.state_district || address.county, address.state]
    .filter((part, index, list) => typeof part === 'string' && part.trim() && list.indexOf(part) === index);

  return {
    address: parts.join(language === 'ar' ? '، ' : ', ') || '',
    landmark,
    address_parts: address,
    display_name: data?.display_name || ''
  };
};

async function lookupAddress(lat, lng, { fresh = false, language = 'ar' } = {}) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error('Valid latitude and longitude are required.');
  }

  const preferredLanguage = language === 'en' ? 'en' : 'ar';
  const key = `${latitude},${longitude}:${preferredLanguage}`;
  const inFlightKey = `${key}:${fresh ? 'fresh' : 'cached'}`;
  if (!fresh) {
    const cached = await GeocodeCache.findOne({
      key,
      updated_at: { $gte: new Date(Date.now() - CACHE_MAX_AGE_MS) }
    }).lean();
    if (cached) {
      return {
        address: cached.address || '',
        landmark: cached.landmark || '',
        address_parts: cached.address_parts || {},
        display_name: cached.display_name || ''
      };
    }
  }

  if (inFlightLookups.has(inFlightKey)) return inFlightLookups.get(inFlightKey);

  const lookup = queueRequest(async () => {
    const response = await axios.get(
      'https://nominatim.openstreetmap.org/reverse',
      {
        params: {
          format: 'jsonv2',
          lat: latitude,
          lon: longitude,
          addressdetails: 1,
          'accept-language': preferredLanguage
        },
        timeout: 8000,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Najda-Emergency-Platform/1.0'
        }
      }
    );
    const result = getAddressParts(response.data, preferredLanguage);
    if (!fresh) {
      await GeocodeCache.findOneAndUpdate(
        { key },
        { $set: { key, lat: latitude, lng: longitude, ...result, updated_at: new Date() } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
    return result;
  });

  inFlightLookups.set(inFlightKey, lookup);
  try {
    return await lookup;
  } finally {
    inFlightLookups.delete(inFlightKey);
  }
}

async function searchPlaces(query, language = 'ar') {
  const normalizedQuery = String(query || '').trim();
  if (normalizedQuery.length < 3 || normalizedQuery.length > 200) {
    throw new Error('Search query must be between 3 and 200 characters.');
  }

  const preferredLanguage = language === 'en' ? 'en' : 'ar';
  return queueRequest(async () => {
    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: normalizedQuery,
        format: 'jsonv2',
        addressdetails: 1,
        countrycodes: 'eg',
        limit: 8,
        'accept-language': preferredLanguage
      },
      timeout: 8000,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Najda-Emergency-Platform/1.0'
      }
    });
    return response.data;
  });
}

module.exports = { lookupAddress, getAddressParts, searchPlaces };
