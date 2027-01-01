import { useSiteText } from "@/i18n/language";
import { useEffect, useId, useRef, useState } from "react";
import { BellRing, CalendarHeart, SlidersHorizontal, Tags, X } from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/components/auth/authStore";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { http, HttpError } from "@/lib/http";

const endpoint = "/api/messages/digest-preferences";
// Both entry points can reopen while an earlier save is still in flight.
// Wait only for this owner, then ask the server for the authoritative state.
const pendingSaves = new Map<string, Promise<unknown>>();

type Options = {
  owner_id: string;
  revision: number;
  marketing_allowed: boolean;
  care_weeks: number;
  offer_weeks: number;
  start_hour: number;
};

function verified(value: Options, owner: string) {
  if (
    !owner ||
    value?.owner_id !== owner ||
    !Number.isInteger(value.revision) ||
    value.revision < 0 ||
    typeof value.marketing_allowed !== "boolean" ||
    ![0, 2, 4].includes(value.care_weeks) ||
    ![0, 2, 4].includes(value.offer_weeks) ||
    ![0, 9, 13, 18].includes(value.start_hour)
  ) {
    throw new Error("Invalid notification settings");
  }
  return value;
}

const loadError = "We couldn’t load your settings. Try again.";
const changedElsewhere = "These settings changed elsewhere. Reload them before making changes.";

function sameSettings(a: Options, b: Options) {
  return a.owner_id === b.owner_id && a.revision === b.revision &&
    a.marketing_allowed === b.marketing_allowed && a.care_weeks === b.care_weeks &&
    a.offer_weeks === b.offer_weeks && a.start_hour === b.start_hour;
}

const selectStyle =
  "mt-1.5 block min-h-11 w-full rounded-xl border border-[#CFDFD3] bg-white px-3 text-base text-[#234732] outline-offset-2 focus-visible:outline-[#377651] sm:text-sm";
const channels = [
  {
    key: "care_weeks",
    name: "Care Summary",
    icon: CalendarHeart,
    detail:
      "A look at your pets’ last 14 days, when there’s something new to share.",
  },
  {
    key: "offer_weeks",
    name: "For You",
    icon: Tags,
    detail: "A selection of Local Offers that match your pets and interests.",
  },
] as const;

