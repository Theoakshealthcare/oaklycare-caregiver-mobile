import type { ChangeRow } from "@/lib/packages";

/** Old and new values side by side, in a confirm dialog. Unchanged rows are greyed and say "No change". */
export function ChangeTable({ rows, label = "Old and new values" }: { rows: ChangeRow[]; label?: string }) {
  return (
    <table className="w-full text-sm" aria-label={label}>
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="py-1 pr-2 font-medium">What</th>
          <th className="py-1 pr-2 font-medium">Now</th>
          <th className="py-1 font-medium">New</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className={r.changed ? "font-medium" : "text-muted-foreground"} data-changed={r.changed}>
            <th scope="row" className="py-1 pr-2 text-left font-normal">
              {r.label}
            </th>
            <td className="py-1 pr-2">{r.before}</td>
            <td className="py-1">{r.changed ? r.after : "No change"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
