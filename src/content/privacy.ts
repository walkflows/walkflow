/**
 * Privacy Policy copy (/privacy). Approved by Joshua 8 Oct 2026 and linked
 * from the footer. Every statement is grounded in what the website code and
 * the WALKFLOW n8n workflows actually do (checked 8 Oct 2026, including the
 * automation repo's own docs — no automatic data-deletion job exists there,
 * which is why "How long we keep information" below doesn't claim one).
 * `privacyOpenItems` stays exported (and empty) so the page's own
 * draft-banner/noindex logic keeps working if a future change needs it again.
 * Updated 5 Dec 2026 when enquiries, bookings and automatic emails moved from
 * the Google Sheet to the private Supabase database (migration 0018).
 *
 * Text format: paragraphs are plain strings. Lists are `{ list: string[] }`.
 */
export type PrivacyBlock = string | { list: string[] };
export type PrivacySection = { id: string; heading: string; blocks: PrivacyBlock[] };

export const privacySeo = {
  title: "Privacy Policy",
  description:
    "How WALKFLOW handles the information you share through our website and how our automations use Google Gmail and Calendar data.",
};

export const privacyIntro = {
  eyebrow: "Privacy",
  heading: "Privacy Policy",
  lastUpdated: "16 December 2026",
  summary:
    "This policy explains what information WALKFLOW collects through this website and our enquiry process, how our own automation tools use it, including Google Gmail and Calendar, and the choices you have.",
};

/** Business details still needed before publication. Shown as a review banner while non-empty. */
export const privacyOpenItems: string[] = [];

export const privacyContactEmail = "hello@walkflow.tech";

