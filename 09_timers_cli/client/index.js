require("dotenv").config();
const os = require("os");
const path = require("path");
const fs = require("fs").promises;
const axios = require("axios");
const inquirer = require("inquirer");
const Table = require("cli-table");

const homeDir = os.homedir();
const isWindows = os.type().match(/windows/i);
const sessionFileName = path.join(homeDir, `${isWindows ? "_" : "."}sb-timers-session`);

// Базовый URL API
const API_URL = process.env.SERVER;

// Функция для сохранения sessionId
async function saveSessionId(sessionId) {
  await fs.writeFile(sessionFileName, sessionId, "utf8");
}

// Функция для чтения sessionId
async function getSessionId() {
  try {
    return await fs.readFile(sessionFileName, "utf8");
  } catch (error) {
    return null;
  }
}

// Функция для удаления sessionId
async function removeSessionId() {
  try {
    await fs.unlink(sessionFileName);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Error removing session file:", error.message);
    }
  }
}

// Функция для форматирования длительности
function formatDuration(ms) {
  if (!ms) return "00:00";

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    const remainingMinutes = minutes % 60;
    const remainingSeconds = seconds % 60;
    return `${hours.toString().padStart(2, "0")}:${remainingMinutes
      .toString()
      .padStart(2, "0")}:${remainingSeconds.toString().padStart(2, "0")}`;
  } else {
    const remainingSeconds = seconds % 60;
    return `${minutes.toString().padStart(2, "0")}:${remainingSeconds.toString().padStart(2, "0")}`;
  }
}

// Функция для таблицы таймеров
function printTimersTable(timers) {
  if (!timers || timers.length === 0) {
    return;
  }

  // Создаём таблицу
  const table = new Table({
    head: ["ID", "Task", "Time"],
    colWidths: [10, 30, 10],
    style: {
      head: ["cyan"],
      border: ["gray"],
    },
  });

  // Добавляем строки
  timers.forEach((timer) => {
    const time = timer.progress ? formatDuration(timer.progress) : formatDuration(timer.duration);

    table.push([timer.id, timer.description, time]);
  });

  // Выводим таблицу
  console.log(table.toString());
}

// Команды
async function main() {
  const command = process.argv[2];

  if (!command) {
    console.log("Usage: node index.js <command>");
    console.log("Commands:");
    console.log("  signup              - Register new user");
    console.log("  login               - Login existing user");
    console.log("  logout              - Logout current user");
    console.log("  start <description> - Start new timer");
    console.log("  stop <id>           - Stop timer by ID");
    console.log("  status              - Show all active timers");
    console.log("  status <id>         - Show specific timer");
    console.log("  status old          - Show all completed timers");
    return;
  }

  try {
    switch (command) {
      case "signup":
        await handleSignup();
        break;
      case "login":
        await handleLogin();
        break;
      case "logout":
        await handleLogout();
        break;
      case "start":
        await handleStart();
        break;
      case "stop":
        await handleStop();
        break;
      case "status":
        await handleStatus();
        break;
      default:
        console.log(`Unknown command: ${command}`);
    }
  } catch (error) {
    if (error.response) {
      // Ошибка от сервера
      console.log(error.response.data.error || "Server error");
    } else if (error.request) {
      // Ошибка соединения
      console.log("Cannot connect to server. Make sure the server is running.");
    } else {
      // Другая ошибка
      console.log("Error:", error.message);
    }
  }
}

// Обработчик signup
async function handleSignup() {
  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "username",
      message: "Username:",
    },
    {
      type: "password",
      name: "password",
      message: "Password:",
      mask: "*",
    },
  ]);

  try {
    const response = await axios.post(`${API_URL}/auth/signup`, {
      username: answers.username,
      password: answers.password,
    });

    await saveSessionId(response.data.sessionId);
    console.log("Signed up successfully!");
  } catch (error) {
    if (error.response) {
      console.log(error.response.data.error || "Signup failed");
    } else {
      throw error;
    }
  }
}

// Обработчик login
async function handleLogin() {
  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "username",
      message: "Username:",
    },
    {
      type: "password",
      name: "password",
      message: "Password:",
      mask: "*",
    },
  ]);

  try {
    const response = await axios.post(`${API_URL}/auth/login`, {
      username: answers.username,
      password: answers.password,
    });

    await saveSessionId(response.data.sessionId);
    console.log("Logged in successfully!");
  } catch (error) {
    if (error.response) {
      console.log(error.response.data.error || "Login failed");
    } else {
      throw error;
    }
  }
}

// Обработчик logout
async function handleLogout() {
  const sessionId = await getSessionId();

  if (sessionId) {
    try {
      await axios.post(
        `${API_URL}/auth/logout`,
        {},
        {
          headers: { "X-Session-Id": sessionId },
        }
      );
    } catch (error) {
      console.debug("Logout warning (ignored):", error.message);
    }
  }

  await removeSessionId();
  console.log("Logged out successfully!");
}

// Обработчик start
async function handleStart() {
  const sessionId = await getSessionId();

  if (!sessionId) {
    console.log("Please login first.");
    return;
  }

  const description = process.argv[3];
  if (!description) {
    console.log('Usage: node index.js start "timer description"');
    return;
  }

  const response = await axios.post(
    `${API_URL}/api/timers`,
    { description },
    {
      headers: { "X-Session-Id": sessionId },
    }
  );

  console.log(`Started timer "${description}", ID: ${response.data.id}.`);
}

// Обработчик stop
async function handleStop() {
  const sessionId = await getSessionId();

  if (!sessionId) {
    console.log("Please login first.");
    return;
  }

  const timerId = process.argv[3];
  if (!timerId) {
    console.log("Usage: node index.js stop <timer_id>");
    return;
  }

  await axios.post(
    `${API_URL}/api/timers/${timerId}/stop`,
    {},
    {
      headers: { "X-Session-Id": sessionId },
    }
  );

  console.log(`Timer ${timerId} stopped.`);
}

// Обработчик status
async function handleStatus() {
  const sessionId = await getSessionId();

  if (!sessionId) {
    console.log("Please login first.");
    return;
  }

  const param = process.argv[3];

  // status old - показать завершённые таймеры
  if (param === "old") {
    const response = await axios.get(`${API_URL}/api/timers?isActive=false`, {
      headers: { "X-Session-Id": sessionId },
    });

    if (response.data.length === 0) {
      console.log("You have no completed timers.");
    } else {
      printTimersTable(response.data);
    }
  }
  // status <id> - показать конкретный таймер
  else if (param && param !== "old") {
    // Получаем все активные таймеры
    const activeResponse = await axios.get(`${API_URL}/api/timers?isActive=true`, {
      headers: { "X-Session-Id": sessionId },
    });

    // Получаем все завершённые таймеры
    const oldResponse = await axios.get(`${API_URL}/api/timers?isActive=false`, {
      headers: { "X-Session-Id": sessionId },
    });

    // Объединяем и ищем нужный таймер
    const allTimers = [...activeResponse.data, ...oldResponse.data];
    const timer = allTimers.find((t) => t.id === param);

    if (!timer) {
      console.log(`Unknown timer ID ${param}.`);
    } else {
      printTimersTable([timer]);
    }
  }
  // status - показать все активные таймеры
  else {
    const response = await axios.get(`${API_URL}/api/timers?isActive=true`, {
      headers: { "X-Session-Id": sessionId },
    });

    if (response.data.length === 0) {
      console.log("You have no active timers.");
    } else {
      printTimersTable(response.data);
    }
  }
}

// Запуск приложения
main();
