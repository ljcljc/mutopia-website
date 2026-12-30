import { useSiteText } from "@/i18n/language";
import { HttpError } from "@/lib/http";
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type CSSProperties,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useAuthStore } from "@/components/auth/authStore";
import { LoginModal } from "@/components/auth/LoginModal";
import {
  card,
  action,
  plain,
  fetchData,
  issue,
  type Dashboard,
  type Place,
  type Act,
} from "./requests";
import { RequestCards } from "./RequestCards";
import { NewRequest } from "./NewRequest";
import { PriceBook } from "./PriceBook";

type Snapshot = { data: Dashboard };

function SalonRequest({ snapshot, owner, run, claimId, initialPet }: {
  snapshot: Snapshot;
  owner: string;
  run: Act;
  claimId: number;
  initialPet?: number;
}) {
  const tx = useSiteText();
  const [directory, setDirectory] = useState<{
    snapshot: Snapshot;
    places?: Place[];
    failed: boolean;
  }>();
  // A directory outage must not block existing bookings, quotes or provider setup.
  useEffect(() => {
    let active = true;
    const current = () => active && useAuthStore.getState().userInfo?.id === owner;
    void fetchData<Place[]>("locations")
      .then((places) => {
        if (!Array.isArray(places)) throw new Error("Invalid location list");
        if (current()) setDirectory({ snapshot, places, failed: false });
      })
      .catch(() => {
        if (current()) setDirectory((old) => ({ snapshot, places: old?.places, failed: true }));
      });
    return () => { active = false; };
  }, [snapshot, owner]);

  const pending = !directory || directory.snapshot !== snapshot;
  const blocked = pending || directory.failed;
  return (
    <>
      {pending ? (
        <p role="status">{tx("Loading salons and studios…")}</p>
      ) : directory.failed && (
        <section className={card} role="alert">
          <p>{tx("We couldn’t load the salon and studio list. Try again to see available locations.")}</p>
          <button type="button" className={plain}
            onClick={() => void run(async () => "", undefined, "refresh")}>
            {tx("Try again")}
          </button>
        </section>
      )}
      {/* Retain an in-progress visit but never submit against a stale directory. */}
      {directory?.places && (
        <fieldset className="min-w-0" hidden={blocked} disabled={blocked}>
          <NewRequest data={snapshot.data} places={directory.places} run={run}
            visit initialPet={initialPet} claimId={claimId} />
        </fieldset>
      )}
    </>
  );
}

