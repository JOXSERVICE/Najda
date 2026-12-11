const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const RoadReport = require('../models/RoadReport');
const routes = require('../routes/routes');
const { distance } = require('../services/road-hazard.service');

test('concurrent submissions group distinct accounts, reject repeats, and allow resolved or distant reports', async (context) => {
  const originals = {
    find: RoadReport.find,
    findOne: RoadReport.findOne,
    findById: RoadReport.findById,
    save: RoadReport.prototype.save,
    updateMany: RoadReport.updateMany,
    collection: mongoose.connection.collection,
    jwtSecret: process.env.JWT_SECRET
  };
  process.env.JWT_SECRET = 'road-report-concurrency-test';
  const reports = [];
  const lockRecords = new Map();
  let raceFindCount = 0;
  let releaseRaceFinds;
  const raceFindBarrier = new Promise((resolve) => { releaseRaceFinds = resolve; });
  const lockCollection = {
    async updateOne(filter, update, options = {}) {
      let record = lockRecords.get(filter._id);
      if (!record && options.upsert) {
        record = { _id: filter._id, ...update.$setOnInsert };
        lockRecords.set(filter._id, record);
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
      }
      if (!record) return { matchedCount: 0, modifiedCount: 0 };
      if (filter.lease_until?.$lte && record.lease_until <= filter.lease_until.$lte) {
        Object.assign(record, update.$set);
        return { matchedCount: 1, modifiedCount: 1 };
      }
      if (filter.owner && record.owner === filter.owner) {
        Object.assign(record, update.$set);
        if (update.$unset) Object.keys(update.$unset).forEach((key) => delete record[key]);
        return { matchedCount: 1, modifiedCount: 1 };
      }
      return { matchedCount: 0, modifiedCount: 0 };
    }
  };
  mongoose.connection.collection = () => lockCollection;

  const matches = (report, query = {}) => {
    if (query.condition && report.condition !== query.condition) return false;
    if (query.submitted_account_id && report.submitted_account_id !== query.submitted_account_id) return false;
    if (query._id?.$in && !query._id.$in.some((id) => String(id) === String(report._id))) return false;
    if (query._id && !query._id.$in && String(query._id) !== String(report._id)) return false;
    if (query.status && Array.isArray(query.status.$in) && !query.status.$in.includes(report.status)) return false;
    if (typeof query.status === 'string' && report.status !== query.status) return false;
    if (query.resolved_at?.$exists === false && report.resolved_at) return false;
    if (query.expires_at?.$gt && new Date(report.expires_at).getTime() <= query.expires_at.$gt.getTime()) return false;
    const near = query.location?.$near;
    if (near) {
      const coordinates = near.$geometry.coordinates || near.$geometry.coordinates;
      if (distance(report.location.coordinates, coordinates) > near.$maxDistance) return false;
    }
    if (query.$or && !query.$or.some((clause) => matches(report, clause))) return false;
    return true;
  };

  RoadReport.find = (query = {}) => {
    const selected = {
      select() { return this; },
      then: (resolve, reject) => Promise.resolve(reports.filter((report) => matches(report, query))).then(resolve, reject),
      limit: async (limit) => {
        const snapshot = reports.filter((report) => matches(report, query));
        if (query.location?.$near && snapshot.length === 0 && reports.length === 0 &&
            ![...lockRecords.values()].some((record) => record.owner) && raceFindCount < 2) {
          raceFindCount += 1;
          if (raceFindCount === 2) releaseRaceFinds();
          await raceFindBarrier;
        }
        return snapshot.slice(0, limit);
      },
      lean: async () => reports.filter((report) => matches(report, query))
    };
    return selected;
  };
  RoadReport.findOne = (query = {}) => ({
    select: () => ({
      lean: async () => {
        await new Promise((resolve) => setImmediate(resolve));
        return reports.find((report) => matches(report, query)) || null;
      }
    })
  });
  RoadReport.findById = (id) => ({
    select: async () => reports.find((report) => String(report._id) === String(id)) || null
  });
  RoadReport.prototype.save = async function save() {
    if (!this.createdAt) this.createdAt = new Date();
    const index = reports.findIndex((report) => String(report._id) === String(this._id));
    if (index < 0) reports.push(this);
    return this;
  };
  RoadReport.updateMany = async (query, update) => {
    const matched = reports.filter((report) => matches(report, query));
    matched.forEach((report) => {
      Object.assign(report, update.$set);
      if (update.$addToSet?.trust_reasons) {
        report.trust_reasons = [...new Set([...(report.trust_reasons || []), update.$addToSet.trust_reasons])];
      }
      if (update.$push?.verification_history) report.verification_history.push(update.$push.verification_history);
    });
    return { modifiedCount: matched.length };
  };

  const app = express();
  app.use(express.json());
  app.use('/api/public', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => {
    RoadReport.find = originals.find;
    RoadReport.findOne = originals.findOne;
    RoadReport.findById = originals.findById;
    RoadReport.prototype.save = originals.save;
    RoadReport.updateMany = originals.updateMany;
    mongoose.connection.collection = originals.collection;
    if (originals.jwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originals.jwtSecret;
    return new Promise((resolve) => server.close(resolve));
  });

  const submit = async (accountId, longitude = 31.25) => {
    const token = jwt.sign({ citizenId: accountId, role: 'citizen' }, process.env.JWT_SECRET);
    return fetch(`http://127.0.0.1:${server.address().port}/api/public/road-reports`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        latitude: 30,
        longitude,
        location_source: 'map',
        readable_address: { governorate: 'Cairo', area: 'Test area', display: 'Test area, Cairo' },
        district: 'Cairo',
        road_name: 'Test road',
        condition: 'blocked',
        description: `Report from ${accountId}.`
      })
    });
  };

  const duplicateRace = await Promise.all([submit('citizen-a'), submit('citizen-a')]);
  const additionalAccounts = await Promise.all([submit('citizen-b'), submit('citizen-c')]);
  const initialResponses = [...duplicateRace, ...additionalAccounts];
  const initialResults = await Promise.all(initialResponses.map((response) => response.json()));
  const duplicateResult = initialResults.find((result) => result.code === 'DUPLICATE_SUBMISSION');

  assert.equal(initialResponses.filter((response) => response.status === 201).length, 3);
  assert.equal(initialResponses.filter((response) => response.status === 409).length, 1);
  assert.equal(duplicateResult.message, 'انت بلّغت عن المشكلة دي قبل كده');
  assert.ok(initialResults.some((result) => result.message === 'اتضاف بلاغك، وبقوا 2 أشخاص'));
  assert.ok(initialResults.some((result) => result.message === 'اتضاف بلاغك، وبقوا 3 أشخاص'));
  const centerReports = reports.filter((report) => distance(report.location.coordinates, [31.25, 30]) <= 50);
  assert.equal(centerReports.length, 3);
  assert.equal(new Set(centerReports.map((report) => String(report.duplicate_group_id))).size, 1);

  const repeatedReport = await submit('citizen-a');
  const repeatedResult = await repeatedReport.json();
  assert.equal(repeatedReport.status, 409);
  assert.equal(repeatedResult.message, 'انت بلّغت عن المشكلة دي قبل كده');

  const farResponse = await submit('citizen-a', 31.2511);
  assert.equal(farResponse.status, 201);
  assert.notEqual(String(reports.find((report) => distance(report.location.coordinates, [31.2511, 30]) < 1).duplicate_group_id), String(centerReports[0].duplicate_group_id));

  const staffToken = jwt.sign({ _id: '65a000000000000000000001', role: 'responder' }, process.env.JWT_SECRET);
  const resolveResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/public/staff/road-reports/${centerReports[0]._id}/resolve`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${staffToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ notes: 'Resolved for the repeat-submission test.' })
  });
  assert.equal(resolveResponse.status, 200);
  assert.ok(centerReports.every((report) => report.status === 'resolved'));

  const afterResolution = await submit('citizen-a');
  assert.equal(afterResolution.status, 201);
});
