// Keep an opaque checkout key per signed-in account and package in this tab.
// Never store a Checkout URL, user contact details or payment information.
type Attempt = { key: string; purchaseId?: number };
type Attempts = Record<string, Attempt>;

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
        (item.purchaseId !== undefined && !Number.isSafeInteger(item.purchaseId)))) {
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
    throw new Error("Cannot safely resume checkout. Check your browser’s site storage before continuing.");
  }
}

export function recordCheckout(account: string, pack: number, key: string, purchaseId: number) {
  const attempts = read(account);
  const current = attempts[pack];
  if (current?.key !== key || !Number.isSafeInteger(purchaseId) || purchaseId < 1 ||
      (current.purchaseId !== undefined && current.purchaseId !== purchaseId)) {
    throw new Error("Checkout details changed. Check your balance before continuing.");
  }
  save(account, { ...attempts, [pack]: { key, purchaseId } });
}

export function finishCheckout(account: string, purchaseId: number) {
  const attempts = read(account);
  const pack = Object.keys(attempts).find(id => attempts[id].purchaseId === purchaseId);
  if (pack !== undefined) {
    delete attempts[pack];
    save(account, attempts);
  }
}
