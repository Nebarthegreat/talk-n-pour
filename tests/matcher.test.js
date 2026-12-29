// Fuzzy-match, category + command unit tests. Run: node tests/matcher.test.js
const fs = require('fs');
const path = require('path');
const TNP = require('../matcher.js');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'recipes.json'), 'utf8'));
const recipes = data.recipes;
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + label); }
  else { fail++; console.log('  FAIL ' + label + (extra ? '  -> ' + extra : '')); }
}
const dive = recipes.filter(r => r.category === 'dive-bar');
const complex = recipes.filter(r => r.category === 'complex-classics');

console.log('categories:');
check('every recipe has a category', recipes.every(r => r.category === 'dive-bar' || r.category === 'complex-classics'));
check('20 Dive Bar recipes', dive.length === 20, String(dive.length));
const diveOrder = ['whiskey-coke','vodka-cranberry','rum-coke','vodka-soda','long-island','margarita','gin-tonic','screwdriver','jager-bomb','green-tea-shot','lemon-drop-shot','whiskey-sour','bloody-mary','moscow-mule','seven-seven','white-russian','kamikaze','vegas-bomb','old-fashioned','amf'];
check('Dive Bar in the requested order', JSON.stringify(dive.map(r => r.id)) === JSON.stringify(diveOrder), dive.map(r => r.id).join(','));
check('Dive Bar listed first in recipes.json', recipes.slice(0, 20).every(r => r.category === 'dive-bar'));
check('Complex Classics has the craft margarita', complex.some(r => r.id === 'classic-margarita'));
['mojito','cosmopolitan','manhattan','martini','daiquiri','negroni','paloma','mai-tai','espresso-martini','aperol-spritz','tom-collins','gimlet','pina-colada','french-75'].forEach(id =>
  check('complex keeps ' + id, complex.some(r => r.id === id)));
check('no duplicate ids', new Set(recipes.map(r => r.id)).size === recipes.length);
check('overlapping classics dropped (old fashioned, whiskey sour, long island, mule, bloody mary appear once)',
  ['Old Fashioned', 'Whiskey Sour', 'Long Island Iced Tea', 'Moscow Mule', 'Bloody Mary'].every(n => recipes.filter(r => r.name === n).length === 1));
recipes.forEach(r => check(r.id + ' has glass, ingredients, steps', r.glass && r.ingredients.length && r.steps.length));
const marg = dive.find(r => r.id === 'margarita');
check('Dive Bar margarita is the well build (sour mix)', marg.ingredients.some(i => /sour mix/.test(i.item)));
const cm = complex.find(r => r.id === 'classic-margarita');
check('Classic margarita uses fresh lime', cm && cm.ingredients.some(i => /fresh lime/.test(i.item)));

