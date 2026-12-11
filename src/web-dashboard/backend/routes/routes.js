const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const RoadReport = require('../models/RoadReport');
const RouteStatus = require('../models/RouteStatus');
const RoadAuthority = require('../models/RoadAuthority');
const ExternalDataSource = require('../models/ExternalDataSource');
const { lookupAddress } = require('../services/reverse-geocode.service');
const { authenticateToken, requireResponder, requireAdmin } = require('../middleware/auth');
const {
  CORROBORATION_DISTANCE_METERS,
  CORROBORATION_WINDOW_MS,
  distance: distanceMeters,
  getDistinctReporterIds,
  isActiveConfirmedRoadReport,
  isActiveUnconfirmedRoadReport,
  routeImpactForCandidates
} = require('../services/road-hazard.service');
const {
  groupRoadReportIncidents,
  publicIncidentSummary,
  reportIsOpen
} = require('../services/road-report-incident.service');
const { acquireRoadReportSubmissionLock } = require('../services/road-report-submission-lock.service');
const { notifyResolvedRoadIncident } = require('../services/citizen-web-push.service');
const staffObjectId = (req) => {
  const value = req.user?._id;
  return value && mongoose.Types.ObjectId.isValid(value) ? value : undefined;
};
const recordStaffReview = (req, report) => {
  report.reviewed_by = staffObjectId(req);
  report.reviewed_by_id = req.user?.individualId || undefined;
  report.reviewed_by_name = req.user?.name || undefined;
  report.reviewed_at = new Date();
};

const recordVerificationChange = (req, report, status, reason) => {
  const actorId = staffObjectId(req);
  const actorName = req.user?.name || req.user?.individualId || 'Authorized staff';
  report.verification_status = status;
  report.verification_history = [...(report.verification_history || []), {
    status,
    changed_at: new Date(),
    changed_by: actorId,
    changed_by_name: actorName,
    reason: reason || ''
  }];
  report.audit_log = [...(report.audit_log || []), {
    action: `VERIFICATION_${status}`,
    actor_id: actorId,
    actor_name: actorName,
    details: reason || '',
    created_at: new Date()
  }];
  recordStaffReview(req, report);
};

const PUBLIC_ROAD_REPORT_FIELDS = [
  '_id', 'location', 'location_name', 'location_source', 'readable_address', 'district', 'city', 'road_name',
  'condition', 'severity', 'description', 'affected_lanes', 'traffic_status',
  'estimated_clearance_time', 'alternative_route', 'emergency_vehicles_accessible',
  'casualties_reported', 'casualties_count', 'views', 'status', 'priority', 'createdAt',
  'updatedAt', 'verified_at', 'resolved_at', 'trust_level', 'trust_reasons',
  'verification_status', 'source', 'affected_segment', 'expected_resolution_at',
  'expires_at', 'verification_history', 'captured_at', 'server_received_at', 'evidence', 'duplicate_group_id'
].join(' ');
const INCIDENT_REPORT_FIELDS = `${PUBLIC_ROAD_REPORT_FIELDS} +submitted_account_id duplicate_group_center photos review_flags`;

const findIncidentReports = async (reportId) => {
  const selected = await RoadReport.findById(reportId).select(INCIDENT_REPORT_FIELDS);
  if (!selected) return null;
  const groupId = String(selected.duplicate_group_id || selected._id);
  const root = groupId === String(selected._id)
    ? selected
    : await RoadReport.findById(groupId).select(INCIDENT_REPORT_FIELDS);
  const center = root?.location?.coordinates ||
    selected.duplicate_group_center ||
    selected.location?.coordinates;
  const [sameGroup, nearby, nearbySelected] = await Promise.all([
    RoadReport.find({
      condition: selected.condition,
      $or: [{ duplicate_group_id: selected.duplicate_group_id || selected._id }, { _id: selected._id }]
    }).select(INCIDENT_REPORT_FIELDS),
    RoadReport.find({
      condition: selected.condition,
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: center },
          $maxDistance: 50
        }
      }
    }).select(INCIDENT_REPORT_FIELDS),
    RoadReport.find({
      condition: selected.condition,
      location: {
        $near: {
          $geometry: selected.location,
          $maxDistance: 50
        }
      }
    }).select(INCIDENT_REPORT_FIELDS)
  ]);
  const candidates = new Map([...sameGroup, ...nearby, ...nearbySelected].map((report) => [String(report._id), report]));
  const incident = groupRoadReportIncidents([...candidates.values()], Date.now(), { includeClosed: true })
    .find((group) => group.report_ids.includes(String(selected._id)));
  if (!incident) return null;
  const documents = incident.report_ids.map((id) => candidates.get(id)).filter(Boolean);
  return { selected, incident, documents };
};

const toPublicRoadReport = (report) => {
  const record = typeof report.toObject === 'function' ? report.toObject() : report;
  const publicRecord = Object.fromEntries(PUBLIC_ROAD_REPORT_FIELDS.split(' ')
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
  return {
    ...publicRecord,
    location: record.location?.coordinates?.length === 2 ? {
      type: 'Point',
      coordinates: [
        Math.round(record.location.coordinates[0] * 1000) / 1000,
        Math.round(record.location.coordinates[1] * 1000) / 1000
      ]
    } : undefined,
    confirmation_count: Array.isArray(record.confirmations) ? record.confirmations.length : 0,
    trust_reasons: Array.isArray(record.trust_reasons) ? record.trust_reasons : []
  };
};

const toPublicRoute = (route) => {
  const record = typeof route.toObject === 'function' ? route.toObject() : route;
  return {
    ...record,
    active_incidents: (record.active_incidents || [])
      .filter((incident) => incident?.location &&
        (isActiveConfirmedRoadReport(incident) || isActiveUnconfirmedRoadReport(incident)))
      .map(toPublicRoadReport)
  };
};

// ========================================
// ROAD REPORTS ENDPOINTS
// ========================================

/**
 * @route   POST /api/public/road-reports
 * @desc    Submit a new road condition report
 * @access  Public
 */
const roadReportSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many road reports submitted from this account. Please try again later.' }
});

