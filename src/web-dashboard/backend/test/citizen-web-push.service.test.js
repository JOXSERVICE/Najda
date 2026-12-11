const test = require('node:test');
const assert = require('node:assert/strict');
const webPush = require('web-push');
const { createCitizenWebPushService } = require('../services/citizen-web-push.service');

test('resolved-incident notifications are saved per reporter and stale push subscriptions are removed', async () => {
  const reporterA = '507f1f77bcf86cd799439011';
  const reporterB = '507f1f77bcf86cd799439012';
  const incidentId = '507f1f77bcf86cd799439013';
  const keys = webPush.generateVAPIDKeys();

  const savedNotifications = [];
  const deletedSubscriptions = [];
  const sentPushes = [];
  let subscriptionQuery;
  const service = createCitizenWebPushService({
    notificationModel: {
      updateOne: async (...args) => { savedNotifications.push(args); }
    },
    subscriptionModel: {
      deleteMany: async () => ({ deletedCount: 0 }),
      find: (query) => {
        subscriptionQuery = query;
        return {
          lean: async () => [
            { _id: 'subscription-a', citizen_id: reporterA, endpoint: 'https://push.example.test/a', keys: { p256dh: 'a', auth: 'a' }, expires_at: null },
            { _id: 'subscription-b', citizen_id: reporterB, endpoint: 'https://push.example.test/b', keys: { p256dh: 'b', auth: 'b' }, expires_at: null }
          ]
        };
      },
      deleteOne: async (filter) => { deletedSubscriptions.push(filter); }
    },
    webPushClient: {
      setVapidDetails: () => {},
      sendNotification: async (subscription, payload) => {
        sentPushes.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload) });
        if (subscription.endpoint.endsWith('/b')) {
          throw Object.assign(new Error('expired subscription'), { statusCode: 410 });
        }
      }
    },
    env: {
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
      VAPID_SUBJECT: 'mailto:push-test@example.test'
    }
  });

  const result = await service.notifyResolvedRoadIncident({
    reporterIds: [reporterA, reporterA, reporterB, 'not-a-citizen-id'],
    incidentId
  });

  assert.equal(savedNotifications.length, 2);
  assert.deepEqual(savedNotifications.map(([filter]) => filter.citizen_id).sort(), [reporterA, reporterB]);
  assert.deepEqual(subscriptionQuery.citizen_id.$in.sort(), [reporterA, reporterB]);
  assert.equal(result.inAppSaved, 2);
  assert.equal(result.pushDelivered, 1);
  assert.equal(result.pushFailed, 0);
  assert.deepEqual(deletedSubscriptions, [{ _id: 'subscription-b' }]);
  assert.equal(sentPushes.every(({ payload }) => payload.data.url === `/citizen/road-incident/${incidentId}`), true);
});

test('in-app notifications remain available when VAPID keys are not configured', async () => {
  let savedCount = 0;
  let pushAttempted = false;
  const service = createCitizenWebPushService({
    notificationModel: {
      updateOne: async () => { savedCount += 1; }
    },
    subscriptionModel: {
      deleteMany: async () => ({ deletedCount: 0 }),
      find: () => ({ lean: async () => [] })
    },
    webPushClient: {
      setVapidDetails: () => {},
      sendNotification: async () => { pushAttempted = true; }
    },
    env: {}
  });

  const result = await service.notifyResolvedRoadIncident({
    reporterIds: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
    incidentId: '507f1f77bcf86cd799439013'
  });

  assert.equal(savedCount, 2);
  assert.equal(result.inAppSaved, 2);
  assert.equal(result.pushConfigured, false);
  assert.equal(pushAttempted, false);
});