export const privacySections: PrivacySection[] = [
  {
    id: "who-we-are",
    heading: "Who we are",
    blocks: [
      "WALKFLOW provides web design and practical automation for businesses, based in Ikeja, Lagos, Nigeria. WALKFLOW is run by Joshua (Ayomide Joshua).",
      `For any privacy question or request, email ${privacyContactEmail}.`,
    ],
  },
  {
    id: "what-we-collect",
    heading: "Information we collect",
    blocks: [
      "Enquiry form. When you send an enquiry, we receive what you enter: your name, email address, business name, role, website (if given), the service and industry you are interested in, your preferred start time, your message, how you prefer to be contacted, and a WhatsApp number if you choose WhatsApp. A random reference is created so a repeated submission is not saved twice. We also note the page you sent it from and, if you reached us from an advert or one of our emails, the campaign name in that link.",
      "Discovery call bookings. If you book a call through our Google Calendar booking page, Google shares the booking details with WALKFLOW’s calendar: your name, email address, the appointment time and any notes you add.",
      "Emails you send us. When you email WALKFLOW, the message arrives in our Gmail inbox like any email.",
      "Ask WALKFLOW assistant. Questions you type are answered on our own website server using WALKFLOW’s published website content. They are not sent to any outside AI service and are not stored after your visit. The conversation exists only in your browser tab.",
      "Blog likes and comments. If you like an article, our server sets a small cookie that holds a random browser ID, so one browser can like an article only once. Only a one-way scrambled version of that ID is stored, together with the article, and it is not linked to your name or email. If you leave a comment, we receive your name, email address and comment. We use your name and comment to show your comment on the article only after we have approved it. Your email address is never shown publicly and is used only to deal with the comment (for example, to reply to you). Comments are held for review, and we may delete a comment, or a name and email, at any time. To have your comment removed, email "+privacyContactEmail+". A short alert containing your name and the start of your comment is sent to WALKFLOW through our private automation tool so we can review it.",
      "WhatsApp and booking links. These take you to WhatsApp or Google. Their own privacy policies apply there.",
      "Website hosting. Our website runs on a private server that WALKFLOW rents from Hostinger, the same provider that hosts our private automation server. The server and Hostinger may keep standard technical logs (such as IP address, time and the page or service requested) to run and protect the service. To stop abuse, our server also keeps temporary request counters per IP address, for a short time, so that repeated rapid submissions can be refused; these counters are not linked to your name or your enquiry. We do not use advertising or tracking cookies on this website. The only optional analytics we use is Google Analytics, and only if you accept it (see “Website analytics and cookies” below).",
    ],
  },
  {
    id: "free-check",
    heading: "Free website check",
    blocks: [
      "If you request a free website check, we receive your name, email address and website address, and use them to arrange and carry out the check. Our email provider, Brevo, delivers the request to us, and we keep a record of it in our private customer database so we can follow it up.",
      "Email tips are optional and have a separate tick box. If you tick it, Brevo sends you a confirmation email, and you are added to our email list only after you click the link in it. Every marketing email has an unsubscribe link. We remember in your browser that you closed or used the offer, so it is not shown to you again.",
    ],
  },
  {
    id: "analytics",
    heading: "Website analytics and cookies",
    blocks: [
      "When you first visit walkflow.tech we ask whether we may use Google Analytics 4. Accept and Reject are equally easy to choose. Until you accept, Google’s analytics script is not loaded, no analytics cookies are set and nothing about your visit is sent to Google. Your choice is saved in your browser, and you can change it at any time with “Cookie settings” in the footer. Rejecting, or withdrawing, stops all analytics sending and removes the Google Analytics cookies from your browser.",
      "If you accept, Google Analytics sets cookies (named _ga and _ga_ followed by our property ID) that keep a random identifier for your browser, and reports to Google: the pages you view (address without any search or tracking details apart from campaign tags such as utm_source), page titles, the page you came from, the approximate location, device, browser and language Google works out from your connection, and how long you stay. We use this to see which pages are useful and how many people reach us. Google acts as our service provider for this and may process the data outside your country, including in the United States.",
      "We also record three actions, only if you accepted: a click on one of our consultation buttons (“Book a Consultation”, “Request a Call”, “Request a Consultation”); a click on the “Book a discovery call” link, which only means the link was clicked, not that a call was booked; and a successfully saved new enquiry. For these we send only the event name and the page it happened on. We never send your name, email address, phone number, business name, WhatsApp number or anything you type in the enquiry form or chat to Google, and the form’s contents are never part of any analytics event.",
      "We do not use Google Analytics for advertising. Advertising storage, advertising data sharing, ad personalisation and Google signals are switched off. Analytics is active only on walkflow.tech; test and preview copies of the site do not run it. Google’s own privacy policy applies to the data it receives, and Google provides a browser add-on to opt out of Google Analytics everywhere.",
    ],
  },
  {
    id: "how-we-use",
    heading: "How we use your information",
    blocks: [
      {
        list: [
          "To reply to your enquiry and arrange a conversation about your project.",
          "To send you an email confirming we received your enquiry, and a small number of follow-up emails about your enquiry or a proposal we sent you. Follow-ups stop when you reply, when the enquiry is closed, or when you ask us to stop.",
          "To keep a private record of enquiries and bookings so nothing is missed, and, if you become a client, of your project, documents and payments.",
          "To notify WALKFLOW internally (by email or Telegram) that something needs attention.",
        ],
      },
      "We do not sell your information, use it for advertising, or use your enquiry for marketing unless you separately agree to that.",
    ],
  },
  {
    id: "client-portal",
    heading: "Client portal",
    blocks: [
      "If you become a client, we may give you access to our private client portal at portal.walkflow.tech. You sign in with a one-time link sent to your email address, and only the addresses we have invited can sign in.",
      "The portal shows your own projects, offers, invoices, meetings, updates and shared file links. When you accept an offer we record your name, email address, the date and time, and what you agreed to. We also record when you last signed in and when you opened an invoice.",
      "The portal uses one essential cookie to keep you signed in. It does not use analytics or advertising tracking.",
      "Records of your projects, agreements and payments are kept in our private database, with a backup copy on our own server.",
    ],
  },
  {
    id: "google-data",
    heading: "How our automations use Google data",
    blocks: [
      "WALKFLOW uses its own automation server (n8n, run privately by WALKFLOW) connected to WALKFLOW’s own Google account. Website visitors do not sign in with Google on this website, and we do not access anyone else’s Google account. The connection is used only as follows:",
      {
        list: [
          "Gmail: to send emails from WALKFLOW’s Gmail account (enquiry confirmations, follow-ups and internal alerts), and to check new messages arriving in WALKFLOW’s inbox. For each new message the automation looks only at the sender’s address, the subject and the time, to recognise when someone who made an enquiry has replied, so follow-up emails stop. It does not copy or store the content or subject of those messages; if the sender matches an enquiry, our database records that they replied and when.",
          "Google Calendar: read-only, to see discovery-call bookings in WALKFLOW’s own calendar and record them in our private customer database. The automation never creates, changes or deletes calendar events.",
        ],
      },
      "Enquiries, bookings and the emails we send about them are kept in WALKFLOW’s private customer database, hosted by Supabase. Enquiries and bookings received before 5 December 2026 may also remain in WALKFLOW’s own private Google Sheet until we delete them.",
      "Information received from Google is used only to provide these features for WALKFLOW. It is not sold, not used for advertising, not used to train AI models, and not shared with anyone except as described in this policy or required by law. People at WALKFLOW only look at it when needed to handle an enquiry, a booking or a problem.",
      "WALKFLOW’s use and transfer of information received from Google APIs to any other app will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
    ],
  },
  {
    id: "business-research",
    heading: "Business contact research",
    blocks: [
      "To find businesses that may benefit from our services, WALKFLOW researches publicly available business information, such as business name, website, phone number, general business email and the name and role of an owner or manager where a business lists them publicly. We use the research services Outscraper and Hunter for this and keep the results in a private database. Any contact is made personally by WALKFLOW, never by automated messages. If you would like your business details removed, email us and we will delete them.",
    ],
  },
  {
    id: "sharing",
    heading: "Who we share information with",
    blocks: [
      "We use these service providers to run our website and tools. Each handles information only to provide its service to us:",
      {
        list: [
          "Hostinger: hosts this website and WALKFLOW’s private automation server.",
          "Google Analytics: website statistics, only if you accept analytics, as described above.",
          "Google: Gmail and Google Calendar, as described above, and Google Sheets for older records.",
          "Brevo: delivers free website check requests, portal offer, invoice and sign-in emails and, only if you confirm, our marketing emails.",
          "Supabase: private databases for enquiries, bookings, client records and automatic emails, for business research and for our demo tools.",
          "Telegram: private notifications to WALKFLOW about new activity or problems.",
          "Outscraper and Hunter: business contact research, as described above.",
        ],
      },
      "We may also disclose information if the law requires it.",
    ],
  },
  {
    id: "security",
    heading: "How we protect information",
    blocks: [
      "Our automation server is reachable only through encrypted connections. Its administration area is not publicly accessible, server access requires security keys rather than passwords, and the connections to Google and other services are stored encrypted on the server. Website forms are checked on the server, and secret keys are never sent to your browser. No system is perfectly secure, but we take care to limit who and what can access your information.",
    ],
  },
  {
    id: "retention",
    heading: "How long we keep information",
    blocks: [
      "Enquiries, bookings and business research records are kept in WALKFLOW's private systems until we delete them. There is currently no automatic deletion after a fixed period — records are removed when you ask us to (see \"Your choices and rights\" below) or when WALKFLOW otherwise decides they are no longer needed. If we introduce automatic deletion after a set time in future, we will describe it here accurately rather than in advance of it existing.",
    ],
  },
  {
    id: "your-rights",
    heading: "Your choices and rights",
    blocks: [
      `You can ask us what information we hold about you, ask us to correct or delete it, or ask us to stop sending follow-up emails, by emailing ${privacyContactEmail}. Depending on where you live, you may have further rights under local law, including the right to complain to your data protection authority.`,
      "WALKFLOW can disconnect its own Google account from its automation server at any time in its Google account settings.",
    ],
  },
  {
    id: "changes",
    heading: "Changes to this policy",
    blocks: [
      "If we change how we use information, we will update this page and the date at the top.",
    ],
  },
];