router.post('/road-reports', roadReportSubmitLimiter, authenticateToken, async (req, res) => {
  let releaseSubmissionLock;
  try {
    const body = req.body || {};
    if (req.user?.role !== 'citizen') {
      return res.status(403).json({ success: false, message: 'A logged-in citizen account is required to submit a road report.' });
    }
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    const locationSource = body.location_source || 'gps';
    const gpsAccuracy = body.gps_accuracy_m == null ? null : Number(body.gps_accuracy_m);
    const capturedAt = body.captured_at ? new Date(body.captured_at) : null;
    const deviceHash = String(body.device_hash || req.get('x-device-id') || '').trim();

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ success: false, message: 'Valid latitude and longitude are required.' });
    }
    if (!['gps', 'map'].includes(locationSource)) {
      return res.status(400).json({ success: false, message: 'Location source must be GPS or map.' });
    }
    if (locationSource === 'gps' &&
        (!Number.isFinite(gpsAccuracy) || gpsAccuracy <= 0)) {
      return res.status(400).json({
        success: false,
        message: 'A valid GPS accuracy value is required.',
        code: 'GPS_ACCURACY_INVALID'
      });
    }
    if (locationSource === 'gps' &&
        (!capturedAt || Number.isNaN(capturedAt.getTime()) ||
        Math.abs(Date.now() - capturedAt.getTime()) > 10 * 60 * 1000)) {
      return res.status(400).json({
        success: false,
        message: 'The device location timestamp is missing or expired.',
        code: 'GPS_TIMESTAMP'
      });
    }
    if (!body.district || !body.road_name || !body.condition || !body.description) {
      return res.status(400).json({
        success: false,
        message: 'Governorate, road name, condition, and description are required.'
      });
    }
    if (body.photo && typeof body.photo === 'string') {
      const match = body.photo.match(/^data:(image\/(?:jpeg|png|webp));base64,/i);
      if (!match) {
        return res.status(400).json({ success: false, message: 'Only JPEG, PNG, or WebP live-camera photos are allowed.' });
      }
      const encoded = body.photo.split(',')[1] || '';
      const photoSizeBytes = Buffer.byteLength(encoded, 'base64');
      if (photoSizeBytes > 5 * 1024 * 1024) {
        return res.status(400).json({ success: false, message: 'The photo is too large. Maximum size is 5 MB.' });
      }
    }

    const allowedGovernors = new Set([
      'Alexandria','Aswan','Asyut','Beheira','Beni Suef','Cairo','Dakahlia','Damietta','Faiyum','Gharbia','Giza','Ismailia','Kafr El Sheikh','Luxor','Matrouh','Minya','Monufia','New Valley','North Sinai','Port Said','Qalyubia','Qena','Red Sea','Sharqia','Sohag','South Sinai','Suez'
    ]);
    if (!allowedGovernors.has(body.district)) {
      return res.status(400).json({ success: false, message: 'Please select an Egyptian governorate.' });
    }

    let address = body.readable_address || {};
    if (!address.display) {
      try {
        const geocoded = await lookupAddress(latitude, longitude, {
          fresh: true,
          language: body.language === 'en' ? 'en' : 'ar'
        });
        address = {
          governorate: geocoded.address_parts?.state || geocoded.address_parts?.state_district || body.district,
          area: geocoded.address_parts?.village || geocoded.address_parts?.hamlet ||
            geocoded.address_parts?.suburb || geocoded.address_parts?.town ||
            geocoded.address_parts?.city || geocoded.address_parts?.municipality || '',
          street: geocoded.address_parts?.road || geocoded.address_parts?.pedestrian ||
            geocoded.address_parts?.residential || '',
          landmark: geocoded.landmark || '',
          display: geocoded.address || geocoded.display_name || ''
        };
      } catch (error) {
        console.warn('Reverse geocoding failed while submitting road report:', error.message);
      }
    }
    if (!address.display || !address.governorate) {
      return res.status(400).json({
        success: false,
        message: 'A readable Egyptian address could not be confirmed.',
        code: 'ADDRESS_UNAVAILABLE'
      });
    }

    const normalizedDevice = deviceHash
      ? crypto.createHash('sha256').update(deviceHash).digest('hex')
      : crypto.createHash('sha256').update(`${req.ip}|${req.get('user-agent') || ''}`).digest('hex');
    const accountId = String(req.user?.citizenId || req.user?.individualId || req.user?.id || req.user?._id || '');
    if (!accountId) {
      return res.status(401).json({ success: false, message: 'A verified citizen account is required.' });
    }
    releaseSubmissionLock = await acquireRoadReportSubmissionLock(
      mongoose.connection.collection('road_report_submission_locks')
    );
    const now = new Date();
    const reportExpiresAt = new Date(now.getTime() + CORROBORATION_WINDOW_MS);
    const locationQuery = {
      $near: {
        $geometry: { type: 'Point', coordinates: [longitude, latitude] },
        $maxDistance: 101
      }
    };
    const nearbyReports = await RoadReport.find({
      condition: body.condition,
      status: { $in: ['pending', 'verified', 'in_progress'] },
      resolved_at: { $exists: false },
      $or: [{ expires_at: { $exists: false } }, { expires_at: { $gt: now } }],
      location: locationQuery
    }).select('+submitted_account_id duplicate_group_id duplicate_group_center location createdAt expires_at verified_at status verification_status').limit(500);
    const rootIds = [...new Set(nearbyReports
      .map((report) => String(report.duplicate_group_id || report._id))
      .filter((id) => !nearbyReports.some((report) => String(report._id) === id)))];
    const roots = rootIds.length
      ? await RoadReport.find({ _id: { $in: rootIds } }).select('location duplicate_group_center').lean()
      : [];
    const rootsById = new Map(roots.map((root) => [String(root._id), root]));
    const candidateIncidents = new Map();
    for (const report of nearbyReports) {
      if (!reportIsOpen(report, now.getTime())) continue;
      const groupId = String(report.duplicate_group_id || report._id);
      const center = report.duplicate_group_center ||
        rootsById.get(groupId)?.location?.coordinates ||
        report.location?.coordinates;
      if (!center ||
          distanceMeters(center, [longitude, latitude]) > 50 ||
          distanceMeters(report.location.coordinates, center) > 50) continue;
      if (!candidateIncidents.has(groupId)) candidateIncidents.set(groupId, { groupId, center, reports: [] });
      candidateIncidents.get(groupId).reports.push(report);
    }
    const matchingIncident = [...candidateIncidents.values()].sort((left, right) =>
      distanceMeters(left.center, [longitude, latitude]) - distanceMeters(right.center, [longitude, latitude])
    )[0];
    const matchingReports = matchingIncident?.reports || [];
    const existingAccountReport = matchingReports.find((report) => String(report.submitted_account_id || '') === accountId);
    if (existingAccountReport) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_SUBMISSION',
        message: 'انت بلّغت عن المشكلة دي قبل كده',
        report_id: existingAccountReport._id
      });
    }
    const incidentReporterIds = new Set(matchingReports
      .map((report) => String(report.submitted_account_id || ''))
      .filter(Boolean));
    const incidentReporterCount = incidentReporterIds.size + 1;
    const corroborated = getDistinctReporterIds([
      ...matchingReports,
      {
        submitted_account_id: accountId,
        status: 'pending',
        verification_status: 'UNVERIFIED',
        createdAt: now,
        expires_at: reportExpiresAt
      }
    ], now.getTime()).size >= 2;
    const duplicateOf = matchingIncident?.groupId || null;
    const duplicateCenter = matchingIncident?.center || [longitude, latitude];

    const reporterPosition = body.reporter_position;
    let reporterDistance = null;
    const reviewFlags = [];
    if (reporterPosition &&
        Number.isFinite(Number(reporterPosition.latitude)) &&
        Number.isFinite(Number(reporterPosition.longitude)) &&
        Number(reporterPosition.latitude) >= -90 && Number(reporterPosition.latitude) <= 90 &&
        Number(reporterPosition.longitude) >= -180 && Number(reporterPosition.longitude) <= 180) {
      reporterDistance = Math.round(distanceMeters(
        [longitude, latitude],
        [Number(reporterPosition.longitude), Number(reporterPosition.latitude)]
      ));
      const reporterAccuracy = Number(reporterPosition.accuracy);
      const farThreshold = Math.max(100, Number.isFinite(reporterAccuracy) && reporterAccuracy > 0
        ? Math.min(1000, reporterAccuracy * 2)
        : 100);
      if (reporterDistance > farThreshold) reviewFlags.push('REPORTER_FAR_FROM_REPORTED_SPOT');
    }

    const trustReasons = [];
    if (locationSource === 'gps') {
      if (gpsAccuracy <= 30) trustReasons.push('GPS accuracy is within 30 metres');
      else trustReasons.push('GPS accuracy needs review');
    } else {
      trustReasons.push('Location was selected manually on the map and is not GPS-verified');
    }
    if (body.photo) trustReasons.push('A live-camera photo was supplied; authenticity still requires review');
    else trustReasons.push('No live-camera photo was supplied');
    if (corroborated) trustReasons.push('Two distinct citizen accounts reported this hazard within 50 metres and two hours; staff confirmation is still required');
    else trustReasons.push('Single reports remain pending and are visible to staff only');
    if (reviewFlags.includes('REPORTER_FAR_FROM_REPORTED_SPOT')) {
      trustReasons.push(`Reporter was approximately ${reporterDistance} metres from the reported spot`);
    }

    const roadReport = new RoadReport({
      reporter_name: body.reporter_name || undefined,
      reporter_phone: body.reporter_phone || undefined,
      reporter_email: body.reporter_email || undefined,
      location: {
        type: 'Point',
        coordinates: [longitude, latitude]
      },
      location_name: address.area || address.street || body.location_name || 'Egypt',
      location_source: locationSource,
      readable_address: address,
      district: body.district,
      city: address.area || body.city || '',
      road_name: body.road_name,
      condition: body.condition,
      severity: ['low','medium','high','critical'].includes(body.severity) ? body.severity : 'medium',
      description: body.description,
      affected_lanes: body.affected_lanes || 'all',
      traffic_status: body.traffic_status || 'completely_blocked',
      estimated_clearance_time: body.estimated_clearance_time,
      alternative_route: body.alternative_route,
      emergency_vehicles_accessible: body.emergency_vehicles_accessible || false,
      casualties_reported: body.casualties_reported || false,
      casualties_count: body.casualties_count || 0,
      gps_accuracy_m: locationSource === 'gps' ? gpsAccuracy : undefined,
      captured_at: locationSource === 'gps' ? capturedAt : undefined,
      evidence: {
        live_camera: Boolean(body.photo),
        gps_verified: locationSource === 'gps' && gpsAccuracy <= 100
      },
      trust_level: locationSource === 'gps' && gpsAccuracy <= 30 && body.photo ? 'medium' : 'low',
      trust_reasons: trustReasons,
      review_flags: reviewFlags,
      reporter_distance_m: reporterDistance ?? undefined,
      duplicate_group_id: duplicateOf,
      duplicate_group_center: duplicateCenter,
      submitted_device_hash: normalizedDevice,
      submitted_account_id: accountId || undefined,
      photos: body.photo ? [{
        url: body.photo,
        mime_type: body.photo.match(/^data:(image\/[^;]+);/i)?.[1] || 'image/jpeg',
        size_bytes: Buffer.byteLength(body.photo.split(',')[1] || '', 'base64'),
        captured_at: capturedAt,
        camera_capture: true
      }] : [],
      ip_address: req.ip,
      user_agent: req.get('user-agent'),
      priority: body.severity === 'critical' ? 'urgent' : body.severity === 'high' ? 'high' : 'medium',
      status: 'pending',
      verification_status: corroborated ? 'CORROBORATED' : 'UNVERIFIED',
      verification_history: [{
        status: corroborated ? 'CORROBORATED' : 'UNVERIFIED',
        changed_at: now,
        changed_by_name: 'System',
        reason: corroborated
          ? 'Independent citizen reports matched within 50 metres and two hours; staff confirmation is still required'
          : 'Community report submitted; visible to staff only'
      }],
      source: {
        name: 'Najda community report',
        type: 'COMMUNITY',
        retrieved_at: new Date(),
        freshness: 'CURRENT'
      },
      affected_segment: {
        road_name: body.road_name,
        direction: body.direction || '',
        affected_section: body.affected_section || '',
        affected_extent: ['partial', 'complete'].includes(body.affected_extent) ? body.affected_extent : 'unknown'
      },
      expires_at: reportExpiresAt,
      audit_log: [{
        action: 'ROAD_REPORT_SUBMITTED',
        actor_name: req.user?.name || 'Registered citizen',
        details: `Report submitted as community unverified incident`,
        created_at: new Date()
      }]
    });

    await roadReport.save();
    if (!duplicateOf) {
      roadReport.duplicate_group_id = roadReport._id;
      roadReport.duplicate_group_center = [longitude, latitude];
      await roadReport.save();
    }
    if (corroborated) {
      await RoadReport.updateMany({
        _id: { $in: matchingReports.map((report) => report._id) },
        status: 'pending',
        verification_status: { $in: ['UNVERIFIED', 'CORROBORATED'] }
      }, {
        $set: { verification_status: 'CORROBORATED' },
        $addToSet: {
          trust_reasons: 'Two distinct citizen accounts reported this hazard within 50 metres and two hours; staff confirmation is still required'
        },
        $push: {
          verification_history: {
            status: 'CORROBORATED',
            changed_at: now,
            changed_by_name: 'System',
            reason: 'Independent citizen reports matched within 50 metres and two hours; staff confirmation is still required'
          }
        }
      });
    }

    res.status(201).json({
      success: true,
      message: duplicateOf
        ? `اتضاف بلاغك، وبقوا ${incidentReporterCount} أشخاص`
        : 'Report submitted as Pending and visible to staff only.',
      data: toPublicRoadReport(roadReport),
      incident_reporter_count: incidentReporterCount,
      trust_level: roadReport.trust_level,
      trust_reasons: roadReport.trust_reasons,
      report_id: roadReport._id
    });

  } catch (error) {
    console.error('Error creating road report:', error);
    const statusCode = error.code === 'ROAD_REPORT_SUBMISSION_LOCK_TIMEOUT' ? 503 : 500;
    res.status(statusCode).json({
      success: false,
      message: statusCode === 503
        ? 'تعذر تسجيل البلاغ الآن. حاول مرة أخرى.'
        : 'Failed to submit road report'
    });
  } finally {
    if (releaseSubmissionLock) {
      try {
        await releaseSubmissionLock();
      } catch (error) {
        console.error('Failed to release road report submission lock:', error);
      }
    }
  }
});

