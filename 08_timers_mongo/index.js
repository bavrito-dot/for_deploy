require("dotenv").config();

const express = require("express");
const nunjucks = require("nunjucks");
const { nanoid } = require("nanoid");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");
const { connectToMongoDB, getDb } = require("./middleware/db-mongo-connect");
const requireAuth = require("./middleware/auth");
const userMiddleware = require("./middleware/user");
const initializeDatabase = require("./migrations/db-init");

const app = express();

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

// Хеширование пароля
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
  return { salt, hash };
}

// Проверка пароля
function verifyPassword(password, salt, hash) {
  const verifyHash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
  return hash === verifyHash;
}

// Создание ID сессии
function generateSessionId() {
  return crypto.randomBytes(32).toString("hex");
}

// Функция для создания сессии
async function createSession(user, res) {
  const sessionId = generateSessionId();
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 часа

  try {
    const db = getDb();
    await db.collection("sessions").insertOne({
      id: sessionId,
      userId: user.id,
      username: user.username,
      expires: expires,
    });

    // Устанавливаем cookie
    res.cookie("sessionId", sessionId, {
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000,
      sameSite: "strict",
    });

    return sessionId;
  } catch (error) {
    console.error("Error creating session:", error);
    throw error;
  }
}

// Middleware для добавления db в req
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
    const user = { id: userId, username };
    await createSession(user, res);

    res.redirect("/");
  } catch (error) {
    console.error("Signup error:", error);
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

    if (!user) {
      return res.render("index", {
        authError: "Invalid username or password",
        user: req.user,
      });
    }

    const isValid = verifyPassword(password, user.salt, user.hash);
    if (!isValid) {
      return res.render("index", {
        authError: "Invalid username or password",
        user: req.user,
      });
    }

    await createSession({ id: user.id, username: user.username }, res);

    res.redirect("/");
  } catch (error) {
    console.error("Login error:", error);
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

    const result = timers.map((timer) => {
      if (isActive) {
        return {
          id: timer.id,
          description: timer.description,
          start: parseInt(timer.start),
          progress: now - parseInt(timer.start),
        };
      } else {
        return {
          id: timer.id,
          description: timer.description,
          start: parseInt(timer.start),
          end: timer.end ? parseInt(timer.end) : null,
          duration: timer.duration ? parseInt(timer.duration) : null,
        };
      }
    });

    res.json(result);
  } catch (error) {
    console.error("Get timers error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Метод POST /api/timers - создание нового таймера
apiRouter.post("/timers", async (req, res) => {
  const { description } = req.body;
  const userId = req.user.id;

  if (!description || description.trim() === "") {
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

    res.status(201).json({ id: timerId });
  } catch (error) {
    console.error("Create timer error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/timers/:id/stop - остановка таймера
apiRouter.post("/timers/:id/stop", async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    const db = getDb();
    const timer = await db.collection("timers").findOne({ id });

    if (!timer) {
      return res.status(404).json({ error: "Timer not found" });
    }

    if (timer.userId !== userId) {
      return res.status(403).json({ error: "Access denied" });
    }

    if (!timer.isActive) {
      return res.status(400).json({ error: "Timer is already stopped" });
    }

    const now = Date.now();
    await db.collection("timers").updateOne(
      { id },
      {
        $set: {
          end: now,
          duration: now - parseInt(timer.start),
          isActive: false,
        },
      }
    );

    res.json({});
  } catch (error) {
    console.error("Stop timer error:", error);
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
    app.listen(port, () => {
      console.log(`  Listening on http://localhost:${port}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

// Запускаем сервер
startServer();
