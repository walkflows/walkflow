/** Homepage "What we offer" list and the /services/more-services page. No prices, no client names. */

export const bookFreeCallCta = { label: "Book a free call", href: "/contact" };

export const offer = {
  eyebrow: "What we offer",
  heading: "Pick the problem. We'll build the fix.",
  body: "Every project is scoped around your business. Not sure what you need? Tell us what's slowing you down.",
  items: [
    { title: "Websites and online stores", body: "Explain your offer clearly and make it easy to enquire or buy.", href: "/services/web-design" },
    { title: "CRM and follow-up automation", body: "Keep every enquiry in one place, including GoHighLevel setups and funnels.", href: "/services/business-automation-crm" },
    { title: "AI chatbots and voice agents", body: "Answer common questions and capture enquiries while you're busy.", href: "/services/business-automation-crm" },
    { title: "Email marketing", body: "Welcome, follow-up and repeat-customer emails.", href: "/services/email-marketing" },
    { title: "Mobile apps", body: "Booking, shopping and service tasks on your customer's phone.", href: "/services/mobile-app-development" },
    { title: "AI web apps and SaaS MVPs", body: "Turn an idea into a first version people can try.", href: "/services/more-services#web-apps" },
    { title: "Dashboards and client portals", body: "See your work in one place and give clients a private view.", href: "/services/more-services#dashboards" },
    { title: "API and tool integrations", body: "Connect the tools you already use so you stop copying by hand.", href: "/services/more-services#integrations" },
    { title: "SEO", body: "Help search engines and local customers find and understand your site.", href: "/services/more-services#seo" },
    { title: "Automation care plans", body: "Monitoring, fixes and monthly support after launch.", href: "/services/more-services#care-plans" },
  ],
};

export const moreServices = {
  seo: {
    title: "SEO, Web Apps, Dashboards & Integrations | WALKFLOW",
    description: "SEO, AI web apps, client portals, tool integrations and automation care plans, scoped around your business. Book a free call.",
  },
  hero: {
    eyebrow: "More Services",
    heading: "More ways we can help.",
    body: "Get found, build a new tool, connect the ones you have or keep your automations running.",
    primaryCta: bookFreeCallCta,
  },
  sections: [
    {
      id: "seo",
      title: "SEO",
      headline: "Be found by people already looking.",
      problem: "Your business is good, but your website is hard to find or search engines misread it.",
      includes: ["On-page titles, headings and content structure", "Technical fixes such as sitemap, indexing and speed", "Google Search Console and Analytics setup", "Local SEO for the areas you serve"],
      who: "Local and service businesses that want more enquiries from search. We don't promise rankings.",
      link: null,
    },
    {
      id: "web-apps",
      title: "AI web apps and SaaS MVPs",
      headline: "Test your idea with a working first version.",
      problem: "You have a product idea, but building everything at once is slow and risky.",
      includes: ["A short scope of what the first version must do", "Sign-in, database and the core screens", "AI features where they genuinely help", "Launch and handover"],
      who: "Founders and teams who want real users to try an idea early.",
      link: null,
    },
    {
      id: "dashboards",
      title: "Dashboards and client portals",
      headline: "One place for the work, and a clear view for clients.",
      problem: "Details sit in spreadsheets and inboxes, and clients keep asking for updates.",
      includes: ["A dashboard shaped around your process", "Leads, projects, invoices and reminders", "A private client portal with only what you choose to share", "Access rules so each person sees their own data"],
      who: "Service businesses that have outgrown spreadsheets. We run WALKFLOW on a dashboard and client portal we built.",
      link: null,
    },
    {
      id: "integrations",
      title: "API and tool integrations",
      headline: "Stop copying the same details twice.",
      problem: "Your forms, calendar, CRM and email don't talk to each other.",
      includes: ["Connections between the tools you already use", "Automated hand-offs and notifications", "Alerts when something fails", "Plain instructions for your team"],
      who: "Teams that lose time or enquiries moving information between tools.",
      link: { label: "See automation examples", href: "/services/business-automation-crm" },
    },
    {
      id: "care-plans",
      title: "Automation care plans",
      headline: "Keep it working after launch.",
      problem: "Tools change, connections expire and a silent failure can cost you enquiries.",
      includes: ["Monitoring of your automations", "Fixes when something breaks", "Small changes as your process changes", "Monthly support with an agreed scope"],
      who: "Businesses that rely on automations and don't want to maintain them.",
      link: null,
    },
  ],
  faqs: [
    { question: "How much will it cost?", answer: "It depends on scope. We agree what's included and give you a clear price before work begins." },
    { question: "Can you work with the tools I already use?", answer: "Often, yes. We check what each tool allows before promising a connection." },
    { question: "Can you guarantee a first-page Google ranking?", answer: "No. Nobody can honestly guarantee that. We improve the things you control and show you what changes." },
    { question: "What is an MVP?", answer: "The smallest useful version of your product, built so real people can try it and tell you what to improve." },
    { question: "Do I need a care plan?", answer: "No. It's optional, for people who want someone watching and fixing their automations." },
    { question: "What happens on the free call?", answer: "Send the form and we'll email you to arrange a time. You explain the problem and we suggest a sensible first step." },
  ],
  finalCta: {
    heading: "What would you like to fix first?",
    body: "Tell us what you're working on. We'll help you choose a practical starting point.",
    cta: bookFreeCallCta,
  },
};
