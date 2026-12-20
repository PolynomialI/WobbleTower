// Concatenate sources into a single self-contained HTML file (+ Poki & CrazyGames builds).
// Usage: node build.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.dirname(new URL(import.meta.url).pathname);
const srcDir = path.join(root, 'src');
const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });

const jsFiles = fs.readdirSync(srcDir).filter(f => f.endsWith('.js')).sort();
const js = jsFiles
  .map(f => `// ---- ${f} ----\n` + fs.readFileSync(path.join(srcDir, f), 'utf8'))
  .join('\n');

if (/<\/script/i.test(js)) {
  throw new Error('Source contains a closing </script tag');
}

const template = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');
const fontPath = path.join(srcDir, 'fonts', 'fredoka-latin-wght.woff2');
const fontB64 = fs.existsSync(fontPath) ? fs.readFileSync(fontPath).toString('base64') : '';

let html = template.replace('/*FONT*/', () => fontB64);
html = html.replace('/*JS*/', () => js);

const outMain = path.join(distDir, 'wobble-tower.html');
fs.writeFileSync(outMain, html);
console.log(`wrote ${outMain} (${(html.length / 1024).toFixed(1)} KB)`);

// Build portal variants once portal adapter is wired (or always, safely)
if (html.includes('<style>')) {
  const pokiSdk = '<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>\n';
  const cgSdk = '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n';

  const pokiHtml = html.replace('<style>', () => pokiSdk + '<style>');
  const cgHtml = html.replace('<style>', () => cgSdk + '<style>');

  fs.mkdirSync(path.join(distDir, 'poki'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'crazygames'), { recursive: true });
  fs.writeFileSync(path.join(distDir, 'poki', 'index.html'), pokiHtml);
  fs.writeFileSync(path.join(distDir, 'crazygames', 'index.html'), cgHtml);

  writeZip(path.join(distDir, 'wobble-tower-web.zip'), 'index.html', Buffer.from(html, 'utf8'));
  writeZip(path.join(distDir, 'wobble-tower-poki.zip'), 'index.html', Buffer.from(pokiHtml, 'utf8'));
  console.log('wrote dist/poki/index.html, dist/crazygames/index.html, dist/wobble-tower-web.zip, dist/wobble-tower-poki.zip');
}

// Single-file deflated ZIP archive (zero dependencies)
function writeZip(file, name, data) {
  const body = zlib.deflateRawSync(data, { level: 9 });
  const crc = zlib.crc32(data);
  const nm = Buffer.from(name, 'utf8');
  const local = Buffer.alloc(30);
  const cen = Buffer.alloc(46);
  const end = Buffer.alloc(22);

  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(0x21, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nm.length, 26);

  cen.writeUInt32LE(0x02014b50, 0);
  cen.writeUInt16LE(20, 4);
  cen.writeUInt16LE(20, 6);
  cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(8, 10);
  cen.writeUInt16LE(0, 12);
  cen.writeUInt16LE(0x21, 14);
  cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(body.length, 20);
  cen.writeUInt32LE(data.length, 24);
  cen.writeUInt16LE(nm.length, 28);
  cen.writeUInt32LE(0, 42);

  const cenAt = local.length + nm.length + body.length;
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(cen.length + nm.length, 12);
  end.writeUInt32LE(cenAt, 16);

  fs.writeFileSync(file, Buffer.concat([local, nm, body, cen, nm, end]));
}
