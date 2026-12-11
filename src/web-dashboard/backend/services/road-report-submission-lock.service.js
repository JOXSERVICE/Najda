const crypto = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const LOCK_ID = 'road-report-submission';
const LEASE_DURATION_MS = 2 * 60 * 1000;
const ACQUIRE_TIMEOUT_MS = 30 * 1000;
const RETRY_DELAY_MS = 25;

const acquireRoadReportSubmissionLock = async (collection) => {
  const owner = crypto.randomUUID();
  try {
    await collection.updateOne(
      { _id: LOCK_ID },
      { $setOnInsert: { lease_until: new Date(0) } },
      { upsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  const deadline = Date.now() + ACQUIRE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const now = new Date();
    const result = await collection.updateOne(
      { _id: LOCK_ID, lease_until: { $lte: now } },
      { $set: { owner, lease_until: new Date(now.getTime() + LEASE_DURATION_MS) } }
    );
    if (result.modifiedCount === 1) {
      let released = false;
      return async () => {
        if (released) return;
        released = true;
        const releaseResult = await collection.updateOne(
          { _id: LOCK_ID, owner },
          { $set: { lease_until: new Date(0) }, $unset: { owner: '' } }
        );
        if (releaseResult.matchedCount !== 1) {
          throw new Error('Road report submission lock was lost before release.');
        }
      };
    }
    await delay(RETRY_DELAY_MS);
  }

  const error = new Error('Timed out waiting for the road report submission lock.');
  error.code = 'ROAD_REPORT_SUBMISSION_LOCK_TIMEOUT';
  throw error;
};

module.exports = { acquireRoadReportSubmissionLock };
