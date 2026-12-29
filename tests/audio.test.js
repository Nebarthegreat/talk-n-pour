// Every recipe line must have a manifest entry and an audio file. Run: node tests/audio.test.js
const fs = require('fs');
const path = require('path');
const TNP = require('../matcher.js');
const root = path.join(__dirname, '..');
const recipes = JSON.parse(fs.readFileSync(path.join(root, 'recipes.json'), 'utf8')).recipes;
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'audio', 'manifest.json'), 'utf8'));
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) pass++;
  else { fail++; console.log('  FAIL ' + label + (extra ? '  -> ' + extra : '')); }
}
function isMp3(file) {
  if (!fs.existsSync(file)) return false;
  const b = fs.readFileSync(file);
  if (b.length < 1000) return false;
  return b.slice(0, 3).toString() === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
}
check('manifest lists all recipes', recipes.every(r => manifest.recipes[r.id]), recipes.length + ' recipes');
let lines = 0;
for (const r of recipes) {
  const expected = TNP.recipeLines(r);
  const got = manifest.recipes[r.id] || [];
  check(r.id + ': one clip per line (' + expected.length + ')', got.length === expected.length, 'manifest has ' + got.length);
  expected.forEach((l, i) => {
    lines++;
    const e = got[i];
    const want = 'audio/' + r.id + '/' + (i + 1) + '.mp3';
    check(r.id + ' line ' + (i + 1) + ' entry', e && e.n === i + 1 && e.file === want && e.text === l.text, e ? JSON.stringify(e) : 'missing');
    check(r.id + ' line ' + (i + 1) + ' file is mp3', isMp3(path.join(root, want)), want);
  });
}
const prompts = ['welcome', 'not-found', 'which-one', 'did-you-mean', 'or', 'stopping', 'again'];
for (const p of prompts) {
  const e = manifest.prompts[p];
  check('prompt ' + p, e && e.file === 'audio/prompts/' + p + '.mp3' && isMp3(path.join(root, e.file)));
}
// No orphan recipe folders
const dirs = fs.readdirSync(path.join(root, 'audio')).filter(d => d !== 'prompts' && fs.statSync(path.join(root, 'audio', d)).isDirectory());
check('no orphan audio folders', dirs.every(d => recipes.some(r => r.id === d)), dirs.join(','));
console.log(recipes.length + ' recipes, ' + lines + ' recipe lines checked, ' + prompts.length + ' prompts');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
