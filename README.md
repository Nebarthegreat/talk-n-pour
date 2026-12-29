# Talk N Pour — voice prototype

Talk N Pour is a hands-free voice bartender. You ask for a drink, and it reads the recipe back through your earbuds: the name, the glass, each ingredient with its amount, then the steps.

This is the first prototype. It proves the smallest loop, **voice in, recipe out**, and nothing more. It is a static web page with no accounts, no backend, and no API keys. Speech recognition and the spoken voice both come from the browser's built-in Web Speech API.

**Live:** https://nebarthegreat.github.io/talk-n-pour/ (https is required for microphone access)

## How to use

1. Open the link in **Chrome** (Android or desktop is most reliable) and put in your earbuds.
2. Tap the big **Tap to talk** button. On a desktop you can press **Space** instead. Allow the microphone the first time it asks.
3. Ask for a drink, for example "How do I make a margarita?", "Old fashioned", "marg", or "cosmo".
4. The recipe is read aloud and shown on screen, and the line being read is highlighted. What it heard is shown too.

**While it reads, tap to talk again and say:**

| Say | What happens |
| --- | --- |
| **repeat** / "again" | Reads the recipe again (in step mode, repeats the current line) |
| **next** | Switches to step-by-step and reads the next line |
| **step by step** | Reads the current drink one line at a time |
| "margarita step by step" | Opens that drink in step-by-step mode |
| **back** | Goes back one line (step mode) |
| **stop** | Stops talking |

The same controls are on screen as **Repeat**, **Next**, and **Stop** buttons, plus a step-by-step switch and a reading-speed slider. If the mic isn't available, you can tap a drink under **All drinks** or type a drink or command in the box.

If it doesn't recognize a drink, it says so and offers the 3 closest drinks as buttons.

Nicknames it knows include jack and coke, vodka cran, cape codder, cuba libre, yeager bomb, Irish green tea, 7 and 7, AMF / adios, marg, OF, cosmo, mule, LIT / long island, my tie (mai tai), and french seventy five. Common mishearings like "mohito", "dakiri", and "expresso martini" also work.

## Drink categories

Dive bars are the main market, so the drinks are split into two categories (`category` in `recipes.json`):

- **Dive Bar** (`dive-bar`): the primary list. It is the default view on load.
- **Complex Classics** (`complex-classics`): craft and classic cocktails, kept for training and data collection.

The tabs under the drink controls switch the list on screen. Voice and typed requests always search **both** categories, whichever tab is open. When two drinks match equally well, the Dive Bar one wins, and an exact name or alias beats a fuzzy near-match. So "margarita" gets the Dive Bar margarita, and "classic margarita" gets the fresh-lime version. When a drink comes up, the page switches to the tab it belongs to.

### Dive Bar (20, in this order)

1. Whiskey & Coke (jack and coke, jack coke, whiskey coke)
2. Vodka Cranberry (vodka cran, cape codder)
3. Rum & Coke (rum coke, cuba libre)
4. Vodka Soda
5. Long Island Iced Tea
6. Margarita (well build: tequila, triple sec, sour mix, salt rim, on the rocks)
7. Gin & Tonic
8. Screwdriver
9. Jäger Bomb (jager bomb, yeager bomb)
10. Green Tea Shot (Irish green tea)
11. Lemon Drop Shot
12. Whiskey Sour (sour mix)
13. Bloody Mary (Bloody Mary mix)
14. Moscow Mule
15. Seven & Seven (7 and 7)
16. White Russian
17. Kamikaze
18. Vegas Bomb
19. Old Fashioned
20. AMF (aliases: AMF, adios)

These are well or standard dive-bar builds in ounces.

### Complex Classics (15)

Classic Margarita (fresh lime), Mojito, Cosmopolitan, Manhattan, Martini, Daiquiri, Negroni, Paloma, Mai Tai, Espresso Martini, Aperol Spritz, Tom Collins, Gimlet, Piña Colada, French 75.

Where an older craft recipe overlapped a Dive Bar drink, the Dive Bar build replaced it. That applies to the Old Fashioned, Whiskey Sour, Long Island Iced Tea, Moscow Mule, and Bloody Mary. The margarita is the one overlap kept in both lists, because the fresh-lime shaken version is clearly different from the well sour-mix build. It is listed as "Classic Margarita (fresh lime)".

Specs are in US ounces (1 oz = 30 ml). House specs vary, so edit `recipes.json` to match yours. Each recipe has an id, name, category, aliases, glass, ingredients, optional garnish, and steps.

