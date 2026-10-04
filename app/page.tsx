import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { catalogModelCount } from "./lib/device-catalog";
import { getAuthorizedProductUser } from "./lib/product-user";

export const metadata: Metadata = {
  title: { absolute: "LowVolt Studio | Low-Voltage Blueprint Design Software" },
  description: "Design security, access control, video, fire alarm, and network systems on one floor plan. Place real equipment and issue field-ready blueprints.",
};

const capabilities = [
  ["01", "Bring in the plan", "Upload PDF plans or site images, organize every sheet, then set the scale once."],
  ["02", "Lay out real systems", "Place cameras, access control, intrusion, fire, data, and power with actual equipment details."],
  ["03", "Send it to the field", "Issue a polished blueprint with device labels, coverage, legend, branding, and a complete title block."],
] as const;

const devices = [
  { code: "CAM", label: "Axis P3265-LVE", detail: "Fixed dome camera", image: "/device-library/dome-camera.jpg" },
  { code: "CR", label: "HID Signo 20", detail: "Mullion reader", image: "/device-library/mullion-reader.jpg" },
  { code: "KP", label: "DMP Graphic Keypad", detail: "Intrusion keypad", image: "/device-library/dmp-graphic-keypad-v2.jpg" },
  { code: "D2", label: "Dual CAT6 Drop", detail: "Network outlet", image: "/device-library/dual-data-drop-v2.jpg" },
] as const;

