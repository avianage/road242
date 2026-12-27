/**
 * Route handlers don't get the origin check that server actions have. Browsers always send
 * this header, so another site, or another app on my domain, can't post here for me.
 */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}
