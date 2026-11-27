export default function NotFound() {
  return (
    <section className="l-page-head l-not-found">
      <p className="l-label">Fehler 404</p>
      <h1 className="l-page-head__title">Diese Seite gibt es nicht</h1>
      <p className="l-page-head__intro">Vielleicht wurde sie verschoben. Hier geht es weiter:</p>
      <div className="l-actions">
        <a className="l-button l-button--primary" href="/girls">
          Girls diese Woche
        </a>
        <a className="l-button l-button--secondary" href="/">
          Zur Startseite
        </a>
      </div>
    </section>
  );
}
