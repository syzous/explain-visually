---
name: explain-visually
description: >-
  Explain how something works as a series of animated hand-drawn whiteboard
  frames — each board builds up step by step like a teacher drawing it, with
  data travelling along labelled arrows, values changing in place, icons for
  every part, colour-coded sections, sticky-note analogies and callouts with
  real values — published as an HTML page, with words kept to captions. Run
  ONLY when the user explicitly invokes the /explain-visually command. Never
  auto-trigger on "explain X", "how does X work" or similar requests; answer
  those in chat instead.
disable-model-invocation: true
---

# Explain visually

The user learns from pictures. **The drawing is the explanation.** Text exists
only as labels on the board and a short caption under each frame. If you catch
yourself writing a paragraph, draw it instead.

Lessons from earlier attempts shaped this skill:
- A text answer full of terms like *serializer* and *pre-modules* needed three
  follow-up questions before it made sense.
- A page of text cards with a few boxes was rejected as "not enough
  visualisation".
- A whiteboard page about a CI decision record was rejected as unclear: it
  used *fingerprint*, *native base*, *repack* and *re-sign* on the boards
  before saying what they meant, and it showed *that* the cache works without
  showing *how* (what goes into the fingerprint, what changes inside the APK).
  Naming a thing isn't explaining it.
- Static whiteboard pages were still hard to understand: every board
  appeared fully drawn at once, so the eye didn't know where to start, and
  nothing showed a request travelling or a value changing. A teacher draws
  one piece at a time and points at what moves. The boards now do the same.
- A code stepper (highlighted line + trace table) still left the reader
  unable to say which variable held which value: the table used its own
  words (*item*, *acc*) instead of the code's (`this[i]`, `result`), the call
  showed `add(0, 1)` under code that says `callback(acc, this[i], i, this)`,
  and `this`, `len` and `initialValue` had no value anywhere. If the reader
  has to translate a name, the board hasn't explained it.
- Adding a variables panel and a filled-in line made it worse: five things
  changed per step, and the hand-picked steps still jumped (13 lines ran,
  5 were shown, so step 2 landed inside an `if` nobody had explained). Code is
  now shown in a debugger built from a real run, and every page has a
  simplicity budget. More devices never fixed "hard to follow"; fewer did.

The model to aim for is a teacher's whiteboard **while the teacher is
drawing it**: one piece appears at a time, the pen traces the arrow as the
request travels along it, the teacher circles what matters, and crosses out
the old value to write the new one. Icons, colour per section, sticky notes
and "what you see!" callouts stay.

## 1. Pick the size

| Request | Deliver |
|---|---|
| "Explain X", "how does X work", "why…", a system, flow or bug | A **whiteboard page**: 3–6 frames (sections 3–5), plus a 3–5 line chat reply with the link |
| How a piece of code runs, why it returns the wrong value, a built-in rebuilt by hand | A **code page** (section 3, "Code that runs"): the difference in one picture, a debugger on the real code, the fix as a diff |
| A follow-up about one term or one step | A chat answer: a text diagram (section 6) and 2–4 lines. If it exposes a gap in an earlier page, add a frame there and republish |
| The user says "short" or "in chat" | A text diagram in chat |

## 2. Research before drawing

A wrong drawing teaches the wrong thing, and teaches it memorably.

- Ground every icon and arrow in this repo: use a code index (such as CodeGraph) if one exists, then the
  files. Use the real names, paths and config.
- When it's cheap, **run it** and capture real values to put on the board:
  request URLs, sizes, counts, log lines, the first lines of output. Real
  numbers on a callout ("35.8 MB", "5,706 modules") make a board believable.
- Start from the user's situation. If they hit an error, one frame must lead
  to that error and show their exact message.
- Note anything you didn't verify, and say so in the page's footnote.
- **Explaining a document** (Confluence page, ADR, README, ticket): the doc's
  authors already know its terms; the reader doesn't. Read the code behind
  it, run the key function on real input where you can, and flag any place
  where the doc and the code disagree, on the board and in your reply.

## 3. Analyse, then plan the frames

