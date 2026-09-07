# Outage & resume — vendor build

The protocol is the admin one ([docs/agents/07-RESUME.md](../agents/07-RESUME.md)): kill orphan servers on 3200–3205 and 3103; checkpoint-commit every worktree (`[<Name>] WIP checkpoint by supervisor …`); update the table below; resume by SendMessage to the original agent, else spawn a replacement with the inheriting preamble; announce on `05-LOG.md`. Agents commit WIP every 20–30 minutes and keep their board row precise.

## Current state (supervisor maintains)

| Agent  | Branch head | Committed so far | Next step |
| ------ | ----------- | ---------------- | --------- |
| Obi    | —           | —                | wave 1    |
| Amara  | —           | —                | wave 1    |
| Tobi   | —           | —                | wave 2    |
| Nkem   | —           | —                | wave 2    |
| Femi   | —           | —                | wave 3    |
| Zara   | —           | —                | wave 3    |
| Adaeze | —           | —                | wave 3    |
