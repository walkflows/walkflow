/**
 * The first word of a typed name, for greeting people in emails ("Sam Tester" becomes "Sam").
 * Used for the Brevo FIRSTNAME field, so the tips emails say "Hi Sam," and not "Hi Sam Tester,".
 */
export function firstName(full: string): string {
  const word = full.trim().split(/\s+/)[0] ?? "";
  return word.slice(0, 60);
}
