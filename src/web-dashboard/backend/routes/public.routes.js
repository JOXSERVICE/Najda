// routes/public.routes.js - Public routes for citizen access without authentication
const express = require('express');
const jwt = require('jsonwebtoken');
const SosSignal = require('../models/SosSignal');
const Disaster = require('../models/Disaster');
const Report = require('../models/Report');
const ChatLog = require('../models/ChatLog');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const axios = require('axios');
const { addGeocodedAddress } = require('../services/location-address.service');

const router = express.Router();

// Initialize Gemini AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Safety system prompt for AI responses
const SAFETY_SYSTEM_PROMPT = `You are an AI Safety Assistant for emergency preparedness and crisis response in Egypt.

CRITICAL SAFETY GUIDELINES:
- Always prioritize user safety in your responses
- Provide clear, step-by-step instructions for emergency situations
- Include relevant safety warnings and precautions
- Suggest appropriate emergency contacts when necessary (122 for police, 180 for Civil Protection, 123 for ambulance)
- Be supportive but factual and accurate
- If someone is in immediate danger, immediately direct them to call emergency services
- For disaster-related queries, provide location-specific guidance when possible
- Always include preventive measures and preparation tips

RESPONSE FORMAT:
- Start with immediate safety action if urgent
- Provide step-by-step instructions
- Include relevant warnings and precautions
- End with follow-up resources or contacts`;

const roundCoordinate = (coordinate) => Math.round(coordinate * 100) / 100;

const toPublicReport = (report) => ({
  id: report._id.toString(),
  type: report.type,
  status: report.status,
  priority: report.priority,
  timestamp: report.timestamp,
  location: {
    lat: roundCoordinate(report.location.lat),
    lng: roundCoordinate(report.location.lng)
  }
});

// POST /api/public/sos - Send SOS signal (no auth required for emergencies)
router.post('/sos', async (req, res) => {
  try {
    const { location, message, priority, contact, locationDetails, emergencyDetails, currentSituation, resources } = req.body;
    
    console.log('Public SOS request received:', { location, message, priority });

    if (!location || !location.lat || !location.lng) {
      return res.status(400).json({
        success: false,
        message: "Valid location coordinates are required"
      });
    }

    // Try to get user_id from token if provided
    let userId = 'anonymous';
    const authHeader = req.headers.authorization;
    console.log('[PUBLIC SOS] Auth header:', authHeader ? 'Present' : 'Missing');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.substring(7);
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
        console.log('[PUBLIC SOS] Token decoded:', decoded);
        userId = decoded.citizenId || decoded.individualId || decoded.id || 'anonymous';
        console.log('[PUBLIC SOS] Authenticated user:', userId);
      } catch (err) {
        console.log('[PUBLIC SOS] Token verification failed:', err.message);
      }
    } else {
      console.log('[PUBLIC SOS] No token provided, using anonymous');
    }

    const savedLocation = await addGeocodedAddress({
      ...location,
      address: location.address || locationDetails?.address,
      landmark: location.landmark || locationDetails?.landmark
    });
    const sos = new SosSignal({
      user_id: userId,
      location: savedLocation,
      message: message || 'Emergency SOS - Need immediate assistance',
      priority: priority || 'high',
      status: 'pending',
      // Optional additional details
      contact,
      locationDetails,
      emergencyDetails,
      currentSituation,
      resources
    });

    await sos.save();
    console.log('Public SOS signal saved successfully with user_id:', userId);

    res.json({
      success: true,
      message: "SOS signal sent successfully. Emergency responders have been notified.",
      data: {
        id: sos._id,
        timestamp: sos.timestamp,
        user_id: userId
      }
    });
  } catch (error) {
    console.error('[PUBLIC SOS ERROR]', error);
    res.status(500).json({
      success: false,
      message: "Server error sending SOS. Please call Police 122, Civil Protection 180, or Ambulance 123."
    });
  }
});

