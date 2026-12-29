import type { MessageOut } from "@/lib/api";
import type { useSiteText } from "@/i18n/language";

// Match the two server-generated templates only. Never translate a pet's name,
// other senders' content, or the cached message that read/delete actions use.
export function localizeDigest(message: MessageOut, tx: ReturnType<typeof useSiteText>): MessageOut {
  return digestPreview(message, tx) ?? message;
}

// Only these two exact internal destinations are shortcuts from the notification bell.
export function digestPreview(message: MessageOut, tx: ReturnType<typeof useSiteText>): MessageOut | null {
  if (message.channel !== "in_app" || message.type !== "benefit") return null;
  const { title, content, link_uri: uri, link_text: link } = message;
  if (
    uri?.match(/^\/account\/offers\?cycle=\d{4}-\d{2}-\d{2}$/) &&
    title === "Your Local Offers picks are ready" &&
    content === "See this fortnight’s picks while they’re available. You can save favourites for later." &&
    link === "See my picks"
  ) {
    return { ...message, title: tx(title), content: tx(content), link_text: tx(link) };
  }
  if (
    uri?.match(/^\/account\/reports\?pet_id=\d+&end_date=\d{4}-\d{2}-\d{2}$/) &&
    content === "Open Care History for your notes and upcoming reminders. Switch pets to see each summary." &&
    link === "Open Care History"
  ) {
    const single = title.match(/^(.+)'s two-week Care Summary is ready$/);
    const family = title.match(/^Your two-week Care Summary is ready for (\d+) pets$/);
    if (!single && !family) return null;
    return {
      ...message,
      title: single
        ? tx("{0}'s two-week Care Summary is ready", single[1])
        : tx("Your two-week Care Summary is ready for {0} pets", family?.[1]),
      content: tx(content),
      link_text: tx(link),
    };
  }
  return null;
}