/**
 * @route   GET /api/public/road-reports
 * @desc    Get all road reports with filters
 * @access  Public
 */
router.get('/road-reports', async (req, res) => {
  try {
    const { 
      district, 
      condition, 
      severity, 
      status,
      limit = 100,
      latitude,
      longitude,
      radius = 10000 // 10km default
    } = req.query;

    let query = {
      status: { $in: ['pending', 'verified', 'in_progress'] },
      resolved_at: { $exists: false },
      $or: [{ expires_at: { $exists: false } }, { expires_at: { $gt: new Date() } }]
    };

    if (status) {
      query.status = { $in: status.split(',') };
    }
    const now = Date.now();
    const maxResults = Number.isFinite(parseInt(limit, 10)) ? Math.min(2000, Math.max(1, parseInt(limit, 10))) : 100;
    if (latitude && longitude) {
      query.location = {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [Number(longitude), Number(latitude)]
          },
          $maxDistance: Number.isFinite(Number(radius)) ? Number(radius) : 10000
        }
      };
    }
    let incidentGroups = await RoadReport.find(query)
      .select(INCIDENT_REPORT_FIELDS)
      .limit(2000);
    incidentGroups = groupRoadReportIncidents(incidentGroups, now)
      .filter((incident) => incident.is_confirmed || incident.verification_status === 'CORROBORATED')
      .filter((incident) => !district || incident.district === district)
      .filter((incident) => !condition || incident.condition === condition)
      .filter((incident) => !severity || incident.severity === severity)
      .filter((incident) => !status || status.split(',').includes(incident.status))
      .slice(0, maxResults);
    const roadReports = incidentGroups.map(publicIncidentSummary);
    const stats = {
      total: roadReports.length,
      by_severity: {
        critical: roadReports.filter((report) => report.severity === 'critical').length,
        high: roadReports.filter((report) => report.severity === 'high').length,
        medium: roadReports.filter((report) => report.severity === 'medium').length,
        low: roadReports.filter((report) => report.severity === 'low').length
      },
      by_condition: {
        blocked: roadReports.filter((report) => report.condition === 'blocked').length,
        flooded: roadReports.filter((report) => report.condition === 'flooded').length,
        damaged: roadReports.filter((report) => report.condition === 'damaged').length,
        landslide: roadReports.filter((report) => report.condition === 'landslide').length,
        hazardous: roadReports.filter((report) => report.condition === 'hazardous').length
      }
    };

    res.json({
      success: true,
      count: roadReports.length,
      data: roadReports,
      stats
    });

  } catch (error) {
    console.error('Error fetching road reports:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch road reports',
      error: error.message
    });
  }
});

