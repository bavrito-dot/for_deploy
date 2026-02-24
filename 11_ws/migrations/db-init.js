require("dotenv").config();
const { MongoClient } = require("mongodb");
const runMigrations = require("./run-migrations");

async function initializeDatabase() {
  try {
    // Подключение к DB
    const uri = process.env.DB_URI;
    const dbName = process.env.DB_NAME;

    const client = new MongoClient(uri);

    const db = client.db(dbName);

    // Миграции
    await runMigrations(db);

    await client.close();
    console.log("Database initialization complete");

    return true;
  } catch (error) {
    console.error("Database initialization failed:", error);
    return false;
  }
}

module.exports = initializeDatabase;
