import { missionTables, type Mission } from "./types";
import s from "./workspace.module.css";

export function MissionBrief({ mission }: { mission: Mission }) {
  const requirements = (mission.requirements ?? []).filter((item) => item !== mission.problem_statement);
  return <div className={`prose ${s.brief}`}>
    <p className={s.lead}>{mission.business_context}</p>
    <h2>Your task</h2><p>{mission.problem_statement}</p>
    {requirements.length > 0 && <><h2>Requirements</h2><ul>{requirements.map((item) => <li key={item}>{item}</li>)}</ul></>}
    <h2>How it is checked</h2><ul>{mission.acceptance_criteria.map((item) => <li key={item}>{item}</li>)}</ul>
    {mission.resource_constraints && <><h2>Limits</h2><p>{mission.resource_constraints}</p></>}
  </div>;
}

const cell = (value: unknown) => value === null || value === undefined ? <em>NULL</em> : typeof value === "object" ? JSON.stringify(value) : String(value);

export function ValueTable({ columns, rows, label }: { columns: string[]; rows: unknown[][]; label: string }) {
  return <div className={`table-wrap ${s.values}`} role="region" tabIndex={0} aria-label={label}><table className="table mono"><thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, at) => <td key={at} className={typeof value === "number" ? "num" : undefined}>{cell(value)}</td>)}</tr>)}</tbody></table></div>;
}

export function MissionData({ mission }: { mission: Mission }) {
  const tables = missionTables(mission);
  return <div className={s.tables}>
    <p className="muted">Example rows for you to work with. Submissions are also checked against different, protected rows.</p>
    {tables.map((source) => <section key={source.table} aria-label={`Table ${source.table}`}>
      <h2><code>{source.table}</code></h2>
      <dl className={s.fields}>{source.columns.map((column) => <div key={column.name}><dt>{column.name}</dt><dd><code>{column.type}</code>{column.description}</dd></div>)}</dl>
      <ValueTable label={`${source.table} public dataset`} columns={source.columns.map((column) => column.name)} rows={source.rows.slice(0, 20)} />
      {source.rows.length > 20 && <p className="muted">First 20 of {source.rows.length} rows.</p>}
    </section>)}
  </div>;
}
