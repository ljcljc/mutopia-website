import { HttpError } from "@/lib/http";
import { useSiteText } from "@/i18n/language";
import { useRef, useState, type FormEvent } from "react";
import { useAuthStore } from "@/components/auth/authStore";
import { ChevronDown, MessageCircleQuestion } from "lucide-react";
import {
  getRewardReviews, submitRewardReview,
  type PointsLedgerEntryOut, type PartnerBoostBalanceOut,
  type RewardReview, type RewardReviewRequest, type RewardWallet,
} from "@/lib/api";

type Entry = PointsLedgerEntryOut | PartnerBoostBalanceOut["items"][number];
type Reason = RewardReview["reason"];
const issues = { missing: "Missing reward", amount: "Incorrect amount", unknown: "Unrecognized activity" };
const statuses = { submitted: "Submitted", reviewing: "In review", resolved: "Resolved", declined: "No adjustment" };
const pacificDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Vancouver" });
const field = "mt-1 block w-full min-w-0 rounded-lg border border-[#B8CCBE] bg-white p-2 text-base text-[#253C2D]";
const link = "min-h-10 font-semibold text-[#285B40] underline underline-offset-2 disabled:opacity-60";

function entryLabel(entry: Entry) {
  const delta = "points_delta" in entry ? entry.points_delta : entry.credits_delta;
  return `#${entry.id} · ${pacificDate.format(new Date(entry.created_at))} · ${delta > 0 ? "+" : ""}${delta} · ${entry.description}`;
}

