#!/usr/bin/env node

import { createHash } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const RENDERER_NAME = "bp-html-deck-renderer";
const RENDERER_VERSION = "1.1.0";
const MANIFEST_SCHEMA_VERSION = 1;
const DEFAULT_WIDTH = 1600;
const DEFAULT_HEIGHT = 900;
const DEFAULT_COLUMNS = 4;
const DEFAULT_THUMB_WIDTH = 400;
const READY_TIMEOUT_MS = 30_000;
const DIMENSION_TOLERANCE_PX = 0.5;
const STANDARD_TEMPLATE_ID = "sorange-bp-standard";
const STANDARD_TEMPLATE_VERSION = "1";
const STANDARD_LAYOUTS = ["hero", "grid", "split", "canvas"];
const LEGACY_RECOVERY_MODES = ["editable-html", "inline-svg-bridge", "raster-bridge"];
const FULL_CANVAS_MEDIA_RATIO = 0.92;

const MIME_TYPES = new Map([
  [".avif", "image/avif"],
  [".css", "text/css; charset=utf-8"],
  [".gif", "image/gif"],
  [".htm", "text/html; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".mp4", "video/mp4"],
  [".otf", "font/otf"],
  [".pdf", "application/pdf"],
  [".png", "image/png"],
  [".svg", "image/svg+xml; charset=utf-8"],
  [".ttf", "font/ttf"],
  [".txt", "text/plain; charset=utf-8"],
  [".webm", "video/webm"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);

function usage() {
  return `Usage:
  render-html-deck.mjs --input /absolute/path/deck.html --out /absolute/path/renders [options]

Required:
  --input PATH          Canonical HTML deck
  --out PATH            Render output directory

Options:
  --selector CSS        Slide selector (default: .bp-slide)
  --width PX            Export width (default: 1600)
  --height PX           Export height (default: 900)
  --columns N           Contact-sheet columns (default: 4)
  --thumb-width PX      Contact-sheet thumbnail width (default: 400)
  --chrome PATH         Explicit Chromium/Chrome executable
  --force               Render every slide instead of reusing valid PNGs
  --allow-network       Permit remote HTTP(S) assets; disables incremental reuse
  --help                Show this help

Environment:
  RUNTIME_NODE_MODULES  Bundled node_modules returned by load_workspace_dependencies
  BP_CHROME_PATH        Optional browser executable fallback
`;
}

function parseArgs(argv) {
  const options = {
    selector: ".bp-slide",
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    columns: DEFAULT_COLUMNS,
    thumbWidth: DEFAULT_THUMB_WIDTH,
    force: false,
    allowNetwork: false,
    chrome: undefined,
  };

  const valueFlags = new Map([
    ["--input", "input"],
    ["--out", "out"],
    ["--selector", "selector"],
    ["--width", "width"],
    ["--height", "height"],
    ["--columns", "columns"],
    ["--thumb-width", "thumbWidth"],
    ["--chrome", "chrome"],
  ]);

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (raw === "--help" || raw === "-h") {
      options.help = true;
      continue;
    }
    if (raw === "--force") {
      options.force = true;
      continue;
    }
    if (raw === "--allow-network") {
      options.allowNetwork = true;
      continue;
    }

    const equalsAt = raw.indexOf("=");
    const flag = equalsAt === -1 ? raw : raw.slice(0, equalsAt);
    if (!valueFlags.has(flag)) {
      throw new Error(`Unknown argument: ${raw}\n\n${usage()}`);
    }
    const inlineValue = equalsAt === -1 ? undefined : raw.slice(equalsAt + 1);
    const value = inlineValue ?? argv[index + 1];
    if (value === undefined || (equalsAt === -1 && value.startsWith("--"))) {
      throw new Error(`Missing value for ${flag}`);
    }
    if (equalsAt === -1) index += 1;
    options[valueFlags.get(flag)] = value;
  }

  if (options.help) return options;
  if (!options.input) throw new Error(`--input is required\n\n${usage()}`);
  if (!options.out) throw new Error(`--out is required\n\n${usage()}`);

  for (const key of ["width", "height", "columns", "thumbWidth"]) {
    const parsed = Number(options[key]);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(`--${key === "thumbWidth" ? "thumb-width" : key} must be a positive integer`);
    }
    options[key] = parsed;
  }

  options.input = path.resolve(options.input);
  options.out = path.resolve(options.out);
  if (options.chrome) options.chrome = path.resolve(options.chrome);
  return options;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function sha256File(filePath) {
  return sha256(await readFile(filePath));
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function isExecutable(filePath) {
  if (!filePath) return false;
  try {
    await access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function isInside(rootPath, candidatePath) {
  const relative = path.relative(rootPath, candidatePath);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

async function loadRuntimeModules() {
  const candidates = [
    process.env.RUNTIME_NODE_MODULES,
    process.env.BP_NODE_MODULES,
    path.resolve(path.dirname(process.execPath), "..", "node_modules"),
    ...String(process.env.NODE_PATH ?? "").split(path.delimiter),
    path.join(os.homedir(), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "node", "node_modules"),
  ].filter(Boolean);

  const seen = new Set();
  const attempted = [];
  for (const candidate of candidates) {
    const moduleRoot = path.resolve(candidate);
    if (seen.has(moduleRoot)) continue;
    seen.add(moduleRoot);
    attempted.push(moduleRoot);
    if (!(await exists(path.join(moduleRoot, "playwright", "package.json")))) continue;
    if (!(await exists(path.join(moduleRoot, "sharp", "package.json")))) continue;

    try {
      const runtimeRequire = createRequire(path.join(moduleRoot, "__bp_renderer_loader.cjs"));
      const playwright = runtimeRequire("playwright");
      const sharp = runtimeRequire("sharp");
      const playwrightVersion = runtimeRequire("playwright/package.json").version;
      return {
        moduleRoot,
        playwright,
        playwrightVersion,
        sharp,
        sharpVersion: sharp.versions?.sharp ?? "unknown",
      };
    } catch (error) {
      attempted.push(`${moduleRoot} (${error.message})`);
    }
  }

  throw new Error(
    `Unable to load bundled playwright and sharp. Set RUNTIME_NODE_MODULES to the node_modules path returned by load_workspace_dependencies.\nTried:\n- ${attempted.join("\n- ")}`,
  );
}

async function resolveChrome(explicitPath, chromium) {
  if (explicitPath) {
    if (!(await isExecutable(explicitPath))) {
      throw new Error(`--chrome is not an executable file: ${explicitPath}`);
    }
    return { executablePath: explicitPath, source: "--chrome" };
  }

  const candidates = [];
  if (process.env.BP_CHROME_PATH) {
    candidates.push({ executablePath: path.resolve(process.env.BP_CHROME_PATH), source: "BP_CHROME_PATH" });
  }
  try {
    candidates.push({ executablePath: chromium.executablePath(), source: "playwright" });
  } catch {
    // Playwright can be present without a downloaded browser.
  }
  candidates.push(
    {
      executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      source: "system Google Chrome",
    },
    {
      executablePath: "/Applications/Chromium.app/Contents/MacOS/Chromium",
      source: "system Chromium",
    },
    {
      executablePath: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      source: "system Microsoft Edge",
    },
    {
      executablePath: path.join(os.homedir(), "Applications", "Google Chrome.app", "Contents", "MacOS", "Google Chrome"),
      source: "user Google Chrome",
    },
    { executablePath: "/usr/bin/google-chrome", source: "system Google Chrome" },
    { executablePath: "/usr/bin/google-chrome-stable", source: "system Google Chrome" },
    { executablePath: "/usr/bin/chromium", source: "system Chromium" },
    { executablePath: "/usr/bin/chromium-browser", source: "system Chromium" },
    { executablePath: "/usr/bin/microsoft-edge", source: "system Microsoft Edge" },
  );

  const checked = [];
  for (const candidate of candidates) {
    if (!candidate.executablePath || checked.includes(candidate.executablePath)) continue;
    checked.push(candidate.executablePath);
    if (await isExecutable(candidate.executablePath)) return candidate;
  }

  throw new Error(
    `No usable Chromium browser was found. Pass --chrome PATH or install Chrome.\nChecked:\n- ${checked.join("\n- ")}`,
  );
}

function sendResponse(response, statusCode, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Length": payload.length,
    ...headers,
  });
  response.end(payload);
}

async function startStaticServer(rootDirectory) {
  const root = await realpath(rootDirectory);
  const resourceHashes = new Map();
  const serverErrors = [];

  const server = createServer(async (request, response) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        sendResponse(response, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
        return;
      }

      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      let decodedPath;
      try {
        decodedPath = decodeURIComponent(requestUrl.pathname);
      } catch {
        sendResponse(response, 400, "Bad Request");
        return;
      }
      if (decodedPath.includes("\0")) {
        sendResponse(response, 400, "Bad Request");
        return;
      }

      let candidate = path.resolve(root, `.${decodedPath}`);
      if (!isInside(root, candidate)) {
        sendResponse(response, 403, "Forbidden");
        return;
      }

      let fileStat = await stat(candidate);
      if (fileStat.isDirectory()) {
        candidate = path.join(candidate, "index.html");
        fileStat = await stat(candidate);
      }
      if (!fileStat.isFile()) {
        sendResponse(response, 404, "Not Found");
        return;
      }

      const realCandidate = await realpath(candidate);
      if (!isInside(root, realCandidate)) {
        sendResponse(response, 403, "Forbidden");
        return;
      }

      const data = await readFile(realCandidate);
      resourceHashes.set(realCandidate, sha256(data));
      const contentType = MIME_TYPES.get(path.extname(realCandidate).toLowerCase()) ?? "application/octet-stream";
      const headers = {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
      };
      if (request.method === "HEAD") {
        response.writeHead(200, { "Cache-Control": "no-store", "Content-Length": data.length, ...headers });
        response.end();
      } else {
        sendResponse(response, 200, data, headers);
      }
    } catch (error) {
      const statusCode = error?.code === "ENOENT" || error?.code === "ENOTDIR" ? 404 : 500;
      if (statusCode === 500) serverErrors.push(error?.stack ?? String(error));
      sendResponse(response, statusCode, statusCode === 404 ? "Not Found" : "Internal Server Error");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    await new Promise((resolve) => server.close(resolve));
    throw new Error("Static server did not expose a TCP port");
  }

  return {
    root,
    origin: `http://127.0.0.1:${address.port}`,
    resourceHashes,
    serverErrors,
    async close() {
      if (!server.listening) return;
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

async function readPreviousManifest(manifestPath, warnings) {
  if (!(await exists(manifestPath))) return null;
  try {
    const parsed = JSON.parse(await readFile(manifestPath, "utf8"));
    if (parsed?.schemaVersion !== MANIFEST_SCHEMA_VERSION || !Array.isArray(parsed?.slides)) {
      warnings.push("Existing render-manifest.json has an unsupported schema; all slides will be rendered.");
      return null;
    }
    return parsed;
  } catch (error) {
    warnings.push(`Existing render-manifest.json is unreadable; all slides will be rendered: ${error.message}`);
    return null;
  }
}

async function waitForDeck(page, selector) {
  return page.evaluate(
    async ({ slideSelector, timeoutMs }) => {
      const withTimeout = (promise, label) =>
        Promise.race([
          Promise.resolve(promise),
          new Promise((_, reject) => {
            setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
          }),
        ]);

      let ready = window.__BP_READY__;
      if (typeof ready === "function") ready = ready();
      if (ready !== undefined) await withTimeout(ready, "window.__BP_READY__");

      if (document.fonts?.ready) {
        await withTimeout(document.fonts.ready, "document.fonts.ready");
      }

      let slides;
      try {
        slides = [...document.querySelectorAll(slideSelector)];
      } catch (error) {
        throw new Error(`Invalid slide selector ${JSON.stringify(slideSelector)}: ${error.message}`);
      }

      const imageSet = new Set();
      for (const slide of slides) {
        if (slide.matches("img") && !slide.closest("[data-export-ignore]")) imageSet.add(slide);
        for (const image of slide.querySelectorAll("img")) {
          if (!image.closest("[data-export-ignore]")) imageSet.add(image);
        }
      }
      const images = [...imageSet];
      for (const image of images) image.loading = "eager";

      await withTimeout(
        Promise.all(
          images.map(async (image) => {
            if (!image.complete) {
              await new Promise((resolve) => {
                image.addEventListener("load", resolve, { once: true });
                image.addEventListener("error", resolve, { once: true });
              });
            }
            if (image.naturalWidth > 0 && typeof image.decode === "function") {
              try {
                await image.decode();
              } catch {
                // naturalWidth is checked below; browsers can reject decode after a successful load.
              }
            }
          }),
        ),
        "slide images",
      );

      const brokenImages = images
        .filter((image) => image.naturalWidth <= 0 || image.naturalHeight <= 0)
        .map((image) => ({
          slideId: image.closest("[data-slide-id]")?.getAttribute("data-slide-id") ?? null,
          src: image.currentSrc || image.getAttribute("src") || "(empty src)",
          alt: image.getAttribute("alt") ?? "",
        }));

      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { brokenImages };
    },
    { slideSelector: selector, timeoutMs: READY_TIMEOUT_MS },
  );
}

async function inspectDeck(page, options) {
  return page.evaluate(
    ({
      selector,
      expectedWidth,
      expectedHeight,
      tolerance,
      standardTemplateId,
      standardTemplateVersion,
      standardLayouts,
      legacyRecoveryModes,
      fullCanvasMediaRatio,
    }) => {
      const errors = [];
      const warnings = [];
      const remoteAssets = new Set();
      let slides;
      try {
        slides = [...document.querySelectorAll(selector)];
      } catch (error) {
        return {
          errors: [`Invalid slide selector ${JSON.stringify(selector)}: ${error.message}`],
          warnings,
          remoteAssets: [],
          slides: [],
          sharedShell: "",
          deckMode: "unknown",
        };
      }

      if (slides.length === 0) errors.push(`No slides matched selector ${JSON.stringify(selector)}.`);
      const recoverySlides = slides.filter((slide) => slide.hasAttribute("data-recovery-mode"));
      const deckMode = recoverySlides.length > 0 ? "legacy" : "standard";
      if (deckMode === "legacy" && recoverySlides.length !== slides.length) {
        errors.push(
          `Deck mixes ${recoverySlides.length} legacy recovery slide(s) with ${slides.length - recoverySlides.length} unmarked slide(s); every legacy slide must declare data-recovery-mode.`,
        );
      }
      if (
        deckMode === "standard" &&
        /data:(?:image|font|video|audio)\//i.test(document.documentElement.outerHTML)
      ) {
        errors.push("Standard deck contains a data URI/base64 resource; use a local relative asset or legacy recovery mode.");
      }

      const describe = (element) => {
        const id = element.id ? `#${element.id}` : "";
        const classes = [...element.classList].slice(0, 3).map((name) => `.${name}`).join("");
        const text = (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
        return `${element.tagName.toLowerCase()}${id}${classes}${text ? ` (${JSON.stringify(text)})` : ""}`;
      };

      const isVisible = (element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number.parseFloat(style.opacity || "1") !== 0 &&
          rect.width > 0 &&
          rect.height > 0
        );
      };

      const ids = new Map();
      const slideData = [];
      for (let index = 0; index < slides.length; index += 1) {
        const slide = slides[index];
        const slideNumber = index + 1;
        const id = (slide.getAttribute("data-slide-id") ?? "").trim();
        const layout = (slide.getAttribute("data-layout") ?? "").trim();
        const templateId = (slide.getAttribute("data-template-id") ?? "").trim();
        const templateVersion = (slide.getAttribute("data-template-version") ?? "").trim();
        const recoveryMode = (slide.getAttribute("data-recovery-mode") ?? "").trim();
        if (!id) {
          errors.push(`Slide ${slideNumber} is missing a non-empty data-slide-id.`);
        } else if (ids.has(id)) {
          errors.push(`Duplicate data-slide-id ${JSON.stringify(id)} on slides ${ids.get(id)} and ${slideNumber}.`);
        } else {
          ids.set(id, slideNumber);
        }

        const slideRect = slide.getBoundingClientRect();
        const slideStyle = getComputedStyle(slide);
        if (
          slideStyle.display === "none" ||
          slideStyle.visibility === "hidden" ||
          slideRect.width <= 0 ||
          slideRect.height <= 0
        ) {
          errors.push(`Slide ${slideNumber} (${id || "missing id"}) is not visible in render mode.`);
        }
        if (
          Math.abs(slideRect.width - expectedWidth) > tolerance ||
          Math.abs(slideRect.height - expectedHeight) > tolerance
        ) {
          errors.push(
            `Slide ${slideNumber} (${id || "missing id"}) is ${slideRect.width.toFixed(2)}×${slideRect.height.toFixed(2)}; expected ${expectedWidth}×${expectedHeight}.`,
          );
        }

        const slideIsExport = slide.hasAttribute("data-export-slide");
        const descendantExports = [...slide.querySelectorAll("[data-export-slide]")];
        if (slideIsExport && descendantExports.length > 0) {
          errors.push(`Slide ${slideNumber} (${id || "missing id"}) has data-export-slide on itself and a descendant.`);
        }
        if (descendantExports.length > 1) {
          errors.push(`Slide ${slideNumber} (${id || "missing id"}) has ${descendantExports.length} descendant data-export-slide nodes; expected at most one.`);
        }

        const exportMode = slideIsExport || descendantExports.length === 0 ? "self" : "descendant";
        const exportNode = exportMode === "self" ? slide : descendantExports[0];
        const exportRect = exportNode.getBoundingClientRect();
        const exportStyle = getComputedStyle(exportNode);
        if (
          exportStyle.display === "none" ||
          exportStyle.visibility === "hidden" ||
          exportRect.width <= 0 ||
          exportRect.height <= 0
        ) {
          errors.push(`Slide ${slideNumber} (${id || "missing id"}) export node is not visible.`);
        }
        if (
          Math.abs(exportRect.width - expectedWidth) > tolerance ||
          Math.abs(exportRect.height - expectedHeight) > tolerance
        ) {
          errors.push(
            `Slide ${slideNumber} (${id || "missing id"}) export node is ${exportRect.width.toFixed(2)}×${exportRect.height.toFixed(2)}; expected ${expectedWidth}×${expectedHeight}.`,
          );
        }

        if (deckMode === "standard") {
          if (templateId !== standardTemplateId) {
            errors.push(
              `Slide ${slideNumber} (${id || "missing id"}) has template id ${JSON.stringify(templateId || null)}; expected ${JSON.stringify(standardTemplateId)}.`,
            );
          }
          if (templateVersion !== standardTemplateVersion) {
            errors.push(
              `Slide ${slideNumber} (${id || "missing id"}) has template version ${JSON.stringify(templateVersion || null)}; expected ${JSON.stringify(standardTemplateVersion)}.`,
            );
          }
          if (!standardLayouts.includes(layout)) {
            errors.push(
              `Slide ${slideNumber} (${id || "missing id"}) has unsupported standard layout ${JSON.stringify(layout || null)}; allowed: ${standardLayouts.join(", ")}.`,
            );
          }
          if (!exportNode.querySelector('[data-slot="title"]')) {
            errors.push(`Slide ${slideNumber} (${id || "missing id"}) is missing data-slot="title".`);
          }
          if (layout !== "hero") {
            for (const requiredSlot of ["eyebrow", "subtitle", "body", "footer"]) {
              if (!exportNode.querySelector(`[data-slot="${requiredSlot}"]`)) {
                errors.push(`Slide ${slideNumber} (${id || "missing id"}) is missing data-slot="${requiredSlot}".`);
              }
            }
          }

          const embeddedRaster = exportNode.querySelector("svg image, svg use[href^='data:'], svg use[xlink\\:href^='data:']");
          if (embeddedRaster) {
            errors.push(
              `Slide ${slideNumber} (${id || "missing id"}) embeds raster media inside SVG; standard pages must use HTML/CSS and bounded local evidence assets.`,
            );
          }

          for (const image of exportNode.querySelectorAll("img")) {
            if (image.closest("[data-export-ignore], .speaker-notes") || !isVisible(image)) continue;
            const role = (image.getAttribute("data-role") ?? "").trim();
            if (role !== "brand-mark" && role !== "evidence") {
              errors.push(
                `Slide ${slideNumber} (${id || "missing id"}) has an image without data-role="brand-mark|evidence": ${describe(image)}.`,
              );
            }
            if (!image.closest('[data-slot="visual"]')) {
              errors.push(
                `Slide ${slideNumber} (${id || "missing id"}) has an image outside data-slot="visual": ${describe(image)}.`,
              );
            }
          }

          const fullCanvasMedia = [];
          for (const element of exportNode.querySelectorAll("img, svg, canvas, video, iframe")) {
            if (element.closest("[data-export-ignore], .speaker-notes") || !isVisible(element)) continue;
            const rect = element.getBoundingClientRect();
            const coversCanvas =
              rect.width >= exportRect.width * fullCanvasMediaRatio &&
              rect.height >= exportRect.height * fullCanvasMediaRatio;
            if (coversCanvas) fullCanvasMedia.push(describe(element));
          }
          if (fullCanvasMedia.length > 0) {
            errors.push(
              `Slide ${slideNumber} (${id || "missing id"}) uses full-canvas media in standard mode: ${fullCanvasMedia.join("; ")}. Rebuild the layout from the shared HTML template.`,
            );
          }
        } else if (!legacyRecoveryModes.includes(recoveryMode)) {
          errors.push(
            `Slide ${slideNumber} (${id || "missing id"}) has unsupported legacy recovery mode ${JSON.stringify(recoveryMode || null)}; allowed: ${legacyRecoveryModes.join(", ")}.`,
          );
        }

        const semanticSelector = [
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
          "p",
          "li",
          "blockquote",
          "figcaption",
          "table",
          "dl",
          "dt",
          "dd",
          "svg text",
          "[data-semantic]",
        ].join(",");
        const overflow = [];
        for (const element of exportNode.querySelectorAll(semanticSelector)) {
          if (
            element.closest("[data-export-ignore], .speaker-notes, [data-overflow-ok]") ||
            !isVisible(element)
          ) {
            continue;
          }
          const rect = element.getBoundingClientRect();
          const outside =
            rect.left < exportRect.left - 1 ||
            rect.top < exportRect.top - 1 ||
            rect.right > exportRect.right + 1 ||
            rect.bottom > exportRect.bottom + 1;
          const clientWidth = Number(element.clientWidth ?? 0);
          const clientHeight = Number(element.clientHeight ?? 0);
          const elementStyle = getComputedStyle(element);
          const clipsX = ["auto", "clip", "hidden", "scroll"].includes(elementStyle.overflowX);
          const clipsY = ["auto", "clip", "hidden", "scroll"].includes(elementStyle.overflowY);
          const internallyClipped =
            (clipsX && clientWidth > 0 && Number(element.scrollWidth ?? 0) > clientWidth + 2) ||
            (clipsY && clientHeight > 0 && Number(element.scrollHeight ?? 0) > clientHeight + 2);
          if (outside || internallyClipped) {
            overflow.push({ element: describe(element), outside, internallyClipped });
          }
        }
        if (overflow.length > 0) {
          const examples = overflow
            .slice(0, 8)
            .map((item) => `${item.element}${item.outside ? " outside canvas" : ""}${item.internallyClipped ? " internally clipped" : ""}`)
            .join("; ");
          errors.push(
            `Slide ${slideNumber} (${id || "missing id"}) has ${overflow.length} overflowing semantic element(s): ${examples}${overflow.length > 8 ? "; …" : ""}`,
          );
        }

        const visualClone = slide.cloneNode(true);
        for (const ignored of visualClone.querySelectorAll("[data-export-ignore], .speaker-notes")) {
          ignored.remove();
        }

        slideData.push({
          id,
          index: slideNumber,
          layout,
          templateId: templateId || null,
          templateVersion: templateVersion || null,
          recoveryMode: recoveryMode || null,
          exportMode,
          width: exportRect.width,
          height: exportRect.height,
          slideHtml: visualClone.outerHTML,
          semanticOverflow: overflow,
        });
      }

      const addRemote = (value, context) => {
        if (!value) return;
        try {
          const url = new URL(value, location.href);
          if ((url.protocol === "http:" || url.protocol === "https:") && url.origin !== location.origin) {
            remoteAssets.add(`${url.href} (${context})`);
          }
        } catch {
          // Invalid resource values are reported by browser load failures when used.
        }
      };

      const simpleResources = [
        ["img[src]", "src"],
        ["script[src]", "src"],
        ["source[src]", "src"],
        ["video[src]", "src"],
        ["video[poster]", "poster"],
        ["audio[src]", "src"],
        ["iframe[src]", "src"],
        ["embed[src]", "src"],
        ["object[data]", "data"],
        ["input[type='image'][src]", "src"],
        ["link[rel~='stylesheet'][href]", "href"],
        ["link[rel~='preload'][href]", "href"],
        ["link[rel~='icon'][href]", "href"],
      ];
      for (const [resourceSelector, attribute] of simpleResources) {
        for (const element of document.querySelectorAll(resourceSelector)) {
          addRemote(element.getAttribute(attribute), `${element.tagName.toLowerCase()}[${attribute}]`);
        }
      }
      for (const element of document.querySelectorAll("img[srcset], source[srcset]")) {
        for (const candidate of (element.getAttribute("srcset") ?? "").split(",")) {
          addRemote(candidate.trim().split(/\s+/)[0], `${element.tagName.toLowerCase()}[srcset]`);
        }
      }
      const cssUrlPattern = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
      for (const element of document.querySelectorAll("style, [style]")) {
        const css = element.tagName === "STYLE" ? element.textContent ?? "" : element.getAttribute("style") ?? "";
        for (const match of css.matchAll(cssUrlPattern)) addRemote(match[2], "CSS url()");
      }

      const clone = document.documentElement.cloneNode(true);
      try {
        for (const slide of clone.querySelectorAll(selector)) {
          const placeholder = document.createElement("div");
          placeholder.setAttribute("data-bp-slide-placeholder", "");
          slide.replaceWith(placeholder);
        }
      } catch {
        // Invalid selectors were already reported above.
      }
      const doctype = document.doctype
        ? `<!DOCTYPE ${document.doctype.name}${document.doctype.publicId ? ` PUBLIC "${document.doctype.publicId}"` : ""}${document.doctype.systemId ? ` "${document.doctype.systemId}"` : ""}>`
        : "";
      const sharedShell = `${doctype}${clone.outerHTML}`;

      return {
        errors,
        warnings,
        remoteAssets: [...remoteAssets].sort(),
        slides: slideData,
        sharedShell,
        deckMode,
      };
    },
    {
      selector: options.selector,
      expectedWidth: options.width,
      expectedHeight: options.height,
      tolerance: DIMENSION_TOLERANCE_PX,
      standardTemplateId: STANDARD_TEMPLATE_ID,
      standardTemplateVersion: STANDARD_TEMPLATE_VERSION,
      standardLayouts: STANDARD_LAYOUTS,
      legacyRecoveryModes: LEGACY_RECOVERY_MODES,
      fullCanvasMediaRatio: FULL_CANVAS_MEDIA_RATIO,
    },
  );
}

function formatFailures(title, failures) {
  if (failures.length === 0) return "";
  return `${title}\n${failures.map((failure) => `- ${failure}`).join("\n")}`;
}

async function canReuseSlide({ previousSlide, expectedSourceHash, pngPath, width, height, sharp }) {
  if (!previousSlide) return null;
  if (previousSlide.sourceSha256 !== expectedSourceHash) return null;
  if (previousSlide.width !== width || previousSlide.height !== height) return null;
  if (!(await exists(pngPath))) return null;
  try {
    const [actualHash, metadata] = await Promise.all([sha256File(pngPath), sharp(pngPath).metadata()]);
    if (actualHash !== previousSlide.pngSha256) return null;
    if (metadata.width !== width || metadata.height !== height || metadata.format !== "png") return null;
    return { pngSha256: actualHash };
  } catch {
    return null;
  }
}

async function buildContactSheet({ sharp, slides, outputPath, width, height, columns, thumbWidth }) {
  const gap = 16;
  const padding = 16;
  const actualColumns = Math.min(columns, slides.length);
  const rows = Math.ceil(slides.length / actualColumns);
  const thumbHeight = Math.round((thumbWidth * height) / width);
  const sheetWidth = padding * 2 + actualColumns * thumbWidth + (actualColumns - 1) * gap;
  const sheetHeight = padding * 2 + rows * thumbHeight + (rows - 1) * gap;
  const composite = [];

  for (let index = 0; index < slides.length; index += 1) {
    const input = await sharp(slides[index].localPath)
      .resize(thumbWidth, thumbHeight, {
        fit: "contain",
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .png()
      .toBuffer();
    composite.push({
      input,
      left: padding + (index % actualColumns) * (thumbWidth + gap),
      top: padding + Math.floor(index / actualColumns) * (thumbHeight + gap),
    });
  }

  await sharp({
    create: {
      width: sheetWidth,
      height: sheetHeight,
      channels: 4,
      background: { r: 236, g: 239, b: 244, alpha: 1 },
    },
  })
    .composite(composite)
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  return { width: sheetWidth, height: sheetHeight, thumbWidth, thumbHeight, columns: actualColumns, rows };
}

async function replaceAtomically(sourcePath, destinationPath) {
  await rename(sourcePath, destinationPath);
}

async function renderDeck(options) {
  const inputStat = await stat(options.input).catch((error) => {
    throw new Error(`Cannot read --input ${options.input}: ${error.message}`);
  });
  if (!inputStat.isFile()) throw new Error(`--input is not a file: ${options.input}`);
  if (!/\.html?$/i.test(options.input)) throw new Error(`--input must be an HTML file: ${options.input}`);

  await mkdir(options.out, { recursive: true });
  const warnings = [];
  const manifestPath = path.join(options.out, "render-manifest.json");
  const previousManifest = await readPreviousManifest(manifestPath, warnings);
  const runtime = await loadRuntimeModules();
  const chrome = await resolveChrome(options.chrome, runtime.playwright.chromium);

  let staticServer;
  let browser;
  let stageDirectory;
  try {
    staticServer = await startStaticServer(path.dirname(options.input));
    const inputRealPath = await realpath(options.input);
    const deckUrl = `${staticServer.origin}/${encodeURIComponent(path.basename(options.input))}?render=1`;

    browser = await runtime.playwright.chromium.launch({
      headless: true,
      executablePath: chrome.executablePath,
      args: ["--hide-scrollbars"],
    });
    const browserVersion = await browser.version();
    const context = await browser.newContext({
      viewport: { width: options.width, height: options.height },
      deviceScaleFactor: 1,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      colorScheme: "light",
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(READY_TIMEOUT_MS);

    const blockedRemoteRequests = new Set();
    const observedRemoteRequests = new Set();
    const failedRequests = new Set();
    const httpErrors = new Set();
    const pageErrors = [];
    const consoleErrors = [];

    await page.route("**/*", async (route) => {
      const requestUrl = route.request().url();
      let parsed;
      try {
        parsed = new URL(requestUrl);
      } catch {
        await route.continue();
        return;
      }
      const isRemote =
        (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.origin !== staticServer.origin;
      if (isRemote) observedRemoteRequests.add(requestUrl);
      if (isRemote && !options.allowNetwork) {
        blockedRemoteRequests.add(requestUrl);
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });

    page.on("requestfailed", (request) => {
      const url = request.url();
      if (!blockedRemoteRequests.has(url)) {
        failedRequests.add(`${url}: ${request.failure()?.errorText ?? "request failed"}`);
      }
    });
    page.on("response", (response) => {
      if (response.status() >= 400) {
        httpErrors.add(`${response.status()} ${response.url()}`);
      }
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });

    const response = await page.goto(deckUrl, { waitUntil: "load", timeout: READY_TIMEOUT_MS });
    if (!response?.ok()) throw new Error(`Deck navigation failed: ${response?.status() ?? "no response"} ${deckUrl}`);

    await page.addStyleTag({
      content: `
        [data-export-ignore] { display: none !important; }
        *, *::before, *::after {
          animation-delay: 0s !important;
          animation-duration: 0s !important;
          animation-iteration-count: 1 !important;
          caret-color: transparent !important;
          scroll-behavior: auto !important;
          transition-delay: 0s !important;
          transition-duration: 0s !important;
        }
      `,
    });

    const readiness = await waitForDeck(page, options.selector);
    const inspection = await inspectDeck(page, options);

    for (const error of pageErrors) inspection.errors.push(`Page JavaScript error: ${error}`);
    for (const error of staticServer.serverErrors) inspection.errors.push(`Static server error: ${error}`);
    for (const error of failedRequests) inspection.errors.push(`Failed resource request: ${error}`);
    for (const error of httpErrors) inspection.errors.push(`HTTP resource error: ${error}`);
    for (const image of readiness.brokenImages) {
      inspection.errors.push(
        `Broken image${image.slideId ? ` on ${image.slideId}` : ""}: ${image.src}${image.alt ? ` (alt=${JSON.stringify(image.alt)})` : ""}`,
      );
    }

    const remoteAssets = [...new Set([
      ...inspection.remoteAssets,
      ...observedRemoteRequests,
      ...blockedRemoteRequests,
    ])].sort();
    if (!options.allowNetwork && remoteAssets.length > 0) {
      inspection.errors.push(`Remote assets are blocked by default: ${remoteAssets.join(", ")}`);
    } else if (remoteAssets.length > 0) {
      warnings.push(
        `Remote assets were allowed, so incremental reuse is disabled for this run: ${remoteAssets.join(", ")}`,
      );
    }
    for (const warning of inspection.warnings) warnings.push(warning);
    for (const message of consoleErrors) warnings.push(`Browser console error: ${message}`);

    if (inspection.errors.length > 0) {
      throw new Error(formatFailures("HTML deck validation failed:", inspection.errors));
    }

    const localResources = [...staticServer.resourceHashes.entries()]
      .filter(([filePath]) => filePath !== inputRealPath)
      .map(([filePath, resourceSha256]) => ({
        path: path.relative(staticServer.root, filePath).split(path.sep).join("/"),
        sha256: resourceSha256,
      }))
      .sort((left, right) => left.path.localeCompare(right.path));

    const environmentFingerprint = {
      renderer: `${RENDERER_NAME}@${RENDERER_VERSION}`,
      node: process.version,
      playwright: runtime.playwrightVersion,
      sharp: runtime.sharpVersion,
      browser: browserVersion,
      selector: options.selector,
      width: options.width,
      height: options.height,
      deviceScaleFactor: 1,
    };
    const sharedSourceSha256 = sha256(
      stableStringify({
        environment: environmentFingerprint,
        sharedShell: inspection.sharedShell,
        localResources,
      }),
    );
    const originalHtmlSha256 = await sha256File(options.input);
    const incrementalAllowed = !options.force && remoteAssets.length === 0;
    const previousByIndex = new Map(
      (previousManifest?.slides ?? []).map((slide) => [`${slide.index}:${slide.id}:${slide.file}`, slide]),
    );

    stageDirectory = await mkdtemp(path.join(options.out, ".bp-render-stage-"));
    const digits = Math.max(2, String(inspection.slides.length).length);
    const slideOutputs = [];
    let renderedCount = 0;
    let reusedCount = 0;

    for (const slide of inspection.slides) {
      const file = `slide-${String(slide.index).padStart(digits, "0")}.png`;
      const destinationPath = path.join(options.out, file);
      const stagedPath = path.join(stageDirectory, file);
      const sourceSha256 = sha256(
        stableStringify({
          sharedSourceSha256,
          index: slide.index,
          id: slide.id,
          layout: slide.layout,
          templateId: slide.templateId,
          templateVersion: slide.templateVersion,
          recoveryMode: slide.recoveryMode,
          exportMode: slide.exportMode,
          slideHtml: slide.slideHtml,
        }),
      );
      const previousSlide = previousByIndex.get(`${slide.index}:${slide.id}:${file}`);
      const reused = incrementalAllowed
        ? await canReuseSlide({
            previousSlide,
            expectedSourceHash: sourceSha256,
            pngPath: destinationPath,
            width: options.width,
            height: options.height,
            sharp: runtime.sharp,
          })
        : null;

      if (reused) {
        reusedCount += 1;
        slideOutputs.push({
          index: slide.index,
          id: slide.id,
          layout: slide.layout,
          templateId: slide.templateId,
          templateVersion: slide.templateVersion,
          recoveryMode: slide.recoveryMode,
          file,
          localPath: destinationPath,
          sourceSha256,
          pngSha256: reused.pngSha256,
          width: options.width,
          height: options.height,
          status: "reused",
        });
        process.stdout.write(`[bp-render] reuse  ${file} (${slide.id})\n`);
        continue;
      }

      const slideLocator = page.locator(options.selector).nth(slide.index - 1);
      const exportLocator =
        slide.exportMode === "self" ? slideLocator : slideLocator.locator("[data-export-slide]").first();
      await exportLocator.scrollIntoViewIfNeeded();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await exportLocator.screenshot({
        path: stagedPath,
        type: "png",
        animations: "disabled",
        caret: "hide",
        scale: "css",
        timeout: READY_TIMEOUT_MS,
      });

      const metadata = await runtime.sharp(stagedPath).metadata();
      if (metadata.format !== "png" || metadata.width !== options.width || metadata.height !== options.height) {
        throw new Error(
          `${file} rendered as ${metadata.format ?? "unknown"} ${metadata.width ?? "?"}×${metadata.height ?? "?"}; expected PNG ${options.width}×${options.height}.`,
        );
      }
      const pngSha256 = await sha256File(stagedPath);
      renderedCount += 1;
      slideOutputs.push({
        index: slide.index,
        id: slide.id,
        layout: slide.layout,
        templateId: slide.templateId,
        templateVersion: slide.templateVersion,
        recoveryMode: slide.recoveryMode,
        file,
        localPath: stagedPath,
        destinationPath,
        sourceSha256,
        pngSha256,
        width: options.width,
        height: options.height,
        status: "rendered",
      });
      process.stdout.write(`[bp-render] render ${file} (${slide.id})\n`);
    }

    const stagedContactSheet = path.join(stageDirectory, "contact-sheet.png");
    const contactSheetGeometry = await buildContactSheet({
      sharp: runtime.sharp,
      slides: slideOutputs,
      outputPath: stagedContactSheet,
      width: options.width,
      height: options.height,
      columns: options.columns,
      thumbWidth: options.thumbWidth,
    });
    const contactSheetSha256 = await sha256File(stagedContactSheet);

    const manifest = {
      schemaVersion: MANIFEST_SCHEMA_VERSION,
      renderer: { name: RENDERER_NAME, version: RENDERER_VERSION },
      generatedAt: new Date().toISOString(),
      source: {
        input: options.input,
        htmlSha256: originalHtmlSha256,
        sharedSourceSha256,
        selector: options.selector,
        width: options.width,
        height: options.height,
        deckMode: inspection.deckMode,
        template:
          inspection.deckMode === "standard"
            ? { id: STANDARD_TEMPLATE_ID, version: STANDARD_TEMPLATE_VERSION }
            : { id: null, version: null },
      },
      environment: {
        node: process.version,
        moduleRoot: runtime.moduleRoot,
        playwright: runtime.playwrightVersion,
        sharp: runtime.sharpVersion,
        browser: browserVersion,
        browserExecutable: chrome.executablePath,
        browserSource: chrome.source,
      },
      options: {
        allowNetwork: options.allowNetwork,
        force: options.force,
        columns: options.columns,
        thumbWidth: options.thumbWidth,
      },
      incremental: {
        enabled: incrementalAllowed,
        rendered: renderedCount,
        reused: reusedCount,
        disabledReason: options.force
          ? "--force"
          : remoteAssets.length > 0
            ? "remote assets were allowed"
            : null,
      },
      resources: localResources,
      remoteAssets,
      warnings,
      slides: slideOutputs.map(({ localPath, destinationPath, ...slide }) => slide),
      contactSheet: {
        file: "contact-sheet.png",
        sha256: contactSheetSha256,
        ...contactSheetGeometry,
      },
    };

    const stagedManifest = path.join(stageDirectory, "render-manifest.json");
    await writeFile(stagedManifest, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    for (const slide of slideOutputs) {
      if (slide.status !== "rendered") continue;
      await replaceAtomically(slide.localPath, slide.destinationPath);
      slide.localPath = slide.destinationPath;
    }
    await replaceAtomically(stagedContactSheet, path.join(options.out, "contact-sheet.png"));
    await replaceAtomically(stagedManifest, manifestPath);

    const currentFiles = new Set(slideOutputs.map((slide) => slide.file));
    for (const oldSlide of previousManifest?.slides ?? []) {
      if (
        typeof oldSlide.file !== "string" ||
        currentFiles.has(oldSlide.file) ||
        !/^slide-\d+\.png$/.test(oldSlide.file)
      ) {
        continue;
      }
      const stalePath = path.resolve(options.out, oldSlide.file);
      if (isInside(options.out, stalePath)) await unlink(stalePath).catch(() => {});
    }

    process.stdout.write(
      `[bp-render] complete: ${slideOutputs.length} slides (${renderedCount} rendered, ${reusedCount} reused)\n` +
        `[bp-render] contact sheet: ${path.join(options.out, "contact-sheet.png")}\n` +
        `[bp-render] manifest: ${manifestPath}\n`,
    );
    if (warnings.length > 0) {
      process.stdout.write(`[bp-render] warnings:\n${warnings.map((warning) => `- ${warning}`).join("\n")}\n`);
    }

    await context.close();
    return manifest;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (staticServer) await staticServer.close().catch(() => {});
    if (stageDirectory) await rm(stageDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
    if (options.help) {
      process.stdout.write(usage());
      return;
    }
    await renderDeck(options);
  } catch (error) {
    const suffix = process.env.BP_RENDER_DEBUG && error?.stack ? `\n${error.stack}` : "";
    process.stderr.write(`[bp-render] ERROR: ${error?.message ?? String(error)}${suffix}\n`);
    process.exitCode = 1;
  }
}

await main();
