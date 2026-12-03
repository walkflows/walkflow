import { createHash, randomUUID } from "node:crypto";
import { createPublicClient } from "@/lib/supabase/public";
import type { PublicComment } from "./comment-types";
import { adminOrigin, siteOrigin } from "./config";

export { COMMENT_LIMITS, type PublicComment } from "./comment-types";

/**
 * Likes and comments for the public blog. Visitors never touch the tables: they only call four small database functions
 * (see supabase/migrations/0007_blog_engagement.sql). Everything here fails soft: if the setup SQL has not been run or the
 * database is unreachable, the blog still works and the likes/comments area is simply hidden.
 */
export type LikeState = { count: number; liked: boolean };

export const VOTER_COOKIE = "wf_voter";

/** A random browser id is kept in a cookie; only its sha-256 hash is ever sent to the database. */
export const newVoterId = (): string => randomUUID();
export const hashVoter = (voterId: string): string => createHash("sha256").update(`walkflow-blog-voter:${voterId}`).digest("hex");
export const isVoterId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);

type LikeRow = { like_count: number | string; liked: boolean };

/** Approved comments for a post, or null when comments are not available (not set up / error) so the section can hide. */
export async function getApprovedComments(slug: string): Promise<PublicComment[] | null> {
  const db = createPublicClient();
  if (!db) return null;
  const { data, error } = await db.rpc("blog_approved_comments", { p_slug: slug });
  if (error) return null;
  return (data ?? []) as PublicComment[];
}

export async function getLikeState(slug: string, voterId: string | null): Promise<LikeState | null> {
  const db = createPublicClient();
  if (!db) return null;
  const { data, error } = await db.rpc("blog_like_state", { p_slug: slug, p_voter: voterId ? hashVoter(voterId) : null });
  const row = (data as LikeRow[] | null)?.[0];
  if (error || !row) return null;
  return { count: Number(row.like_count), liked: row.liked === true };
}

export async function addLike(slug: string, voterId: string): Promise<LikeState | null> {
  const db = createPublicClient();
  if (!db) return null;
  const { data, error } = await db.rpc("blog_like", { p_slug: slug, p_voter: hashVoter(voterId) });
  const row = (data as LikeRow[] | null)?.[0];
  if (error || !row) return null;
  return { count: Number(row.like_count), liked: row.liked === true };
}

export type SubmitResult = "ok" | "not_found" | "invalid" | "too_many" | "busy" | "error";
export async function submitComment(slug: string, name: string, email: string, body: string): Promise<SubmitResult> {
  const db = createPublicClient();
  if (!db) return "error";
  const { data, error } = await db.rpc("blog_submit_comment", { p_slug: slug, p_name: name, p_email: email, p_body: body });
  if (error) return "error";
  return data === "ok" || data === "not_found" || data === "invalid" || data === "too_many" || data === "busy" ? data : "error";
}

/**
 * Telegram alert through n8n. Best effort: it can never block or fail a comment. Sends the post, the name and the start of the
 * comment (no email address). Needs N8N_COMMENT_WEBHOOK_URL (https) and a secret (N8N_COMMENT_SECRET, or the enquiry secret).
 * A failed alert is written to the server log without the address, the secret, the visitor's name or the comment. The raw
 * error message is never logged, because a bad header value can be quoted in it.
 */
export async function notifyNewComment(info: { slug: string; postTitle: string; name: string; comment: string }): Promise<void> {
  const url = process.env.N8N_COMMENT_WEBHOOK_URL;
  const secret = process.env.N8N_COMMENT_SECRET || process.env.N8N_ENQUIRY_SECRET;
  const failed = (reason: string) => console.error(`[comment-alert] not sent: ${reason}`);
  if (!url && !secret) return; // alerts are not set up here (for example staging)
  if (!url || !secret || !/^https:\/\//.test(url)) return failed("the webhook address or secret is missing, or the address is not https");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-WalkFlow-Secret": secret },
      body: JSON.stringify({
        type: "blog_comment",
        post: info.postTitle,
        postUrl: `${siteOrigin()}/blog/${info.slug}`,
        name: info.name,
        comment: info.comment.slice(0, 300),
        reviewUrl: `${adminOrigin()}/admin/comments`,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) failed(`n8n answered ${res.status}`);
  } catch (error) {
    // Never thrown further: an alert problem must not affect the comment.
    const e = error as { name?: string; cause?: { code?: string } };
    const odd = /[^!-~]/.test(url + secret) ? " (a setting contains a space or an invisible character)" : "";
    failed(`${e.name ?? "Error"} ${e.cause?.code ?? ""}`.trim() + odd);
  } finally {
    clearTimeout(timer);
  }
}

// Small in-memory limiter used alongside the shared (Redis) limiter. Same idea as the enquiry form.
const hits = new Map<string, number[]>();
export function memoryLimited(bucket: string, key: string, max: number, windowMs: number, now = Date.now()): boolean {
  if (hits.size > 5_000) hits.clear();
  const k = `${bucket}|${key}`;
  const recent = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return true;
  recent.push(now);
  hits.set(k, recent);
  return false;
}
