
const { initFirebase, methodGuard } = require("../firebase-helper");

module.exports = async function handler(req, res) {
  if (methodGuard(req, res)) return;

  try {
    const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ success: false, error: "Login required." });

    const admin = initFirebase();
    const decoded = await admin.auth().verifyIdToken(match[1]);
    const db = admin.firestore();

    const snap = await db.collection("workEarnings")
      .where("uid", "==", decoded.uid)
      .limit(200)
      .get();

    let available = 0, pending = 0, paid = 0, reserved = 0;
    const items = [];

    snap.forEach(doc => {
      const x = doc.data() || {};
      const amount = Number(x.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) return;

      if (x.status === "available" && x.approved === true) available += amount;
      else if (x.status === "pending" || x.status === "pending_review") pending += amount;
      else if (x.status === "withdrawal_pending" || x.status === "processing") reserved += amount;
      else if (x.status === "paid") paid += amount;

      items.push({
        id: doc.id,
        projectId: String(x.projectId || ""),
        projectTitle: String(x.projectTitle || ""),
        amount,
        status: String(x.status || "pending"),
        approvedAt: x.approvedAt?.toDate ? x.approvedAt.toDate().toISOString() : null
      });
    });

    items.sort((a, b) => String(b.approvedAt || "").localeCompare(String(a.approvedAt || "")));

    return res.status(200).json({
      success: true,
      currency: "INR",
      available: Math.round(available * 100) / 100,
      pending: Math.round(pending * 100) / 100,
      paid: Math.round(paid * 100) / 100,
      reserved: Math.round(reserved * 100) / 100,
      items: items.slice(0, 50)
    });
  } catch (error) {
    console.error("my-earnings error:", error);
    return res.status(500).json({ success: false, error: "Unable to load work earnings." });
  }
};
