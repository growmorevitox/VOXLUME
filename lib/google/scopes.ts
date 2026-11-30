export const BASE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/calendar.events",
];
/** Requested only after the owner enables "Allow Uploads" (incremental consent). */
export const UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";

export const hasScope = (granted: string[] | undefined, s: string) => Boolean(granted?.includes(s));
