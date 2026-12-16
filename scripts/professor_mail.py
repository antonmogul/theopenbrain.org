"""One bounded delivery pass. Requires psycopg 3 and server-only configuration.

Use a dedicated DB connection with access to professor_mail. No .env loading.
Each message commits independently. Delivery is at least once if a process
stops between SMTP acceptance and commit. No invitation tokens enter mail.
"""

import os
import smtplib
import ssl
from email.message import EmailMessage


def deliver_one(db, smtp, config):
    with db.transaction():
        row = db.execute("""
            select invite_id, recipient, decision from public.professor_mail
            where sent_at is null order by invite_id limit 1 for update skip locked
        """).fetchone()
        if not row:
            return False
        invitation, address, decision = row
        message = EmailMessage()
        message["From"] = config["SMTP_FROM"]
        message["To"] = address
        message["Subject"] = config["PROFESSOR_SUBJECT"]
        message.set_content(config["PROFESSOR_" + decision.upper()])
        smtp.send_message(message, to_addrs=[address])
        db.execute("""
            update public.professor_mail set sent_at=now() where invite_id=%s
        """, (invitation,))
        return True


if __name__ == "__main__":
    import psycopg

    env = os.environ
    with psycopg.connect(env["PROFESSOR_MAIL_DSN"], autocommit=True) as connection:
        with smtplib.SMTP_SSL(env["SMTP_HOST"], timeout=15,
                              context=ssl.create_default_context()) as server:
            server.login(env["SMTP_USER"], env["SMTP_PASSWORD"])
            for _ in range(50):
                if not deliver_one(connection, server, env):
                    break
