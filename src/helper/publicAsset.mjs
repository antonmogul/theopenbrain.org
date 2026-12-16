/* global __PUBLIC_ASSET_VERSIONS__ */
// Plain Node import/export scripts work with the canonical, unversioned paths.
const versions =
  typeof __PUBLIC_ASSET_VERSIONS__ === "undefined"
    ? {}
    : __PUBLIC_ASSET_VERSIONS__;

// Apply at the point of display so editor records and filename lookups stay
// stable. Keep media fragments and replace any older hand-written version.
export function publicAsset(src, manifest = versions) {
  if (typeof src !== "string" || !src.startsWith("/publicAssets/")) return src;
  // A literal # in an on-disk filename (Trenholm_ID#4553) must be
  // escaped before the browser interprets it as a fragment.
  if (manifest[src])
    return (
      src.replaceAll("#", "%23").replaceAll("?", "%3F") + "?v=" + manifest[src]
    );
  const [path] = src.split(/[?#]/, 1);
  let version = manifest[path];
  if (!version && path.includes("%")) {
    try {
      version = manifest[decodeURIComponent(path)];
    } catch {
      return src;
    }
  }
  if (!version) return src;
  const fragment = src.indexOf("#");
  const end = fragment < 0 ? src.length : fragment;
  const params = new URLSearchParams(src.slice(path.length, end));
  params.set("v", version);
  return path + "?" + params + src.slice(end);
}
