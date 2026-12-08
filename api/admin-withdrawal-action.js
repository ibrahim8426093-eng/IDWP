
const { initFirebase, methodGuard } = require("../firebase-helper");

module.exports = async function handler(req, res) {
  if (methodGuard(req, res)) return;

  try {
    const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ success: false, error: "Login required." });

    const admin = initFirebase();
    const decoded = await admin.auth().verifyIdToken(match[1]);

    const allowed = String(process.env.IDWP_ADMIN_UIDS || "")
      .split(",").map(x => x.trim()).filter(Boolean);

    if (!allowed.includes(decoded.uid)) {
      return res.status(403).json({ success: false, error: "Admin access required." });
    }

    const requestId = String(req.body?.requestId || "").trim();
    const action = String(req.body?.action || "").trim();

    if (!requestId || !["approve", "reject", "mark-paid"].includes(action)) {
      return res.status(400).json({
        success: false,
        error: "Valid requestId and action are required."
      });
    }

    const db = admin.firestore();
    const requestRef = db.collection("withdrawalRequests").doc(requestId);
    const mirrorRef = db.collection("withdrawals").doc(requestId);

    await db.runTransaction(async tx => {
      const requestSnap = await tx.get(requestRef);

      if (!requestSnap.exists) throw new Error("REQUEST_NOT_FOUND");

      const request = requestSnap.data();

      if (request.status === "paid" || request.status === "rejected") {
        throw new Error("REQUEST_FINALIZED");
      }

      const ledgerQuery = db.collection("workEarnings")
        .where("uid", "==", request.uid)
        .where("withdrawalId", "==", requestId);

      const ledgerSnap = await tx.get(ledgerQuery);
      const now = admin.firestore.FieldValue.serverTimestamp();

      if (action === "reject") {
        ledgerSnap.forEach(doc => {
          tx.update(doc.ref, {
            status: "available",
            withdrawalId: admin.firestore.FieldValue.delete(),
            updatedAt: now
          });
        });

      } else if (action === "mark-paid") {
        if (request.status !== "processing") {
          throw new Error("APPROVE_BEFORE_PAID");
        }

        ledgerSnap.forEach(doc => {
          tx.update(doc.ref, {
            status: "paid",
            paidAt: now,
            updatedAt: now
          });
        });
      }

      const nextStatus =
        action === "approve" ? "processing" :
        action === "reject" ? "rejected" : "paid";

      const patch = {
        status: nextStatus,
        updatedAt: now,
        reviewedBy: decoded.uid
      };

      tx.update(requestRef, patch);
      tx.set(mirrorRef, patch, { merge: true });

      tx.set(
        db.collection("users").doc(request.uid)
          .collection("withdrawals").doc(requestId),
        patch,
        { merge: true }
      );
    });

    return res.status(200).json({
      success: true,
      status:
        action === "approve" ? "processing" :
        action === "reject" ? "rejected" : "paid",
      message: action === "mark-paid"
        ? "Marked paid. Only use after the actual transfer is complete."
        : "Withdrawal status updated."
    });

  } catch (error) {
    if (error.message === "REQUEST_NOT_FOUND") {
      return res.status(404).json({ success: false, error: "Withdrawal request not found." });
    }

    if (error.message === "REQUEST_FINALIZED") {
      return res.status(409).json({ success: false, error: "This request is already finalized." });
    }

    if (error.message === "APPROVE_BEFORE_PAID") {
      return res.status(400).json({
        success: false,
        error: "Approve the request before marking it paid."
      });
    }

    console.error("admin-withdrawal-action error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to update withdrawal request."
    });
  }
};