Write this analysis out before drawing. It's adapted from the reference skill
`ericblue/visual-explainer-skill`.

1. **Core idea**: one sentence, with no jargon.
2. **Cast**: 3–7 parts (programs, files, people, services). For each, give an
   **icon** and a colour.
3. **Relationships**: sequence, cause → effect, part of a whole, comparison,
   before/after, or **code running over time** (a loop, a recursion, a
   function rebuilt by hand). This decides the layout; code running over
   time gets the code page below.
4. **Metaphor**: one everyday analogy that maps the whole system, such as a
   kitchen, a post office, or a library. Put it on a sticky note in the
   big-picture frame and reuse its words in later captions. Say where it stops matching if
   that matters.
5. **Layout per frame**: pick from the board types below.
6. **Colour coding**: one colour per role, the same across every frame, and
   explained in a legend on the big-picture frame.
7. **Terms**: list every technical word you'll use. Swap for a plain word
   where you can. If **3 or more** remain, the first frame is a **picture
   dictionary** (see the table below), and no board or caption uses a term
   before that frame defines it. A glossary at the bottom of the page doesn't
   count, because nobody reads it before the boards.
8. **Mechanisms**: for each "how does it work" part (a hash, a cache key, a
   decision rule, a file format, a transform), plan a zoom-in with a
   **worked example**: real input → what happens to it → real output. Show
   the "same" case and the "changed" case side by side, with the real values
   from a run.
9. **Beats**: for each board, list its steps in order (3–8). Each step adds
   **one** idea and has a caption of 12 words or fewer that says what just
   appeared ("Metro re-cooks only that one file."). For each step, also note
   what **travels** (a request, a file, a value → a token on its arrow), what
   **changes** (old value → new value → a swap) and what the eye should land
   on (→ a pulse). A board with nothing to sequence (a picture dictionary, a
   legend) gets 1–2 steps or none.

**Frames build up the idea**, like the reference's multi-frame mode. Refer
to frames by role, not number: the big picture is the first frame only when
there's no dictionary.

| Order | Board type | Shows |
|---|---|---|
| first, when 3+ terms | **Picture dictionary** | One tile per term (6–8 tiles in a grid): the term, an icon, a 3-line plain meaning, and below a dashed line a tiny example with a real value (`dce25c92e4b4`, `main.jsbundle`) |
| next | **Big picture** (map) | The cast as icons, with labelled arrows, the metaphor sticky note and the legend |
| next | **Flow** (numbered steps left → right) | One run from trigger to result, with a real value under each step |
| then | **Zoom-ins**: anatomy, mechanism, sequence or comparison | The tricky parts: what's inside a thing (draw its real contents and mark kept/changed), how a mechanism turns input into output (worked example), who asks whom in what order, A vs B side by side |
| last | **The fork or the gotcha** | dev vs prod, success vs failure, "the one thing that doesn't work like the rest" |

**Code that runs** (how a loop works, why a function returns the wrong
value, a built-in rebuilt by hand) gets a **code page**, not stepper boards.
Hand-picked code steps always skip lines, and every skipped line is a jump
the reader can't follow. The page has three parts and nothing else:

| Part | What | Built with |
|---|---|---|
| **1 · The difference** | One picture, no code: the right run and the wrong run side by side, values only ("starts at 1 → 3 → 6" vs "starts at undefined → NaN → NaN"), the differing part circled | One static whiteboard board (no steps) |
| **2 · Step through it** | A **debugger** on the real code: every line that runs is one Step, in real order, with one plain sentence per stop, the variables after it, and a list of inputs | `WBDebug.mount` from `assets/debugger-kit.js` |
| **3 · The fix** | The user's code as a diff: added lines green, removed lines red, their own names kept | An HTML `<pre class="diff">`; the fixed code is also a program in the debugger |

**Debugger rules**

- The trace comes from **running the code**, never from hand-written steps.
  The kit parses it (acorn), records after every statement and around every
  condition, and runs it. The values can't be wrong and no line can be skipped.
- Programs: the user's code and the fixed code, written with the **user's
  names and loop**, so the fix diff is small. Inputs: the cases the tests
  check, as a dropdown. `compare` runs the real built-in on the same input.
