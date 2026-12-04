import { afterEach, describe, expect, it, vi } from "vitest";
import { ArenaDraft } from "./arena-draft";

afterEach(() => vi.useRealTimers());

describe("Arena serialized autosave", () => {
  it("debounces and sends the newest text", async () => {
    vi.useFakeTimers();
    const send = vi.fn(async (sql: string) => ({ data: { sql, revision: 1 } }));
    const draft = new ArenaDraft("", 0, send, vi.fn());
    draft.edit("one"); draft.edit("two");
    await vi.advanceTimersByTimeAsync(650);
    expect(send).toHaveBeenCalledExactlyOnceWith("two", 0);
    expect(draft.state).toBe("Saved");
    draft.dispose();
  });

  it("serializes changes typed while a save is in flight", async () => {
    let finish!: (reply: { data: { sql: string; revision: number } }) => void;
    const send = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ data: { sql: "newer", revision: 2 } });
    const draft = new ArenaDraft("", 0, send, vi.fn());
    draft.edit("first");
    const flushed = draft.flush();
    draft.edit("newer");
    expect(send).toHaveBeenCalledTimes(1);
    finish({ data: { sql: "first", revision: 1 } });
    expect(await flushed).toBe(true);
    expect(send).toHaveBeenLastCalledWith("newer", 1);
    expect(draft.saved).toBe("newer");
    draft.dispose();
  });

  it("retries transient failures with the same revision", async () => {
    vi.useFakeTimers();
    const send = vi.fn().mockResolvedValueOnce({ status: 503, error: "Unavailable" })
      .mockResolvedValueOnce({ data: { sql: "query", revision: 4 } });
    const draft = new ArenaDraft("", 3, send, vi.fn());
    draft.edit("query");
    const flushed = draft.flush();
    await vi.advanceTimersByTimeAsync(500);
    expect(await flushed).toBe(true);
    expect(send.mock.calls).toEqual([["query", 3], ["query", 3]]);
    draft.dispose();
  });

  it("retains local text on conflict and never blindly overwrites the server", async () => {
    const send = vi.fn().mockResolvedValue({ status: 409, error: "Draft changed" });
    const draft = new ArenaDraft("server", 1, send, vi.fn());
    draft.edit("local");
    expect(await draft.flush()).toBe(false);
    expect(draft.text).toBe("local");
    expect(draft.revision).toBe(1);
    expect(draft.state).toBe("Failed");
    expect(send).toHaveBeenCalledTimes(1);
    draft.dispose();
  });
});
