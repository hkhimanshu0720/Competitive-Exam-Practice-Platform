const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isTrustedMutationOrigin(
  method: string,
  origin: string | undefined,
  hasCookie: boolean,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  if (!STATE_CHANGING_METHODS.has(method.toUpperCase())) return true;
  if (!hasCookie && !origin) return true;
  return Boolean(origin && allowedOrigins.has(origin));
}
