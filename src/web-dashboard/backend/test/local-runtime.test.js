const test = require('node:test');
const assert = require('node:assert/strict');

test('local API health endpoint responds successfully', async () => {
  const baseUrl = new URL(process.env.NAJDA_API_URL || 'http://127.0.0.1:5002');
  assert.ok(['127.0.0.1', 'localhost'].includes(baseUrl.hostname));
  assert.equal(baseUrl.protocol, 'http:');

  const response = await fetch(new URL('/api/health', baseUrl));
  assert.equal(response.status, 200);
});
