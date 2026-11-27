import { PASSWORD_MIN_LENGTH, type AuthUser } from "@einsdrei/cms";
import { ApiTokensPanel, LanguageForm, PasswordForm, ProfileForm, TwoFactorPanel } from "../client/AccountForms.js";
import type { AdminContext } from "../context.js";

export async function AccountPage({ ctx, user }: { ctx: AdminContext; user: AuthUser }) {
  const me = await ctx.cms.auth.me(user);
  const remaining = me.totpEnabled ? await ctx.cms.auth.remainingRecoveryCodes(user) : 0;
  const now = new Date().getTime();
  const tokens = (await ctx.cms.auth.listApiTokens(user)).map((token) => ({
    id: token.id,
    name: token.name,
    prefix: token.prefix,
    createdAt: token.createdAt.toISOString(),
    expiresAt: token.expiresAt.toISOString(),
    lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
    revokedAt: token.revokedAt?.toISOString() ?? null,
    expired: token.expiresAt.getTime() <= now,
  }));
  return (
    <>
      <div className="ed-page-head">
        <h1 className="ed-page-title">{ctx.i18n.t("shell.account")}</h1>
      </div>
      <div className="ed-stack">
        <ProfileForm apiPath={ctx.apiPath} name={me.name} email={me.email} />
        <LanguageForm apiPath={ctx.apiPath} current={me.uiLocale ?? null} />
        <PasswordForm apiPath={ctx.apiPath} minLength={PASSWORD_MIN_LENGTH} />
        <TwoFactorPanel apiPath={ctx.apiPath} enabled={me.totpEnabled} remaining={remaining} />
        <ApiTokensPanel apiPath={ctx.apiPath} tokens={tokens} />
      </div>
    </>
  );
}
