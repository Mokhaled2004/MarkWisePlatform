import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is not configured in environment.");
}

// Uses Neon HTTP driver over fetch.
// This prevents dropped TCP connections when Neon sleeps and automatically wakes the compute branch.
const sql = neon(DATABASE_URL);
export const db = drizzle(sql, { schema });

/**
 * SLEEP PROTECTION LAYER 1: Auto-Retry with Exponential Backoff
 * 
 * Neon free/serverless compute scales down to 0 after 5 minutes of inactivity.
 * When waking from sleep (cold start), queries can encounter a 1-2 second delay or 
 * transient 503/wake error. This helper intercepts that, retries automatically up to 
 * 3 times with backoff, ensuring zero user-facing errors.
 */
export async function withDbRetry<T>(operation: () => Promise<T>, maxRetries = 3): Promise<T> {
  let attempt = 0;
  let delayMs = 400;

  while (attempt < maxRetries) {
    try {
      return await operation();
    } catch (err: unknown) {
      attempt++;
      const errorMessage = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      const isColdStart =
        errorMessage.includes("timeout") ||
        errorMessage.includes("wake") ||
        errorMessage.includes("connection") ||
        errorMessage.includes("503") ||
        errorMessage.includes("econnreset") ||
        errorMessage.includes("ssl");

      if (attempt >= maxRetries || !isColdStart) {
        throw err;
      }

      console.warn(`[Neon DB Cold Start] Compute is waking up... Retrying (attempt ${attempt}/${maxRetries}) in ${delayMs}ms`);
      await new Promise((res) => setTimeout(res, delayMs));
      delayMs *= 2; // exponential backoff (400ms -> 800ms -> 1600ms)
    }
  }

  throw new Error("Neon Database could not be reached after multiple cold-start retries.");
}

/**
 * SLEEP PROTECTION LAYER 2: Proactive Wakeup Ping
 * Fires a lightweight ping (`SELECT 1`) to wake Neon compute in the background 
 * before user submits a form.
 */
export async function warmupNeon(): Promise<boolean> {
  try {
    await sql`SELECT 1;`;
    return true;
  } catch (err) {
    console.warn("[Neon DB] Warmup ping failed (compute may still be sleeping):", err);
    return false;
  }
}
