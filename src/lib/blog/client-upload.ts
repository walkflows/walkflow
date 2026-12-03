/**
 * Browser-side image upload for the blog editor. The picture is shrunk to at most 1600 px wide and saved as WebP
 * (JPEG as a fallback) before it is sent, so a 5 MB phone photo does not slow the public blog down.
 * The server still checks the real file type and size; nothing here is trusted.
 */
const MAX_WIDTH = 1600;

async function shrink(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_WIDTH / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const type of ["image/webp", "image/jpeg"]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
      if (blob && blob.type === type) return new File([blob], `image.${type === "image/webp" ? "webp" : "jpg"}`, { type });
    }
  } catch {
    // Fall through: send the original and let the server decide.
  }
  return file;
}

export async function uploadBlogImage(file: File): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const body = new FormData();
  body.append("file", await shrink(file));
  try {
    const res = await fetch("/api/admin/upload", { method: "POST", body });
    const json = (await res.json()) as { ok: boolean; url?: string; error?: string };
    if (res.ok && json.ok && json.url) return { ok: true, url: json.url };
    return { ok: false, error: json.error ?? "The image could not be uploaded." };
  } catch {
    return { ok: false, error: "The image could not be uploaded. Check your connection and try again." };
  }
}
