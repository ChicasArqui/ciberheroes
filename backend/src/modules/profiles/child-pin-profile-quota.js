const { randomUUID } = require('node:crypto');

const COLLECTION = 'child_pin_profile';
const RESERVATION_MS = 30_000;
const EPOCH = new Date(0);

function createChildPinProfileQuota(collection, policy) {
  async function createIndexes() {
    await collection.createIndex({ expire: -1 }, { expireAfterSeconds: 0 });
    await collection.createIndex({ key: 1 }, { unique: true });
  }

  async function reserve(key) {
    const id = randomUUID();
    const now = new Date();
    const windowEnd = new Date(now.getTime() + policy.duration * 1000);
    const reservationEnd = new Date(now.getTime() + RESERVATION_MS);
    const activeWindow = { $gt: [{ $ifNull: ['$expire', EPOCH] }, now] };

    // Las verificaciones en curso ocupan un cupo, pero solo se cuentan al fallar.
    const reserveSlot = [
      { $set: {
        points: { $cond: [activeWindow, { $ifNull: ['$points', 0] }, 0] },
        expire: { $cond: [activeWindow, '$expire', windowEnd] },
        pending: { $cond: [
          activeWindow,
          { $filter: {
            input: { $ifNull: ['$pending', []] },
            as: 'attempt',
            cond: { $gt: ['$$attempt.expiresAt', now] }
          } },
          []
        ] }
      } },
      { $set: {
        pending: { $cond: [
          { $lt: [{ $add: ['$points', { $size: '$pending' }] }, policy.points] },
          { $concatArrays: [
            '$pending',
            [{ id, expiresAt: { $min: ['$expire', reservationEnd] } }]
          ] },
          '$pending'
        ] }
      } }
    ];

    const update = () => collection.findOneAndUpdate({ key }, reserveSlot, {
      upsert: true,
      returnDocument: 'after'
    });
    let window;
    try {
      window = await update();
    } catch (error) {
      // Dos solicitudes pueden intentar crear el primer contador a la vez.
      if (error.code !== 11000) throw error;
      window = await update();
    }

    if (window.points >= policy.points) {
      return {
        allowed: false,
        retryAfter: Math.max(1, Math.ceil((window.expire.getTime() - Date.now()) / 1000))
      };
    }
    if (!window.pending.some(attempt => attempt.id === id)) {
      return { allowed: false, retryAfter: 1 };
    }

    function activeReservation(now) {
      return {
        key,
        expire: { $gt: now },
        pending: { $elemMatch: { id, expiresAt: { $gt: now } } }
      };
    }

    return {
      allowed: true,
      async refund() {
        const result = await collection.updateOne(
          activeReservation(new Date()),
          { $pull: { pending: { id } } }
        );
        return result.modifiedCount === 1;
      },
      async recordFailure() {
        const now = new Date();
        const blockedUntil = new Date(now.getTime() + policy.blockDuration * 1000);
        await collection.updateOne(
          activeReservation(now),
          [
            { $set: {
              points: { $add: ['$points', 1] },
              pending: { $filter: {
                input: '$pending',
                as: 'attempt',
                cond: { $ne: ['$$attempt.id', id] }
              } }
            } },
            { $set: {
              expire: { $cond: [{ $eq: ['$points', policy.points] }, blockedUntil, '$expire'] }
            } }
          ]
        );
      }
    };
  }

  return { createIndexes, reserve };
}

module.exports = { COLLECTION, createChildPinProfileQuota };
