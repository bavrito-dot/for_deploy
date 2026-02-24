require("dotenv").config();

const express = require("express");
const nunjucks = require("nunjucks");
const { nanoid } = require("nanoid");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");
const WebSocket = require("ws");
const http = require("http");
const { connectToMongoDB, getDb } = require("./middleware/db-mongo-connect");
const requireAuth = require("./middleware/auth");
const userMiddleware = require("./middleware/user");
const initializeDatabase = require("./migrations/db-init");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

nunjucks.configure("views", {
  autoescape: true,
  express: app,
  tags: {
    blockStart: "[%",
    blockEnd: "%]",
    variableStart: "[[",
    variableEnd: "]]",
    commentStart: "[#",
    commentEnd: "#]",
  },
});

app.set("view engine", "njk");

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));
app.use(cookieParser());

// Хранилище подключений WebSocket
const userConnections = new Map();

// Функция для отправки сообщений пользователю
function sendToUser(userId, message) {
  const connections = userConnections.get(userId);
  if (connections) {
    const messageStr = JSON.stringify(message);
    connections.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(messageStr);
      }
    });
  }
}

// Функция для отправки обновленных таймеров после изменений
async function notifyTimersUpdate(userId) {
  const allTimers = await getAllTimers(userId);
  sendToUser(userId, {
    type: "all_timers",
    timers: allTimers,
  });
}

// Функция для валидации сессии по cookie
async function validateSession(cookieHeader) {
  if (!cookieHeader) return null;

  const cookies = {};
  cookieHeader.split(";").forEach((cookie) => {
    const parts = cookie.split("=");
    const name = parts[0].trim();
    const value = parts[1]?.trim();
    if (name && value) {
      cookies[name] = value;
    }
  });

  const sessionId = cookies.sessionId;
  if (!sessionId) return null;

  const db = getDb();
  const session = await db.collection("sessions").findOne({ id: sessionId });

  if (!session || new Date(session.expires) < new Date()) {
    return null;
  }

  return session;
}

// Функция для форматирования таймера
function formatTimer(timer, now = null) {
  const base = {
    id: timer.id,
    description: timer.description,
    start: parseInt(timer.start),
  };

  if (timer.isActive && now) {
    return {
      ...base,
      progress: now - parseInt(timer.start),
      isActive: true,
    };
  } else {
    return {
      ...base,
      end: timer.end ? parseInt(timer.end) : null,
      duration: timer.duration ? parseInt(timer.duration) : null,
      isActive: timer.isActive,
    };
  }
}

// Функция для получения всех таймеров пользователя
async function getAllTimers(userId) {
  try {
    const db = getDb();
    const timers = await db.collection("timers").find({ userId }).sort({ start: -1 }).toArray();

    return timers.map((timer) => formatTimer(timer));
  } catch (error) {
    console.error("Error getting timers:", error);
    return [];
  }
}

// Функция для получения активных таймеров
async function getActiveTimersWithProgress(userId) {
  try {
    const db = getDb();
    const now = Date.now();
    const timers = await db.collection("timers").find({ userId, isActive: true }).toArray();

    return timers.map((timer) => formatTimer(timer, now));
  } catch (error) {
    console.error("Error getting active timers:", error);
    return [];
  }
}

// Функция для проверки описания таймера
function validateDescription(description) {
  return description && description.trim() !== "";
}

// WEBSOCKET
wss.on("connection", async (ws, req) => {
  try {
    const session = await validateSession(req.headers.cookie);
    if (!session) {
      ws.close();
      return;
    }

    const userId = session.userId;

    if (!userConnections.has(userId)) {
      userConnections.set(userId, new Set());
    }
    userConnections.get(userId).add(ws);
    ws.userId = userId;

    const allTimers = await getAllTimers(userId);
    ws.send(
      JSON.stringify({
        type: "all_timers",
        timers: allTimers,
      })
    );

    ws.on("close", () => {
      const connections = userConnections.get(userId);
      if (connections) {
        connections.delete(ws);
        if (connections.size === 0) {
          userConnections.delete(userId);
        }
      }
    });

    ws.on("error", () => {});
  } catch (error) {
    ws.close();
  }
});

// Периодическая отправка активных таймеров
setInterval(async () => {
  for (const [userId, connections] of userConnections.entries()) {
    if (connections.size > 0) {
      try {
        const activeTimers = await getActiveTimersWithProgress(userId);
        const message = JSON.stringify({
          type: "active_timers",
          timers: activeTimers,
        });

        connections.forEach((ws) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(message);
          }
        });
      } catch (error) {
        console.error(`Error sending active timers to user ${userId}:`, error);
      }
    }
  }
}, 1000);

