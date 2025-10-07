const { currentDateTime } = require("./date.js");

const getDateTime = currentDateTime();

console.log(`Today is ${getDateTime.date}, the current time is ${getDateTime.time}`);
