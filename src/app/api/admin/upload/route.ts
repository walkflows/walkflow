import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "@/lib/admin/auth";
import { blogImageBase } from "@/lib/blog/config";

export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const reply = (body: { ok: true; url: string } | { ok: false; error: string }, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Reads the real file type from the first bytes, so a renamed file cannot slip through as an image. */
function sniff(bytes: Uint8Array): { ext: "jpg" | "png" | "webp"; type: string } | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { ext: "png", type: "image/png" };
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { ext: "webp", type: "image/webp" };
  return null;
}

/** Admin only. Accepts one JPEG, PNG or WebP up to 5 MB and stores it in the public blog-images bucket. */
export async function POST(request: NextRequest): Promise<Response> {
  const admin = await getAdmin();
  if (!admin) return reply({ ok: false, error: "Your session has ended. Please sign in again." }, 401);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES + 64 * 1024) return reply({ ok: false, error: "That image is larger than 5 MB." }, 413);

  let file: FormDataEntryValue | null = null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return reply({ ok: false, error: "The upload could not be read." }, 400);
  }
  if (!(file instanceof File) || file.size === 0) return reply({ ok: false, error: "Choose an image file." }, 400);
  if (file.size > MAX_BYTES) return reply({ ok: false, error: "That image is larger than 5 MB." }, 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return reply({ ok: false, error: "Use a JPEG, PNG or WebP image." }, 415);

  const path = `${new Date().getUTCFullYear()}/${randomUUID()}.${kind.ext}`;
  const { error } = await admin.db.storage.from("blog-images").upload(path, bytes, { contentType: kind.type, cacheControl: "31536000", upsert: false });
  if (error) return reply({ ok: false, error: "The image could not be stored. Please try again." }, 502);
  return reply({ ok: true, url: `${blogImageBase()}${path}` });
}
