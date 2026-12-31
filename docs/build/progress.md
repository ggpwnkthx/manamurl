# Progress

This file is the memory of the build. A new session reads it first.
Do not edit the sections Milestones, Sprints and Task log by hand.
The plan tool writes them: `python3 docs/build/tools/plan.py start|done|block|unblock|prepare-done|sprint-done|milestone-done`.
The section Handover is the only part that a session writes by hand.
`python3 docs/build/tools/plan.py next` reads this file and prints the next action.

## Handover

Replace the lines below when a session stops in the middle of a task or of a preparation. Maximum 10 lines.
Write what is done, what is left, and the command that fails now. The session that completes the work sets it back to `- (empty)`.

- (empty)

## Milestones

- [x] M0 foundation
- [x] M1 hosts
- [x] M2 workspace
- [ ] M3 agent
- [ ] M4 window
- [ ] M5 orchestration
- [ ] M6 release

## Sprints

- [x] M0-S1 Repository, toolchain and checks
- [x] M0-S2 Store
- [x] M0-S3 Data model
- [x] M0-S4 Logs, error messages and controller start
- [x] M1-S1 Engine commands and results
- [x] M1-S2 Local host
- [x] M1-S3 Image build
- [x] M1-S4 Image upkeep and host removal
- [x] M1-S5 Projects, settings and mirror
- [x] M2-S1 Workspace containers
- [x] M2-S2 Audit
- [x] M2-S3 Network gate
- [x] M2-S4 Gate HTTP rules and gate replacement
- [x] M2-S5 Supervisor and link
- [x] M2-S6 Link reliability and forwards
- [x] M2-S7 Workspace start
- [x] M2-S8 Stop, restart and reconciliation
- [x] M2-S9 Ownership and takeover
- [x] M2-S10 Nested engine
- [x] M2-S11 Carried parts of the workspace
- [ ] M3-S1 Server core
- [ ] M3-S2 Command line basics
- [ ] M3-S3 Scripted harness and agent start
- [ ] M3-S4 Agent status
- [ ] M3-S5 Delivery and message queue
- [ ] M3-S6 Harness of the first complete case
- [ ] M3-S7 Logins
- [ ] M3-S8 Renewal and secrets
- [ ] M3-S9 Git flow and publication
- [ ] M3-S10 Pull requests, large files and checkpoints
- [ ] M3-S11 Snapshot
- [ ] M3-S12 Removal
- [ ] M3-S13 Remote host over SSH
- [ ] M3-S14 Second engine: rootful Docker
- [ ] M3-S15 Command line output for hosts, projects and workspaces
- [ ] M3-S16 Carried parts of agents, git and removal
- [ ] M4-S1 Server state and catalog
- [ ] M4-S2 Window shell and client state
- [ ] M4-S3 Pages and addresses
- [ ] M4-S4 Needs list and notifications
- [ ] M4-S5 Terminal
- [ ] M4-S6 Chat
- [ ] M4-S7 Review: files, changes and notes
- [ ] M4-S8 Review: checkpoints, test runs and comparison
- [ ] M4-S9 Preview
- [ ] M4-S10 Search and timeline
- [ ] M4-S11 Accessibility
- [ ] M4-S12 Pages for hosts, projects and removal, and the Environment view
- [ ] M4-S13 Carried parts of the window
- [ ] M5-S1 Agent command
- [ ] M5-S2 Goals, tasks and attempts
- [ ] M5-S3 News and interruptions
- [ ] M5-S4 Acceptance and task decisions
- [ ] M5-S5 Orchestrator guide
- [ ] M5-S6 Usage
- [ ] M5-S7 Models and moves of agents
- [ ] M5-S8 Skill library
- [ ] M5-S9 Skill assessment
- [ ] M5-S10 Templates and saved commands
- [ ] M5-S11 Schedules
- [ ] M5-S12 Window parts of orchestration and carried parts
- [ ] M6-S1 Ports
- [ ] M6-S2 Devices
- [ ] M6-S3 Demo mode
- [ ] M6-S4 Diagnostics
- [ ] M6-S5 Installation, upgrade and backup
- [ ] M6-S6 Performance
- [ ] M6-S7 Threat model verification
- [ ] M6-S8 Support levels and status page
- [ ] M6-S8b Carried parts of the release milestone
- [ ] M6-S9 Release

## Task log

