# Credits and attribution

This plugin is an independent implementation for Pi Roam. It takes its design from the two sources below; no source
code from them is copied, but the concepts, the state-machine shape, and several safeguards follow their work.

## omp-persistent-mode — MiaAI-Lab

- Repository: <https://github.com/MiaAI-Lab/omp-persistent-mode>
- License: MIT, Copyright (c) 2026 MiaAI-Lab
- Portions of the upstream project are adapted from `dsh-persistent-mode`
  (<https://github.com/Matthew-Laplace/dsh-persistent-mode>), Copyright (c) 2026 syc.
- What informed this plugin: the round loop bounded by round and wall-clock budgets, the operator-only verification
  gate that must exit 0 before completion, pausing instead of silently resuming after a restart, the human's authority
  to start/pause/stop, and read-only specialist roles that keep edits with the lead.

Upstream MIT notice, reproduced as attribution:

```text
MIT License

Copyright (c) 2026 MiaAI-Lab
Portions adapted from dsh-persistent-mode (https://github.com/Matthew-Laplace/dsh-persistent-mode):
Copyright (c) 2026 syc

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Building Persistent Agents — LangChain

- Title: *Building Persistent Agents*
- Authors: Sydney Runkle, Victor Moreira, Harrison Chase, Nathan Drezner
- Published: 8 December 2026
- URL: <https://www.langchain.com/blog/building-persistent-agents>
- What informed this plugin: the four pillars of persistent agents (goal-oriented, always-on, improves over time,
  multiplayer and multi-surface); goals as outcomes with a measurable check rather than one-off tasks; event-driven and
  self-scheduled runs; memory as files that a scheduled pass cleans up ("dreaming"); deterministic governance as the
  boundary that keeps autonomy honest.

How the design maps to that article:

| Article pillar | Here | Gap |
| --- | --- | --- |
| Goal-oriented | Objective plus a measurable operator check (`verify`) that must exit 0 | No tracked metric trend across rounds |
| Always-on | 15 s ticker advances rounds; the proactive plugin adds interval/webhook triggers | No agent-set schedule yet |
| Improves over time | Roles and evidence accumulate in the session transcript | No durable memory file or dreaming pass |
| Multiplayer / multi-surface | Pi Roam's session access, roles, and web UI | No channel adapters |

## Pi Roam

Platform and plugin API: <https://github.com/earendil-works/pi-roam> (Pi Roam 1.12.0), used under its own terms.
