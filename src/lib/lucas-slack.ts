export type SlackConfig =
  | { mode: "bot"; token: string; channel: string }
  | { mode: "webhook"; url: string }
  | { mode: "off" };

export const LUCAS_CHANNEL_DEFAULT = "C0CRY68H1K6";

/** Bot token posts in threads; a webhook can only post to its channel. */
export function slackConfig(env: Record<string, string | undefined> = process.env): SlackConfig {
  const token = env.SLACK_BOT_TOKEN?.trim();
  if (token) return { mode: "bot", token, channel: env.SLACK_LUCAS_CHANNEL?.trim() || LUCAS_CHANNEL_DEFAULT };
  const url = env.SLACK_LUCAS_WEBHOOK_URL?.trim();
  if (url && /^https:\/\//.test(url)) return { mode: "webhook", url };
  return { mode: "off" };
}

export type SlackPostResult = { ok: true; ts: string | null; channel: string | null } | { ok: false; error: string };

export async function postToLucas(
  config: SlackConfig,
  text: string,
  threadTs: string | null,
  fetcher: typeof fetch = fetch,
): Promise<SlackPostResult> {
  if (config.mode === "off") return { ok: false, error: "Slack isn't connected" };
  try {
    if (config.mode === "bot") {
      const body: Record<string, string> = { channel: config.channel, text, unfurl_links: "false" };
      if (threadTs) body.thread_ts = threadTs;
      const res = await fetcher("https://slack.com/api/chat.postMessage", {
        method: "POST",
        headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; ts?: string; channel?: string } | null;
      if (!res.ok || !data?.ok) return { ok: false, error: data?.error || "HTTP " + res.status };
      return { ok: true, ts: data.ts ?? null, channel: data.channel ?? config.channel };
    }
    const res = await fetcher(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { ok: false, error: "HTTP " + res.status };
    return { ok: true, ts: null, channel: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "Network error" };
  }
}
