import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { applyTheme, nextTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useTheme();
  const next = nextTheme(theme);
  return (
    <Button type="button" size="sm" variant="outline" className={cn("shrink-0", className)}
      aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} onClick={() => applyTheme(next)}>
      {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
      <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
    </Button>
  );
}
