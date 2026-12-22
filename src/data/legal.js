// The Terms of Use and Privacy Policy (OPENBRAIN-75). LEGAL_VERSION is the
// policy version sign-up records with each consent: it must equal the default
// of signup_settings.policy_version as set by the latest migration that sets it
// (20261222100000_age_gate_14_policy_2026_12_22.sql)
// (legal.test.js holds them together). A change to either text is a new
// version: a new date here, a new value in signup_settings, and a migration.

export const LEGAL_VERSION = "2026-12-22";

// Who runs the book and who answers privacy questions. Québec's Law 25 asks
// for the title and contact of the person in charge of personal information.
// "The Open Brain" is not a legal entity. Anton decided (22 Dec 2026) to ship
// with the controller marked "to be confirmed" and let McGill's privacy office
// (via Stuart Trenholm) name it; replace CONTROLLER_NOTE when they do.
export const OPERATOR = "The Open Brain";
export const CONTROLLER_NOTE =
  "The organisation responsible for your personal information (the data controller) is being confirmed with McGill University's privacy office, and we will name it here when it is.";
// Mailbox kept as decided on 22 Dec 2026. The domain sits with Jonas's
// upstream hosting, so delivery to us still has to be confirmed there.
export const PRIVACY_CONTACT = "privacy@theopenbrain.org";

const mail = `<a href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a>`;

