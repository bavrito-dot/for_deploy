module.exports = {
  async up(db) {
    console.log("Running migration: 002_sessions");

    // Создаем коллекцию sessions если нет
    const collections = await db.listCollections({ name: "sessions" }).toArray();
    if (collections.length === 0) {
      await db.createCollection("sessions");
      console.log("Created sessions collection");
    }

    // Создаем индексы
    const indexes = await db.collection("sessions").indexes();

    if (!indexes.some((idx) => idx.key?.id === 1)) {
      await db.collection("sessions").createIndex({ id: 1 }, { unique: true, name: "id_1" });
      console.log("Created id index");
    }

    if (!indexes.some((idx) => idx.key?.userId === 1)) {
      await db.collection("sessions").createIndex({ userId: 1 }, { name: "userId_1" });
      console.log("Created userId index");
    }
  },

  async down(db) {
    console.log("Rolling back migration: 002_sessions");

    // Удаляем индексы
    try {
      await db.collection("sessions").dropIndex("id_1");
      console.log("Dropped id index");
    } catch (e) {
      console.log("Id index not found");
    }

    try {
      await db.collection("sessions").dropIndex("userId_1");
      console.log("Dropped userId index");
    } catch (e) {
      console.log("UserId index not found");
    }

    // Удаляем коллекцию
    try {
      await db.collection("sessions").drop();
      console.log("Dropped sessions collection");
    } catch (e) {
      console.log("Sessions collection not found");
    }
  },
};
