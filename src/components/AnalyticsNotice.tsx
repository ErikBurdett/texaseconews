import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { analyticsState, chooseAnalytics, serverAnalyticsState, subscribeToAnalytics, type AnalyticsChoice } from "../lib/analytics";

/**
 * The Google Analytics notice in the footer. It is open until the visitor makes a choice,
 * then collapses to an "Analytics preferences" button that reopens it.
 */
export function AnalyticsNotice() {
  const { available, consent, saved } = useSyncExternalStore(subscribeToAnalytics, analyticsState, serverAnalyticsState);
  const [reopened, setReopened] = useState(false);
  const [focusTarget, setFocusTarget] = useState<"choice" | "preferences" | null>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const preferences = useRef<HTMLButtonElement>(null);
  const open = reopened || !saved;

  useEffect(() => {
    if (focusTarget === "choice") firstChoice.current?.focus();
    if (focusTarget === "preferences") preferences.current?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  if (!available) return null;

  const choose = (choice: AnalyticsChoice) => {
    chooseAnalytics(choice);
    setReopened(false);
    setFocusTarget("preferences");
  };

  if (!open) {
    return <section className="analytics-choice" aria-label="Website analytics">
      <button ref={preferences} type="button" className="analytics-preferences" onClick={() => { setReopened(true); setFocusTarget("choice"); }}>Analytics preferences</button>
    </section>;
  }

  return <section className="analytics-choice open" aria-label="Website analytics">
    <p>{consent
      ? "This site uses Google Analytics to count visits. Advertising features are off."
      : "Allow Google Analytics to count visits to this site?"}</p>
    <div className="analytics-choice-actions">
      <button ref={firstChoice} type="button" onClick={() => choose("allow")}>{consent ? "OK" : "Allow analytics"}</button>
      <button type="button" onClick={() => choose("decline")}>{consent ? "Turn off analytics" : "Decline analytics"}</button>
    </div>
  </section>;
}
