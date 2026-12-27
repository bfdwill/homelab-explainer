# homelab-explainer

Public, interactive explainer of a home lab network. Vite + TypeScript, no framework. Deployed by Vercel from `main`.

## Commands
- `npm run dev` - local dev server
- `npm run build` - typecheck and production build
- Use the `verify` skill before opening a pull request.

## Layout
- `src/lessons/` - one lesson per file; `solve()` is pure and never touches the DOM
- `src/topology.ts` - nodes, links, ports
- `src/content/` - device panel text and config snippets
- `src/types.ts` - shared contract

## Rules
- This repo is public. Never add passwords, keys, tokens, real MACs, the real public IP, Tailscale details, or security gaps in the real lab. Keep `203.0.113.45` as the example WAN address.
- Facts come from the owner's private lab docs. If a fact is unclear or two sources disagree, ask. Do not guess.
- A changed value (VLAN, port, address) must be updated everywhere: code, lesson prose and README.
- Some values are deliberate teaching faults (for example Orbi router mode on 192.168.1.0/24). Do not "fix" them.
- The CSP in `vercel.json` blocks inline and third-party code. Keep it that way.
- Never push to `main`. Open a pull request; the owner merges.
