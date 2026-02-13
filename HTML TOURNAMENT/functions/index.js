/**
 * ArenaRoyale X - Cloud Functions
 * ALL financial operations server-side. No client-side wallet manipulation.
 */

const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const db = admin.database();

function createAuditLog(adminId, affectedUserId, action, oldDeposit, newDeposit, oldWinning, newWinning) {
  return db.ref('auditLogs').push({
    adminId,
    affectedUserId,
    action,
    oldDeposit: oldDeposit ?? 0,
    newDeposit: newDeposit ?? 0,
    oldWinning: oldWinning ?? 0,
    newWinning: newWinning ?? 0,
    timestamp: Date.now()
  });
}

// On user registration - create user record with wallet init
exports.onAuthCreate = functions.auth.user().onCreate(async (user) => {
  const email = user.email || '';
  const mobile = email.replace(/@arenaroyalex\.app$/, '').replace(/@.*$/, '');
  await db.ref(`users/${user.uid}`).set({
    mobile: mobile || user.uid,
    role: 'user',
    depositWallet: 0,
    winningWallet: 0,
    createdAt: admin.database.ServerValue.TIMESTAMP,
    banned: false,
    stats: { tournamentsJoined: 0, tournamentsWon: 0 }
  });
  return null;
});

// Approve deposit - credit deposit wallet
exports.approveDeposit = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required');
  const uid = context.auth.uid;
  const userSnap = await db.ref(`users/${uid}`).once('value');
  const user = userSnap.val();
  if (!user || user.role !== 'super_admin') throw new functions.https.HttpsError('permission-denied', 'Admin only');

  const { requestId } = data;
  if (!requestId) throw new functions.https.HttpsError('invalid-argument', 'Missing requestId');

  const reqSnap = await db.ref(`depositRequests/${requestId}`).once('value');
  const req = reqSnap.val();
  if (!req) throw new functions.https.HttpsError('not-found', 'Request not found');
  if (req.status !== 'pending') throw new functions.https.HttpsError('failed-precondition', 'Already processed');

  const targetUid = req.userId;
  const amount = Number(req.amount) || 0;
  if (amount <= 0) throw new functions.https.HttpsError('invalid-argument', 'Invalid amount');

  const userRef = db.ref(`users/${targetUid}`);
  const result = await userRef.transaction((u) => {
    if (!u) return undefined;
    const oldDeposit = u.depositWallet ?? 0;
    const newDeposit = oldDeposit + amount;
    return { ...u, depositWallet: newDeposit };
  });

  if (result.committed) {
    await db.ref(`depositRequests/${requestId}/status`).set('approved');
    const newD = result.snapshot.val()?.depositWallet ?? 0;
    await createAuditLog(uid, targetUid, 'deposit_approve', newD - amount, newD, null, null);
  }
  return { success: true };
});

// Mark withdrawal paid - deduct winning wallet
exports.markWithdrawPaid = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required');
  const uid = context.auth.uid;
  const userSnap = await db.ref(`users/${uid}`).once('value');
  const user = userSnap.val();
  if (!user || user.role !== 'super_admin') throw new functions.https.HttpsError('permission-denied', 'Admin only');

  const { requestId } = data;
  if (!requestId) throw new functions.https.HttpsError('invalid-argument', 'Missing requestId');

  const reqSnap = await db.ref(`withdrawRequests/${requestId}`).once('value');
  const req = reqSnap.val();
  if (!req) throw new functions.https.HttpsError('not-found', 'Request not found');
  if (req.status === 'paid') throw new functions.https.HttpsError('failed-precondition', 'Already paid');

  const targetUid = req.userId;
  const amount = Number(req.amount) || 0;
  if (amount <= 0) throw new functions.https.HttpsError('invalid-argument', 'Invalid amount');

  const userRef = db.ref(`users/${targetUid}`);
  const result = await userRef.transaction((u) => {
    if (!u) return undefined;
    const oldWinning = u.winningWallet ?? 0;
    if (oldWinning < amount) return undefined;
    return { ...u, winningWallet: oldWinning - amount };
  });

  if (result.committed) {
    await db.ref(`withdrawRequests/${requestId}/status`).set('paid');
    const snap = result.snapshot.val();
    const oldW = snap?.winningWallet ?? 0;
    await createAuditLog(uid, targetUid, 'withdraw_paid', null, null, oldW, oldW - amount);
  } else {
    throw new functions.https.HttpsError('failed-precondition', 'Insufficient balance');
  }
  return { success: true };
});

// Join tournament - deduct deposit wallet, increment slots
exports.joinTournament = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required');
  const uid = context.auth.uid;
  const { tournamentId } = data;
  if (!tournamentId) throw new functions.https.HttpsError('invalid-argument', 'Missing tournamentId');

  const tSnap = await db.ref(`tournaments/${tournamentId}`).once('value');
  const t = tSnap.val();
  if (!t || t.cancelled) throw new functions.https.HttpsError('failed-precondition', 'Tournament not available');
  const entryFee = Number(t.entryFee) || 0;
  const slotCount = Number(t.slotCount) || 50;
  const slotsFilled = Number(t.slotsFilled) || 0;
  if (slotsFilled >= slotCount) throw new functions.https.HttpsError('resource-exhausted', 'Tournament full');

  const userRef = db.ref(`users/${uid}`);
  const tourRef = db.ref(`tournaments/${tournamentId}`);
  const userResult = await userRef.transaction((u) => {
    if (!u || u.banned) return undefined;
    const deposit = u.depositWallet ?? 0;
    if (deposit < entryFee) return undefined;
    const joined = (u.stats?.tournamentsJoined || 0) + 1;
    return {
      ...u,
      depositWallet: deposit - entryFee,
      stats: { ...(u.stats || {}), tournamentsJoined: joined }
    };
  });
  if (!userResult.committed) throw new functions.https.HttpsError('failed-precondition', 'Insufficient balance');

  const tourResult = await tourRef.transaction((t) => {
    if (!t || t.cancelled) return undefined;
    const filled = (t.slotsFilled || 0) + 1;
    const total = t.slotCount || 50;
    if (filled > total) return undefined;
    return { ...t, slotsFilled: filled };
  });
  if (!tourResult.committed) {
    await userRef.transaction((u) => {
      if (!u) return undefined;
      const deposit = u.depositWallet ?? 0;
      const joined = (u.stats?.tournamentsJoined || 1) - 1;
      return { ...u, depositWallet: deposit + entryFee, stats: { ...(u.stats || {}), tournamentsJoined: Math.max(0, joined) } };
    });
    throw new functions.https.HttpsError('resource-exhausted', 'Tournament full');
  }
  return { success: true };
});
