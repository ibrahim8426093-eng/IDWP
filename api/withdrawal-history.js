
const { initFirebase, methodGuard } = require("../firebase-helper");

module.exports = async function handler(req, res) {
  if (methodGuard(req, res)) return;

  try {
    const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ success: false, error: "Login required." });

    const admin = initFirebase();
    const decoded = await admin.auth().verifyIdToken(match[1]);
    const db = admin.firestore();

    const snap = await db.collection("withdrawalRequests")
      .where("uid", "==", decoded.uid)
      .limit(50)
      .get();

    const withdrawals = [];

    snap.forEach(doc => {
      const x = doc.data() || {};
      withdrawals.push({
        requestId: doc.id,
        amount: Number(x.amount || 0),
        upiId: String(x.upiId || ""),
        status: String(x.status || "pending"),
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : null,
        updatedAt: x.updatedAt?.toDate ? x.updatedAt.toDate().toISOString() : null
      });
    });

    withdrawals.sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );

    return res.status(200).json({ success: true, withdrawals });
  } catch (error) {
    console.error("withdrawal-history error:", error);
    return res.status(500).json({ success: false, error: "Unable to load withdrawal history." });
  }
};