function Workspace({ owner }: { owner: string }) {
  const tx = useSiteText();
  const [params, setParams] = useSearchParams();
  const [snapshot, set] = useState<Snapshot | null>(null);
  const data = snapshot?.data;
  const [busy, working] = useState(false);
  const [error, fail] = useState("");
  const [status, say] = useState("");
  const mounted = useRef(true);
  const saving = useRef(false);
  const rev = useRef(0);
  const go = (tab: string) => {
    setParams({ tab });
    window.scrollTo(0, 0);
  };
  const refresh = useCallback(async () => {
    const current = ++rev.current;
    const d = await fetchData<Dashboard>("dashboard");
    if (
      mounted.current &&
      rev.current === current &&
      useAuthStore.getState().userInfo?.id === owner
    ) {
      set({ data: d });
      fail("");
    }
  }, [owner]);
  useEffect(() => {
    mounted.current = true;
    let disposed = false;
    void refresh().catch((e) => {
      if (!disposed && useAuthStore.getState().userInfo?.id === owner) fail(issue(e));
    });
    return () => {
      disposed = true;
      mounted.current = false;
    };
  }, [owner, refresh]);
  const run: Act = async (task, next, kind) => {
    const current = () => mounted.current && useAuthStore.getState().userInfo?.id === owner;
    if (saving.current || useAuthStore.getState().userInfo?.id !== owner)
      return;
    saving.current = true;
    working(true);
    fail("");
    say("");
    try {
      // A competing device can win, or the reply can be lost after commit.
      // Read back once without repeating a quote or booking action.
      let problem = "";
      const message = await task().catch((e: unknown) => {
        if (kind !== "request-action") throw e;
        problem = e instanceof HttpError && [403, 404, 409, 422].includes(e.status)
          ? issue(e)
          : "We couldn’t verify your action. Check the latest status before trying again.";
        return "";
      });
      if (!current()) return;
      if (kind !== "refresh") say(message);
      if (next) go(next);
      await refresh();
      if (!current()) return;
      if (kind === "refresh" && !visit) say(message);
      if (problem) {
        fail(problem);
        window.scrollTo(0, 0);
      }
    } catch (e) {
      if (!current()) return;
      if (kind === "request-action") {
        set(null);
      }
      fail(kind ? "We couldn’t load the latest requests. Refresh the list to check the status." : issue(e));
      window.scrollTo(0, 0);
    } finally {
      working(false);
      saving.current = false;
    }
  };
  const tabs: Record<string, string> = {
    home: "At your door",
    visit: "Salon or studio",
    mine: "My requests",
    ...(data?.hosting ? { inbox: "Incoming", rates: "Services & prices" } : {}),
  };
  const requested = params.get("tab") ?? "home";
  const tab = Object.prototype.hasOwnProperty.call(tabs, requested)
    ? requested
    : "home";
  const visit = tab === "visit";
  const accent = tab === "home" || tab === "rates" ? "#AC4D10" : "#356845";
  return (
    <div
      className="min-h-[75vh] bg-[#FAF8F3] px-4 pt-8 pb-36 text-[#393932]"
      style={{ "--accent": accent } as CSSProperties}
    >
      <div className="mx-auto max-w-4xl space-y-5 [overflow-wrap:anywhere]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-bold text-xs uppercase tracking-[.16em] text-[var(--accent)]">
              {tx("Grooming · Metro Vancouver")}
            </p>
            <h1 className="mt-2 font-comfortaa text-2xl font-bold sm:text-3xl">
              {data ? tx(tabs[tab]) : tx("Grooming requests")}
            </h1>
          </div>
          <button
            type="button"
            className={plain}
            disabled={busy}
            aria-label={tx("Refresh requests")}
            onClick={() => void run(async () => "Requests updated.", undefined, "refresh")}
          >
            <RefreshCw size={17} />
            {!data && error && tx("Refresh requests")}
          </button>
        </div>
        {error && (
          <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">
            {tx(error)}
          </div>
        )}
        {status && (
          <div
            role="status"
            className="rounded-xl bg-[#E9F5E9] p-4 text-[#315B42]"
          >
            {tx(status)}
          </div>
        )}
        {!data && !error && (
          <p role="status">{tx("Loading your grooming information…")}</p>
        )}
        {data && (
          <>
            <nav
              className="flex gap-2 flex-wrap"
              aria-label={tx("Grooming requests")}
            >
              {Object.entries(tabs).map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  disabled={busy}
                  aria-current={key === tab ? "page" : undefined}
                  className={key === tab ? action : plain}
                  onClick={() => {
                    say("");
                    fail("");
                    go(key);
                  }}
                >
                  {tx(label)}
                  {key === "inbox" ? " (" + data.inbox.length + ")" : ""}
                </button>
              ))}
            </nav>
            <fieldset
              disabled={busy}
              className="space-y-5 min-w-0 [&_label]:font-medium [&_label]:text-sm [&_label]:min-w-0 [&_label:not(.flex,.inline-flex)]:block [&_input:not([type=checkbox],[type=file])]:block [&_input:not([type=checkbox],[type=file])]:w-full [&_input:not([type=checkbox],[type=file])]:min-w-0 [&_input:not([type=checkbox],[type=file])]:mt-1 [&_input:not([type=checkbox],[type=file])]:rounded-lg [&_input:not([type=checkbox],[type=file])]:bg-white [&_input:not([type=checkbox],[type=file])]:border [&_input:not([type=checkbox],[type=file])]:p-3 [&_select]:block [&_select]:w-full [&_select]:mt-1 [&_select]:rounded-lg [&_select]:border [&_select]:bg-white [&_select]:p-3 [&_textarea]:block [&_textarea]:w-full [&_textarea]:mt-1 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:p-3 [&_input]:accent-[var(--accent)]"
            >
              {visit && snapshot && (
                <SalonRequest key={params.toString()} snapshot={snapshot} owner={owner}
                  run={run} initialPet={Number(params.get("pet")) || undefined}
                  claimId={Number(params.get("claim"))} />
              )}
              {tab === "home" && (
                <NewRequest key={tab + params.toString()} data={data} places={[]} run={run}
                  visit={false} initialPet={Number(params.get("pet")) || undefined} claimId={0} />
              )}
              {tab === "rates" && (
                <PriceBook
                  data={data}
                  run={run}
                  key={data.provider?.revision ?? 0}
                />
              )}
              {(tab === "mine" || tab === "inbox") && (
                <RequestCards
                  key={tab}
                  inbox={tab === "inbox"}
                  data={data}
                  run={run}
                  go={go}
                />
              )}
            </fieldset>
          </>
        )}
        {data?.hosting && (
          <div className="flex flex-wrap gap-5 text-sm font-semibold text-[var(--accent)]">
            {data.travel && (
              <Link to="/groomer/dashboard">{tx("Groomer dashboard")}</Link>
            )}
            <Link to="/partner/workspace">{tx("Partner workspace")}</Link>
          </div>
        )}
        <Link to="/account/dashboard" className="block text-sm underline">
          {tx("My dashboard")}
        </Link>
      </div>
    </div>
  );
}

export default function RequestsPage() {
  const tx = useSiteText();
  const uid = useAuthStore((s) =>
    s.isResolvingUserInfo ? null : s.userInfo?.id
  );
  if (uid === null) return <p className="p-8">{tx("Checking your sign-in…")}</p>;
  if (!uid)
    return (
      <div className="mx-auto max-w-lg py-20">
        <div className={card}>
          <h1 className="font-comfortaa text-xl font-bold">
            {tx("Grooming requests")}
          </h1>
          <p>{tx("Sign in to choose a pet, request quotes or book a salon visit.")}</p>
          <LoginModal>
            <button className={plain}>{tx("Sign in or join")}</button>
          </LoginModal>
        </div>
      </div>
    );
  return <Workspace key={uid} owner={uid} />;
}
