import Link from "next/link";
import { TEMPLATES } from "@/engine/templates";

export default function HomePage() {
  return (
    <main className="wrap">
      <header className="top">
        <Link className="brand" href="/">
          <i className="mark" />
          <strong>Daycast</strong>
          <span>odds for the next decision</span>
        </Link>
        <nav className="nav">
          <Link href="/try">Try a template</Link>
          <Link href="/gallery">Marketplace</Link>
          <Link href="/login">Sign in</Link>
          <Link className="btn" href="/signup">Create account</Link>
        </nav>
      </header>

      <section className="hero">
        <div>
          <h1>See the day before you spend the money.</h1>
          <p className="lede">
            Daycast runs your own numbers many times, plays back a simulated day, and says which change is worth trying.
            Built for shop, clinic, farm, and delivery owners who want a clear answer, not a statistics package.
          </p>
          <div className="row" style={{ marginTop: 18 }}>
            <Link className="btn accent" href="/try">Start with a sample business</Link>
            <Link className="btn secondary" href="/signup">Save your own models</Link>
          </div>
        </div>
        <aside className="note">
          <strong>What you get back</strong>
          <p className="muted" style={{ margin: 0 }}>
            A sentence such as “about 6 in 10 months still cover rent,” a cautious and a strong case, and the input that moves the result most.
            Sample templates are labeled. They are not your books.
          </p>
        </aside>
      </section>

      <div className="grid">
        {TEMPLATES.map((template) => (
          <Link key={template.templateId} className="card" href={`/try?template=${template.templateId}`} style={{ textDecoration: "none", color: "inherit" }}>
            <span className="tag">Sample template</span>
            <h3>{template.name}</h3>
            <p>{template.summary}</p>
          </Link>
        ))}
      </div>

      <section className="panel">
        <h2>Useful on a phone before you sit down at a desk</h2>
        <p className="muted">
          Adjust the numbers, watch a simulated day, and read the recommendation on a small screen.
          Accounts keep each person’s models separate. Paid plans raise the limits.
        </p>
      </section>
      <p className="footer">Results are model odds from the inputs you enter, not a forecast guarantee.</p>
    </main>
  );
}
