/**
 * Supabase Auth "Send SMS Hook" — called by GoTrue every time it needs to send
 * an OTP. We route to Termii in production, or log the OTP to console when
 * TERMII_API_KEY is not set (dev fallback).
 *
 * Docs: https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
 *
 * Configuration:
 *   1. Deploy:            supabase functions deploy send-sms --no-verify-jwt
 *   2. Enable hook:       Dashboard → Authentication → Hooks → Send SMS →
 *                         URL = https://<project>.supabase.co/functions/v1/send-sms
 *                         Secret = <generate one and set as SEND_SMS_HOOK_SECRET>
 *   3. Set secrets:       supabase secrets set --env-file .env.production
 *      Required:          SEND_SMS_HOOK_SECRET (base64 of the secret set in Dashboard)
 *      Optional:          TERMII_API_KEY, TERMII_SENDER_ID
 */

import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0';

interface SendSmsPayload {
  user: {
    id: string;
    phone: string;
  };
  sms: {
    otp: string;
    /** GoTrue accepts `channel: "whatsapp"` on signInWithOtp even when the
     *  provider is a hook rather than Twilio — verified against the live
     *  project. Whether it passes the choice through to us is what this field
     *  is here to find out; it may be absent, in which case a hook cannot tell
     *  a WhatsApp request from an SMS one and WhatsApp needs Twilio. */
    channel?: string;
  };
}

const TERMII_ENDPOINT = 'https://api.ng.termii.com/api/sms/send';

/**
 * The wording of the sign-in SMS is an admin setting, `auth.otp_sms_template`
 * (admin-control P7): every person who signs in reads it, and the expiry it
 * states is Supabase Auth configuration rather than anything in this file.
 * `{code}` is the only substitution.
 *
 * The literal below is the same text as the seeded row, and is used only when
 * the row cannot be read at all — no service key, no network, a bad response.
 * An OTP must never fail to send because a settings read did.
 */
const OTP_TEMPLATE_FALLBACK =
  'Ndeewo! Your Errand code is {code}. It expires in 5 minutes. Do not share this code with anyone.';

async function otpMessage(otp: string): Promise<string> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  let template = OTP_TEMPLATE_FALLBACK;
  if (url && key) {
    try {
      const res = await fetch(
        `${url}/rest/v1/admin_settings?key=eq.auth.otp_sms_template&select=value`,
        { headers: { apikey: key, authorization: `Bearer ${key}` } },
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ value?: unknown }>;
        const value = rows?.[0]?.value;
        if (typeof value === 'string' && value.trim() !== '') template = value;
        else console.warn('[send-sms] auth.otp_sms_template is empty — using the built-in wording');
      } else {
        console.warn(`[send-sms] settings read ${res.status} — using the built-in wording`);
      }
    } catch (err) {
      console.warn(`[send-sms] settings unreadable (${err}) — using the built-in wording`);
    }
  }
  return template.replaceAll('{code}', otp);
}

