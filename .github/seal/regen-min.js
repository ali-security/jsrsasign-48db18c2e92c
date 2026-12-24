// Regenerate jsrsasign's minified files and bundles from ext/ and src/.
// Usage: node .github/seal/regen-min.js <path-to-yuicompressor.jar>
// Run from the repository root. Each root bundle is a short version header
// followed by the exact text of the committed minified files, so every
// re-minified file's old text is replaced by its new text in the bundles.
'use strict';
const fs = require('fs');
const { execFileSync } = require('child_process');

const jar = process.argv[2];
if (!jar) throw new Error('usage: regen-min.js <yuicompressor.jar>');

const FILES = {
  jsbn:    ['ext/jsbn.js', 'ext/jsbn-min.js'],
  jsbn2:   ['ext/jsbn2.js', 'ext/jsbn2-min.js'],
  rsa:     ['ext/rsa.js', 'ext/rsa-min.js'],
  asn1cms: ['src/asn1cms-1.0.js', 'min/asn1cms-1.0.min.js'],
  crypto:  ['src/crypto-1.1.js', 'min/crypto-1.1.min.js'],
  dsa:     ['src/dsa-2.0.js', 'min/dsa-2.0.min.js'],
};
const BUNDLES = {
  'jsrsasign-all-min.js':   ['jsbn', 'jsbn2', 'rsa', 'asn1cms', 'crypto', 'dsa'],
  'jsrsasign-rsa-min.js':   ['jsbn', 'jsbn2', 'rsa', 'crypto'],
  'jsrsasign-jwths-min.js': ['jsbn', 'crypto'],
};

const oldText = {}, newText = {};
for (const [key, [src, min]] of Object.entries(FILES)) {
  oldText[key] = fs.readFileSync(min, 'utf8').trim();
  execFileSync('java', ['-jar', jar, '--type', 'js', src, '-o', min], { stdio: 'inherit' });
  newText[key] = fs.readFileSync(min, 'utf8').trim();
  console.log(`minified ${src} -> ${min} (${oldText[key] === newText[key] ? 'unchanged' : 'changed'})`);
}

function countOf(hay, needle) {
  let n = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
}

for (const [bundle, keys] of Object.entries(BUNDLES)) {
  let text = fs.readFileSync(bundle, 'utf8');
  for (const key of keys) {
    const n = countOf(text, oldText[key]);
    if (n !== 1) throw new Error(`${bundle}: segment ${FILES[key][1]} found ${n} times, expected exactly 1`);
    // function replacement: the minified text contains "$" sequences
    text = text.replace(oldText[key], () => newText[key]);
    console.log(`${bundle}: replaced segment ${FILES[key][1]}`);
  }
  fs.writeFileSync(bundle, text);
  fs.copyFileSync(bundle, `npm/lib/${bundle}`);
  console.log(`${bundle} -> npm/lib/${bundle}`);
}
