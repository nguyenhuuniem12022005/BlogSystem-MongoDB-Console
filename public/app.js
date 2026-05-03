const databaseInput = document.getElementById("databaseInput");
const queryEditor = document.getElementById("queryEditor");
const runButton = document.getElementById("runButton");
const formatButton = document.getElementById("formatButton");
const refreshButton = document.getElementById("refreshButton");
const connectionStatus = document.getElementById("connectionStatus");
const collectionSummary = document.getElementById("collectionSummary");
const collectionList = document.getElementById("collectionList");
const sampleList = document.getElementById("sampleList");
const queryStatus = document.getElementById("queryStatus");
const executionTime = document.getElementById("executionTime");
const resultCount = document.getElementById("resultCount");
const errorBox = document.getElementById("errorBox");
const jsonResult = document.getElementById("jsonResult");
const tableResult = document.getElementById("tableResult");
const logResult = document.getElementById("logResult");

let defaultDatabase = "BlogMangements";

const samples = [
  {
    label: "Home feed: published posts",
    code: `await db.posts
  .find({ status: "published" })
  .sort({ published_at: -1 })
  .limit(10)
  .toArray()`,
  },
  {
    label: "Author page aggregation",
    code: `await db.posts
  .aggregate([
    {
      $match: {
        "author.user_id": ObjectId("662d00000000000000000005"),
        status: "published"
      }
    },
    { $sort: { published_at: -1 } },
    { $limit: 10 },
    {
      $project: {
        _id: 0,
        title: 1,
        slug: 1,
        "author.user_name": 1,
        published_at: 1
      }
    }
  ])
  .toArray()`,
  },
  {
    label: "Explain feed index",
    code: `await db.posts
  .find({ status: "published" })
  .sort({ published_at: -1 })
  .limit(10)
  .hint("idx_posts_feed")
  .explain("executionStats")`,
  },
  {
    label: "Full-text search",
    code: `await db.posts
  .find(
    {
      status: "published",
      $text: { $search: "mongodb database" }
    },
    {
      title: 1,
      slug: 1,
      score: { $meta: "textScore" }
    }
  )
  .sort({ score: { $meta: "textScore" } })
  .toArray()`,
  },
  {
    label: "Insert test user",
    code: `await db.users.insertOne({
  email: "webtest@example.com",
  username: "webtest",
  password: "$2b$10$exampleHashForDemoOnly",
  role: "user",
  profile: {
    full_name: "Web Test",
    avatar: "https://example.com/avatar.png",
    bio: "Created from web console"
  },
  created_at: new Date(),
  updated_at: new Date()
})`,
  },
  {
    label: "Update test user",
    code: `await db.users.updateOne(
  { email: "webtest@example.com" },
  {
    $set: {
      "profile.bio": "Updated from web console",
      updated_at: new Date()
    }
  }
)`,
  },
  {
    label: "Delete test user",
    code: `await db.users.deleteOne({ email: "webtest@example.com" })`,
  },
  {
    label: "Post indexes",
    code: `await db.posts.indexes()`,
  },
];

function renderSamples() {
  sampleList.innerHTML = "";

  samples.forEach((sample) => {
    const button = document.createElement("button");
    button.className = "sampleButton";
    button.type = "button";
    button.textContent = sample.label;
    button.addEventListener("click", () => {
      queryEditor.value = sample.code;
      queryEditor.focus();
    });
    sampleList.appendChild(button);
  });
}

async function refreshHealth() {
  const db = encodeURIComponent(databaseInput.value.trim() || defaultDatabase);

  try {
    const response = await fetch(`/api/health?db=${db}`);
    const payload = await response.json();

    if (!payload.ok) throw new Error(payload.error);

    connectionStatus.className = "status ok";
    connectionStatus.textContent = `Connected: ${payload.database}`;
  } catch (error) {
    connectionStatus.className = "status error";
    connectionStatus.textContent = `Connection failed: ${error.message}`;
  }
}

