import { useEffectEvent, useLayoutEffect, useRef, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { focusOutline } from "@/lib/styles";
import { cn } from "@/lib/utils";

// On white only: the border fails the contrast limit on light blue (AGENTS.md, "Visual style").
const inputBase = cn(
  "h-12 w-full rounded-[14px] border-2 bg-background pr-12 pl-10 text-foreground placeholder:text-foreground/75 transition-colors motion-reduce:transition-none",
  focusOutline,
);

interface FormFieldProps {
  id: string;
  name?: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  hint?: ReactNode;
  icon: ReactNode;
  endContent?: ReactNode;
}

export function FormField({
  id,
  name,
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  error,
  hint,
  icon,
  endContent,
}: FormFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Text typed (or restored by the browser) before hydration is in the input, but React's state does not know about it:
  // the form would report the field as empty, and the next render would clear it.
  const adoptTypedValue = useEffectEvent(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed !== value) onChange(typed);
  });

  useLayoutEffect(() => {
    adoptTypedValue();
  }, []);

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[15px] font-bold">
        {label}
      </label>
      <div className="relative">
        <span className="text-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2">
          {icon}
        </span>
        <input
          ref={inputRef}
          id={id}
          name={name ?? id}
          type={type}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          className={cn(inputBase, error ? "border-destructive" : "border-input")}
        />
        {endContent}
      </div>
      {error ? (
        <p className="text-destructive mt-1 flex items-center gap-1.5 text-[15px] font-semibold">
          <CircleAlert className="size-4 shrink-0" />
          {error}
        </p>
      ) : (
        hint
      )}
    </div>
  );
}