One line for each event, oldest first: `<date> <task> started|done|blocked <Q-n>|open`, and `<date> <sprint> prepared`.
2026-12-28 M0-S1-T01 started
2026-12-28 M0-S1-T01 done
2026-12-28 M0-S1-T02 started
2026-12-28 M0-S1-T02 done
2026-12-28 M0-S1-T03 started
2026-12-28 M0-S1-T03 done
2026-12-28 M0-S1-T04 started
2026-12-28 M0-S1-T04 done
2026-12-28 M0-S1-T05 started
2026-12-28 M0-S1-T05 done
2026-12-28 M0-S1-T06 started
2026-12-28 M0-S1-T06 done
2026-12-28 M0-S1-T07 started
2026-12-28 M0-S1-T07 done
2026-12-28 M0-S1-T08 started
2026-12-28 M0-S1-T08 done
2026-12-28 M0-S1-T12 started
2026-12-28 M0-S1-T12 done
2026-12-28 M0-S1-T10 started
2026-12-28 M0-S1-T10 done
2026-12-28 M0-S1-T09 started
2026-12-28 M0-S1-T09 done
2026-12-28 M0-S1-T11 started
2026-12-28 M0-S1-T11 done
2026-12-28 M0-S1-T13 started
2026-12-28 M0-S1-T13 done
2026-12-28 M0-S1-T14 started
2026-12-28 M0-S1-T14 done
2026-12-28 M0-S2 prepared
2026-12-28 M0-S2-T01 started
2026-12-28 M0-S2-T01 done
2026-12-28 M0-S2-T01b started
2026-12-28 M0-S2-T01b done
2026-12-28 M0-S2-T02 started
2026-12-28 M0-S2-T02 done
2026-12-28 M0-S2-T03 started
2026-12-28 M0-S2-T03 done
2026-12-28 M0-S2-T04 started
2026-12-28 M0-S2-T04 done
2026-12-28 M0-S2-T05 started
2026-12-28 M0-S2-T05 done
2026-12-28 M0-S2-T06 started
2026-12-28 M0-S2-T06 done
2026-12-28 M0-S2-T07 started
2026-12-28 M0-S2-T07 done
2026-12-28 M0-S2-T08 started
2026-12-28 M0-S2-T08 done
2026-12-28 M0-S2-T09 started
2026-12-28 M0-S2-T09 done
2026-12-28 M0-S2-T10 started
2026-12-28 M0-S2-T10 done
2026-12-28 M0-S2-T11 started
2026-12-28 M0-S2-T11 done
2026-12-28 M0-S2-T12 started
2026-12-28 M0-S2-T12 done
2026-12-28 M0-S3 prepared
2026-12-28 M0-S3-T01 started
2026-12-28 M0-S3-T01 done
2026-12-28 M0-S3-T04 started
2026-12-28 M0-S3-T04 done
2026-12-28 M0-S3-T02 started
2026-12-28 M0-S3-T02 done
2026-12-28 M0-S3-T12 started
2026-12-28 M0-S3-T12 done
2026-12-28 M0-S3-T02b started
2026-12-28 M0-S3-T02b done
2026-12-28 M0-S3-T13 started
2026-12-28 M0-S3-T13 done
2026-12-28 M0-S3-T14 started
2026-12-28 M0-S3-T14 done
2026-12-28 M0-S3-T02c started
2026-12-28 M0-S3-T02c done
2026-12-28 M0-S3-T05 started
2026-12-28 M0-S3-T05 done
2026-12-28 M0-S3-T03 started
2026-12-28 M0-S3-T03 done
2026-12-28 M0-S3-T05b started
2026-12-28 M0-S3-T05b done
2026-12-28 M0-S3-T06 started
2026-12-28 M0-S3-T06 done
2026-12-28 M0-S3-T06b started
2026-12-28 M0-S3-T06b done
2026-12-28 M0-S3-T06c started
2026-12-28 M0-S3-T06c done
2026-12-28 M0-S3-T10 started
2026-12-28 M0-S3-T10 done
2026-12-28 M0-S3-T07 started
2026-12-28 M0-S3-T07 done
2026-12-28 M0-S3-T07b started
2026-12-28 M0-S3-T07b done
2026-12-28 M0-S3-T07c started
2026-12-28 M0-S3-T07c done
2026-12-28 M0-S3-T08 started
2026-12-28 M0-S3-T08 done
2026-12-28 M0-S3-T11 started
2026-12-28 M0-S3-T11 done
2026-12-28 M0-S3-T09 started
2026-12-28 M0-S3-T09 done
2026-12-28 M0-S3-T09b started
2026-12-28 M0-S3-T09b done
2026-12-28 M0-S3-T14b started
2026-12-28 M0-S3-T14b done
2026-12-28 M0-S4 prepared
2026-12-28 M0-S4-T01 started
2026-12-28 M0-S4-T01 done
2026-12-28 M0-S4-T01b started
2026-12-28 M0-S4-T01b done
2026-12-28 M0-S4-T02 started
2026-12-28 M0-S4-T02 done
2026-12-28 M0-S4-T06 started
2026-12-28 M0-S4-T06 done
2026-12-28 M0-S4-T05 started
2026-12-28 M0-S4-T05 done
2026-12-28 M0-S4-T03 started
2026-12-28 M0-S4-T03 done
2026-12-28 M0-S4-T04 started
2026-12-28 M0-S4-T04 done
2026-12-28 M0-S4-T12 started
2026-12-28 M0-S4-T12 done
2026-12-28 M0-S4-T07 started
2026-12-28 M0-S4-T07 done
2026-12-28 M0-S4-T10 started
2026-12-28 M0-S4-T10 done
2026-12-28 M0-S4-T08 started
2026-12-28 M0-S4-T08 done
2026-12-28 M0-S4-T09 started
2026-12-28 M0-S4-T09 done
2026-12-28 M0-S4-T11 started
2026-12-28 M0-S4-T11 done
2026-12-28 M0-S4-T13 started
2026-12-28 M0-S4-T13 done
2026-12-28 M0-S4-T14 started
2026-12-28 M0-S4-T14 done
2026-12-29 M1-S1 prepared
2026-12-29 M1-S1-T01 started
2026-12-29 M1-S1-T01 done
2026-12-29 M1-S1-T02 started
2026-12-29 M1-S1-T02 done
2026-12-29 M1-S1-T03 started
2026-12-29 M1-S1-T03 done
2026-12-29 M1-S1-T04 started
2026-12-29 M1-S1-T04 done
2026-12-29 M1-S1-T05 started
2026-12-29 M1-S1-T05 done
2026-12-29 M1-S1-T06 started
2026-12-29 M1-S1-T06 done
2026-12-29 M1-S1-T07 started
2026-12-29 M1-S1-T07 done
2026-12-29 M1-S1-T08 started
2026-12-29 M1-S1-T08 done
2026-12-29 M1-S1-T10 started
2026-12-29 M1-S1-T10 done
2026-12-29 M1-S1-T09 started
2026-12-29 M1-S1-T09 done
2026-12-29 M1-S1-T11 started
2026-12-29 M1-S1-T11 done
2026-12-29 M1-S1-T12 started
2026-12-29 M1-S1-T12 done
2026-12-29 M1-S1-T13 started
2026-12-29 M1-S1-T13 done
2026-12-29 M1-S1-T14 started
2026-12-29 M1-S1-T14 done
2026-12-29 M1-S2-T03 blocked Q-1
2026-12-29 M1-S2-T06 blocked Q-2
2026-12-29 M1-S2-T07 blocked Q-3
2026-12-29 M1-S2-T11 blocked Q-4
2026-12-29 M1-S2-T13 blocked Q-5
2026-12-29 M1-S2 prepared
2026-12-29 M1-S2-T03 open
2026-12-29 M1-S2-T06 open
2026-12-29 M1-S2-T07 open
2026-12-29 M1-S2-T11 open
2026-12-29 M1-S2-T13 open
2026-12-29 M1-S2-T01 started
2026-12-29 M1-S2-T01 done
2026-12-29 M1-S2-T07 started
2026-12-29 M1-S2-T07 done
2026-12-29 M1-S2-T02 started
2026-12-29 M1-S2-T02 done
2026-12-29 M1-S2-T04 started
2026-12-29 M1-S2-T04 done
2026-12-29 M1-S2-T03 started
2026-12-29 M1-S2-T03 done
2026-12-29 M1-S2-T05 started
2026-12-29 M1-S2-T05 done
2026-12-29 M1-S2-T06 started
2026-12-29 M1-S2-T06 done
2026-12-29 M1-S2-T08 started
2026-12-29 M1-S2-T08 done
2026-12-29 M1-S2-T09 started
2026-12-29 M1-S2-T09 done
2026-12-29 M1-S2-T10 started
2026-12-29 M1-S2-T10 done
2026-12-29 M1-S2-T11 started
2026-12-29 M1-S2-T12 started
2026-12-29 M1-S2-T12 done
2026-12-29 M1-S2-T13 started
2026-12-29 M1-S2-T13 done
2026-12-29 M1-S2-T11 done
2026-12-29 M1-S2-T14 started
2026-12-29 M1-S2-T14 done
2026-12-29 M1-S2-T15 started
2026-12-29 M1-S2-T15 done
2026-12-29 M1-S2-T15b started
2026-12-29 M1-S2-T15b done
2026-12-29 M1-S2-T15c started
2026-12-29 M1-S2-T15c done
2026-12-29 M1-S3 prepared
2026-12-29 M1-S3-T01 started
2026-12-29 M1-S3-T01 done
2026-12-29 M1-S3-T02 started
2026-12-29 M1-S3-T02 done
2026-12-29 M1-S3-T03 started
2026-12-29 M1-S3-T03 done
2026-12-29 M1-S3-T04 started
2026-12-29 M1-S3-T04 done
2026-12-29 M1-S3-T05 started
2026-12-29 M1-S3-T05 done
2026-12-29 M1-S3-T06 started
2026-12-29 M1-S3-T06 done
2026-12-29 M1-S3-T07 started
2026-12-29 M1-S3-T07 done
2026-12-29 M1-S3-T08 started
2026-12-29 M1-S3-T08 done
2026-12-29 M1-S3-T09 started
2026-12-29 M1-S3-T09 done
2026-12-29 M1-S3-T10 started
2026-12-29 M1-S3-T10 done
2026-12-29 M1-S3-T11 started
2026-12-29 M1-S3-T11 done
2026-12-29 M1-S3-T11b started
2026-12-29 M1-S3-T11b done
2026-12-29 M1-S3-T12 started
2026-12-29 M1-S3-T12 done
2026-12-29 M1-S3-T12b started
2026-12-29 M1-S3-T12b done
2026-12-29 M1-S3-T13 started
2026-12-29 M1-S3-T13 done
2026-12-29 M1-S3-T14 started
2026-12-29 M1-S3-T14 done
2026-12-29 M1-S3-T15 started
2026-12-29 M1-S3-T15 done
2026-12-29 M1-S3-T15b started
2026-12-29 M1-S3-T15b done
2026-12-29 M1-S4 prepared
2026-12-29 M1-S4-T09 started
2026-12-29 M1-S4-T09 done
2026-12-29 M1-S4-T04 started
2026-12-29 M1-S4-T04 done
2026-12-29 M1-S4-T01 started
2026-12-29 M1-S4-T01 done
2026-12-29 M1-S4-T07 started
2026-12-29 M1-S4-T07 done
2026-12-29 M1-S4-T02 started
2026-12-29 M1-S4-T02 done
2026-12-29 M1-S4-T08 started
2026-12-29 M1-S4-T08 done
2026-12-29 M1-S4-T05 started
2026-12-29 M1-S4-T05 done
2026-12-29 M1-S4-T03 started
2026-12-29 M1-S4-T03 done
2026-12-29 M1-S4-T10 started
2026-12-29 M1-S4-T10 done
2026-12-29 M1-S4-T05b started
2026-12-29 M1-S4-T05b done
2026-12-29 M1-S4-T06 started
2026-12-29 M1-S4-T06 done
2026-12-29 M1-S4-T11 started
2026-12-29 M1-S4-T11 done
2026-12-29 M1-S4-T11b started
2026-12-29 M1-S4-T11b done
2026-12-29 M1-S4-T11c started
2026-12-29 M1-S4-T11c done
2026-12-29 M1-S5 prepared
2026-12-29 M1-S5-T01 started
2026-12-29 M1-S5-T01 done
2026-12-29 M1-S5-T03 started
2026-12-29 M1-S5-T03 done
2026-12-29 M1-S5-T02 started
2026-12-29 M1-S5-T02 done
2026-12-29 M1-S5-T03b started
2026-12-29 M1-S5-T03b done
2026-12-29 M1-S5-T04 started
2026-12-29 M1-S5-T04 done
2026-12-29 M1-S5-T05 started
2026-12-29 M1-S5-T05 done
2026-12-29 M1-S5-T14 started
2026-12-29 M1-S5-T14 done
2026-12-29 M1-S5-T09 started
2026-12-29 M1-S5-T09 done
2026-12-29 M1-S5-T11 started
2026-12-29 M1-S5-T11 done
2026-12-29 M1-S5-T05b started
2026-12-29 M1-S5-T05b done
2026-12-29 M1-S5-T14b started
2026-12-29 M1-S5-T14b done
2026-12-29 M1-S5-T11b started
2026-12-29 M1-S5-T11b done
2026-12-29 M1-S5-T10 started
2026-12-29 M1-S5-T10 done
2026-12-29 M1-S5-T06 started
2026-12-29 M1-S5-T06 done
2026-12-29 M1-S5-T07 started
2026-12-29 M1-S5-T07 done
2026-12-29 M1-S5-T12 started
2026-12-29 M1-S5-T12 done
2026-12-29 M1-S5-T08 started
2026-12-29 M1-S5-T08 done
2026-12-29 M1-S5-T12b started
2026-12-29 M1-S5-T12b done
2026-12-29 M1-S5-T13 started
2026-12-29 M1-S5-T13 done
2026-12-29 M1-S5-T12c started
2026-12-29 M1-S5-T12c done
2026-12-29 M1-S5-T14c started
2026-12-29 M1-S5-T14c done
2026-12-29 M1-S5-T15 started
2026-12-29 M1-S5-T15 done
2026-12-29 M1-S5-T15b started
2026-12-29 M1-S5-T15b done
2026-12-29 M1-S5-T15c started
2026-12-29 M1-S5-T15c done
2026-12-29 M2-S1 prepared
2026-12-29 M2-S1-T01 started
2026-12-29 M2-S1-T01 done
2026-12-29 M2-S1-T02 started
2026-12-29 M2-S1-T02 done
2026-12-29 M2-S1-T03 started
2026-12-29 M2-S1-T03 done
2026-12-29 M2-S1-T04 started
2026-12-29 M2-S1-T04 done
2026-12-29 M2-S1-T05 started
2026-12-29 M2-S1-T05 done
2026-12-29 M2-S1-T06 started
2026-12-29 M2-S1-T06 done
2026-12-29 M2-S1-T07 started
2026-12-29 M2-S1-T07 done
2026-12-29 M2-S1-T08 started
2026-12-29 M2-S1-T08 done
2026-12-29 M2-S1-T09 started
2026-12-29 M2-S1-T09 done
2026-12-29 M2-S1-T10 started
2026-12-29 M2-S1-T10 done
2026-12-29 M2-S1-T10b started
2026-12-29 M2-S1-T10b done
2026-12-29 M2-S1-T12 started
2026-12-29 M2-S1-T12 done
2026-12-29 M2-S1-T11 started
2026-12-29 M2-S1-T11 done
2026-12-29 M2-S1-T13 started
2026-12-29 M2-S1-T13 done
2026-12-29 M2-S1-T14 started
2026-12-29 M2-S1-T14 done
2026-12-29 M2-S1-T15 started
2026-12-29 M2-S1-T15 done
2026-12-29 M2-S2 prepared
2026-12-29 M2-S2-T01 started
2026-12-29 M2-S2-T01 done
2026-12-29 M2-S2-T02 started
2026-12-29 M2-S2-T02 done
2026-12-29 M2-S2-T03 started
2026-12-29 M2-S2-T03 done
2026-12-29 M2-S2-T04 started
2026-12-29 M2-S2-T04 done
2026-12-29 M2-S2-T05 started
2026-12-29 M2-S2-T05 done
2026-12-29 M2-S2-T06 started
2026-12-29 M2-S2-T06 done
2026-12-29 M2-S2-T07 started
2026-12-29 M2-S2-T07 done
2026-12-29 M2-S2-T08 started
2026-12-29 M2-S2-T08 done
2026-12-29 M2-S2-T09 started
2026-12-30 M2-S2-T09 done
2026-12-30 M2-S2-T10 started
2026-12-30 M2-S2-T10 done
2026-12-30 M2-S3 prepared
2026-12-30 M2-S3-T01 started
2026-12-30 M2-S3-T01 done
2026-12-30 M2-S3-T01b started
2026-12-30 M2-S3-T01b done
2026-12-30 M2-S3-T02 started
2026-12-30 M2-S3-T02 done
2026-12-30 M2-S3-T02b started
2026-12-30 M2-S3-T02b done
2026-12-30 M2-S3-T03 started
2026-12-30 M2-S3-T03 done
2026-12-30 M2-S3-T04 started
2026-12-30 M2-S3-T04 done
2026-12-30 M2-S3-T05 started
2026-12-30 M2-S3-T05 done
2026-12-30 M2-S3-T06 started
2026-12-30 M2-S3-T06 done
2026-12-30 M2-S3-T09 started
2026-12-30 M2-S3-T09 done
2026-12-30 M2-S3-T07 started
2026-12-30 M2-S3-T07 done
2026-12-30 M2-S3-T08 started
2026-12-30 M2-S3-T08 done
2026-12-30 M2-S3-T10 started
2026-12-30 M2-S3-T10 done
2026-12-30 M2-S3-T10b started
2026-12-30 M2-S3-T10b done
2026-12-30 M2-S3-T10c started
2026-12-30 M2-S3-T10c done
2026-12-30 M2-S3-T11 started
2026-12-30 M2-S3-T11 done
2026-12-30 M2-S3-T12 started
2026-12-30 M2-S3-T12 done
2026-12-30 M2-S4 prepared
2026-12-30 M2-S4-T01 started
2026-12-30 M2-S4-T01 done
2026-12-30 M2-S4-T02 started
2026-12-30 M2-S4-T02 done
2026-12-30 M2-S4-T04 started
2026-12-30 M2-S4-T04 done
2026-12-30 M2-S4-T03 started
2026-12-30 M2-S4-T03 done
2026-12-30 M2-S4-T05 started
2026-12-30 M2-S4-T05 done
2026-12-30 M2-S4-T06 started
2026-12-30 M2-S4-T06 done
2026-12-30 M2-S4-T07 started
2026-12-30 M2-S4-T07 done
2026-12-30 M2-S4-T08 started
2026-12-30 M2-S4-T08 done
2026-12-30 M2-S4-T09 started
2026-12-30 M2-S4-T09 done
2026-12-30 M2-S4-T09b started
2026-12-30 M2-S4-T09b done
2026-12-30 M2-S4-T10 started
2026-12-30 M2-S4-T10 done
2026-12-30 M2-S4-T11 started
2026-12-30 M2-S4-T11 done
2026-12-30 M2-S4-T12 started
2026-12-30 M2-S4-T12 done
2026-12-30 M2-S5 prepared
2026-12-30 M2-S5-T01 started
2026-12-30 M2-S5-T01 done
2026-12-30 M2-S5-T02 started
2026-12-30 M2-S5-T02 done
2026-12-30 M2-S5-T02b started
2026-12-30 M2-S5-T02b done
2026-12-30 M2-S5-T03 started
2026-12-30 M2-S5-T03 done
2026-12-30 M2-S5-T04 started
2026-12-30 M2-S5-T04 done
2026-12-30 M2-S5-T05 started
2026-12-30 M2-S5-T05 done
2026-12-30 M2-S5-T05b started
2026-12-30 M2-S5-T05b done
2026-12-30 M2-S5-T06 started
2026-12-30 M2-S5-T06 done
2026-12-30 M2-S5-T06b started
2026-12-30 M2-S5-T06b done
2026-12-30 M2-S5-T07 started
2026-12-30 M2-S5-T07 done
2026-12-30 M2-S5-T08 started
2026-12-30 M2-S5-T08 done
2026-12-30 M2-S5-T09 started
2026-12-30 M2-S5-T09 done
2026-12-30 M2-S5-T09b started
2026-12-30 M2-S5-T09b done
2026-12-30 M2-S5-T10 started
2026-12-30 M2-S5-T10 done
2026-12-30 M2-S5-T10b started
2026-12-30 M2-S5-T10b done
2026-12-30 M2-S5-T11 started
2026-12-30 M2-S5-T11 done
2026-12-30 M2-S5-T12 started
2026-12-30 M2-S5-T12 done
2026-12-30 M2-S5-T12b started
2026-12-30 M2-S5-T12b done
2026-12-30 M2-S5-T13 started
2026-12-30 M2-S5-T13 done
2026-12-30 M2-S5-T13b started
2026-12-30 M2-S5-T13b done
2026-12-30 M2-S5-T14 started
2026-12-30 M2-S5-T14 done
2026-12-30 M2-S5-T15 started
2026-12-30 M2-S5-T15 done
2026-12-30 M2-S6 prepared
2026-12-30 M2-S6-T01 started
2026-12-30 M2-S6-T01 done
2026-12-30 M2-S6-T04 started
2026-12-30 M2-S6-T04 done
2026-12-30 M2-S6-T03 started
2026-12-30 M2-S6-T03 done
2026-12-30 M2-S6-T01b started
2026-12-30 M2-S6-T01b done
2026-12-30 M2-S6-T01c started
2026-12-30 M2-S6-T01c done
2026-12-30 M2-S6-T02 started
2026-12-30 M2-S6-T02 done
2026-12-30 M2-S6-T03b started
2026-12-30 M2-S6-T03b done
2026-12-30 M2-S6-T05 started
2026-12-30 M2-S6-T05 done
2026-12-30 M2-S6-T05b started
2026-12-30 M2-S6-T05b done
2026-12-30 M2-S6-T06 started
2026-12-30 M2-S6-T06 done
2026-12-30 M2-S6-T06b started
2026-12-30 M2-S6-T06b done
2026-12-30 M2-S6-T07 started
2026-12-30 M2-S6-T07 done
2026-12-30 M2-S6-T07b started
2026-12-30 M2-S6-T07b done
2026-12-30 M2-S6-T08 started
2026-12-30 M2-S6-T08 done
2026-12-30 M2-S6-T13 started
2026-12-30 M2-S6-T13 done
2026-12-30 M2-S6-T08b started
2026-12-30 M2-S6-T08b done
2026-12-30 M2-S6-T13b started
2026-12-30 M2-S6-T13b done
2026-12-30 M2-S6-T12 started
2026-12-30 M2-S6-T12 done
2026-12-30 M2-S6-T09 started
2026-12-30 M2-S6-T09 done
2026-12-30 M2-S6-T10 started
2026-12-30 M2-S6-T10 done
2026-12-30 M2-S6-T11 started
2026-12-30 M2-S6-T11 done
2026-12-30 M2-S6-T09b started
2026-12-30 M2-S6-T09b done
2026-12-30 M2-S6-T14 started
2026-12-30 M2-S6-T14 done
2026-12-30 M2-S6-T15 started
2026-12-30 M2-S6-T15 done
2026-12-30 M2-S7 prepared
2026-12-30 M2-S7-T01 started
2026-12-30 M2-S7-T01 done
2026-12-30 M2-S7-T07 started
2026-12-30 M2-S7-T07 done
2026-12-30 M2-S7-T01b started
2026-12-30 M2-S7-T01b done
2026-12-30 M2-S7-T01c started
2026-12-30 M2-S7-T01c done
2026-12-30 M2-S7-T02 started
2026-12-30 M2-S7-T02 done
2026-12-30 M2-S7-T14 started
2026-12-30 M2-S7-T14 done
2026-12-30 M2-S7-T02b started
2026-12-30 M2-S7-T02b done
2026-12-30 M2-S7-T02c started
2026-12-30 M2-S7-T02c done
2026-12-30 M2-S7-T03 started
2026-12-30 M2-S7-T03 done
2026-12-30 M2-S7-T04 started
2026-12-30 M2-S7-T04 done
2026-12-30 M2-S7-T06 started
2026-12-30 M2-S7-T06 done
2026-12-30 M2-S7-T15 started
2026-12-30 M2-S7-T15 done
2026-12-30 M2-S7-T05 started
2026-12-30 M2-S7-T05 done
2026-12-30 M2-S7-T06b started
2026-12-30 M2-S7-T06b done
2026-12-30 M2-S7-T09 started
2026-12-30 M2-S7-T09 done
2026-12-30 M2-S7-T08 started
2026-12-30 M2-S7-T08 done
2026-12-30 M2-S7-T07b started
2026-12-30 M2-S7-T07b done
2026-12-30 M2-S7-T10 started
2026-12-30 M2-S7-T10 done
2026-12-30 M2-S7-T11 started
2026-12-30 M2-S7-T11 done
2026-12-30 M2-S7-T12 started
2026-12-30 M2-S7-T12 done
2026-12-30 M2-S7-T13 started
2026-12-30 M2-S7-T13 done
2026-12-30 M2-S7-T15b started
2026-12-30 M2-S7-T15b done
2026-12-30 M2-S8 prepared
2026-12-30 M2-S8-T01b started
2026-12-30 M2-S8-T01b done
2026-12-30 M2-S8-T01 started
2026-12-30 M2-S8-T01 done
2026-12-30 M2-S8-T07 started
2026-12-30 M2-S8-T07 done
2026-12-30 M2-S8-T01c started
2026-12-30 M2-S8-T01c done
2026-12-30 M2-S8-T02 started
2026-12-30 M2-S8-T02 done
2026-12-30 M2-S8-T03 started
2026-12-30 M2-S8-T03 done
2026-12-30 M2-S8-T04 started
2026-12-30 M2-S8-T04 done
2026-12-30 M2-S8-T05 started
2026-12-30 M2-S8-T05 done
2026-12-30 M2-S8-T02b started
2026-12-30 M2-S8-T02b done
2026-12-30 M2-S8-T06 started
2026-12-30 M2-S8-T06 done
2026-12-30 M2-S8-T06b started
2026-12-30 M2-S8-T06b done
2026-12-30 M2-S8-T08 started
2026-12-30 M2-S8-T08 done
2026-12-30 M2-S8-T09 started
2026-12-30 M2-S8-T09 done
2026-12-30 M2-S8-T10 started
2026-12-30 M2-S8-T10 done
2026-12-30 M2-S8-T11 started
2026-12-30 M2-S8-T11 done
2026-12-30 M2-S9-T02c blocked Q-176
2026-12-30 M2-S9-T04 blocked Q-177
2026-12-30 M2-S9-T04b blocked Q-178
2026-12-30 M2-S9-T08b blocked Q-179
2026-12-30 M2-S9-T08c blocked Q-180
2026-12-30 M2-S9-T09 blocked Q-181
2026-12-30 M2-S9-T10 blocked Q-182
2026-12-30 M2-S9-T11 blocked Q-183
2026-12-30 M2-S9 prepared
2026-12-30 M2-S9-T02c open
2026-12-30 M2-S9-T04 open
2026-12-30 M2-S9-T04b open
2026-12-30 M2-S9-T08b open
2026-12-30 M2-S9-T08c open
2026-12-30 M2-S9-T09 open
2026-12-30 M2-S9-T10 open
2026-12-30 M2-S9-T11 open
2026-12-30 M2-S9-T02 started
2026-12-30 M2-S9-T02 done
2026-12-30 M2-S9-T01 started
2026-12-30 M2-S9-T01 done
2026-12-30 M2-S9-T02b started
2026-12-30 M2-S9-T02b done
2026-12-30 M2-S9-T03 started
2026-12-30 M2-S9-T03 done
2026-12-30 M2-S9-T04 started
2026-12-30 M2-S9-T04 done
2026-12-30 M2-S9-T02c started
2026-12-30 M2-S9-T02c done
2026-12-30 M2-S9-T04b started
2026-12-30 M2-S9-T04b done
2026-12-30 M2-S9-T08 started
2026-12-30 M2-S9-T08 done
2026-12-30 M2-S9-T08c started
2026-12-30 M2-S9-T08c done
2026-12-30 M2-S9-T05 started
2026-12-30 M2-S9-T05 done
2026-12-30 M2-S9-T06 started
2026-12-30 M2-S9-T06 done
2026-12-30 M2-S9-T07 started
2026-12-30 M2-S9-T07 done
2026-12-30 M2-S9-T08b started
2026-12-30 M2-S9-T08b done
2026-12-30 M2-S9-T09 started
2026-12-30 M2-S9-T09 done
2026-12-30 M2-S9-T10 started
2026-12-30 M2-S9-T10 done
2026-12-30 M2-S9-T11 started
2026-12-30 M2-S9-T11 done
2026-12-30 M2-S9-T12 started
2026-12-30 M2-S9-T12 done
2026-12-30 M2-S9-T13 started
2026-12-30 M2-S9-T13 done
2026-12-30 M2-S10-T04 blocked Q-185
2026-12-30 M2-S10-T05 blocked Q-186
2026-12-30 M2-S10-T08 blocked Q-187
2026-12-30 M2-S10-T08b blocked Q-188
2026-12-30 M2-S10-T09 blocked Q-190
2026-12-30 M2-S10-T10 blocked Q-192
2026-12-30 M2-S10-T12 blocked Q-195
2026-12-30 M2-S10 prepared
2026-12-30 M2-S10-T04 open
2026-12-30 M2-S10-T05 open
2026-12-30 M2-S10-T08 open
2026-12-30 M2-S10-T08b open
2026-12-30 M2-S10-T09 open
2026-12-30 M2-S10-T10 open
2026-12-30 M2-S10-T12 open
2026-12-30 M2-S10-T08 started
2026-12-30 M2-S10-T08 done
2026-12-30 M2-S10-T01 started
2026-12-30 M2-S10-T01 done
2026-12-30 M2-S10-T02 started
2026-12-30 M2-S10-T02 done
2026-12-30 M2-S10-T04 started
2026-12-30 M2-S10-T04 done
2026-12-30 M2-S10-T05 started
2026-12-30 M2-S10-T05 done
2026-12-30 M2-S10-T03 started
2026-12-30 M2-S10-T03 done
2026-12-30 M2-S10-T06 started
2026-12-30 M2-S10-T06 done
2026-12-30 M2-S10-T06b started
2026-12-30 M2-S10-T06b done
2026-12-30 M2-S10-T07 started
2026-12-30 M2-S10-T07 done
2026-12-30 M2-S10-T08b started
2026-12-30 M2-S10-T08b done
2026-12-30 M2-S10-T09 started
2026-12-30 M2-S10-T09 done
2026-12-30 M2-S10-T10 started
2026-12-30 M2-S10-T10 done
2026-12-30 M2-S10-T09b started
2026-12-30 M2-S10-T09b done
2026-12-30 M2-S10-T11 started
2026-12-30 M2-S10-T11 done
2026-12-30 M2-S10-T12 started
2026-12-30 M2-S10-T12 done
2026-12-30 M2-S10-T12b started
2026-12-30 M2-S10-T12b done
2026-12-31 M2-S11-T01 blocked Q-199
2026-12-31 M2-S11-T11 blocked Q-200
2026-12-31 M2-S11 prepared
2026-12-31 M2-S11-T01 open
2026-12-31 M2-S11-T11 open
2026-12-31 M2-S11-T01 started
2026-12-31 M2-S11-T01 done
2026-12-31 M2-S11-T09 started
2026-12-31 M2-S11-T09 done
2026-12-31 M2-S11-T02 started
2026-12-31 M2-S11-T02 done
2026-12-31 M2-S11-T08 started
2026-12-31 M2-S11-T08 done
2026-12-31 M2-S11-T02b started
2026-12-31 M2-S11-T02b done
2026-12-31 M2-S11-T05 started
2026-12-31 M2-S11-T07 started
2026-12-31 M2-S11-T10 started
2026-12-31 M2-S11-T06 started
2026-12-31 M2-S11-T05 done
2026-12-31 M2-S11-T06 done
2026-12-31 M2-S11-T07 done
2026-12-31 M2-S11-T10 done
2026-12-31 M2-S11-T04 started
2026-12-31 M2-S11-T03 started
2026-12-31 M2-S11-T04 done
2026-12-31 M2-S11-T11 started
2026-12-31 M2-S11-T11 done
2026-12-31 M2-S11-T03 done
2026-12-31 M3-S1 prepared
2026-12-31 M3-S2 prepared
2026-12-31 M3-S3 prepared
2026-12-31 M3-S4 prepared
2026-12-31 M3-S5 prepared
2026-12-31 M3-S6 prepared
2026-12-31 M3-S7 prepared
2026-12-31 M3-S8 prepared
2026-12-31 M3-S9 prepared
2026-12-31 M3-S10 prepared
2026-12-31 M3-S11 prepared
2026-12-31 M3-S12 prepared
2026-12-31 M3-S13 prepared
2026-12-31 M3-S14 prepared
2026-12-31 M3-S15 prepared
2026-12-31 M3-S16 prepared
2026-12-31 M3-S1-T01 started
2026-12-31 M3-S1-T01 done
2026-12-31 M3-S6-T01 started
2026-12-31 M3-S6-T01 done
2026-12-31 M3-S10-T09 done
2026-12-31 M3-S1-T02 done
2026-12-31 M3-S3-T02 done
2026-12-31 M3-S1-T03 started
2026-12-31 M3-S1-T03 done
2026-12-31 M3-S13-T01 started
2026-12-31 M3-S13-T01 done
2026-12-31 M3-S1-T04 started
2026-12-31 M3-S1-T04 done
2026-12-31 M3-S1-T05 started
2026-12-31 M3-S1-T05 done
2026-12-31 M3-S13-T02 started
2026-12-31 M3-S13-T02 done
2026-12-31 M3-S1-T08 started
2026-12-31 M3-S1-T08 done
2026-12-31 M3-S1-T06 started
2026-12-31 M3-S1-T06 done
2026-12-31 M3-S1-T08b done
2026-12-31 M3-S1-T09 done
2026-12-31 M3-S1-T07 started
2026-12-31 M3-S1-T07 done
2026-12-31 M3-S1-T08d started
2026-12-31 M3-S1-T08d done
2026-12-31 M3-S1-T08c started
2026-12-31 M3-S1-T08c done
2026-12-31 M3-S9-T01 done
2026-12-31 M3-S2-T01 started
2026-12-31 M3-S2-T01 done
2026-12-31 M3-S1-T10 started
2026-12-31 M3-S1-T10 done
2026-12-31 M3-S1-T10b done
2026-12-31 M3-S1-T10c started
2026-12-31 M3-S1-T10c done
2026-12-31 M3-S1-T11 started
2026-12-31 M3-S1-T11 done
