/**
 * Fixed wording of the public blog pages (not the posts themselves; those come from the admin dashboard).
 * DRAFT: the intro and call-to-action wording below was written for the first build and has not been
 * signed off yet. Change it here; nothing else needs touching.
 */
export const blogIndex = {
  seoTitle: "Blog | WALKFLOW",
  seoDescription: "Practical notes on web design, automation and AI for service businesses, from the WALKFLOW team.",
  eyebrow: "Blog",
  heading: "Practical notes on websites, automation and AI",
  intro: "Clear, plain-English articles for business owners who want customers to find them, choose them and get an answer faster.",
  empty: "New articles are on the way. Check back soon.",
  readMore: "Read article",
  related: "More from the blog",
};

export const blogCta = {
  heading: "Want this working in your business?",
  body: "Tell us what is slowing things down. We will reply by email to arrange a short call. No obligation.",
  primary: { label: "Request a Call", href: "/contact" },
};

/** Used when a post has no cover image, so the card never shows a broken picture. */
export const blogFallbackSocialImage = "/opengraph-image.jpg";

/** Home page section (hidden until at least one post is published) and the small About page link. DRAFT wording. */
export const blogLatest = {
  heading: "Latest from our blog",
  intro: "Practical notes for business owners. No jargon.",
  viewAll: "View all articles",
};

export const blogAboutLink = { label: "Read our latest insights →", href: "/blog" };

/** Likes and comments under each article. DRAFT wording. */
export const blogComments = {
  heading: "Comments",
  none: "No comments yet. Be the first to share a thought.",
  formHeading: "Leave a comment",
  showMore: "Show more",
  replied: "WALKFLOW replied",
  sent: "Thank you. Your comment has been received and will appear once we have approved it.",
};