async function sendViaTermii(phone: string, message: string): Promise<Response> {
  const apiKey = Deno.env.get('TERMII_API_KEY');
  const senderId = Deno.env.get('TERMII_SENDER_ID') ?? 'Errand';
  if (!apiKey) throw new Error('TERMII_API_KEY missing');

  const body = {
    to: phone,
    from: senderId,
    sms: message,
    type: 'plain',
    channel: 'generic',
    api_key: apiKey,
  };

  const res = await fetch(TERMII_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Termii ${res.status}: ${errBody}`);
  }
  return res;
}

Deno.serve(async (req) => {
  try {
    const raw = await req.text();
    const headers = Object.fromEntries(req.headers);
    const secret = Deno.env.get('SEND_SMS_HOOK_SECRET');

    // Verify the Standard Webhooks signature — refuse if secret configured and invalid.
    // A bad signature is a 401, not a 500: GoTrue surfaces the hook's status code
    // and nothing else, so this is the one bit of diagnosis a caller ever sees.
    // "Hook returned 401" means the secret here does not match the dashboard's;
    // "502" means we reached the provider and it said no.
    if (secret) {
      // Tolerate the two ways a hand-pasted secret goes wrong — surrounding
      // quotes and stray whitespace — before stripping the dashboard prefix.
      // Base64 never contains whitespace, so removing ALL of it (including a
      // non-breaking space, which \s matches) can never corrupt a valid secret
      // — and it undoes the one thing a dashboard reliably does to a long
      // value, which is wrap it and let the copy pick up the break as a space.
      const base64 = secret
        .replace(/^["']|["']$/g, '')
        .replace('v1,whsec_', '')
        .replace('whsec_', '')
        .replace(/\s+/g, '');
      try {
        // The constructor base64-decodes the secret. A mis-pasted value fails
        // HERE, before any signature is examined, and must still be a 401 so
        // the log says which of the two it was. Length and prefix only — the
        // value itself never reaches a log.
        const wh = new Webhook(base64);
        wh.verify(raw, headers);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        // Which characters in the stored secret are not base64? Reporting the
        // *illegal* characters and the length says exactly how a paste went
        // wrong (an ellipsis from a truncated display, a stray quote, a URL-safe
        // dash) without ever revealing the legal ones.
        const illegal = [...new Set(base64.replace(/[A-Za-z0-9+/=]/g, ''))];
        console.warn(
          `[send-sms] rejected: ${reason} — stored secret ${secret.length} chars, illegal ${JSON.stringify(illegal)}`,
        );
        return new Response(
          JSON.stringify({
            error: 'bad_signature',
            reason,
            secretLength: secret.length,
            illegalChars: illegal,
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
    } else {
      console.warn(
        '[send-sms] SEND_SMS_HOOK_SECRET missing — signature verification disabled. ' +
          'Set this in production or anyone can spam this endpoint.',
      );
    }

    const payload = JSON.parse(raw) as SendSmsPayload;
    const { phone } = payload.user;
    const { otp } = payload.sms;

    // The SHAPE GoTrue sends, never the values — key names only, because the
    // OTP must never reach a log. This is how to answer "does GoTrue forward
    // the whatsapp channel to a hook?", which decides whether WhatsApp OTP is
    // a small change here or needs Twilio. Read it in Edge Function logs; an
    // in-function read-back cannot work, because each invocation is its own
    // isolate and shares no globals with the next.
    const shape = {
      top: Object.keys(payload ?? {}),
      sms: Object.keys((payload as Record<string, unknown>).sms ?? {}),
      channel: payload.sms?.channel ?? null,
    };
    console.log(`[send-sms] payload shape ${JSON.stringify(shape)}`);

    // One message, rendered from `auth.otp_sms_template`, whichever way it goes
    // out: the dev log is then a true read-back of the wording ops set.
    const message = await otpMessage(otp);

    if (Deno.env.get('TERMII_API_KEY')) {
      await sendViaTermii(phone, message);
      console.log(`[send-sms] Sent OTP to ${phone.slice(0, 6)}*** via Termii`);
    } else {
      // Dev fallback — OTP visible in Supabase Edge Function logs
      console.log(
        `[send-sms] TERMII_API_KEY not set. DEV message for ${phone}: ${message}\n` +
          `           To send real SMS, set TERMII_API_KEY via ` +
          `\`supabase secrets set TERMII_API_KEY=<value>\`.`,
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[send-sms] failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    // sendViaTermii throws `Termii <status>: <body>` — the provider answered and
    // said no (unapproved sender, no credit, bad number). That is a 502 carrying
    // Termii's own reason, not a 500 in our code.
    const provider = message.startsWith('Termii ');
    return new Response(
      JSON.stringify({ error: { message, source: provider ? 'termii' : 'function' } }),
      {
        status: provider ? 502 : 500,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }
});
