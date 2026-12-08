
const { initFirebase, methodGuard } = require("../firebase-helper");

module.exports = async function handler(req, res) {
  if (methodGuard(req, res)) return;

  try {
    const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ success: false, error: "Please log in again." });

    const admin = initFirebase();
    const decoded = await admin.auth().verifyIdToken(match[1]);
    const db = admin.firestore();

    const amount = Number(req.body?.amount);
    const upiId = String(req.body?.upiId || "").trim();

    if (!Number.isSafeInteger(amount) || amount < 100) {
      return res.status(400).json({ success: false, error: "Minimum withdrawal amount is ₹100." });
    }

    if (!/^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/.test(upiId)) {
      return res.status(400).json({ success: false, error: "Please enter a valid UPI ID." });
    }

    const requestRef = db.collection("withdrawalRequests").doc();
    const withdrawalRef = db.collection("withdrawals").doc(requestRef.id);
    const userHistoryRef = db.collection("users").doc(decoded.uid)
      .collection("withdrawals").doc(requestRef.id);

    const ledgerQuery = db.collection("workEarnings")
      .where("uid", "==", decoded.uid)
      .where("status", "==", "available");

    await db.runTransaction(async tx => {
      const ledgerSnap = await tx.get(ledgerQuery);
      const eligible = [];
      let available = 0;

      ledgerSnap.forEach(doc => {
        const x = doc.data() || {};
        const value = Number(x.amount || 0);

        if (x.approved === true && Number.isSafeInteger(value) && value > 0) {
          eligible.push({ ref: doc.ref, amount: value });
          available += value;
        }
      });

      if (available < amount) throw new Error("INSUFFICIENT_WORK_BALANCE");

      let remaining = amount;
      const allocations = [];

      for (const item of eligible) {
        if (remaining <= 0) break;

        const take = Math.min(item.amount, remaining);
        allocations.push({
          ref: item.ref,
          originalAmount: item.amount,
          take
        });
        remaining -= take;
      }

      if (remaining !== 0) throw new Error("INSUFFICIENT_WORK_BALANCE");

      const now = admin.firestore.FieldValue.serverTimestamp();

      const base = {
        uid: decoded.uid,
        amount,
        upiId,
        status: "pending",
        paymentProvider: "MANUAL_REVIEW_REQUIRED",
        createdAt: now,
        updatedAt: now
      };

      tx.set(requestRef, base);
      tx.set(withdrawalRef, base);
      tx.set(userHistoryRef, base);

      allocations.forEach(a => {
        if (a.take === a.originalAmount) {
          tx.update(a.ref, {
            status: "withdrawal_pending",
            withdrawalId: requestRef.id,
            reservedAt: now,
            updatedAt: now
          });
        } else {
          const reservedRef = db.collection("workEarnings").doc();

          tx.update(a.ref, {
            amount: a.originalAmount - a.take,
            updatedAt: now
          });

          tx.set(reservedRef, {
            uid: decoded.uid,
            projectId: "",
            projectTitle: "Reserved withdrawal allocation",
            amount: a.take,
            status: "withdrawal_pending",
            approved: true,
            withdrawalId: requestRef.id,
            sourceEarningId: a.ref.id,
            createdAt: now,
            updatedAt: now
          });
        }
      });
    });

    return res.status(200).json({
      success: true,
      message: "Withdrawal request submitted for manual review.",
      requestId: requestRef.id,
      status: "pending"
    });

  } catch (error) {
    console.error("request-withdrawal error:", error);

    if (error.message === "INSUFFICIENT_WORK_BALANCE") {
      return res.status(400).json({
        success: false,
        error: "Insufficient approved project earnings. Referral or package balances cannot be withdrawn."
      });
    }

    return res.status(500).json({
      success: false,
      error: "Unable to submit withdrawal request."
    });
  }
};
