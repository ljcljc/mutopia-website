import { afterEach, expect, it, vi } from "vitest";
import { uploadMedicalVisitDocument } from "./api";

vi.mock("./encryption", () => ({
  getEncryptedItem: async () => crypto.randomUUID(),
  saveEncryptedItem: vi.fn(),
  removeEncryptedItem: vi.fn(),
}));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: { getState: () => ({}) } }));
afterEach(() => { vi.unstubAllGlobals(); });

const file = new File(["scan"], "scan.png", {type: "image/png"});
const saved = {id: 42, filename: file.name, content_type: file.type, size_bytes: file.size};

function mockUpload(result: unknown, event = "load") {
  const open = vi.fn();
  const send = vi.fn();
  vi.stubGlobal("XMLHttpRequest", class extends EventTarget {
    upload = new EventTarget();
    status = 200;
    responseText = JSON.stringify(result);
    open = open;
    setRequestHeader = vi.fn();
    timeout = 0;
    send(body: FormData) {
      send(body, this.timeout);
      this.dispatchEvent(new Event(event));
    }
  });
  return {open, send};
}

it("requests content comparison on both first upload and manual retry", async () => {
  const {open, send} = mockUpload(saved);
  for (let round = 0; round < 2; round++) {
    await expect(uploadMedicalVisitDocument(7, file)).resolves.toEqual(saved);
    expect(open).toHaveBeenLastCalledWith("POST", expect.stringMatching(/\/api\/medical\/visits\/7\/documents\?deduplicate=true$/));
    expect(send.mock.calls[round][0].get("file").name).toBe(file.name);
    expect(send.mock.calls[round][1]).toBe(60000);
  }
  expect(send).toHaveBeenCalledTimes(2);
});

it.each([null, {id: -1}, {size_bytes: 3}, {filename: ""}, {content_type: "text/plain"}])(
  "does not acknowledge an incomplete or inconsistent response %j", async override => {
    mockUpload(override && {...saved, ...override});
    await expect(uploadMedicalVisitDocument(7, file)).rejects.toThrow("Invalid clinic document confirmation");
  }
);

it("never replays a timed-out upload without a new user action", async () => {
  const {send} = mockUpload({}, "timeout");
  await expect(uploadMedicalVisitDocument(7, file)).rejects.toThrow("Upload timed out");
  expect(send).toHaveBeenCalledTimes(1);
});
