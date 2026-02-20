require("dotenv").config();

const express = require("express");
const nunjucks = require("nunjucks");
const { nanoid } = require("nanoid");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");
const requireAuth = require("../07_timers_pg/middleware/auth");
const userMiddleware = require("../07_timers_pg/middleware/user");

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

// Инициализация Knex
const knex = require("knex")({
  client: "pg",
  connection: {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  },
  migrations: {
    tableName: "knex_migrations",
    directory: "./migrations",
  },
});

// Функция для выполнения миграций
async function runMigrations() {
  try {
    // Проверяем существование таблицы migrations
    const hasMigrationsTable = await knex.schema.hasTable("knex_migrations");

    if (!hasMigrationsTable) {
      console.log("Running initial migrations...");
      await knex.migrate.latest();
      console.log("Migrations completed successfully");
    } else {
      console.log("Checking for pending migrations...");
      await knex.migrate.latest();
      console.log("Migrations up to date");
    }
  } catch (error) {
    console.error("Error running migrations:", error);
    process.exit(1);
  }
}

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
  const expires = Date.now() + 24 * 60 * 60 * 1000; // 24 часа

  try {
    await knex("sessions").insert({
      id: sessionId,
      userId: user.id, // camelCase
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

// Запускаем миграции при старте
runMigrations()
  .then(() => {
    console.log("Migrations done");
  })
  .catch((error) => {
    console.error("Database setup error:", error);
    process.exit(1);
  });

app.use(userMiddleware);

// Создаём router's
const authRouter = express.Router();
const apiRouter = express.Router();

// Authentication router
authRouter.get("/", (req, res) => {
  res.render("index", { authError: null });
});

authRouter.post("/signup", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.render("index", {
      authError: "Username and password are required",
    });
  }

  try {
    const existingUser = await knex("users").where("username", username).first();

    if (existingUser) {
      return res.render("index", {
        authError: "Username already exists",
      });
    }

    // Хешируем пароль
    const { salt, hash } = hashPassword(password);

    // Создаём пользователя
    const userId = nanoid();
    await knex("users").insert({
      id: userId,
      username,
      salt,
      hash,
    });

    // Создаём сессию
    const user = { id: userId, username };
    await createSession(user, res);

    res.redirect("/");
  } catch (error) {
    console.error("Signup error:", error);
    res.render("index", {
      authError: "An error occurred during signup",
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
    const user = await knex("users").where("username", username).first();

    if (!user) {
      return res.render("index", {
        authError: "Invalid username or password",
      });
    }

    const isValid = verifyPassword(password, user.salt, user.hash);
    if (!isValid) {
      return res.render("index", {
        authError: "Invalid username or password",
      });
    }

    await createSession({ id: user.id, username: user.username }, res);

    res.redirect("/");
  } catch (error) {
    console.error("Login error:", error);
    res.render("index", {
      authError: "An error occurred during login",
    });
  }
});

authRouter.get("/logout", async (req, res) => {
  const sessionId = req.cookies.sessionId;

  if (sessionId) {
    try {
      await knex("sessions").where("id", sessionId).del();
    } catch (error) {
      console.error("Logout error:", error);
    }
    res.clearCookie("sessionId");
  }

  res.redirect("/");
});

// API router
// // Метод GET /api/timers?isActive=true|false
apiRouter.get("/timers", requireAuth, async (req, res) => {
  const isActive = req.query.isActive === "true";
  const now = Date.now();
  const userId = req.user.id;

  try {
    const timers = await knex("timers").where("userId", userId).andWhere("isActive", isActive).orderBy("start", "desc");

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
apiRouter.post("/timers", requireAuth, async (req, res) => {
  const { description } = req.body;
  const userId = req.user.id;

  if (!description || description.trim() === "") {
    return res.status(400).json({ error: "Timer description is required" });
  }

  try {
    const timerId = nanoid();

    await knex("timers").insert({
      id: timerId,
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
apiRouter.post("/timers/:id/stop", requireAuth, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    const timer = await knex("timers").where("id", id).first();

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
    await knex("timers")
      .where("id", id)
      .update({
        end: now,
        duration: now - parseInt(timer.start),
        isActive: false,
      });

    res.json({});
  } catch (error) {
    console.error("Stop timer error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Подключаем роутеры
app.use("/", authRouter);
app.use("/api", requireAuth, apiRouter);

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`  Listening on http://localhost:${port}`);
});
