import Image from "next/image";
import Link from "next/link";
import type { ProductUser } from "../lib/firebase-auth";
import { InstallAppButton } from "./install-app-button";

export function AppHeader({ user, active = "projects" }: { user: ProductUser; active?: "projects" | "proposals" | "price-book" | "team" }) {
  const initials = user.displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <header className="app-topbar">
      <Link href="/dashboard" className="brand-mark">
        <Image src="/brand/lowvolt-studio-app-icon.png" alt="" width={39} height={39} priority unoptimized />
        <span>LowVolt Studio</span>
      </Link>
      <nav className="app-topnav" aria-label="Application">
        <Link className={active === "projects" ? "active" : ""} href="/dashboard">Projects</Link>
        <Link className={active === "proposals" ? "active" : ""} href="/proposals">Proposals</Link>
        <Link className={active === "price-book" ? "active" : ""} href="/price-book">Price book</Link>
        <Link className={active === "team" ? "active" : ""} href="/team">Company &amp; users</Link>
      </nav>
      <div className="app-account">
        <InstallAppButton />
        <div className="app-account-copy"><strong>{user.displayName}</strong><span>{user.email}</span></div>
        <span className="avatar" aria-hidden="true">{initials}</span>
        <form action="/api/auth/logout" method="post">
          <button className="signout" type="submit">Sign out</button>
        </form>
      </div>
    </header>
  );
}
