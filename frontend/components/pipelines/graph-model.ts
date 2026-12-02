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
export const nodeWidth = 178;
export const nodeHeight = 68;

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
  const rows = new Map<number, number>();
  return Object.fromEntries(steps.map((step) => {
    const level = depth(step.step_key, new Set());
    const row = rows.get(level) ?? 0;
    rows.set(level, row + 1);
    return [step.step_key, { x: level * (nodeWidth + 64), y: row * (nodeHeight + 32) }];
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
