# Changelog

## [0.6.0] - 2027-01-02

### Added — objectives as agent tools

- Objective agent tools (`worker.ts`, `thingTools` on `ObjectiveKind`): `ekajaya__persistent__objective__make` makes an
  objective in the session or in a place (`workspace` from `pi__things__workspace__workspaces`) with `name` and the
  objective's fields (`objective`, `session`, `maxRounds`, `maxMinutes`, `verify`, `cwd`; each left out is empty and the
  budgets 0), answered as `{ objective }`; `ekajaya__persistent__objective__configure` changes only the fields it is
  given through the kind's `configure` method, as the agents, answered as `{}`; `ekajaya__persistent__objective__start`,
  `__pause`, `__resume` and `__stop` call the objective's own methods (`start`, `pause`, `resume`, `stop`), answered as
  `{}`. The tools take the objective's id as `thing`: the kind's short name `objective` is also the goal field's name.
  Namespace instructions come on demand (`api("ekajaya__persistent__objective")`).
- `ObjectiveKind` gained `input` (`ObjectiveInput`: the same fields, each optional; the server's `making` seeds the
  thing's values and the engine row from it, each left out empty and the budgets 0). Gates unchanged: `make` is
  `{ atLeast: editor }` and the `write` tick `atLeast: participant`, both for people and agents (no `for`), so people and
  agents at Editor at the place may make one, and agents at Participant may configure and run it.
- Tests (`test/persistent-tools.test.ts`): make with its fields and with the fields left out, configure partial, make
  input schema refusal, start and resume refusals, a second start refused, pause, resume at the round cap, stop, people
  and agents' make at Editor (not at Participant or Viewer), the agents' write tick at Participant (Read only at
  Viewer), and the tools' refusals at Viewer and where the agents have no role. The worker facet is run directly in the
  test: this repository's test runner cannot build a worker facet by Chord (it refuses app contracts inside the
  plugin's own `node_modules`). The send and halt paths (`SessionControl`) are not exercised there: it lives on a
  session's worker and the test host is a server host.
