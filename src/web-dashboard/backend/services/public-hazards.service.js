const FLOOD_EXPIRY_HOURS = 12;
const MAX_NEARBY_HAZARDS = 5;
const EARTH_RADIUS_KM = 6371;
const PRIORITY_TYPES = new Set(['electric', 'gas-leak']);
const DANGER_LEVELS = Object.freeze({
  flood: 'high',
  'building-collapse': 'critical',
  fire: 'high',
  'gas-leak': 'high',
  electric: 'high',
  'road-accident': 'high',
  'road-hazard': 'medium'
});

const GOVERNORATES = Object.freeze({
  alexandria: ['Alexandria', 'الإسكندرية'],
  aswan: ['Aswan', 'أسوان'],
  asyut: ['Asyut', 'أسيوط'],
  beheira: ['Beheira', 'البحيرة'],
  beni_suef: ['Beni Suef', 'بني سويف'],
  cairo: ['Cairo', 'القاهرة'],
  dakahlia: ['Dakahlia', 'الدقهلية'],
  damietta: ['Damietta', 'دمياط'],
  faiyum: ['Faiyum', 'الفيوم'],
  gharbia: ['Gharbia', 'الغربية'],
  giza: ['Giza', 'الجيزة'],
  ismailia: ['Ismailia', 'الإسماعيلية'],
  kafr_el_sheikh: ['Kafr El Sheikh', 'كفر الشيخ'],
  luxor: ['Luxor', 'الأقصر'],
  matrouh: ['Matrouh', 'مطروح'],
  minya: ['Minya', 'المنيا'],
  monufia: ['Monufia', 'المنوفية'],
  new_valley: ['New Valley', 'الوادي الجديد'],
  north_sinai: ['North Sinai', 'شمال سيناء'],
  port_said: ['Port Said', 'بور سعيد', 'بورسعيد'],
  qalyubia: ['Qalyubia', 'القليوبية'],
  qena: ['Qena', 'قنا'],
  red_sea: ['Red Sea', 'البحر الأحمر'],
  sharqia: ['Sharqia', 'الشرقية'],
  sohag: ['Sohag', 'سوهاج'],
  south_sinai: ['South Sinai', 'جنوب سيناء'],
  suez: ['Suez', 'السويس']
});

const normalize = (value) => String(value || '')
  .normalize('NFKC')
  .toLocaleLowerCase()
  .replace(/[أإآ]/g, 'ا')
  .replace(/[ىي]/g, 'ي')
  .replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[^a-z0-9\u0600-\u06FF]/g, '');

const distanceKm = (first, second) => {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = radians(second.lat - first.lat);
  const longitudeDelta = radians(second.lng - first.lng);
  const haversine = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) *
    Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(haversine));
};

const hasValidLocation = (location) =>
  Number.isFinite(location?.lat) && Number.isFinite(location?.lng);

const isExpiredFlood = (hazard, now) =>
  hazard.type === 'flood' &&
  new Date(hazard.created_at).getTime() <= now - FLOOD_EXPIRY_HOURS * 60 * 60 * 1000;

const getGovernorateKey = (address) => {
  const normalizedParts = String(address || '').split(/[,،]/).map(normalize);
  return Object.entries(GOVERNORATES).find(([, aliases]) =>
    normalizedParts.some((part) => aliases.some((alias) => part === normalize(alias)))
  )?.[0];
};

const matchesGovernorate = (address, governorateKey) => {
  const aliases = GOVERNORATES[governorateKey];
  if (!aliases) return false;
  const normalizedAddress = normalize(address);
  return aliases.some((alias) => normalizedAddress.includes(normalize(alias)));
};

const publicArea = (address, type) => {
  const parts = String(address || '').split(/[,،]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return '';
  if (type === 'building-collapse' && parts.length === 1) return '';

  const governorateIndex = parts.findIndex((part) =>
    Object.values(GOVERNORATES).flat().some((alias) => normalize(part) === normalize(alias))
  );
  const regionalParts = governorateIndex < 0
    ? parts
    : parts.filter((_, index) => index !== governorateIndex);

  if (type === 'building-collapse') {
    if (regionalParts.length > 0) {
      return governorateIndex === 0 ? regionalParts[0] : regionalParts[regionalParts.length - 1];
    }
    return governorateIndex >= 0 ? parts[governorateIndex] : '';
  }

  return (regionalParts.length > 0 ? regionalParts : parts).slice(-2).join(', ');
};

const confirmedTimestamp = (hazard) => {
  const timestamp = hazard.verified_at || hazard.created_at;
  const milliseconds = new Date(timestamp).getTime();
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
};

const getPublicNearbyHazards = (hazards, point, now = Date.now()) => {
  return hazards
    .filter((hazard) =>
      hazard.status === 'verified' &&
      hasValidLocation(hazard.location) &&
      !isExpiredFlood(hazard, now) &&
      confirmedTimestamp(hazard) !== null &&
      distanceKm(point, hazard.location) <= 2
    )
    .map((hazard) => ({
      id: String(hazard._id),
      type: hazard.type,
      area: publicArea(hazard.address, hazard.type),
      confirmed_at: confirmedTimestamp(hazard),
      distance_m: Math.round(distanceKm(point, hazard.location) * 1000),
      danger_level: DANGER_LEVELS[hazard.type] || 'medium',
      ...(Number.isFinite(hazard.water_depth) ? { water_depth: hazard.water_depth } : {}),
      ...(hazard.type === 'road-hazard' && ['low', 'medium', 'high', 'critical'].includes(hazard.severity)
        ? { danger_level: hazard.severity }
        : {})
    }))
    .sort((first, second) => {
      const priorityDifference =
        Number(PRIORITY_TYPES.has(second.type)) - Number(PRIORITY_TYPES.has(first.type));
      if (priorityDifference !== 0) return priorityDifference;
      if (first.distance_m !== second.distance_m) {
        return first.distance_m - second.distance_m;
      }
      return Date.parse(second.confirmed_at) - Date.parse(first.confirmed_at);
    })
    .slice(0, MAX_NEARBY_HAZARDS);
};

module.exports = {
  FLOOD_EXPIRY_HOURS,
  GOVERNORATES,
  getGovernorateKey,
  getPublicNearbyHazards,
  matchesGovernorate,
  publicArea
};
