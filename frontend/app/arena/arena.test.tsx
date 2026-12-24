import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import EngineeringArenaPage from "./page";
import EngineeringArenaWorkspace from "./arena-workspace";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
vi.mock("@/components/account-menu", () => ({ ThemeButton: () => null, AccountMenu: () => null }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock("./arena-editor", () => ({ default: (props: { value: string; readOnly: boolean; language?: string; status?: React.ReactNode; onChange: (value: string) => void }) =>
  <><span>{props.status}</span><textarea aria-label={props.language === "json" ? "JSON solution" : "SQL solution"} value={props.value} disabled={props.readOnly} onChange={event => props.onChange(event.target.value)} /></> }));
afterEach(cleanup);
const mission = { slug: "payment-duplicate-audit", version: 1, title: "Audit payment references", category: "Data quality",
  difficulty: "Junior Engineer", xp_reward: 100, summary: "Find repeated references", business_context: "Finance needs an audit.",
  problem_statement: "Find repeated references.", acceptance_criteria: ["Return the required columns"],
  columns: [], rows: [], table: "payments", latest_attempt: null };
const draft = { id: "attempt-1", revision: 0, mission_slug: mission.slug, mission_version: 1,
  sql: "", status: "IN_PROGRESS", hint_level: 0 };

beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.includes("/catalog?")) return { data: { missions: [mission], total: 1, next_offset: null } };
    if (path.endsWith("/missions")) return { data: { missions: [mission], coming_soon: [] } };
    if (path.endsWith("/dashboard")) return { data: { rank: "Apprentice", engineer_level: 1, xp: 0,
      completed_missions: 0, active_missions: 0, recent_attempts: [], activity: [], recommendation: null } };
    if (path.endsWith("/attempts")) return { data: draft };
    if (path.endsWith("/jobs")) return { data: { id: "job-1", status: "QUEUED" } };
    if (path.endsWith("/jobs/job-1")) return { data: { status: "SUCCEEDED", result: { mode: "run", score: null, passed: null, columns: [], rows: [], criteria: {}, feedback: "Public example executed." } } };
    if (path.endsWith("/attempts/attempt-1") && !options?.method) return { data: { ...draft, sql: "SELECT * FROM payments", revision: 1 } };
    if (options?.method === "PATCH") {
      const body = JSON.parse(String(options.body));
      return { data: { ...draft, sql: body.sql, revision: body.revision + 1 } };
    }
    return { data: { mode: "run", score: null, passed: null, columns: ["payment_ref"], rows: [], criteria: {}, feedback: "Public example executed." } };
  });
});

it("labels completed work and keeps gated execution disabled", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  const completed = { ...draft, status: "COMPLETED", sql: "saved solution" };
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/missions")) return { data: { missions: [{ ...mission, latest_attempt: completed }], coming_soon: [], execution: { enabled: false, reason: "Execution awaits security acceptance." } } };
    if (path.endsWith("/attempts/attempt-1")) return { data: completed };
    return original(path, options);
  });
  render(<EngineeringArenaWorkspace slug={mission.slug} />);
  expect(await screen.findByText("Submitted solution, read only")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "SQL solution" })).toHaveValue("saved solution");
  expect(screen.getByText("Execution awaits security acceptance.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Run code" })).toBeDisabled();
});

it("a mission deep link does not restore an unrelated previous attempt", async () => {
  sessionStorage.setItem("arena-last-attempt", "unrelated-attempt");
  render(<EngineeringArenaWorkspace slug={mission.slug} />);
  expect(await screen.findByText("Starter preview")).toBeInTheDocument();
  expect(vi.mocked(api).mock.calls.some(([path]) => path.endsWith("/unrelated-attempt"))).toBe(false);
  expect(screen.getByRole("heading", { level: 1, name: mission.title })).toBeInTheDocument();
});

it("renders public dataset values and nulls", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/missions")) return { data: { missions: [{ ...mission, columns: [{ name: "reference", type: "VARCHAR", description: "Reference" }], rows: [["public-ref"], [null]] }], coming_soon: [] } };
    return original(path, options);
  });
  render(<EngineeringArenaWorkspace slug={mission.slug} />);
  fireEvent.click(await screen.findByRole("tab", { name: /Data/ }));
  const preview = await screen.findByRole("region", { name: "payments public dataset" });
  expect(preview).toHaveTextContent("public-ref");
  expect(preview).toHaveTextContent("NULL");
});