// POST /api/public/reports - Submit incident report (no auth required)
router.post('/reports', async (req, res) => {
  try {
    const { type, description, location } = req.body;

    console.log('Public report received:', { type, description, location });

    if (!type || !description || !location) {
      return res.status(400).json({
        success: false,
        message: "Type, description, and location are required"
      });
    }

    const savedLocation = await addGeocodedAddress(location);
    const report = new Report({
      user_id: 'anonymous',
      type,
      description,
      location: savedLocation,
      status: 'pending'
    });

    await report.save();
    console.log('Public report saved successfully');

    res.json({
      success: true,
      message: "Report submitted successfully",
      data: {
        id: report._id,
        timestamp: report.timestamp
      }
    });
  } catch (error) {
    console.error('[PUBLIC REPORT ERROR]', error);
    res.status(500).json({
      success: false,
      message: "Server error submitting report"
    });
  }
});

// POST /api/public/volunteer - Submit volunteer/contribution registration (MongoDB Primary)
router.post('/volunteer', async (req, res) => {
  try {
    console.log('💚 VOLUNTEER REGISTRATION received:', req.body);

    const Volunteer = require('../models/Volunteer');

    // Save to MongoDB (Primary)
    const volunteer = new Volunteer(req.body);
    await volunteer.save();

    console.log('✅ VOLUNTEER registered successfully in MongoDB');

    res.json({
      success: true,
      message: "Volunteer registration submitted successfully",
      data: volunteer
    });
  } catch (error) {
    console.error('❌ VOLUNTEER REGISTRATION ERROR:', error);
    res.status(500).json({
      success: false,
      message: error.message || "Server error submitting volunteer registration"
    });
  }
});

// GET /api/public/volunteer - Get aggregate volunteer availability counts
router.get('/volunteer', async (req, res) => {
  try {
    const Volunteer = require('../models/Volunteer');
    const [total, available, assigned, unavailable] = await Promise.all([
      Volunteer.countDocuments(),
      Volunteer.countDocuments({ status: 'available' }),
      Volunteer.countDocuments({ status: 'assigned' }),
      Volunteer.countDocuments({ status: 'unavailable' })
    ]);

    res.json({
      success: true,
      data: [],
      source: 'mongodb',
      counts: { total, available, assigned, unavailable }
    });
  } catch (error) {
    console.error('VOLUNTEER FETCH ERROR:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error fetching volunteers' });
  }
});

// GET /api/public/sos-signals - Get user-submitted SOS signals from MongoDB
router.get('/sos-signals', async (req, res) => {
  try {
    const { status, limit = 100 } = req.query;
    const query = { public_visibility: { $ne: false } };
    if (status) query.status = status;

    const signals = await SosSignal.find(query)
      .select('_id status priority timestamp location.lat location.lng')
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();

    const sosSignals = signals
      .filter((signal) => Number.isFinite(signal.location?.lat) && Number.isFinite(signal.location?.lng))
      .map((signal) => ({
        id: signal._id.toString(),
        status: signal.status,
        priority: signal.priority,
        timestamp: signal.timestamp,
        location: {
          lat: roundCoordinate(signal.location.lat),
          lng: roundCoordinate(signal.location.lng)
        }
      }));

    res.json({
      success: true,
      data: sosSignals,
      source: 'mongodb',
      count: sosSignals.length
    });
  } catch (error) {
    console.error('❌ ERROR fetching MongoDB SOS signals:', error);
    res.status(500).json({
      success: false,
      message: "Error fetching SOS signals",
      error: error.message
    });
  }
});

// GET /api/public/user-reports - Get user-submitted incident reports from MongoDB
router.get('/user-reports', async (req, res) => {
  try {
    const { type, status, limit = 100 } = req.query;
    const query = {};
    if (type) query.type = type;
    if (status) query.status = status;

    const reports = await Report.find(query)
      .select('_id type status priority timestamp location.lat location.lng')
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();

    const publicReports = reports
      .filter((report) => Number.isFinite(report.location?.lat) && Number.isFinite(report.location?.lng))
      .map(toPublicReport);

    res.json({
      success: true,
      data: publicReports,
      source: 'mongodb',
      count: publicReports.length
    });
  } catch (error) {
    console.error('❌ ERROR fetching MongoDB reports:', error);
    res.status(500).json({
      success: false,
      message: "Error fetching user reports",
      error: error.message
    });
  }
});

