export type Lesson = {
  slug: string;
  title: string;
  module: string;
  minutes: number;
  objective: string;
  intro: string;
  body: string;
  example_sql: string;
  expected: string;
  exercise: string;
  walkthrough: string[];
  summary: string;
  production: string;
  reference: string;
  pitfall: string;
  sections?: [string, string][];
  interview?: string;
  diagram?: "delivery-completeness";
  check: { question: string; choices: string[] };
  prerequisite: string | null;
};
export type Summary = {
  slug: string;
  title: string;
  summary: string;
  level: string;
  skills: string[];
  lesson_count: number;
  lesson_index: Pick<Lesson, "slug" | "title" | "module">[];
  minutes: number;
};
export type Course = Summary & {
  lessons: Lesson[];
  reviewed: string;
  author: string;
  version: number;
  prerequisite: string | null;
  lab: { metric: string; title: string; brief: string; hint: string; requires_upload?: boolean };
  assessment: { id: string; question: string; choices: string[] }[];
  passing_percent: number;
  dataset: { columns: string[]; rows: (number | string | null)[][] };
};
export type Progress = {
  course: string;
  lessons: Record<string, string>;
  notes: Record<string, { text: string; bookmarked: boolean }>;
  passed_sql: string | null;
  workspace_id: string | null;
  dataset_id: string | null;
  run_status: string | null;
  lab_passed: boolean;
  attempts: { score: number; missed: string[]; date: string }[];
  credential: { id: string; public: boolean; revoked: boolean } | null;
};
export type Result = {
  columns: string[];
  rows: (number | string | null)[][];
  passed?: boolean;
  version_id?: string;
};
export type Catalog = {
  courses: Summary[];
  paths: { slug: string; title: string; summary: string; courses: string[] }[];
};
export const root = "/api/v1/academy";
export const courses = "/academy/courses/";
export const intro = "introduction-to-data-engineering";
