module.exports = {
  async up(db) {
    console.log("Running migration: 003_timers");

    // Создаем коллекцию timers если нет
    const collections = await db.listCollections({ name: "timers" }).toArray();
    if (collections.length === 0) {
      await db.createCollection("timers");
      console.log("Created timers collection");
    }

    // Создаем индексы
    const indexes = await db.collection("timers").indexes();

    if (!indexes.some((idx) => idx.key?.id === 1)) {
      await db.collection("timers").createIndex({ id: 1 }, { unique: true, name: "id_1" });
      console.log("Created id index");
    }

    if (!indexes.some((idx) => idx.key?.userId === 1)) {
      await db.collection("timers").createIndex({ userId: 1 }, { name: "userId_1" });
      console.log("Created userId index");
    }

    if (!indexes.some((idx) => idx.key?.isActive === 1)) {
      await db.collection("timers").createIndex({ isActive: 1 }, { name: "isActive_1" });
      console.log("Created isActive index");
    }
  },

  async down(db) {
    console.log("Rolling back migration: 003_timers");

    // Удаляем индексы
    try {
      await db.collection("timers").dropIndex("id_1");
      console.log("Dropped id index");
    } catch (e) {
      console.log("Id index not found");
    }

    try {
      await db.collection("timers").dropIndex("userId_1");
      console.log("Dropped userId index");
    } catch (e) {
      console.log("UserId index not found");
    }

    try {
      await db.collection("timers").dropIndex("isActive_1");
      console.log("Dropped isActive index");
    } catch (e) {
      console.log("IsActive index not found");
    }

    // Удаляем коллекцию
    try {
      await db.collection("timers").drop();
      console.log("Dropped timers collection");
    } catch (e) {
      console.log("Timers collection not found");
    }
  },
};
