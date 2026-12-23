#!/usr/bin/env node
/**
 * Schnellerer erster Start der Web-App: Die Layout-Teile (u. a. Gesten) lädt Expo erst,
 * wenn die grossen Grunddateien fertig sind. Auf langsamem Netz kostet diese Kette Zeit.
 * Dieses Skript läuft nach `expo export -p web` und lässt den Browser die Layout-Teile
 * gleich am Anfang mitladen (<link rel="preload">). Es ändert nichts am Verhalten der App.
 *
 * Aufruf: node scripts/web-preload.js [dist]
 */
const fs = require('fs');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const htmlFile = path.join(dist, 'index.html');
const jsDir = path.join(dist, '_expo', 'static', 'js', 'web');

if (!fs.existsSync(htmlFile) || !fs.existsSync(jsDir)) {
  console.error(`web-preload: ${htmlFile} oder ${jsDir} fehlt`);
  process.exit(1);
}

let html = fs.readFileSync(htmlFile, 'utf8');
const chunks = fs
  .readdirSync(jsDir)
  .filter((f) => /^_layout-[0-9a-f]+\.js$/.test(f))
  .sort();

const links = chunks
  .map((f) => `/_expo/static/js/web/${f}`)
  .filter((href) => !html.includes(`href="${href}"`))
  .map((href) => `<link rel="preload" href="${href}" as="script">`);

if (links.length) {
  html = html.replace('</head>', `${links.join('')}</head>`);
  fs.writeFileSync(htmlFile, html);
}
console.log(`web-preload: ${links.length} Layout-Teile vorgeladen`);