function ReviewForm({ wallet, entries, onSent, onCancel, onRefresh }: {
  wallet: RewardWallet;
  entries: Entry[];
  onSent: (item: RewardReview, created: boolean) => void;
  onCancel: () => void;
  onRefresh: () => void;
}) {
  const tx = useSiteText();
  const today = pacificDate.format(new Date());
  const [reason, setReason] = useState<Reason>("missing");
  const [day, setDay] = useState(today);
  const [selected, setSelected] = useState("");
  const [details, setDetails] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"retry" | "conflict" | null>(null);
  const [unchanged, setUnchanged] = useState<RewardReview | null>(null);
  const lastAttempt = useRef<RewardReviewRequest | null>(null);
  const canSend = !unchanged && details.trim() && (reason === "missing"
    ? day && day <= today
    : entries.some(item => String(item.id) === selected));

  async function send(event: FormEvent) {
    event.preventDefault();
    if (pending || !canSend) return;
    setPending(true);
    setError(null);
    try {
      // Keep the same submission ID if the response was lost and the user retries.
      const payload = lastAttempt.current ?? {
        reason, details: details.trim(), request_id: crypto.randomUUID(),
        ...(reason === "missing" ? { activity_date: day } : { entry_id: Number(selected) }),
      };
      lastAttempt.current = payload;
      const { item, created } = await submitRewardReview(wallet, payload);
      // One open case per transaction. A successful response may only acknowledge the older note.
      if (!created && (item.reason !== payload.reason || item.details !== payload.details)) {
        setUnchanged(item);
        onRefresh();
        return;
      }
      onSent(item, created);
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        // The server rejected this ID. Never retry automatically with another ID.
        lastAttempt.current = null;
        setError("conflict");
        onRefresh();
      } else {
        setError("retry");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="mt-3" onSubmit={send} onChange={() => { lastAttempt.current = null; setError(null); }}>
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="mb-2 font-semibold">{tx("Request a review")}</legend>
        <label className="block">{tx("What happened?")}
          <select className={field} value={reason} onChange={e => {
            setReason(e.target.value as Reason);
            if (e.target.value === "missing") setUnchanged(null);
          }}>
            {Object.entries(issues).map(([key, title]) => <option key={key} value={key}>{tx(title)}</option>)}
          </select>
        </label>
        {reason === "missing" ? (
          <label className="block">{tx("When did you earn it? (Pacific time)")}
            <input className={field} type="date" required max={today} value={day} onChange={e => setDay(e.target.value)} />
          </label>
        ) : entries.length ? (
          <label className="block">{tx("Which recent transaction?")}
            <select className={field} required value={selected} onChange={e => { setSelected(e.target.value); setUnchanged(null); }}>
              <option value="">{tx("Choose a transaction")}</option>
              {entries.map(item => <option key={item.id} value={item.id}>{entryLabel(item)}</option>)}
            </select>
          </label>
        ) : <p>{tx("There’s no recent activity to select. If you expected a reward, choose “Missing reward”.")}</p>}
        <label className="block">{tx("What should we check?")}
          <textarea className={field} value={details} required maxLength={500} rows={3}
            placeholder={reason === "missing" ? tx("What did you do to earn the reward?") : tx("Tell us what you expected to see.")}
            onChange={e => setDetails(e.target.value)} />
        </label>
        <p className="text-xs leading-5">{tx("Leave out medical, login and payment details. A review won’t automatically change your balance or issue a refund.")}</p>
        {unchanged && (
          <div role="alert" className="rounded-lg bg-white p-3 [overflow-wrap:anywhere]">
            <p className="text-[#8E3628]">{tx("Request #{0} already covers this transaction. Your changes weren’t saved. Copy your note before closing.", unchanged.id)}</p>
            <p className="mt-2 font-semibold">{tx("Original request")} · {tx(issues[unchanged.reason])}</p>
            <p className="whitespace-pre-wrap">{unchanged.details}</p>
          </div>
        )}
        {error && <p role="alert" className="text-[#8E3628]">
          {error === "conflict"
            ? tx("This request wasn’t sent. Check your requests below before sending again.")
            : tx("We couldn’t confirm your request. Your note is still here. Please try again.")}
        </p>}
        <div className="flex flex-wrap items-center gap-4">
          <button className="rounded-lg bg-[#285B40] px-4 py-3 font-semibold text-white disabled:opacity-60"
            type="submit" disabled={!canSend || pending}>{pending ? tx("Sending…") : tx("Send request")}</button>
          <button className={link} type="button" onClick={onCancel}>{tx("Cancel")}</button>
        </div>
      </fieldset>
    </form>
  );
}

function AdjustmentNote({ item, wallet }: { item: RewardReview; wallet: RewardWallet }) {
  const tx = useSiteText();
  const unit = wallet === "points" ? tx("Paw Points") : tx("Boost Credits");
  const closed = item.status === "resolved" || item.status === "declined";
  let message: string;
  if (item.evidence === "matching_reversal" && item.entry_id) {
    message = tx("Your {0} history shows a reversal for the full amount of this entry. Cash refunds are tracked separately.", unit);
  } else if (item.evidence === "amount_mismatch" && item.entry_id) {
    message = tx("The {0} adjustment differs from the original amount. Please contact support with request #{1}.", unit, item.id);
  } else if (closed && item.evidence === "reply_only" && item.reply.trim()) {
    message = tx("There’s a reply on file. No matching {0} reversal was found.", unit);
  } else if (item.status === "resolved" && item.evidence === "missing_evidence") {
    message = tx("We couldn’t verify a {0} adjustment. If you expected one, contact support with request #{1}.", unit, item.id);
  } else {
    return null;
  }
  return <p className="mt-2 rounded-lg bg-[#F1F8F1] px-3 py-2 text-[#315B42]">{message}</p>;
}

type ReviewProps = { wallet: RewardWallet; entries: Entry[] };

export default function RewardReviews(props: ReviewProps) {
  const account = useAuthStore(state => state.userInfo?.id);
  return <WalletReviews key={JSON.stringify([account, props.wallet])} {...props} />;
}

function WalletReviews({ wallet, entries }: ReviewProps) {
  const tx = useSiteText();
  const [expanded, setExpanded] = useState(false);
  const [writing, setWriting] = useState(false);
  const [items, setItems] = useState<RewardReview[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<{ id: number; created: boolean } | null>(null);
  const sequence = useRef(0);

  async function load(before?: number) {
    const current = ++sequence.current;
    setLoading(true);
    setFailed(false);
    try {
      const page = await getRewardReviews(wallet, before);
      if (sequence.current !== current) return;
      setItems(previous => before ? [...previous, ...page.items] : page.items);
      setHasMore(page.has_more);
    } catch {
      if (sequence.current === current) setFailed(true);
    } finally {
      if (sequence.current === current) setLoading(false);
    }
  }

  return (
    <section className="mt-3 min-w-0 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] px-3 text-sm text-[#315B42]">
      <button type="button" className="flex w-full items-center gap-2 py-3 text-left font-semibold"
        aria-expanded={expanded} onClick={() => { if (!expanded) void load(); setExpanded(!expanded); }}>
        <MessageCircleQuestion size={17} aria-hidden />
        {tx("Need help with {0}?", wallet === "points" ? tx("Paw Points") : tx("Boost Credits"))}
        <ChevronDown size={16} aria-hidden className={`ml-auto ${expanded ? "rotate-180" : ""}`} />
      </button>
      <div hidden={!expanded} className="pb-3">
        {notice && <p role="status">{notice.created
          ? tx("Request #{0} sent. Check back here for our reply.", notice.id)
          : tx("Request #{0} is already on file. No duplicate was created.", notice.id)}</p>}
        {writing ? <ReviewForm wallet={wallet} entries={entries} onRefresh={() => void load()} onCancel={() => setWriting(false)}
          onSent={(item, created) => {
            setWriting(false);
            setNotice({ id: item.id, created });
            void load();
          }} /> : (
          <button className={link} type="button" onClick={() => { setWriting(true); setNotice(null); }}>{tx("Request a review")}</button>
        )}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#D8E8D9]">
          <h3 className="font-semibold">{tx("Your requests")}</h3>
          <button className={link} type="button" disabled={loading} onClick={() => void load()}>{tx("Refresh")}</button>
        </div>
        {failed && <p role="alert">{tx("We couldn’t load your requests. Try refreshing.")}</p>}
        {!loading && !failed && !items.length && <p>{tx("No requests yet.")}</p>}
        <ul className="space-y-2">
          {items.map(item => (
            <li key={item.id} className="rounded-lg bg-white p-3 text-xs leading-5 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap justify-between gap-1 font-semibold">
                <span>#{item.id} · {tx(issues[item.reason])}</span><span>{tx(statuses[item.status])}</span>
              </div>
              <p>{item.activity_date}{item.entry_id && (" " + tx("· Transaction #{0}", item.entry_id))}</p>
              <p className="mt-1 whitespace-pre-wrap">{item.details}</p>
              {item.reply && <p className="mt-2 whitespace-pre-wrap border-t pt-2"><strong>{tx("Mutopia reply")}</strong><br />{item.reply}</p>}
              <AdjustmentNote item={item} wallet={wallet} />
            </li>
          ))}
        </ul>
        {loading && <p role="status">{tx("Loading requests…")}</p>}
        {hasMore && !loading && <button type="button" className={link} onClick={() => void load(items[items.length - 1]?.id)}>{tx("Older requests")}</button>}
      </div>
    </section>
  );
}
