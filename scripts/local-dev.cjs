/**
 * Local development stack: migrate local DB, then API + Vite.
 * API uses apps/api/.env → docker/dev Postgres. Web on 5173, API on 3002.
 */
const { spawn, spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const root = path.resolve(__dirname, "..");

function log(msg) {
  console.log(msg);
}

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    cwd: opts.cwd || root,
    env: process.env,
    stdio: "inherit",
    shell: false,
  });
  return result.status ?? 1;
}

function ensurePostgres() {
  const compose = path.join(root, "docker-compose.yml");
  if (!fs.existsSync(compose)) return true;
  const docker = spawnSync("docker", ["compose", "ps", "-q", "postgres"], {
    cwd: root,
    encoding: "utf8",
  });
  if (docker.status !== 0) {
    log("  (docker compose nem elérhető — Postgres-t te indítsd, ha kell)");
    return true;
  }
  const running = String(docker.stdout || "").trim();
  if (running) return true;
  log("  Postgres konténer nincs fent — docker compose up -d postgres…");
  const up = run("docker", ["compose", "up", "-d", "postgres"]);
  if (up !== 0) {
    log("  Figyelem: Postgres indítás sikertelen. Ellenőrizd a docker-t / apps/api/.env DATABASE_URL-t.");
    return false;
  }
  // Wait briefly for health (pg_isready)
  for (let i = 0; i < 30; i++) {
    const health = spawnSync(
      "docker",
      ["compose", "exec", "-T", "postgres", "pg_isready", "-U", "hellolocal"],
      { cwd: root, encoding: "utf8" }
    );
    if (health.status === 0) return true;
    spawnSync(
      process.execPath,
      ["-e", "Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500)"],
      { stdio: "ignore" }
    );
  }
  log("  Figyelem: Postgres még nem ready — migrate lehet, hogy megbukik.");
  return true;
}

function migrateLocalDb() {
  log("  Prisma migrate deploy (helyi DB)…");
  const code = run("pnpm", ["-C", "apps/api", "migrate:deploy"]);
  if (code !== 0) {
    log("");
    log("local:dev ABORT — adatbázis migráció sikertelen.");
    log("  Tipikus ok: hiányzó oszlop (pl. PlatformGuideTranslation.slug), elavult local DB.");
    log("  Javítás:");
    log("    docker compose up -d postgres");
    log("    pnpm -C apps/api migrate:deploy");
    log("  Üres/friss DB: pnpm -C apps/api db:reset   (TRUNCATE — csak local!)");
    log("");
    return false;
  }
  return true;
}

log("");
log("local:dev — helyi docker/dev adatbázis (apps/api/.env)");
log("  Web: http://localhost:5173");
log("  API: http://localhost:3002");
log("  Commit előtt itt nézd meg a változásokat (nem CI-ben először).");
log("");

ensurePostgres();
if (!migrateLocalDb()) {
  process.exit(1);
}

log("");
log("  API + Vite indítása…");
log("  Ha üres a térkép/helyek: pnpm -C apps/api db:seed  (csak local!, TRUNCATE)");
log("");

function start(script) {
  return spawn("pnpm", ["run", script], {
    cwd: root,
    env: process.env,
    stdio: "inherit",
  });
}

const api = start("dev:api");
const web = start("dev:web");
const children = [api, web];

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  for (const child of children) {
    if (child.pid && !child.killed) {
      child.kill(signal);
    }
  }
}

function finish(code) {
  shutdown("SIGTERM");
  process.exit(code ?? 1);
}

process.on("SIGINT", () => finish(130));
process.on("SIGTERM", () => finish(143));

for (const child of children) {
  child.on("error", () => finish(1));
  child.on("exit", (code) => {
    if (!shuttingDown) {
      finish(code ?? 1);
    }
  });
}
