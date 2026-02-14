import { ClobClient } from '@polymarket/clob-client';
import axios from 'axios';

// Interface for Gamma API Market Response (simplified)
interface GammaMarket {
  id: string;
  conditionId: string;
  slug: string;
  question: string;
  active: boolean;
  closed: boolean;
  endDate: string;
  clobTokenIds: string; // Stringified JSON array
}

export async function findBtc15mMarket(client: ClobClient): Promise<any | null> {
  console.log("Finding active BTC 15m market...");

  // 1. Calculate current 15m bucket
  const now = Math.floor(Date.now() / 1000);
  const m15 = 15 * 60;
  // The market slug format usually uses the *end* time or start time?
  // Based on user's test.js: `btc-updown-15m-1769623200`
  // And snippet: `const roundedSeconds = Math.floor(seconds / m15) * m15;`
  // The user's script calculated `roundedSeconds` which seems to match the slug suffix.
  // Let's replicate that logic.

  // However, we want the *current* active market. 
  // If we are at 14:05, the 14:00-14:15 market is active, or is it 14:15-14:30?
  // Usually Polymarket 15m markets resolve at the end of the period.
  // If it's "BTC Up/Down 15m - [Time]", we need to find the one that is currently trading.

  // Let's try to find potential slugs for the current and next bucket to be safe.
  const roundedSeconds = Math.floor(now / m15) * m15;
  const nextRounded = roundedSeconds + m15;

  // Based on test.js log: `1769625574692` (now) -> `1769623200` (bucket?), diff is large?
  // Wait, 1769625574 is year 2026.
  // The user provided `btc-updown-15m-1769624100`.
  // Let's search by query "btc-updown-15m" instead of exact slug to be more robust, 
  // and then filter for the one that is active and ending soonest but in future.

  try {
    const response = await axios.get('https://gamma-api.polymarket.com/markets', {
      params: {
        slug: "btc-updown-15m", // Partial match might not work on 'slug' param effectively if strict
        limit: 10,
        active: true,
        closed: false
      }
    });

    // If the API doesn't support partial slug search via query params effectively (it interacts with specific endpoints),
    // we might rely on the ClobClient or just construct candidate slugs.

    // Let's try constructing the specific slug as per user script which is a strong hint.
    // `btc-updown-15m-{timestamp}`

    const candidateSlugs = [
      `btc-updown-15m-${roundedSeconds}`,
      `btc-updown-15m-${nextRounded}`,
      `btc-updown-15m-${roundedSeconds - m15}` // Just in case
    ];

    for (const slug of candidateSlugs) {
      try {
        const url = `https://gamma-api.polymarket.com/markets?slug=${slug}`;
        const res = await axios.get(url);
        const data = res.data;

        if (Array.isArray(data) && data.length > 0) {
          const market = data[0] as GammaMarket;
          if (market.active && !market.closed) {
            console.log(`Found active market: ${market.slug} (${market.question})`);
            return market;
          }
        }
      } catch (e) {
        // Ignore 404s
      }
    }

    console.log("Could not find specific cached active market via strict slugs, falling back to ClobClient search...");

    // Fallback: Use ClobClient to search for "BTC Up Or Down" or similar
    let nextCursor = "";
    for (let i = 0; i < 3; i++) {
      const res: any = await client.getMarkets(nextCursor);
      for (const m of (res.data || [])) {
        if (m.active && !m.closed && (m.question || "").toLowerCase().includes("bitcoin up or down")) {
          // Check if it's 15m
          if ((m.slug || "").includes("15m")) {
            return m;
          }
        }
      }
      nextCursor = res.next_cursor;
      if (!nextCursor) break;
    }

  } catch (error) {
    console.error("Error finding market:", error);
  }

  return null;
}
