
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

    const workerUid = String(req.body?.workerUid || "").trim();
    const projectId = String(req.body?.projectId || "").trim();
    const projectTitle = String(req.body?.projectTitle || "").trim();
    const amount = Number(req.body?.amount);
    const approvalNote = String(req.body?.approvalNote || "").trim();

    if (!workerUid || !projectId || !projectTitle ||
        !Number.isSafeInteger(amount) || amount <= 0 ||
        amount > 1000000 || !approvalNote) {
      return res.status(400).json({
        success: false,
        error: "Worker UID, project ID, title, valid amount and approval note are required."
      });
    }

    const db = admin.firestore();
    const userRef = db.collection("users").doc(workerUid);
    const userSnap = await userRef.get();

    if (!userSnap.exists) {
      return res.status(404).json({ success: false, error: "Worker account not found." });
    }

    const ledgerId = Buffer.from(workerUid + "|" + projectId)
      .toString("base64url")
      .replace(/[^A-Za-z0-9_-]/g, "");

    const earningRef = db.collection("workEarnings").doc(ledgerId);

    await db.runTransaction(async tx => {
      const existing = await tx.get(earningRef);

      if (existing.exists) {
        throw new Error("EARNING_ALREADY_RECORDED");
      }

      tx.create(earningRef, {
        uid: workerUid,
        projectId,
        projectTitle,
        amount,
        currency: "INR",
        status: "available",
        approved: true,
        approvalNote,
        approvedBy: decoded.uid,
        approvedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    });

    return res.status(201).json({
      success: true,
      message: "Approved work earning recorded.",
      earningId: ledgerId
    });

  } catch (error) {
    if (error.message === "EARNING_ALREADY_RECORDED") {
      return res.status(409).json({
        success: false,
        error: "Earning for this worker and project is already recorded."
      });
    }

    console.error("admin-credit-work-earning error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to record work earning."
    });
  }
};
