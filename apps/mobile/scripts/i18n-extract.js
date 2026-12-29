// Auftrag 16: deutsche Bildschirmtexte in tr('…') einpacken. Deutsch ist der Schlüssel (wie gettext).
// node scripts/i18n-extract.js [--write]  -> Liste aller Schlüssel nach /tmp/i18n-keys.json
const ts = require('typescript');
const fs = require('fs');
const path = require('path');

const WRITE = process.argv.includes('--write');
const SRC = path.join(__dirname, '..', 'src');
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) { if (!['i18n', 'widgets'].includes(f)) walk(p); continue; }
    if (!/\.tsx?$/.test(f) || /\.test\.ts$/.test(f) || /\.d\.ts$/.test(f)) continue;
    if (['library-data.ts', 'reminders.ts', 'supabase.ts', 'cache.ts', 'storage.ts', 'storage.web.ts', 'theme-pref.ts', 'pwa.ts', 'theme.ts', 'quick-add.ts', 'upload.ts', 'receipt-scan.ts'].includes(f)) continue;
    files.push(p);
  }
})(SRC);

const UI_PROPS = new Set(['title', 'hint', 'label', 'placeholder', 'accessibilityLabel', 'accessibilityHint', 'message', 'subtitle', 'text', 'confirmLabel', 'emptyText', 'description', 'aria-label', 'next', 'unit', 'suffix', 'prefix', 'body', 'cta', 'question', 'headerTitle', 'tabBarLabel', 'short', 'desc', 'help', 'info', 'empty', 'action', 'button', 'detail', 'example', 'tip', 'note', 'heading', 'caption', 'reason', 'labelOn', 'labelOff', 'okLabel', 'cancelLabel', 'doneLabel', 'success', 'error', 'warning', 'intro', 'summary', 'longLabel', 'shortLabel', 'plural', 'singular', 'adjective', 'what', 'why', 'how', 'line', 'lines', 'emoji']);
const SKIP_CALLS = /^(?:.*\.)?(from|select|eq|neq|is|in|order|rpc|channel|on|push|replace|navigate|startsWith|endsWith|includes|match|split|addEventListener|removeEventListener|getItem|setItem|removeItem|readCache|writeCache|require|log|warn|error|info|debug|querySelector|querySelectorAll|setAttribute|getAttribute|gte|lte|gt|lt|not|or|filter|upload|remove|storage|invoke|toLocaleDateString|toLocaleString|Intl\.NumberFormat|NumberFormat|DateTimeFormat|setParams|useLive|Error|createElement|matchMedia|localeCompare|padStart|join|indexOf|test|exec|fetch|open|openURL|canOpenURL|Share|share|setStringAsync|ilike|like|contains|single|maybeSingle|range|limit|update|insert|upsert|delete|useLocalSearchParams|Href|Redirect|router|Link)$/;

