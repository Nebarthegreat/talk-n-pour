/*
 * Talk N Pour — recipe matching.
 * Pure functions, no DOM. Works in the browser (window.TNP) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TNP = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Filler words people say around the drink name.
  var FILLER = new Set([
    "how", "do", "i", "you", "we", "make", "makes", "making", "made", "a", "an", "the", "me", "my",
    "recipe", "recipes", "for", "of", "please", "can", "could", "would", "tell", "give", "show",
    "what", "whats", "what's", "is", "in", "to", "get", "need", "want", "hey", "ok", "okay",
    "pour", "mix", "build", "drink", "cocktail", "one", "some", "about", "remind", "read", "say",
    "go", "over", "lets", "let's", "us", "know", "does", "it", "take", "goes", "into", "and",
    "talk", "n", "um", "uh", "so", "yo", "ingredients", "spec", "specs"
  ]);

  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // piña -> pina
      .replace(/[’']/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9\s-]/g, " ")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stripFiller(text) {
    var words = normalize(text).split(" ").filter(Boolean);
    var kept = words.filter(function (w) { return !FILLER.has(w); });
    // If everything was filler, fall back to the normalized text.
    return (kept.length ? kept : words).join(" ");
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var prev = new Array(b.length + 1);
    for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) {
      var cur = [i];
      for (var k = 1; k <= b.length; k++) {
        var cost = a[i - 1] === b[k - 1] ? 0 : 1;
        cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + cost);
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function similarity(a, b) {
    if (!a && !b) return 1;
    var max = Math.max(a.length, b.length);
    if (!max) return 0;
    return 1 - levenshtein(a, b) / max;
  }

  // Token overlap (Jaccard-ish) so word order and extra words hurt less.
  function tokenScore(a, b) {
    var ta = a.split(" ").filter(Boolean), tb = b.split(" ").filter(Boolean);
    if (!ta.length || !tb.length) return 0;
    var setB = new Set(tb), hit = 0;
    ta.forEach(function (t) { if (setB.has(t)) hit++; });
    return hit / Math.max(ta.length, tb.length);
  }

  function namesOf(recipe) {
    var names = [recipe.name].concat(recipe.aliases || []);
    var out = [];
    names.map(normalize).filter(Boolean).forEach(function (n) {
      if (out.indexOf(n) === -1) out.push(n);
      // Also compare with filler words removed, so "jack and coke" matches "jack coke".
      var st = stripFiller(n);
      if (st && out.indexOf(st) === -1) out.push(st);
    });
    return out;
  }

  function isDive(recipe) { return recipe && recipe.category === "dive-bar"; }

  // Exact hit: the query (raw or filler-stripped) equals the recipe name or an alias.
  function isExact(transcript, recipe) {
    var raw = normalize(transcript), q = stripFiller(transcript);
    var names = [recipe.name].concat(recipe.aliases || []).map(normalize);
    return names.some(function (n) {
      return n === raw || n === q || stripFiller(n) === q || n.replace(/\s/g, "") === raw.replace(/\s/g, "");
    });
  }

  function scoreAgainst(query, recipe) {
    var best = 0;
    var qCompact = query.replace(/\s/g, "");
    namesOf(recipe).forEach(function (name) {
      var s = similarity(query, name);
      var nCompact = name.replace(/\s/g, "");
      s = Math.max(s, similarity(qCompact, nCompact));
      s = Math.max(s, tokenScore(query, name) * 0.95);
      // Whole-name containment: "margarita on the rocks" still finds margarita.
      if (name.length >= 4 && (" " + query + " ").indexOf(" " + name + " ") !== -1) {
        s = Math.max(s, 0.9);
      }
      if (s > best) best = s;
    });
    return best;
  }

  /**
   * Find a recipe for a spoken phrase.
   * Returns { status: "match"|"ambiguous"|"none", recipe, score, suggestions: [recipe...] }
   */
  function findRecipe(transcript, recipes) {
    var raw = normalize(transcript);
    var query = stripFiller(transcript);
    if (!raw) return { status: "none", recipe: null, score: 0, suggestions: recipes.slice(0, 3), query: "" };

    var scored = recipes.map(function (r, i) {
      // Score both the stripped query and the raw text; aliases like "of" can be filler-stripped away.
      return { recipe: r, i: i, exact: isExact(transcript, r),
               score: Math.max(scoreAgainst(query, r), scoreAgainst(raw, r) * 0.98) };
    }).sort(function (x, y) {
      if (y.score !== x.score) return y.score - x.score;
      // Tie: Dive Bar wins, then list order.
      if (isDive(x.recipe) !== isDive(y.recipe)) return isDive(x.recipe) ? -1 : 1;
      return x.i - y.i;
    });

    var top = scored[0];
    var suggestions = scored.slice(0, 3).map(function (s) { return s.recipe; });

    if (top && top.score >= 0.72) {
      // An exact name/alias hit beats fuzzy neighbours ("margarita" vs "Classic Margarita (fresh lime)").
      var exacts = scored.filter(function (s) { return s.exact && s.score >= 0.72; });
      if (exacts.length) {
        var pick = exacts.find(function (s) { return isDive(s.recipe); }) || exacts[0];
        return { status: "match", recipe: pick.recipe, score: pick.score, suggestions: suggestions, query: query };
      }
      // Two different drinks nearly tied -> ask which one, unless one is Dive Bar and the other isn't.
      var second = scored[1];
      if (second && top.score < 0.97 && top.score - second.score < 0.04) {
        if (isDive(top.recipe) && !isDive(second.recipe)) {
          return { status: "match", recipe: top.recipe, score: top.score, suggestions: suggestions, query: query };
        }
        if (!isDive(top.recipe) && isDive(second.recipe) && second.score >= 0.72) {
          return { status: "match", recipe: second.recipe, score: second.score, suggestions: suggestions, query: query };
        }
        return { status: "ambiguous", recipe: top.recipe, score: top.score, suggestions: suggestions, query: query };
      }
      return { status: "match", recipe: top.recipe, score: top.score, suggestions: suggestions, query: query };
    }
    return { status: "none", recipe: null, score: top ? top.score : 0, suggestions: suggestions, query: query };
  }

  // Voice commands that control playback. Returns a command name or null.
  function parseCommand(transcript) {
    var t = normalize(transcript);
    if (!t) return null;
    var words = t.split(" ");
    var short = words.length <= 5;
    if (!short) return null;
    if (/^(stop|cancel|quiet|shut up|enough|never mind|nevermind|pause|be quiet|stop talking|thats enough|that's enough)$/.test(t) ||
        /^(stop|cancel|quiet|pause)\b/.test(t)) return "stop";
    if (/\b(repeat|again|say that again|one more time|come again|what was that)\b/.test(t)) return "repeat";
    if (/\b(step by step|steps|walk me through|guide me|one step at a time)\b/.test(t)) return "steps";
    if (/^(next|next step|go on|continue|keep going|go ahead|and then|then what|ok next|okay next)$/.test(t) ||
        /^(next)\b/.test(t)) return "next";
    if (/^(back|previous|go back|last step)$/.test(t)) return "back";
    return null;
  }

  // Build the spoken/displayed lines for a recipe.
  function recipeLines(recipe) {
    var lines = [];
    lines.push({ kind: "name", text: recipe.name + "." });
    lines.push({ kind: "glass", text: "Glass: " + recipe.glass + "." });
    recipe.ingredients.forEach(function (ing) {
      lines.push({ kind: "ingredient", text: ing.amount + " " + ing.item + "." });
    });
    if (recipe.garnish) lines.push({ kind: "garnish", text: "Garnish: " + recipe.garnish + "." });
    recipe.steps.forEach(function (s, i) {
      lines.push({ kind: "step", text: "Step " + (i + 1) + ". " + s });
    });
    return lines;
  }

  // Make text friendlier for text-to-speech ("1 1/2 oz" -> "one and a half ounces").
  var NUM = { "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six",
              "7": "seven", "8": "eight", "9": "nine", "10": "ten" };
  var FRAC = { "1/2": "a half", "1/3": "a third", "2/3": "two thirds", "1/4": "a quarter", "3/4": "three quarters" };
  function speakable(text) {
    var t = String(text);
    t = t.replace(/\b(\d+)\s+(\d\/\d)\b/g, function (_, n, f) {
      return (NUM[n] || n) + " and " + (FRAC[f] || f);
    });
    t = t.replace(/\b(\d\/\d)\b/g, function (_, f) { return FRAC[f] || f; });
    // A bare fraction under one ounce: "3/4 oz" -> "three quarters of an ounce".
    t = t.replace(/(^|[^\w]|\s)(?<!and )(a half|a third|two thirds|a quarter|three quarters) oz\b/g, "$1$2 of an ounce");
    t = t.replace(/\ba half of an ounce\b/g, "half an ounce");
    t = t.replace(/\b(\d+)\s+oz\b/g, function (_, n) { return (NUM[n] || n) + (n === "1" ? " ounce" : " ounces"); });
    t = t.replace(/\boz\b/g, "ounces");
    t = t.replace(/\b(\d+)\b/g, function (_, n) { return NUM[n] || n; });
    return t;
  }

  return {
    normalize: normalize,
    stripFiller: stripFiller,
    levenshtein: levenshtein,
    similarity: similarity,
    findRecipe: findRecipe,
    isExact: isExact,
    parseCommand: parseCommand,
    recipeLines: recipeLines,
    speakable: speakable
  };
});
