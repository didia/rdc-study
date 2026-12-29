# Playbooks

Written for any assistant (Claude, ChatGPT, Codex). They are also offered as prompts by the MCP server
(`lib/ai/server.ts`): line 1 is the title, line 3 the description, the rest is the instruction. In French, because the
answers go to the staff.

| Playbook | When |
| --- | --- |
| `matin` | Every morning |
| `nouvelle-demande` | A request arrives |
| `relances` | Twice a week |
| `revue-semaine` | Monday |
| `veille-bourses` | Weekly, in a session of its own, from this repository |
| `revue-guides` | Weekly, one page, in a session of its own, from this repository |
| `backlog` | When `ready-agent` issues are waiting, one at a time, from this repository |
| `incident` | Something is broken |