export default async function Home() {
  const user = await getAuthorizedProductUser();
  const loginHref = "/login?return_to=%2Fdashboard";
  const primaryHref = user ? "/dashboard" : "/signup";

  return (
    <main className="home-v2">
      <nav className="home-nav home-wrap">
        <Link href="/" className="home-logo" aria-label="LowVolt Studio home">
          <Image src="/brand/lowvolt-studio-master.png" alt="LowVolt Studio — Design Every Connection" width={236} height={97} priority unoptimized />
        </Link>
        <div className="home-nav-links">
          <a href="#workflow">Workflow</a>
          <a href="#team">For teams</a>
          {user ? (
            <Link className="home-login" href="/dashboard">Open Studio <span>→</span></Link>
          ) : (
            <Link className="home-login" href={loginHref}>Log in <span>→</span></Link>
          )}
        </div>
      </nav>

      <section className="home-hero">
        <div className="home-wrap home-hero-grid">
          <div className="home-hero-copy">
            <p className="home-kicker"><span /> Blueprint software for low-voltage teams</p>
            <h1>Turn a floor plan into a <em>field-ready design.</em></h1>
            <p className="home-lead">Upload your plans, place real cameras, readers, panels, and drops, and issue one coordinated print your install crew can build from.</p>
            <div className="home-actions">
              <a className="home-primary" href="#request-access">Request access</a>
              <a className="home-secondary" href="#workflow">See the workflow</a>
            </div>
            <p className="home-account-note">Invite-only while we onboard teams. Already invited? <Link href="/signup">Activate your account</Link>.</p>
            <div className="home-proof">
              <span><b>6</b> connected systems</span>
              <span><b>{catalogModelCount}</b> equipment models</span>
              <span><b>1</b> coordinated print</span>
            </div>
          </div>

          <BlueprintPreview />
        </div>
      </section>

      <section className="home-system-bar" aria-label="Supported low-voltage systems">
        <div className="home-wrap">
          <p>Design together</p>
          <span>Access control</span><i />
          <span>Video</span><i />
          <span>Intrusion</span><i />
          <span>Fire alarm</span><i />
          <span>Network</span><i />
          <span>Power</span>
        </div>
      </section>

      <section className="home-workflow home-wrap" id="workflow">
        <div className="home-section-heading">
          <p>One clear workflow</p>
          <h2>From blank plan to installation set.</h2>
          <span>LowVolt Studio keeps design intent, equipment selection, and field documentation in the same place.</span>
        </div>
        <div className="home-capability-grid">
          {capabilities.map(([number, title, text]) => (
            <article key={number}>
              <div><span>{number}</span><i /></div>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="home-team" id="team">
        <div className="home-wrap home-team-grid">
          <div>
            <p className="home-kicker light"><span /> Built for the whole project team</p>
            <h2>Everyone sees what they need. Nothing gets lost in translation.</h2>
          </div>
          <div className="home-role-list">
            <span><b>Owner</b> Company control and billing</span>
            <span><b>Admin / Designer</b> Project and print authoring</span>
            <span><b>Technician</b> Field access and markups</span>
            <span><b>Viewer</b> Clean, read-only coordination</span>
          </div>
        </div>
      </section>

      <section className="home-access" id="request-access" aria-labelledby="access-heading">
        <div className="home-wrap home-access-grid">
          <div>
            <h2 id="access-heading">Get early access</h2>
            <p>LowVolt Studio is onboarding low-voltage teams by invitation. Tell us a bit about your team and we'll be in touch.</p>
          </div>
          <form className="home-access-form" action="https://formsubmit.co/sdoane@clearlp.com" method="POST">
            <input type="hidden" name="_subject" value="LowVolt Studio — Early access request" />
            <input type="hidden" name="_template" value="table" />
            <input type="hidden" name="_next" value="https://lowvoltstudio.com/access-requested" />
            <div className="home-access-fields">
              <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>
              <label>Work email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
              <label>Company<input name="company" autoComplete="organization" maxLength={150} required /></label>
              <label>Team size<select name="team_size" defaultValue="" required><option value="" disabled>Select team size</option><option>1-5</option><option>6-20</option><option>20+</option></select></label>
            </div>
            <fieldset><legend>Systems designed</legend><div className="home-access-systems">{["Access control", "Video", "Intrusion", "Fire alarm", "Network", "Power"].map(system => <label key={system}><input type="checkbox" name="systems[]" value={system} />{system}</label>)}</div></fieldset>
            <button className="home-primary" type="submit">Request access</button>
            <small>We'll reply within 2 business days. No spam.</small>
          </form>
        </div>
      </section>

      <section className="home-bottom-cta home-wrap">
        <div>
          <p>Ready when the plan is.</p>
          <h2>Design every connection.</h2>
        </div>
        <Link className="home-primary" href={primaryHref}>{user ? "Open LowVolt Studio" : "Activate your invited account"}<span>→</span></Link>
      </section>

      <footer className="home-footer home-wrap">
        <Image src="/brand/lowvolt-studio-master.png" alt="LowVolt Studio" width={196} height={81} unoptimized />
        <p>Purpose-built blueprint software for low-voltage professionals.</p>
        <div className="home-footer-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div>
      </footer>
    </main>
  );
}

function BlueprintPreview() {
  return (
    <div className="blueprint-showcase" aria-label="LowVolt Studio blueprint editor preview">
      <div className="preview-window-bar">
        <div><span /><span /><span /></div>
        <p>Riverside Medical Center · Level 1</p>
        <b>Saved</b>
      </div>
      <div className="preview-workspace">
        <aside className="preview-library">
          <p>DEVICE LIBRARY</p>
          <div className="preview-search">⌕&nbsp;&nbsp;Search devices</div>
          {devices.map((device) => (
            <div className="preview-device" key={device.code}>
              <i><Image src={device.image} alt={device.label} width={38} height={38} unoptimized /></i>
              <span><b>{device.label}</b><small>{device.detail}</small></span>
              <em>+</em>
            </div>
          ))}
        </aside>
        <div className="preview-canvas">
          <div className="preview-tools"><span>SELECT</span><span>PAN</span><span>MEASURE</span><b>82%</b></div>
          <div className="blueprint-sheet-preview">
            <div className="sheet-number">LV-101</div>
            <div className="plan-room room-lobby"><span>LOBBY 100</span></div>
            <div className="plan-room room-office"><span>OFFICE 102</span></div>
            <div className="plan-room room-reception"><span>RECEPTION 101</span></div>
            <div className="plan-room room-corridor"><span>CORRIDOR</span></div>
            <div className="plan-room room-it"><span>IT 104</span></div>
            <div className="plan-door door-one" /><div className="plan-door door-two" /><div className="plan-door door-three" />
            <CameraPlacement className="camera-one" label="CAM-01" />
            <CameraPlacement className="camera-two" label="CAM-02" />
            <PlanPhotoMarker className="marker-reader" image="/device-library/mullion-reader.jpg" tone="cyan" label="CR-03" />
            <PlanPhotoMarker className="marker-keypad" image="/device-library/dmp-graphic-keypad-v2.jpg" tone="violet" label="KP-01" />
            <PlanPhotoMarker className="marker-data" image="/device-library/dual-data-drop-v2.jpg" tone="green" label="D2-04" />
            <PlanPhotoMarker className="marker-power" image="/device-library/120v-quad-outlet-v2.jpg" tone="orange" label="PWR-01" />
            <div className="plan-legend"><b>DEVICE LEGEND</b><span><i className="dot blue" /> Camera</span><span><i className="dot cyan" /> Access</span><span><i className="dot green" /> Data</span></div>
            <div className="plan-title-block"><Image src="/brand/lowvolt-studio-master.png" alt="LowVolt Studio" width={82} height={34} unoptimized /><b>LOW-VOLTAGE PLAN</b><span>RIVERSIDE MEDICAL CENTER</span><small>LEVEL 1 · ISSUED FOR INSTALLATION</small></div>
          </div>
        </div>
      </div>
      <div className="preview-status"><span>6 devices placed</span><span>Scale: 1/8&quot; = 1&apos;-0&quot;</span><b>● All systems coordinated</b></div>
    </div>
  );
}

function CameraPlacement({ className, label }: { className: string; label: string }) {
  return (
    <div className={`camera-placement ${className}`}>
      <div className="camera-coverage" />
      <i><Image src="/device-library/dome-camera.jpg" alt="" width={30} height={30} unoptimized /></i>
      <span>{label}</span>
    </div>
  );
}

function PlanPhotoMarker({ className, image, label, tone }: { className: string; image: string; label: string; tone: string }) {
  return <div className={`plan-photo-marker ${className} ${tone}`}><i><Image src={image} alt="" width={28} height={28} unoptimized /></i><span>{label}</span></div>;
}
