/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  // Создаем таблицу users
  await knex.schema.createTable("users", (table) => {
    table.string("id", 21).primary();
    table.string("username", 255).unique().notNullable();
    table.string("salt", 32).notNullable();
    table.string("hash", 128).notNullable();
    table.timestamp("createdAt").defaultTo(knex.fn.now());
  });

  // Создаем таблицу sessions
  await knex.schema.createTable("sessions", (table) => {
    table.string("id", 64).primary();
    table.string("userId", 21).notNullable();
    table.string("username", 255).notNullable();
    table.bigInteger("expires").notNullable();
    table.timestamp("createdAt").defaultTo(knex.fn.now());
    table.foreign("userId").references("users.id").onDelete("CASCADE");
    table.index("expires");
  });

  // Создаем таблицу timers
  await knex.schema.createTable("timers", (table) => {
    table.string("id", 21).primary();
    table.string("userId", 21).notNullable();
    table.text("description").notNullable();
    table.bigInteger("start").notNullable();
    table.boolean("isActive").defaultTo(true);
    table.bigInteger("end");
    table.bigInteger("duration");
    table.timestamp("createdAt").defaultTo(knex.fn.now());
    table.foreign("userId").references("users.id").onDelete("CASCADE");
    table.index("userId");
    table.index("isActive");
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists("timers");
  await knex.schema.dropTableIfExists("sessions");
  await knex.schema.dropTableIfExists("users");
};
