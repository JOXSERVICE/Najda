require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const mongoose = require('mongoose');
const HazardReport = require('./models/HazardReport');
const RoadReport = require('./models/RoadReport');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function assertLocalMongoUri(uri) {
  if (!uri) {
    throw new Error('Set MONGO_URI to a local MongoDB database before running this seed.');
  }

  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('MONGO_URI must be a valid local MongoDB URI.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (parsed.protocol !== 'mongodb:' || !LOCAL_HOSTS.has(hostname)) {
    throw new Error('Refusing to seed: MONGO_URI must point to localhost, 127.0.0.1, or ::1.');
  }

  if (!parsed.pathname || parsed.pathname === '/') {
    throw new Error('MONGO_URI must include a local database name.');
  }
}

const buildDemoRecords = () => {
  const now = new Date();
  return {
    hazards: [
      {
        type: 'flood',
        location: { lat: 30.0444, lng: 31.2357 },
        address: 'تجريبي — وسط القاهرة',
        landmark: 'تجريبي — ميدان التحرير',
        water_entered_home: false,
        note: 'تجريبي — تجمع مياه في شارع بوسط القاهرة.',
        status: 'verified',
        created_at: now,
        verified_at: now
      },
      {
        type: 'electric',
        location: { lat: 31.2001, lng: 29.9187 },
        address: 'تجريبي — سموحة، الإسكندرية',
        landmark: 'تجريبي — شارع تجريبي',
        water_entered_home: null,
        note: 'تجريبي — سلك كهرباء منخفض في منطقة سموحة، الإسكندرية.',
        status: 'verified',
        created_at: now,
        verified_at: now
      }
    ],
    roadReports: [
      {
        reporter_name: 'مستخدم تجريبي',
        reporter_phone: '00000000000',
        location: { type: 'Point', coordinates: [31.2357, 30.0444] },
        location_name: 'تجريبي — وسط القاهرة',
        district: 'وسط البلد',
        city: 'القاهرة',
        road_name: 'طريق تجريبي — القاهرة',
        condition: 'flooded',
        severity: 'medium',
        description: 'تجريبي — تجمع مياه افتراضي لأغراض العرض فقط.',
        status: 'verified',
        verified_at: now
      },
      {
        reporter_name: 'مستخدم تجريبي',
        reporter_phone: '00000000000',
        location: { type: 'Point', coordinates: [29.9187, 31.2001] },
        location_name: 'تجريبي — سموحة',
        district: 'سموحة',
        city: 'الإسكندرية',
        road_name: 'طريق تجريبي — الإسكندرية',
        condition: 'damaged',
        severity: 'low',
        description: 'تجريبي — تلف افتراضي بالطريق لأغراض العرض فقط.',
        status: 'verified',
        verified_at: now
      },
      {
        reporter_name: 'مستخدم تجريبي',
        reporter_phone: '00000000000',
        location: { type: 'Point', coordinates: [29.9553, 31.2156] },
        location_name: 'تجريبي — محطة الرمل',
        district: 'حي وسط',
        city: 'الإسكندرية',
        road_name: 'طريق تجريبي — محطة الرمل',
        condition: 'blocked',
        severity: 'high',
        description: 'تجريبي — إغلاق افتراضي للطريق لأغراض العرض فقط.',
        status: 'verified',
        verified_at: now
      }
    ]
  };
};

async function seedDemoData() {
  const uri = process.env.MONGO_URI;
  assertLocalMongoUri(uri);

  try {
    await mongoose.connect(uri);
    const { hazards, roadReports } = buildDemoRecords();

    for (const hazard of hazards) {
      await HazardReport.updateOne(
        { type: hazard.type, note: hazard.note },
        { $setOnInsert: hazard },
        { upsert: true }
      );
    }

    for (const report of roadReports) {
      await RoadReport.updateOne(
        { road_name: report.road_name, description: report.description },
        { $setOnInsert: report },
        { upsert: true }
      );
    }

    console.log(`Local demo seed ready: ${hazards.length} hazards and ${roadReports.length} road reports.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  seedDemoData().catch((error) => {
    console.error(`Local demo seed failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { assertLocalMongoUri, buildDemoRecords };
