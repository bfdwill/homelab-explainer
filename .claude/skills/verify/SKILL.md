---
name: verify
description: Check that the explainer builds and that every lesson works in a real browser. Use after any change and before opening a pull request.
---
1. `npm ci`
2. `npm run build` must pass.
3. `npm install --no-save playwright && npx playwright install chromium`
4. Start `npm run preview -- --port 4173` in the background.
5. `node .claude/skills/verify/check.mjs http://localhost:4173` (set `CHROME_PATH` to use an installed Chrome).
6. Look at the screenshots in `dist/verify/`. Confirm the diagram and labels match the change.
7. Stop the preview server you started.

Report the script's output and anything that was not tested. A passing script does not prove the network facts are right: compare changed values with the source docs.
