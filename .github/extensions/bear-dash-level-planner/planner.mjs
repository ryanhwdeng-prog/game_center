import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { CanvasError } from "@microsoft/copilot-sdk/extension";

const canvasId = "bear-dash-level-planner";
const format = "bear-dash-level";
const version = 1;
const columns = 21;
const rows = 7;
const pieceTypes = new Set(["spike", "block", "berry"]);
const servers = new Map();

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bear Dash Level Planner</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; color: #242d23; background: #f5f2e9; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; }
    main { max-width: 1000px; margin: auto; }
    h1 { margin: 0 0 8px; font-size: clamp(26px, 5vw, 40px); }
    p { line-height: 1.5; }
    .tools, .actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0; }
    button { min-height: 40px; border: 1px solid #9a9f91; border-radius: 5px; background: #fffdf7; color: inherit; padding: 8px 12px; font: inherit; cursor: pointer; }
    button:hover { background: #e7f0cf; }
    button:focus-visible { outline: 3px solid #e8755d; outline-offset: 2px; }
    button[aria-pressed="true"] { border-color: #3d6748; background: #dcedcf; }
    .grid { display: grid; grid-template-columns: repeat(21, minmax(0, 1fr)); gap: 3px; padding: 8px; border: 1px solid #c8c2b4; border-radius: 7px; background: #e9e4d8; }
    .cell { min-width: 0; min-height: 32px; padding: 2px 0; font-size: clamp(9px, 2vw, 16px); }
    .cell.spike { background: #ffd2bf; }
    .cell.block { background: #c9d8bd; }
    .cell.berry { background: #f7c7d2; }
    .status { min-height: 1.5em; color: #435b42; }
    .legend { color: #657064; font-size: 14px; }
    .json-box { width: 100%; min-height: 130px; padding: 10px; border: 1px solid #c8c2b4; border-radius: 5px; background: #fffdf7; font: 13px/1.5 ui-monospace, monospace; }
    @media (max-width: 520px) { body { padding: 14px; } .grid { gap: 2px; padding: 5px; } .cell { min-height: 25px; } }
  </style>
</head>
<body>
  <main>
    <h1>Bear Dash Level Planner</h1>
    <p>Design a course on the same 21-by-7 grid used by Bear Dash. Choose a piece, then select a square. Row 0 is the ground.</p>
    <div class="tools" role="group" aria-label="Choose a level piece">
      <button type="button" data-tool="spike" aria-pressed="true">Spike</button>
      <button type="button" data-tool="block" aria-pressed="false">Block</button>
      <button type="button" data-tool="berry" aria-pressed="false">Berry</button>
      <button type="button" data-tool="erase" aria-pressed="false">Erase</button>
    </div>
    <div class="actions">
      <button type="button" id="clear">Clear level</button>
      <button type="button" id="copy">Copy pieces JSON</button>
      <button type="button" id="publish">Save to Game Center</button>
    </div>
    <p id="status" class="status" role="status" aria-live="polite">Loading saved course...</p>
    <div id="grid" class="grid" role="grid" aria-label="Bear Dash level, 21 columns by 7 rows"></div>
    <p class="legend">Spike: jump over it. Block: jump over it. Berry: collect it. Use Copy pieces JSON to copy the level's piece array.</p>
    <textarea id="json" class="json-box" aria-label="Level pieces JSON" readonly></textarea>
  </main>
  <script>
    var selectedTool = "spike";
    var level = { pieces: [] };
    var grid = document.getElementById("grid");
    var statusElement = document.getElementById("status");
    var jsonBox = document.getElementById("json");

    async function request(path, options) {
      var response = await fetch(path, options);
      var payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "The level could not be updated.");
      return payload;
    }

    function pieceAt(col, row) {
      return level.pieces.find(function(piece) { return piece.col === col && piece.row === row; });
    }

    function draw() {
      grid.replaceChildren();
      for (var visualRow = 0; visualRow < 7; visualRow++) {
        var row = 6 - visualRow;
        for (var col = 0; col < 21; col++) {
          var piece = pieceAt(col, row);
          var cell = document.createElement("button");
          cell.type = "button";
          cell.className = "cell" + (piece ? " " + piece.type : "");
          cell.setAttribute("role", "gridcell");
          cell.setAttribute("aria-label", "Column " + (col + 1) + ", row " + row + (piece ? ", " + piece.type : ", empty"));
          cell.textContent = piece ? piece.type === "spike" ? "^" : piece.type === "block" ? "#" : "o" : "";
          cell.addEventListener("click", function(c, r) {
            return function() { editCell(c, r); };
          }(col, row));
          grid.appendChild(cell);
        }
      }
      jsonBox.value = JSON.stringify(level.pieces, null, 2);
    }

    async function refresh() {
      level = await request("/api/level");
      draw();
    }

    async function editCell(col, row) {
      try {
        var path = selectedTool === "erase" ? "/api/erase" : "/api/place";
        var body = { col: col, row: row };
        if (selectedTool !== "erase") body.type = selectedTool;
        level = await request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        draw();
        statusElement.textContent = "Level saved.";
      } catch (error) {
        statusElement.textContent = error.message;
      }
    }

    document.querySelectorAll("[data-tool]").forEach(function(button) {
      button.addEventListener("click", function() {
        selectedTool = button.dataset.tool;
        document.querySelectorAll("[data-tool]").forEach(function(item) {
          item.setAttribute("aria-pressed", String(item === button));
        });
      });
    });

    document.getElementById("clear").addEventListener("click", async function() {
      try {
        level = await request("/api/clear", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        draw();
        statusElement.textContent = "Level cleared and saved.";
      } catch (error) {
        statusElement.textContent = error.message;
      }
    });

    document.getElementById("copy").addEventListener("click", async function() {
      try {
        await navigator.clipboard.writeText(JSON.stringify(level.pieces, null, 2));
        statusElement.textContent = "Pieces JSON copied to the clipboard.";
      } catch (error) {
        statusElement.textContent = "Clipboard access failed. The JSON is shown below for manual copying.";
      }
    });

    document.getElementById("publish").addEventListener("click", async function() {
      try {
        await request("/api/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        statusElement.textContent = "Saved to Game Center. In Bear Dash, choose Build a Level, then Load Planner Level.";
      } catch (error) {
        statusElement.textContent = error.message;
      }
    });

    refresh().then(function() {
      statusElement.textContent = "Level loaded. Changes save automatically.";
    }).catch(function(error) {
      statusElement.textContent = error.message;
    });
  </script>
</body>
</html>`;

function workspaceIdentity(workingDirectory) {
  const directory = typeof workingDirectory === "string" && workingDirectory.length > 0
    ? resolve(workingDirectory)
    : process.cwd();
  return createHash("sha256").update(directory.toLowerCase()).digest("hex");
}

function storagePaths(workingDirectory) {
  const copilotHome = process.env.COPILOT_HOME !== undefined && process.env.COPILOT_HOME !== ""
    ? process.env.COPILOT_HOME
    : join(homedir(), ".copilot");
  const identity = workspaceIdentity(workingDirectory);
  const directory = join(copilotHome, "extension-data", canvasId);
  return { identity, directory, file: join(directory, identity + ".json") };
}

function validatePiece(piece) {
  if (!piece || !Number.isInteger(piece.col) || piece.col < 0 || piece.col >= columns ||
      !Number.isInteger(piece.row) || piece.row < 0 || piece.row >= rows ||
      !pieceTypes.has(piece.type)) {
    throw new CanvasError("invalid_input", "A piece needs a valid column, row, and type.");
  }
  return { col: piece.col, row: piece.row, type: piece.type };
}

function validatePieces(pieces) {
  if (!Array.isArray(pieces)) {
    throw new CanvasError("invalid_data", "Saved level data is invalid and was not changed.");
  }
  const positions = new Set();
  return pieces.map((piece) => {
    const valid = validatePiece(piece);
    const position = valid.col + ":" + valid.row;
    if (positions.has(position)) {
      throw new CanvasError("invalid_data", "Saved level contains more than one piece in a grid square.");
    }
    positions.add(position);
    return valid;
  });
}

async function loadLevel(workingDirectory) {
  const paths = storagePaths(workingDirectory);
  let contents;
  try {
    contents = await readFile(paths.file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      return { format, version, columns, rows, pieces: [] };
    }
    throw new CanvasError("storage_error", "Could not read the saved level data.");
  }

  let saved;
  try {
    saved = JSON.parse(contents);
  } catch {
    throw new CanvasError("invalid_data", "Saved level data is corrupt and was not changed.");
  }
  if (!saved || saved.format !== format || saved.version !== version ||
      saved.workspace !== paths.identity || saved.columns !== columns || saved.rows !== rows) {
    throw new CanvasError("invalid_data", "Saved level data has an unsupported format and was not changed.");
  }
  return { format, version, columns, rows, pieces: validatePieces(saved.pieces) };
}

async function saveLevel(workingDirectory, pieces) {
  const paths = storagePaths(workingDirectory);
  const level = {
    format,
    version,
    workspace: paths.identity,
    columns,
    rows,
    pieces: validatePieces(pieces),
  };
  const temporary = join(paths.directory, "." + paths.identity + "." + randomUUID() + ".tmp");
  try {
    await mkdir(paths.directory, { recursive: true });
    await writeFile(temporary, JSON.stringify(level, null, 2), { flag: "wx" });
    await rename(temporary, paths.file);
  } catch {
    try {
      await unlink(temporary);
    } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT") {
        throw new CanvasError("storage_error", "Could not clean up temporary level data.");
      }
    }
    throw new CanvasError("storage_error", "Could not save the level data.");
  }
  return level;
}

function validateCoordinates(input) {
  if (!input || !Number.isInteger(input.col) || !Number.isInteger(input.row) ||
      input.col < 0 || input.col >= columns || input.row < 0 || input.row >= rows) {
    throw new CanvasError("invalid_input", "Choose a grid square within the level.");
  }
  return { col: input.col, row: input.row };
}

export function createPlannerActions() {
  return {
    get_level: async ({ workingDirectory }) => loadLevel(workingDirectory),
    place_piece: async ({ workingDirectory, input }) => {
      const piece = validatePiece(input);
      const level = await loadLevel(workingDirectory);
      const pieces = level.pieces.filter((item) => item.col !== piece.col || item.row !== piece.row);
      pieces.push(piece);
      return saveLevel(workingDirectory, pieces);
    },
    erase_piece: async ({ workingDirectory, input }) => {
      const coordinates = validateCoordinates(input);
      const level = await loadLevel(workingDirectory);
      const pieces = level.pieces.filter((item) =>
        item.col !== coordinates.col || item.row !== coordinates.row
      );
      return saveLevel(workingDirectory, pieces);
    },
    clear_level: async ({ workingDirectory }) => saveLevel(workingDirectory, []),
    save_to_game_center: async ({ workingDirectory }) => publishToGameCenter(workingDirectory),
  };
}

async function publishToGameCenter(workingDirectory) {
  const level = await loadLevel(workingDirectory);
  const directory = typeof workingDirectory === "string" && workingDirectory.length > 0
    ? resolve(workingDirectory)
    : process.cwd();
  const target = join(directory, "bear-dash-level.json");
  const temporary = join(directory, ".bear-dash-level." + randomUUID() + ".tmp");
  try {
    await writeFile(temporary, JSON.stringify(level.pieces, null, 2), { flag: "wx" });
    await rename(temporary, target);
  } catch {
    try {
      await unlink(temporary);
    } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT") {
        throw new CanvasError("storage_error", "Could not clean up the temporary Game Center level.");
      }
    }
    throw new CanvasError("storage_error", "Could not save the level to Game Center.");
  }
  return { saved: true, file: "bear-dash-level.json", pieces: level.pieces };
}

function respond(response, status, value, contentType = "application/json; charset=utf-8") {
  response.writeHead(status, { "Content-Type": contentType, "Cache-Control": "no-store" });
  response.end(contentType.startsWith("text/html") ? value : JSON.stringify(value));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) {
      throw new CanvasError("invalid_input", "The request was too large.");
    }
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new CanvasError("invalid_input", "The request body must be valid JSON.");
  }
}

async function route(request, response, entry) {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  if (request.method === "GET" && pathname === "/") {
    return respond(response, 200, html, "text/html; charset=utf-8");
  }
  if (request.method === "GET" && pathname === "/api/level") {
    return respond(response, 200, await loadLevel(entry.workingDirectory));
  }
  if (request.method === "POST" && pathname === "/api/place") {
    const piece = validatePiece(await readJson(request));
    const level = await loadLevel(entry.workingDirectory);
    const pieces = level.pieces.filter((item) => item.col !== piece.col || item.row !== piece.row);
    pieces.push(piece);
    return respond(response, 200, await saveLevel(entry.workingDirectory, pieces));
  }
  if (request.method === "POST" && pathname === "/api/erase") {
    const coordinates = validateCoordinates(await readJson(request));
    const level = await loadLevel(entry.workingDirectory);
    const pieces = level.pieces.filter((item) =>
      item.col !== coordinates.col || item.row !== coordinates.row
    );
    return respond(response, 200, await saveLevel(entry.workingDirectory, pieces));
  }
  if (request.method === "POST" && pathname === "/api/clear") {
    await readJson(request);
    return respond(response, 200, await saveLevel(entry.workingDirectory, []));
  }
  if (request.method === "POST" && pathname === "/api/publish") {
    await readJson(request);
    return respond(response, 200, await publishToGameCenter(entry.workingDirectory));
  }
  return respond(response, 404, { message: "Page not found." });
}

function statusFor(error) {
  if (error instanceof CanvasError && error.code === "invalid_input") return 400;
  if (error instanceof CanvasError && error.code === "invalid_data") return 500;
  if (error instanceof CanvasError && error.code === "storage_error") return 500;
  return 500;
}

export async function openPlanner(instanceId, workingDirectory) {
  await loadLevel(workingDirectory);
  let entry = servers.get(instanceId);
  if (entry) {
    entry.workingDirectory = workingDirectory;
    return { title: "Bear Dash Level Planner", url: entry.url };
  }

  entry = { workingDirectory, server: null, url: null };
  const server = createServer((request, response) => {
    route(request, response, entry).catch((error) => {
      const message = error instanceof CanvasError ? error.message : "The level request failed.";
      respond(response, statusFor(error), { message });
    });
  });
  try {
    await new Promise((resolveListen, rejectListen) => {
      const onError = (error) => rejectListen(error);
      server.once("error", onError);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", onError);
        resolveListen();
      });
    });
  } catch {
    throw new CanvasError("server_error", "Could not start the Bear Dash level planner.");
  }
  const address = server.address();
  if (!address || typeof address === "string") {
    await new Promise((resolveClose) => server.close(resolveClose));
    throw new CanvasError("server_error", "The Bear Dash level planner did not receive a local address.");
  }
  entry.server = server;
  entry.url = "http://127.0.0.1:" + address.port + "/";
  entry.workingDirectory = workingDirectory;
  servers.set(instanceId, entry);
  return { title: "Bear Dash Level Planner", url: entry.url };
}

export async function closePlanner(instanceId) {
  const entry = servers.get(instanceId);
  if (!entry) return;
  servers.delete(instanceId);
  await new Promise((resolveClose, rejectClose) => {
    entry.server.close((error) => error ? rejectClose(error) : resolveClose());
  });
}
