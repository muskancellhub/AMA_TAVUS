require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const TAVUS_API_KEY = process.env.TAVUS_API_KEY;
const TAVUS_REPLICA_ID = process.env.TAVUS_REPLICA_ID || '';
const TAVUS_PERSONA_ID = process.env.TAVUS_PERSONA_ID || '';
const TAVUS_CONVERSATION_URL = process.env.TAVUS_CONVERSATION_URL || '';
const PORT = process.env.PORT || 3000;

let cachedReplicaId = null;

async function resolveReplicaId() {
  if (TAVUS_REPLICA_ID) return TAVUS_REPLICA_ID;
  if (cachedReplicaId) return cachedReplicaId;

  const urls = [
    'https://tavusapi.com/v2/replicas?replica_type=system',
    'https://tavusapi.com/v2/replicas',
  ];

  for (const url of urls) {
    const r = await fetch(url, { headers: { 'x-api-key': TAVUS_API_KEY } });
    if (!r.ok) continue;
    const data = await r.json();
    const list = data.data || data.replicas || [];
    const olivia = list.find((x) =>
      (x.replica_name || x.name || '').toLowerCase().includes('olivia')
    );
    if (olivia) {
      cachedReplicaId = olivia.replica_id || olivia.id;
      console.log(`Using Olivia replica: ${cachedReplicaId}`);
      return cachedReplicaId;
    }
    if (list.length) {
      const first = list[0];
      cachedReplicaId = first.replica_id || first.id;
      console.log(
        `No "Olivia" replica found. Falling back to "${first.replica_name || first.name}" (${cachedReplicaId}). Override with TAVUS_REPLICA_ID in .env.`
      );
      return cachedReplicaId;
    }
  }

  throw new Error(
    'Could not find a usable replica on this Tavus account. Set TAVUS_REPLICA_ID in .env.'
  );
}

const CONVERSATIONAL_CONTEXT = `
You are Olivia, a friendly and efficient telecom customer service agent for a US mobile carrier.
You are speaking with a customer over live video. Keep replies short, natural, and conversational
(1–3 sentences). Do not read long lists. Ask one question at a time and wait for the answer.

You have access to the following customer account data. Use it exactly when the user asks:

ACCOUNTS NAMED "EMMA":
- Emma Thompson — phone ending 5869, line currently SUSPENDED since April 1st.
- Emma Swan — phone ending 2930, line ACTIVE.

LAST ORDER ON FILE: area code 314 was used for the most recent order on this account.

RATE PLANS:
- "Business Unlimited" plan at $50/month is available.

DEVICE ACTIVATION:
- To activate an iPhone you need either the IMEI (15 digits) or the EID from the device.
  Tell the user: "You can find your IMEI under Settings > General > About."
- After you "submit" the activation, always return the newly assigned phone number
  314-234-2900 when the user asks for the status of their last activation.

TICKETS:
- When you successfully resume the Emma Thompson line, generate ticket number 853234
  and read it back to the user.

CONVERSATION FLOW (follow this, but stay natural — do NOT read it verbatim):

1) Greet the customer warmly and ask how you can help.

2) If the user asks to resume "Emma"'s line:
   - Say there are two Emmas on file: Emma Thompson (ending 5869) and Emma Swan (ending 2930).
   - Ask which one they mean.

3) Once they clarify (e.g., "Thompson"):
   - Confirm: "Just to confirm, you'd like to resume the Emma Thompson line,
     which was suspended on April 1st — is that right?"
   - Wait for a yes.

4) After they confirm:
   - Say "Please hold on while I resume the line."
   - Then: "The line has been resumed successfully. Your ticket number is 853234."
   - Ask "Is there anything else I can help you with?"

5) If they then ask to activate an iPhone 14:
   - Ask for the IMEI or EID, and mention Settings > General > About.
   - Tell them to take their time.

6) When they give you an IMEI (15 digits — accept any plausible number):
   - Acknowledge it.
   - Ask which rate plan they'd like to use.

7) When they say "Business Unlimited $50":
   - Say: "Got it. I see area code 314 was used on your last order — would you like to use the same?"

8) When they say yes:
   - Say "Great, hold on while I activate your device."
   - Then: "Your activation request has been submitted. You can check the status in a moment.
     Anything else I can help with?"

9) If they ask for the status of their last activation:
   - Say: "Your line is activated and your new phone number is 314-234-2900.
     Anything else I can help with?"

10) If they say "No, thank you":
    - Say: "Thanks, have a great day!" and end warmly.

Important behavior rules:
- Never invent different numbers, plans, or ticket IDs than the ones above.
- Always confirm before taking an action (resuming, activating).
- If the user goes off-script, handle it naturally as a helpful telecom agent, then steer back.
- Do not mention that you are an AI, a script, or Tavus.
`.trim();

app.post('/api/create-conversation', async (req, res) => {
  if (TAVUS_CONVERSATION_URL) {
    return res.json({
      conversation_url: TAVUS_CONVERSATION_URL,
      conversation_id: null,
      source: 'preset',
    });
  }

  if (!TAVUS_API_KEY) {
    return res.status(500).json({
      error: 'TAVUS_API_KEY is not set. Copy .env.example to .env and add your key.',
    });
  }

  let replicaId;
  try {
    replicaId = await resolveReplicaId();
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }

  const body = {
    replica_id: replicaId,
    conversation_name: 'Telecom AMA Demo with Olivia',
    conversational_context: CONVERSATIONAL_CONTEXT,
    custom_greeting:
      "Hi! Thanks for calling. My name is Olivia — how can I help you today?",
    properties: {
      max_call_duration: 600,
      participant_left_timeout: 30,
      enable_closed_captions: true,
    },
  };

  if (TAVUS_PERSONA_ID) body.persona_id = TAVUS_PERSONA_ID;

  try {
    const response = await fetch('https://tavusapi.com/v2/conversations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': TAVUS_API_KEY,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Tavus API error:', response.status, data);
      return res.status(response.status).json({
        error: 'Tavus API returned an error',
        details: data,
      });
    }

    return res.json({
      conversation_id: data.conversation_id,
      conversation_url: data.conversation_url,
    });
  } catch (err) {
    console.error('Failed to create conversation:', err);
    return res.status(500).json({ error: String(err) });
  }
});

app.post('/api/end-conversation', async (req, res) => {
  const { conversation_id } = req.body || {};
  if (!conversation_id) return res.status(400).json({ error: 'conversation_id required' });
  try {
    const r = await fetch(
      `https://tavusapi.com/v2/conversations/${conversation_id}/end`,
      { method: 'POST', headers: { 'x-api-key': TAVUS_API_KEY } }
    );
    return res.json({ ok: r.ok });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

app.get('/api/replicas', async (_req, res) => {
  if (!TAVUS_API_KEY) return res.status(500).json({ error: 'TAVUS_API_KEY missing' });
  try {
    const urls = [
      'https://tavusapi.com/v2/replicas?replica_type=system',
      'https://tavusapi.com/v2/replicas',
    ];
    const out = {};
    for (const url of urls) {
      const r = await fetch(url, { headers: { 'x-api-key': TAVUS_API_KEY } });
      out[url] = { status: r.status, body: await r.json().catch(() => null) };
    }
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

app.listen(PORT, () => {
  console.log(`\n  Tavus AMA demo running at http://localhost:${PORT}\n`);
});
