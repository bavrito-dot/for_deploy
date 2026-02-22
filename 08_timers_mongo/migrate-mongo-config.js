require("dotenv").config();

module.exports = {
  mongodb: {
    url: process.env.DB_URI,
    databaseName: process.env.DB_NAME,
    options: {},
  },
  migrationsDir: "migrations/mongo",
  changelogCollectionName: "migrations",
};
