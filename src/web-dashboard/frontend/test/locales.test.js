import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const loadLocale = async (name) => {
  const source = await readFile(new URL(`../src/locales/${name}.json`, import.meta.url), 'utf8');
  const keys = [...source.matchAll(/^\s*"([^"]+)":/gm)].map((match) => match[1]);
  assert.equal(new Set(keys).size, keys.length, `${name}.json contains duplicate keys`);
  return JSON.parse(source);
};

test('Arabic and English locales have the same keys', async () => {
  const [arabic, english] = await Promise.all([loadLocale('ar'), loadLocale('en')]);
  assert.deepEqual(Object.keys(arabic).sort(), Object.keys(english).sort());
});

test('shared language and page controls are translated in both locales', async () => {
  const [arabic, english] = await Promise.all([loadLocale('ar'), loadLocale('en')]);
  const requiredKeys = [
    'language.switchToEnglish',
    'language.switchToArabic',
    'auth.staffTitle',
    'auth.citizenTitle',
    'citizen.routes.title',
    'citizen.report.title',
    'citizen.sos.title',
    'admin.road.title',
    'admin.hazards.empty',
    'admin.incidents.emptyTitle',
    'admin.missingVerification.rejectError',
    'admin.review.pageOf',
    'admin.relief.subtitle',
    'admin.settings.securityDescription',
  ];

  for (const key of requiredKeys) {
    assert.equal(typeof arabic[key], 'string', `Missing Arabic translation: ${key}`);
    assert.ok(arabic[key].trim(), `Empty Arabic translation: ${key}`);
    assert.equal(typeof english[key], 'string', `Missing English translation: ${key}`);
    assert.ok(english[key].trim(), `Empty English translation: ${key}`);
  }
});