router.get('/road-reports/:id/incident', async (req, res) => {
  try {
    const result = await findIncidentReports(req.params.id);
    if (!result) {
      return res.status(404).json({ success: false, message: 'Road incident not found.' });
    }
    return res.json({ success: true, data: publicIncidentSummary(result.incident) });
  } catch (error) {
    console.error('Failed to load public road incident details:', error);
    return res.status(500).json({ success: false, message: 'Failed to load road incident.' });
  }
});

/**
 * @route   GET /api/public/road-reports/:id
 * @desc    Get single road report by ID
 * @access  Public
 */
router.get('/road-reports/:id', async (req, res) => {
  try {
    const roadReport = await RoadReport.findById(req.params.id).select(PUBLIC_ROAD_REPORT_FIELDS);

    if (!roadReport) {
      return res.status(404).json({
        success: false,
        message: 'Road report not found'
      });
    }
    if (!isActiveConfirmedRoadReport(roadReport) && !isActiveUnconfirmedRoadReport(roadReport)) {
      return res.status(404).json({ success: false, message: 'Road report not publicly available.' });
    }

    // Increment views
    roadReport.views += 1;
    await roadReport.save();

    res.json({
      success: true,
      data: toPublicRoadReport(roadReport)
    });

  } catch (error) {
    console.error('Error fetching road report:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch road report',
      error: error.message
    });
  }
});

/**
 * @route   GET /api/public/road-reports/district/:district
 * @desc    Get road reports by district
 * @access  Public
 */
router.get('/road-reports/district/:district', async (req, res) => {
  try {
    const roadReports = await RoadReport.find({
      district: req.params.district,
      status: { $in: ['pending','verified','in_progress'] },
      verification_status: { $in: ['CORROBORATED','OFFICIALLY_VERIFIED'] },
      resolved_at: { $exists: false },
      $or: [
        { expires_at: { $exists: false } },
        { expires_at: { $gt: new Date() } }
      ]
    })
      .select(PUBLIC_ROAD_REPORT_FIELDS);

    const activeReports = roadReports.filter((report) =>
      isActiveConfirmedRoadReport(report) || isActiveUnconfirmedRoadReport(report)
    );
    res.json({
      success: true,
      count: activeReports.length,
      district: req.params.district,
      data: activeReports.map(toPublicRoadReport)
    });

  } catch (error) {
    console.error('Error fetching district road reports:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch district road reports',
      error: error.message
    });
  }
});

// A nearby signed-in citizen may corroborate a recent unconfirmed report.
router.post('/road-reports/:id/confirm', authenticateToken, async (req, res) => {
  try {
    if (req.user?.role !== 'citizen') {
      return res.status(403).json({ success: false, message: 'A logged-in citizen account is required to corroborate a road report.' });
    }
    const accountId = String(req.user?.citizenId || req.user?.individualId || req.user?.id || req.user?._id || '');
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    if (!accountId || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ success: false, message: 'A signed-in account and valid current location are required.' });
    }
    const report = await RoadReport.findById(req.params.id).select('+submitted_account_id +confirmations');
    if (!report) return res.status(404).json({ success: false, message: 'Report not found.' });
    const now = new Date();
    if (report.status !== 'pending' ||
        !['UNVERIFIED', 'CORROBORATED'].includes(report.verification_status) ||
        report.resolved_at ||
        new Date(report.expires_at || 0).getTime() <= now.getTime() ||
        new Date(report.createdAt).getTime() < now.getTime() - CORROBORATION_WINDOW_MS) {
      return res.status(409).json({ success: false, message: 'This report is no longer eligible for corroboration.' });
    }
    const distanceFromReport = distanceMeters(
      report.location.coordinates,
      [longitude, latitude]
    );
    if (distanceFromReport > CORROBORATION_DISTANCE_METERS) {
      return res.status(400).json({ success: false, message: 'You must be within 100 metres of the reported spot to corroborate it.' });
    }
    if (report.submitted_account_id === accountId) {
      return res.status(403).json({ success: false, message: 'The submitting citizen cannot confirm their own report.' });
    }
    const already = report.confirmations.some((item) => item.account_id === accountId);
    if (already) return res.status(409).json({ success: false, message: 'This account already corroborated this report.' });

    report.confirmations.push({
      account_id: accountId,
      confirmed_at: now
    });
    const reporters = new Set([
      String(report.submitted_account_id || ''),
      ...report.confirmations.map((item) => String(item.account_id || ''))
    ].filter(Boolean));
    if (reporters.size >= 2) report.verification_status = 'CORROBORATED';
    report.trust_reasons = [...new Set([...(report.trust_reasons || []),
      'Two distinct citizen accounts reported this hazard within 100 metres; staff confirmation is still required'
    ])];
    await report.save();
    res.json({
      success: true,
      confirmation_count: report.confirmations.length,
      verification_status: report.verification_status,
      warning_only: report.verification_status === 'CORROBORATED'
    });
  } catch (error) {
    console.error('Failed to corroborate road report:', error);
    res.status(500).json({ success: false, message: 'Failed to confirm report.' });
  }
});

