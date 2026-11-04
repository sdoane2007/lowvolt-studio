import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ProductUser } from "../lib/firebase-auth";
import { InstallAppButton } from "./install-app-button";
import { ThemeToggle } from "./theme-toggle";

export type AppSection = "projects" | "customers" | "proposals" | "installs" | "service" | "time" | "price-book" | "team";

const icon = (paths: ReactNode) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;

// One list drives the desktop top menu and the phone tab bar. The phone bar keeps the six daily sections;
// Company is reached from the avatar and the price book from Home.
const SECTIONS: { id: AppSection; href: string; label: string; short: string; icon: ReactNode }[] = [
  { id: "projects", href: "/dashboard", label: "Home", short: "Home", icon: icon(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />) },
  { id: "customers", href: "/customers", label: "Customers", short: "Customers", icon: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.8 3 2.6 3.5 5.2" /></>) },
  { id: "proposals", href: "/proposals", label: "Proposals", short: "Proposals", icon: icon(<><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h7M9 16h7" /></>) },
  { id: "installs", href: "/installs", label: "Installs", short: "Installs", icon: icon(<><path d="M14.5 6.5l3-3 3 3-3 3M17.5 3.5l-11 11M4 17l3 3M3 21l4-4" /></>) },
  { id: "service", href: "/service", label: "Service", short: "Service", icon: icon(<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />) },
  { id: "time", href: "/time", label: "Time", short: "Time", icon: icon(<><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>) },
  { id: "price-book", href: "/price-book", label: "Price book", short: "Prices", icon: icon(<><path d="M20 12l-8 8-9-9V3h8z" /><circle cx="7.5" cy="7.5" r="1.5" /></>) },
  { id: "team", href: "/team", label: "Company & users", short: "Company", icon: icon(<><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4" /></>) },
];

export function AppHeader({ user, active = "projects" }: { user: ProductUser; active?: AppSection }) {
  const initials = user.displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <>
      <header className="app-topbar">
        <Link href="/dashboard" className="brand-mark">
          <Image src="/brand/lowvolt-studio-app-icon.png" alt="" width={39} height={39} priority unoptimized />
          <span>LowVolt Studio</span>
        </Link>
        <nav className="app-topnav" aria-label="Application">
          {SECTIONS.map((section) => <Link key={section.id} className={active === section.id ? "active" : ""} aria-current={active === section.id ? "page" : undefined} href={section.href} title={section.label}>{section.icon}<span className="nav-label">{section.label}</span><span className="nav-short" aria-hidden="true">{section.short}</span></Link>)}
        </nav>
        <div className="app-account">
          <InstallAppButton />
          <ThemeToggle />
          <div className="app-account-copy"><strong>{user.displayName}</strong><span>{user.email}</span></div>
          <Link href="/team" className="avatar" aria-label="Company and users">{initials}</Link>
          <form action="/api/auth/logout" method="post">
            <button className="signout" type="submit">Sign out</button>
          </form>
        </div>
      </header>
      <nav className="app-tabbar" aria-label="Application">
        {SECTIONS.filter((section) => section.id !== "team" && section.id !== "price-book").map((section) => <Link key={section.id} className={active === section.id ? "active" : ""} aria-current={active === section.id ? "page" : undefined} href={section.href}>{section.icon}<span>{section.short}</span></Link>)}
      </nav>
    </>
  );
}
