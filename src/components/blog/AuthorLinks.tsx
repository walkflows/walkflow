import { author } from "@/content/author";

/** Profile links of the author, as pills on a dark background. */
export function AuthorLinks() {
  return (
    <ul className="flex flex-wrap gap-2" aria-label={`${author.name} elsewhere`}>
      {author.links.map((l) => (
        <li key={l.id}>
          <a href={l.href} target="_blank" rel="me noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white transition-[transform,border-color,color] duration-200 hover:-translate-y-0.5 hover:border-orange hover:text-orange motion-reduce:hover:translate-y-0">
            {l.label}
            <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
