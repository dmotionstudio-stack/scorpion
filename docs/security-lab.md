# Using the Security Lab (Decepticon)

The Security Lab is Scorpion's console for driving **Decepticon** — a separate,
open-source autonomous red-team agent. Scorpion never installs, launches, or
picks a target for it; it only relays to a Decepticon server **you** run on your
own machine, over loopback, with a human approving every escalation.

The whole feature is a **local build only** — it is compiled out of every shipped
edition (the free public build, the Linux OS ISO, the paid USB). See
`src/main/sectools.js`.

## Part 1 — One-time setup

**1. Get a local build with the security tools in it.** A normal download won't
have them.

- Dev run:
  ```
  npm run start:lab
  ```
- Or build a packaged local copy:
  ```
  npm run dist:lab:win
  ```

Both set `SCORPION_SECTOOLS=1` (see `scripts/start-lab.mjs` and
`scripts/make-lab-config.mjs`).

**2. Install and run Decepticon yourself.** It is a separate project
(<https://github.com/BitterSecurity/Decepticon>). Start it with its Docker
Compose stack or `langgraph dev`; it listens on `http://127.0.0.1:2024` by
default. Scorpion only ever talks to a loopback address.

**3. Turn it on in Scorpion:** **Settings → General → Security tools**, then tick,
in order:

- *"I understand the risk, and I will only use it on systems I am authorized to test."*
- *"Turn on the Decepticon red-team tools."*

A **Security Lab** entry then appears in the left nav. You can confirm the server
address and press **Connect** there too.

## Part 2 — Running it

1. **Open Security Lab** from the left nav.
2. **Connect** — leave the server at `http://127.0.0.1:2024` (or set yours) and
   click **Connect**. The chip turns green and the agent dropdown fills with the
   graphs your engine offers.
3. **Scope the run** — type the **target** (a host/subnet you own or have written
   permission to test, e.g. `192.168.56.0/24`), tick **"I'm authorized to test
   this target,"** and write the **objective**. **Run** only enables once you are
   connected *and* have a target *and* authorization *and* an objective.
4. **Run ▶** — steps stream in live (recon first), each tagged (`RECON`,
   `ACCESS`, …).
5. **Approve each stage (the gate).** Before every escalating stage — access,
   exploit, and the like — the engine **hard-stops**: *"Approve the next stage:
   `access` — nothing runs until you approve."* Click **Approve ▶** to let that
   one stage run, or **■ Stop** to end the run. This is a real pause of the
   engine (LangGraph `interrupt_before` on a thread), not just a prompt to the
   agent.
6. **Finish.** After approval it resumes, pauses again at the next escalation, and
   so on until it completes and reports its findings. **Stop** halts at any time.
   Past runs live under **History**; **Agents** lists the engine's graphs;
   **Open ↗** opens Decepticon's own web UI.

## Safety model

- **Loopback only** — it refuses any address that isn't `127.0.0.1`, `localhost`,
  or `::1` (`src/main/decepticon.js`, `isLoopback` / `normalizeUrl`).
- **Local build only** — never present in a shipped Scorpion.
- **Human in the loop** — you name the target and authorize each run; Scorpion
  never picks a target or runs a fully autonomous end-to-end chain. The gate
  stops the engine before every escalating stage. If your engine does not expose
  its stages to gate, the run falls back to a soft, prompt-only assistive mode
  and says so in the console.

## How it works (for maintainers)

- `src/main/decepticon.js` — loopback client to the local LangGraph server:
  `connect`, `streamRun` (soft), and `streamRunGated` (hard gate via
  `interrupt_before` + thread resume). `gateNodes` picks the escalating stages to
  pause before; `pendingStage` reads the thread's `next` state.
- `src/main/main.js` — the `decepticon:*` IPC (run / approve / stop), registered
  only when `SECTOOLS` is on.
- `src/renderer/security-lab.js` / `security-lab.css` — the console UI, including
  the approve/stop gate banner. Loaded on demand; excluded from release packages.
- Tests: `test/decepticon.test.js`.
