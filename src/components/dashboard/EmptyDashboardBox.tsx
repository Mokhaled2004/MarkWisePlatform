interface EmptyDashboardBoxProps {
  label: string;
  className?: string;
}

export function EmptyDashboardBox({ label, className = "h-32 p-5" }: EmptyDashboardBoxProps) {
  return (
    <div
      className={`rounded-3xl bg-surface border border-dashed border-border flex items-center justify-center ${className}`}
    >
      <span className="text-xs font-semibold text-muted">{label}</span>
    </div>
  );
}
