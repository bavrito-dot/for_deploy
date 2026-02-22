const { getDb } = require("./db-mongo-connect");

module.exports = async (req, res, next) => {
  const sessionId = req.cookies.sessionId;

  if (!sessionId) {
    req.user = null;
    return next();
  }

  try {
    const db = getDb();
    const session = await db.collection("sessions").findOne({
      id: sessionId,
      expires: { $gt: new Date() },
    });

    if (!session) {
      req.user = null;
      res.clearCookie("sessionId");
      return next();
    }

    req.user = {
      id: session.userId,
      username: session.username,
    };

    next();
  } catch (error) {
    console.error("Error in user middleware:", error);
    req.user = null;
    next();
  }
};
