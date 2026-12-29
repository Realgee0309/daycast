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
          <Link href="/gallery">Gallery</Link>
          <Link href="/login">Sign in</Link>
          <Link className="btn" href="/signup">Create account</Link>
        </nav>
      </header>

      <section className="hero">
        <div>
          <h1>Know the odds before you spend the money.</h1>
          <p className="lede">
            Daycast runs your own numbers many times over, then says what usually happens and which change is worth trying.
            Built for shop, clinic, farm, and delivery owners who do not want a statistics package.
          </p>
          <div className="row" style={{ marginTop: 18 }}>
            <Link className="btn copper" href="/try">Start with a sample business</Link>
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
        <h2>Made for a phone as well as a desk</h2>
        <p className="muted">
          Adjust the numbers, run the model, and read the recommendation on a small screen. An Android app is part of the same product.
          Accounts keep each person’s models separate. Paid plans raise the limits. Card and M-Pesa checkout stay in test mode until the owner adds provider keys.
        </p>
      </section>
      <p className="footer">Daycast is a separate product. Results are model odds from the inputs you enter, not a forecast guarantee.</p>
    </main>
  );
}
