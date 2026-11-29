/**
 * The app's pages: only its own scripts, styles, API and stored pictures. Inline styles are allowed for the widths
 * of progress bars; the page state is JSON, never run.
 */
export const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

/** A stored picture: displayed, never run, whatever the shop served. */
export const PICTURE_CSP = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";

/** Headers every response carries. Everything is private to the owner, so nothing is cached by shared caches. */
export const commonHeaders = (): Record<string, string> => ({
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
});

/** `response` with the common headers added, and `extra` over any it already had. */
export const withHeaders = (response: Response, extra: Record<string, string> = {}): Response => {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries({ ...commonHeaders(), ...extra })) headers.set(name, value);
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

/**
 * Whether a browser sent the request. Browsers add `Sec-Fetch-Site` to every request and `Origin` to every
 * cross-site POST, and pages can't remove either; programs such as MCP clients send neither.
 */
export const isFromBrowser = (request: Request): boolean =>
  request.headers.has("Sec-Fetch-Site") || request.headers.has("Origin");

/**
 * Whether a request that changes something came from the app's own pages. Access's cookie goes with cross-site
 * requests too, so a form on another site could otherwise post to the API.
 */
export const isSameOrigin = (request: Request): boolean => {
  const site = request.headers.get("Sec-Fetch-Site");
  if (site !== null) return site === "same-origin";
  const origin = request.headers.get("Origin");
  return origin !== null && origin === new URL(request.url).origin;
};
