# Tailwind Preview Extension

Tailwind Preview is a VS Code helper that renders the HTML you are editing inside a live Webview panel with Tailwind preloaded. It is designed for quick experiments with HTML fragments, Tailwind utility classes, or full HTML documents.

![alt text](gfx/screen.png)

## Features
- One-click preview for any `*.html` editor via the `Tailwind Preview: Open Tailwind Preview` command.
- Automatically wraps HTML fragments with a full document shell plus the Tailwind CDN script.
- Respects files that already ship their own `<head>`; add `[tailwind cdn]` to opt back into the script injection.
- Optional "Open in Browser" button inside the preview panel for viewing the rendered file outside VS Code.
- Falls back to `info.html` whenever no HTML editor is active so you can show custom onboarding content.

## Usage
1. Open an HTML file.
2. Run the `Tailwind Preview: Open Tailwind Preview` command (Command Palette or editor title button).
3. Keep typing—updates debounce and apply within ~300ms.
4. Click the 🌐 button in the preview to launch the temporary file in your default browser.

## Development
- Install dependencies with `npm install`.
- Lint the project via `npm run lint`.
- Run the test harness (which lints first) with `npm test`.
- Single tests can be placed under `test/` and launched using `node ./test/runTest.js`.

## Files of Note
- `extension.js` – main extension entry point.
- `info.html` – rendered when no HTML editor is active.

## License
This project is distributed under the [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) license. See `LICENSE` for details.
