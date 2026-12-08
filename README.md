# explain-visually

A Claude skill that explains how something works as a page of **animated,
hand-drawn whiteboard frames**. Each board builds up step by step, like a
teacher drawing it. Data travels along labelled arrows, values change in place,
and every part gets an icon. Words are kept to short captions.

For code questions, it builds a **step-through debugger** from a real run of the
code, so no line is skipped and no value is made up.

It runs **only when you type the command**. It never triggers on its own for
"explain X" or "how does X work".

## Install

### Claude Code: plugin (recommended, gets updates)

```
/plugin marketplace add syzous/explain-visually
/plugin install explain-visually@explain-visually
```

Run it with `/explain-visually:explain-visually <topic>`.
To pull updates later: `/plugin marketplace update explain-visually`.

### Claude Code: plain skill folder

```sh
git clone https://github.com/syzous/explain-visually.git
mkdir -p ~/.claude/skills
cp -R explain-visually/plugins/explain-visually/skills/explain-visually ~/.claude/skills/
```

Restart Claude Code, then run `/explain-visually <topic>`.

### claude.ai / Claude Desktop

1. Download the folder `plugins/explain-visually/skills/explain-visually` and zip it,
   so the zip contains `explain-visually/SKILL.md`.
2. Go to **Settings → Capabilities → Skills → Upload skill** and choose the zip.

## What's inside

| File | Purpose |
|---|---|
| `SKILL.md` | The instructions: sizing, research, frame planning, drawing and checking rules |
| `assets/whiteboard-kit.js` | Hand-drawn SVG primitives on [rough.js](https://roughjs.com/), with step-by-step animation and a player |
| `assets/debugger-kit.js` | A step-through debugger built from a real, instrumented run (uses [acorn](https://github.com/acornjs/acorn)) |
| `assets/example-metro.html` | A full example page: how the React Native Metro bundler loads an app |

## Requirements

- Pages load `rough.js` and `acorn` from jsDelivr, and fonts from Google Fonts.
- The self-check step takes screenshots with headless Google Chrome (macOS path in `SKILL.md`; adjust for your OS).

## Credits

The frame-planning analysis is adapted from
[ericblue/visual-explainer-skill](https://github.com/ericblue/visual-explainer-skill).

## License

MIT
