# Logs Index

Logs live at `docs/logs/{year}/{month}-{day}.md` — one file per day, **flat by
date, never by roadmap or feature**. Logs are not a per-work-item archive;
plans and roadmaps carry work-item progress, logs carry the process
increments around it (see `00-log-writing-guide.md`).

Start each new day by creating the dated file if it does not already exist.

Example:

- `docs/logs/2026/05-21.md`

Multiple roadmaps do not get their own log directories. If several lines work
on the same day, they share the same daily file and each writes its own
`### YYYY-MM-DD` section with a line prefix naming the line, e.g.
`- [coverage-80] ...` / `- [agent-service] ...`.
