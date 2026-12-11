const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const RoadReport = require('../models/RoadReport');
const routes = require('../routes/routes');

test('citizen reports require distinct accounts for corroboration and flag distant reporters', async (context) => {
  const originalFindOne = RoadReport.findOne;
  const originalFind = RoadReport.find;
  const originalSave = RoadReport.prototype.save;
  const originalUpdateMany = RoadReport.updateMany;
  const originalCollection = mongoose.connection.collection;
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'route-hazard-test-secret';
  const lockRecords = new Map();
  mongoose.connection.collection = () => ({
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
  });
  const savedReports = [];
  let updateManyCalls = 0;

  RoadReport.findOne = (query) => ({
    select: () => ({
      lean: async () => savedReports.find((report) =>
        report.submitted_account_id === query.submitted_account_id
      ) || null
    })
  });
  RoadReport.find = () => ({
    select: () => ({
      limit: async () => savedReports.filter((report) =>
        report.status === 'pending' &&
        ['UNVERIFIED', 'CORROBORATED'].includes(report.verification_status)
      ).map((report) => ({
        _id: report._id,
        status: report.status,
        verification_status: report.verification_status,
        submitted_account_id: report.submitted_account_id,
        createdAt: report.createdAt || new Date(),
        expires_at: report.expires_at,
        duplicate_group_id: report.duplicate_group_id,
        duplicate_group_center: report.duplicate_group_center,
        location: report.location,
        condition: report.condition
      }))
    })
  });
  RoadReport.prototype.save = async function save() {
    if (!this.createdAt) this.createdAt = new Date();
    const existingIndex = savedReports.findIndex((report) => report._id.equals(this._id));
    if (existingIndex < 0) savedReports.push(this);
    return this;
  };
  RoadReport.updateMany = async () => {
    updateManyCalls += 1;
    savedReports.forEach((report) => {
      report.verification_status = 'CORROBORATED';
    });
    return { modifiedCount: 1 };
  };

  const app = express();
  app.use(express.json());
  app.use('/api/public', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => {
    RoadReport.findOne = originalFindOne;
    RoadReport.find = originalFind;
    RoadReport.prototype.save = originalSave;
    RoadReport.updateMany = originalUpdateMany;
    mongoose.connection.collection = originalCollection;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    return new Promise((resolve) => server.close(resolve));
  });

  const submit = async (citizenId, longitude = 31.25, reporterPosition = { latitude: 30.01, longitude: 31.25, accuracy: 10 }) => {
    const token = jwt.sign({ citizenId, role: 'citizen' }, process.env.JWT_SECRET);
    return fetch(`http://127.0.0.1:${server.address().port}/api/public/road-reports`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        latitude: 30,
        longitude,
        location_source: 'map',
        reporter_position: reporterPosition,
        readable_address: { governorate: 'Cairo', area: 'Test district', display: 'Test district, Cairo' },
        district: 'Cairo',
        road_name: 'Test road',
        condition: 'blocked',
        description: 'A road closure reported for verification.',
        language: 'en'
      })
    });
  };

  const firstResponse = await submit('citizen-a');
  const firstResult = await firstResponse.json();
  assert.equal(firstResponse.status, 201);
  assert.equal(firstResult.data.verification_status, 'UNVERIFIED');
  assert.ok(savedReports[0].review_flags.includes('REPORTER_FAR_FROM_REPORTED_SPOT'));
  assert.equal(firstResult.data.status, 'pending');

  const duplicateResponse = await submit('citizen-a', 31.2501);
  assert.equal(duplicateResponse.status, 409);

  const secondResponse = await submit('citizen-b', 31.2502, { latitude: 30, longitude: 31.2502, accuracy: 10 });
  const secondResult = await secondResponse.json();
  assert.equal(secondResponse.status, 201);
  assert.equal(secondResult.data.verification_status, 'CORROBORATED');
  assert.equal(secondResult.data.status, 'pending');
  assert.equal(savedReports[0].verification_status, 'CORROBORATED');
  assert.equal(updateManyCalls, 1);
});