## Voice

Recipes are read with pre-made audio clips instead of the browser's built-in voice, which sounds robotic. The clips were generated on a computer with **Kokoro-82M**, a free, open-source neural text-to-speech model (Apache-2.0 license, which allows commercial use). The voice is **am_michael**, a warm American male voice, at normal speed. No paid service, account, or API key is involved, and nothing is generated while the app runs. The browser just plays MP3 files.

- `audio/<recipe-id>/<n>.mp3`: one clip per spoken line. `n` starts at 1 and follows the reading order: 1 is the drink name, 2 is the glass, then each ingredient, the garnish if there is one, and then each step. For example, `audio/whiskey-coke/1.mp3` says "Whiskey & Coke."
- `audio/prompts/`: fixed lines.
  - `welcome.mp3`: welcome line. It is generated but not played automatically.
  - `again.mp3`: "Here it is again." Plays before a repeat.
  - `stopping.mp3`: "Okay, stopping."
  - `not-found.mp3`: "I don't have a recipe for that. Here are a few close ones."
  - `which-one.mp3`: "Which one did you mean?"
  - `or.mp3`: "or", placed between suggested drink names.
  - `last-line.mp3`: end-of-recipe line. It is generated but not used yet.
- `audio/manifest.json`: lists every clip with its text, the spoken form of that text, and its length.
- Format: MP3, mono, 24 kHz, 56 kbps.

The speed slider changes the playback speed. Stop, repeat, next, and step-by-step all work with the clips. If a clip is missing or won't play, that line falls back to the browser's built-in voice. On iPhone, audio can only start after a tap, so the first tap on the page unlocks playback.

### Using your own recordings

Bobby or Anthony can replace any clip with their own recording. Keep the same file name and location, for example `audio/margarita/3.mp3`, and use MP3 (mono is best). The manifest doesn't need to change unless you rename files. To see what each clip should say, look up its `spoken` text in `audio/manifest.json`. Record in a quiet room, trim the silence at the start and end, and keep the volume similar across clips.

To regenerate the Kokoro clips after editing recipes, rebuild the line list from `matcher.js` (`recipeLines` + `speakable`) and rerun the generator. The generator lives outside the repo, on the build machine.

## Browser notes

- **Chrome on Android or desktop:** best support for speech recognition.
- **iPhone / iPad:** every browser on iOS uses Safari's engine. `webkitSpeechRecognition` exists on newer iOS versions, but it is unreliable. It can stop after a short time, may need a tap each time, and sometimes fails silently. The page detects iOS and shows a note. If listening fails, tap a drink or type it. Spoken output (`speechSynthesis`) generally works on iOS after a tap. Bluetooth earbuds can also switch the mic input, so test with the earbuds you plan to use.
- **Mic permission** only works on **https** (or localhost). The GitHub Pages link is https.
- Speech recognition in Chrome sends audio to Google's speech service, so it needs an internet connection. Nothing is stored by this app.
- Behind a loud bar, recognition will be worse. Earbuds with a mic help.

## Run locally

```bash
cd talk-n-pour
python3 -m http.server 8000
# open http://localhost:8000
node tests/matcher.test.js   # fuzzy-match + command unit tests
node tests/audio.test.js     # every recipe line has an audio clip
```

Opening `index.html` directly as a file won't load `recipes.json`. Use a web server.

## Files

- `index.html`: page layout
- `style.css`: dark, bar-friendly, mobile-first styling with large text
- `app.js`: mic input, speech output, commands, step mode, screen updates
- `matcher.js`: drink-name matching (filler-word stripping, aliases, edit distance), command parsing, speech-friendly amounts. Runs in the browser and in Node for tests.
- `recipes.json`: the recipes, with a `category` field (Dive Bar + Complex Classics)
- `tests/matcher.test.js`: matching and command unit tests
- `tests/audio.test.js`: checks that every recipe line has a manifest entry and an MP3 file
- `audio/`: pre-made voice clips and `manifest.json`

## Next steps

- **Open-ended questions** with an LLM ("what's a good smoky drink?", "can I swap X for Y?"), while keeping the fixed recipe list as the reliable core.
- **Pour counts:** call out counts and timing while pouring, hands-free.
- **House recipes and memory for regulars:** save a bar's own specs and remember a regular's usual drink.
- Always-listening wake word, better noise handling, and a native wrapper if iOS Safari stays unreliable.
- Real bar testing with testers during the 60-day tester window.
