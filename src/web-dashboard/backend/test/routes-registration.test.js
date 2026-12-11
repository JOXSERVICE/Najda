const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const routes = require('../routes/routes');

test('road authority and external source routes register when the router loads', () => {
  const registeredRoutes = routes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: layer.route.methods
    }));

  assert(registeredRoutes.some(({ path, methods }) =>
    path === '/staff/road-authorities' && methods.get
  ));
  assert(registeredRoutes.some(({ path, methods }) =>
    path === '/external-sources' && methods.get
  ));
});

test('road authority and external source routes require staff authentication', async (context) => {
  const app = express();
  app.use('/api/public', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/public`;
  for (const path of ['/staff/road-authorities', '/external-sources']) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 401, `${path} should reject requests without a token`);
  }
});
