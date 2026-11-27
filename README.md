# Younes AI

Arabic-first local chat and app-building workspace for llama.cpp and Ollama.
Chat sessions and project files are stored locally in `.data/` and `workspace/`.
The assistant can search the web on request and search within project files.
Long conversations retain a rolling summary and recent full turns; saved web
sources remain available in conversation context for follow-up questions.
For phone access on the same trusted Wi-Fi, use `start-windows-lan.bat`; this
binds only to a private network address and requires an isolated account per
person. Do not use the HTTP LAN mode on public Wi-Fi or expose it to the internet.
The Saudi-Arabic system prompt guides responses; it does not train model weights.
Select from the models discovered on your local provider.

Requires Node.js 22+. Run `npm start` and open the URL printed by the server.
The model server must also be running; setup instructions, web-search behavior,
and Windows launchers are in [README_AR.md](./README_AR.md).

Run `npm test` and `npm run check` to validate the app.
