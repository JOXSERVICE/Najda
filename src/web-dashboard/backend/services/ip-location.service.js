const geoip = require('geoip-lite');

const EGYPT_REGION_NAMES = Object.freeze({
  ALX: 'Alexandria',
  ASN: 'Aswan',
  AST: 'Asyut',
  BA: 'Red Sea',
  BH: 'Beheira',
  BNS: 'Beni Suef',
  C: 'Cairo',
  DK: 'Dakahlia',
  DT: 'Damietta',
  FYM: 'Faiyum',
  GH: 'Gharbia',
  GZ: 'Giza',
  IS: 'Ismailia',
  KB: 'Qalyubia',
  KFS: 'Kafr El Sheikh',
  LX: 'Luxor',
  MN: 'Minya',
  MNF: 'Monufia',
  MT: 'Matrouh',
  PTS: 'Port Said',
  SHG: 'Sohag',
  SHR: 'Sharqia',
  SIN: 'North Sinai',
  SUZ: 'Suez',
  WAD: 'New Valley'
});

const lookupApproximateLocation = (ipAddress, lookup = geoip.lookup) => {
  if (typeof ipAddress !== 'string' || !ipAddress.trim()) return null;

  const result = lookup(ipAddress);
  if (result?.country !== 'EG' ||
      !Array.isArray(result.ll) ||
      result.ll.length !== 2 ||
      !result.ll.every(Number.isFinite)) {
    return null;
  }

  const regionCode = typeof result.region === 'string'
    ? result.region.toUpperCase().replace(/^EG-/, '')
    : '';
  const region = EGYPT_REGION_NAMES[regionCode] ||
    (regionCode === 'JS' ? 'South Sinai' : '');
  const label = typeof result.city === 'string' && result.city.trim()
    ? result.city.trim()
    : region;
  const [lat, lng] = result.ll;
  if (!label || lat < 22 || lat > 32.2 || lng < 24.5 || lng > 36.9) return null;

  return {
    label,
    lat,
    lng
  };
};

module.exports = { lookupApproximateLocation };
