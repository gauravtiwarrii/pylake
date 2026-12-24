import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, icon: Icon, description, actions, badge }: {
  title: string; icon?: LucideIcon; description?: ReactNode; actions?: ReactNode; badge?: ReactNode;
}) {
  return <header className="page-head">
    <div>
      <h1 className="page-title">{Icon && <Icon size={20} strokeWidth={1.7} aria-hidden />}{title}{badge}</h1>
      {description && <p className="page-desc">{description}</p>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>;
}

export type Layer = "bronze" | "silver" | "gold";

/** Three strata with the current layer lit: gold on top, bronze at the bed. */
export function LayerGlyph({ layer }: { layer?: string | null }) {
  return <span className="strata" data-layer={layer?.toLowerCase()} aria-hidden="true"><i /><i /><i /></span>;
}
