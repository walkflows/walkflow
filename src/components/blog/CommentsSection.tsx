import { CommentsCard } from "@/components/blog/CommentsCard";
import { getApprovedComments } from "@/lib/blog/engage";

/**
 * Like button and comments under an article. Approved comments are listed here (the page refreshes when you approve one).
 * Renders nothing when likes/comments are not available, so a missing database setup never breaks an article.
 */
export async function CommentsSection({ slug }: { slug: string }) {
  const comments = await getApprovedComments(slug);
  if (comments === null) return null;
  return <CommentsCard slug={slug} comments={comments} />;
}