// Authorized staff queue
router.get('/staff/road-reports', authenticateToken, requireResponder, async (req, res) => {
  try {
    const { status = 'pending', district, condition } = req.query;
    const reports = await RoadReport.find()
      .select(INCIDENT_REPORT_FIELDS)
      .sort({ createdAt: -1 })
      .limit(5000);
    const incidents = groupRoadReportIncidents(reports, Date.now(), { includeClosed: true })
      .sort((left, right) => new Date(right.last_reported_at || 0).getTime() - new Date(left.last_reported_at || 0).getTime())
      .filter((incident) => status === 'all' || String(status).split(',').includes(incident.status))
      .filter((incident) => !district || incident.district === district)
      .filter((incident) => !condition || incident.condition === condition)
      .slice(0, 500)
      .map((incident) => ({
        ...publicIncidentSummary(incident),
        report_count: incident.report_count,
        report_ids: incident.report_ids,
        report_details: incident.report_details,
        trust_level: incident.trust_level,
        trust_reasons: incident.trust_reasons,
        review_flags: incident.review_flags,
        photos: incident.photos
      }));
    res.json({
      success: true,
      count: incidents.length,
      data: incidents
    });
  } catch (error) {
    console.error('Failed to load staff road report incidents:', error);
    res.status(500).json({ success: false, message: 'Failed to load staff reports.' });
  }
});

const updateIncidentReports = async (id, mutate, { includeReporters = false } = {}) => {
  const result = await findIncidentReports(id);
  if (!result) return null;
  const newlyResolved = result.documents.some((report) => report.status !== 'resolved');
  await Promise.all(result.documents.map(async (report) => {
    await mutate(report);
    await report.save();
  }));
  if (includeReporters) {
    return {
      incident: result.incident,
      newlyResolved,
      reporterIds: [...new Set(result.documents
        .map((report) => String(report.submitted_account_id || ''))
        .filter(Boolean))]
    };
  }
  return result.incident;
};

const sendIncidentResolvedNotifications = async ({ incident, reporterIds }) => {
  try {
    return {
      delivery: await notifyResolvedRoadIncident({
        reporterIds,
        incidentId: incident.incident_id
      })
    };
  } catch (error) {
    console.error('Road incident resolved but notification delivery failed:', error);
    return {
      warning: 'The incident was resolved, but some notifications could not be saved or sent.'
    };
  }
};

router.patch('/staff/road-reports/:id/verify', authenticateToken, requireResponder, async (req, res) => {
  try {
    if (!String(req.body.reason || '').trim()) {
      return res.status(400).json({ success: false, message: 'A verification reason is required.' });
    }
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const incident = await updateIncidentReports(req.params.id, (report) => {
      report.status = 'verified';
      report.expires_at = expiresAt;
      report.source = {
        ...(report.source?.toObject ? report.source.toObject() : report.source),
        name: req.user?.name ? `Najda administrator verification by ${req.user.name}` : 'Najda administrator verification',
        type: 'ADMINISTRATOR',
        retrieved_at: new Date(),
        freshness: 'CURRENT'
      };
      report.verified_by = staffObjectId(req);
      report.verified_at = new Date();
      recordVerificationChange(req, report, 'OFFICIALLY_VERIFIED', String(req.body.reason).trim());
    });
    if (!incident) return res.status(404).json({ success: false, message: 'Report not found.' });
    res.json({ success: true, data: publicIncidentSummary({ ...incident, is_confirmed: true, verification_status: 'OFFICIALLY_VERIFIED', status: 'verified' }) });
  } catch (error) {
    console.error('Failed to verify road report incident:', error);
    res.status(500).json({ success: false, message: 'Failed to verify report.' });
  }
});

router.patch('/staff/road-reports/:id/reject', authenticateToken, requireResponder, async (req, res) => {
  try {
    if (!String(req.body.reason || '').trim()) {
      return res.status(400).json({ success: false, message: 'A rejection reason is required.' });
    }
    const incident = await updateIncidentReports(req.params.id, (report) => {
      report.status = 'rejected';
      report.rejected_by = staffObjectId(req);
      report.rejected_at = new Date();
      report.rejected_reason = String(req.body.reason).trim();
      recordVerificationChange(req, report, 'REJECTED', String(req.body.reason).trim());
    });
    if (!incident) return res.status(404).json({ success: false, message: 'Report not found.' });
    res.json({ success: true, data: { incident_id: incident.incident_id, status: 'rejected' } });
  } catch (error) {
    console.error('Failed to reject road report incident:', error);
    res.status(500).json({ success: false, message: 'Failed to reject report.' });
  }
});

router.patch('/staff/road-reports/:id/resolve', authenticateToken, requireResponder, async (req, res) => {
  try {
    if (!String(req.body.notes || '').trim()) {
      return res.status(400).json({ success: false, message: 'Resolution confirmation notes are required.' });
    }
    const result = await updateIncidentReports(req.params.id, (report) => {
      report.status = 'resolved';
      report.resolved_at = new Date();
      report.resolution_notes = String(req.body.notes).trim();
      recordVerificationChange(req, report, 'RESOLVED', String(req.body.notes).trim());
    }, { includeReporters: true });
    if (!result) return res.status(404).json({ success: false, message: 'Report not found.' });
    const notificationResult = result.newlyResolved
      ? await sendIncidentResolvedNotifications(result)
      : null;

    res.json({
      success: true,
      data: { incident_id: result.incident.incident_id, status: 'resolved' },
      ...(notificationResult?.delivery ? { notifications: notificationResult.delivery } : {}),
      ...(notificationResult?.warning ? { notification_warning: notificationResult.warning } : {})
    });
  } catch (error) {
    console.error('Failed to resolve road report incident:', error);
    res.status(500).json({ success: false, message: 'Failed to resolve report.' });
  }
});

