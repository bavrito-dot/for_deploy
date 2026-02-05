const https = require("https");

// Config host parameters
const CONFIG = {
  HOST: "swapi.dev",
  PORT: 443,
  TIMEOUT: 10000,
};

// Request function
const makeRequest = (query) =>
  new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: CONFIG.HOST,
        port: CONFIG.PORT,
        path: `/api/people/?search=${encodeURIComponent(query)}`,
        method: "GET",
      },
      (res) => {
        const buffers = [];
        res.on("data", buffers.push.bind(buffers));
        res.on("end", () => {
          if (res.statusCode !== 200) {
            return reject(new Error(`HTTP ${res.statusCode}`));
          }
          try {
            const data = JSON.parse(Buffer.concat(buffers).toString());
            resolve({
              query,
              results: data.results || [],
            });
          } catch {
            reject(new Error("Invalid JSON"));
          }
        });
      },
    );

    req.on("error", reject);
    req.setTimeout(CONFIG.TIMEOUT, () => {
      req.destroy();
      reject(new Error("Timeout"));
    });
    req.end();
  });

// Maim logic
async function main() {
  const queries = process.argv.slice(2);

  if (!queries.length) {
    console.error("Error: Please provide at least one search query.");
    process.exit(1);
  }

  console.log(`Searching for: ${queries.join(", ")}\n`);

  // Async requests with error handling
  const promises = queries.map((query) =>
    makeRequest(query).catch((e) => {
      console.error(`Error for '${query}': ${e.message}`);
      return { query, results: [] };
    }),
  );

  const results = await Promise.all(promises);

  // Collect unique characters and warnings
  const charMap = new Map();
  const warnings = [];

  for (const { query, results: chars } of results) {
    if (!chars.length) {
      warnings.push(`No results found for '${query}'`);
    } else {
      for (const { url, name, height } of chars) {
        if (!charMap.has(url)) {
          charMap.set(url, {
            name,
            height: height === "unknown" ? null : +height,
          });
        }
      }
    }
  }

  // warnings
  if (warnings.length) warnings.forEach((w) => console.log(w));

  // without characters end
  if (!charMap.size) {
    console.log("\nNo characters found for any query.");
    return;
  }

  // Sort data of characters
  const characters = Array.from(charMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  // looking for min/max
  let minH = Infinity,
    maxH = -Infinity;
  const minNames = [],
    maxNames = [];

  for (const { name, height } of characters) {
    if (height === null) continue;

    if (height < minH) {
      minH = height;
      minNames.length = 0;
      minNames.push(name);
    } else if (height === minH) {
      minNames.push(name);
    }

    if (height > maxH) {
      maxH = height;
      maxNames.length = 0;
      maxNames.push(name);
    } else if (height === maxH) {
      maxNames.push(name);
    }
  }

  // make output data
  const output = [`Total results: ${characters.length}.`, `All: ${characters.map((c) => c.name).join(", ")}.`];

  if (minNames.length) output.push(`Min height: ${minNames.join(", ")}, ${minH} cm.`);
  if (maxNames.length) output.push(`Max height: ${maxNames.join(", ")}, ${maxH} cm.`);

  console.log("\n" + output.join("\n"));
}

// launch
if (require.main === module) main();
