/**
 * Local browse of LIVE / production data — READ-ONLY style.
 *
 * Starts Vite on 5173 (same port as local:dev) and proxies /api →
 * https://api.hello-local.io (CORS-safe).
 *
 * Usage:
 *   pnpm local:live              # frees :5173 if needed (stops leftover local:dev)
 *   pnpm local:live --no-force   # fail instead of killing the occupant
 *
 * Does NOT start a local API with production DATABASE_URL.
 * Does NOT migrate, seed, truncate, or run admin write tooling against live.
 */
const { spawn, spawnSync, execSync } = require("child_process");
const net = require("net");
const path = require("path");

const root = path.resolve(__dirname, "..");
const liveOrigin = "http://localhost:5173";
const liveApi = "https://api.hello-local.io";
const port = 5173;
const force =
  !(process.argv.includes("--no-force") || process.argv.includes("--noforce"));

function portFree(p) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(p, "127.0.0.1");
  });
}

function pidsOnPort(p) {
  try {
    const out = execSync(`lsof -nP -iTCP:${p} -sTCP:LISTEN -t`, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function freePort(p) {
  const pids = pidsOnPort(p);
  if (!pids.length) return false;
  console.error(`  --force: leállítom a :${p} foglaló folyamatot (PID ${pids.join(", ")})…`);
  for (const pid of pids) {
    try {
      process.kill(Number(pid), "SIGTERM");
    } catch {
      /* ignore */
    }
  }
  // Brief wait for TIME_WAIT / vite shutdown
  spawnSync("sleep", ["0.6"], { stdio: "ignore" });
  const still = pidsOnPort(p);
  for (const pid of still) {
    try {
      process.kill(Number(pid), "SIGKILL");
    } catch {
      /* ignore */
    }
  }
  return true;
}

async function main() {
  console.error("");
  console.error("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
  console.error("  local:live — ÉLES / PRODUCTION adat böngészése helyben");
  console.error("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
  console.error("");
  console.error("  Web:     " + liveOrigin + "/hu/admin");
  console.error("  API:     same-origin /api → " + liveApi + " (Vite proxy)");
  console.error("  Port:    5173 (ugyanaz, mint local:dev — egyszerre csak az egyik)");
  console.error("  Nincs helyi writable API, nincs production DATABASE_URL.");
  console.error("  NE futtass migrate, seed vagy db:reset parancsot production URL ellen.");
  console.error("  Írások (admin mentés, upload) az éles API-t érinthetik —");
  console.error("  csak olvasásra / böngészésre használd.");
  console.error("  Jelentkezz be az ÉLES admin fiókkal (ne a helyi seed userrel).");
  console.error("");
  console.error("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
  console.error("");

  let free = await portFree(port);
  if (!free && force) {
    freePort(port);
    free = await portFree(port);
  }

  if (!free) {
    const pids = pidsOnPort(port);
    console.error(`Hiba: a ${port}-as port foglalt` + (pids.length ? ` (PID ${pids.join(", ")})` : "") + ".");
    console.error("Valószínűleg a local:dev / másik Vite fut.");
    console.error("");
    console.error("  Állítsd le a másik terminált (Ctrl+C), vagy hagyd el a --no-force flaget.");
    console.error("");
    process.exit(1);
  }

  const env = {
    ...process.env,
    VITE_API_URL: "",
  };

  const child = spawn(
    "pnpm",
    ["-C", "apps/web", "exec", "vite", "--mode", "live", "--port", String(port), "--strictPort"],
    {
      cwd: root,
      env,
      stdio: "inherit",
    }
  );

  child.on("error", () => {
    console.error("Failed to start local:live Vite process.");
    process.exit(1);
  });

  const stop = (signal) => {
    if (child.pid && !child.killed) {
      child.kill(signal);
    }
  };
  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));

  child.on("exit", (code) => {
    process.exit(code ?? 1);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