async function refreshCollections() {
  const db = encodeURIComponent(databaseInput.value.trim() || defaultDatabase);
  collectionSummary.textContent = "Loading sample data...";
  collectionList.textContent = "Loading...";

  try {
    const response = await fetch(`/api/collections?db=${db}`);
    const payload = await response.json();

    if (!payload.ok) throw new Error(payload.error);

    collectionList.innerHTML = "";

    if (!payload.collections.length) {
      collectionSummary.textContent = "No sample data found";
      collectionList.textContent = "This database has no collections.";
      return;
    }

    const totalDocuments = payload.collections.reduce((sum, collection) => sum + collection.count, 0);
    collectionSummary.textContent = `${payload.collections.length} collections, ${totalDocuments} sample documents`;

    payload.collections.forEach((collection) => {
      const row = document.createElement("div");
      row.className = "collectionItem";
      row.innerHTML = `
        <span class="collectionName">${escapeHtml(collection.name)}</span>
        <span class="collectionCount">${collection.count} sample docs</span>
      `;
      collectionList.appendChild(row);
    });
  } catch (error) {
    collectionSummary.textContent = "Could not load sample data";
    collectionList.textContent = error.message;
  }
}

async function runQuery() {
  errorBox.classList.add("hidden");
  runButton.disabled = true;
  runButton.textContent = "Running...";
  queryStatus.className = "queryStatus running";
  queryStatus.textContent = "Running";
  executionTime.textContent = "-";
  resultCount.textContent = "-";

  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        database: databaseInput.value.trim() || defaultDatabase,
        code: queryEditor.value,
      }),
    });

    const payload = await response.json();

    if (!payload.ok) {
      throw new Error(payload.stack || payload.error || "Query failed.");
    }

    jsonResult.textContent = payload.resultText || "null";
    logResult.textContent = payload.logs && payload.logs.length ? payload.logs.join("\n") : "No logs.";
    executionTime.textContent = `${payload.elapsedMs} ms`;
    resultCount.textContent = describeResult(payload.result);
    queryStatus.className = "queryStatus success";
    queryStatus.textContent = "Success";
    renderTable(payload.result);
    showView("json");
    await refreshCollections();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.remove("hidden");
    executionTime.textContent = "-";
    resultCount.textContent = "-";
    queryStatus.className = "queryStatus failed";
    queryStatus.textContent = "Error";
  } finally {
    runButton.disabled = false;
    runButton.textContent = "Execute";
  }
}

function describeResult(result) {
  if (Array.isArray(result)) return `${result.length} rows`;
  if (result && typeof result === "object") return "1 object";
  if (result === null) return "null";
  return typeof result;
}

function renderTable(result) {
  if (!Array.isArray(result) || result.length === 0 || typeof result[0] !== "object") {
    tableResult.innerHTML = "<div class='emptyTable'>No tabular data available.</div>";
    return;
  }

  const columns = Array.from(
    result.reduce((set, row) => {
      Object.keys(row || {}).forEach((key) => set.add(key));
      return set;
    }, new Set()),
  );

  const head = columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("");
  const body = result
    .map((row) => {
      const cells = columns
        .map((column) => `<td>${escapeHtml(formatCell(row[column]))}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  tableResult.innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function formatCell(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function showView(view) {
  document.querySelectorAll(".toggleButton").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });

  jsonResult.classList.toggle("hidden", view !== "json");
  tableResult.classList.toggle("hidden", view !== "table");
  logResult.classList.toggle("hidden", view !== "logs");
}

function formatEditor() {
  queryEditor.value = queryEditor.value.trim();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

runButton.addEventListener("click", runQuery);
formatButton.addEventListener("click", formatEditor);
refreshButton.addEventListener("click", async () => {
  await refreshHealth();
  await refreshCollections();
});

document.querySelectorAll(".toggleButton").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.view));
});

renderSamples();
loadConfig();

async function loadConfig() {
  try {
    const response = await fetch("/api/config");
    const payload = await response.json();

    if (payload.ok && payload.defaultDatabase) {
      defaultDatabase = payload.defaultDatabase;
      databaseInput.value = payload.defaultDatabase;
    }
  } catch (_error) {
    databaseInput.value = defaultDatabase;
  }

  await refreshHealth();
  await refreshCollections();
}
