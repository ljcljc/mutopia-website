import { afterEach, describe, expect, it, vi } from "vitest";
import { sendCompanionChat } from "./api";
import { http } from "./http";

afterEach(() => vi.restoreAllMocks());

describe("Companion delivery", () => {
  const messages = [{ role: "user" as const, content: "Any indoor games?" }];
  const params = { petId: 2, messages, externalAiConsent: true };

  it("never posts without explicit consent", async () => {
    const post = vi.spyOn(http, "post").mockRejectedValue(new Error("unexpected request"));
    await expect(sendCompanionChat({ ...params, externalAiConsent: false })).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
  });

  it("waits for the provider once and keeps cancellation out of the message body", async () => {
    const data = { reply: "Try a puzzle toy.", saved: false };
    const post = vi.spyOn(http, "post").mockResolvedValue({ data } as never);
    const { signal } = new AbortController();
    await expect(sendCompanionChat({ ...params, signal })).resolves.toEqual(data);
    expect(post.mock.calls).toEqual([["/api/companion/chat",
      { pet_id: 2, messages, external_ai_consent: true },
      { timeout: 110_000, retry: 0, replayAfterRefresh: false, signal },
    ]]);
  });

  it.each([null, { reply: " ", saved: false }, { reply: "OK", saved: true }])(
    "rejects unusable responses without a retry (%j)", async data => {
      const post = vi.spyOn(http, "post").mockResolvedValue({ data } as never);
      await expect(sendCompanionChat(params)).rejects.toThrow("Pet Companion could not reply right now.");
      expect(post).toHaveBeenCalledTimes(1);
    },
  );
});
