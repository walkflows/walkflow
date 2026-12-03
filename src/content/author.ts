/**
 * The blog author. Edit the bio, photo or profile links here; the author box under every post, the author page and the
 * search-engine data (schema) all read from this one file.
 */
export type AuthorLink = { id: "linkedin" | "github"; label: string; href: string };

export const author = {
  slug: "joshua-ayomide",
  path: "/author/joshua-ayomide",
  name: "Joshua Ayomide",
  jobTitle: "Founder of WALKFLOW",
  heading: "Joshua Ayomide, Founder of WALKFLOW",
  bio: "Joshua Ayomide is the founder of WALKFLOW, a web design and AI automation agency. He builds websites, n8n automations, AI agents and custom web apps that help founders and service businesses capture leads, automate follow-ups and cut repetitive admin, and he works with clients worldwide.",
  photo: {
    src: "/about/founder-blazer.png",
    alt: "Joshua Ayomide, founder of WALKFLOW, wearing glasses and a navy blazer over a white shirt",
    width: 750,
    height: 750,
  },
  /** Shown in the author box and on the author page, and listed as the author's profiles in the search-engine data. */
  links: [
    { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/walkflow" },
    { id: "github", label: "GitHub", href: "https://github.com/walkflow-portfolio" },
  ] as AuthorLink[],
};

/** Fixed wording of the author box, author page and related-service box. */
export const authorText = {
  boxEyebrow: "Written by",
  more: "All articles by Joshua",
  pageSeoTitle: "Joshua Ayomide, Founder of WALKFLOW | WALKFLOW",
  pageSeoDescription: "Joshua Ayomide is the founder of WALKFLOW, a web design and AI automation agency. Read his articles on websites, automation and AI.",
  postsHeading: "Articles by Joshua",
  noPosts: "New articles are on the way. Check back soon.",
  serviceEyebrow: "Related service",
  serviceCta: "See how we can help",
};
