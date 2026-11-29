/**
 * Safely parse JSON from a fetch Response.
 * When the server returns "Internal Server Error" or other non-JSON, .json() throws.
 * Use this to avoid "Unexpected token 'I', \"Internal S\"... is not valid JSON" errors.
 */
export async function safeJson(res, fallback = null) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
}
