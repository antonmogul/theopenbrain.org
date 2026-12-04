/**
 * The address typed into the block editor's link field (OPENBRAIN-71), as
 * the reader will get it.
 *
 * A link in the book goes to a web page, an email address, a page of the
 * book (`/chapters`) or a place on the page (`#references`). A bare
 * `example.org/page` gets `https://`. Anything else that names a scheme
 * (`javascript:`, `data:`, `file:` …) is refused: the reader renders the
 * stored href as it is.
 *
 * Returns `{ href }` or `{ error }` (a sentence for the editor).
 */
export const LINK_HELP =
  "Use a web address (https://…), an email address (mailto:…), or a page of the book that starts with /.";

export function normalizeLinkHref(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return { error: "Type or paste the address to link to." };
  if (/\s/.test(text))
    return { error: `An address has no spaces. ${LINK_HELP}` };
  if (/^(https?:\/\/|mailto:)[^\s]+$/i.test(text)) return { href: text };
  // A page of the book or a place on this page; `//host` is another site.
  if (/^(\/(?!\/)|#)/.test(text)) return { href: text };
  // Any other scheme: `javascript:`, `data:`, `ftp://`, `//host` …
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith("//"))
    return { error: `That kind of address can't be a link here. ${LINK_HELP}` };
  // An email address typed without mailto:.
  if (/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(text))
    return { href: `mailto:${text}` };
  // A site typed without https://.
  if (/^[^\s/]+\.[a-z]{2,}([/?#].*)?$/i.test(text))
    return { href: `https://${text}` };
  return { error: `That doesn't look like an address. ${LINK_HELP}` };
}
