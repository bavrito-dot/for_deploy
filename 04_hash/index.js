const fs = require("fs");
const crypto = require("crypto");

//Путь к файлу из аргументов командной строки
// c проверкой указан или нет
const sourceFilePath = process.argv.slice(2);

if (sourceFilePath.length === 0) {
  console.error("\x1b[31mОшибка:\x1b[0m Укажите путь к файлу");
  process.exit(1);
}

const specifiedFilePath = sourceFilePath[0];
const hashFile = `${specifiedFilePath}.sha256`;

// Читаем файлы
console.log(`Чтение исходного файла: ${specifiedFilePath}`);
const fileContent = readFile(specifiedFilePath, 100);

console.log(`Чтение хеш-файла: ${hashFile}`);
const hashFileContent = readFile(hashFile, 101).toString();

const expectedHash = hashFileContent.trim();

// Вычисляем хэши
console.log("Вычисление хеша SHA-256...");
const hash = crypto.createHash("sha256").update(fileContent);
const actualHash = hash.digest("hex");

console.log(`== Хеш исходного файла: ${actualHash} ==`);
console.log(`== Хеш из файла: ${expectedHash} ==`);

// Сравниваем хэши
if (actualHash === expectedHash) {
  console.log("\x1b[32m Хеши совпадают! Файл целостен.\x1b[0m");
  process.exit(0);
} else {
  console.error("\x1b[31mХеши не совпадают!\x1b[0m");
  console.error("\x1b[31mФайл может быть поврежден или изменен.\x1b[0m");
  process.exit(102);
}

// Функция чтения файла с определением типа файла по ошибке
// исходя из этого формируем сообщение о том, какой именно файл не найден
function readFile(filePath, errorCode) {
  try {
    return fs.readFileSync(filePath);
  } catch (error) {
    let fileType;
    if (errorCode === 100) {
      fileType = "Исходный файл";
    } else if (errorCode === 101) {
      fileType = "Хеш-файл";
    } else {
      fileType = "файл";
    }

    if (error.code === "ENOENT") {
      console.error(`\x1b[31mОшибка:\x1b[0m ${fileType} не найден - ${filePath}`);
    } else {
      console.error(`\x1b[31mОшибка:\x1b[0m При чтении ${fileType.toLowerCase()} ${filePath}: ${error.message}`);
    }
    process.exit(errorCode);
  }
}
