import Image from "next/image";
import Link from "next/link";

export function AuthShell({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <Link href="/" className="auth-logo" aria-label="LowVolt Studio home">
          <Image
            src="/brand/lowvolt-studio-master.png"
            alt="LowVolt Studio — Design Every Connection"
            width={260}
            height={108}
            priority
            unoptimized
          />
        </Link>
        <div className="auth-brand-copy">
          <p>YOUR BLUEPRINT WORKSPACE</p>
          <h2>Company projects stay with your company.</h2>
          <span>
            Organize prints, equipment, users, and field access without requiring a ChatGPT account.
          </span>
        </div>
        <div className="auth-role-strip">
          <span>Owner</span><span>Admin</span><span>Designer</span><span>Technician</span><span>Viewer</span>
        </div>
      </section>
      <section className="auth-form-panel">
        <div className="auth-card">
          <p className="auth-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="auth-intro">{intro}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