function DigestForm({ owner, close }: { owner: string; close: () => void }) {
  const tx = useSiteText();
  const channelId = useId();
  const [options, setOptions] = useState<Options | null>(null);
  const [stored, setStored] = useState<Options | null>(null);
  const [managing, setManaging] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const manageButton = useRef<HTMLButtonElement>(null);
  const wasManaging = useRef(false);
  const [read, setRead] = useState<"load" | "away" | "check" | null>("load");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const previous = useRef({ care_weeks: 2, offer_weeks: 2 });
  const active = useRef(false);

  useEffect(() => {
    if (managing) heading.current?.focus();
    else if (wasManaging.current) manageButton.current?.focus();
    wasManaging.current = managing;
  }, [managing]);

  useEffect(() => {
    active.current = true;
    let away = false;
    const leave = () => {
      away = true;
      setRead("away");
    };
    const resume = () => {
      if (!away || document.hidden) return;
      away = false;
      setRead("check");
    };
    const visibility = () => document.hidden ? leave() : resume();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", resume);
    return () => {
      active.current = false;
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", resume);
    };
  }, []);

  useEffect(() => {
    if (!read || read === "away" || saving || error) return;
    const ctrl = new AbortController();
    async function load() {
      const pending = pendingSaves.get(owner);
      // A lost response can still mean the write was committed. Never replay it.
      if (pending) await pending.catch(() => undefined);
      if (ctrl.signal.aborted) return;
      try {
        const { data } = await http.get<Options>(endpoint, { signal: ctrl.signal, cache: "no-store" });
        if (ctrl.signal.aborted) return;
        const saved = verified(data, owner);
        // Keep edits only if the server still has the same schedule and consent.
        // A stale consent confirmation must never become the opposite action.
        if (read === "check" && stored && options) {
          if (sameSettings(saved, stored)) return;
          if (managing || !sameSettings(options, stored) || saved.revision < stored.revision) {
            setError(changedElsewhere);
            return;
          }
        }
        previous.current = {
          care_weeks: saved.care_weeks || 2,
          offer_weeks: saved.offer_weeks || 2,
        };
        setStored(saved);
        setOptions(saved);
        setManaging(false);
      } catch {
        if (!ctrl.signal.aborted) setError(loadError);
      } finally {
        if (!ctrl.signal.aborted) setRead(null);
      }
    }
    void load();
    return () => ctrl.abort();
  }, [owner, read, stored, options, managing, saving, error]);

  async function save(kind: "schedule" | "marketing") {
    if (read || !options || !stored || pendingSaves.has(owner)) return;
    setSaving(true);
    const marketing = kind === "marketing";
    const expected = marketing
      ? { ...stored, marketing_allowed: !stored.marketing_allowed }
      : options;
    try {
      const request = http.put<Options>(
        marketing ? "/api/messages/marketing-consent" : endpoint,
        marketing
          ? {
              owner_id: owner,
              revision: stored.revision,
              allow_marketing: expected.marketing_allowed,
            }
          : options,
        { retry: 0, replayAfterRefresh: false }
      );
      pendingSaves.set(owner, request);
      const { data } = await request;
      if (!active.current) return;
      const saved = verified(data, owner);
      if (
        saved.revision !== expected.revision + 1 ||
        saved.care_weeks !== expected.care_weeks ||
        saved.offer_weeks !== expected.offer_weeks ||
        saved.start_hour !== expected.start_hour ||
        saved.marketing_allowed !== expected.marketing_allowed
      )
        throw new Error("Unconfirmed save");
      if (marketing) {
        // Keep pending schedule edits local. The separate consent request never
        // sends them and a paused For You schedule stays paused.
        setStored(saved);
        setOptions({
          ...options,
          revision: saved.revision,
          marketing_allowed: saved.marketing_allowed,
          offer_weeks: !saved.marketing_allowed && options.offer_weeks > 0
            ? saved.offer_weeks : options.offer_weeks,
        });
        setManaging(false);
        toast.success(tx("Marketing preferences updated."));
        return;
      }
      toast.success(tx("Notification settings saved."));
      close();
    } catch (reason) {
      if (!active.current) return;
      setError(
        reason instanceof HttpError && reason.status === 409
          ? changedElsewhere
          : "We couldn’t confirm your changes. Reload to check what was saved."
      );
    } finally {
      pendingSaves.delete(owner);
      if (active.current) setSaving(false);
    }
  }

  if (error)
    return (
      <div className="space-y-3 text-sm">
        <p role="alert">{tx(error)}</p>
        <button
          type="button"
          className="min-h-11 font-bold text-[#316443] underline"
          onClick={() => {
            setRead(error === loadError && stored ? "check" : "load");
            setError("");
          }}
        >
          {tx("Reload settings")}
        </button>
      </div>
    );
  if (!options || read)
    return (
      <p role="status" className="py-4 text-sm">
        {tx("Loading your preferences…")}
      </p>
    );
  if (managing && stored) {
    const stopping = stored.marketing_allowed;
    const discardFrequency = stopping && options.offer_weeks > 0 && options.offer_weeks !== stored.offer_weeks;
    const dirty = options.care_weeks !== stored.care_weeks ||
      (!discardFrequency && options.offer_weeks !== stored.offer_weeks) || options.start_hour !== stored.start_hour;
    return (
      <section className="space-y-4 text-sm leading-6 text-[#365641]">
        <h3 ref={heading} tabIndex={-1} className="font-bold text-[#245237] outline-none">
          {tx("Manage marketing messages")}
        </h3>
        <p>{stopping
          ? tx("This stops promotions from Mutopia by email and push notification, including For You picks in your inbox. You can still browse Local Offers.")
          : tx("Allow Mutopia to send you promotions by email, push notification and in your inbox? You can opt out here anytime.")}</p>
        {!stopping && <p>{stored.offer_weeks === 0
          ? tx("For You will stay off until you turn it on.")
          : stored.offer_weeks === 4
            ? tx("You’ll be eligible for For You picks every 4 weeks.")
            : tx("You’ll be eligible for For You picks every 2 weeks.")}</p>}
        <p>{tx("Your Care Summary, reminders and booking updates won’t change.")}</p>
        {discardFrequency && <p>{tx("Turning off marketing discards your unsaved For You frequency.")}</p>}
        {dirty && <p>{tx("Save your schedule separately after this change.")}</p>}
        <div className="grid gap-2">
          <button type="button" disabled={saving} onClick={() => void save("marketing")}
            className="min-h-12 rounded-xl bg-[#2F6947] px-4 py-3 font-bold text-white hover:bg-[#245237] disabled:opacity-60">
            {saving ? tx("Saving…") : stopping ? tx("Stop marketing messages") : tx("Allow marketing messages")}
          </button>
          <button type="button" disabled={saving} onClick={() => setManaging(false)}
            className="min-h-11 rounded-xl border border-[#CFDFD3] px-4 font-bold text-[#245237]">
            {tx("Cancel")}
          </button>
        </div>
      </section>
    );
  }
  const enabled =
    options.care_weeks > 0 ||
    (options.marketing_allowed && options.offer_weeks > 0);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save("schedule");
      }}
      className="space-y-4"
    >
      <fieldset disabled={saving} className="min-w-0 space-y-3">
        {channels.map(({ key, name, detail, icon: Icon }) => {
          const blocked = key === "offer_weeks" && !options.marketing_allowed;
          const on = !blocked && options[key] > 0;
          return (
            <div
              key={key}
              className="rounded-2xl border border-[#DBE8DC] bg-[#F6FAF5] px-4 py-3"
            >
              <div className="relative flex items-center">
                <label
                  htmlFor={`${channelId}-${key}`}
                  className="flex min-h-11 w-full items-center gap-2 pr-12 text-[15px] font-bold text-[#245237]"
                >
                  <Icon aria-hidden="true" size={18} className="shrink-0" />
                  {tx(name)}
                </label>
                <Switch
                  id={`${channelId}-${key}`}
                  aria-label={tx(name)}
                  checked={on}
                  disabled={blocked || saving}
                  className="absolute right-0 h-[22px] w-[38px] data-[state=checked]:border-[#32734B] data-[state=checked]:bg-[#32734B]"
                  onCheckedChange={(checked) => {
                    if (!checked) previous.current[key] = options[key];
                    setOptions({
                      ...options,
                      [key]: checked ? previous.current[key] : 0,
                    });
                  }}
                />
              </div>
              <p className="mt-1 text-[13px] leading-5 text-[#506557]">
                {blocked
                  ? tx("Marketing messages are off for your account. You can still browse Local Offers.")
                  : tx(detail)}
              </p>
              {on && (
                <select
                  aria-label={key === "care_weeks"
                    ? tx("Care Summary frequency")
                    : tx("For You frequency")}
                  className={selectStyle}
                  value={options[key]}
                  onChange={(event) =>
                    setOptions({
                      ...options,
                      [key]: Number(event.target.value),
                    })
                  }
                >
                  <option value={2}>{tx("Every 2 weeks")}</option>
                  <option value={4}>{tx("Every 4 weeks")}</option>
                </select>
              )}
              {key === "care_weeks" && options.care_weeks === 4 && (
                <p className="mt-2 text-[13px] leading-5 text-[#506557]">
                  {tx("Each Care Summary still covers 14 days. Open Care History to review other dates.")}
                </p>
              )}
            </div>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-x-3 text-[13px] text-[#506557]">
          <span role="status">{options.marketing_allowed
            ? tx("Marketing messages are on") : tx("Marketing messages are off")}</span>
          <button type="button" ref={manageButton} onClick={() => setManaging(true)}
            className="min-h-11 text-left font-bold text-[#316443] underline underline-offset-4">
            {tx("Manage marketing messages")}
          </button>
        </div>
        {enabled && (
          <label className="block text-sm font-bold text-[#245237]">
            {tx("Monday delivery · Vancouver time")}
            <select
              className={selectStyle + " font-normal"}
              value={options.start_hour}
              onChange={(event) =>
                setOptions({
                  ...options,
                  start_hour: Number(event.target.value),
                })
              }
            >
              <option value={0}>{tx("Default schedule")}</option>
              <option value={9}>{tx("Morning · after 9 am")}</option>
              <option value={13}>{tx("Afternoon · after 1 pm")}</option>
              <option value={18}>{tx("Evening · after 6 pm")}</option>
            </select>
          </label>
        )}
      </fieldset>
      <p className="text-xs leading-5 text-[#52695B]">
        {tx("You can always open reports and offers. Booking updates and care reminders won’t change.")}
      </p>
      <button
        type="submit"
        disabled={saving}
        className="min-h-12 w-full rounded-xl bg-[#2F6947] px-4 py-3 text-sm font-bold text-white hover:bg-[#245237] disabled:opacity-60"
      >
        {saving ? tx("Saving…") : tx("Save preferences")}
      </button>
    </form>
  );
}

function DigestDialog({ owner, compact }: { owner: string; compact: boolean }) {
  const tx = useSiteText();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={
            compact
              ? "mb-3 inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-xl border border-[#D7E6D9] bg-white px-3 text-sm font-semibold text-[#316443] hover:bg-[#F6FAF5]"
              : "mb-5 flex min-h-16 w-full items-center gap-3 rounded-2xl border border-[#D7E6D9] bg-white px-5 py-4 text-left text-[#316443] hover:bg-[#F6FAF5] sm:mb-6"
          }
        >
          {compact ? (
            <SlidersHorizontal size={16} aria-hidden="true" />
          ) : (
            <BellRing size={20} aria-hidden="true" />
          )}
          <span className="flex-1 font-bold">
            {tx("Notification settings")}
            {!compact && (
              <span className="mt-1 block text-xs font-normal text-[#52695B]">
                {tx("Care Summary and For You recommendations")}
              </span>
            )}
          </span>
          {!compact && <SlidersHorizontal size={18} aria-hidden="true" />}
        </button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[90dvh] flex-col gap-2 overflow-hidden rounded-3xl bg-white p-0 font-comfortaa text-[#224A33] sm:max-w-[440px]"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 pl-5 pr-3 pt-3 sm:pl-6">
          <DialogTitle className="min-w-0 text-xl font-bold">
            {tx("Notification settings")}
          </DialogTitle>
          <DialogClose
            aria-label={tx("Close")}
            className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-[#F6FAF5] focus-visible:outline-[#377651]"
          >
            <X size={20} aria-hidden="true" />
          </DialogClose>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6 sm:pb-6">
          <DialogDescription className="text-sm leading-5 text-[#506557]">
            {tx("Choose what appears in your Mutopia inbox. Care and offers arrive on alternate Mondays.")}
          </DialogDescription>
          {open && <DigestForm owner={owner} close={() => setOpen(false)} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DigestSettings({ compact = false }: { compact?: boolean }) {
  const owner = useAuthStore((state) => state.userInfo?.id);
  return owner ? (
    <DigestDialog key={owner} owner={owner} compact={compact} />
  ) : null;
}
