const express = require("express");
const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const {
  MongoClient,
  ObjectId,
  Decimal128,
  Long,
  Timestamp,
  Binary,
  BSONRegExp,
} = require("mongodb");

loadEnvFile(path.join(__dirname, ".env"));

const app = express();
const PORT = Number(process.env.PORT || 3000);
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const DEFAULT_DB = process.env.MONGODB_DB || "blogDB";

let client;
let connectPromise;

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) continue;

    const separatorIndex = trimmed.indexOf("=");

    if (separatorIndex === -1) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

function getClient() {
  if (!client) {
    client = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
  }

  if (!connectPromise) {
    connectPromise = client.connect();
  }

  return connectPromise.then(() => client);
}

function createDbProxy(database) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return undefined;
        if (typeof prop === "symbol") return undefined;

        if (prop === "collection" || prop === "getCollection") {
          return database.collection.bind(database);
        }

        const value = database[prop];

        if (typeof value === "function") {
          return value.bind(database);
        }

        if (value !== undefined) {
          return value;
        }

        return database.collection(String(prop));
      },
    },
  );
}

function createPrinter(logs) {
  return (...values) => {
    logs.push(values.map((value) => stringifyResult(value)).join(" "));
  };
}

function ISODate(value) {
  return value ? new Date(value) : new Date();
}

function NumberInt(value) {
  return Number.parseInt(value, 10);
}

function NumberLong(value) {
  return Long.fromString(String(value));
}

async function normalizeResult(value) {
  if (value && typeof value.toArray === "function") {
    return value.toArray();
  }

  if (value && typeof value.next === "function" && typeof value.close === "function") {
    const rows = [];

    while (await value.hasNext()) {
      rows.push(await value.next());
    }

    await value.close();
    return rows;
  }

  return value;
}

function stringifyResult(value) {
  if (value === undefined) return "undefined";

  try {
    return JSON.stringify(value, jsonReplacer, 2);
  } catch (_error) {
    return String(value);
  }
}

function maskMongoUri(uri) {
  return uri.replace(/\/\/([^:@/]+):([^@/]+)@/, "//$1:***@");
}

function jsonReplacer(_key, value) {
  if (value instanceof ObjectId) return value.toHexString();
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Decimal128) return value.toString();
  if (Long.isLong(value)) return value.toString();
  if (value instanceof Timestamp) return value.toString();
  if (value instanceof Binary) return `<Binary ${value.length()} bytes>`;
  if (value instanceof BSONRegExp) return `/${value.pattern}/${value.options}`;

  return value;
}

function toJsonValue(value) {
  if (value === undefined) return null;
  return JSON.parse(stringifyResult(value));
}

async function runUserCode({ code, databaseName }) {
  const mongo = await getClient();
  const database = mongo.db(databaseName || DEFAULT_DB);
  const db = createDbProxy(database);
  const logs = [];
  const print = createPrinter(logs);
  const printjson = (value) => logs.push(stringifyResult(value));
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const args = [
    "db",
    "ObjectId",
    "ISODate",
    "NumberInt",
    "NumberLong",
    "Decimal128",
    "Long",
    "Timestamp",
    "RegExp",
    "Date",
    "print",
    "printjson",
  ];
  const values = [
    db,
    ObjectId,
    ISODate,
    NumberInt,
    NumberLong,
    Decimal128,
    Long,
    Timestamp,
    RegExp,
    Date,
    print,
    printjson,
  ];

  let result;

  try {
    const expressionRunner = new AsyncFunction(
      ...args,
      `"use strict"; return await (${code});`,
    );
    result = await expressionRunner(...values);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }

    const statementRunner = new AsyncFunction(
      ...args,
      `"use strict";\n${code}`,
    );
    result = await statementRunner(...values);
  }

  return {
    logs,
    result: await normalizeResult(result),
  };
}

app.get("/api/health", async (req, res) => {
  const databaseName = String(req.query.db || DEFAULT_DB);

  try {
    const mongo = await getClient();
    await mongo.db(databaseName).command({ ping: 1 });
    res.json({
      ok: true,
      database: databaseName,
      uri: maskMongoUri(MONGODB_URI),
    });
  } catch (error) {
    res.status(500).json({
      ok: false,
      error: error.message,
    });
  }
});

app.get("/api/config", (_req, res) => {
  res.json({
    ok: true,
    defaultDatabase: DEFAULT_DB,
    uri: maskMongoUri(MONGODB_URI),
  });
});

app.get("/api/collections", async (req, res) => {
  const databaseName = String(req.query.db || DEFAULT_DB);

  try {
    const mongo = await getClient();
    const database = mongo.db(databaseName);
    const collections = await database.listCollections({}, { nameOnly: true }).toArray();
    const rows = await Promise.all(
      collections.map(async (collection) => {
        const count = await database.collection(collection.name).estimatedDocumentCount();
        return {
          name: collection.name,
          count,
        };
      }),
    );

    res.json({
      ok: true,
      collections: rows.sort((a, b) => a.name.localeCompare(b.name)),
    });
  } catch (error) {
    res.status(500).json({
      ok: false,
      error: error.message,
    });
  }
});

app.post("/api/run", async (req, res) => {
  const code = String(req.body.code || "").trim();
  const databaseName = String(req.body.database || DEFAULT_DB).trim() || DEFAULT_DB;

  if (!code) {
    res.status(400).json({
      ok: false,
      error: "Query is empty.",
    });
    return;
  }

  const startedAt = performance.now();

  try {
    const output = await runUserCode({ code, databaseName });
    const elapsedMs = Math.round((performance.now() - startedAt) * 100) / 100;

    res.json({
      ok: true,
      database: databaseName,
      elapsedMs,
      logs: output.logs,
      result: toJsonValue(output.result),
      resultText: stringifyResult(output.result),
    });
  } catch (error) {
    res.status(500).json({
      ok: false,
      database: databaseName,
      elapsedMs: Math.round((performance.now() - startedAt) * 100) / 100,
      error: error.message,
      stack: process.env.NODE_ENV === "production" ? undefined : error.stack,
    });
  }
});

app.listen(PORT, () => {
  console.log(`MongoDB Web Query Console: http://localhost:${PORT}`);
  console.log(`MongoDB URI: ${maskMongoUri(MONGODB_URI)}`);
  console.log(`Default database: ${DEFAULT_DB}`);
});