- Every stop gets one sentence. The kit writes a generic one with values
  filled in ("Is `i < this.length` true? `0 < 3` → `true`. So the loop body
  runs."). Add `notes` only for lines whose *why* the generic sentence can't
  say: the line that holds the bug, a search loop, a tricky expression such as
  `this[i++]`. A note returns the full sentence and may build on the generic one.
- Name ↔ value is never translated: the Variables panel lists `this`,
  `arguments.length`, every parameter and local in the code's own names, plus
  `watch` expressions such as `this[i]`.
- Lead with the input that shows the bug, on the user's code.

**Simplicity budget** (for every page, code or not): the first frame states
the point in one picture; at most 2 devices per board (a device is a table, a
panel, a code listing, a strip, a callout group); at most 4 frames for a code
bug. Before adding a device, remove one. If a board needs a legend to read,
it has too much on it.

For a system the user works with (a pipeline, a tool, a cache, a
workflow), group the frames into three labelled parts, with part headings
and part labels in the frame chips:

| Part | Frames |
|---|---|
| **A · Overview** | Picture dictionary, big picture, then the **whole flow** end to end with real job/command names, marking which step each Part B frame zooms into |
| **B · Detailed flows** | One frame per step or path of the overall flow, each built on a **worked example** (frame heading "Example: …", with a "step N zoomed in" label) |
| **C · Daily use** | What the user sees day to day (the real log line or message in each of its states, and what each state means), a **"What to do when…"** card grid (situation → DO → YOU'LL SEE, with the real command or menu path), a cheat sheet for any related local tool, and the gotchas |

The user asked for this shape: "overall flow → detail flows with examples
along, and how to use them in daily usage". Pull Part C from the code's
real messages and controls (log formatters, CLI flags, CI inputs and
variables), not from the doc's prose.

Use 3 frames for a small topic. A topic with all three parts can run to
about 13 frames; each part should earn its frames (dictionary and
mechanism frames included). Each frame carries one idea. Every mechanism the
core idea depends on gets its own zoom-in; don't leave one as a box with a
name on it.

## 4. Draw the boards

Use the kit in `assets/whiteboard-kit.js`, built on rough.js. Start from
`assets/example-metro.html`. Copy it, keep the `<style>` tokens and the page
shell, and replace the frames.

- **Claude Code**: publish the page with the Artifact tool. Pass the kit as a
  supporting file: `files: {"whiteboard-kit.js": "<copy of assets/whiteboard-kit.js>"}`.
  Copy the kit next to the page in the scratchpad first.
- **Cursor** (no Artifact tool, no scratchpad): write `index.html` and a copy
  of the kit into `~/explain-visually/<topic>/`, build `preview.html` as in
  section 5 (the doctype wrapper makes it a complete page), and open it with
  `open preview.html`. Reply with that path instead of a link.
- Load `rough.js` from `https://cdn.jsdelivr.net/npm/roughjs@4.6.6/bundled/rough.js`,
  then `whiteboard-kit.js`, then one `WB.board(svg, b => {...}, {seed})` per
  frame. Each board is an `<svg viewBox="0 0 1200 H">` with an `aria-label`
  describing it.
- Kit calls for drawing: `box`, `icon` (phone, server, files, gear, db, eye, terminal,
  person, cloud, bolt, warn, package, search, chip, book, hammer, check),
  `arrow` (with label, curve, dashed, both), `badge` (numbered circle), `note`
  (sticky), `callout` (red speech bubble pointing at something), `code` (a
  strip of monospace lines), `legend`, `cross`, `tick`, `text`, `title`.
  Kit calls for motion: `step`, `base`, `token`, `pulse` (see "Animate"
  below). `arrow` returns its path, so pass it straight to `token`.
- Debugger (code pages): load `acorn` from
  `https://cdn.jsdelivr.net/npm/acorn@8.11.3/dist/acorn.js`, then
  `debugger-kit.js` (pass it in `files` like the whiteboard kit), then
  `WBDebug.mount(el, {programs, inputs, watch, defs, compare, program, input})`.
  The header comment in the kit documents every option. `WBDebug.trace` and
  `WBDebug.explain` work without a DOM, so you can print every stop's
  sentence in Node before building the page.
- The whiteboard kit's `codeStep`, `watch`, `trace` and `cells` are for a
  still picture of a few lines at most. Never use them to step through code
  by hand; that's what the debugger is for.
- Colours are names (`blue`, `green`, `orange`, `purple`, `red`,
  `teal`, `yellow`, `muted`, `ink`) that follow light and dark theme. Never
  use hex values in a board.

### Animate: build each board step by step

Static boards were too hard to follow (see the lessons at the top). Every
board with an order in it (big picture, flow, sequence, mechanism, before
and after) is drawn in steps, following the beats from section 3. The kit
does the motion. You only say what belongs to which step:

```js
WB.board(svg, function (b) {
  b.note(...);                                   // base layer: always visible
  b.step(1, 'The app asks Metro for index.bundle.');
  var order = b.arrow(232, 290, 418, 290, { label: 'GET index.bundle' });
  b.token(order, { label: 'GET', color: 'teal' }); // travels along the arrow
  b.step(2, 'Metro re-cooks only the changed file.');
  b.pulse(600, 400, 220, { h: 60 });             // ring around what matters now
  // A change: the old drawing leaves at step 4 and the new one replaces it.
  b.step(1, null, { until: 4 }); b.text(1080, 226, 'old Button', { color: 'muted' });
  b.step(4, 'Fast Refresh swaps in the new code.'); b.text(1080, 226, 'new Button', { color: 'green' });
}, { seed: 5 });
```

What the reader gets: each new step is drawn on stroke by stroke, earlier
steps fade back so the new one stands out, and the last step shows the whole
board at full strength. A player under the board has ‹ ›, Play/Pause/Replay,
numbered step dots and the step caption. Clicking the board goes to the next
step. Each board plays once by itself when it scrolls into view, and frames
slide in as you scroll (`WB.revealFrames('.frame')`).

Rules:

- **One idea per step.** If a caption needs "and", split the step.
- **Order steps the way the thing happens**: trigger first, result last.
  In a sequence diagram, one message per step.
- **Anything that moves is a token**: requests, files, bundles, events and
  values get `b.token(arrow, …)` on the arrow they travel. Give it a short
  real label (`GET`, `.tsx`, `35.8 MB`) or none. Tokens are hidden in static
  mode and for reduced motion, so the arrow label must still say it; never
  put information only on a token.
- **Show change as change.** When a value, file or state is replaced (hash
  changes, APK entry swapped, cache miss → hit), draw the old one in
  `step(n, null, {until: m})` and the new one at the same spot in `step(m)`.
  Don't draw both side by side unless the point is the comparison.
- **Pulse the punchline**: the error, the real value the user will see, the
  one line that differs. One pulse per step at most.
- **Keep every step's layout final.** Steps only reveal; nothing moves to a
  new position. Plan the full board first, then cut it into steps, so the
  `#static` view is the finished, non-overlapping board.
- The frame caption under the board still holds the 1–2 sentence takeaway.
  Step captions narrate; the frame caption concludes.

### What every board needs

- **An icon for each actor**, not a bare box. A box is a container; the icon
  says what the thing is.
- **Labels on every arrow** saying what travels along it ("GET index.bundle",
  "50.5 MB", "file changed!").
- **Real values on the board**: URLs, sizes, counts and log lines, as `code`
  strips or callouts.
- **At least one attention device**: a callout ("what you see!"), a red cross
  on what fails, a green tick on what works, or a warning icon.
- **Numbered badges** only where order is real.
- **Labels of six words or fewer.** Longer text goes in the caption.
- Nothing overlaps. Leave about 20px of air around each label. Arrows go
  around drawings, not through them.

### Page shell (keep it thin)

Title → one-sentence answer → a sticky row of frame chips → the frames (each
with a "Frame n of N" heading, the board, the step player the kit adds, and a
caption of 1–2 sentences) →
one compact **Code & terms** card (a "where it lives" table and a glossary
grid) → a footnote on how the numbers were captured and what wasn't checked.

## 5. Check, then publish

Render the page in headless Chrome and look at it. `#static` shows every
board at its last step with no motion, which is the layout to check;
`#step=1` shows where each board starts. Run this in the folder that holds
`index.html` and `whiteboard-kit.js`. Headless `--screenshot` captures only
the window, so the height is summed from the boards' viewBoxes (+300px per
frame for heading, player and caption, +1500px for the page shell):

```bash
(echo '<!doctype html><html><head><meta charset="utf-8"></head><body>'; cat index.html; echo '</body></html>') > preview.html
H=$(grep -oE 'viewBox="0 0 1200 [0-9]+"' index.html | grep -oE '[0-9]+"$' | tr -d '"' | awk '{s+=$1+300} END{print s+1500}')
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for v in static step=1; do
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=8000 \
    --window-size=1280,$H --screenshot="shot-$v.png" "file://$PWD/preview.html#$v"
done
```

Read both shots. The footnote must be visible at the bottom of
`shot-static.png`; if it's cut off, raise `H` and shoot again. In
`shot-static.png`, fix any overlaps, clipped labels, or arrows that cross
icons. In `shot-step=1.png`, each board should show only its first beat
(plus the base layer), and every player should read "1/N" with a caption.
If you fixed anything, shoot `#static` once more and check only the frames
you changed; stop there, with no third round. (Headless virtual time
doesn't run the token loop, so moving tokens won't show in these shots.
That's expected.)

For a code page, also print every stop's sentence in Node first (set
`globalThis.acorn = require('<path to acorn>')`, load the kit, then loop over
`WBDebug.trace(...).stops` with `WBDebug.explain`), read them in order, and
fix any sentence that doesn't say *why*. Run the project's tests on the
fixed code. Shoot the page with `#dbg=N` to open the debugger at stop N.
Local `file://` pages can't be scripted in the browser pane; to click-test,
serve the folder (`python3 -m http.server`) and open it on `127.0.0.1`.

Before publishing, also check:

- [ ] The big-picture frame has the cast as icons, the metaphor note and the legend
- [ ] The flow frame has numbered steps with a real value under each one
- [ ] Every arrow is labelled, and every actor has an icon
- [ ] At least one callout, cross or tick shows what matters
- [ ] No caption is longer than two sentences, and no paragraphs sit between frames
- [ ] Every claim was checked in code or by running it, and anything unchecked is in the footnote
- [ ] Read the boards in order: no term appears before it's defined (picture dictionary or the board itself)
- [ ] Every mechanism has a worked example with real input and output, not only its name in a box
- [ ] Where the explained doc and the code disagree, the page says so
- [ ] Every board with an order in it is split into steps, one idea per step, each with a caption of 12 words or fewer
- [ ] Everything that travels (request, file, value) has a token on its arrow, and the arrow label still says it
- [ ] Every change (old → new) is a swap in place with `until`, not two drawings side by side
- [ ] The page calls `WB.revealFrames('.frame')`
- [ ] Code pages: the debugger traces the real code, every stop has a sentence,
      notes cover the bug line, the fixed code passes the tests, and part 1 has
      no code in it
- [ ] Simplicity budget: no board has more than 2 devices

Reply with the one-sentence answer, the link, and the 2–3 things the frames
show. Mention that each board plays itself and can be stepped with ‹ ›.
Don't paste the page into chat.

## 6. Chat-sized answers

Draw in a code block, then add 2–4 short lines:

```
 app ──"GET index.bundle"──▶ Metro ──reads──▶ your files
  ▲                            │
  └──── one JS file (35.8 MB) ◀┘
```

## 7. AI-generated images (only when asked)

The reference skill renders boards with OpenAI or Gemini image models. Use
that only if the user explicitly asks for an AI image **and** has an
`OPENAI_API_KEY` or `GEMINI_API_KEY`. Even then, warn them that the prompt
(including any code details) is sent to that company, and that image models
can garble exact text such as URLs and numbers. Keep the drawn page as the
accurate version.
