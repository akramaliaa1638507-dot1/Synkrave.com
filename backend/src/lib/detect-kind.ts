import type { BlueprintKind } from "../db/schema/blueprint-common";

/**
 * Works out what a person wants to build from the text of their prompt, before any credit is
 * spent. Pure and free: no database, no network, no AI. It counts weighted keyword matches for
 * five buckets (website, app, automation, agent, account) and decides:
 *
 *   website and app both mentioned          ->  website_app
 *   website plus sign-in or member words,
 *   no app words, website not outscored      ->  web_platform
 *   otherwise one clear winner               ->  that kind
 *   nothing found, or a tie         ->  null (the person is asked)
 *
 * The answer is advice only. The kind that is actually generated comes from the template the
 * client starts with, so this can never be used to get around a plan limit.
 */

export const MIN_DETECT_CHARS = 12;

type Bucket = "web" | "app" | "automation" | "agent" | "account";

interface Rule {
  bucket: Bucket;
  pattern: RegExp;
  weight: number;
}

/** "web app" and "web application" mean a website here, not a mobile app. */
const WEB_APP_PHRASE = /\b(web ?apps?|web applications?)\b/g;

/** People who are called agents, which are not AI agents. */
const HUMAN_AGENT = /\b(real estate|estate|travel|insurance|talent|shipping|letting) agents?\b/g;

const RULES: readonly Rule[] = [
  // Website (English, then Urdu and Hindi words)
  {
    bucket: "web",
    pattern: /\b(web ?sites?|web ?pages?|landing pages?|home ?page|portfolio|blog|online store|storefront|web ?shop|site)\b/g,
    weight: 1,
  },
  { bucket: "web", pattern: /(ویب سائٹ|ویبسائٹ|ویب سائیٹ|سائٹ|वेबसाइट|वेबसाईट|साइट)/g, weight: 1 },

  // Mobile app
  {
    bucket: "app",
    pattern: /\b(mobile apps?|mobile applications?|android|ios|iphone|ipad|react native|expo|play store|app store|apps?)\b/g,
    weight: 1,
  },
  { bucket: "app", pattern: /(ایپ|ایپلیکیشن|ऐप|एप्प|एप|ऐप्प)/g, weight: 1 },

  // Sign-in and stored data. Only counts together with website words, so "login" alone decides nothing.
  {
    bucket: "account",
    pattern: /\b(log ?in|sign ?in|sign ?up|members?|memberships?|user accounts?|accounts?|dashboards?|portals?|admin panel|database)\b/g,
    weight: 1,
  },
  { bucket: "account", pattern: /(لاگ ان|ممبر|اکاؤنٹ|लॉगिन|मेंबर|अकाउंट)/g, weight: 1 },

  // Automation
  { bucket: "automation", pattern: /\b(automat\w*|workflows?|zapier|n8n|make\.com|webhooks?)\b/g, weight: 2 },
  {
    bucket: "automation",
    pattern: /\b(whenever|every time|new (lead|order|form|email|submission)s?|slack|crm|google sheets|airtable)\b/g,
    weight: 1,
  },
  { bucket: "automation", pattern: /(آٹومیشن|خودکار|ऑटोमेशन|स्वचालित)/g, weight: 2 },

  // AI agent
  { bucket: "agent", pattern: /\b(ai agents?|ai assistants?|virtual assistants?)\b/g, weight: 2 },
  { bucket: "agent", pattern: /\b(agents?|chat ?bots?|bots?|assistants?|copilots?|receptionists?)\b/g, weight: 1 },
  { bucket: "agent", pattern: /(ایجنٹ|چیٹ بوٹ|اسسٹنٹ|एजेंट|चैटबॉट|असिस्टेंट)/g, weight: 1 },
];

const MAX_SCORE_PER_BUCKET = 4;

function scores(text: string): Record<Bucket, number> {
  const total: Record<Bucket, number> = { web: 0, app: 0, automation: 0, agent: 0, account: 0 };
  for (const rule of RULES) {
    const matches = text.match(rule.pattern);
    if (matches !== null) {
      total[rule.bucket] = Math.min(MAX_SCORE_PER_BUCKET, total[rule.bucket] + matches.length * rule.weight);
    }
  }
  return total;
}

export function detectKind(prompt: string): BlueprintKind | null {
  const text = prompt.toLowerCase().replace(WEB_APP_PHRASE, " website ").replace(HUMAN_AGENT, " ").trim();
  if (text.length < MIN_DETECT_CHARS) return null;

  const found = scores(text);
  if (found.web > 0 && found.app > 0) return "website_app";
  if (found.web > 0 && found.account > 0 && found.web >= found.automation && found.web >= found.agent) {
    return "web_platform";
  }

  const ranked: Array<[BlueprintKind, number]> = [
    ["website", found.web],
    ["app", found.app],
    ["automation", found.automation],
    ["agent", found.agent],
  ];
  const top = Math.max(...ranked.map(([, score]) => score));
  if (top === 0) return null;
  const winners = ranked.filter(([, score]) => score === top);
  return winners.length === 1 ? (winners[0] as [BlueprintKind, number])[0] : null;
}
