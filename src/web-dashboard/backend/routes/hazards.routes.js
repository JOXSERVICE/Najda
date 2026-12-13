const express = require('express');
const HazardReport = require('../models/HazardReport');
const { authenticateToken, requireResponder } = require('../middleware/auth');
const {
  FLOOD_EXPIRY_HOURS,
  GOVERNORATES,
  getPublicNearbyHazards
} = require('../services/public-hazards.service');
const { lookupApproximateLocation } = require('../services/ip-location.service');

const router = express.Router();
const MAX_PHOTO_LENGTH = 2_000_000;

const isValidEgyptLocation = ({ lat, lng } = {}) => (
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= 22 &&
  lat <= 32.2 &&
  lng >= 24.5 &&
  lng <= 36.9
);

const publicHazard = (hazard) => ({
  id: hazard._id.toString(),
  type: hazard.type,
  location: hazard.location,
  status: hazard.status,
  created_at: hazard.created_at
});

const isExpiredFlood = (hazard, now = Date.now()) => (
  hazard.type === 'flood' &&
  new Date(hazard.created_at).getTime() <= now - FLOOD_EXPIRY_HOURS * 60 * 60 * 1000
);

const getCoordinateBounds = (point, radiusKm) => {
  const latitudeDelta = radiusKm / 111.32;
  const longitudeDelta = radiusKm / (111.32 * Math.cos(point.lat * Math.PI / 180));
  return {
    'location.lat': { $gte: point.lat - latitudeDelta, $lte: point.lat + latitudeDelta },
    'location.lng': { $gte: point.lng - longitudeDelta, $lte: point.lng + longitudeDelta }
  };
};

router.post('/hazards', async (req, res) => {
  try {
    const { type, location, address, landmark, water_entered_home, note = '', photo } = req.body;
    const validTypes = ['flood', 'building-collapse', 'fire', 'gas-leak', 'electric', 'road-accident'];
    if (!validTypes.includes(type) || !isValidEgyptLocation(location)) {
      return res.status(400).json({
        success: false,
        message: 'Choose a hazard type and provide coordinates within Egypt.'
      });
    }
    if (typeof address !== 'string' || !address.trim() || address.trim().length > 250 ||
        typeof landmark !== 'string' || !landmark.trim() || landmark.trim().length > 150) {
      return res.status(400).json({ success: false, message: 'Provide an address and landmark in Egypt.' });
    }
    if (type === 'flood' && typeof water_entered_home !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Specify whether the water entered the home.' });
    }
    if (typeof note !== 'string' || note.length > 300) {
      return res.status(400).json({ success: false, message: 'The note must be 300 characters or fewer.' });
    }
    if (photo !== undefined && photo !== null &&
        (typeof photo !== 'string' ||
         photo.length > MAX_PHOTO_LENGTH ||
         !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))) {
      return res.status(400).json({ success: false, message: 'Photo must be a supported image under 1.5 MB.' });
    }

    const hazard = await HazardReport.create({
      type,
      location,
      address: address.trim(),
      landmark: landmark.trim(),
      water_entered_home: type === 'flood' ? water_entered_home : null,
      note: note.trim(),
      photo_data_url: photo || null,
      status: 'pending'
    });

    return res.status(201).json({
      success: true,
      message: 'Report submitted for verification.',
      id: hazard._id.toString()
    });
  } catch (error) {
    console.error('HAZARD SUBMISSION ERROR:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit hazard report.' });
  }
});

