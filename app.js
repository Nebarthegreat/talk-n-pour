/* Talk N Pour prototype — voice in, recipe out. No backend, no accounts, no keys. */
(function () {
  "use strict";

  var TNP = window.TNP;
  var $ = function (id) { return document.getElementById(id); };

  var els = {
    talk: $("talkBtn"), talkLabel: $("talkLabel"),
    status: $("status"), heard: $("heard"), heardText: $("heardText"),
    recipe: $("recipe"), suggestions: $("suggestions"),
    controls: $("controls"), repeat: $("repeatBtn"), next: $("nextBtn"), stop: $("stopBtn"),
    mode: $("modeToggle"), rate: $("rate"), rateVal: $("rateVal"),
    support: $("supportNote"), list: $("recipeList"), typed: $("typedForm"), typedInput: $("typedInput"),
    live: $("liveRegion"),
    menuNote: $("menuNote"),
    tabs: Array.prototype.slice.call(document.querySelectorAll(".tab"))
  };

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var hasTTS = "speechSynthesis" in window;
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
              (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var isSecure = window.isSecureContext;

  var recipes = [];
  var activeCategory = "dive-bar"; // Dive Bar is the default view
  var state = {
    listening: false,
    recognition: null,
    current: null,       // current recipe
    lines: [],           // lines for current recipe
    index: -1,           // line being spoken / last spoken
    stepMode: false,     // one line at a time
    speaking: false,
    speakToken: 0,       // invalidates stale utterance callbacks
    lastSpoken: ""
  };

  // ---------- UI helpers ----------
  function setStatus(msg, kind) {
    els.status.textContent = msg;
    els.status.dataset.kind = kind || "";
  }
  function announce(msg) { els.live.textContent = msg; }

  function setTalkUI(listening) {
    state.listening = listening;
    els.talk.classList.toggle("listening", listening);
    els.talk.setAttribute("aria-pressed", listening ? "true" : "false");
    els.talkLabel.textContent = listening ? "Listening… tap to stop" : "Tap to talk";
  }

  function showHeard(text) {
    els.heard.hidden = !text;
    els.heardText.textContent = text || "";
  }

  function renderRecipe(recipe, highlight) {
    state.lines = TNP.recipeLines(recipe);
    var html = '<h2 class="r-name">' + esc(recipe.name) + "</h2>";
    html += '<p class="r-cat">' + esc(recipe.category === "complex-classics" ? "Complex Classics" : "Dive Bar") + "</p>";
    html += '<p class="r-glass"><span>Glass</span> ' + esc(recipe.glass) + "</p>";
    html += '<h3>Ingredients</h3><ul class="r-ings">';
    recipe.ingredients.forEach(function (ing) {
      html += '<li><span class="amt">' + esc(ing.amount) + "</span> " + esc(ing.item) + "</li>";
    });
    html += "</ul>";
    if (recipe.garnish) html += '<p class="r-garnish"><span>Garnish</span> ' + esc(recipe.garnish) + "</p>";
    html += '<h3>Steps</h3><ol class="r-steps">';
    recipe.steps.forEach(function (s) { html += "<li>" + esc(s) + "</li>"; });
    html += "</ol>";
    els.recipe.innerHTML = html;
    els.recipe.hidden = false;
    els.suggestions.hidden = true;
    els.controls.hidden = false;
    if (highlight) highlightLine(highlight);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Highlight the line on screen that is being read aloud.
  function highlightLine(line) {
    var nodes = els.recipe.querySelectorAll(".speaking");
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.remove("speaking");
    if (!line || !state.current) return;
    var target = null;
    if (line.kind === "name") target = els.recipe.querySelector(".r-name");
    else if (line.kind === "glass") target = els.recipe.querySelector(".r-glass");
    else if (line.kind === "garnish") target = els.recipe.querySelector(".r-garnish");
    else if (line.kind === "ingredient") {
      var ings = state.lines.filter(function (l) { return l.kind === "ingredient"; });
      target = els.recipe.querySelectorAll(".r-ings li")[ings.indexOf(line)];
    } else if (line.kind === "step") {
      var steps = state.lines.filter(function (l) { return l.kind === "step"; });
      target = els.recipe.querySelectorAll(".r-steps li")[steps.indexOf(line)];
    }
    if (target) { target.classList.add("speaking"); }
  }

  function showSuggestions(suggestions, lead) {
    var html = "<p>" + esc(lead) + "</p><div class='chips'>";
    suggestions.forEach(function (r) {
      html += '<button type="button" class="chip" data-id="' + esc(r.id) + '">' + esc(r.name) + "</button>";
    });
    html += "</div>";
    els.suggestions.innerHTML = html;
    els.suggestions.hidden = false;
  }

  // ---------- Speech output ----------
  var voice = null;
  function pickVoice() {
    if (!hasTTS) return;
    var voices = speechSynthesis.getVoices() || [];
    var en = voices.filter(function (v) { return /^en/i.test(v.lang); });
    voice = en.find(function (v) { return v.localService && /en-US/i.test(v.lang); }) ||
            en.find(function (v) { return /en-US/i.test(v.lang); }) || en[0] || null;
  }
  if (hasTTS) {
    pickVoice();
    speechSynthesis.onvoiceschanged = pickVoice;
  }

  function rate() { return parseFloat(els.rate.value) || 0.95; }

  // ---------- Pre-made natural voice clips ----------
  // manifest.json maps each recipe line to audio/<recipe-id>/<n>.mp3 (n starts at 1),
  // plus fixed prompts under audio/prompts/. Missing clip -> browser speechSynthesis.
  var manifest = null;
  var player = new Audio();
  player.preload = "auto";
  var preloader = new Audio();
  preloader.preload = "auto";
  var audioUnlocked = false;
  // 0.05 s of silence, played inside a tap so iPhone/Safari allows later playback.
  var SILENT = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAAAAAA==";

  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    try {
      // Use a separate element so unlocking never interrupts a clip on the main player.
      var unlocker = new Audio(SILENT);
      var p = unlocker.play();
      if (p && p.catch) p.catch(function () { audioUnlocked = false; });
    } catch (e) { audioUnlocked = false; }
  }
  ["pointerdown", "touchend", "click", "keydown"].forEach(function (ev) {
    document.addEventListener(ev, unlockAudio, { passive: true });
  });

  function loadManifest() {
    return fetch("audio/manifest.json", { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) { manifest = m; })
      .catch(function () { manifest = null; });
  }

  function lineClip(recipe, i) {
    if (!manifest || !recipe) return null;
    var ls = manifest.recipes[recipe.id];
    return ls && ls[i] ? ls[i].file : null;
  }
  function promptClip(id) {
    return manifest && manifest.prompts[id] ? manifest.prompts[id].file : null;
  }
  function nameClip(recipe) { return lineClip(recipe, 0); }

  function preload(src) {
    if (!src) return;
    try { if (preloader.getAttribute("src") !== src) { preloader.src = src; preloader.load(); } } catch (e) { /* ignore */ }
  }

  function stopAudio() {
    player.onended = null;
    player.onerror = null;
    try { player.pause(); } catch (e) { /* ignore */ }
  }

  function cancelSpeech() {
    state.speakToken++;
    state.speaking = false;
    stopAudio();
    if (hasTTS) speechSynthesis.cancel();
  }

  // Play a pre-made clip; if it is missing or fails, fall back to browser speech.
  function speakClip(src, text, onDone) {
    state.lastSpoken = text;
    if (!src) { speakTTS(text, onDone); return; }
    var token = ++state.speakToken;
    stopAudio();
    if (hasTTS) speechSynthesis.cancel();
    state.speaking = true;
    player.src = src;
    player.playbackRate = rate();
    player.onended = function () {
      if (token !== state.speakToken) return;
      state.speaking = false;
      if (onDone) onDone();
    };
    player.onerror = function () {
      if (token !== state.speakToken) return;
      speakTTS(text, onDone);
    };
    var p = player.play();
    if (p && p.catch) p.catch(function () {
      if (token !== state.speakToken) return;
      // Autoplay refused or file unavailable: use the browser voice.
      speakTTS(text, onDone);
    });
  }

  // Play several clips in a row (used for prompts + suggestion names).
  function speakSequence(items, onDone) {
    var i = 0;
    function step() {
      if (i >= items.length) { if (onDone) onDone(); return; }
      var it = items[i++];
      if (i < items.length) preload(items[i].src);
      speakClip(it.src, it.text, function () { setTimeout(step, 150); });
    }
    step();
  }

  function speak(text, onDone) {
    speakTTS(text, onDone);
  }

  function speakTTS(text, onDone) {
    state.lastSpoken = text;
    if (!hasTTS) { if (onDone) onDone(); return; }
    var token = ++state.speakToken;
    stopAudio();
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(TNP.speakable(text));
    if (voice) u.voice = voice;
    u.rate = rate();
    u.pitch = 1;
    u.volume = 1;
    state.speaking = true;
    u.onend = function () {
      if (token !== state.speakToken) return;
      state.speaking = false;
      if (onDone) onDone();
    };
    u.onerror = function () {
      if (token !== state.speakToken) return;
      state.speaking = false;
    };
    // Small delay after cancel avoids a Chrome bug where the next utterance is dropped.
    setTimeout(function () { if (token === state.speakToken) speechSynthesis.speak(u); }, 60);
  }

  // Speak a sequence of lines, starting at index i. In step mode, speak one line and wait.
  function speakFrom(i, forceSingle) {
    if (!state.current || i >= state.lines.length) {
      state.index = state.lines.length;
      highlightLine(null);
      setStatus(state.stepMode ? "That's the last step. Say “repeat” or ask for another drink." : "Done. Tap to talk for another drink.");
      return;
    }
    state.index = i;
    var line = state.lines[i];
    highlightLine(line);
    var single = forceSingle || state.stepMode;
    preload(i + 1 < state.lines.length ? lineClip(state.current, i + 1) : null);
    setStatus(single ? "Step mode — say “next” or tap Next." : "Reading " + state.current.name + "… say “stop”, “repeat”, or “next”.");
    var nextClip = i + 1 < state.lines.length ? lineClip(state.current, i + 1) : null;
    speakClip(lineClip(state.current, i), line.text, function () {
      if (single) {
        if (i === state.lines.length - 1) {
          setStatus("That's the last line. Say “repeat” or ask for another drink.");
        }
        return;
      }
      // Brief pause between lines for clarity.
      var token = state.speakToken;
      setTimeout(function () { if (token === state.speakToken) speakFrom(i + 1, false); }, 150);
    });
  }

  function presentRecipe(recipe, opts) {
    opts = opts || {};
    cancelSpeech();
    state.current = recipe;
    if (opts.stepMode) state.stepMode = true;
    els.mode.checked = state.stepMode;
    renderRecipe(recipe);
    // Show the tab the drink lives in.
    if (recipe.category && recipe.category !== activeCategory) setCategory(recipe.category);
    speakFrom(0, false);
    announce(recipe.name);
  }

  function repeat() {
    if (state.current) {
      var i = Math.max(0, Math.min(state.index, state.lines.length - 1));
      var step = state.stepMode;
      cancelSpeech();
      speakClip(promptClip("again"), "Here it is again.", function () {
        var token = state.speakToken;
        setTimeout(function () { if (token === state.speakToken) speakFrom(step ? i : 0, step); }, 200);
      });
    } else if (state.lastSpoken) {
      speak(state.lastSpoken);
    }
  }

  function next() {
    if (!state.current) { setStatus("Ask for a drink first."); return; }
    if (!state.stepMode) {
      // "next" switches into step-by-step and moves on one line.
      state.stepMode = true;
      els.mode.checked = true;
    }
    cancelSpeech();
    speakFrom(state.index + 1, true);
  }

  function stopAll() {
    cancelSpeech();
    stopListening();
    highlightLine(null);
    setStatus("Stopped. Tap to talk.");
    speakClip(promptClip("stopping"), "Okay, stopping.");
  }

  // ---------- Speech input ----------
  function stopListening() {
    if (state.recognition && state.listening) {
      try { state.recognition.stop(); } catch (e) { /* ignore */ }
    }
    setTalkUI(false);
  }

  function startListening() {
    if (!SR) {
      setStatus("This browser can't listen. Use the type box below, or open this page in Chrome.", "warn");
      els.typedInput.focus();
      return;
    }
    if (!isSecure) {
      setStatus("The microphone only works over https (or localhost). Open the https link.", "warn");
      return;
    }
    if (state.listening) { stopListening(); return; }

    // Pause reading so the mic hears the person, not the phone.
    var wasSpeaking = state.speaking;
    cancelSpeech();

    var rec = new SR();
    state.recognition = rec;
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 3;

    var finalText = "";
    var alternatives = [];

    rec.onstart = function () {
      setTalkUI(true);
      setStatus(wasSpeaking ? "Listening… (paused the reading)" : "Listening… ask for a drink, or say repeat, next, stop.");
    };
    rec.onresult = function (ev) {
      var interim = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var res = ev.results[i];
        if (res.isFinal) {
          finalText += res[0].transcript;
          for (var a = 0; a < res.length; a++) alternatives.push(res[a].transcript);
        } else {
          interim += res[0].transcript;
        }
      }
      showHeard((finalText + " " + interim).trim());
    };
    rec.onerror = function (ev) {
      var e = ev.error;
      setTalkUI(false);
      if (e === "not-allowed" || e === "service-not-allowed") {
        setStatus("Microphone blocked. Allow mic access for this site in your browser settings, then tap again.", "warn");
      } else if (e === "no-speech") {
        setStatus("Didn't hear anything. Tap to talk and try again.");
      } else if (e === "audio-capture") {
        setStatus("No microphone found. Check your earbuds or mic.", "warn");
      } else if (e === "network") {
        setStatus("Speech recognition needs an internet connection in this browser.", "warn");
      } else if (e === "aborted") {
        setStatus("Stopped listening. Tap to talk.");
      } else {
        setStatus("Speech error: " + e + ". Tap to try again.", "warn");
      }
    };
    rec.onend = function () {
      setTalkUI(false);
      var text = finalText.trim();
      if (text) handleTranscript(text, alternatives);
      else if (!/blocked|error|Didn't/.test(els.status.textContent)) setStatus("Tap to talk.");
    };

    try { rec.start(); }
    catch (err) { setStatus("Couldn't start listening: " + err.message, "warn"); }
  }

  // ---------- Understanding ----------
  function handleTranscript(text, alternatives) {
    showHeard(text);
    var cmd = TNP.parseCommand(text);
    if (cmd === "stop") { stopAll(); return; }
    if (cmd === "repeat") { repeat(); return; }
    if (cmd === "next") { next(); return; }
    if (cmd === "back") {
      if (state.current) { cancelSpeech(); state.stepMode = true; els.mode.checked = true; speakFrom(Math.max(0, state.index - 1), true); }
      return;
    }
    if (cmd === "steps") {
      // "step by step" alone, or "margarita step by step"
      var stripped = TNP.normalize(text).replace(/\b(step by step|steps|walk me through|guide me|one step at a time)\b/g, " ");
      var rest = TNP.stripFiller(stripped);
      if (!rest || /^(step|by)+$/.test(rest)) {
        if (state.current) { state.stepMode = true; els.mode.checked = true; cancelSpeech(); speakFrom(0, true); }
        else setStatus("Ask for a drink first, like “margarita, step by step”.");
        return;
      }
      var r0 = bestOf([stripped].concat(alternatives || []));
      if (r0.status === "match") { presentRecipe(r0.recipe, { stepMode: true }); return; }
    }

    var wantsSteps = /\b(step by step|walk me through|one step at a time)\b/.test(TNP.normalize(text));
    var result = bestOf([text].concat(alternatives || []));
    if (result.status === "match") {
      presentRecipe(result.recipe, { stepMode: wantsSteps });
    } else if (result.status === "ambiguous") {
      cancelSpeech();
      state.current = null;
      els.recipe.hidden = true;
      var lead = "Which one did you mean?";
      showSuggestions(result.suggestions, lead);
      els.controls.hidden = true;
      setStatus(lead);
      speakSequence(suggestionClips("which-one", lead, result.suggestions));
    } else {
      cancelSpeech();
      state.current = null;
      els.recipe.hidden = true;
      els.controls.hidden = true;
      var msg = "I don't have a recipe for that.";
      showSuggestions(result.suggestions, msg + " Did you mean one of these?");
      setStatus(msg + " Closest: " + result.suggestions.map(function (r) { return r.name; }).join(", ") + ".");
      speakSequence(suggestionClips("not-found", msg + " Did you mean", result.suggestions));
    }
  }

  // "Which one did you mean?" / "I don't have a recipe..., here are a few close ones." then the names.
  function suggestionClips(promptId, leadText, list) {
    var items = [{ src: promptClip(promptId), text: leadText }];
    list.forEach(function (r, i) {
      if (i > 0) items.push({ src: promptClip("or"), text: "or" });
      items.push({ src: nameClip(r), text: r.name });
    });
    return items;
  }

  function names(list) {
    var n = list.map(function (r) { return r.name; });
    if (n.length <= 1) return n.join("");
    return n.slice(0, -1).join(", ") + ", or " + n[n.length - 1];
  }

  // Try the main transcript and recognition alternatives; keep the best.
  function bestOf(texts) {
    var best = null;
    var seen = {};
    texts.forEach(function (t) {
      t = (t || "").trim();
      if (!t || seen[t]) return;
      seen[t] = true;
      var r = TNP.findRecipe(t, recipes);
      if (!best || (r.status === "match" && best.status !== "match") ||
          (r.status === best.status && r.score > best.score)) best = r;
    });
    return best || { status: "none", suggestions: recipes.slice(0, 3), score: 0 };
  }

  // ---------- Wiring ----------
  els.talk.addEventListener("click", startListening);
  els.repeat.addEventListener("click", repeat);
  els.next.addEventListener("click", next);
  els.stop.addEventListener("click", stopAll);
  els.mode.addEventListener("change", function () {
    state.stepMode = els.mode.checked;
    if (state.current) { cancelSpeech(); speakFrom(0, state.stepMode); }
  });
  els.rate.addEventListener("input", function () {
    els.rateVal.textContent = parseFloat(els.rate.value).toFixed(2).replace(/0$/, "") + "×";
    try { player.playbackRate = rate(); } catch (e) { /* ignore */ }
  });

  document.addEventListener("keydown", function (ev) {
    var tag = (ev.target && ev.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (ev.code === "Space" && tag !== "BUTTON") { ev.preventDefault(); startListening(); }
    else if (ev.key === "Escape") stopAll();
  });

  function onPick(ev) {
    var btn = ev.target.closest("[data-id]");
    if (!btn) return;
    var r = recipes.find(function (x) { return x.id === btn.dataset.id; });
    if (r) { showHeard(""); presentRecipe(r); }
  }
  els.suggestions.addEventListener("click", onPick);
  els.list.addEventListener("click", onPick);

  els.typed.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var t = els.typedInput.value.trim();
    if (t) handleTranscript(t, []);
    els.typedInput.value = "";
  });

  function renderList() {
    var inCat = recipes.filter(function (r) { return (r.category || "dive-bar") === activeCategory; });
    els.list.innerHTML = inCat.map(function (r, i) {
      return '<button type="button" class="chip drink" data-id="' + esc(r.id) + '"><span class="num">' + (i + 1) + "</span>" + esc(r.name) + "</button>";
    }).join("");
    els.tabs.forEach(function (t) {
      var on = t.dataset.cat === activeCategory;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.classList.toggle("active", on);
    });
    els.list.setAttribute("aria-labelledby", "tab-" + activeCategory);
    els.menuNote.textContent = activeCategory === "dive-bar"
      ? "Well drinks and dive-bar staples. Tap one to hear it."
      : "Craft and classic cocktails, kept for training. Tap one to hear it.";
  }

  function setCategory(cat) {
    activeCategory = cat;
    renderList();
  }

  els.tabs.forEach(function (t) {
    t.addEventListener("click", function () { setCategory(t.dataset.cat); });
  });

  function supportNotes() {
    var notes = [];
    if (!isSecure) notes.push("Microphone access needs https. Open the https link to this page.");
    if (!SR) {
      notes.push("This browser doesn't support speech recognition. You can still tap a drink or type it below. For voice, use Chrome on Android or desktop.");
    } else if (isIOS) {
      notes.push("iPhone note: Safari's speech recognition is hit-or-miss and every iPhone browser uses Safari's engine. If listening cuts out, tap a drink below or type it. Chrome on Android is the most reliable.");
    }
    if (!hasTTS) notes.push("This browser can't read recipes aloud; the recipe will still show on screen.");
    if (notes.length) {
      els.support.innerHTML = notes.map(function (n) { return "<p>" + esc(n) + "</p>"; }).join("");
      els.support.hidden = false;
    }
    if (!SR) els.talkLabel.textContent = "Voice not supported";
  }

  function loadRecipes() {
    return fetch("recipes.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) { return data.recipes; });
  }

  loadManifest();

  loadRecipes().then(function (list) {
    recipes = list;
    renderList();
    supportNotes();
    setStatus(SR ? "Tap to talk, then ask for a drink. Try “how do I make a margarita”." : "Tap a drink below or type one.");
  }).catch(function (err) {
    setStatus("Couldn't load recipes (" + err.message + "). Serve this folder from a web server, don't open the file directly.", "warn");
  });

  // Expose for automated checks.
  window.TalkNPour = {
    handleTranscript: handleTranscript,
    getState: function () { return state; },
    getRecipes: function () { return recipes; },
    getCategory: function () { return activeCategory; },
    getManifest: function () { return manifest; },
    getPlayer: function () { return player; },
    support: { recognition: !!SR, tts: hasTTS, ios: isIOS, secure: isSecure }
  };
})();
