const express = require('express');
const mongoose = require('mongoose');
const CitizenNotification = require('../models/CitizenNotification');
const CitizenUser = require('../models/CitizenUser');
const WebPushSubscription = require('../models/WebPushSubscription');
const { authenticateToken } = require('../middleware/auth');
const { getVapidConfiguration } = require('../services/citizen-web-push.service');

const router = express.Router();

const requireCitizen = async (req, res, next) => {
  const citizenId = req.user?.citizenId;
  if (req.user?.role !== 'citizen' || !mongoose.Types.ObjectId.isValid(citizenId)) {
    return res.status(403).json({ success: false, message: 'A logged-in citizen account is required.' });
  }

  try {
    if (!await CitizenUser.exists({ _id: citizenId })) {
      return res.status(401).json({ success: false, message: 'Citizen account is no longer available.' });
    }
    req.citizenId = citizenId;
    return next();
  } catch (error) {
    console.error('Failed to validate citizen push account:', error);
    return res.status(500).json({ success: false, message: 'Unable to validate the citizen account.' });
  }
};

const isValidEndpoint = (endpoint) => {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
  try {
    return new URL(endpoint).protocol === 'https:';
  } catch {
    return false;
  }
};

router.get('/vapid-public-key', (_req, res) => {
  const vapid = getVapidConfiguration();
  if (!vapid) {
    return res.status(503).json({
      success: false,
      code: 'PUSH_NOT_CONFIGURED',
      message: 'Web Push is not configured on this server.'
    });
  }
  return res.json({ success: true, publicKey: vapid.publicKey });
});

router.post('/subscriptions', authenticateToken, requireCitizen, async (req, res) => {
  try {
    const subscription = req.body?.subscription;
    if (!getVapidConfiguration()) {
      return res.status(503).json({
        success: false,
        code: 'PUSH_NOT_CONFIGURED',
        message: 'Web Push is not configured on this server.'
      });
    }
    if (!isValidEndpoint(subscription?.endpoint) ||
        typeof subscription?.keys?.p256dh !== 'string' ||
        typeof subscription?.keys?.auth !== 'string' ||
        !subscription.keys.p256dh ||
        !subscription.keys.auth) {
      return res.status(400).json({ success: false, message: 'A valid browser push subscription is required.' });
    }

    const expirationTime = subscription.expirationTime == null
      ? null
      : Number(subscription.expirationTime);
    if (expirationTime !== null &&
        (!Number.isFinite(expirationTime) || expirationTime <= Date.now())) {
      return res.status(400).json({ success: false, message: 'The browser push subscription has expired.' });
    }

    await WebPushSubscription.updateOne(
      { endpoint: subscription.endpoint },
      {
        $set: {
          citizen_id: req.citizenId,
          endpoint: subscription.endpoint,
          keys: {
            p256dh: subscription.keys.p256dh,
            auth: subscription.keys.auth
          },
          expires_at: expirationTime === null ? null : new Date(expirationTime)
        }
      },
      { upsert: true }
    );
    return res.status(201).json({ success: true });
  } catch (error) {
    console.error('Failed to save citizen Web Push subscription:', error);
    return res.status(500).json({ success: false, message: 'Failed to save notification subscription.' });
  }
});

router.delete('/subscriptions', authenticateToken, requireCitizen, async (req, res) => {
  const endpoint = req.body?.endpoint;
  if (!isValidEndpoint(endpoint)) {
    return res.status(400).json({ success: false, message: 'A valid browser subscription endpoint is required.' });
  }
  try {
    const result = await WebPushSubscription.deleteOne({
      citizen_id: req.citizenId,
      endpoint
    });
    return res.json({ success: true, removed: result.deletedCount });
  } catch (error) {
    console.error('Failed to remove citizen Web Push subscription:', error);
    return res.status(500).json({ success: false, message: 'Failed to remove notification subscription.' });
  }
});

router.get('/notifications', authenticateToken, requireCitizen, async (req, res) => {
  try {
    const notifications = await CitizenNotification.find({ citizen_id: req.citizenId })
      .select('title_ar title_en body_ar body_en url createdAt read_at')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    return res.json({
      success: true,
      data: notifications.map((notification) => ({
        id: String(notification._id),
        title_ar: notification.title_ar,
        title_en: notification.title_en,
        body_ar: notification.body_ar,
        body_en: notification.body_en,
        url: notification.url,
        createdAt: notification.createdAt,
        read: Boolean(notification.read_at)
      }))
    });
  } catch (error) {
    console.error('Failed to load citizen notifications:', error);
    return res.status(500).json({ success: false, message: 'Failed to load notifications.' });
  }
});

router.patch('/notifications/:id/read', authenticateToken, requireCitizen, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, message: 'A valid notification id is required.' });
  }
  try {
    const result = await CitizenNotification.updateOne(
      { _id: req.params.id, citizen_id: req.citizenId },
      { $set: { read_at: new Date() } }
    );
    if (!result.matchedCount) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error('Failed to mark citizen notification as read:', error);
    return res.status(500).json({ success: false, message: 'Failed to update notification.' });
  }
});

module.exports = router;
