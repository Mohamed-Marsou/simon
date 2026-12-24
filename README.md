# Simon

> **Private project.** Personal use only. Not open source, no licence granted, not for redistribution.

Voice-first desktop host for specialised agents. Local only.

- Default voice: **Simon** (male, calm, strong). A second (female) voice is a placeholder.
- Each workspace (master brain plus its agents) is bound to one voice.
- Stack: Electron, React, TypeScript, electron-vite.

## Repository layout

- `app/` the code

Design files and planning documents are kept outside this repository.

## Run

```
cd app
npm install
npm run dev
```

Other scripts: `npm run build`, `npm run typecheck`, `npm test`.

## Voice dictation (local, offline)

Speech to text runs on this machine with Whisper base.en. The model is not in the repository.

```
npm run get-model        # one-time download, about 75 MB, into app/models
```

Press the voice button (or Ctrl+Space), speak, press again. The words land in the text box; Enter sends.

End-to-end tests (use a wav file as the microphone):

```
npm run build
npm run e2e -- path/to/16k-mono.wav "expected words"
node e2e/missing-model.mjs path/to/16k-mono.wav
```

## Data and engine

- Data (projects, plans, sessions) is plain Markdown and JSON in the app's user-data folder, or the folder in `SIMON_DATA`.
- Agents run through the Claude Agent SDK with your own Claude login: run `claude auth login` once in a normal terminal.
- `SIMON_ENGINE=mock` runs a scripted engine with no login, used by the end-to-end tests.

Tests: `npm test` (unit) and `npm run build && npm run e2e:all -- path/to/16k-mono.wav` (end to end, scripted engine).

## Installer (Windows)

```
npm run get-model
npm run dist            # app/dist/Simon Setup <version>.exe
```

The installer is not code signed, so Windows SmartScreen will warn the first time.

## Workflow

Work is split into 12 sprints. Each sprint is pushed to its own branch (`sprint-N`) and then merged into `main`.

## Framework and project files

Each workspace has a `framework/` folder (Settings, "Open framework folder"):

- `rules.md`: rules every agent follows
- `agents/<agent>.md`: each agent's own instructions
- `goals.md`: long-term goals, read by the master brain only
- `framework.json`: project types, interview topics, reading lists, model per agent, limits

Each project folder has `brief.md` (short), `brief-full.md`, `plan.md`, `status.md`, `summaries/` and `reports/`. An agent is given the brief, its checklist and the summaries on its reading list. Other files are only listed, and opened when a step needs them. When a stage is finished, the next agent gets a fresh session. At most three agents run at once.

## Live dictation and agent control

- `npm run get-model` downloads two speech models: a large one for a graphics card (about 1.6 GB) and a small fallback. The installer packs only the small one.
- Words appear while you speak, up to 3 minutes. Settings, "Names dictation should get right", corrects near misses.
- The master brain can move you to an agent and send others on side missions, after you press Start. Side reports are saved in `reports/`.
- Agents read only inside Simon's data and save notes only inside their project. `freeResearch: false` in `framework.json` makes them ask before searching or saving.

## Accounts, frameworks and agents

- First run: create an account (name and password). Projects, chats, documents, agent instructions and settings are kept in a local SQLite database, encrypted as a whole with a key that only your password (or the recovery key shown once) can open. Only attachments and files you ask an agent to make are ordinary files; documents can be exported from a project. Data from an older version is backed up and moved into the database at the first log in.
- Closing the window hides it to the tray. Agents keep working. Quit from the tray icon.
- A **framework** is a roster of agents plus every text they use. Bundled: Altio agency (3 leads, 8 specialists), Website pipeline, Personal projects, Blank. Each workspace has its own. Export and import a framework as one JSON file.
- Per workspace, `framework/` holds `rules.md`, `goals.md`, `framework.json`, `agents/<id>.md` (the pre-prompt of each agent), `playbooks/<id>/*.md` and `knowledge/*.md`. Everything is editable in the app (the gear on an agent, Settings, Edit the framework).
- Per project: `INDEX.md` (the map), `brief.md`, `brief-full.md`, `decisions.md`, `status.md`, `plan.md`, and one folder per agent with `summary.md` and `report.md`.
- The Analytics page builds a dashboard report from the project files. The Growth lead can build it when asked.
- `npm install` runs `scripts/native.mjs`, which fetches the Electron build of better-sqlite3.