export const LEGAL_DOCS = {
  terms: {
    title: "Terms of Use",
    sections: [
      {
        heading: "About these terms",
        body: [
          `${OPERATOR} is an open-access neuroscience textbook, developed with collaborators at the Montreal Neurological Institute (McGill University). These terms apply when you read the book or create an account. By creating an account you agree to them and to our <a href="/privacy">Privacy Policy</a>.`,
        ],
      },
      {
        heading: "Reading the book",
        body: [
          "You can read every published chapter without an account. The book is for learning and teaching. It is not medical advice, and it is no substitute for a doctor or other qualified professional.",
          "We work to keep the science accurate, but chapters can contain errors and are revised over time. The book is provided as it is, without guarantees.",
        ],
      },
      {
        heading: "Your account",
        body: [
          "Give your real name and an email address you can use. Keep your password to yourself; you are responsible for what happens under your account. Tell us if you think someone else has used it.",
          "Accounts are for people old enough to agree to these terms where they live. If sign-up asks you to confirm a minimum age, only tick it if it is true.",
        ],
      },
      {
        heading: "What you add",
        body: [
          "Your highlights, notes, quiz answers and messages to the study partner stay yours. You let us store and process them to run the book for you. A highlight is private unless you turn on “Share with readers”, which counts it, without your name, among the book’s popular passages.",
          "Don’t use the book to post anything unlawful, to harass anyone, to break or overload it, or to get at other readers’ data.",
        ],
      },
      {
        heading: "The study partner",
        body: [
          "The study partner is an AI assistant. It can be wrong, even when it cites the book. Check what it says against the chapter, and don’t send it personal or sensitive information it doesn’t need.",
        ],
      },
      {
        heading: "Teachers and professors",
        body: [
          "Professor accounts are by invitation and approval. Professors can see the progress and results of students enrolled in their courses, and must use them only to teach those courses.",
        ],
      },
      {
        heading: "The book’s content",
        body: [
          "The chapters, figures and interactive widgets belong to their authors and to the book. You may read, link to and use them for teaching and study. Don’t republish them as your own or sell them. Some figures and videos come from others and carry their own credits and terms.",
        ],
      },
      {
        heading: "Changes and ending",
        body: [
          "We may change these terms. When we do, we will date the new version and ask you to accept it before you carry on using your account. You can stop using the book at any time and ask us to delete your account. We may suspend an account that breaks these terms.",
        ],
      },
      {
        heading: "Contact",
        body: [`Questions about these terms: ${mail}.`],
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        heading: "Who we are",
        body: [
          `${OPERATOR} is an open-access neuroscience textbook, developed with collaborators at the Montreal Neurological Institute (McGill University). This policy explains what we collect when you read the book or have an account, why, and what you can do about it. ${CONTROLLER_NOTE} The person in charge of protecting your personal information can be reached at ${mail}.`,
        ],
      },
      {
        heading: "Reading without an account",
        body: [
          "You can read the book without signing in. We don’t use advertising or third-party analytics. Your display choices (theme, text size, motion) are kept in your own browser’s storage, not sent to us.",
          "Chapters can embed videos from YouTube and Vimeo, and some interactive figures load code or fonts from public content networks (jsDelivr, cdnjs, Google Fonts). Those services receive your IP address and browser details when they load, under their own privacy policies.",
        ],
      },
      {
        heading: "What we keep when you have an account",
        body: [
          "<strong>Account:</strong> your name, email address and password (stored only as a secure hash), your role (student, professor or creator), and when you signed up.",
          "<strong>Consents:</strong> each time you accept these terms and this policy, or change a contact choice, we record what you chose, the policy version and the time.",
          "<strong>About your studies</strong> (optional): your role, institution, year, programme, country and why you read the book. You can skip these questions or change your answers in Settings.",
          "<strong>Your reading:</strong> highlights and their notes, separate notes, reading position and progress, display preferences, quiz and flashcard results, Python lab work, notes taken in lectures, and which videos, widgets and figures you opened.",
          "<strong>Courses:</strong> the courses you enrol in. The professor who runs a course sees the progress and results of the students enrolled in it.",
          "<strong>Study partner:</strong> your conversations with it.",
        ],
      },
      {
        heading: "Why we use it",
        body: [
          "To run your account and keep your reading in step across devices; to let professors teach the courses you join; to answer study-partner questions with your own reading in mind; and to improve the book. Authors see counts (for example, how many readers are students in a given country, or which passages are highlighted most), never your notes. An institution is only suggested to others once three readers have named it.",
          "We only email you about new chapters, feedback, interviews or news if you ticked that choice. You can change it in Settings at any time.",
        ],
      },
      {
        heading: "Who processes it for us",
        body: [
          "<strong>Supabase</strong> stores the database and runs sign-in, in the United States (Oregon). <strong>Railway</strong> hosts the website. <strong>Resend</strong> sends the emails that tell people who ask to become professors whether they were approved (it receives their name and email address). <strong>Anthropic</strong> runs the AI model behind the study partner: when you use it, your question and the context it needs (your first name, recent highlights and notes, reading positions and results) are sent to Anthropic to produce the answer.",
          "Because these services are outside Québec, your information may be stored and processed in other countries, including the United States. Each of them handles it only to provide its service to us, under its own data-protection terms. We don’t sell your information or share it for advertising.",
        ],
      },
      {
        heading: "How long we keep it",
        body: [
          "For as long as you have an account. When an account is deleted, the reading data and consent history tied to it are deleted with it. Backups held by our providers roll over within their own retention periods.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          `You can ask to see the personal information we hold about you, have it corrected, receive a copy, withdraw a consent, or have your account deleted. Email ${mail} from the address on your account and we will answer within 30 days. If you are not satisfied, you can complain to the Commission d’accès à l’information du Québec, or to the data protection authority where you live.`,
        ],
      },
      {
        heading: "Security",
        body: [
          "Connections to the book are encrypted. Database rules let each reader read only their own private data, and only creators can change chapters or roles. No system is perfectly secure; if a breach risks serious harm to you, we will tell you and the authorities as the law requires.",
        ],
      },
      {
        heading: "Children",
        body: [
          "The book is written for secondary-school students and up. If sign-up asks for a minimum age, accounts below it are not allowed. If you think a child under 14 has given us personal information without a parent’s consent, write to us and we will delete it.",
        ],
      },
      {
        heading: "Changes",
        body: [
          "When this policy changes we will publish the new version with its date and ask you to accept it before you carry on using your account.",
        ],
      },
    ],
  },
};
