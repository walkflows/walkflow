"use client";

import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import Image from "@tiptap/extension-image";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import { uploadBlogImage } from "@/lib/blog/client-upload";
import { cx } from "@/lib/utils";

type Props = { initialHtml: string; onChange: (html: string) => void; invalid?: boolean; describedBy?: string };

const toolbarShape = "rounded-md border px-2.5 py-1.5 text-sm font-semibold focus-visible:outline-2 disabled:opacity-50";
const toolbarIdle = "border-border bg-white text-ink hover:bg-surface";
const toolbarBtn = `${toolbarShape} ${toolbarIdle}`;

export function RichTextEditor({ initialHtml, onChange, invalid, describedBy }: Props) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageAlt, setImageAlt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [note, setNote] = useState("");

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: { openOnClick: false, autolink: true, protocols: ["mailto"], HTMLAttributes: { rel: "noopener noreferrer" } } }),
      Image.configure({ inline: false }),
    ],
    content: initialHtml,
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
    editorProps: {
      attributes: {
        class: "blog-prose min-h-[22rem] rounded-b-lg bg-white px-5 py-4 focus:outline-none",
        "aria-label": "Post content",
        ...(invalid ? { "aria-invalid": "true" } : {}),
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
      },
    },
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? { bold: e.isActive("bold"), italic: e.isActive("italic"), h2: e.isActive("heading", { level: 2 }), h3: e.isActive("heading", { level: 3 }), ul: e.isActive("bulletList"), ol: e.isActive("orderedList"), quote: e.isActive("blockquote"), link: e.isActive("link"), canUndo: e.can().undo(), canRedo: e.can().redo() }
        : null,
  });

  if (!editor) return <div className="min-h-[24rem] rounded-lg border border-border bg-white" aria-busy="true" />;

  // Active and idle use different colour classes (never both), so the pressed state is always readable.
  const btn = (active?: boolean) => cx(toolbarShape, active ? "border-navy-deep bg-navy-deep text-white" : toolbarIdle);

  function applyLink() {
    const url = linkUrl.trim();
    if (!url) {
      editor?.chain().focus().extendMarkRange("link").unsetLink().run();
    } else if (/^(https?:\/\/|mailto:|\/)/i.test(url)) {
      editor?.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    } else {
      setNote("Links must start with https://, http://, mailto: or / (for a page on this site).");
      return;
    }
    setNote("");
    setLinkOpen(false);
    setLinkUrl("");
  }

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setNote("");
    const result = await uploadBlogImage(file);
    setUploading(false);
    if (result.ok) {
      setImageUrl(result.url);
      setImageAlt("");
    } else {
      setNote(result.error);
    }
  }

  function insertImage() {
    if (!imageUrl || !imageAlt.trim()) {
      setNote("Describe the image in a few words so it works for screen readers and search.");
      return;
    }
    editor?.chain().focus().setImage({ src: imageUrl, alt: imageAlt.trim().slice(0, 200) }).run();
    setImageUrl(null);
    setImageAlt("");
    setNote("");
  }

  return (
    <div className={cx("rounded-lg border", invalid ? "border-red-500" : "border-border")}>
      <div role="toolbar" aria-label="Text formatting" className="flex flex-wrap gap-1.5 rounded-t-lg border-b border-border bg-surface p-2">
        <button type="button" className={btn(state?.h2)} aria-pressed={!!state?.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
          Heading
        </button>
        <button type="button" className={btn(state?.h3)} aria-pressed={!!state?.h3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
          Subheading
        </button>
        <button type="button" className={btn(state?.bold)} aria-pressed={!!state?.bold} aria-label="Bold" onClick={() => editor.chain().focus().toggleBold().run()}>
          <strong>B</strong>
        </button>
        <button type="button" className={btn(state?.italic)} aria-pressed={!!state?.italic} aria-label="Italic" onClick={() => editor.chain().focus().toggleItalic().run()}>
          <em>I</em>
        </button>
        <button type="button" className={btn(state?.ul)} aria-pressed={!!state?.ul} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          Bullets
        </button>
        <button type="button" className={btn(state?.ol)} aria-pressed={!!state?.ol} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
          Numbers
        </button>
        <button type="button" className={btn(state?.quote)} aria-pressed={!!state?.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
          Quote
        </button>
        <button
          type="button"
          className={btn(state?.link)}
          aria-pressed={!!state?.link}
          aria-expanded={linkOpen}
          onClick={() => {
            setLinkUrl((editor.getAttributes("link").href as string | undefined) ?? "");
            setLinkOpen((v) => !v);
          }}
        >
          Link
        </button>
        <label className={cx(toolbarBtn, "cursor-pointer", uploading && "opacity-50")}>
          {uploading ? "Uploading…" : "Image"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              void pickImage(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <button type="button" className={toolbarBtn} disabled={!state?.canUndo} onClick={() => editor.chain().focus().undo().run()}>
          Undo
        </button>
        <button type="button" className={toolbarBtn} disabled={!state?.canRedo} onClick={() => editor.chain().focus().redo().run()}>
          Redo
        </button>
      </div>

      {linkOpen && (
        <div className="flex flex-wrap items-end gap-2 border-b border-border bg-white p-3">
          <div className="min-w-0 flex-1">
            <label htmlFor="link-url" className="block text-xs font-semibold text-ink">
              Link address (leave empty to remove the link)
            </label>
            <input id="link-url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://" className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm" />
          </div>
          <button type="button" className={toolbarBtn} onClick={applyLink}>
            Apply link
          </button>
        </div>
      )}

      {imageUrl && (
        <div className="flex flex-wrap items-end gap-3 border-b border-border bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of a just-uploaded image */}
          <img src={imageUrl} alt="" className="h-16 w-24 rounded-md object-cover" />
          <div className="min-w-0 flex-1">
            <label htmlFor="image-alt" className="block text-xs font-semibold text-ink">
              Describe this image (required)
            </label>
            <input id="image-alt" value={imageAlt} onChange={(e) => setImageAlt(e.target.value)} maxLength={200} className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm" />
          </div>
          <button type="button" className={toolbarBtn} onClick={insertImage}>
            Insert image
          </button>
          <button type="button" className={toolbarBtn} onClick={() => setImageUrl(null)}>
            Cancel
          </button>
        </div>
      )}

      {note && (
        <p role="alert" className="border-b border-border bg-red-50 px-4 py-2 text-sm text-red-800">
          {note}
        </p>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
