const express = require("express");
const nunjucks = require("nunjucks");
const { nanoid } = require("nanoid");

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
app.use(express.static("public"));

// Хранение существующих таймеров
const DB = {
  timers: [
    {
      id: nanoid(),
      start: Date.now(),
      description: "Активный таймер",
      isActive: true,
    },
    {
      id: nanoid(),
      start: Date.now() - 1000,
      end: Date.now() - 500,
      duration: 2000,
      description: "Завершенный таймер",
      isActive: false,
    },
  ],
};

// Метод GET /api/timers?isActive=true|false
app.get("/api/timers", (req, res) => {
  const isActive = req.query.isActive === "true";
  const now = Date.now();

  const filteredTimers = DB.timers.filter((timer) => timer.isActive === isActive);

  //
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
app.post("/api/timers", (req, res) => {
  const { description } = req.body;

  if (!description) {
    return res.status(400).json({ error: "Timer`s description is required" });
  }

  const newTimer = {
    id: nanoid(),
    description,
    start: Date.now(),
    isActive: true,
    end: null,
    duration: null,
  };

  DB.timers.push(newTimer);

  // Ответ содержит id созданного таймера
  res.status(201).json({ id: newTimer.id });
});

// Метод POST /api/timers/:id/stop - остановка таймера
app.post("/api/timers/:id/stop", (req, res) => {
  const { id } = req.params;

  const timer = DB.timers.find((t) => t.id === id);

  if (!timer) {
    return res.status(404).json({ error: "Timer not found" });
  }

  if (!timer.isActive) {
    return res.status(400).json({ error: "Timer is already stopped" });
  }

  // Stop таймер
  const now = Date.now();
  timer.end = now;
  timer.duration = now - timer.start;
  timer.isActive = false;

  res.json({});
});

app.get("/", (req, res) => {
  res.render("index");
});

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`  Listening on http://localhost:${port}`);
});