// GET /api/public/reports - Get all incident reports from MongoDB (for backward compatibility)
router.get('/reports', async (req, res) => {
  try {
    const { type, status, limit = 100 } = req.query;
    const query = {};
    if (type) query.type = type;
    if (status) query.status = status;

    const reports = await Report.find(query)
      .select('_id type status priority timestamp location.lat location.lng')
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();

    const publicReports = reports
      .filter((report) => Number.isFinite(report.location?.lat) && Number.isFinite(report.location?.lng))
      .map(toPublicReport);

    res.json({
      success: true,
      data: publicReports,
      source: 'mongodb',
      count: publicReports.length
    });
  } catch (error) {
    console.error('❌ ERROR fetching MongoDB reports:', error);
    res.status(500).json({
      success: false,
      message: "Error fetching incident reports",
      error: error.message
    });
  }
});

// GET /api/public/disasters - Get active disasters (public access)
router.get('/disasters', async (req, res) => {
  try {
    const disasters = await Disaster.find({ status: 'active' })
      .select('_id type severity description location timestamp status title disaster_code priority_level response_status public_alert alert_message evacuation_required evacuation_zones')
      .sort({ timestamp: -1 })
      .limit(50)
      .lean();

    res.json({
      success: true,
      data: disasters.map((disaster) => ({
        id: disaster._id.toString(),
        name: disaster.title,
        title: disaster.title,
        type: disaster.type,
        severity: disaster.severity,
        description: disaster.description,
        location: disaster.location,
        timestamp: disaster.timestamp,
        status: disaster.status,
        disaster_code: disaster.disaster_code,
        priority_level: disaster.priority_level,
        response_status: disaster.response_status,
        public_alert: disaster.public_alert,
        alert_message: disaster.alert_message,
        evacuation_required: disaster.evacuation_required,
        evacuation_zones: disaster.evacuation_zones
      }))
    });
  } catch (error) {
    console.error('[PUBLIC DISASTERS ERROR]', error);
    res.status(500).json({
      success: false,
      message: "Error fetching disasters"
    });
  }
});

// GET /api/public/relief-camps
router.get('/relief-camps', (req, res) => {
  res.json({ success: true, data: { requests: [], contributions: [] }, message: 'No data available yet' });
});

// GET /api/public/flood-alerts
router.get('/flood-alerts', (req, res) => {
  res.json({ success: true, data: [], all_levels: [], message: 'No data available yet' });
});

// GET /api/public/recent-alerts - Get recent alerts from local reports only
router.get('/recent-alerts', async (req, res) => {
  try {
    const disasters = await Disaster.find({ status: 'active' })
      .select('type severity description timestamp affected_areas')
      .sort({ timestamp: -1 })
      .limit(10)
      .lean();
    const alerts = disasters.map((disaster) => ({
      _id: disaster._id,
      type: disaster.type,
      location: disaster.affected_areas?.join(', ') || 'Location unavailable',
      severity: disaster.severity,
      timestamp: disaster.timestamp,
      message: `${disaster.type} alert: ${disaster.description || 'Follow official safety guidance'}`,
      source: 'local'
    }));
    res.json({ success: true, data: alerts, count: alerts.length, message: alerts.length ? undefined : 'No data available yet' });
  } catch (error) {
    console.error('[PUBLIC RECENT ALERTS ERROR]', error);
    res.status(500).json({ success: false, message: 'Error fetching recent alerts' });
  }
});

