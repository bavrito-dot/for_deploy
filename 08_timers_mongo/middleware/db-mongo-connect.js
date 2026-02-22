const { MongoClient } = require("mongodb");

let client;
let database;

async function connectToMongoDB() {
  try {
    const uri = process.env.DB_URI;
    const dbName = process.env.DB_NAME;

    client = new MongoClient(uri);
    await client.connect();
    console.log("Connected to MongoDB");

    database = client.db(dbName);

    return database;
  } catch (error) {
    console.error("Error connecting to MongoDB:", error.message);
    process.exit(1);
  }
}

function getDb() {
  if (!database) {
    throw new Error("Database not initialized. Call connectToMongoDB first.");
  }
  return database;
}

module.exports = { connectToMongoDB, getDb };
