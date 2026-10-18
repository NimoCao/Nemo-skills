#!/usr/bin/env node

import { constants as fsConstants } from "node:fs";
import { access, copyFile, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.resolve(SCRIPT_DIR, "../assets/html-template/bp-deck-template.html");
const TEMPLATE_BRAND_ASSET_PATH = path.resolve(SCRIPT_DIR, "../assets/html-template/assets/sorange-cover-mark.png");
const OUTPUT_BRAND_ASSET = path.join("assets", "sorange-cover-mark.png");
const DEFAULT_TITLE = "Company Investor BP";
const DEFAULT_LAYOUTS = ["hero", "grid", "split", "canvas"];
const VALID_LAYOUTS = new Set(DEFAULT_LAYOUTS);
const TITLE_TOKEN = "{{BP_DECK_TITLE}}";

function usage() {
  return `Usage:
  node new-bp-deck.mjs --out /absolute/path/deck.html [--title "Company Investor BP"] [--layouts hero,grid,split,canvas]
  node new-bp-deck.mjs --out /absolute/path/new-deck-dir [--title "Company Investor BP"] [--layouts hero,canvas,grid,...]

Options:
  --out      Required. Target .html file, or a directory that will receive deck.html.
  --title    Optional document/deck metadata title. Default: ${DEFAULT_TITLE}
  --layouts  Optional comma-separated page-type sequence. Allowed: ${DEFAULT_LAYOUTS.join(", ")}
  -h, --help Show this help message.

The command never overwrites an existing deck.html.`;
}

function fail(message) {
  throw new Error(`${message}\n\n${usage()}`);
}

function readOptionValue(argv, index, name) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) fail(`Missing value for ${name}.`);
  return value;
}

function parseArgs(argv) {
  const options = { out: "", title: DEFAULT_TITLE, layouts: [...DEFAULT_LAYOUTS], help: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "--out") {
      options.out = readOptionValue(argv, index, "--out");
      index += 1;
    } else if (arg.startsWith("--out=")) {
      options.out = arg.slice("--out=".length);
    } else if (arg === "--title") {
      options.title = readOptionValue(argv, index, "--title");
      index += 1;
    } else if (arg.startsWith("--title=")) {
      options.title = arg.slice("--title=".length);
    } else if (arg === "--layouts") {
      options.layouts = readOptionValue(argv, index, "--layouts").split(",").map((value) => value.trim()).filter(Boolean);
      index += 1;
    } else if (arg.startsWith("--layouts=")) {
      options.layouts = arg.slice("--layouts=".length).split(",").map((value) => value.trim()).filter(Boolean);
    } else {
      fail(`Unknown argument: ${arg}`);
    }
  }

  if (!options.help && !options.out.trim()) fail("--out is required.");
  if (!options.title.trim()) fail("--title cannot be empty.");
  if (!options.help && options.layouts.length === 0) fail("--layouts must contain at least one page type.");
  for (const layout of options.layouts) {
    if (!VALID_LAYOUTS.has(layout)) fail(`Unknown layout ${JSON.stringify(layout)}. Allowed: ${DEFAULT_LAYOUTS.join(", ")}.`);
  }
  return options;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function resolveTarget(outValue) {
  const requested = path.resolve(outValue);
  return path.extname(requested).toLowerCase() === ".html"
    ? requested
    : path.join(requested, "deck.html");
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function ensureBrandAsset(targetDirectory) {
  const outputPath = path.join(targetDirectory, OUTPUT_BRAND_ASSET);
  await mkdir(path.dirname(outputPath), { recursive: true });
  if (await exists(outputPath)) {
    const [expected, actual] = await Promise.all([
      readFile(TEMPLATE_BRAND_ASSET_PATH),
      readFile(outputPath),
    ]);
    if (!expected.equals(actual)) {
      throw new Error(`Refusing to overwrite a different existing brand asset: ${outputPath}`);
    }
    return { outputPath, created: false };
  }
  await copyFile(TEMPLATE_BRAND_ASSET_PATH, outputPath, fsConstants.COPYFILE_EXCL);
  return { outputPath, created: true };
}

function instantiateLayouts(template, layouts) {
  const startMarker = "<!-- BP_SLIDES_START -->";
  const endMarker = "<!-- BP_SLIDES_END -->";
  const start = template.indexOf(startMarker);
  const end = template.indexOf(endMarker);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error(`Template is missing ${startMarker} / ${endMarker}.`);
  }

  const pageCount = layouts.length;
  const instances = layouts.map((layout, index) => {
    const markerStart = `<!-- BP_LAYOUT:${layout} START -->`;
    const markerEnd = `<!-- BP_LAYOUT:${layout} END -->`;
    const layoutStart = template.indexOf(markerStart);
    const layoutEnd = template.indexOf(markerEnd);
    if (layoutStart < 0 || layoutEnd < 0 || layoutEnd <= layoutStart) {
      throw new Error(`Template is missing layout block ${layout}.`);
    }

    const pageNumber = index + 1;
    const slideId = `slide-${String(pageNumber).padStart(2, "0")}`;
    let section = template.slice(layoutStart + markerStart.length, layoutEnd).trim();
    section = section
      .replace(/\bid="slide-\d+"/, `id="${slideId}"`)
      .replace(/\bdata-slide-id="slide-\d+"/, `data-slide-id="${slideId}"`)
      .replace(/\baria-label="第 \d+ 页，共 \d+ 页"/, `aria-label="第 ${pageNumber} 页，共 ${pageCount} 页"`)
      .replace(/<span data-page-current>\d+<\/span>/, `<span data-page-current>${pageNumber}</span>`);
    return `      <!-- BP_LAYOUT:${layout} INSTANCE ${pageNumber} -->\n${section}`;
  });

  const replacement = `${startMarker}\n${instances.join("\n\n")}\n\n      ${endMarker}`;
  return `${template.slice(0, start)}${replacement}${template.slice(end + endMarker.length)}`
    .replace(/<span class="bp-preview-counter" aria-live="polite">\d+ \/ \d+<\/span>/, `<span class="bp-preview-counter" aria-live="polite">1 / ${pageCount}</span>`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const targetPath = resolveTarget(options.out);
  const template = await readFile(TEMPLATE_PATH, "utf8");
  if (!template.includes(TITLE_TOKEN)) {
    throw new Error(`Template is missing title token ${TITLE_TOKEN}: ${TEMPLATE_PATH}`);
  }

  const escapedTitle = escapeHtml(options.title.trim());
  const output = instantiateLayouts(template, options.layouts).replaceAll(TITLE_TOKEN, escapedTitle);

  const targetDirectory = path.dirname(targetPath);
  await mkdir(targetDirectory, { recursive: true });
  if (await exists(targetPath)) {
    throw new Error(`Refusing to overwrite existing file: ${targetPath}`);
  }
  const brandAsset = await ensureBrandAsset(targetDirectory);
  try {
    await writeFile(targetPath, output, { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if (brandAsset.created) await unlink(brandAsset.outputPath).catch(() => {});
    if (error?.code === "EEXIST") {
      throw new Error(`Refusing to overwrite existing file: ${targetPath}`);
    }
    throw error;
  }

  process.stdout.write(`Created BP HTML deck: ${targetPath}\n`);
  process.stdout.write(`Title: ${options.title.trim()}\n`);
  process.stdout.write(`Layouts: ${options.layouts.join(",")}\n`);
  process.stdout.write(`Brand asset: ${brandAsset.outputPath}\n`);
}

main().catch((error) => {
  process.stderr.write(`new-bp-deck: ${error.message}\n`);
  process.exitCode = 1;
});
