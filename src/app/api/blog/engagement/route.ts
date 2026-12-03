import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { isValidSlug } from "@/lib/blog/format";
import { getLikeState, isVoterId, VOTER_COOKIE } from "@/lib/blog/engage";

/** Live like count and "has this browser liked it?" for one post. Read only; the article page itself stays cached. */
export async function GET(request: NextRequest): Promise<Response> {
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  const headers = { "Cache-Control": "no-store" };
  if (!isValidSlug(slug)) return NextResponse.json({ available: false }, { status: 400, headers });
  const cookie = (await cookies()).get(VOTER_COOKIE)?.value;
  const state = await getLikeState(slug, isVoterId(cookie) ? cookie : null);
  if (!state) return NextResponse.json({ available: false }, { headers });
  return NextResponse.json({ available: true, ...state }, { headers });
}
