export type ReplyIntent = "stop" | "start" | "help" | "negative" | "booked" | "unclear" | "pricing" | "general";

const STOP_EXACT = /^(stop|stopall|stop all|unsubscribe|cancel|end|quit|optout|opt out|revoke)$/;
const STOP_PHRASE = /\b(stop texting|stop messaging|remove me|take me off|do not (text|contact)|don'?t (text|contact)|unsubscribe|lose my number)\b/;
const START_EXACT = /^(start|unstop|yes start)$/;
const HELP_EXACT = /^(help|info)$/;
const NEGATIVE = /\b(not interested|no thanks|no thank you|wrong number|not a fit|we'?re (good|all set)|we are (good|all set)|all set|not looking|no longer|pass on this)\b/;
const BOOKED = /\b(just booked|booked|scheduled|grabbed a (time|spot)|picked a time|see you (then|on the call|tomorrow))\b/;
const UNCLEAR = /^(no|nope|nah|maybe|k|ok|okay|\?+)$/;
const PRICING = /(\bprice\b|\bpricing\b|\bcost\b|\bcosts\b|how much|\bfees?\b|\bcharge\b|\brates?\b|\bpay\b|\$)/;

export function classifyReply(raw: string): ReplyIntent {
  const text = raw.toLowerCase().replace(/[\u2018\u2019]/g, "'").trim();
  const bare = text.replace(/[.!\s]+$/g, "").replace(/^[\s"']+|[\s"']+$/g, "");
  if (STOP_EXACT.test(bare) || STOP_PHRASE.test(text)) return "stop";
  if (START_EXACT.test(bare)) return "start";
  if (HELP_EXACT.test(bare)) return "help";
  if (NEGATIVE.test(text)) return "negative";
  if (BOOKED.test(text)) return "booked";
  if (UNCLEAR.test(bare) || !bare) return "unclear";
  if (PRICING.test(text)) return "pricing";
  return "general";
}
