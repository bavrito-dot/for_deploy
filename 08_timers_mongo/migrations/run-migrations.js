// migrations/run-migrations.js
const migrations = [
  { name: "001-users", script: require("./mongo/001-users.js") },
  { name: "002-sessions", script: require("./mongo/002-sessions.js") },
  { name: "003-timers", script: require("./mongo/003-timers.js") },
];

async function runMigrations(db) {
  console.log("Running migrations...");

  // Создаем коллекцию для отслеживания миграций
  const collections = await db.listCollections({ name: "migrations" }).toArray();
  if (collections.length === 0) {
    await db.createCollection("migrations");
  }

  // Проверяем выполненные миграции
  const applied = await db.collection("migrations").find().toArray();
  const appliedNames = applied.map((m) => m.name);

  for (const m of migrations) {
    if (!appliedNames.includes(m.name)) {
      console.log(`Running ${m.name}...`);
      await m.script.up(db);
      await db.collection("migrations").insertOne({ name: m.name, appliedAt: new Date() });
    }
  }

  console.log("Migrations completed");
}

module.exports = runMigrations;
