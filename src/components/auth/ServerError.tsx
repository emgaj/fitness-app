import { CircleAlert } from "lucide-react";

interface ServerErrorProps {
  message?: string | null;
}

export function ServerError({ message }: ServerErrorProps) {
  if (!message) return null;

  return (
    <p className="border-destructive bg-background text-destructive flex items-start gap-2 rounded-[14px] border-2 px-3.5 py-2.5 text-[15px] font-semibold">
      <CircleAlert className="mt-[3px] size-4 shrink-0" />
      {message}
    </p>
  );
}
