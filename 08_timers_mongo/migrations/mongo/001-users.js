module.exports = {
  async up(db) {
    console.log("Running migration: users");

    // Создаем коллекцию users если нет
    const collections = await db.listCollections({ name: "users" }).toArray();
    if (collections.length === 0) {
      await db.createCollection("users");
      console.log("Created users collection");
    }

    // Создаем индексы
    const indexes = await db.collection("users").indexes();

    if (!indexes.some((idx) => idx.key?.username === 1)) {
      await db.collection("users").createIndex({ username: 1 }, { unique: true, name: "username_1" });
      console.log("Created username index");
    }

    if (!indexes.some((idx) => idx.key?.id === 1)) {
      await db.collection("users").createIndex({ id: 1 }, { unique: true, name: "id_1" });
      console.log("Created id index");
    }
  },

  async down(db) {
    console.log("Rolling back migration: 001_users");

    // Удаляем индексы
    try {
      await db.collection("users").dropIndex("username_1");
      console.log("Dropped username index");
    } catch (e) {
      console.log("Username index not found");
    }

    try {
      await db.collection("users").dropIndex("id_1");
      console.log("Dropped id index");
    } catch (e) {
      console.log("Id index not found");
    }

    // Удаляем коллекцию
    try {
      await db.collection("users").drop();
      console.log("Dropped users collection");
    } catch (e) {
      console.log("Users collection not found");
    }
  },
};