router.patch('/staff/road-reports/:id/merge', authenticateToken, requireResponder, async (req, res) => {
  try {
    const target = await RoadReport.findById(req.params.id);
    const sourceId = req.body.source_report_id;
    if (!target || !sourceId) return res.status(400).json({ success: false, message: 'Target and source reports are required.' });
    const source = await RoadReport.findById(sourceId);
    if (!source) return res.status(404).json({ success: false, message: 'Source report not found.' });
    source.status = 'resolved';
    source.resolution_notes = `Merged into report ${target._id}`;
    source.resolved_at = new Date();
    source.verification_status = 'RESOLVED';
    source.verification_history = [...(source.verification_history || [])];
    recordVerificationChange(req, source, 'RESOLVED', `Merged into report ${target._id}`);
    source.duplicate_group_id = target._id;
    await source.save();
    target.duplicate_group_id = target._id;
    await target.save();
    res.json({ success: true, message: 'Reports merged.', data: toPublicRoadReport(target) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to merge reports.' });
  }
});

// ========================================
// ROUTE STATUS ENDPOINTS
// ========================================

router.post('/route-impact', async (req, res) => {
  try {
    const candidates = Array.isArray(req.body.routes) ? req.body.routes : [req.body.route];
    if (candidates.length === 0 || candidates.length > 10 || candidates.some((route) =>
      !Array.isArray(route) || route.length < 2 || route.length > 10000 ||
      route.some((point) => !Array.isArray(point) || point.length !== 2 ||
        !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
        point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90)
    )) {
      return res.status(400).json({ success: false, message: 'Valid route geometries are required.' });
    }
    const now = new Date();
    const reportDocuments = await RoadReport.find({
      status: { $in: ['pending', 'verified', 'in_progress'] },
      resolved_at: { $exists: false },
      $or: [{ expires_at: { $exists: false } }, { expires_at: { $gt: now } }]
    }).select(INCIDENT_REPORT_FIELDS).lean();
    const incidents = groupRoadReportIncidents(reportDocuments, now.getTime())
      .filter((incident) => incident.is_confirmed || incident.verification_status === 'CORROBORATED')
      .map((incident) => ({
        _id: incident.incident_id,
        location: { type: 'Point', coordinates: incident.center },
        location_name: incident.location_name,
        readable_address: incident.readable_address,
        district: incident.district,
        road_name: incident.road_name,
        condition: incident.condition,
        severity: incident.severity,
        description: incident.description,
        status: incident.status,
        verification_status: incident.verification_status,
        reporter_count: incident.reporter_count,
        citizen_message_ar: `بلّغ ${incident.reporter_count} أشخاص عن مشكلة هنا`,
        citizen_status_ar: incident.is_confirmed ? 'مؤكد من الإدارة' : 'غير مؤكد',
        report_count: incident.report_count,
        source: incident.source,
        affected_segment: incident.affected_segment,
        createdAt: incident.is_confirmed ? incident.first_reported_at : incident.last_reported_at,
        updatedAt: incident.last_reported_at,
        expires_at: incident.expires_at,
        duplicate_group_id: incident.incident_id
      }));
    const analysis = routeImpactForCandidates(candidates, incidents, now.getTime());
    const selectedRoute = analysis.routes.find((route) =>
      route.route_index === analysis.selected_route_index
    );
    res.json({
      success: true,
      count: selectedRoute?.confirmed_hazards.length || 0,
      data: selectedRoute?.confirmed_hazards || [],
      ...analysis,
      disclaimer: 'Only staff-confirmed, unexpired road reports within 30 metres affect a route.'
    });
  } catch (error) {
    console.error('Failed to assess route impact:', error);
    res.status(500).json({ success: false, message: 'Failed to assess route impact.' });
  }
});

/**
 * @route   GET /api/public/route-status
 * @desc    Get status of all major routes
 * @access  Public
 */
router.get('/route-status', async (req, res) => {
  try {
    const { 
      district, 
      status, 
      route_type,
      severity,
      limit = 50 
    } = req.query;

    let query = { is_active: true };

    if (district) {
      query.districts = district;
    }
    if (status) {
      query.status = status;
    }
    if (route_type) {
      query.route_type = route_type;
    }
    if (severity) {
      query.severity = severity;
    }

    const routes = await RouteStatus.find(query)
      .populate('active_incidents', PUBLIC_ROAD_REPORT_FIELDS)
      .sort({ severity: -1, status: -1 })
      .limit(parseInt(limit));

    // Calculate statistics
    const stats = {
      total: routes.length,
      open: routes.filter(r => r.status === 'open').length,
      blocked: routes.filter(r => r.status === 'blocked').length,
      partially_blocked: routes.filter(r => r.status === 'partially_blocked').length,
      hazardous: routes.filter(r => r.status === 'hazardous').length,
      closed: routes.filter(r => r.status === 'closed').length
    };

    console.log(`🛣️ Retrieved ${routes.length} route statuses`);

    res.json({
      success: true,
      count: routes.length,
      data: routes.map(toPublicRoute),
      stats
    });
  } catch (error) {
    console.error('Error fetching route status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch route status',
      error: error.message
    });
  }
});

    // Explicit review-state transitions for transparent verification
    router.patch('/staff/road-reports/:id/status', authenticateToken, requireResponder, async (req, res) => {
      try {
        const allowed = ['UNDER_REVIEW', 'OFFICIALLY_VERIFIED', 'RESOLVED', 'REJECTED', 'EXPIRED'];
        const status = String(req.body.status || '').toUpperCase();
        const reason = String(req.body.reason || '').trim();
        if (!allowed.includes(status)) return res.status(400).json({ success: false, message: 'Invalid verification status.' });
        if (!reason) return res.status(400).json({ success: false, message: 'A reason is required for every verification update.' });
        const result = await updateIncidentReports(req.params.id, (report) => {
          recordVerificationChange(req, report, status, reason);
          if (status === 'UNDER_REVIEW') report.status = 'pending';
          if (status === 'OFFICIALLY_VERIFIED') {
            report.status = 'verified';
            report.expires_at = new Date(Date.now() + 12 * 60 * 60 * 1000);
          }
          if (status === 'RESOLVED') {
            report.status = 'resolved';
            report.resolved_at = new Date();
          }
          if (status === 'REJECTED') report.status = 'rejected';
          if (status === 'EXPIRED') {
            report.status = 'resolved';
            report.expires_at = new Date();
          }
        }, { includeReporters: status === 'RESOLVED' });
        if (!result) return res.status(404).json({ success: false, message: 'Report not found.' });
        const incident = status === 'RESOLVED' ? result.incident : result;
        const notificationResult = status === 'RESOLVED' && result.newlyResolved
          ? await sendIncidentResolvedNotifications(result)
          : null;
        res.json({
          success: true,
          data: { incident_id: incident.incident_id, verification_status: status },
          ...(notificationResult ? { notifications: notificationResult.delivery } : {}),
          ...(notificationResult?.warning ? { notification_warning: notificationResult.warning } : {})
        });
      } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update verification status.' });
      }
    });

    router.patch('/staff/road-reports/:id/renew', authenticateToken, requireResponder, async (req, res) => {
      try {
        const reason = String(req.body.reason || '').trim();
        if (!reason) return res.status(400).json({ success: false, message: 'A renewal reason is required.' });
        const existing = await findIncidentReports(req.params.id);
        if (!existing) return res.status(404).json({ success: false, message: 'Report not found.' });
        if (!existing.incident.is_confirmed) {
          return res.status(409).json({ success: false, message: 'Only active staff-confirmed reports can be renewed.' });
        }
        const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
        await updateIncidentReports(req.params.id, (report) => {
          report.expires_at = expiresAt;
          recordVerificationChange(req, report, 'OFFICIALLY_VERIFIED', `Renewed: ${reason}`);
        });
        res.json({ success: true, data: { incident_id: existing.incident.incident_id, expires_at: expiresAt } });
      } catch (error) {
        console.error('Failed to renew confirmed road report:', error);
        res.status(500).json({ success: false, message: 'Failed to renew report.' });
      }
    });

    router.patch('/staff/road-reports/:id/affected-segment', authenticateToken, requireResponder, async (req, res) => {
      try {
        const coordinates = req.body?.coordinates;
        if (!Array.isArray(coordinates) || coordinates.length < 2 ||
            coordinates.some((point) => !Array.isArray(point) || point.length !== 2 ||
              !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
              point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90)) {
          return res.status(400).json({ success: false, message: 'Affected segment needs at least two valid [longitude, latitude] points.' });
        }
        const incident = await updateIncidentReports(req.params.id, (report) => {
          report.affected_segment = {
            ...(report.affected_segment?.toObject ? report.affected_segment.toObject() : report.affected_segment),
            coordinates
          };
          recordVerificationChange(req, report, report.verification_status, 'Staff updated the affected road segment.');
        });
        if (!incident) return res.status(404).json({ success: false, message: 'Report not found.' });
        res.json({ success: true, data: { incident_id: incident.incident_id, affected_segment: { coordinates } } });
      } catch (error) {
        console.error('Failed to save affected road segment:', error);
        res.status(500).json({ success: false, message: 'Failed to save affected road segment.' });
      }
    });

    // Verified road authorities
    router.post('/road-authorities/register', authenticateToken, async (req, res) => {
      try {
        const { name, organization_type, registration_number, website, contact_email } = req.body || {};
        if (!name || !organization_type) {
          return res.status(400).json({ success: false, message: 'Organization name and type are required.' });
        }
        const authority = await RoadAuthority.create({
          name,
          organization_type,
          registration_number,
          website,
          contact_email,
          registered_by: staffObjectId(req) || req.user._id || req.user.id,
          audit_log: [{
            action: 'AUTHORITY_REGISTERED',
            actor_id: staffObjectId(req) || req.user._id || req.user.id,
            details: 'Organization registration submitted for administrator review',
            created_at: new Date()
          }]
        });
        res.status(201).json({
          success: true,
          data: {
            id: authority._id,
            name: authority.name,
            verification_status: authority.verification_status,
            organization_type: authority.organization_type
          }
        });
      } catch (error) {
        res.status(400).json({ success: false, message: 'Failed to register road authority.' });
      }
    });

    router.get('/staff/road-authorities', authenticateToken, requireResponder, async (req, res) => {
      try {
        const authorities = await RoadAuthority.find({}).sort({ createdAt: -1 }).limit(500);
        res.json({ success: true, count: authorities.length, data: authorities });
      } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to load road authorities.' });
      }
    });

    router.patch('/staff/road-authorities/:id/verification', authenticateToken, requireAdmin, async (req, res) => {
      try {
        const status = String(req.body.status || '').toUpperCase();
        const reason = String(req.body.reason || '').trim();
        if (!['VERIFIED', 'REJECTED', 'SUSPENDED'].includes(status) || !reason) {
          return res.status(400).json({ success: false, message: 'Status and verification reason are required.' });
        }
        const authority = await RoadAuthority.findById(req.params.id);
        if (!authority) return res.status(404).json({ success: false, message: 'Road authority not found.' });
        authority.verification_status = status;
        authority.verification_reason = reason;
        authority.verified_by = staffObjectId(req);
        authority.verified_at = new Date();
        authority.audit_log.push({
          action: `AUTHORITY_${status}`,
          actor_id: staffObjectId(req),
          details: reason,
          created_at: new Date()
        });
        await authority.save();
        res.json({ success: true, data: authority });
      } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update road authority verification.' });
      }
    });

    router.post('/staff/road-authorities/:id/incidents', authenticateToken, requireResponder, async (req, res) => {
      try {
        const authority = await RoadAuthority.findById(req.params.id);
        if (!authority) return res.status(404).json({ success: false, message: 'Road authority not found.' });
        if (authority.verification_status !== 'VERIFIED') {
          return res.status(403).json({ success: false, message: 'Only an administrator-verified road authority may publish official updates.' });
        }
        const body = req.body || {};
        if (!body.latitude || !body.longitude || !body.road_name || !body.description || !body.condition) {
          return res.status(400).json({ success: false, message: 'Location, road name, condition, and description are required.' });
        }
        const now = new Date();
        const report = await RoadReport.create({
          location: { type: 'Point', coordinates: [Number(body.longitude), Number(body.latitude)] },
          location_name: body.location_name || body.road_name,
          readable_address: body.readable_address || {},
          district: body.district || '',
          road_name: body.road_name,
          condition: body.condition,
          severity: body.severity || 'high',
          description: body.description,
          affected_lanes: body.affected_lanes || 'all',
          traffic_status: body.traffic_status || 'completely_blocked',
          affected_segment: {
            road_name: body.road_name,
            direction: body.direction || '',
            affected_section: body.affected_section || '',
            affected_extent: body.affected_extent || 'unknown'
          },
          expected_resolution_at: body.expected_resolution_at ? new Date(body.expected_resolution_at) : undefined,
          expires_at: body.expires_at ? new Date(body.expires_at) : undefined,
          official_authority: authority._id,
          status: 'verified',
          verification_status: 'OFFICIALLY_VERIFIED',
          source: {
            name: authority.name,
            type: 'OFFICIAL_AUTHORITY',
            external_reference_id: body.external_reference_id || undefined,
            source_url: body.source_url || authority.website || undefined,
            retrieved_at: now,
            last_successful_sync: now,
            freshness: 'CURRENT'
          },
          verification_history: [{
            status: 'OFFICIALLY_VERIFIED',
            changed_at: now,
            changed_by: staffObjectId(req),
            changed_by_name: req.user?.name || 'Authorized official',
            reason: body.reason || 'Official authority publication'
          }],
          audit_log: [{
            action: 'OFFICIAL_ROAD_UPDATE_PUBLISHED',
            actor_id: staffObjectId(req),
            actor_name: req.user?.name,
            details: `${authority.name}: ${body.description}`,
            created_at: now
          }]
        });
        authority.audit_log.push({
          action: 'OFFICIAL_INCIDENT_PUBLISHED',
          actor_id: staffObjectId(req),
          details: `Published road incident ${report._id}`,
          created_at: now
        });
        await authority.save();
        res.status(201).json({ success: true, data: toPublicRoadReport(report) });
      } catch (error) {
        res.status(400).json({ success: false, message: 'Failed to publish official road update.' });
      }
    });

    router.get('/external-sources', authenticateToken, requireResponder, async (_req, res) => {
      try {
        const sources = await ExternalDataSource.find({}).sort({ updatedAt: -1 }).limit(500);
        res.json({ success: true, count: sources.length, data: sources });
      } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to load external data sources.' });
      }
    });

    router.post('/staff/external-sources', authenticateToken, requireAdmin, async (req, res) => {
      try {
        const source = await ExternalDataSource.create({
          ...req.body,
          audit_log: [{
            action: 'SOURCE_REGISTERED',
            actor_id: staffObjectId(req),
            details: 'External source registration or manual source configured',
            created_at: new Date()
          }]
        });
        res.status(201).json({ success: true, data: source });
      } catch (error) {
        res.status(400).json({ success: false, message: 'Failed to register external data source.' });
      }
    });

