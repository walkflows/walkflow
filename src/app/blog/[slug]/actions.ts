"use server";

import { cookies, headers } from "next/headers";
import { trustedClientIp } from "@/lib/client-ip";
import { getPublishedPost } from "@/lib/blog/data";
import { addLike, COMMENT_LIMITS, isVoterId, memoryLimited, newVoterId, notifyNewComment, submitComment, VOTER_COOKIE, type LikeState } from "@/lib/blog/engage";
import { cleanText } from "@/lib/blog/sanitize";
import { isValidSlug } from "@/lib/blog/format";
import { sharedRateLimit } from "@/lib/shared-rate-limit";

export type LikeResult = { ok: true; state: LikeState } | { ok: false; error: string };
export type CommentResult = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Shared (Redis) limit when configured; the in-memory limit always runs too. */
async function limited(bucket: string, ip: string, max: number, windowSeconds: number): Promise<boolean> {
  const shared = await sharedRateLimit(bucket, ip, max, windowSeconds);
  return shared === "limited" || memoryLimited(bucket, ip, max, windowSeconds * 1000);
}

export async function likePost(slug: string): Promise<LikeResult> {
  if (typeof slug !== "string" || !isValidSlug(slug)) return { ok: false, error: "That post could not be found." };
  const ip = trustedClientIp(await headers());
  if (await limited("blog-like", ip, 30, 600)) return { ok: false, error: "Too many likes in a short time. Please try again later." };

  const jar = await cookies();
  const existing = jar.get(VOTER_COOKIE)?.value;
  const voterId = isVoterId(existing) ? existing : newVoterId();
  if (voterId !== existing) {
    jar.set(VOTER_COOKIE, voterId, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  const state = await addLike(slug, voterId);
  if (!state) return { ok: false, error: "Likes are not available right now." };
  return { ok: true, state };
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function postComment(slug: string, input: { name: unknown; email: unknown; comment: unknown; website?: unknown }): Promise<CommentResult> {
  if (typeof slug !== "string" || !isValidSlug(slug)) return { ok: false, error: "That post could not be found." };
  // Honeypot: real people never see or fill this field. Pretend it worked so bots learn nothing.
  if (typeof input.website === "string" && input.website.trim() !== "") return { ok: true };

  const name = cleanText(input.name, COMMENT_LIMITS.name);
  const email = cleanText(input.email, COMMENT_LIMITS.email).toLowerCase();
  const comment = cleanText(input.comment, COMMENT_LIMITS.body);
  const fieldErrors: Record<string, string> = {};
  if (!name) fieldErrors.name = "Please enter your name.";
  if (!EMAIL.test(email)) fieldErrors.email = "Please enter a valid email address.";
  if (comment.length < 2) fieldErrors.comment = "Please write a comment.";
  if (Object.keys(fieldErrors).length) return { ok: false, error: "Please check the highlighted fields.", fieldErrors };

  const ip = trustedClientIp(await headers());
  if (await limited("blog-comment", ip, 3, 600)) return { ok: false, error: "You have sent several comments recently. Please try again in a few minutes." };

  const result = await submitComment(slug, name, email, comment);
  if (result === "ok") {
    const post = await getPublishedPost(slug).catch(() => null);
    void notifyNewComment({ slug, postTitle: post?.title ?? slug, name, comment });
    return { ok: true };
  }
  if (result === "too_many") return { ok: false, error: "You have sent several comments recently. Please try again later." };
  if (result === "busy") return { ok: false, error: "Comments are very busy right now. Please try again later." };
  if (result === "not_found") return { ok: false, error: "That post could not be found." };
  if (result === "invalid") return { ok: false, error: "Please check your name, email and comment." };
  return { ok: false, error: "Your comment could not be sent. Please try again in a moment." };
}
