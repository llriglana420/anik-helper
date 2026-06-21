import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import fg from "fast-glob";
import JavaScriptObfuscator from "javascript-obfuscator";
import archiver from "archiver";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const versionFile = path.join(ROOT, "version.json");
const obfuscatorConfigFile = path.join(ROOT, "obfuscator.config.json");

const INCLUDE_GLOBS = [
  "CSXS/**/*",
  "client/**/*",
  "host/**/*",
  "assets/**/*",
  "media/**/*",
  "sripts_t2/**/*",
  "server/**/*"
];

const IGNORE_GLOBS = [
  "**/node_modules/**",
  "**/venv/**",
  "**/__pycache__/**",
  "**/*.pyc",
  "**/*.log",
  "server/hf_token.local",
  "server/models/**",
  "server/checkpoints/**",
  "server/rife_models/**",
  "server/lama_models/**",
  "server/realesrgan_models/**",
  "server/span_models/**",
  "server/gfpgan/**",
  "server/_tmp/**",
  "server/Practical-RIFE/**",
  "server/Real-ESRGAN/**",
  "**/*.pth",
  "**/*.pt",
  "**/*.pkl",
  ".git/**",
  ".github/**",
  "dist/**",
  "scripts/**",
  "node_modules/**",
  "package.json",
  "package-lock.json",
  "obfuscator.config.json",
  "version.json"
];

const OBFUSCATE_SKIP = new Set(["CSInterface.js"]);

function parseArgs(argv) {
  const args = {
    skipObfuscate: false,
    version: null
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--skip-obfuscate") {
      args.skipObfuscate = true;
    } else if (arg === "--version" && argv[i + 1]) {
      args.version = argv[++i].replace(/^v/i, "");
    }
  }

  return args;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function ensureCleanDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

function patchManifestVersion(manifestPath, version) {
  let xml = fs.readFileSync(manifestPath, "utf8");
  xml = xml.replace(/ExtensionBundleVersion="[^"]+"/, 'ExtensionBundleVersion="' + version + '"');
  fs.writeFileSync(manifestPath, xml, "utf8");
}

function patchUpdateJs(updatePath, version, github) {
  let js = fs.readFileSync(updatePath, "utf8");
  js = js.replace(/VERSION:\s*"[^"]+"/, 'VERSION: "v' + version + '"');

  if (github && github.owner) {
    js = js.replace(/owner:\s*"[^"]*"/, 'owner: "' + github.owner + '"');
  }
  if (github && github.repo) {
    js = js.replace(/repo:\s*"[^"]*"/, 'repo: "' + github.repo + '"');
  }

  fs.writeFileSync(updatePath, js, "utf8");
}

function obfuscateJs(source, config) {
  return JavaScriptObfuscator.obfuscate(source, config).getObfuscatedCode();
}

async function copyReleaseTree(outDir, options) {
  const obfuscatorConfig = readJson(obfuscatorConfigFile);
  const files = await fg(INCLUDE_GLOBS, {
    cwd: ROOT,
    ignore: IGNORE_GLOBS,
    dot: false,
    onlyFiles: true
  });

  for (const relativePath of files) {
    const src = path.join(ROOT, relativePath);
    const dest = path.join(outDir, relativePath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    const isClientJs =
      relativePath.startsWith("client/") &&
      relativePath.endsWith(".js") &&
      !OBFUSCATE_SKIP.has(path.basename(relativePath));

    if (isClientJs && !options.skipObfuscate) {
      const source = fs.readFileSync(src, "utf8");
      const obfuscated = obfuscateJs(source, obfuscatorConfig);
      fs.writeFileSync(dest, obfuscated, "utf8");
      continue;
    }

    fs.copyFileSync(src, dest);
  }
}

async function createZip(sourceDir, zipPath) {
  await fs.promises.mkdir(path.dirname(zipPath), { recursive: true });

  const output = fs.createWriteStream(zipPath);
  const archive = archiver("zip", { zlib: { level: 9 } });

  const done = new Promise((resolve, reject) => {
    output.on("close", resolve);
    archive.on("error", reject);
    output.on("error", reject);
  });

  archive.pipe(output);
  archive.directory(sourceDir, path.basename(sourceDir));
  await archive.finalize();
  await done;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const versionMeta = readJson(versionFile);
  const version = args.version || versionMeta.version;
  const extensionId = versionMeta.extensionId || "com.helper.anikmua";

  if (!version) {
    throw new Error("Version is missing. Set version.json or pass --version.");
  }

  const distRoot = path.join(ROOT, "dist");
  const outDir = path.join(distRoot, extensionId);
  const zipPath = path.join(distRoot, extensionId + "-v" + version + ".zip");

  console.log("Building", extensionId, "v" + version);
  console.log("Output:", outDir);

  ensureCleanDir(outDir);

  await copyReleaseTree(outDir, {
    skipObfuscate: args.skipObfuscate
  });

  patchManifestVersion(path.join(outDir, "CSXS", "manifest.xml"), version);
  patchUpdateJs(path.join(outDir, "client", "update.js"), version, versionMeta.github);

  await createZip(outDir, zipPath);

  console.log("Created zip:", zipPath);
  if (args.skipObfuscate) {
    console.log("Obfuscation skipped (--skip-obfuscate)");
  } else {
    console.log("Client JS obfuscated (CSInterface.js excluded)");
  }
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