/**
 * @route   GET /api/public/route-status/:route_id
 * @desc    Get specific route status
 * @access  Public
 */
router.get('/route-status/:route_id', async (req, res) => {
  try {
    const route = await RouteStatus.findOne({ route_id: req.params.route_id })
      .populate('active_incidents', PUBLIC_ROAD_REPORT_FIELDS);

    if (!route) {
      return res.status(404).json({
        success: false,
        message: 'Route not found'
      });
    }

    // Increment views
    route.views_count += 1;
    await route.save();

    res.json({
      success: true,
      data: toPublicRoute(route)
    });

  } catch (error) {
    console.error('Error fetching route status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch route status',
      error: error.message
    });
  }
});

/**
 * @route   GET /api/public/route-status/critical
 * @desc    Get all critical routes
 * @access  Public
 */
router.get('/route-status/alerts/critical', async (req, res) => {
  try {
    const criticalRoutes = await RouteStatus.getCritical()
      .populate('active_incidents', PUBLIC_ROAD_REPORT_FIELDS);

    res.json({
      success: true,
      count: criticalRoutes.length,
      data: criticalRoutes.map(toPublicRoute)
    });

  } catch (error) {
    console.error('Error fetching critical routes:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch critical routes',
      error: error.message
    });
  }
});

