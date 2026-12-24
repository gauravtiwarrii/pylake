export const stepTypes = {
  SOURCE_DATASET: "Source dataset", TRANSFORM: "Transform", SQL_QUERY: "SQL query",
  DATA_QUALITY: "Data quality", MATERIALIZE: "Materialize",
} as const;

export type StepType = keyof typeof stepTypes;
export type Step = {
  id: string; step_key: string; name: string; step_type: StepType; execution_order: number;
  configuration_json: Record<string, unknown>; dependencies_json: string[];
};
export type StepInput = {
  name: string; step_type: StepType; configuration: Record<string, unknown>; dependencies: string[];
  step_key: string; execution_order: number;
};
export type Point = { x: number; y: number };
export const nodeWidth = 208;
export const nodeHeight = 74;

export function layoutSteps(steps: Step[]) {
  const records = new Map(steps.map((step) => [step.step_key, step]));
  const depths = new Map<string, number>();
  function depth(key: string, seen: Set<string>): number {
    const known = depths.get(key);
    if (known !== undefined) return known;
    const record = records.get(key);
    if (!record || seen.has(key)) return 0;
    seen.add(key);
    const level = record.dependencies_json.reduce((max, dep) => Math.max(max, depth(dep, seen) + 1), 0);
    seen.delete(key);
    depths.set(key, level);
    return level;
  }
  const levels = new Map(steps.map((step) => [step.step_key, depth(step.step_key, new Set())]));
  const heights = new Map<number, number>();
  for (const level of levels.values()) heights.set(level, (heights.get(level) ?? 0) + 1);
  const tallest = Math.max(1, ...heights.values());
  const rows = new Map<number, number>();
  return Object.fromEntries(steps.map((step) => {
    const level = levels.get(step.step_key)!;
    const row = rows.get(level) ?? 0;
    rows.set(level, row + 1);
    // Short columns sit in the middle, so a join reads as one point between its inputs.
    return [step.step_key, { x: level * (nodeWidth + 60), y: (row + (tallest - heights.get(level)!) / 2) * (nodeHeight + 34) }];
  })) as Record<string, Point>;
}

export function affectedSteps(steps: Step[], key: string) {
  const affected = new Set([key]);
  const visit = (parent: string) => {
    for (const step of steps) {
      if (step.dependencies_json.includes(parent) && !affected.has(step.step_key)) {
        affected.add(step.step_key);
        visit(step.step_key);
      }
    }
  };
  visit(key);
  return affected;
}

export function stepInput(step: Step): StepInput {
  return {
    step_key: step.step_key, name: step.name, step_type: step.step_type,
    configuration: step.configuration_json, dependencies: step.dependencies_json, execution_order: step.execution_order,
  };
}

/** True when making `to` depend on `from` would close a loop. */
export const wouldCycle = (steps: Step[], from: string, to: string) => affectedSteps(steps, to).has(from);

/** Steps in an order where every dependency comes first, renumbered from 1 for the API. */
export function orderSteps(steps: Step[]): Step[] {
  const waiting = [...steps].sort((a, b) => a.execution_order - b.execution_order);
  const done = new Set<string>();
  const ordered: Step[] = [];
  while (waiting.length) {
    const at = waiting.findIndex((step) => step.dependencies_json.every((key) => done.has(key)));
    const [step] = waiting.splice(Math.max(at, 0), 1);
    done.add(step.step_key);
    ordered.push({ ...step, execution_order: ordered.length + 1 });
  }
  return ordered;
}

/** What still has to be filled in before a step can run, using the same rules as the pipeline engine. */
export function stepProblem({ step_type, configuration_json: config, dependencies_json }: Step): string {
  const missing = (key: string) => typeof config[key] !== "string" || !(config[key] as string).trim();
  switch (step_type) {
    case "SOURCE_DATASET": return missing("dataset_id") ? "Choose a dataset" : "";
    case "SQL_QUERY": return missing("sql") ? "Write a query" : "";
    case "DATA_QUALITY": return missing("table_name") ? "Choose a table" : "";
    case "TRANSFORM":
      if (missing("table_name")) return "Choose a table";
      if (missing("operation")) return "Choose an operation";
      return config.operation !== "deduplicate" && !(Array.isArray(config.columns) && config.columns.length) ? "Choose columns" : "";
    case "MATERIALIZE":
      if (!("sql" in config)) return missing("table_name") ? "Choose a table" : "";
      if (missing("sql")) return "Write the output query";
      if (missing("input_step") || !dependencies_json.includes(config.input_step as string)) return "Choose an input step";
      return /^[A-Za-z][A-Za-z0-9_]{0,99}$/.test(String(config.output_name ?? "")) ? "" : "Name the output table";
  }
}
