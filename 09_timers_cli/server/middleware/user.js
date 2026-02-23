module.exports = async (req, res, next) => {
  // Получаем sessionId из из хидера или GET-параметра
  const sessionId = req.headers["x-session-id"] || req.query.sessionId;

  if (!sessionId) {
    // Если нет sessionId, пользователь не авторизован
    req.user = null;
    return next();
  }

  try {
    const db = req.db;

    // Ищем сессию в базе данных
    const session = await db.collection("sessions").findOne({
      id: sessionId,
    });

    if (!session) {
      req.user = null;
      return next();
    }

    // Ищем пользователя по данным из сессии
    const user = await db.collection("users").findOne({
      id: session.userId,
    });

    if (!user) {
      req.user = null;
      return next();
    }

    // Добавляем информацию о пользователе в req
    req.user = {
      id: user.id,
      username: user.username,
    };

    next();
  } catch (error) {
    console.error("User middleware error:", error);
    req.user = null;
    next();
  }
};