/**
 * @route   GET /api/public/safe-routes
 * @desc    Get safe route recommendations between two points
 * @access  Public
 */
router.get('/safe-routes', async (req, res) => {
  try {
    const { from_district, to_district, avoid_conditions } = req.query;

    if (!from_district || !to_district) {
      return res.status(400).json({
        success: false,
        message: 'from_district and to_district are required'
      });
    }

    // Find routes connecting these districts
    const routes = await RouteStatus.find({
      is_active: true,
      $or: [
        { districts: { $all: [from_district, to_district] } },
        { 'start_location.name': { $regex: from_district, $options: 'i' } },
        { 'end_location.name': { $regex: to_district, $options: 'i' } }
      ]
    }).populate('active_incidents', PUBLIC_ROAD_REPORT_FIELDS);

    // Filter safe routes
    let safeRoutes = routes.filter(route => {
      // Exclude blocked or closed routes
      if (['blocked', 'closed'].includes(route.status)) {
        return false;
      }
      
      // Exclude critical severity
      if (route.severity === 'critical') {
        return false;
      }

      // Check avoid conditions
      if (avoid_conditions) {
        const avoidList = avoid_conditions.split(',');
        const hasAvoidCondition = route.active_incidents.some(incident => 
          avoidList.includes(incident.condition)
        );
        if (hasAvoidCondition) {
          return false;
        }
      }

      return true;
    });

    // Sort by safety score (lower risk first, then shorter distance)
    safeRoutes.sort((a, b) => {
      const riskScore = { low: 1, medium: 2, high: 3, extreme: 4 };
      const scoreA = riskScore[a.risk_level] || 0;
      const scoreB = riskScore[b.risk_level] || 0;
      
      if (scoreA !== scoreB) return scoreA - scoreB;
      return a.distance_km - b.distance_km;
    });

    res.json({
      success: true,
      count: safeRoutes.length,
      from: from_district,
      to: to_district,
      data: safeRoutes.map(toPublicRoute),
      message: safeRoutes.length === 0 ? 'No safe routes found. Exercise extreme caution.' : undefined
    });

  } catch (error) {
    console.error('Error finding safe routes:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to find safe routes',
      error: error.message
    });
  }
});

/**
 * @route   GET /api/public/route-stats
 * @desc    Get overall route statistics
 * @access  Public
 */
router.get('/route-stats', async (req, res) => {
  try {
    const { district, condition } = req.query;
    const baseQuery = {};
    if (district) baseQuery.district = district;
    if (condition) baseQuery.condition = condition;
    const [totalReports, activeReports, pendingReports, resolvedReports, totalRoutes, affectedRoutes, contributorRows] = await Promise.all([
      RoadReport.countDocuments(baseQuery),
      RoadReport.countDocuments({ ...baseQuery, status: { $in: ['verified', 'in_progress'] } }),
      RoadReport.countDocuments({ ...baseQuery, status: 'pending' }),
      RoadReport.countDocuments({ ...baseQuery, status: 'resolved' }),
      RouteStatus.countDocuments({ is_active: true }),
      RouteStatus.countDocuments({ is_active: true, status: { $ne: 'open' } }),
      RoadReport.aggregate([
        { $match: baseQuery },
        { $group: { _id: { $ifNull: ['$submitted_account_id', '$submitted_device_hash'] } } },
        { $match: { _id: { $ne: null } } },
        { $count: 'contributors' }
      ])
    ]);

    // Get reports by severity
    const reportsBySeverity = await RoadReport.aggregate([
      { $match: { ...baseQuery, status: { $in: ['verified', 'in_progress'] } } },
      { $group: { _id: '$severity', count: { $sum: 1 } } }
    ]);

    // Get reports by condition
    const reportsByCondition = await RoadReport.aggregate([
      { $match: { ...baseQuery, status: { $in: ['verified', 'in_progress'] } } },
      { $group: { _id: '$condition', count: { $sum: 1 } } }
    ]);

    // Get affected districts
    const affectedDistricts = await RoadReport.distinct('district', {
      ...baseQuery,
      status: { $in: ['verified', 'in_progress'] }
    });

    const stats = {
      total_reports: totalReports,
      active_reports: activeReports,
      pending_reports: pendingReports,
      resolved_reports: resolvedReports,
      contributors: contributorRows[0]?.contributors || 0,
      total_routes_monitored: totalRoutes,
      affected_routes: affectedRoutes,
      safe_routes: totalRoutes - affectedRoutes,
      affected_districts: affectedDistricts.length,
      districts_list: affectedDistricts,
      by_severity: reportsBySeverity.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      by_condition: reportsByCondition.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {})
    };

    res.json({
      success: true,
      data: stats
    });

  } catch (error) {
    console.error('Error fetching route stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch route statistics',
      error: error.message
    });
  }
});

module.exports = router;
