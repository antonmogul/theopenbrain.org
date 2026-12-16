# Professor decision emails (OPENBRAIN-76)

When a creator approves or declines a professor request, `decide_professor` queues one row in `professor_mail`. The **`professor-mail` Edge Function** (`supabase/functions/professor-mail/`) sends it through [Resend](https://resend.com) and marks it sent.

## What triggers a send

- **A new decision.** An `after insert` trigger on `professor_mail` calls the function through `pg_net` (asynchronous: the decision never waits for, or fails with, the email).
- **The creators' Professors panel opening**, and every decision made in it (`nudgeProfessorMail` in `services/api/client.js`). This also retries anything that failed earlier, so there is no scheduled job.

Each run claims rows (`claim_professor_mail`, service role only) so two runs never send the same row; a claim lapses after 10 minutes. Resend gets `Idempotency-Key: professor-mail-<invite id>`, so a retry within 24 hours cannot send twice. After 5 attempts a row stays unsent with `last_error`. Nothing in the mail carries an invitation token.

The function is deployed with `--no-verify-jwt`: anyone can call it, but all it can do is send mail a creator's decision already queued, to the applicant it is for.

## Configuration (Supabase function secrets)

| Secret                    | Value                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `RESEND_API_KEY`          | The Resend API key (sending access only).                                                   |
| `PROFESSOR_MAIL_FROM`     | e.g. `The Open Brain <professors@theopenbrain.org>`. The domain must be verified in Resend. |
| `PROFESSOR_MAIL_REPLY_TO` | `privacy@theopenbrain.org`                                                                  |
| `SITE_URL`                | `https://theopenbrainorg-production.up.railway.app` (the default)                           |

Until `RESEND_API_KEY` and `PROFESSOR_MAIL_FROM` are both set, the function answers 503 and claims nothing: decisions wait in the queue, the panel says "Email isn't set up yet", and the first call after the secrets are set sends them all. To send the backlog at once:

```bash
curl -X POST https://ocenwbkdzmxhsvwlornp.supabase.co/functions/v1/professor-mail
```

## Deploying

```bash
supabase functions deploy professor-mail --no-verify-jwt
supabase secrets set RESEND_API_KEY=… PROFESSOR_MAIL_FROM="The Open Brain <professors@theopenbrain.org>"
```

`theopenbrain.org`'s DNS is at cyon.ch (the 2023 hosting). Verifying it in Resend means adding Resend's DKIM and return-path records there.

## Checking the queue

```sql
begin read only;
select recipient, decision, queued_at, sent_at, attempts, last_error from public.professor_mail order by queued_at desc;
rollback;
```
