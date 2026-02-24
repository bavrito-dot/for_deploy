require("dotenv").config();
const { MongoClient } = require("mongodb");

const migrations = [
  { name: "001-users", script: require("./mongo/001-users.js") },
  { name: "002-sessions", script: require("./mongo/002-sessions.js") },
  { name: "003-timers", script: require("./mongo/003-timers.js") },
];

const run = async () => {
  const client = new MongoClient(process.env.DB_URI);
  await client.connect();

  const db = client.db(process.env.DB_NAME);

  // Создаем коллекцию migrations
  await db.createCollection("migrations").catch(() => {});

  // Миграции
  for (const m of migrations) {
    console.log(`Running ${m.name}...`);
    await m.script.up(db);

    await db.collection("migrations").insertOne({
      name: m.name,
      appliedAt: new Date(),
    });
  }

  console.log("Migrations completed");
  await client.close();
};

run().catch(console.error);
