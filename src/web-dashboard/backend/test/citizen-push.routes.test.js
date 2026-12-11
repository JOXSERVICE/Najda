const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const webPush = require('web-push');
const CitizenUser = require('../models/CitizenUser');
const WebPushSubscription = require('../models/WebPushSubscription');
const routes = require('../routes/citizen-push.routes');

test('citizen Web Push subscription endpoints are account-scoped and expose only the VAPID public key', async (context) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalPublicKey = process.env.VAPID_PUBLIC_KEY;
  const originalPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const originalSubject = process.env.VAPID_SUBJECT;
  const originalExists = CitizenUser.exists;
  const originalUpdate = WebPushSubscription.updateOne;
  const originalDelete = WebPushSubscription.deleteOne;
  const citizenId = '507f1f77bcf86cd799439011';
  const keys = webPush.generateVAPIDKeys();

  process.env.JWT_SECRET = 'citizen-push-route-test-secret';
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  process.env.VAPID_SUBJECT = 'mailto:push-test@example.test';
  CitizenUser.exists = async (query) => query._id === citizenId ? { _id: citizenId } : null;

  const writes = [];
  const removals = [];
  WebPushSubscription.updateOne = async (...args) => { writes.push(args); };
  WebPushSubscription.deleteOne = async (filter) => {
    removals.push(filter);
    return { deletedCount: 1 };
  };

  const app = express();
  app.use(express.json());
  app.use('/api/citizen-push', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => {
    CitizenUser.exists = originalExists;
    WebPushSubscription.updateOne = originalUpdate;
    WebPushSubscription.deleteOne = originalDelete;
    for (const [key, value] of [
      ['JWT_SECRET', originalSecret],
      ['VAPID_PUBLIC_KEY', originalPublicKey],
      ['VAPID_PRIVATE_KEY', originalPrivateKey],
      ['VAPID_SUBJECT', originalSubject]
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    return new Promise((resolve) => server.close(resolve));
  });

  const token = jwt.sign({ citizenId, role: 'citizen' }, process.env.JWT_SECRET);
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/citizen-push`;
  const publicKeyResponse = await fetch(`${baseUrl}/vapid-public-key`);
  const publicKeyBody = await publicKeyResponse.json();
  assert.equal(publicKeyResponse.status, 200);
  assert.equal(publicKeyBody.publicKey, keys.publicKey);
  assert.equal(JSON.stringify(publicKeyBody).includes(keys.privateKey), false);

  const subscription = {
    endpoint: 'https://push.example.test/subscription/one',
    expirationTime: null,
    keys: { p256dh: 'public-client-key', auth: 'client-auth-key' }
  };
  const saveResponse = await fetch(`${baseUrl}/subscriptions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ subscription })
  });
  assert.equal(saveResponse.status, 201);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0].endpoint, subscription.endpoint);
  assert.equal(writes[0][1].$set.citizen_id, citizenId);

  const expiredResponse = await fetch(`${baseUrl}/subscriptions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      subscription: { ...subscription, endpoint: 'https://push.example.test/subscription/expired', expirationTime: Date.now() - 1 }
    })
  });
  assert.equal(expiredResponse.status, 400);
  assert.equal(writes.length, 1);

  const removeResponse = await fetch(`${baseUrl}/subscriptions`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint })
  });
  assert.equal(removeResponse.status, 200);
  assert.deepEqual(removals, [{ citizen_id: citizenId, endpoint: subscription.endpoint }]);
});
