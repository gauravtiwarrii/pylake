export type Evaluation = { mode?: string; runtime_ms?: number; score: number | null; passed: boolean | null; feedback: string; criteria: Record<string, boolean>; columns: string[]; rows: unknown[][] };
export type ArenaAttempt = { pending_job_id?: string | null; id: string; mission_slug: string; mission_version: number; revision: number; sql: string; status: string; score: number | null; hint_level: number; feedback?: Evaluation; mission?: Mission };
export type MissionTable = { table: string; columns: { name: string; type: string; description: string }[]; rows: unknown[][] };
export type Mission = {
  slug: string; version: number; title: string; category: string; difficulty: string; difficulty_rank: number; estimated_minutes: number; xp_reward: number;
  summary: string; business_context: string; problem_statement: string; requirements: string[]; acceptance_criteria: string[]; resource_constraints: string;
  evaluator_type?: string; table?: string; columns?: MissionTable["columns"]; rows?: unknown[][]; tables?: MissionTable[]; starter_code?: string;
  completed: boolean; latest_attempt: ArenaAttempt | null;
};
export type Execution = { enabled: boolean; reason: string; mission_slugs?: string[] | null };
export type MissionList = { missions: Mission[]; coming_soon: { slug: string; title: string; category: string; difficulty: string }[]; execution?: Execution };
export type Dashboard = {
  daily_challenge?: { date: string; timezone: string; bonus_xp: number; mission: Mission } | null;
  engineer_level: number; rank: string; xp: number; xp_to_next_level: number; completed_missions: number; streak_days: number; active_missions: number;
  recent_attempts: { mission_slug: string; mission_title: string; status: string; score: number | null; started_at: string }[];
  activity: { date: string; attempts: number }[];
  skill_ratings: { skill: string; rating: number; completed_missions: number; available_missions: number }[];
  achievements: { id: string; title: string; evidence_count: number }[];
  recommendation: Mission | null;
};
export type PortfolioEntry = { mission_slug: string; mission_title: string; category: string; mission_version: number; evaluator_version: string; score: number; assisted: boolean; fingerprint: string; verified_at: string };
export type MentorReply = { source: "ai" | "course_guide"; explanation: string; question: string; academy: { course_slug: string; lesson_slug: string; course_title: string; lesson_title: string } };
export type AttemptReport = {
  attempt_id: string; status: string; mission: { title: string; version: number }; xp_earned: number; xp_policy: string; submitted_at: string;
  assessment: { score: number | null; passed: boolean; feedback: string; criteria: Record<string, boolean>; evaluator_version: string; assisted: boolean; fingerprint: string };
};
export type SubmissionRecord = { id: string; revision: number; assisted: boolean; created_at: string; result: Evaluation };

const configEvaluators = ["pipeline-config-v1", "parquet-artifact-v1", "hard-pipeline-v1", "hard-capstone-v1"];
/** These missions are answered with a JSON configuration instead of SQL. */
export const isConfigMission = (mission?: Mission | null) => configEvaluators.includes(mission?.evaluator_type ?? "");
export const missionTables = (mission: Mission): MissionTable[] => mission.tables ?? [{ table: mission.table ?? "", columns: mission.columns ?? [], rows: mission.rows ?? [] }];
export const sentence = (text: string) => { const plain = text.replaceAll("_", " "); return plain.charAt(0).toUpperCase() + plain.slice(1); };
