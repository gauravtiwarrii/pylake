export type DraftState = "Saved" | "Unsaved" | "Saving" | "Failed";
type Reply = { data?: { sql: string; revision: number }; error?: string; status?: number };
type Transport = (sql: string, revision: number) => Promise<Reply>;

/** One serialized save queue per attempt. Never advance a revision speculatively. */
export class ArenaDraft {
  text: string;
  saved: string;
  revision: number;
  state: DraftState = "Saved";
  error = "";
  private running: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(text: string, revision: number, private send: Transport,
    private changed: (state: DraftState, error: string) => void) {
    this.text = this.saved = text;
    this.revision = revision;
  }

  get dirty() { return this.text !== this.saved || this.running !== null; }

  private report(state: DraftState, error = "") {
    this.state = state;
    this.error = error;
    if (!this.disposed) this.changed(state, error);
  }

  edit(text: string) {
    this.text = text;
    clearTimeout(this.timer);
    this.report(this.running ? "Saving" : this.text === this.saved ? "Saved" : "Unsaved");
    this.timer = setTimeout(() => { void this.flush(); }, 650);
  }

  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.running) return this.running;
    this.running = this.drain();
    try { return await this.running; }
    finally { this.running = null; }
  }

  private async drain() {
    while (!this.disposed && this.text !== this.saved) {
      const snapshot = this.text, revision = this.revision;
      this.report("Saving");
      let response: Reply = {};
      for (let retry = 0; retry < 4; retry++) {
        try { response = await this.send(snapshot, revision); }
        catch { response = { status: 0, error: "Network connection failed." }; }
        if (response.data || (response.status && response.status < 500 && response.status !== 429)) break;
        if (retry < 3) await new Promise(resolve => setTimeout(resolve, 500 * 2 ** retry));
        if (this.disposed) return false;
      }
      if (!response.data) {
        this.report("Failed", response.error ?? "Draft could not be saved. Your local text is retained.");
        return false;
      }
      this.saved = response.data.sql;
      this.revision = response.data.revision;
    }
    this.report("Saved");
    return !this.disposed;
  }

  dispose() { this.disposed = true; clearTimeout(this.timer); }
}
