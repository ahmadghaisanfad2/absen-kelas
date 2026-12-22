import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isValidDate } from "@/lib/dates";

export function PageHeader({ title, description, children }: { title: string; description: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="actions">{children}</div>}
    </header>
  );
}

export function Field({ label, hint, className, children }: { label: string; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <label className={className ? `field ${className}` : "field"}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function SelectField<Value extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = "Pilih"
}: {
  label: string;
  value: Value;
  options: Array<{ value: Value; label: string }>;
  onChange: (value: Value) => void;
  placeholder?: string;
}) {
  return (
    <Field label={label}>
      <Select value={value} onValueChange={(next) => onChange(next as Value)}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/** Input tanggal yang hanya meneruskan tanggal sah, jadi mengosongkannya tidak merusak layar. */
export function DateInput({ value, onChange, ...props }: { value: string; onChange: (value: string) => void } & Omit<ComponentProps<"input">, "value" | "onChange" | "type">) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Input
      {...props}
      type="date"
      min="2000-01-01"
      max="2999-12-31"
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        if (isValidDate(event.target.value)) onChange(event.target.value);
      }}
      onBlur={() => setDraft(value)}
    />
  );
}

export function EmptyState({ icon: Icon, title, description, children }: { icon: LucideIcon; title: string; description: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <Icon size={28} aria-hidden />
      <h2>{title}</h2>
      <p>{description}</p>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

/** Teks yang disimpan saat selesai diketik (Enter atau pindah), dan kembali kalau ditolak atau Esc. */
export function CommitInput({ value, onCommit, ...props }: { value: string; onCommit: (value: string) => boolean } & Omit<ComponentProps<"input">, "value" | "onChange">) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Input
      {...props}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const next = draft.trim();
        if (next === value || !onCommit(next)) setDraft(value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(value);
      }}
    />
  );
}
