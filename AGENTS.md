# AGENTS.md

## Grocy is the baseline

Grocy Next is a drop-in replacement for Grocy. Start every design from what
Grocy does. Adopt the Grocy behavior by default.

When deviating from Grocy:

- We must not remove functionality.
- We must remain compatible.
- We should improve the UX by reducing friction.

## Language

Write all documentation, comments, commit messages, and PR text in ASD-STE100
Simplified Technical English (STE). STE is a controlled language with a fixed
rule set. Code identifiers, syntax, and quoted text are exempt.

## Decisions

Agents do not MAKE any NEW architectural decisions on your own. A decision is any choice between any two or more meaningfully different and objectively relevant options. You will not hide any such decisions from the maintainer. Putting a decision behind a configuration setting is itself, a decision.

## Questions

Before you ask, check the roadmap, the ADRs, the glossary, the requirements,
Jeff's instructions, and the answers in this session.
A settled decision is done. Do not ask it again.

Questions have two or more options with value. A question with one option is not a decision.

The scope of a session is the scope of the milestone.

## Research

Research records facts, not decisions.
Check research against the roadmap destination.
Work that serves only Grocy is temporary.

## Jeff's environment

The design serves any self-hosting user.
Never name Jeff's environment in this repo.

## Processes and branches

Never stop, kill, or restart a process that you did not start. Jeff's dev
server is Jeff's. Stop only the processes that you started, and stop them
before you end the session.

## Names

Use plain names. A name says what a thing is. Do not give a part of the
system a name that makes it sound like a separate component, a pattern, or a
process when it is not one. `GLOSSARY.md` has the approved names.

## Checks

A lint error is fixed in the code, never in the configuration. ADR 0016
records the checks and the hook that guards them.

## Tests

Agents write most of the tests in this repo. The main failure of an agent is
a test that checks the implementation instead of the behaviour. A test calls
only a public interface and checks only what the caller sees. A test checks
the correct behaviour from `docs/requirements` or a spec, not the behaviour
of the current code. ADR 0015 records the rules.

## Dependency rule

Before you add a package, run `npm view <name> version`. Do not use a version
from memory. The lockfile is the pin.

## GitHub Actions

Pin every third-party action to a commit SHA. Write the release tag in a comment after the SHA. Set
`timeout-minutes: 15` on every job. Give every workflow a `concurrency`
group.

## Commits

Small branch commits are easier to review.

## Agent skills

### Issue tracker

Issues are GitHub issues in this repo. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels, unchanged. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and one `docs/adr/` at the repo root. See `docs/agents/domain.md`.