const matchCases = [
  // Dive Bar names + aliases
  ['whiskey and coke', 'whiskey-coke'], ['Whiskey & Coke', 'whiskey-coke'], ['jack and coke', 'whiskey-coke'], ['jack coke', 'whiskey-coke'], ['whiskey coke', 'whiskey-coke'],
  ['vodka cranberry', 'vodka-cranberry'], ['vodka cran', 'vodka-cranberry'], ['cape codder', 'vodka-cranberry'],
  ['rum and coke', 'rum-coke'], ['rum coke', 'rum-coke'], ['cuba libre', 'rum-coke'],
  ['vodka soda', 'vodka-soda'],
  ['long island', 'long-island'], ['long island iced tea', 'long-island'],
  ['how do I make a margarita', 'margarita'], ['margarita', 'margarita'], ['marg', 'margarita'], ['Marg.', 'margarita'],
  ['gin and tonic', 'gin-tonic'], ['gin tonic', 'gin-tonic'],
  ['screwdriver', 'screwdriver'],
  ['jager bomb', 'jager-bomb'], ['jäger bomb', 'jager-bomb'], ['yeager bomb', 'jager-bomb'],
  ['green tea shot', 'green-tea-shot'], ['irish green tea', 'green-tea-shot'],
  ['lemon drop shot', 'lemon-drop-shot'],
  ['whiskey sour', 'whiskey-sour'],
  ['bloody mary', 'bloody-mary'],
  ['moscow mule', 'moscow-mule'], ['mule', 'moscow-mule'],
  ['seven and seven', 'seven-seven'], ['7 and 7', 'seven-seven'], ['seven seven', 'seven-seven'],
  ['white russian', 'white-russian'],
  ['kamikaze', 'kamikaze'],
  ['vegas bomb', 'vegas-bomb'],
  ['old fashioned', 'old-fashioned'], ['OF', 'old-fashioned'], ['give me the old fashion recipe', 'old-fashioned'],
  ['AMF', 'amf'], ['adios', 'amf'], ['how do I make an AMF', 'amf'],
  ['margarita step by step', 'margarita'], ['can you tell me how to make an old fashioned please', 'old-fashioned'],
  // Complex Classics still reachable by voice
  ['classic margarita', 'classic-margarita'], ['fresh lime margarita', 'classic-margarita'],
  ['cosmo', 'cosmopolitan'], ["what's in a cosmopolitan", 'cosmopolitan'], ['mojito', 'mojito'], ['mohito', 'mojito'],
  ['manhattan', 'manhattan'], ['martini', 'martini'], ['espresso martini', 'espresso-martini'], ['expresso martini', 'espresso-martini'],
  ['daiquiri', 'daiquiri'], ['dakiri', 'daiquiri'], ['negroni', 'negroni'],
  ['paloma', 'paloma'], ['mai tai', 'mai-tai'], ['my tie', 'mai-tai'], ['aperol spritz', 'aperol-spritz'],
  ['tom collins', 'tom-collins'], ['gimlet', 'gimlet'], ['pina colada', 'pina-colada'],
  ['piña colada', 'pina-colada'], ['french 75', 'french-75'], ['french seventy five', 'french-75'],
];
console.log('\nmatching:');
for (const [q, id] of matchCases) {
  const r = TNP.findRecipe(q, recipes);
  check(JSON.stringify(q) + ' -> ' + id, r.status === 'match' && r.recipe.id === id, r.status + ' ' + (r.recipe && r.recipe.id) + ' ' + r.score.toFixed(2));
}

console.log('\nDive Bar preference:');
check('"margarita" prefers the Dive Bar build over Classic Margarita', TNP.findRecipe('margarita', recipes).recipe.category === 'dive-bar');
// Synthetic tie: same name in both categories, classic listed first.
const tie = [
  { id: 'c', name: 'Test Tie', aliases: [], category: 'complex-classics' },
  { id: 'd', name: 'Test Tie', aliases: [], category: 'dive-bar' },
];
check('exact tie between categories -> Dive Bar', TNP.findRecipe('test tie', tie).recipe.id === 'd');
check('exact tie, reversed order -> Dive Bar', TNP.findRecipe('test tie', tie.slice().reverse()).recipe.id === 'd');

console.log('\nno match:');
for (const q of ['chicken parmesan', "what's the weather", 'lasagna']) {
  const r = TNP.findRecipe(q, recipes);
  check(JSON.stringify(q) + ' -> not a confident match, 3 suggestions', r.status !== 'match' && r.suggestions.length === 3,
    r.status + ' ' + (r.recipe && r.recipe.id) + ' ' + r.score.toFixed(2) + ' [' + r.suggestions.map(s => s.name).join(', ') + ']');
}
console.log('\ncommands:');
const cmds = [['repeat', 'repeat'], ['say that again', 'repeat'], ['next', 'next'], ['next step', 'next'],
  ['step by step', 'steps'], ['stop', 'stop'], ['stop talking', 'stop'], ['go back', 'back'],
  ['how do I make a margarita', null], ['margarita', null], ['vegas bomb', null]];
for (const [q, c] of cmds) check(JSON.stringify(q) + ' -> ' + c, TNP.parseCommand(q) === c, String(TNP.parseCommand(q)));
console.log('\nspeech text:');
const lines = TNP.recipeLines(marg);
check('margarita lines start with name then glass', lines[0].kind === 'name' && lines[1].kind === 'glass');
check('speakable mixed fraction', TNP.speakable('1 1/2 oz tequila.') === 'one and a half ounces tequila.', TNP.speakable('1 1/2 oz tequila.'));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