// Аутентификация

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  const verifyHash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
  return hash === verifyHash;
}

function generateSessionId() {
  return crypto.randomBytes(32).toString("hex");
}

async function createSession(user, res) {
  const sessionId = generateSessionId();
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const db = getDb();
  await db.collection("sessions").insertOne({
    id: sessionId,
    userId: user.id,
    username: user.username,
    expires: expires,
  });

  res.cookie("sessionId", sessionId, {
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: "strict",
  });

  return sessionId;
}

// Middleware

app.use((req, res, next) => {
  req.db = getDb();
  next();
});

app.use(userMiddleware);

// Создаём router's

const authRouter = express.Router();
const apiRouter = express.Router();

// Authentication router
authRouter.get("/", (req, res) => {
  res.render("index", { authError: null, user: req.user });
});

authRouter.post("/signup", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.render("index", {
      authError: "Username and password are required",
    });
  }

  try {
    const db = getDb();
    const existingUser = await db.collection("users").findOne({ username });

    if (existingUser) {
      return res.render("index", {
        authError: "Username already exists",
        user: req.user,
      });
    }

    // Хешируем пароль
    const { salt, hash } = hashPassword(password);

    // Создаём пользователя
    const userId = nanoid();
    await db.collection("users").insertOne({
      _id: userId,
      id: userId,
      username,
      salt,
      hash,
    });

    // Создаем сессию
    await createSession({ id: userId, username }, res);
    res.redirect("/");
  } catch (error) {
    res.render("index", {
      authError: "An error occurred during signup",
      user: req.user,
    });
  }
});

authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.render("index", {
      authError: "Username and password are required",
    });
  }

  try {
    const db = getDb();
    const user = await db.collection("users").findOne({ username });

    if (!user || !verifyPassword(password, user.salt, user.hash)) {
      return res.render("index", {
        authError: "Invalid username or password",
        user: req.user,
      });
    }

    await createSession({ id: user.id, username: user.username }, res);
    res.redirect("/");
  } catch (error) {
    res.render("index", {
      authError: "An error occurred during login",
      user: req.user,
    });
  }
});

authRouter.get("/logout", async (req, res) => {
  const sessionId = req.cookies.sessionId;

  if (sessionId) {
    try {
      const db = getDb();
      await db.collection("sessions").deleteOne({ id: sessionId });
    } catch (error) {
      console.error("Logout error:", error);
    }
    res.clearCookie("sessionId");
  }

  res.redirect("/");
});

// API router
// Метод GET /api/timers?isActive=true|false
apiRouter.get("/timers", async (req, res) => {
  const isActive = req.query.isActive === "true";
  const now = Date.now();
  const userId = req.user.id;

  try {
    const db = getDb();
    const timers = await db.collection("timers").find({ userId, isActive }).sort({ start: -1 }).toArray();

    const result = timers.map((timer) => formatTimer(timer, isActive ? now : null));

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// Метод POST /api/timers - создание нового таймера
apiRouter.post("/timers", async (req, res) => {
  const { description } = req.body;
  const userId = req.user.id;

  if (!validateDescription(description)) {
    return res.status(400).json({ error: "Timer description is required" });
  }

  try {
    const timerId = nanoid();
    const db = getDb();

    await db.collection("timers").insertOne({
      id: timerId,
      _id: timerId,
      userId: userId,
      description: description.trim(),
      start: Date.now(),
      isActive: true,
    });

    await notifyTimersUpdate(userId);

    res.status(201).json({ id: timerId });
  } catch (error) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/timers/:id/stop - остановка таймера
apiRouter.post("/timers/:id/stop", async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    const db = getDb();
    const timer = await db.collection("timers").findOne({ id, userId });

    if (!timer) {
      return res.status(404).json({ error: "Timer not found" });
    }

    if (!timer.isActive) {
      return res.status(400).json({ error: "Timer is already stopped" });
    }

    const now = Date.now();
    await db.collection("timers").updateOne(
      { id, userId },
      {
        $set: {
          end: now,
          duration: now - parseInt(timer.start),
          isActive: false,
        },
      }
    );

    await notifyTimersUpdate(userId);

    res.json({});
  } catch (error) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// Подключаем роутеры
app.use("/", authRouter);
app.use("/api", requireAuth, apiRouter);

// Функция запуска сервера
async function startServer() {
  try {
    // Миграции
    console.log("Step 1: Initializing database...");
    await initializeDatabase();

    // Подключение к БД
    console.log("Step 2: Connecting to MongoDB...");
    await connectToMongoDB();

    // Запуск сервера
    console.log("Step 3: Starting server...");
    const port = process.env.PORT || 3000;
    server.listen(port, () => {
      console.log(`Server running on http://localhost:${port}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
