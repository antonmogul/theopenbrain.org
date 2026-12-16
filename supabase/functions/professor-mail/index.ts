// Sends queued professor decision emails through Resend (OPENBRAIN-76).
// Called with an empty POST by the professor_mail insert trigger (pg_net) and
// by the creators' Professors panel. Anyone may call it: it only sends mail
// that a creator's decision already queued, to the applicant it belongs to.
// Deployed with --no-verify-jwt for that reason (see docs/professor-mail.md).
//
// Secrets: RESEND_API_KEY, PROFESSOR_MAIL_FROM, optional PROFESSOR_MAIL_REPLY_TO
// and SITE_URL. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided.
import { drain, type Message, type Queued } from "./mail.ts";

const env = (name: string) => Deno.env.get(name) ?? "";
const SITE_URL =
  env("SITE_URL") || "https://theopenbrainorg-production.up.railway.app";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "content-type, authorization, apikey, x-client-info",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function send(message: Message, idempotencyKey: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(message),
  });
  if (!res.ok)
    throw new Error(
      `Resend ${res.status}: ${(await res.text()).slice(0, 300)}`
    );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  // Without a key or sender, leave the queue untouched: nothing is claimed,
  // so every queued decision is sent on the first call after they are set.
  if (!env("RESEND_API_KEY") || !env("PROFESSOR_MAIL_FROM"))
    return reply(503, { error: "Email is not configured yet", sent: 0 });
  try {
    const result = await drain(
      {
        claim: (batch) => rpc<Queued[]>("claim_professor_mail", { batch }),
        finish: (invitation, failure) =>
          rpc<null>("finish_professor_mail", { invitation, failure }).then(
            () => undefined
          ),
        send,
      },
      {
        from: env("PROFESSOR_MAIL_FROM"),
        replyTo: env("PROFESSOR_MAIL_REPLY_TO") || undefined,
        siteUrl: SITE_URL,
      }
    );
    return reply(200, result);
  } catch (error) {
    console.error("professor-mail", error);
    return reply(500, { error: "Delivery run failed" });
  }
});
