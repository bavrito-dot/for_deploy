// Middleware для проверки аутентификации

const knex = require("./index");

async function requireAuth(req, res, next) {
  const sessionId = req.cookies.sessionId;

  if (!sessionId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const session = await knex("sessions").where("id", sessionId).andWhere("expires", ">", Date.now()).first();

    if (!session) {
      await knex("sessions").where("id", sessionId).del();
      res.clearCookie("sessionId");
      return res.status(401).json({ error: "Unauthorized" });
    }

    req.user = { id: session.userId, username: session.username };
    next();
  } catch (error) {
    console.error("Auth middleware error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

module.exports = requireAuth;
