const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const RoadReport = require('../models/RoadReport');
const routes = require('../routes/routes');

test('a route 200 metres parallel to a confirmed report is not impacted', async (context) => {
  const originalFind = RoadReport.find;
  RoadReport.find = () => ({
    select: () => ({
      lean: async () => [{
        _id: 'confirmed-hazard',
        status: 'verified',
        verification_status: 'OFFICIALLY_VERIFIED',
        createdAt: new Date(),
        expires_at: new Date(Date.now() + 60 * 60 * 1000),
        location: { type: 'Point', coordinates: [31.25, 30.0018] },
        confirmations: []
      }]
    })
  });

  const app = express();
  app.use(express.json());
  app.use('/api/public', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => {
    RoadReport.find = originalFind;
    return new Promise((resolve) => server.close(resolve));
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/public/route-impact`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ route: [[31.2, 30], [31.3, 30]] })
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(result.data, []);
});
