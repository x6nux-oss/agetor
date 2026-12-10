import { useTranslations } from "@/lib/i18n/react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

interface Props {
  open: boolean;
  /** "Get started" — dismisses the dialog for this session only, leaving the
   *  checklist card visible underneath. */
  onAcknowledge: () => void;
  /** "Skip — I know my way around" — persists the dismissal server-side so
   *  neither the welcome dialog nor the checklist appear again. */
  onSkip: () => void;
}

/**
 * First-run welcome dialog. Shown once for a brand-new user (see
 * `resolveOnboardingVisibility` in `lib/onboarding.ts`), explaining the core
 * workflow before the "Getting started" checklist takes over. Copy is seeded
 * from README.md's "Getting started" section.
 */
export function WelcomeDialog({ open, onAcknowledge, onSkip }: Props) {
  const agtText = useTranslations();
  return (
    <Dialog
      open={open}
      onClose={onAcknowledge}
      className="max-h-[calc(100vh-2rem)] max-w-lg overflow-y-auto"
      labelledBy="onboarding-welcome-title"
      describedBy="onboarding-welcome-desc"
    >
      <div data-testid="onboarding-welcome">
        <div className="flex items-center gap-2 border-b border-border/60 pb-3">
          <div className="rounded-md bg-primary/10 p-1.5 text-primary">
            <Sparkles className="size-4" />
          </div>
          <h2 id="onboarding-welcome-title" className="text-base font-semibold">
            {agtText("Welcome to Agetor")}
          </h2>
        </div>

        <div id="onboarding-welcome-desc" className="space-y-3 pt-4 text-sm text-muted-foreground">
          <p>{agtText("Create an AI coding task by choosing a local project, a coding agent such as Claude Code, Codex, Cursor, or Gemini, and a prompt.")}</p>
          <p>{agtText("When an agent runs a task, you can watch its live output. Review its work after it finishes and mark the task done. If the task needs attention, it moves to Blocked or returns to Ready.")}</p>
          <p>
            {agtText("The checklist that's about to appear walks through the handful of things a fresh install needs: a ready agent, a registered project, and your first task.")}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
          <Button variant="ghost" size="sm" onClick={onSkip}>
            {agtText("Skip — I know my way around")}
          </Button>
          <Button size="sm" onClick={onAcknowledge}>
            {agtText("Get started")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
