# Ideas for later

Ideas we want to build after the current plan. Each one should stay cheap on the free AI limits.

## Sharper "Important" emails (no AI cost)

Today the AI marks an email as Important from its sender, subject and preview. Two rule-based upgrades would make that sharper without any extra AI calls:

1. **VIP list in Settings.** He adds the people who matter most (family, co-founders, key clients, investors). An email from anyone on the list is always Important and always gets a draft first. Decided by rules, so it costs no AI.
2. **Use his own email history.** People he has emailed in the last few weeks count as important senders. Gmail can tell us this (his recent Sent mail), also decided by rules. This catches the people he actually talks to, even if they were never added to the VIP list.

How it would fit: `inbox-scan` already sorts by priority before drafting. Both rules would set `priority = 1` before the AI step, and the AI's verdict could only raise priority, not lower it, for these senders.
