# Moving Caller Lab to another repository

This folder is a complete, standalone copy of Caller Lab. It has no API keys or generated audio in it.

## Copy it as a standalone app

Copy the contents of this folder into the destination repository (or keep it as a subfolder). It needs Node.js 18 or newer. Run npm start from this folder, then open http://127.0.0.1:4173.

If the app lives in a subfolder of a larger repository, run npm start from that subfolder.

## Merge the features into an existing app

- public/index.html, public/styles.css, and public/app.js contain the Caller Lab interface and browser behavior. They work together and share element IDs, so copy them as a set if replacing the destination UI. If the destination has its own UI, merge the controls and corresponding event handlers instead of replacing its files.
- server.mjs serves the public files and implements /api/voices, /api/generate, and /api/conversation/signed-url. Port these handlers into the destination server and update the browser fetch URLs if its routes differ.
- package.json contains the standalone npm start command. Keep the destination repository's package setup if it already has a server.
- .gitignore excludes .env files and node_modules.
- README.md describes provider setup and live conversation requirements.

The UI keeps provider keys in page memory and sends them to the local server, which forwards provider requests. Do not add keys to the copied source files or commit them.

Live microphone use needs a secure browser context such as localhost or HTTPS, microphone permission, an ElevenLabs API key, and a Conversational Agent ID. The agent must allow System prompt and First message overrides; also allow Voice ID if the selected Caller Lab voice should be used. Keep the server route that exchanges the API key for a short-lived signed WebSocket URL so the key is not placed in browser code.
