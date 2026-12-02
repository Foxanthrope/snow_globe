// Is it snowing outside? Open-Meteo (open-meteo.com: free, no key) answers in about 400 bytes with the weather now.

/** Places to choose from: [latitude, longitude, name as written on the bar]. */
export const PLACES: Record<string, [number, number, string]> = {
  paris: [48.8566, 2.3522, "Paris"], lyon: [45.764, 4.8357, "Lyon"], toulouse: [43.6047, 1.4442, "Toulouse"], nice: [43.7102, 7.262, "Nice"],
  chamonix: [45.9237, 6.8694, "Chamonix"], brussels: [50.8503, 4.3517, "Bruxelles"], geneva: [46.2044, 6.1432, "Genève"],
  zurich: [47.3769, 8.5417, "Zürich"], london: [51.5074, -0.1278, "London"], dublin: [53.3498, -6.2603, "Dublin"],
  amsterdam: [52.3676, 4.9041, "Amsterdam"], berlin: [52.52, 13.405, "Berlin"], munich: [48.1351, 11.582, "München"],
  frankfurt: [50.1109, 8.6821, "Frankfurt"], vienna: [48.2082, 16.3738, "Wien"], innsbruck: [47.2692, 11.4041, "Innsbruck"],
  madrid: [40.4168, -3.7038, "Madrid"], barcelona: [41.3874, 2.1686, "Barcelona"], lisbon: [38.7223, -9.1393, "Lisboa"],
  rome: [41.9028, 12.4964, "Roma"], milan: [45.4642, 9.19, "Milano"], oslo: [59.9139, 10.7522, "Oslo"],
  stockholm: [59.3293, 18.0686, "Stockholm"], helsinki: [60.1699, 24.9384, "Helsinki"], reykjavik: [64.1466, -21.9426, "Reykjavík"],
  montreal: [45.5019, -73.5674, "Montréal"], quebec: [46.8139, -71.208, "Québec"], toronto: [43.6532, -79.3832, "Toronto"],
  newyork: [40.7128, -74.006, "New York"], chicago: [41.8781, -87.6298, "Chicago"], tokyo: [35.6762, 139.6503, "Tokyo"],
};

/** "48.85, 2.35" (or "48,85 2,35") as [lat, lon], or null. */
export function parsePosition(s: string): [number, number] | null {
  const nums = String(s).match(/-?\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length !== 2) return null;
  const lat = Number(nums[0].replace(",", ".")), lon = Number(nums[1].replace(",", "."));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return [lat, lon];
}

export function weatherUrl(lat: number, lon: number): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=weather_code,snowfall`;
}

/** 0: no snow, 1: light, 2: moderate, 3: heavy. */
export type Snowfall = 0 | 1 | 2 | 3;

/**
 * Reads Open-Meteo's answer: how hard it snows now, or null when the answer is not one (an error page, cut short).
 * Weather codes (WMO): 71/73/75 snow, 77 snow grains, 85/86 snow showers; snowfall in cm in the last 15 minutes.
 */
export function readSnow(text: unknown): Snowfall | null {
  if (typeof text !== "string" || text.length > 4000) return null;
  const cur = /"current"\s*:\s*\{([^{}]*)\}/.exec(text);
  if (!cur) return null;
  const code = /"weather_code"\s*:\s*(-?\d+)/.exec(cur[1]);
  const fall = /"snowfall"\s*:\s*(-?[\d.]+)/.exec(cur[1]);
  if (!code && !fall) return null;
  const c = code ? Number(code[1]) : -1;
  const cm = fall ? Number(fall[1]) : 0;
  if (c === 75 || c === 86 || cm >= 1) return 3;
  if (c === 73 || cm >= 0.3) return 2;
  if (c === 71 || c === 77 || c === 85 || cm > 0) return 1;
  return 0;
}
