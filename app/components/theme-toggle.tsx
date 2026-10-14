"use client";

import { useEffect, useState } from "react";
import { THEME_STORAGE_KEY as KEY } from "@/app/lib/theme";

type Preference = "auto" | "light" | "dark";
const NEXT: Record<Preference, Preference> = { auto: "light", light: "dark", dark: "auto" };
const LABEL: Record<Preference, string> = { auto: "Theme: match device", light: "Theme: light", dark: "Theme: dark" };

/** Applies a preference to the page. "auto" follows the phone or computer's own light/dark setting. */
export function applyTheme(preference: Preference) {
  const dark = preference === "dark" || (preference === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themePref = preference;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0b1520" : "#061628");
}

function readPreference(): Preference {
  try { const stored = localStorage.getItem(KEY); return stored === "light" || stored === "dark" ? stored : "auto"; } catch { return "auto"; }
}

/** Header button that cycles Match device → Light → Dark. The choice is remembered on this device. */
export function ThemeToggle() {
  const [preference, setPreference] = useState<Preference>("auto");

  useEffect(() => {
    // Re-apply on mount too: arriving from a page that is always light (like the home page) must not leave the app light.
    const task = window.setTimeout(() => { const stored = readPreference(); applyTheme(stored); setPreference(stored); }, 0);
    // While following the device, switch live when the device switches (for example at sunset).
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => { if (readPreference() === "auto") applyTheme("auto"); };
    media.addEventListener("change", follow);
    return () => { window.clearTimeout(task); media.removeEventListener("change", follow); };
  }, []);

  function cycle() {
    const next = NEXT[preference];
    try { localStorage.setItem(KEY, next); } catch { /* still applies for this visit */ }
    applyTheme(next);
    setPreference(next);
  }

  return <button type="button" className="theme-toggle" onClick={cycle} aria-label={`${LABEL[preference]}. Tap to change.`} title={LABEL[preference]}>
    {preference === "light" ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      : preference === "dark" ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
      : <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" /></svg>}
  </button>;
}
