module.exports = (req, res, next) => {
  // Получаем sessionId из из хидера или GET-параметра
  const sessionId = req.headers["x-session-id"] || req.query.sessionId;

  if (!sessionId) {
    return res.status(401).json({ error: "Unauthorized: No session ID provided" });
  }

  if (!req.user) {
    return res.status(401).json({ error: "Unauthorized: Invalid session" });
  }

  next();
};
