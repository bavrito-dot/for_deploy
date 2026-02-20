// Middleware для добавления пользователя в контекст шаблонов
const knex = require("./index");

async function userMiddleware(req, res, next) {
  const sessionId = req.cookies.sessionId;

  if (sessionId) {
    try {
      const session = await knex("sessions").where("id", sessionId).andWhere("expires", ">", Date.now()).first();

      if (session) {
        req.user = { id: session.userId, username: session.username };
        res.locals.user = { id: session.userId, username: session.username };
      } else {
        await knex("sessions").where("id", sessionId).del();
        res.clearCookie("sessionId");
        res.locals.user = null;
      }
    } catch (error) {
      console.error("Error in user middleware:", error);
      res.locals.user = null;
    }
  } else {
    res.locals.user = null;
  }

  next();
}

module.exports = userMiddleware;
