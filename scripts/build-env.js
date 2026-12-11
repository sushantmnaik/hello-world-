const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const ENV_PATH = path.join(ROOT, ".env");
const OUT_PATH = path.join(ROOT, "env.js");
const PAGES_DIR = path.join(ROOT, "_site");

function parseDotEnv(content) {
  const vars = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) vars[key] = value;
  }
  return vars;
}

function buildEnvFile(envPath = ENV_PATH, outPath = OUT_PATH, envVars = process.env) {
  const fromFile = fs.existsSync(envPath)
    ? parseDotEnv(fs.readFileSync(envPath, "utf8"))
    : {};

  const publicEnv = {
    TURSO_DATABASE_URL:
      envVars.TURSO_DATABASE_URL ||
      fromFile.TURSO_DATABASE_URL ||
      "libsql://fr-sushantmnaik.aws-ap-south-1.turso.io",
    TURSO_AUTH_TOKEN:
      envVars.TURSO_AUTH_TOKEN ||
      fromFile.TURSO_AUTH_TOKEN ||
      ""
  };

  const output = `// Auto-generated from .env / CI secrets — do not commit this file\nwindow.__ENV__ = ${JSON.stringify(publicEnv, null, 2)};\n`;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, output, "utf8");
  return publicEnv;
}

function buildPagesSite(rootDir = ROOT, outDir = PAGES_DIR, envPath = ENV_PATH, envVars = process.env) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const staticFiles = ["index.html", "login.html", "profile.html", "styles.css", "script.js", "auth.js", "profile.js", "turso.js", ".nojekyll"];
  for (const file of staticFiles) {
    const src = path.join(rootDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(outDir, file));
    }
  }

  const schemaSrc = path.join(rootDir, "db", "schema.sql");
  if (fs.existsSync(schemaSrc)) {
    fs.mkdirSync(path.join(outDir, "db"), { recursive: true });
    fs.copyFileSync(schemaSrc, path.join(outDir, "db", "schema.sql"));
  }

  const publicEnv = buildEnvFile(envPath, path.join(outDir, "env.js"), envVars);
  return { outDir, publicEnv };
}

if (require.main === module) {
  const isPages = process.argv.includes("--pages");
  if (isPages) {
    const { outDir, publicEnv } = buildPagesSite();
    console.log(`Built GitHub Pages site in ${outDir} for ${publicEnv.TURSO_DATABASE_URL} (token ${publicEnv.TURSO_AUTH_TOKEN ? "set" : "EMPTY"})`);
  } else {
    const result = buildEnvFile();
    console.log(`Generated env.js for ${result.TURSO_DATABASE_URL} (token ${result.TURSO_AUTH_TOKEN ? "set" : "EMPTY — add TURSO_AUTH_TOKEN to .env"})`);
  }
}

module.exports = { parseDotEnv, buildEnvFile, buildPagesSite };
