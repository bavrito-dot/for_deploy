const { format } = require("date-fns");

function currentDateTime() {
  const getDate = new Date();

  return {
    date: format(getDate, "yyyy-MM-dd"),
    time: format(getDate, "HH:mm:ss"),
  };
}

module.exports.currentDateTime = currentDateTime;
