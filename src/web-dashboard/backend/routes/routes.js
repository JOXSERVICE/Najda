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
const { authenticateToken, requireResponder, requireAdmin, optionalAuth } = require('../middleware/auth');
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
      .filter((incident) => incident && incident.location)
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
  try {
    const body = req.body || {};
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
        (!Number.isFinite(gpsAccuracy) || gpsAccuracy <= 0 || gpsAccuracy > 100)) {
      return res.status(400).json({
        success: false,
        message: 'GPS accuracy is missing or too poor. Move to an open area and try again.',
        code: 'GPS_ACCURACY'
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
    const accountId = req.user?.individualId || req.user?.citizenId || req.user?.id || body.account_id || '';
    const similarQuery = {
      condition: body.condition,
      status: { $in: ['pending', 'verified', 'in_progress'] },
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: [longitude, latitude] },
          $maxDistance: 250
        }
      }
    };
    const similar = await RoadReport.findOne(similarQuery).sort({ createdAt: -1 });
    const duplicateOf = similar ? (similar.duplicate_group_id || similar._id) : null;
    if (similar && (similar.submitted_device_hash === normalizedDevice ||
        (accountId && similar.submitted_account_id === accountId))) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_SUBMISSION',
        message: 'A report for this issue was already submitted from this account or device nearby.',
        report_id: similar._id
      });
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
    if (similar) trustReasons.push('A similar nearby report is already under review');
    else trustReasons.push('No similar nearby report was found');
    if (!similar) trustReasons.push('Single reports remain pending until independent review');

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
      duplicate_group_id: duplicateOf,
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
      verification_status: 'UNVERIFIED',
      verification_history: [{
        status: 'UNVERIFIED',
        changed_at: new Date(),
        changed_by_name: 'System',
        reason: 'Community report submitted'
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
      expires_at: body.expires_at ? new Date(body.expires_at) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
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
      await roadReport.save();
    }

    res.status(201).json({
      success: true,
      message: 'Report submitted as Pending. It will not be presented as confirmed until staff review.',
      data: toPublicRoadReport(roadReport),
      trust_level: roadReport.trust_level,
      trust_reasons: roadReport.trust_reasons,
      report_id: roadReport._id
    });

  } catch (error) {
    console.error('Error creating road report:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit road report',
      error: error.message
    });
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

    let query = {};

    // Build query filters
    if (district) {
      query.district = district;
    }
    if (condition) {
      query.condition = condition;
    }
    if (severity) {
      query.severity = severity;
    }
    if (status) {
      query.status = { $in: status.split(',') };
    }
    query.status = { $nin: ['rejected', 'dismissed'] };

    let roadReports;

    // If location provided, search nearby
    if (latitude && longitude) {
      roadReports = await RoadReport.getNearby(
        parseFloat(longitude),
        parseFloat(latitude),
        parseInt(radius)
      ).select(PUBLIC_ROAD_REPORT_FIELDS);
    } else {
      roadReports = await RoadReport.find(query)
        .select(PUBLIC_ROAD_REPORT_FIELDS)
        .sort({ severity: -1, createdAt: -1 })
        .limit(parseInt(limit));
    }
    const now = Date.now();
    roadReports = roadReports.filter((report) => {
      if (report.expires_at && new Date(report.expires_at).getTime() < now) return false;
      if (report.resolved_at) return false;
      return ['pending', 'verified', 'in_progress'].includes(report.status);
    });

    // Debug logging
    console.log(`📊 Found ${roadReports.length} road reports`);
    if (roadReports.length > 0) {
      console.log('Sample report:', {
        id: roadReports[0]._id,
        road: roadReports[0].road_name,
        hasLocation: !!roadReports[0].location,
        coordinates: roadReports[0].location?.coordinates
      });
    }

    // Calculate statistics
    const stats = {
      total: roadReports.length,
      by_severity: {
        critical: roadReports.filter(r => r.severity === 'critical').length,
        high: roadReports.filter(r => r.severity === 'high').length,
        medium: roadReports.filter(r => r.severity === 'medium').length,
        low: roadReports.filter(r => r.severity === 'low').length
      },
      by_condition: {
        blocked: roadReports.filter(r => r.condition === 'blocked').length,
        flooded: roadReports.filter(r => r.condition === 'flooded').length,
        damaged: roadReports.filter(r => r.condition === 'damaged').length,
        landslide: roadReports.filter(r => r.condition === 'landslide').length,
        hazardous: roadReports.filter(r => r.condition === 'hazardous').length
      }
    };

    console.log(`📊 Retrieved ${roadReports.length} road reports`);

    res.json({
      success: true,
      count: roadReports.length,
      data: roadReports.map(toPublicRoadReport),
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
    if (['rejected','dismissed'].includes(roadReport.status)) {
      return res.status(404).json({ success: false, message: 'Road report not publicly available.' });
    }
    if (roadReport.expires_at && roadReport.expires_at < new Date()) {
      return res.status(404).json({ success: false, message: 'Road report has expired.' });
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
      resolved_at: { $exists: false },
      $or: [
        { expires_at: { $exists: false } },
        { expires_at: { $gt: new Date() } }
      ]
    })
      .select(PUBLIC_ROAD_REPORT_FIELDS);

    res.json({
      success: true,
      count: roadReports.length,
      district: req.params.district,
      data: roadReports.map(toPublicRoadReport)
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

// Citizen independent confirmation
router.post('/road-reports/:id/confirm', optionalAuth, async (req, res) => {
  try {
    const deviceHash = String(req.body.device_hash || req.get('x-device-id') || '').trim();
    if (!deviceHash) return res.status(400).json({ success: false, message: 'A device identifier is required.' });
    const normalizedDevice = crypto.createHash('sha256').update(deviceHash).digest('hex');
    const accountId = req.user?.individualId || req.body.account_id || '';
    const report = await RoadReport.findById(req.params.id);
    if (!report) return res.status(404).json({ success: false, message: 'Report not found.' });
    if (report.status !== 'pending' && report.status !== 'verified') {
      return res.status(409).json({ success: false, message: 'This report is no longer active.' });
    }
    if (report.submitted_device_hash === normalizedDevice ||
        (accountId && report.submitted_account_id === accountId)) {
      return res.status(403).json({ success: false, message: 'The submitting citizen cannot confirm their own report.' });
    }
    const already = report.confirmations.some((item) =>
      item.device_hash === normalizedDevice || (accountId && item.account_id === accountId)
    );
    if (already) return res.status(409).json({ success: false, message: 'This account or device already confirmed this report.' });

    report.confirmations.push({
      device_hash: normalizedDevice,
      account_id: accountId || undefined
    });
    if (report.confirmations.length >= 3) report.trust_level = 'high';
    else if (report.confirmations.length >= 1) report.trust_level = 'medium';
    report.trust_reasons = [...new Set([...(report.trust_reasons || []),
      `${report.confirmations.length} independent confirmation(s) received`
    ])];
    await report.save();
    res.json({
      success: true,
      confirmation_count: report.confirmations.length,
      trust_level: report.trust_level
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to confirm report.' });
  }
});

// Authorized staff queue
router.get('/staff/road-reports', authenticateToken, requireResponder, async (req, res) => {
  try {
    const { status = 'pending', district, condition } = req.query;
    const query = {};
    if (status !== 'all') query.status = { $in: String(status).split(',') };
    if (district) query.district = district;
    if (condition) query.condition = condition;
    const reports = await RoadReport.find(query).sort({ severity: -1, createdAt: -1 }).limit(500);
    res.json({
      success: true,
      count: reports.length,
      data: reports
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load staff reports.' });
  }
});

router.patch('/staff/road-reports/:id/verify', authenticateToken, requireResponder, async (req, res) => {
  try {
    const report = await RoadReport.findById(req.params.id);
    if (!report) return res.status(404).json({ success: false, message: 'Report not found.' });
    if (!String(req.body.reason || '').trim()) {
      return res.status(400).json({ success: false, message: 'A verification reason is required.' });
    }
    report.status = 'verified';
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
    await report.save();
    res.json({ success: true, data: toPublicRoadReport(report) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to verify report.' });
  }
});

router.patch('/staff/road-reports/:id/reject', authenticateToken, requireResponder, async (req, res) => {
  try {
    const report = await RoadReport.findById(req.params.id);
    if (!report) return res.status(404).json({ success: false, message: 'Report not found.' });
    if (!String(req.body.reason || '').trim()) {
      return res.status(400).json({ success: false, message: 'A rejection reason is required.' });
    }
    report.status = 'rejected';
    report.rejected_by = staffObjectId(req);
    report.rejected_at = new Date();
    report.rejected_reason = String(req.body.reason).trim();
    recordVerificationChange(req, report, 'REJECTED', String(req.body.reason).trim());
    await report.save();
    res.json({ success: true, data: report });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to reject report.' });
  }
});

router.patch('/staff/road-reports/:id/resolve', authenticateToken, requireResponder, async (req, res) => {
  try {
    const report = await RoadReport.findById(req.params.id);
    if (!report) return res.status(404).json({ success: false, message: 'Report not found.' });
    if (!String(req.body.notes || '').trim()) {
      return res.status(400).json({ success: false, message: 'Resolution confirmation notes are required.' });
    }
    report.status = 'resolved';
    report.resolved_at = new Date();
    report.resolution_notes = String(req.body.notes).trim();
    recordVerificationChange(req, report, 'RESOLVED', String(req.body.notes).trim());
    await report.save();
    res.json({ success: true, data: report });
  } catch (error) {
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

const haversineKm = (a, b) => {
  const toRad = (value) => value * Math.PI / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
};

const pointToSegmentDistanceKm = (point, segmentStart, segmentEnd) => {
  const lat = (point[1] + segmentStart[1] + segmentEnd[1]) / 3 * Math.PI / 180;
  const cosLat = Math.cos(lat);
  const toKm = ([lon, latValue]) => [lon * 111.32 * cosLat, latValue * 110.574];
  const p = toKm(point);
  const a = toKm(segmentStart);
  const b = toKm(segmentEnd);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};

router.post('/route-impact', async (req, res) => {
  try {
    const route = Array.isArray(req.body.route) ? req.body.route : [];
    if (route.length < 2) return res.status(400).json({ success: false, message: 'A route geometry is required.' });
    const now = new Date();
    const reports = await RoadReport.find({
      status: { $in: ['pending', 'verified', 'in_progress'] },
      resolved_at: { $exists: false },
      $or: [{ expires_at: { $exists: false } }, { expires_at: { $gt: now } }]
    }).select(PUBLIC_ROAD_REPORT_FIELDS).lean();

    const impacted = [];
    for (const report of reports) {
      const coordinates = report.location?.coordinates;
      if (!coordinates || coordinates.length !== 2) continue;
      let minKm = Infinity;
      for (let i = 1; i < route.length; i++) {
        const point = [coordinates[0], coordinates[1]];
        const segmentStart = route[i - 1];
        const segmentEnd = route[i];
        if (!Array.isArray(segmentStart) || !Array.isArray(segmentEnd)) continue;
        minKm = Math.min(minKm, pointToSegmentDistanceKm(point, segmentStart, segmentEnd));
      }
      if (minKm <= 0.35) {
        const publicReport = toPublicRoadReport(report);
        impacted.push({ ...publicReport, estimated_route_distance_km: Math.round(minKm * 1000) / 1000 });
      }
    }
    res.json({
      success: true,
      count: impacted.length,
      data: impacted,
      disclaimer: 'A route warning indicates proximity only; confirm current conditions before travel.'
    });
  } catch (error) {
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

    // Explicit review-state transitions for transparent verification
    router.patch('/staff/road-reports/:id/status', authenticateToken, requireResponder, async (req, res) => {
      try {
        const allowed = ['UNDER_REVIEW', 'CORROBORATED', 'OFFICIALLY_VERIFIED', 'RESOLVED', 'REJECTED', 'EXPIRED'];
        const status = String(req.body.status || '').toUpperCase();
        const reason = String(req.body.reason || '').trim();
        if (!allowed.includes(status)) return res.status(400).json({ success: false, message: 'Invalid verification status.' });
        if (!reason) return res.status(400).json({ success: false, message: 'A reason is required for every verification update.' });
        const report = await RoadReport.findById(req.params.id);
        if (!report) return res.status(404).json({ success: false, message: 'Report not found.' });
        recordVerificationChange(req, report, status, reason);
        if (status === 'UNDER_REVIEW') report.status = 'pending';
        if (status === 'CORROBORATED') report.status = 'in_progress';
        if (status === 'OFFICIALLY_VERIFIED') report.status = 'verified';
        if (status === 'RESOLVED') {
          report.status = 'resolved';
          report.resolved_at = new Date();
        }
        if (status === 'REJECTED') report.status = 'rejected';
        if (status === 'EXPIRED') report.status = 'resolved';
        await report.save();
        res.json({ success: true, data: toPublicRoadReport(report) });
      } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update verification status.' });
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

    router.get('/external-sources', async (_req, res) => {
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
