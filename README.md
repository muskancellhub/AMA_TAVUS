# AMA Demo — Tavus (Olivia)

Real-time video conversation with Tavus's stock replica **Olivia**, scripted as a
telecom customer service agent.

## Setup

```bash
npm install
cp .env.example .env
# edit .env and paste your TAVUS_API_KEY
npm start
```

Open <http://localhost:3000>, allow mic + camera, and click **Start conversation**.

## Demo script

1. "Can you please resume Emma's line?"
2. Olivia asks which Emma — say **Thompson**.
3. Confirm **yes** to resume → ticket **#853234**.
4. "Activate my iPhone 14" → give any 15-digit IMEI.
5. Ask for the **Business Unlimited $50** plan.
6. Say **yes** to keep area code 314.
7. "What's the status of my last activation?" → **314-234-2900**.
8. "No, thanks" to end.

## Notes

- The system prompt (account data, ticket, phone number) lives in
  `CONVERSATIONAL_CONTEXT` inside [server.js](server.js).
- Olivia's replica ID and an optional persona ID are configurable via `.env`.
- Uses the Tavus `/v2/conversations` API + the Daily.co JS SDK for the live call.
