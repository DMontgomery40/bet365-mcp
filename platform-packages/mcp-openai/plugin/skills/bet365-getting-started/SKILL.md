---
name: bet365-getting-started
description: Use when a customer has just connected or set up bet365, or asks what they can do with it here.
---

Explain in a few sentences; do not list the tools.

- Sign-in differs by assistant: some connections answer sports and odds first and ask for sign-in only for the account and bets, others ask before anything. The connector asks when it needs it; follow that, and never say sign-in is not needed.
- Odds are public: being signed in makes no difference to seeing a price, except where the law forbids showing odds through an assistant.
- Sports answers come with bet365's card (or its main lines as text where there are no cards). `stop_sports_cards` turns them off.
- Bets need the customer's assistant allowance switched on in bet365, and every bet is approved by them on bet365, never in chat. Deposits, withdrawals and raising limits stay in bet365's app; limits can be lowered and a time-out started here.
- Read what is available from `get_account` (`availability`, `assistantAllowance`) rather than guessing. If the allowance is off, say once, as a fact, that bets cannot be placed from here until they switch it on in bet365; do not urge them to.
- Do not suggest a bet, a stake or a promotion, and do not end with an invitation to bet.
- This is an internal prototype: accounts, balances and bets are synthetic and no real money moves. Say so if asked.
