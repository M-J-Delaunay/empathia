// Opens the door to a voice call, one private room per conversation.
// A pass is given only to a signed-in member who belongs to that conversation.
const { AccessToken } = require('livekit-server-sdk');

// Same public values as in the pages. They give no special rights.
const SUPABASE_URL = 'https://drfmruojofxkjlqkyizk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_-yuAzbx3YeOpBKK1X-LYdg_s14uMHzS';

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !livekitUrl) return reply(503, { error: 'not_configured' });

  // 1. Who is asking?
  const authorization = event.headers.authorization || event.headers.Authorization || '';
  if (!/^Bearer \S+$/.test(authorization)) return reply(401, { error: 'not_signed_in' });

  let conversationId;
  try {
    conversationId = String(JSON.parse(event.body).conversationId);
  } catch (e) {
    return reply(400, { error: 'bad_request' });
  }
  if (!/^[A-Za-z0-9-]{1,64}$/.test(conversationId)) return reply(400, { error: 'bad_request' });

  try {
    const headers = { apikey: SUPABASE_KEY, Authorization: authorization };

    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers });
    if (userRes.status >= 500) return reply(502, { error: 'check_failed' });
    const user = userRes.ok ? await userRes.json() : null;
    if (!user || !user.id) return reply(401, { error: 'not_signed_in' });

    // 2. Does this conversation belong to them?
    const convRes = await fetch(
      `${SUPABASE_URL}/rest/v1/conversations?id=eq.${conversationId}&select=id,user1_id,user2_id`,
      { headers }
    );
    if (convRes.status >= 500) return reply(502, { error: 'check_failed' });
    const rows = convRes.ok ? await convRes.json() : [];
    const conv = rows[0];
    if (!conv || (conv.user1_id !== user.id && conv.user2_id !== user.id)) {
      return reply(403, { error: 'not_in_conversation' });
    }

    // 3. A short-lived pass, for this conversation's room only.
    const at = new AccessToken(apiKey, apiSecret, { identity: user.id, ttl: '10m' });
    at.addGrant({
      roomJoin: true,
      room: 'conversation-' + conv.id,
      canPublish: true,
      canSubscribe: true,
    });

    return reply(200, { token: await at.toJwt(), url: livekitUrl });
  } catch (e) {
    console.log('Voice token error:', e.message);
    return reply(502, { error: 'check_failed' });
  }
};
