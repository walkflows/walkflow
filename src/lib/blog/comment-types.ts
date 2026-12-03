/** Shared by the server and the browser (no server-only imports here). */
export type PublicComment = { id: string; author_name: string; body: string; reply_text: string | null; replied_at: string | null; created_at: string };

export const COMMENT_LIMITS = { name: 80, email: 254, body: 2000 } as const;
