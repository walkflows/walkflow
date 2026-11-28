/** Wording for the "free website check" pop-up. Change text here, not in the component. */
export const freeCheck = {
  eyebrow: "Free offer",
  heading: "Free 15-minute website check",
  summary: "Find out what may be stopping visitors from contacting you.",
  open: "Get my free check",
  nameLabel: "Name",
  emailLabel: "Email address",
  websiteLabel: "Your website address",
  privacyNote: "We use these details to arrange and carry out your website check.",
  marketingLabel: "Also send me website and marketing tips by email (optional). Unsubscribe at any time.",
  submit: "Request my free check",
  sending: "Sending…",
  success: "Thanks. We have received your request and will email you to arrange your check.",
  confirmEmail: "To get the email tips, please click the link in the confirmation email.",
  tipsFailed: "We could not sign you up for the email tips. Your website check request is not affected.",
  failed: "Your request was not sent. Please try again, or email hello@walkflow.tech.",
  uncertain: "We could not confirm that your request arrived. Please email hello@walkflow.tech.",
  rateLimited: "Too many attempts. Please wait a few minutes and try again.",
} as const;

/** Ad landing page at /free-check/real-estate. */
export const realEstateCheck = {
  seoTitle: "Free Website Check for Real Estate Agents",
  seoDescription: "Request a free 15-minute website check for your real estate business.",
  eyebrow: "For real estate agents",
  heading: "Free website check for real estate agents",
  summary: "In 15 minutes, we look at what may be stopping property buyers and renters from contacting you.",
  formHeading: "Request your free check",
  pointsHeading: "What we will look at",
  points: [
    { title: "Finding properties", body: "Can visitors browse your listings easily, especially on a phone?" },
    { title: "Making an enquiry", body: "Is it clear how to ask about a property or request a viewing?" },
    { title: "Following up", body: "What happens after an enquiry arrives, and where could it be missed?" },
  ],
  nextHeading: "What happens next",
  next: ["Send us your website address.", "We email you to arrange your check.", "We talk through what we found. There is no obligation to buy."],
  demo: {
    badge: "Concept demo",
    heading: "See an example property website",
    body: "Sample listings and fictional details. It shows how browsing, enquiries and viewing requests could work.",
    image: "/images/free-check/real-estate-demo.jpg",
    alt: "Concept demo showing three fictional property listings with prices and viewing buttons",
    width: 994,
    height: 560,
    label: "Explore the real estate demo",
    href: "/demos/real-estate",
  },
  founder: {
    heading: "Who you will be talking to",
    body: "Joshua Ayomide is the founder of WALKFLOW, a team that builds websites and the automation behind them.",
  },
  faqHeading: "Quick questions",
  faqs: [
    { question: "What does it cost?", answer: "Nothing. The check is free and there is no obligation to buy." },
    { question: "How long does it take?", answer: "About 15 minutes. We email you to agree a time." },
    { question: "What do you need from me?", answer: "Your name, email address and website address. We do not need any passwords." },
  ],
} as const;
