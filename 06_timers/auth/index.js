const express = require("express");
const nunjucks = require("nunjucks");
const { nanoid } = require("nanoid");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");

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

// Хранение данных в памяти
const DB = {
  users: [],
  sessions: {},
  timers: [],
};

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

// Middleware для проверки аутентификации
function requireAuth(req, res, next) {
  const sessionId = req.cookies.sessionId;
  const session = DB.sessions[sessionId];

  if (!session || session.expires < Date.now()) {
    if (sessionId) {
      delete DB.sessions[sessionId];
    }
    return res.status(401).json({ error: "Unauthorized" });
  }

  req.user = session.user;
  next();
}

// Middleware для добавления пользователя в контекст шаблонов
app.use((req, res, next) => {
  const sessionId = req.cookies.sessionId;
  const session = DB.sessions[sessionId];

  if (session && session.expires > Date.now()) {
    req.user = session.user;
    res.locals.user = session.user;
  } else {
    if (sessionId) {
      delete DB.sessions[sessionId];
    }
    res.locals.user = null;
  }

  next();
});

// Страница входа/регистрации
app.get("/", (req, res) => {
  res.render("index", { authError: null });
});

// Регистрация
app.post("/signup", (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.render("index", {
      authError: "Username and password are required",
    });
  }

  // Проверяем, существует ли пользователь
  const existingUser = DB.users.find((u) => u.username === username);
  if (existingUser) {
    return res.render("index", {
      authError: "Username already exists",
    });
  }

  // Хешируем пароль
  const { salt, hash } = hashPassword(password);

  // Создаём пользователя
  const user = {
    id: nanoid(),
    username,
    salt,
    hash,
  };

  DB.users.push(user);

  // Создаём сессию
  const sessionId = generateSessionId();
  DB.sessions[sessionId] = {
    user: { id: user.id, username: user.username },
    expires: Date.now() + 24 * 60 * 60 * 1000, // 24 часа
  };

  // Устанавливаем cookie
  res.cookie("sessionId", sessionId, {
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: "strict",
  });

  res.redirect("/");
});

// Вход
app.post("/login", (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.render("index", {
      authError: "Username and password are required",
    });
  }

  // Ищем пользователя
  const user = DB.users.find((u) => u.username === username);
  if (!user) {
    return res.render("index", {
      authError: "Invalid username or password",
    });
  }

  // Проверяем пароль
  const isValid = verifyPassword(password, user.salt, user.hash);
  if (!isValid) {
    return res.render("index", {
      authError: "Invalid username or password",
    });
  }

  // Создаём сессию
  const sessionId = generateSessionId();
  DB.sessions[sessionId] = {
    user: { id: user.id, username: user.username },
    expires: Date.now() + 24 * 60 * 60 * 1000,
  };

  // Устанавливаем cookie
  res.cookie("sessionId", sessionId, {
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: "strict",
  });

  res.redirect("/");
});

// Выход
app.get("/logout", (req, res) => {
  const sessionId = req.cookies.sessionId;

  if (sessionId) {
    delete DB.sessions[sessionId];
    res.clearCookie("sessionId");
  }

  res.redirect("/");
});

// Метод GET /api/timers?isActive=true|false
app.get("/api/timers", requireAuth, (req, res) => {
  const isActive = req.query.isActive === "true";
  const now = Date.now();
  const userId = req.user.id;

  const filteredTimers = DB.timers.filter((timer) => timer.userId === userId && timer.isActive === isActive);

  const result = filteredTimers.map((timer) => {
    if (isActive) {
      return {
        id: timer.id,
        description: timer.description,
        start: timer.start,
        progress: now - timer.start,
      };
    } else {
      return {
        id: timer.id,
        description: timer.description,
        start: timer.start,
        end: timer.end,
        duration: timer.duration || timer.end - timer.start,
      };
    }
  });

  res.json(result);
});

// Метод POST /api/timers - создание нового таймера
app.post("/api/timers", requireAuth, (req, res) => {
  const { description } = req.body;
  const userId = req.user.id;

  if (!description || description.trim() === "") {
    return res.status(400).json({ error: "Timer description is required" });
  }

  const newTimer = {
    id: nanoid(),
    userId,
    description: description.trim(),
    start: Date.now(),
    isActive: true,
    end: null,
    duration: null,
  };

  DB.timers.push(newTimer);

  res.status(201).json({ id: newTimer.id });
});

// API: POST /api/timers/:id/stop - остановка таймера
app.post("/api/timers/:id/stop", requireAuth, (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  const timer = DB.timers.find((t) => t.id === id);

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
  timer.end = now;
  timer.duration = now - timer.start;
  timer.isActive = false;

  res.json({});
});

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`  Listening on http://localhost:${port}`);
});
