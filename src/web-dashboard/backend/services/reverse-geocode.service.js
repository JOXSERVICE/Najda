const axios = require('axios');
const GeocodeCache = require('../models/GeocodeCache');

const MIN_REQUEST_INTERVAL_MS = 1100;
const inFlightLookups = new Map();
let requestQueue = Promise.resolve();
let lastRequestAt = 0;

const getAddressParts = (data) => {
  const address = data?.address || {};
  const landmark = address.neighbourhood || address.suburb || address.quarter || '';
  const locality = address.city || address.town || address.village || address.municipality || '';
  const road = address.road || address.pedestrian || address.residential || '';
  const parts = [road, landmark, locality, address.state_district || address.county]
    .filter((part, index, list) => typeof part === 'string' && part.trim() && list.indexOf(part) === index);

  return {
    address: parts.slice(0, 4).join('، ') || '',
    landmark,
    address_parts: address,
    display_name: data?.display_name || ''
  };
};

const roundForCache = (coordinate) => Math.round(coordinate * 100000) / 100000;

async function lookupAddress(lat, lng) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error('Valid latitude and longitude are required.');
  }

  const roundedLat = roundForCache(latitude);
  const roundedLng = roundForCache(longitude);
  const key = `${roundedLat},${roundedLng}`;
  const cached = await GeocodeCache.findOne({ key }).lean();
  if (cached) {
    return {
      address: cached.address || '',
      landmark: cached.landmark || '',
      address_parts: cached.address_parts || {},
      display_name: cached.display_name || ''
    };
  }

  if (inFlightLookups.has(key)) return inFlightLookups.get(key);

  const lookup = requestQueue.then(async () => {
    const waitMs = Math.max(0, MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt));
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    lastRequestAt = Date.now();

    const response = await axios.get(
      'https://nominatim.openstreetmap.org/reverse',
      {
        params: {
          format: 'jsonv2',
          lat: roundedLat,
          lon: roundedLng,
          addressdetails: 1,
          'accept-language': 'ar'
        },
        timeout: 8000,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Najda-Emergency-Platform/1.0'
        }
      }
    );
    const result = getAddressParts(response.data);
    await GeocodeCache.findOneAndUpdate(
      { key },
      { $set: { key, lat: roundedLat, lng: roundedLng, ...result, updated_at: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return result;
  });

  requestQueue = lookup.catch(() => {});
  inFlightLookups.set(key, lookup);
  try {
    return await lookup;
  } finally {
    inFlightLookups.delete(key);
  }
}

module.exports = { lookupAddress };
