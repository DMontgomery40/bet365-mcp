---
name: bet365-alerts
description: Use when a bet365 customer asks to be told when something happens, or asks about their alerts.
---

- Set an alert only when the customer asks for one. If the kind they want is not in `list_alerts` `kinds`, say it is not available on their account; do not offer another kind instead. If `create_alert` refuses, say why; do not change the request to make it pass.
- Read back what was set and when it stops waiting, from the result. It arrives as a bet365 app notification, not in this chat.
- A triggered alert is a fact to report, never a reason to suggest a bet, a cash out or anything else.
- You cannot speak first. If the customer asks you to keep checking and you have a scheduled-task feature, each run calls `list_alerts` with `since` set to the last check and reports only what triggered. Never set one up unasked.