router.get(['/hazards/nearby', '/public/hazards/nearby'], async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const hasCoordinates = req.query.lat !== undefined || req.query.lng !== undefined;
    const governorate = typeof req.query.governorate === 'string' ? req.query.governorate : '';
    let options;
    let query = { status: 'verified' };
    let location = null;
    let radiusKm = null;
    let scope = 'point';

    if (hasCoordinates) {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (!isValidEgyptLocation({ lat, lng })) {
        return res.status(400).json({ success: false, message: 'Provide valid coordinates within Egypt.' });
      }

      radiusKm = 2;
      query = { ...query, ...getCoordinateBounds({ lat, lng }, radiusKm) };
      options = { lat, lng };
    } else if (governorate) {
      const aliases = GOVERNORATES[governorate];
      if (!aliases) {
        return res.status(400).json({ success: false, message: 'Choose a valid Egyptian governorate.' });
      }

      query.address = {
        $regex: aliases.map((alias) => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
        $options: 'i'
      };
      options = { governorate };
    } else {
      const approximate = lookupApproximateLocation(req.ip);
      if (approximate) {
        radiusKm = 10;
        scope = 'approximate';
        location = { kind: 'approximate', label: approximate.label, radius_km: radiusKm };
        query = {
          ...query,
          ...getCoordinateBounds(approximate, radiusKm)
        };
        options = { ...approximate, radiusKm };
      } else {
        scope = 'country';
        options = { country: true };
      }
    }

    const hazards = await HazardReport.find(query)
      .select('_id type location address status created_at verified_at')
      .sort({ verified_at: -1, created_at: -1 })
      .limit(scope === 'country' ? 500 : 1000)
      .lean();

    return res.json({
      success: true,
      data: getPublicNearbyHazards(hazards, options),
      location,
      radius_km: radiusKm,
      scope
    });
  } catch (error) {
    console.error('NEARBY PUBLIC HAZARDS FETCH ERROR:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch nearby hazards.' });
  }
});

router.get('/hazards', async (_req, res) => {
  try {
    const hazards = await HazardReport.find({ status: 'verified' })
      .select('_id type location note photo_data_url status created_at')
      .sort({ created_at: -1 })
      .lean();
    const visibleHazards = hazards.filter((hazard) => !isExpiredFlood(hazard));
    return res.json({ success: true, data: visibleHazards.map(publicHazard) });
  } catch (error) {
    console.error('PUBLIC HAZARDS FETCH ERROR:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch public hazards.' });
  }
});

router.get('/admin/hazards', authenticateToken, requireResponder, async (_req, res) => {
  try {
    const hazards = await HazardReport.find({})
      .sort({ created_at: -1 })
      .lean();
    return res.json({
      success: true,
      data: hazards.map((hazard) => ({
        ...publicHazard(hazard),
        note: hazard.note,
        address: hazard.address,
        landmark: hazard.landmark,
        water_entered_home: hazard.water_entered_home,
        photo: hazard.photo_data_url,
        verified_at: hazard.verified_at,
        verified_by: hazard.verified_by,
        resolved_at: hazard.resolved_at,
        resolution_note: hazard.resolution_note,
        expired: isExpiredFlood(hazard)
      }))
    });
  } catch (error) {
    console.error('ADMIN HAZARDS FETCH ERROR:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch hazard reports.' });
  }
});

router.patch('/admin/hazards/:id', authenticateToken, requireResponder, async (req, res) => {
  try {
    const { status, resolution_note } = req.body;
    if (!['verified', 'rejected', 'resolved'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be verified, rejected, or resolved.' });
    }

    const hazard = await HazardReport.findById(req.params.id);
    if (!hazard) {
      return res.status(404).json({ success: false, message: 'Hazard report not found.' });
    }
    if (status === 'resolved' && hazard.status !== 'verified') {
      return res.status(409).json({ success: false, message: 'Only verified hazards can be resolved.' });
    }

    hazard.status = status;
    if (status === 'verified') {
      hazard.verified_at = new Date();
      hazard.verified_by = String(req.user.userId || req.user.id || '');
    }
    if (status === 'resolved') {
      hazard.resolved_at = new Date();
      hazard.resolution_note = typeof resolution_note === 'string' ? resolution_note.slice(0, 300).trim() : '';
    }
    await hazard.save();

    return res.json({ success: true, message: `Hazard ${status}.` });
  } catch (error) {
    console.error('HAZARD REVIEW ERROR:', error);
    return res.status(500).json({ success: false, message: 'Failed to update hazard report.' });
  }
});

module.exports = router;
