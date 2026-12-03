// Focused checks for the blog's HTML cleaner and helpers. Run: node scripts/test-blog.mjs
// (Node 24 runs the .ts files directly; these two files have no path-alias imports on purpose.)
import { cleanBlogHtml, cleanText } from "../src/lib/blog/sanitize.ts";
import { isValidSlug, readingTimeMinutes, slugify, stripHtml } from "../src/lib/blog/format.ts";

const BASE = "https://abcdefgh.supabase.co/storage/v1/object/public/blog-images/";
let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed++;
    if (detail !== undefined) console.log("      got:", detail);
  }
};
const clean = (html) => cleanBlogHtml(html, BASE);

// --- Cross-site scripting: everything dangerous must go
let out = clean('<p>Hi</p><script>alert(1)</script>');
check("script tag removed (with its code)", !out.includes("script") && !out.includes("alert"), out);
out = clean('<p onclick="x()" style="color:red">Hi</p>');
check("event and style attributes removed", out === "<p>Hi</p>", out);
out = clean('<a href="javascript:alert(1)">x</a>');
check("javascript: link neutralised", !out.includes("javascript"), out);
out = clean('<a href="data:text/html;base64,AAAA">x</a>');
check("data: link neutralised", !out.includes("data:"), out);
out = clean('<img src="x" onerror="alert(1)">');
check("image with onerror and foreign source removed", !out.includes("onerror") && !out.includes("<img"), out);
out = clean('<iframe src="https://evil.example"></iframe><object data="x"></object><embed src="x">');
check("iframe / object / embed removed", out === "", out);
out = clean('<h1>Big</h1><svg onload="x()"><circle/></svg><form action="/x"><input></form>');
check("h1, svg and form removed (text kept for h1)", !/<(h1|svg|form|input|circle)/.test(out), out);

// --- Images: only this project's bucket
out = clean(`<img src="${BASE}2026/a.webp" alt="A diagram">`);
check("bucket image kept with alt and lazy loading", out.includes(`src="${BASE}2026/a.webp"`) && out.includes('alt="A diagram"') && out.includes('loading="lazy"'), out);
out = clean('<img src="https://evil.example/a.png" alt="x">');
check("image from another website removed", out === "", out);
out = clean(`<img src="http://abcdefgh.supabase.co/storage/v1/object/public/blog-images/a.png" alt="x">`);
check("plain http image removed", out === "", out);
out = clean('<img src="https://abcdefgh.supabase.co.evil.example/storage/v1/object/public/blog-images/a.png" alt="x">');
check("look-alike host removed", out === "", out);
out = clean('<img src="//evil.example/a.png">');
check("protocol-relative image removed", out === "", out);

// --- Links
out = clean('<a href="https://example.com/page" target="_self">x</a>');
check("external link opens safely (noopener noreferrer, new tab)", out.includes('target="_blank"') && out.includes('rel="noopener noreferrer"'), out);
out = clean('<a href="/contact">x</a>');
check("same-site link kept without target", out === '<a href="/contact">x</a>', out);
out = clean('<a href="mailto:hello@example.com">x</a>');
check("mailto link kept", out.includes('href="mailto:hello@example.com"'), out);

// --- Allowed formatting survives
out = clean("<h2>T</h2><h3>S</h3><p><strong>b</strong> <em>i</em></p><ul><li>a</li></ul><ol><li>b</li></ol><blockquote>q</blockquote>");
check("headings, bold, italic, lists and quotes kept", ["<h2>", "<h3>", "<strong>", "<em>", "<ul>", "<ol>", "<blockquote>"].every((t) => out.includes(t)), out);
check("cleaning twice changes nothing (stable)", clean(out) === out, clean(out));

// --- Plain-text fields
check("cleanText strips tags", cleanText("<b>Hello</b> <script>x()</script>world", 50) === "Hello world", cleanText("<b>Hello</b> <script>x()</script>world", 50));
check("cleanText keeps a typed ampersand and angle bracket once (no double decoding)", cleanText("Tom & Jerry a < b", 50) === "Tom & Jerry a < b", cleanText("Tom & Jerry a < b", 50));
check("cleanText does not turn typed &lt; into <", cleanText("&amp;lt;", 50) === "&lt;", cleanText("&amp;lt;", 50));
check("cleanText limits length and collapses spaces", cleanText("  a   b  ", 3) === "a b" && cleanText("x".repeat(500), 10).length === 10);
check("cleanText ignores non-strings", cleanText(42, 10) === "" && cleanText(null, 10) === "");

// --- Slugs and reading time
check("slugify: spaces, accents, ampersand", slugify("Café & Co: 5 Tips!") === "cafe-and-co-5-tips", slugify("Café & Co: 5 Tips!"));
check("slugify trims hyphens and length", !slugify("--Hi--").startsWith("-") && slugify("a".repeat(200)).length <= 80);
check("isValidSlug accepts good, rejects bad", isValidSlug("my-post-2") && !isValidSlug("My-Post") && !isValidSlug("a--b") && !isValidSlug("-a") && !isValidSlug("a/b") && !isValidSlug(""));
check("stripHtml removes tags and scripts", stripHtml("<p>Hi <b>there</b></p><script>x</script>") === "Hi there", stripHtml("<p>Hi <b>there</b></p><script>x</script>"));
check("reading time: at least 1 minute, about 200 words a minute", readingTimeMinutes("<p>short</p>") === 1 && readingTimeMinutes(`<p>${"word ".repeat(1000)}</p>`) === 5);

console.log(failed === 0 ? "\nAll checks passed." : `\n${failed} check(s) FAILED.`);
process.exit(failed === 0 ? 0 : 1);
