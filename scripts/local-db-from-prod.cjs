#!/usr/bin/env node
/**
 * Mirror a remote (usually production) Postgres into the local DATABASE_URL.
 *
 * Requires: pg_dump + pg_restore (or psql) on PATH, Docker local Postgres up.
 *
 * Usage:
 *   PROD_DATABASE_URL='postgresql://…' pnpm local:db:from-prod --yes
 *
 * Optional:
 *   TARGET_DATABASE_URL  — defaults to apps/api/.env DATABASE_URL
 *   DUMP_FILE            — keep the custom-format dump path
 *
 * Safety: refuses to write into a host that looks like production/staging.
 * Does NOT anonymize — local DB will contain real PII. Use only on your machine.
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

const root = path.resolve(__dirname, "..");
const yes = process.argv.includes("--yes") || process.argv.includes("-y");

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function parseDbUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Érvénytelen DATABASE_URL: ${url.slice(0, 32)}…`);
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error(`Nem Postgres URL: ${parsed.protocol}`);
  }
  return {
    host: parsed.hostname || "localhost",
    port: parsed.port || "5432",
    user: decodeURIComponent(parsed.username || ""),
    password: decodeURIComponent(parsed.password || ""),
    database: decodeURIComponent((parsed.pathname || "/").replace(/^\//, "")),
    url,
  };
}

function looksRemoteProd(host) {
  const h = host.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "postgres") {
    return false;
  }
  return true;
}

function looksUnsafeTarget(host) {
  const h = host.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1") return false;
  // docker compose service name on local network
  if (h === "postgres" || h === "hellolocal-db") return false;
  return /render\.com|neon\.tech|supabase\.co|amazonaws\.com|hello-?local|hetzner|digitalocean|railway|fly\.io/i.test(
    h
  ) || !/^(localhost|127\.|0\.0\.0\.0|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(h);
}

function needBin(name) {
  const r = spawnSync(name, ["--version"], { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(`Hiányzik a PATH-ról: ${name}`);
    console.error("Telepítsd a PostgreSQL client toolokat (pg_dump / pg_restore).");
    process.exit(1);
  }
}

function run(cmd, args, env) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) {
    process.exit(r.status || 1);
  }
}

function main() {
  const apiEnv = loadDotEnv(path.join(root, "apps/api/.env"));
  const sourceUrl =
    process.env.PROD_DATABASE_URL ||
    process.env.SOURCE_DATABASE_URL ||
    apiEnv.PROD_DATABASE_URL ||
    "";
  const targetUrl =
    process.env.TARGET_DATABASE_URL ||
    process.env.DATABASE_URL ||
    apiEnv.DATABASE_URL ||
    "";

  if (!sourceUrl) {
    console.error("");
    console.error("Állítsd be a forrás URL-t:");
    console.error("  PROD_DATABASE_URL='postgresql://…' pnpm local:db:from-prod --yes");
    console.error("");
    console.error("A URL-t ne commitold. Render/Neon External Database URL ajánlott.");
    process.exit(1);
  }
  if (!targetUrl) {
    console.error("Nincs cél DATABASE_URL (apps/api/.env vagy TARGET_DATABASE_URL).");
    process.exit(1);
  }

  const source = parseDbUrl(sourceUrl);
  const target = parseDbUrl(targetUrl);

  if (!looksRemoteProd(source.host) && source.host === target.host && source.database === target.database) {
    console.error("A forrás és a cél ugyanaz — abort.");
    process.exit(1);
  }

  if (looksUnsafeTarget(target.host)) {
    console.error(`A cél host nem tűnik helyi DB-nek (${target.host}). Abort.`);
    console.error("Csak localhost / 127.0.0.1 / helyi docker postgres-re írunk.");
    process.exit(1);
  }

  if (!yes) {
    console.error("");
    console.error("Ez FELÜLÍRJA a helyi adatbázist a forrás teljes tartalmával (PII is).");
    console.error(`  Forrás: ${source.user}@${source.host}:${source.port}/${source.database}`);
    console.error(`  Cél:    ${target.user}@${target.host}:${target.port}/${target.database}`);
    console.error("");
    console.error("Futtasd újra: pnpm local:db:from-prod --yes");
    process.exit(1);
  }

  needBin("pg_dump");
  needBin("pg_restore");

  const dumpFile =
    process.env.DUMP_FILE ||
    path.join(os.tmpdir(), `hellolocal-prod-${Date.now()}.dump`);

  console.error("");
  console.error("1/2  pg_dump (custom) ← forrás…");
  run(
    "pg_dump",
    [
      "--format=custom",
      "--no-owner",
      "--no-acl",
      "--dbname",
      source.url,
      "--file",
      dumpFile,
    ],
    source.password ? { PGPASSWORD: source.password } : {}
  );

  console.error("2/2  pg_restore --clean --if-exists → helyi DB…");
  run(
    "pg_restore",
    [
      "--clean",
      "--if-exists",
      "--no-owner",
      "--no-acl",
      "--dbname",
      target.url,
      dumpFile,
    ],
    target.password ? { PGPASSWORD: target.password } : {}
  );

  if (!process.env.DUMP_FILE) {
    try {
      fs.unlinkSync(dumpFile);
    } catch {
      /* ignore */
    }
  } else {
    console.error(`Dump megmaradt: ${dumpFile}`);
  }

  console.error("");
  console.error("Kész. Indítsd újra az API-t (pnpm local:dev / dev:api).");
  console.error("Schema sync: pnpm local:migrate  (ha a dump után drift van).");
  console.error("");
}

main();
