// Fuzzy-match + command unit tests. Run: node tests/matcher.test.js
const fs = require('fs');
const path = require('path');
const TNP = require('../matcher.js');
const recipes = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'recipes.json'), 'utf8')).recipes;
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + label); }
  else { fail++; console.log('  FAIL ' + label + (extra ? '  -> ' + extra : '')); }
}
console.log('recipes loaded:', recipes.length);
check('20 seed recipes', recipes.length === 20);
const ids = ['margarita','old-fashioned','mojito','cosmopolitan','manhattan','martini','daiquiri','whiskey-sour','negroni','moscow-mule','long-island','paloma','mai-tai','espresso-martini','aperol-spritz','tom-collins','gimlet','bloody-mary','pina-colada','french-75'];
ids.forEach(id => check('has ' + id, recipes.some(r => r.id === id)));
recipes.forEach(r => check(r.id + ' has glass, ingredients, steps', r.glass && r.ingredients.length && r.steps.length));
const matchCases = [
  ['how do I make a margarita', 'margarita'], ['margarita', 'margarita'], ['marg', 'margarita'], ['Marg.', 'margarita'],
  ['old fashioned', 'old-fashioned'], ['OF', 'old-fashioned'], ['give me the old fashion recipe', 'old-fashioned'],
  ['cosmo', 'cosmopolitan'], ["what's in a cosmopolitan", 'cosmopolitan'], ['mojito', 'mojito'], ['mohito', 'mojito'],
  ['manhattan', 'manhattan'], ['martini', 'martini'], ['espresso martini', 'espresso-martini'], ['expresso martini', 'espresso-martini'],
  ['daiquiri', 'daiquiri'], ['dakiri', 'daiquiri'], ['whiskey sour', 'whiskey-sour'], ['negroni', 'negroni'],
  ['moscow mule', 'moscow-mule'], ['mule', 'moscow-mule'], ['long island', 'long-island'], ['long island iced tea', 'long-island'],
  ['paloma', 'paloma'], ['mai tai', 'mai-tai'], ['my tie', 'mai-tai'], ['aperol spritz', 'aperol-spritz'],
  ['tom collins', 'tom-collins'], ['gimlet', 'gimlet'], ['bloody mary', 'bloody-mary'], ['pina colada', 'pina-colada'],
  ['piña colada', 'pina-colada'], ['french 75', 'french-75'], ['french seventy five', 'french-75'],
  ['margarita step by step', 'margarita'], ['can you tell me how to make an old fashioned please', 'old-fashioned'],
];
console.log('\nmatching:');
for (const [q, id] of matchCases) {
  const r = TNP.findRecipe(q, recipes);
  check(JSON.stringify(q) + ' -> ' + id, r.status === 'match' && r.recipe.id === id, r.status + ' ' + (r.recipe && r.recipe.id) + ' ' + r.score.toFixed(2));
}
console.log('\nno match:');
for (const q of ['chicken parmesan', "what's the weather", 'screwdriver']) {
  const r = TNP.findRecipe(q, recipes);
  check(JSON.stringify(q) + ' -> not a confident match, 3 suggestions', r.status !== 'match' && r.suggestions.length === 3,
    r.status + ' ' + (r.recipe && r.recipe.id) + ' ' + r.score.toFixed(2) + ' [' + r.suggestions.map(s => s.name).join(', ') + ']');
}
console.log('\ncommands:');
const cmds = [['repeat', 'repeat'], ['say that again', 'repeat'], ['next', 'next'], ['next step', 'next'],
  ['step by step', 'steps'], ['stop', 'stop'], ['stop talking', 'stop'], ['go back', 'back'],
  ['how do I make a margarita', null], ['margarita', null]];
for (const [q, c] of cmds) check(JSON.stringify(q) + ' -> ' + c, TNP.parseCommand(q) === c, String(TNP.parseCommand(q)));
console.log('\nspeech text:');
const lines = TNP.recipeLines(recipes.find(r => r.id === 'margarita'));
check('margarita lines start with name then glass', lines[0].kind === 'name' && lines[1].kind === 'glass');
check('speakable mixed fraction', TNP.speakable('1 1/2 oz tequila.') === 'one and a half ounces tequila.', TNP.speakable('1 1/2 oz tequila.'));
console.log('  info speakable 3/4 oz:', TNP.speakable('3/4 oz triple sec'));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
