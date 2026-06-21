import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import { chmodSync } from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const versionFile = path.join(ROOT, "version.json");
const toolsDir = path.join(ROOT, "tools", "zxp");
const buildSecretsDir = path.join(ROOT, "build", "secrets");

const ZXP_TOOL_BASE =
  "https://github.com/Adobe-CEP/CEP-Resources/raw/master/ZXPSignCMD/4.1.3";

const ZXP_TOOL_URLS = {
  win32: ZXP_TOOL_BASE + "/Win32/ZXPSignCmd.exe",
  darwin: ZXP_TOOL_BASE + "/macOS/ZXPSignCmd"
};

const CERT_COUNTRY = "RU";
const CERT_REGION = "Moscow";
const CERT_ORG = "Anik Helper";
const CERT_CN = "com.helper.anikmua";
const CERT_PASSWORD = process.env.ZXP_CERT_PASSWORD || "anik-helper-build";

function parseArgs(argv) {
  const args = { version: null };

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--version" && argv[i + 1]) {
      args.version = argv[++i].replace(/^v/i, "");
    }
  }

  return args;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function downloadFile(url, destPath) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("Failed to download ZXPSignCmd: " + response.status + " " + url);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buffer);
}

function getZxpCmdPath() {
  const platform = process.platform;

  if (!ZXP_TOOL_URLS[platform]) {
    throw new Error("Unsupported platform for ZXP build: " + platform);
  }

  const fileName = platform === "win32" ? "ZXPSignCmd.exe" : "ZXPSignCmd";
  const localPath = path.join(toolsDir, fileName);

  if (!fs.existsSync(localPath)) {
    throw new Error(
      "ZXPSignCmd not found at " +
        localPath +
        ". Run npm run setup:zxp or let CI download it before signing."
    );
  }

  if (platform !== "win32") {
    try {
      chmodSync(localPath, 0o755);
    } catch (ignore) {}
  }

  return localPath;
}

async function ensureZxpTool() {
  const platform = process.platform;
  const fileName = platform === "win32" ? "ZXPSignCmd.exe" : "ZXPSignCmd";
  const localPath = path.join(toolsDir, fileName);

  if (fs.existsSync(localPath)) {
    return localPath;
  }

  console.log("Downloading ZXPSignCmd for", platform, "...");
  await downloadFile(ZXP_TOOL_URLS[platform], localPath);

  if (platform !== "win32") {
    chmodSync(localPath, 0o755);
  }

  return localPath;
}

function ensureCertificate(zxpCmd) {
  fs.mkdirSync(buildSecretsDir, { recursive: true });
  const certPath = path.join(buildSecretsDir, "anik-helper.p12");

  if (fs.existsSync(certPath)) {
    return certPath;
  }

  console.log("Creating self-signed certificate for ZXP...");
  execFileSync(
    zxpCmd,
    [
      "-selfSignedCert",
      CERT_COUNTRY,
      CERT_REGION,
      CERT_ORG,
      CERT_CN,
      CERT_PASSWORD,
      certPath
    ],
    { stdio: "inherit" }
  );

  return certPath;
}

function signExtension(zxpCmd, inputDir, outputZxp, certPath) {
  console.log("Signing ZXP:", outputZxp);

  execFileSync(
    zxpCmd,
    [
      "-sign",
      inputDir,
      outputZxp,
      certPath,
      CERT_PASSWORD,
      "-tsa",
      "http://timestamp.digicert.com/"
    ],
    { stdio: "inherit" }
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const versionMeta = readJson(versionFile);
  const version = args.version || versionMeta.version;
  const extensionId = versionMeta.extensionId || "com.helper.anikmua";
  const inputDir = path.join(ROOT, "dist", extensionId);
  const outputZxp = path.join(ROOT, "dist", extensionId + "-v" + version + ".zxp");

  if (!version) {
    throw new Error("Version is missing. Set version.json or pass --version.");
  }

  if (!fs.existsSync(inputDir)) {
    throw new Error("Build folder not found: " + inputDir + ". Run npm run build first.");
  }

  const zxpCmd = process.env.ZXP_CMD ? process.env.ZXP_CMD : await ensureZxpTool();
  const certPath = ensureCertificate(zxpCmd);

  if (fs.existsSync(outputZxp)) {
    fs.rmSync(outputZxp, { force: true });
  }

  signExtension(zxpCmd, inputDir, outputZxp, certPath);

  console.log("Created ZXP:", outputZxp);
  console.log("Install with Anastasiy Extension Manager or ExManCmd.");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});

export { ensureZxpTool, getZxpCmdPath };
