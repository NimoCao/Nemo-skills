#!/usr/bin/env node
import { readFile, writeFile, mkdir, copyFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const usage = 'new-customer-deck.mjs --out /absolute/path/deck.html [--title "SOrange 客户解决方案"]';
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function main() {
  const args = process.argv.slice(2), options = {};
  if (args.includes('--help') || args.includes('-h')) { console.log(usage); return; }
  for (let i = 0; i < args.length; i += 2) {
    if (!['--out', '--title'].includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(usage);
    options[args[i].slice(2)] = args[i + 1];
  }
  if (!options.out) throw new Error(usage);
  const requested = path.resolve(options.out);
  const dest = path.extname(requested).toLowerCase() === '.html' ? requested : path.join(requested, 'deck.html');
  if (await exists(dest)) throw new Error(`Refusing to overwrite ${dest}`);
  const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/customer-html-template');
  let html = await readFile(path.join(source, 'deck.html'), 'utf8');
  if (options.title) {
    const title = escape(options.title);
    html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
      .replace(/(<meta name="bp-deck-title" content=")[^"]*(")/, (_, a, b) => a + title + b)
      .replace(/(data-deck-title=")[^"]*(")/, (_, a, b) => a + title + b);
  }
  const assets = path.join(path.dirname(dest), 'assets');
  await mkdir(assets, { recursive: true });
  const asset = path.join(assets, 'official-wordmark.png');
  const srcAsset = path.join(source, 'assets/official-wordmark.png');
  if (await exists(asset)) {
    const [a, b] = await Promise.all([readFile(asset), readFile(srcAsset)]);
    if (!a.equals(b)) throw new Error(`Refusing to overwrite a different brand asset: ${asset}`);
  } else await copyFile(srcAsset, asset, constants.COPYFILE_EXCL);
  await writeFile(dest, html, { encoding: 'utf8', flag: 'wx' });
  console.log(`Created ${dest} using the unified customer template. Sample copy and prices must be verified before customer use.`);
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
