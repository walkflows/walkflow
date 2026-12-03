/**
 * One safe line about a Supabase sign-in error, for the server log. Supabase messages can quote the address that was
 * typed, so anything shaped like an email is removed, line breaks are flattened and the length is bounded.
 */
export function describeAuthError(error: { name?: string; status?: number; code?: string; message?: string }): string {
  const clean = (value: unknown) =>
    String(value ?? "-")
      .replace(/[^\s"'<>()]+(@|%40)[^\s"'<>()]+/gi, "[email removed]")
      .replace(/\s+/g, " ")
      .slice(0, 300);
  return `name=${clean(error.name)} status=${clean(error.status)} code=${clean(error.code)} message=${clean(error.message)}`;
}
