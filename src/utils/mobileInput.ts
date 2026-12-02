/**
 * What a mobile-number field keeps from what was typed or pasted: digits only, an Indian
 * number's +91 or leading 0 dropped when there are more than 10 digits, then 10 at most.
 * "+91 98490 42187", "098490 42187" and "98490-42187" all give "9849042187".
 */
export function mobileInput(text: string): string {
  let d = text.replace(/\D/g, '');
  if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
  else if (d.length > 10 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
}

/**
 * What is wrong with a mobile number, in the words the forms show, or null when it is a valid
 * Indian mobile (10 digits starting with 6, 7, 8 or 9).
 */
export function mobileProblem(value: string): string | null {
  let d = value.replace(/\D/g, '');
  if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
  else if (d.length > 10 && d.startsWith('0')) d = d.slice(1);
  if (!d) return 'Enter your 10-digit mobile number';
  if (d.length > 10) return 'Enter only 10 digits';
  if (!/^[6-9]/.test(d)) return 'Indian mobile numbers start with 6, 7, 8 or 9';
  if (d.length < 10) return `Enter all 10 digits — ${d.length} entered`;
  return null;
}
