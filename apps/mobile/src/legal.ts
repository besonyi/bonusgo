/**
 * Where the terms and the privacy policy are published, set per build (`EXPO_PUBLIC_TERMS_URL`).
 * Until there is one, the sign-in line and the profile row that open it are not shown.
 */
export function termsUrl(): string | null {
  return process.env.EXPO_PUBLIC_TERMS_URL || null;
}
