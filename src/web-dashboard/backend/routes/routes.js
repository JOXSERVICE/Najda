const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const RoadReport = require('../models/RoadReport');
const RouteStatus = require('../models/RouteStatus');
const { lookupAddress } = require('../services/reverse-geocode.service');
const { authenticateToken, requireResponder, optionalAuth } = require('../middleware/auth');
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

const PUBLIC_ROAD_REPORT_FIELDS = [
  '_id', 'location', 'location_name', 'readable_address', 'district', 'city', 'road_name',
  'condition', 'severity', 'description', 'affected_lanes', 'traffic_status',
  'estimated_clearance_time', 'alternative_route', 'emergency_vehicles_accessible',
  'casualties_reported', 'casualties_count', 'views', 'status', 'priority', 'createdAt',
  'updatedAt', 'verified_at', 'resolved_at', 'trust_level', 'trust_reasons',
  'captured_at', 'server_received_at', 'evidence'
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
router.post('/road-reports', async (req, res) => {
  try {
    const body = req.body || {};
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    const gpsAccuracy = Number(body.gps_accuracy_m);
    const capturedAt = body.captured_at ? new Date(body.captured_at) : null;
    const deviceHash = String(body.device_hash || req.get('x-device-id') || '').trim();

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ success: false, message: 'A valid current GPS location is required.' });
    }
    if (!Number.isFinite(gpsAccuracy) || gpsAccuracy <= 0 || gpsAccuracy > 100) {
      return res.status(400).json({
        success: false,
        message: 'GPS accuracy is missing or too poor. Move to an open area and try again.',
        code: 'GPS_ACCURACY'
      });
    }
    if (!capturedAt || Number.isNaN(capturedAt.getTime()) ||
        Math.abs(Date.now() - capturedAt.getTime()) > 10 * 60 * 1000) {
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
      if (encoded.length > 7 * 1024 * 1024) {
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
        const geocoded = await lookupAddress(latitude, longitude);
        address = {
          governorate: geocoded.address_parts?.state || geocoded.address_parts?.state_district || body.district,
          area: geocoded.address_parts?.city || geocoded.address_parts?.town || geocoded.address_parts?.suburb || '',
          street: geocoded.address_parts?.road || '',
          landmark: geocoded.landmark || '',
          display: geocoded.address || geocoded.display_name || ''
        };
      } catch (_) {}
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
    const accountId = req.user?.individualId || body.account_id || '';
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
    if (gpsAccuracy <= 30) trustReasons.push('GPS accuracy is within 30 metres');
    else trustReasons.push('GPS accuracy needs review');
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
      gps_accuracy_m: gpsAccuracy,
      captured_at: capturedAt,
      evidence: {
        live_camera: Boolean(body.photo),
        gps_verified: gpsAccuracy <= 100
      },
      trust_level: gpsAccuracy <= 30 && body.photo ? 'medium' : 'low',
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
      status: 'pending'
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
      status = 'verified',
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
    roadReports = roadReports.filter((report) =>
      ['verified', 'in_progress'].includes(report.status)
    );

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
    if (!['verified','in_progress'].includes(roadReport.status)) {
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
      status: { $in: ['verified','in_progress'] }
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
    report.status = 'verified';
    report.verified_by = staffObjectId(req);
    report.verified_at = new Date();
    recordStaffReview(req, report);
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
    report.status = 'rejected';
    report.rejected_by = staffObjectId(req);
    report.rejected_at = new Date();
    report.rejected_reason = String(req.body.reason || '').trim();
    recordStaffReview(req, report);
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
    report.status = 'resolved';
    report.resolved_at = new Date();
    report.resolution_notes = String(req.body.notes || '').trim();
    recordStaffReview(req, report);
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
