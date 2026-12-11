const { lookupAddress } = require('./reverse-geocode.service');

async function addGeocodedAddress(location = {}) {
  const { lat, lng } = location;
  try {
    const result = await lookupAddress(lat, lng, { fresh: true });
    return {
      ...location,
      address: location.address || result.address || '',
      landmark: location.landmark || result.landmark || ''
    };
  } catch (error) {
    console.error('LOCATION REVERSE GEOCODE ERROR:', error.message);
    return {
      ...location,
      address: location.address || '',
      landmark: location.landmark || ''
    };
  }
}

module.exports = { addGeocodedAddress };
