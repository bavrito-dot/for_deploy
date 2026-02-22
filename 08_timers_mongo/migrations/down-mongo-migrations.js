require("dotenv").config();
const { MongoClient } = require("mongodb");

const run = async () => {
  const uri = process.env.DB_URI;
  const dbName = process.env.DB_NAME;

  console.log("Connecting to MongoDB...");
  const client = new MongoClient(uri);
  await client.connect();

  const db = client.db(dbName);
  console.log("Connected to database:", dbName);

  console.log("Rolling back timers...");
  await require("./mongo/003-timers.js").down(db);

  console.log("Rolling back sessions...");
  await require("./mongo/002-sessions.js").down(db);

  console.log("Rolling back users...");
  await require("./mongo/001-users.js").down(db);

  console.log("Clearing migrations collection...");
  const result = await db.collection("migrations").deleteMany({});
  console.log(`Removed ${result.deletedCount} records`);

  console.log("Rollbacks done");
  await client.close();
  process.exit(0);
};

run().catch(console.error);
