// Keep an opaque checkout key per signed-in account and package in this tab.
// Never store a Checkout URL, user contact details or payment information.
type Attempt = { key: string; purchaseId?: number; statusOnly?: true };
type Attempts = Record<string, Attempt>;
const storageUnavailable = "Cannot safely resume checkout. Check your browser’s site storage before continuing.";

function storageKey(account: string) {
  return "mutopia:boost:attempts:" + account;
}

function read(account: string): Attempts {
  const raw = window.sessionStorage.getItem(storageKey(account));
  if (raw === null) return {};
  const value = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.values(value as Attempts).some(item =>
        typeof item?.key !== "string" || !item.key || item.key.length > 64 ||
        (item.purchaseId !== undefined && !Number.isSafeInteger(item.purchaseId)) ||
        (item.statusOnly !== undefined && (item.statusOnly !== true || !item.purchaseId)))) {
    throw new Error("Invalid saved checkout");
  }
  return value;
}

function save(account: string, attempts: Attempts) {
  if (Object.keys(attempts).length) {
    window.sessionStorage.setItem(storageKey(account), JSON.stringify(attempts));
  } else {
    window.sessionStorage.removeItem(storageKey(account));
  }
}

// A cancellation link identifies a receipt, never a new checkout. Only
// the original account and tab have the attempt needed to resume it.
export function savedCheckout(account: string, purchaseId: number) {
  try {
    const matches = Object.entries(read(account)).filter(([, value]) => value.purchaseId === purchaseId);
    if (matches.length !== 1) return null;
    const [id, value] = matches[0];
    const pack = Number(id);
    return Number.isSafeInteger(pack) && pack > 0 && String(pack) === id
      ? { pack, key: value.key, statusOnly: value.statusOnly } : null;
  } catch {
    return null;
  }
}

// A package rejected by the server stays read-only across refreshes until a
// terminal receipt clears the attempt. Never replace its original key.
export function restrictCheckout(account: string, pack: number, purchaseId: number) {
  try {
    const attempts = read(account);
    const attempt = attempts[pack];
    if (attempt?.purchaseId !== purchaseId) return;
    attempt.statusOnly = true;
    save(account, attempts);
  } catch {
    // The panel also keeps this restriction in memory if storage becomes unavailable.
  }
}

function otherPackageHasReceipt(attempts: Attempts, pack: number, id: number) {
  return Object.entries(attempts).some(([other, attempt]) => other !== String(pack) && attempt.purchaseId === id);
}

export function restrictedPurchase(account: string, pack: number) {
  try {
    const attempts = read(account);
    const attempt = attempts[pack];
    if (attempt?.purchaseId && (attempt.statusOnly || otherPackageHasReceipt(attempts, pack, attempt.purchaseId))) {
      return attempt.purchaseId;
    }
    return undefined;
  } catch {
    // checkoutKey separately rejects inaccessible storage before making a request.
    return undefined;
  }
}

export function checkoutKey(account: string, pack: number) {
  try {
    const attempts = read(account);
    if (attempts[pack]) return attempts[pack].key;
    const key = window.crypto.randomUUID();
    attempts[pack] = { key };
    save(account, attempts);
    return key;
  } catch {
    // Without a durable key a lost response could result in a second purchase.
    throw new Error(storageUnavailable);
  }
}

export function recordCheckout(account: string, pack: number, key: string, purchaseId: number) {
  let attempts: Attempts;
  try {
    attempts = read(account);
  } catch {
    throw new Error(storageUnavailable);
  }
  const current = attempts[pack];
  if (!current || current.key !== key || current.statusOnly || !Number.isSafeInteger(purchaseId) || purchaseId < 1 ||
      otherPackageHasReceipt(attempts, pack, purchaseId) ||
      (current.purchaseId !== undefined && current.purchaseId !== purchaseId)) {
    throw new Error("Checkout details changed. Check your balance before continuing.");
  }
  // A matching resume is already durable. Never rewrite it or clear a status-only hold.
  if (current.purchaseId === purchaseId) return;
  try {
    save(account, { ...attempts, [pack]: { key, purchaseId } });
  } catch {
    throw new Error(storageUnavailable);
  }
}

export function finishCheckout(account: string, purchaseId: number) {
  const attempts = read(account);
  const matches = Object.keys(attempts).filter(id => attempts[id].purchaseId === purchaseId);
  // A verified receipt does not tell us which of two conflicting keys is safe to clear.
  if (matches.length > 1) return false;
  if (matches.length === 1) {
    delete attempts[matches[0]];
    save(account, attempts);
  }
  return true;
}
