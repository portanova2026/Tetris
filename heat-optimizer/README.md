# CoolSpot 🌡️❄️

Take a photo of a room, enter the current temperature, and let Claude's vision
model point out **where the heat is getting in or being trapped** — directly on
the picture — with concrete fixes ("angle the fan to the right", "close the
west-facing blinds in the afternoon", etc.).

## How it works

1. Add a photo (the camera opens automatically on phones).
2. Enter the current room temperature (°C / °F) and any notes.
3. CoolSpot sends the image to the Claude API and gets back a list of "weak
   points" with coordinates, severity, and a suggested fix.
4. Each weak point is overlaid on the photo as a numbered, colour-coded marker.
   Tap a marker to jump to its fix.

## Running it

It's a static site — no build step. Open `index.html` in a browser, or serve
the folder:

```sh
cd heat-optimizer
python3 -m http.server 8000
# then open http://localhost:8000
```

## API key

The app calls the Claude API **directly from your browser**, so you supply your
own Anthropic API key (⚙️ Settings). It is stored only in your browser's
`localStorage` and sent only to `api.anthropic.com`. Get a key at
[console.anthropic.com](https://console.anthropic.com) and set a spending limit —
each analysis costs roughly a few cents.

Model used: `claude-opus-4-8` with structured (JSON-schema) output so the weak
points always come back with usable coordinates.

## Notes

- Photos are downscaled to ~1024px before upload to keep cost and latency low.
- Suggestions are estimates from a vision model. Use your own judgement,
  especially for anything electrical or structural.
