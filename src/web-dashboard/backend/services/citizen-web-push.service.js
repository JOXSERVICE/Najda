const mongoose = require('mongoose');
const webPush = require('web-push');
const CitizenNotification = require('../models/CitizenNotification');
const WebPushSubscription = require('../models/WebPushSubscription');

const createCitizenWebPushService = ({
  notificationModel = CitizenNotification,
  subscriptionModel = WebPushSubscription,
  webPushClient = webPush,
  env = process.env
} = {}) => {
  const getVapidConfiguration = () => {
    const publicKey = env.VAPID_PUBLIC_KEY;
    const privateKey = env.VAPID_PRIVATE_KEY;
    const subject = env.VAPID_SUBJECT;

    if (!publicKey || !privateKey || !subject) return null;
    if (!subject.startsWith('mailto:') && !subject.startsWith('https://')) return null;
    return { publicKey, privateKey, subject };
  };

  const notifyResolvedRoadIncident = async ({ reporterIds, incidentId }) => {
    if (!mongoose.Types.ObjectId.isValid(incidentId)) {
      throw new Error('A valid road incident id is required for notifications.');
    }

    const recipients = [...new Set((reporterIds || [])
      .map(String)
      .filter((id) => mongoose.Types.ObjectId.isValid(id)))];
    if (!recipients.length) {
      return { inAppSaved: 0, pushDelivered: 0, pushFailed: 0, pushConfigured: Boolean(getVapidConfiguration()) };
    }

    const url = `/citizen/road-incident/${encodeURIComponent(String(incidentId))}`;
    const notification = {
      event_key: `road-report-resolved:${incidentId}`,
      type: 'road_report_resolved',
      incident_id: incidentId,
      title_ar: 'تم حل بلاغ الطريق',
      title_en: 'Road report resolved',
      body_ar: 'تم حل مشكلة الطريق التي أرسلت بلاغًا عنها.',
      body_en: 'The road issue you reported has been resolved.',
      url
    };

    await Promise.all(recipients.map((citizenId) => notificationModel.updateOne(
      { citizen_id: citizenId, event_key: notification.event_key },
      { $setOnInsert: { citizen_id: citizenId, ...notification } },
      { upsert: true }
    )));

    const now = new Date();
    await subscriptionModel.deleteMany({
      expires_at: { $type: 'date', $lte: now }
    });
    const subscriptions = await subscriptionModel.find({
      citizen_id: { $in: recipients },
      $or: [{ expires_at: null }, { expires_at: { $gt: now } }]
    }).lean();
    const vapid = getVapidConfiguration();
    if (!vapid || !subscriptions.length) {
      return {
        inAppSaved: recipients.length,
        pushDelivered: 0,
        pushFailed: 0,
        pushConfigured: Boolean(vapid)
      };
    }

    webPushClient.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    const payload = JSON.stringify({
      title: 'تم حل بلاغ الطريق | Road report resolved',
      body: 'تم حل مشكلة الطريق التي أرسلت بلاغًا عنها. | The road issue you reported has been resolved.',
      icon: '/icons/najda-192.png',
      badge: '/icons/najda-192.png',
      data: { url }
    });
    let pushDelivered = 0;
    let pushFailed = 0;

    await Promise.all(subscriptions.map(async (storedSubscription) => {
      try {
        await webPushClient.sendNotification({
          endpoint: storedSubscription.endpoint,
          expirationTime: storedSubscription.expires_at?.getTime() ?? null,
          keys: storedSubscription.keys
        }, payload);
        pushDelivered += 1;
      } catch (error) {
        const statusCode = error.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await subscriptionModel.deleteOne({ _id: storedSubscription._id });
        } else {
          pushFailed += 1;
          console.error('Web Push delivery failed:', statusCode || error.code || 'unknown error');
        }
      }
    }));

    return {
      inAppSaved: recipients.length,
      pushDelivered,
      pushFailed,
      pushConfigured: true
    };
  };

  return { getVapidConfiguration, notifyResolvedRoadIncident };
};

module.exports = {
  ...createCitizenWebPushService(),
  createCitizenWebPushService
};
