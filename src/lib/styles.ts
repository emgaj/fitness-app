import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// HomeFit's shared class strings (AGENTS.md, "Visual style"). The button's own focus ring is faint on the pastel
// backgrounds and its `outline-none` blocks an outline, so every control adds the navy outline from here.

// The navy focus outline, for a control that keeps its own shape.
export const focusOutline =
  "focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring focus-visible:outline-solid";
// The same outline, rounded like the buttons.
export const focusRing = cn("rounded-full", focusOutline);

// The 800 px column of the header, the dashboard and the survey.
export const column = "mx-auto w-full max-w-[800px] px-5";

// The dashboard's main button, and its other (outlined) button.
export const mainButton = cn(buttonVariants(), focusRing, "h-11 px-5 text-base font-bold");
export const otherButton = cn(
  buttonVariants({ variant: "outline" }),
  focusRing,
  "h-10 border-2 border-foreground bg-transparent px-4 text-[15px] font-bold shadow-none hover:bg-background/60",
);

// A link inside text on white, as on the account pages. Raspberry is fine on white, never on pink.
export const textLink = cn(focusOutline, "rounded-[4px] font-bold text-primary underline underline-offset-3");
