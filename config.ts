// This file manages optional client-side environment variables for third-party services.
const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;

export const GOOGLE_API_KEY = env?.VITE_GOOGLE_API_KEY;
export const GOOGLE_CLIENT_ID = env?.VITE_GOOGLE_CLIENT_ID;
