import { localePath } from "../../einsdrei.config";
import { getLocale, getT } from "../../src/site/data";

export default async function NotFound() {
  const [locale, t] = await Promise.all([getLocale(), getT()]);
  return (
    <section className="l-page-head l-not-found">
      <p className="l-label">{t("notFoundLabel")}</p>
      <h1 className="l-page-head__title">{t("notFoundTitle")}</h1>
      <p className="l-page-head__intro">{t("notFoundText")}</p>
      <div className="l-actions">
        <a className="l-button l-button--primary" href={localePath(locale, "/girls")}>
          {t("girlsThisWeek")}
        </a>
        <a className="l-button l-button--secondary" href={localePath(locale, "/")}>
          {t("home")}
        </a>
      </div>
    </section>
  );
}