it("starts with an empty editor and distinguishes public execution from submission", async () => {
  render(<EngineeringArenaWorkspace slug={mission.slug} />);
  fireEvent.click(await screen.findByRole("button", { name: "Start mission" }));
  const editor = screen.getByRole("textbox", { name: "SQL solution" });
  await waitFor(() => expect(editor).not.toBeDisabled());
  expect(editor).toHaveValue("");
  fireEvent.change(editor, { target: { value: "SELECT * FROM payments" } });
  fireEvent.click(screen.getByRole("button", { name: "Run code" }));
  await screen.findByText("Public example executed.");
  const calls = vi.mocked(api).mock.calls;
  expect(calls.findIndex(([path, options]) => options?.method === "PATCH"))
    .toBeLessThan(calls.findIndex(([path]) => path.endsWith("/jobs")));
  expect(JSON.parse(String(calls.find(([path]) => path.endsWith("/jobs"))?.[1]?.body)).mode).toBe("run");
  expect(screen.getByRole("button", { name: "Run tests" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Submit solution" })).toBeEnabled();
});

it("shows an error with retry rather than invented zero statistics on load failure", async () => {
  vi.mocked(api).mockResolvedValue({ error: "Service unavailable", status: 503 });
  render(<EngineeringArenaPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
  expect(screen.getByRole("button", { name: /Try again|Retry/ })).toBeEnabled();
  expect(screen.queryByText(/ XP$/)).not.toBeInTheDocument();
});

it("shows an owner-scoped report from persisted assessment evidence", async () => {
  const completed = { ...draft, status: "COMPLETED", score: 100,
    feedback: { score: 100, passed: true, feedback: "Checks passed.", criteria: { protected_cases: true }, columns: [], rows: [] } };
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/missions")) return { data: { missions: [{ ...mission, latest_attempt: completed }], coming_soon: [] } };
    if (path.endsWith("/attempts/attempt-1/report")) return { data: {
      attempt_id: "attempt-1", status: "COMPLETED", mission: { title: mission.title, version: 1 },
      assessment: { score: 100, passed: true, feedback: "Checks passed.",
        criteria: { protected_cases: true }, evaluator_version: "sql-result-v2", assisted: false,
        fingerprint: "0123456789abcdef" }, xp_earned: 100, xp_policy: "Once per version", submitted_at: "2026-12-06T00:00:00Z",
    } };
    return original(path, options);
  });
  render(<EngineeringArenaWorkspace slug={mission.slug} />);
  fireEvent.click(await screen.findByRole("button", { name: "View evaluation report" }));
  const report = await screen.findByRole("region", { name: "Mission evaluation report" });
  expect(report).toHaveTextContent("Verified completion");
  expect(report).toHaveTextContent("100 XP earned");
  expect(report).toHaveTextContent("sql-result-v2");
  expect(vi.mocked(api).mock.calls.some(([path]) => path.endsWith("/attempts/attempt-1/report"))).toBe(true);
});

it("does not submit when saving the draft fails", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => options?.method === "PATCH"
    ? { error: "Draft changed", status: 409 } : original(path, options));
  render(<EngineeringArenaWorkspace slug={mission.slug} />);
  fireEvent.click(await screen.findByRole("button", { name: "Start mission" }));
  const editor = screen.getByRole("textbox", { name: "SQL solution" });
  await waitFor(() => expect(editor).not.toBeDisabled());
  fireEvent.change(editor, { target: { value: "SELECT * FROM payments" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit solution" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Draft changed");
  expect(editor).toHaveValue("SELECT * FROM payments");
  expect(vi.mocked(api).mock.calls.some(([path]) => path.endsWith("/jobs"))).toBe(false);
});

it("keeps the editor locked when opening a mission with a pending evaluation", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/missions")) return { data: { missions: [mission,
      { ...mission, slug: "queued-mission", title: "Queued mission", latest_attempt: { ...draft, id: "attempt-2" } }], coming_soon: [] } };
    if (path.endsWith("/attempts/attempt-2")) return { data: {
      ...draft, id: "attempt-2", mission_slug: "queued-mission", sql: "SELECT 1", pending_job_id: "job-2",
    } };
    if (path.endsWith("/jobs/job-2")) return { data: { status: "RUNNING", result: null } };
    return original(path, options);
  });
  render(<EngineeringArenaWorkspace slug="queued-mission" />);
  await screen.findByRole("button", { name: "Cancel evaluation" });
  expect(screen.getByRole("textbox", { name: "SQL solution" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Run code" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Submit solution" })).toBeDisabled();
});

it("searches the public catalog without replacing account-backed mission state", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.includes("/catalog?")) {
      const query = new URL(path, "http://test.local").searchParams.get("q");
      return { data: { missions: query === "nothing" ? [] : [mission], total: query === "nothing" ? 0 : 1, next_offset: null } };
    }
    return original(path, options);
  });
  render(<EngineeringArenaPage />);
  const search = await screen.findByRole("textbox", { name: "Search missions" });
  fireEvent.change(search, { target: { value: "nothing" } });
  expect(await screen.findByText("No missions match")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Audit payment references/ })).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Your record" })).toBeInTheDocument();
  expect(vi.mocked(api).mock.calls.some(([path]) => path.includes("/catalog?q=nothing"))).toBe(true);
});

