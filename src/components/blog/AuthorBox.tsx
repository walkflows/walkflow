import Image from "next/image";
import Link from "next/link";
import { AuthorLinks } from "@/components/blog/AuthorLinks";
import { author, authorText } from "@/content/author";

/** Shown automatically at the end of every article. */
export function AuthorBox() {
  return (
    <aside aria-labelledby="author-box-name" className="rounded-[var(--radius-lg)] border border-white/10 bg-navy p-6 sm:p-7">
      <div className="flex flex-col items-start gap-5 sm:flex-row">
        <Image src={author.photo.src} alt={author.photo.alt} width={96} height={96} className="h-24 w-24 flex-none rounded-full border-2 border-orange object-cover" />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-orange-light">{authorText.boxEyebrow}</p>
          <h2 id="author-box-name" className="mt-1.5 text-lg leading-snug text-white">
            <Link href={author.path} className="transition-colors hover:text-orange">
              {author.heading}
            </Link>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/75">{author.bio}</p>
          <div className="mt-5">
            <AuthorLinks />
          </div>
          <Link href={author.path} className="mt-4 inline-block text-sm font-semibold text-orange underline-offset-4 hover:underline">
            {authorText.more} →
          </Link>
        </div>
      </div>
    </aside>
  );
}
