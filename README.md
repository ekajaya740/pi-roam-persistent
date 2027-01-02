# Persistent

A persistent objective for Pi Roam: one concrete goal, repeated rounds in a session, a round and wall-clock budget, and
an operator-only verification command before a run may finish.

Designed from two references, rebuilt on Pi Roam's own surface (a kind, a store, `SessionControl.answer`/`send`, and a
timer — no OMP hook, no external engine):

- [`MiaAI-Lab/omp-persistent-mode`](https://github.com/MiaAI-Lab/omp-persistent-mode) (MIT): bounded rounds, budget
  stops, the operator verification gate, restart safety, and read-only specialist roles.
- [*Building Persistent Agents*](https://www.langchain.com/blog/building-persistent-agents), LangChain (Runkle,
  Moreira, Chase, Drezner; 8 December 2026): the four pillars — goal-oriented, always-on, improves over time,
  multiplayer and multi-surface — and the rule that a goal needs a measurable check.

See [`CREDITS.md`](CREDITS.md) for full attribution, licenses, and the mapping from the article's pillars to what this
plugin does and does not implement.

## How it runs

```mermaid
flowchart TD
    S["Start"] --> R1["Round 1 sent to the session"]
    R1 --> T["Agent works, tools and all"]
    T --> A{"New final answer?"}
    A -->|no| W["Wait 15 s"]
    W --> A
    A -->|yes| D{"[persistent:done]?"}
    D -->|no| B{"Round cap reached?"}
    B -->|no| RN["Round n+1 sent"]
    RN --> T
    B -->|yes| P["Paused: round-limit"]
    D -->|yes| V{"Verify command set?"}
    V -->|no| OK["Done"]
    V -->|yes| X{"Exit 0?"}
    X -->|yes| OK
    X -->|no| PF["Paused: verify-failed"]
```

- One tick every 15 s reads the newest final answer through `SessionControl.answer`; `state: working` means wait.
- The run stops itself at the round cap, wall-clock deadline, or after three failed sends. Pause, Stop and a
  time-limit pause also halt the round already in flight (`SessionControl.stop`), so the agent stops editing at once.
- A running row is paused (`restarted`) on the first tick after Pi Roam starts, so nothing resumes silently.
- The prompt asks the agent to end with `[persistent:done]` and the evidence, or `[persistent:stop]` and the reason.
- `verify` runs with `sh -c` in `cwd`, 30 s timeout, clamped to the run's remaining time. Non-zero pauses the run and
  keeps the output tail in the row.

## Install

```sh
npm install --ignore-scripts
npm run check
pi-roam plugin install . --yes   # adds it as a plugin source and rolls it out
pi-roam apply                    # after later edits
```

Installed as `ekajaya.persistent`; values live in the store, so the kind's short names are kebab case (`goal`, `rounds`,
`minutes`) — a value named like the kind itself is the same served name and fails as "served twice".

## Use

1. Make an **Objective**, set the goal, the target session id, budgets, and optionally a verification command and its
   directory. Save.
2. **Start** sends round one.
3. Watch the session transcript; the timer sends each next round when the previous one ends with a new final answer.
4. **Pause** stops automatic rounds; **Resume** starts the next round with a fresh clock; **Stop** ends the run.

## Agent tools

A session's agents get the objective kind's tools (`worker.ts`, `thingTools` on `ObjectiveKind`), usable from a script
as `tools.ekajaya__persistent__objective__<verb>(…)`; `api("ekajaya__persistent__objective")` lists them with the
namespace's instructions:

| Tool | Takes | Answers |
| --- | --- | --- |
| `ekajaya__persistent__objective__make` | `workspace?` (default: the session), `name`, and the fields `objective`, `session`, `maxRounds`, `maxMinutes`, `verify`, `cwd` (each optional) | `{ objective }` (its id) |
| `ekajaya__persistent__objective__configure` | `thing` (the objective's id) and any of the fields; the others stay | `{}` |
| `ekajaya__persistent__objective__start` | `thing` | `{}` |
| `ekajaya__persistent__objective__pause` | `thing` | `{}` |
| `ekajaya__persistent__objective__resume` | `thing` | `{}` |
| `ekajaya__persistent__objective__stop` | `thing` | `{}` |

The id parameter is `thing`, not `objective`: the kind's short name is also the goal field's name. A make's input seeds
the objective's fields and its engine row; left out, the fields are empty and the budgets 0 (the defaults, 10 rounds and
30 minutes). `configure` is the kind's partial method, applied in the store's commit, so two tools changing different
fields at once keep both.

