// routes/public.routes.js - Public routes for citizen access without authentication
const express = require('express');
const jwt = require('jsonwebtoken');
const SosSignal = require('../models/SosSignal');
const Disaster = require('../models/Disaster');
const Report = require('../models/Report');
const ChatLog = require('../models/ChatLog');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const axios = require('axios');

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

    const sos = new SosSignal({
      user_id: userId,
      location,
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

    const report = new Report({
      user_id: 'anonymous',
      type,
      description,
      location,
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

// GET /api/public/volunteer - Get volunteer list
router.get('/volunteer', async (req, res) => {
  try {
    const { status, limit = 100 } = req.query;
    const Volunteer = require('../models/Volunteer');
    const query = status ? { status } : {};
    const data = await Volunteer.find(query).sort({ created_at: -1 }).limit(parseInt(limit));

    res.json({ success: true, data, source: 'mongodb', counts: { mongodb: data.length, total: data.length } });
  } catch (error) {
    console.error('VOLUNTEER FETCH ERROR:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error fetching volunteers' });
  }
});

router.get('/sos-signals-debug', async (req, res) => {
  try {
    const allSignals = await SosSignal.find({})
      .sort({ timestamp: -1 })
      .limit(100)
      .lean();

    const analysis = allSignals.map((signal, idx) => {
      const locationFields = {
        _id: signal._id,
        has_location: !!signal.location,
        location_lat: signal.location?.lat,
        location_lng: signal.location?.lng,
        has_latitude: signal.latitude !== undefined,
        has_longitude: signal.longitude !== undefined,
        has_coordinates: Array.isArray(signal.location?.coordinates),
        coordinates_value: signal.location?.coordinates,
        public_visibility: signal.public_visibility,
        status: signal.status,
        message: signal.message?.substring(0, 50),
      };
      return locationFields;
    });

    res.json({
      success: true,
      total: allSignals.length,
      analysis,
      raw_sample: allSignals.slice(0, 3) // First 3 full documents
    });
  } catch (error) {
    console.error('❌ ERROR in debug endpoint:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/public/sos-signals - Get user-submitted SOS signals from MongoDB
router.get('/sos-signals', async (req, res) => {
  try {
    const { status, limit = 100, public_visibility } = req.query;

    console.log('📡 FETCHING MongoDB SOS signals...', { status, public_visibility, limit });

    let query = {};
    
    // Filter by status if provided
    if (status) {
      query.status = status;
    }
    
    // SIMPLIFIED: For public emergency map, show ALL SOS signals regardless of public_visibility
    // This is critical for emergency response - all signals should be visible to help people
    // The public_visibility flag was causing 6 signals to be hidden
    // If you need to hide signals later, update those documents in MongoDB directly
    
    // Original logic (commented out - was hiding 6 signals):
    // if (public_visibility === 'true' || public_visibility === true) {
    //   query.$or = [
    //     { public_visibility: true },
    //     { public_visibility: { $exists: false } }
    //   ];
    // }
    
    // NEW: Show all signals for public safety


    const sosSignals = await SosSignal.find(query)
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();


    console.log(`✅ Found ${sosSignals.length} SOS signals in MongoDB (showing all for emergency response)`);
    console.log(`Query used:`, JSON.stringify(query));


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

    console.log('📡 FETCHING MongoDB user reports...');

    let query = {};
    if (type) {
      query.type = type;
    }
    if (status) {
      query.status = status;
    }

    const reports = await Report.find(query)
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();

    console.log(`✅ Found ${reports.length} user reports in MongoDB`);

    res.json({
      success: true,
      data: reports,
      source: 'mongodb',
      count: reports.length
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

    console.log('📡 FETCHING MongoDB incident reports via /reports endpoint...');

    let query = {};
    if (type) {
      query.type = type;
    }
    if (status) {
      query.status = status;
    }

    const reports = await Report.find(query)
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();

    console.log(`✅ Found ${reports.length} incident reports in MongoDB`);

    res.json({
      success: true,
      data: reports,
      source: 'mongodb',
      count: reports.length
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
      .sort({ timestamp: -1 })
      .limit(50);

    res.json({
      success: true,
      data: disasters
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
    const disasters = await Disaster.find({ status: 'active' }).sort({ timestamp: -1 }).limit(10);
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

    console.log('Public chat request:', message);

    // Use Gemini AI if configured
    if (process.env.GEMINI_API_KEY) {
      try {
        const model = genAI.getGenerativeModel({ model: "gemini-pro" });
        
        const prompt = `${SAFETY_SYSTEM_PROMPT}\n\nUser Question: ${message}\n\nProvide a helpful, safety-focused response:`;
        
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const aiResponse = response.text();

        // Save to chat log
        const chatLog = new ChatLog({
          user_id: 'anonymous',
          query: message,
          response: aiResponse
        });
        await chatLog.save();

        return res.json({
          success: true,
          data: {
            response: aiResponse
          }
        });
      } catch (aiError) {
        console.error('[GEMINI AI ERROR]', aiError);
        // Fall through to fallback response
      }
    }

    // Fallback responses
    const fallbackResponses = {
      earthquake: "During an earthquake: DROP, COVER, and HOLD ON. Get under sturdy furniture if indoors. If outdoors, move away from buildings. After shaking stops, check for injuries and damage. For help, call Police 122, Civil Protection 180, or Ambulance 123.",
      flood: "During flooding: Move to higher ground immediately. Avoid walking or driving through flood water. Turn off utilities if instructed. For help, call Civil Protection 180 or Police 122. Stay tuned to local news for updates.",
      cyclone: "Before a cyclone: Secure loose objects, board windows, stock emergency supplies (water, food, medicine, flashlight). Stay indoors during the storm. For help, call Civil Protection 180 or Police 122.",
      fire: "In case of fire: Alert others and evacuate immediately. Stay low to avoid smoke. Feel doors before opening. Never use elevators. Call Civil Protection: 180. Meet at designated assembly point.",
      supplies: "Emergency supplies checklist: Water (1 gallon per person per day for 3 days), Non-perishable food, First aid kit, Flashlight, Battery-powered radio, Extra batteries, Medications, Important documents, Cash, Mobile phone charger.",
      default: "I'm here to help with disaster safety and emergency preparedness. For immediate emergencies, call Police 122, Civil Protection 180, or Ambulance 123. For specific guidance, ask about earthquakes, floods, cyclones, fire safety, or emergency supplies."
    };

    const lowerMessage = message.toLowerCase();
    let response = fallbackResponses.default;

    if (lowerMessage.includes('earthquake') || lowerMessage.includes('quake')) {
      response = fallbackResponses.earthquake;
    } else if (lowerMessage.includes('flood') || lowerMessage.includes('water')) {
      response = fallbackResponses.flood;
    } else if (lowerMessage.includes('cyclone') || lowerMessage.includes('hurricane') || lowerMessage.includes('storm')) {
      response = fallbackResponses.cyclone;
    } else if (lowerMessage.includes('fire')) {
      response = fallbackResponses.fire;
    } else if (lowerMessage.includes('supplies') || lowerMessage.includes('kit') || lowerMessage.includes('prepare')) {
      response = fallbackResponses.supplies;
    }

    // Save to chat log
    const chatLog = new ChatLog({
      user_id: 'anonymous',
      query: message,
      response: response
    });
    await chatLog.save();

    res.json({
      success: true,
      data: { response }
    });
  } catch (error) {
    console.error('[PUBLIC CHAT ERROR]', error);
    res.status(500).json({
      success: false,
      message: "Error processing chat request",
      data: {
        response: "I apologize for the technical difficulty. For emergencies, call Police 122, Civil Protection 180, or Ambulance 123. I'll be back online shortly."
      }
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
