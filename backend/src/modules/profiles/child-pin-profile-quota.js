const { randomUUID } = require('node:crypto');

const COLLECTION = 'child_pin_profile';
const RESERVATION_MS = 30_000;
const EPOCH = new Date(0);

function createChildPinProfileQuota(collection, policy) {
  async function createIndexes() {
    await collection.createIndex({ expire: -1 }, { expireAfterSeconds: 0 });
    await collection.createIndex({ key: 1 }, { unique: true });
  }

  function afterNow(milliseconds) {
    return { $dateAdd: { startDate: '$$NOW', unit: 'millisecond', amount: milliseconds } };
  }

  function liveReservations() {
    return {
      $filter: {
        input: { $ifNull: ['$pending', []] },
        as: 'attempt',
        cond: { $gt: ['$$attempt.expiresAt', '$$NOW'] }
      }
    };
  }

  function refreshFailureWindow() {
    // En los documentos existentes, expire era también el fin de la ventana.
    const previousEnd = { $ifNull: ['$windowEndsAt', '$expire', EPOCH] };
    const activeWindow = { $gt: [previousEnd, '$$NOW'] };
    return {
      $set: {
        points: { $cond: [activeWindow, { $ifNull: ['$points', 0] }, 0] },
        windowEndsAt: { $cond: [activeWindow, previousEnd, afterNow(policy.duration * 1000)] },
        pending: liveReservations()
      }
    };
  }

  function refreshTtl() {
    // El TTL conserva el documento hasta que venza la última reserva vigente.
    return {
      $set: {
        expire: {
          $reduce: {
            input: '$pending',
            initialValue: '$windowEndsAt',
            in: { $max: ['$$value', '$$this.expiresAt'] }
          }
        }
      }
    };
  }

  async function reserve(key) {
    const id = randomUUID();

    // Las verificaciones en curso ocupan un cupo, pero solo se cuentan al fallar.
    const reserveSlot = [
      refreshFailureWindow(),
      { $set: {
        pending: { $cond: [
          { $lt: [{ $add: ['$points', { $size: '$pending' }] }, policy.points] },
          { $concatArrays: [
            '$pending',
            [{ id, expiresAt: afterNow(RESERVATION_MS) }]
          ] },
          '$pending'
        ] }
      } },
      refreshTtl()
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
        retryAfter: Math.max(1, Math.ceil((window.windowEndsAt.getTime() - Date.now()) / 1000))
      };
    }
    if (!window.pending.some(attempt => attempt.id === id)) {
      return { allowed: false, retryAfter: 1 };
    }

    const matchReservation = {
      key,
      $expr: {
        $in: [id, { $map: { input: liveReservations(), as: 'attempt', in: '$$attempt.id' } }]
      }
    };
    const removeReservation = {
      $filter: {
        input: liveReservations(),
        as: 'attempt',
        cond: { $ne: ['$$attempt.id', id] }
      }
    };

    return {
      allowed: true,
      async refund() {
        const result = await collection.updateOne(
          matchReservation,
          [{ $set: { pending: removeReservation } }, refreshTtl()]
        );
        return result.modifiedCount === 1;
      },
      async recordFailure() {
        const result = await collection.updateOne(
          matchReservation,
          [
            refreshFailureWindow(),
            { $set: {
              points: { $add: ['$points', 1] },
              pending: removeReservation
            } },
            { $set: {
              windowEndsAt: { $cond: [
                { $eq: ['$points', policy.points] },
                afterNow(policy.blockDuration * 1000),
                '$windowEndsAt'
              ] }
            } },
            refreshTtl()
          ]
        );
        return result.modifiedCount === 1;
      }
    };
  }

  return { createIndexes, reserve };
}

module.exports = { COLLECTION, createChildPinProfileQuota };