Gates are unchanged and for people and agents alike: `make` is Editor at the place, and the `write` tick (which gives
`read`, `configure`, `start`, `pause`, `resume` and `stop`) is Participant. So agents at Editor at a place may make an
objective there and agents at Participant may configure and run it; at Viewer they only read it. A session's own
agents are Editors of its session, so they can do all of it in their session or in a workspace where they are Editor or
above. The verification command is set through the same fields as the rest: whoever may write the objective (a person
at Participant or above, or a session's agents at Participant or above) may set or clear `verify`. Making as the agents
leaves them no role of their own on the new objective: their role at its place decides what they may do with it.

## Control (for other plugins)

`PersistentControl` (`ekajaya.persistent.control`, remote, server only; exported from `ekajaya-persistent/contract`)
lets another plugin's server facet open and watch a run:

- `open({ workspace, name, objective, session, maxRounds, maxMinutes, verify, cwd })`: makes an objective named `name`
  in `workspace`, writes its fields, starts round one on `session`, answers `{ objective }` (the thing id).
- `status({ objective })`: the engine row's `status`, `round`, `pauseReason`, `lastError`, `startedAt`, `deadlineAt`.
- `stop({ objective })`: ends the run and stops the round in flight; safe when it isn't running.

## Board feed

`GET /x/ekajaya.persistent/board` answers this plugin's objectives as a board feed (version 1) for `ekajaya.kanban`
or any other reader: one column per run status (Running, Paused, Idle, Done, Stopped), one card per objective with its
thing name, goal's first line, round, deadline, pause reason, failed-send count and verification output tail. A signed-in
reader only; the plugin never imports the kanban plugin, and the contract is the JSON alone (see its `board.ts`).

A card's `open` names the objective's target session as the workspace to open it from; a thing shows from a workspace
when it was made there or above it in the path.

## Roles (subagent presets)

Pi Roam already has subagents: the main agent calls `pi__subagents__tools__spawn`, `send`, `list` and `stop` (main
conversation only; subagents reach each other through `send`). What it lacks is named presets.

Roles are files, owned by the role plugin: a Markdown file under `~/.config/pi/roles` with `format`, `name`,
`description`, `tools` and `model` in its frontmatter and the instructions as its body, resolved into
`~/.config/pi/roles.catalog.json`. This plugin only reads that artifact, on every round; it does not import the role
plugin. Each enabled role is listed in the round prompt with its exact `spawn` call, so the lead can dispatch a
read-only specialist for inspection and a second opinion while it keeps every edit and command. A missing, malformed
or newer-format artifact means no roles, and the round runs anyway; `PI_ROAM_ROLES_CATALOG` names another artifact in
tests.

Roles are advisory: the model chooses whether to spawn, and the plugin cannot force a tool allowlist. For a hard
read-only guarantee, give the role only read tools and review the subagent's transcript.

### Upgrading from 0.1.0

0.1.0 kept roles in its own store. 0.2.0 removes the Role kind; the old table stays behind in `store.sqlite`. Export
its rows to role files once, with the old version still installed or after updating:

```sh
npm run export:roles   # ~/.config/pi/roles/<name>.md; never overwrites a file already there
```

`--store <store.sqlite>` and `--out <folder>` name other paths, `--pi <name>` another Pi (default `default`).

## What this scaffold does not do yet

- No parallel read-only specialists or independent reviewer (the reference's `persistent_team`).
- No model-facing tools for finishing: completion and blocking are markers in the answer, not `persistent_finish`
  calls.
- No interruptible wait tool; a round that waits holds the timer's answer check until it ends.
- No UI for status or round of its own: read them from the store row, the transcript, or the board feed (`GET
  /x/ekajaya.persistent/board`) in `ekajaya.kanban`.
- Verification is configured per objective through its fields (`verify`, `cwd`); there is no separate operator-only
  rung for it: in Pi Roam no model tool can be reserved to people, so whoever may write the objective (a person or
  agents at Participant and above) sets it.