it("moves through server-paginated mission results", async () => {
  const all = Array.from({ length: 16 }, (_, index) => ({ ...mission,
    slug: `mission-${index}`, title: `Mission ${index}` }));
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/missions")) return { data: { missions: all, coming_soon: [] } };
    if (path.includes("/catalog?")) {
      const offset = Number(new URL(path, "http://test.local").searchParams.get("offset"));
      return { data: { missions: all.slice(offset, offset + 15), total: 16, next_offset: offset === 0 ? 15 : null } };
    }
    return original(path, options);
  });
  render(<EngineeringArenaPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Next" }));
  expect(await screen.findByRole("link", { name: /Mission 15/ })).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("link", { name: /Mission 0/ })).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(await screen.findByRole("link", { name: /Mission 0/ })).toBeInTheDocument();
});

it("uses a JSON editor for configuration missions and links Academy mentoring", async () => {
  const configured = { ...mission, slug: "arena-m058", title: "Retry policy",
    evaluator_type: "pipeline-config-v1", starter_code: "{\"max_attempts\": 1}" };
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.includes("/catalog?")) return { data: { missions: [configured], total: 1, next_offset: null } };
    if (path.endsWith("/missions")) return { data: { missions: [configured], coming_soon: [] } };
    if (path.endsWith("/mentor")) return { data: { source: "course_guide", explanation: "Check the retry boundary.",
      question: "Which failures should stop?", academy: { course_slug: "intro", lesson_slug: "lifecycle",
        course_title: "Introduction", lesson_title: "Lifecycle" } } };
    return original(path, options);
  });
  render(<EngineeringArenaWorkspace slug={configured.slug} />);
  expect(await screen.findByRole("textbox", { name: "JSON solution" })).toHaveValue("{\"max_attempts\": 1}");
  fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
  fireEvent.click(screen.getByRole("tab", { name: "Help" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Ask mentor" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Ask mentor" }));
  expect(await screen.findByText("Check the retry boundary.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Read Lifecycle/ })).toHaveAttribute("href", "/academy/courses/intro/lessons/lifecycle");
});

it("uses a JSON editor for the published Parquet write-plan mission", async () => {
  const parquet = { ...mission, slug: "arena-m060", title: "Parquet Storage Optimization",
    evaluator_type: "parquet-artifact-v1", starter_code: "{\"compression\": \"snappy\"}" };
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.includes("/catalog?")) return { data: { missions: [parquet], total: 1, next_offset: null } };
    if (path.endsWith("/missions")) return { data: { missions: [parquet], coming_soon: [] } };
    return original(path, options);
  });
  render(<EngineeringArenaWorkspace slug={parquet.slug} />);
  expect(await screen.findByRole("textbox", { name: "JSON solution" })).toHaveValue("{\"compression\": \"snappy\"}");
  expect(screen.getByRole("region", { name: "JSON configuration editor" })).toBeInTheDocument();
});

it("offers the mission in progress first and links to its workspace", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/missions")) return { data: { missions: [{ ...mission, latest_attempt: draft }], coming_soon: [] } };
    if (path.endsWith("/dashboard")) return { data: { rank: "Apprentice", engineer_level: 1, xp: 0, xp_to_next_level: 500, completed_missions: 0, active_missions: 1, streak_days: 0,
      recent_attempts: [{ mission_slug: mission.slug, mission_title: mission.title, status: "IN_PROGRESS", score: null, started_at: "2026-12-06T00:00:00Z" }],
      activity: [], skill_ratings: [], achievements: [], recommendation: { ...mission, slug: "other", title: "Another mission" } } };
    return original(path, options);
  });
  render(<EngineeringArenaPage />);
  const links = await screen.findByRole("region", { name: "Up next" });
  const [first] = links.querySelectorAll("a");
  expect(first).toHaveTextContent("In progress");
  expect(first).toHaveAttribute("href", `/arena/missions/${mission.slug}`);
});

it("asks before surrendering and leaves the attempt alone when cancelled", async () => {
  render(<EngineeringArenaWorkspace slug={mission.slug} />);
  fireEvent.click(await screen.findByRole("button", { name: "Start mission" }));
  fireEvent.click(screen.getByRole("tab", { name: "Help" }));
  fireEvent.click(await screen.findByRole("button", { name: "Surrender" }));
  fireEvent.click(await screen.findByRole("button", { name: "Keep working" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Keep working" })).not.toBeInTheDocument());
  expect(vi.mocked(api).mock.calls.some(([path]) => path.endsWith("/surrender"))).toBe(false);
});
