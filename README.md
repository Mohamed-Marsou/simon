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

## Workflow

Work is split into 12 sprints. Each sprint is pushed to its own branch (`sprint-N`) and then merged into `main`.
