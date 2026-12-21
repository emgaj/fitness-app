import { Eye, EyeOff } from "lucide-react";
import { focusRing } from "@/lib/styles";
import { cn } from "@/lib/utils";

interface PasswordToggleProps {
  visible: boolean;
  onToggle: () => void;
}

export function PasswordToggle({ visible, onToggle }: PasswordToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        focusRing,
        "text-foreground hover:bg-muted absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center transition-colors motion-reduce:transition-none",
      )}
      aria-label={visible ? "Hide password" : "Show password"}
    >
      {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );
}