// GET /api/public/weather - Get weather data (public access)
router.get('/weather', async (req, res) => {
  try {
    const { lat, lng } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({
        success: false,
        message: "Latitude and longitude are required"
      });
    }

    // Call OpenWeatherMap API if configured
    if (process.env.OPENWEATHER_API_KEY) {
      const response = await axios.get(
        `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${process.env.OPENWEATHER_API_KEY}&units=metric`
      );

      const weatherData = {
        temperature: `${Math.round(response.data.main.temp)}°C`,
        condition: response.data.weather[0].main,
        humidity: `${response.data.main.humidity}%`,
        windSpeed: `${Math.round(response.data.wind.speed * 3.6)} km/h`
      };

      return res.json({
        success: true,
        data: weatherData
      });
    }

    res.json({ success: true, data: null, message: 'No data available yet' });
  } catch (error) {
    console.error('[PUBLIC WEATHER ERROR]', error);
    res.status(500).json({ success: false, message: 'Error fetching weather data' });
  }
});

// GET /api/public/risk-assessment - Calculate risk based on location
router.get('/risk-assessment', async (req, res) => {
  try {
    const { lat, lng } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({
        success: false,
        message: "Latitude and longitude are required"
      });
    }

    const userLat = parseFloat(lat);
    const userLng = parseFloat(lng);

    // Find nearby active disasters
    const disasters = await Disaster.find({ status: 'active' });

    if (!disasters.some((disaster) => disaster.location)) {
      return res.json({
        success: true,
        data: { risk_level: 'Unavailable', nearby_disasters: [] },
        message: 'No data available yet'
      });
    }

    let riskLevel = 'Low';
    let nearbyDisasters = [];

    disasters.forEach(disaster => {
      if (disaster.location) {
        // Calculate distance (simple approximation)
        const distance = Math.sqrt(
          Math.pow(disaster.location.lat - userLat, 2) +
          Math.pow(disaster.location.lng - userLng, 2)
        ) * 111; // Convert to approximate km

        if (distance < 50) {
          nearbyDisasters.push({
            name: disaster.name,
            type: disaster.type,
            distance: Math.round(distance)
          });

          if (disaster.severity === 'critical' && distance < 10) {
            riskLevel = 'High';
          } else if (disaster.severity === 'high' && distance < 20) {
            if (riskLevel !== 'High') riskLevel = 'Medium';
          } else if (distance < 30) {
            if (riskLevel === 'Low') riskLevel = 'Medium';
          }
        }
      }
    });

    res.json({
      success: true,
      data: {
        risk_level: riskLevel,
        nearby_disasters: nearbyDisasters
      }
    });
  } catch (error) {
    console.error('[PUBLIC RISK ASSESSMENT ERROR]', error);
    res.status(500).json({ success: false, message: 'Error calculating risk assessment' });
  }
});

// POST /api/public/chat - AI Safety Assistant (no auth required)
router.post('/chat', async (req, res) => {
  try {
    const { message } = req.body;

    if (!message) {
      return res.status(400).json({
        success: false,
        message: "Message is required"
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        success: false,
        message: 'المساعد الذكي غير متاح حاليًا. للطوارئ اتصل على 123 أو 122 أو 180.'
      });
    }

    const model = genAI.getGenerativeModel({
      model: process.env.GEMINI_MODEL || 'gemini-3.8-flash'
    });
    const prompt = `${SAFETY_SYSTEM_PROMPT}\n\nUser Question: ${message}\n\nProvide a helpful, safety-focused response:`;
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const aiResponse = response.text();

    await new ChatLog({
      user_id: 'anonymous',
      query: message,
      response: aiResponse
    }).save();

    return res.json({ success: true, data: { response: aiResponse } });
  } catch (error) {
    console.error('[PUBLIC CHAT ERROR]', error);
    return res.status(503).json({
      success: false,
      message: 'تعذر على المساعد الذكي الرد الآن. للطوارئ اتصل على 123 أو 122 أو 180.'
    });
  }
});

// GET /api/public/ddmcu-contacts - National emergency and utility contacts
router.get('/ddmcu-contacts', (req, res) => {
  const data = [
    { service: 'Police', phone: '122' },
    { service: 'Civil Protection and Fire', phone: '180' },
    { service: 'Ambulance', phone: '123' },
    { service: 'Gas', phone: '129' },
    { service: 'Electricity', phone: '121' },
    { service: 'Water', phone: '125' }
  ];
  res.json({ success: true, data, count: data.length, message: 'National contacts for Egypt' });
});

module.exports = router;