const hasLetter = (s) => /[A-Za-zÄÖÜäöüÉéÀà]/.test(s);
function looksGerman(s, strong) {
  const t = s.trim();
  if (!hasLetter(t)) return false;
  if (/[|\\]/.test(t)) return false;
  if (/[a-z-]="/.test(t) && !t.includes('<')) return false; // SVG-Attribute
  if (/^(https?:|mailto:|haushaltsapp:|\/|#|rgba?\(|\.)/.test(t)) return false;
  if (/^[a-z0-9_.:\-/@*,()= !<>]+$/.test(t) && !/ä|ö|ü/.test(t)) return false; // Schlüssel, Spalten, Filter
  if (/^[A-Z_0-9]+$/.test(t) && t.length > 1) return false; // KONSTANTE
  if (/^[a-z]+[A-Z]\w*$/.test(t)) return false; // camelCase
  if (/\b(select|household_id|eq\.|is\.null)\b/.test(t)) return false;
  if (strong) return true;
  return /[ äöüÄÖÜ]/.test(t) || /^[A-ZÄÖÜ][a-zäöüé]+$/.test(t) || /[.!?:…]$/.test(t);
}

const keys = new Map();
const addKey = (k, file) => { if (!keys.has(k)) keys.set(k, new Set()); keys.get(k).add(path.relative(SRC, file)); };
const q = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";

function calleeName(call) { return call.expression.getText(); }

function inSkippedContext(node) {
  let p = node.parent;
  let child = node;
  while (p) {
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isCaseClause(p) && p.expression === child) return true;
    if (ts.isPropertyAssignment(p) && p.name === child) return true;
    if (ts.isElementAccessExpression(p) && p.argumentExpression === child) return true;
    if (ts.isBinaryExpression(p) && ['===', '!==', '==', '!=', 'in'].includes(p.operatorToken.getText())) return true;
    if (ts.isCallExpression(p) && p.arguments.includes(child)) {
      const name = calleeName(p);
      if (name === 'tr') return p.arguments.indexOf(child) > 0 ? 'strong' : true;
      if (name === 't') return true;
      if (SKIP_CALLS.test(name)) return true;
      return false;
    }
    if (ts.isJsxAttribute(p)) return !UI_PROPS.has(p.name.getText()) ? 'attr-other' : false;
    if (ts.isPropertyAssignment(p)) {
      const n = p.name.getText().replace(/['"]/g, '');
      if (['key', 'id', 'href', 'pathname', 'route', 'icon', 'name' === n && false, 'table', 'column', 'type', 'mode', 'variant', 'tone', 'themeColor', 'color', 'backgroundColor', 'unit_key', 'category', 'effort', 'repeat_unit', 'kind', 'status', 'role', 'event', 'schema', 'filter', 'contentType', 'mimeType', 'UTI', 'dialogTitle_', 'fontFamily', 'fontWeight', 'textAlign', 'position', 'alignItems', 'justifyContent', 'flexDirection', 'display', 'overflow', 'cursor', 'resizeMode', 'presentation', 'animation', 'autoComplete', 'textContentType', 'keyboardType', 'returnKeyType', 'autoCapitalize', 'inputMode', 'when', 'onConflict', 'ascending', 'format', 'encoding'].includes(n)) return true;
      return UI_PROPS.has(n) ? 'strong' : false;
    }
    if (ts.isVariableDeclaration(p) || ts.isReturnStatement(p) || ts.isArrayLiteralExpression(p) || ts.isConditionalExpression(p) || ts.isParenthesizedExpression(p) || ts.isBinaryExpression(p) || ts.isJsxExpression(p) || ts.isTemplateSpan(p) || ts.isArrowFunction(p) || ts.isAsExpression(p) || ts.isSatisfiesExpression?.(p) || ts.isObjectLiteralExpression(p) || ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isSpreadElement(p) || ts.isNewExpression(p)) {
      if (ts.isNewExpression(p)) return true;
      child = p; p = p.parent; continue;
    }
    return false;
  }
  return false;
}

let total = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const handled = new Set();

  function jsxChildren(el) {
    const kids = el.children.filter((c) => !(ts.isJsxText(c) && !c.getText().trim()));
    const texts = kids.filter((c) => ts.isJsxText(c) && hasLetter(c.getText()));
    if (!texts.length) return false;
    const mixable = kids.every((c) => ts.isJsxText(c) || (ts.isJsxExpression(c) && c.expression && !containsJsx(c.expression)));
    if (!mixable || kids.length === 1) return false;
    let key = ''; const args = [];
    for (const c of el.children) {
      if (ts.isJsxText(c)) key += c.getText().replace(/\s*\n\s*/g, ' ');
      else if (c.expression) { key += `{${args.length}}`; args.push(c.expression.getText()); }
    }
    key = key.trim().replace(/\s+/g, ' ');
    if (!looksGerman(key.replace(/\{\d+\}/g, ''), true)) return false;
    const start = el.children[0].getStart(); const end = el.children[el.children.length - 1].getEnd();
    edits.push({ start: el.children[0].pos, end, text: `{tr(${q(key)}${args.map((a) => ', ' + a).join('')})}` });
    addKey(key, file); el.children.forEach((c) => handled.add(c)); return true;
  }
  function containsJsx(n) { let f = false; (function v(x) { if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x)) f = true; else ts.forEachChild(x, v); })(n); return f; }

  function visit(node) {
    // Bereits eingepackte Texte zählen auch als Schlüssel
    if (ts.isCallExpression(node) && node.expression.getText() === 'tr' && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) addKey(node.arguments[0].text, file);
    if ((ts.isJsxElement(node) || ts.isJsxFragment(node)) && jsxChildren(node)) { ts.forEachChild(node, (c) => { if (!node.children.includes(c)) visit(c); }); return; }
    if (ts.isJsxText(node) && !handled.has(node)) {
      const raw = node.getText(); const txt = raw.trim().replace(/\s+/g, ' ');
      if (txt && looksGerman(txt, true) && !/^[{}()<>]/.test(txt)) {
        const lead = raw.match(/^\s*/)[0]; const trail = raw.match(/\s*$/)[0];
        const keepL = lead.includes('\n') ? lead : lead ? '{" "}' : '';
        const keepR = trail.includes('\n') ? trail : trail ? '{" "}' : '';
        edits.push({ start: node.getStart(), end: node.getEnd(), text: `${keepL === lead ? lead : keepL}{tr(${q(txt)})}${keepR === trail ? trail : keepR}`, full: true });
        addKey(txt, file);
      }
    }
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !handled.has(node)) {
      const ctx = inSkippedContext(node);
      if (ctx !== true && ctx !== 'attr-other') {
        const s = node.text;
        if (looksGerman(s, ctx === 'strong' || (node.parent && ts.isJsxAttribute(node.parent)))) {
          const inAttr = node.parent && ts.isJsxAttribute(node.parent);
          edits.push({ start: node.getStart(), end: node.getEnd(), text: inAttr ? `{tr(${q(s)})}` : `tr(${q(s)})` });
          addKey(s, file);
        }
      }
    }
    if (ts.isTemplateExpression(node)) {
      const ctx = inSkippedContext(node);
      if (ctx !== true && ctx !== 'attr-other') {
        let key = node.head.text; const args = [];
        node.templateSpans.forEach((sp, i) => { key += `{${i}}` + sp.literal.text; args.push(sp.expression.getText()); });
        const stat = key.replace(/\{\d+\}/g, '');
        if (looksGerman(stat, ctx === 'strong') && /[A-Za-zÄÖÜäöü]{2}/.test(stat)) {
          const inAttr = node.parent && ts.isJsxAttribute(node.parent);
          const call = `tr(${q(key)}${args.map((a) => ', ' + a).join('')})`;
          edits.push({ start: node.getStart(), end: node.getEnd(), text: inAttr ? `{${call}}` : call });
          addKey(key, file);
          return; // innere Teile nicht nochmals
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (!edits.length) continue;
  total += edits.length;
  if (WRITE) {
    edits.sort((a, b) => b.start - a.start);
    let out = src; let last = Infinity;
    for (const e of edits) { if (e.end > last) continue; out = out.slice(0, e.start) + e.text + out.slice(e.end); last = e.start; }
    if (!/import \{[^}]*\btr\b[^}]*\} from '[^']*i18n'/.test(out)) {
      let rel = path.relative(path.dirname(file), path.join(SRC, 'i18n')).replace(/\\/g, '/');
      const imp = file.includes(path.join(SRC, 'lib')) ? (rel.startsWith('.') ? rel : './' + rel) : '@/i18n';
      const m = out.match(/^(?:import[\s\S]*?;\n)+/m);
      const line = `import { tr } from '${imp}';\n`;
      out = m ? out.replace(m[0], m[0] + line) : line + out;
    }
    fs.writeFileSync(file, out);
  }
}
fs.writeFileSync('/tmp/i18n-keys.json', JSON.stringify(Object.fromEntries([...keys].map(([k, v]) => [k, [...v]])), null, 1));
console.log('Dateien', files.length, 'Stellen', total, 'Schlüssel', keys.size);
