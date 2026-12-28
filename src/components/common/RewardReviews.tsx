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

function ReviewForm({ wallet, entries, onSent, onCancel }: {
  wallet: RewardWallet;
  entries: Entry[];
  onSent: (item: RewardReview, created: boolean) => void;
  onCancel: () => void;
}) {
  const today = pacificDate.format(new Date());
  const [reason, setReason] = useState<Reason>("missing");
  const [day, setDay] = useState(today);
  const [selected, setSelected] = useState("");
  const [details, setDetails] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lastAttempt = useRef<RewardReviewRequest | null>(null);
  const canSend = details.trim() && (reason === "missing"
    ? day && day <= today
    : entries.some(item => String(item.id) === selected));

  async function send(event: FormEvent) {
    event.preventDefault();
    if (pending || !canSend) return;
    setPending(true);
    setError("");
    try {
      // Keep the same submission ID if the response was lost and the user retries.
      const payload = lastAttempt.current ?? {
        reason, details: details.trim(), request_id: crypto.randomUUID(),
        ...(reason === "missing" ? { activity_date: day } : { entry_id: Number(selected) }),
      };
      lastAttempt.current = payload;
      const { item, created } = await submitRewardReview(wallet, payload);
      onSent(item, created);
    } catch {
      setError("We couldn’t confirm your request. Your note is still here. Please try again.");
      setPending(false);
    }
  }

  return (
    <form className="mt-3" onSubmit={send} onChange={() => { lastAttempt.current = null; setError(""); }}>
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="mb-2 font-semibold">Request a review</legend>
        <label className="block">What happened?
          <select className={field} value={reason} onChange={e => setReason(e.target.value as Reason)}>
            {Object.entries(issues).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        {reason === "missing" ? (
          <label className="block">When did you earn it? (Pacific time)
            <input className={field} type="date" required max={today} value={day} onChange={e => setDay(e.target.value)} />
          </label>
        ) : entries.length ? (
          <label className="block">Which recent transaction?
            <select className={field} required value={selected} onChange={e => setSelected(e.target.value)}>
              <option value="">Choose a transaction</option>
              {entries.map(item => <option key={item.id} value={item.id}>{entryLabel(item)}</option>)}
            </select>
          </label>
        ) : <p>There’s no recent activity to select. If you expected a reward, choose “Missing reward”.</p>}
        <label className="block">What should we check?
          <textarea className={field} value={details} required maxLength={500} rows={3}
            placeholder={reason === "missing" ? "What did you do to earn the reward?" : "Tell us what you expected to see."}
            onChange={e => setDetails(e.target.value)} />
        </label>
        <p className="text-xs leading-5">Leave out medical, login and payment details. A review won’t automatically change your balance or issue a refund.</p>
        {error && <p role="alert" className="text-[#8E3628]">{error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button className="rounded-lg bg-[#285B40] px-4 py-3 font-semibold text-white disabled:opacity-60"
            type="submit" disabled={!canSend || pending}>{pending ? "Sending…" : "Send request"}</button>
          <button className={link} type="button" onClick={onCancel}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}

function AdjustmentNote({ item, wallet }: { item: RewardReview; wallet: RewardWallet }) {
  const unit = wallet === "points" ? "Paw Points" : "Boost Credits";
  const closed = item.status === "resolved" || item.status === "declined";
  let message: string;
  if (item.evidence === "matching_reversal" && item.entry_id) {
    message = `Your ${unit} history shows a reversal for the full amount of this entry. Cash refunds are tracked separately.`;
  } else if (item.evidence === "amount_mismatch" && item.entry_id) {
    message = `The ${unit} adjustment differs from the original amount. Please contact support with request #${item.id}.`;
  } else if (closed && item.evidence === "reply_only" && item.reply.trim()) {
    message = `There’s a reply on file. No matching ${unit} reversal was found.`;
  } else if (item.status === "resolved" && item.evidence === "missing_evidence") {
    message = `We couldn’t verify a ${unit} adjustment. If you expected one, contact support with request #${item.id}.`;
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
  const [expanded, setExpanded] = useState(false);
  const [writing, setWriting] = useState(false);
  const [items, setItems] = useState<RewardReview[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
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
        Need help with {wallet === "points" ? "Paw Points" : "Boost Credits"}?
        <ChevronDown size={16} aria-hidden className={`ml-auto ${expanded ? "rotate-180" : ""}`} />
      </button>
      <div hidden={!expanded} className="pb-3">
        {notice && <p role="status">{notice}</p>}
        {writing ? <ReviewForm wallet={wallet} entries={entries} onCancel={() => setWriting(false)}
          onSent={(item, created) => {
            setWriting(false);
            setNotice(created ? `Request #${item.id} sent. Check back here for our reply.` :
              `Request #${item.id} is already on file. No duplicate was created.`);
            void load();
          }} /> : (
          <button className={link} type="button" onClick={() => { setWriting(true); setNotice(""); }}>Request a review</button>
        )}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#D8E8D9]">
          <h3 className="font-semibold">Your requests</h3>
          <button className={link} type="button" disabled={loading} onClick={() => void load()}>Refresh</button>
        </div>
        {failed && <p role="alert">We couldn’t load your requests. Try refreshing.</p>}
        {!loading && !failed && !items.length && <p>No requests yet.</p>}
        <ul className="space-y-2">
          {items.map(item => (
            <li key={item.id} className="rounded-lg bg-white p-3 text-xs leading-5 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap justify-between gap-1 font-semibold">
                <span>#{item.id} · {issues[item.reason]}</span><span>{statuses[item.status]}</span>
              </div>
              <p>{item.activity_date}{item.entry_id && ` · Transaction #${item.entry_id}`}</p>
              <p className="mt-1 whitespace-pre-wrap">{item.details}</p>
              {item.reply && <p className="mt-2 whitespace-pre-wrap border-t pt-2"><strong>Mutopia reply</strong><br />{item.reply}</p>}
              <AdjustmentNote item={item} wallet={wallet} />
            </li>
          ))}
        </ul>
        {loading && <p role="status">Loading requests…</p>}
        {hasMore && !loading && <button type="button" className={link} onClick={() => void load(items[items.length - 1]?.id)}>Older requests</button>}
      </div>
    </section>
  );
}
