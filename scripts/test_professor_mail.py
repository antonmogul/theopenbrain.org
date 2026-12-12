import unittest
from unittest.mock import MagicMock

from professor_mail import deliver_one


class DeliveryTest(unittest.TestCase):
    config = dict(SMTP_FROM="test@example.test", PROFESSOR_SUBJECT="Fixture",
                  PROFESSOR_APPROVED="yes", PROFESSOR_DECLINED="no")

    def test_outcomes(self):
        for decision, body in [("approved", "yes"), ("declined", "no")]:
            db, smtp = MagicMock(), MagicMock()
            db.execute.return_value.fetchone.return_value = (1, "a@example.test", decision)
            self.assertTrue(deliver_one(db, smtp, self.config))
            message = smtp.send_message.call_args.args[0]
            self.assertEqual(message.get_content().strip(), body)
            self.assertEqual(message["To"], "a@example.test")
            self.assertEqual(db.execute.call_args.args[1], (1,))

    def test_failure_leaves_message_pending(self):
        db, smtp = MagicMock(), MagicMock()
        db.execute.return_value.fetchone.return_value = (2, "b@example.test", "approved")
        smtp.send_message.side_effect = OSError()
        with self.assertRaises(OSError):
            deliver_one(db, smtp, self.config)
        db.execute.assert_called_once()
