import { statusTone, statusToneClasses } from "@/lib/utils";

interface StatusBadgeProps {
  status: number | null;
  statusText?: string;
  className?: string;
}

export function StatusBadge({
  status,
  statusText,
  className = "",
}: StatusBadgeProps) {
  const tone = statusTone(status);
  const cls = statusToneClasses[tone];
  const label = status === null ? "ERR" : status;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${cls.text} ${cls.bg} ${cls.border} ${className}`}
    >
      {label}
      {statusText && (
        <span className="font-normal opacity-70">{statusText}</span>
      )}
    </span>
  );
}
