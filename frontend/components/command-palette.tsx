"use client";

import { useEffect, useRef, useState } from "react";

export type Command = { label: string; run: () => void };

export function CommandPalette({ commands, close }: { commands: Command[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const matches = commands.filter(command => command.label.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  function select(command: Command) {
    close();
    command.run();
  }
  return (
    <dialog ref={dialog} onCancel={close} aria-labelledby="command-heading" className="command-dialog">
      <div className="flex items-center justify-between">
        <h2 id="command-heading" className="text-lg font-semibold">Workspace commands</h2>
        <button onClick={close} aria-label="Close commands">Esc</button>
      </div>
      <input autoFocus aria-label="Search commands and workspaces" placeholder="Search pages, workspaces and actions" value={query}
        onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && matches[0]) select(matches[0]); }} />
      <ul>{matches.map(command => <li key={command.label}><button onClick={() => select(command)}>{command.label}</button></li>)}</ul>
      {!matches.length && <p role="status">No matching commands.</p>}
    </dialog>
  );
}
