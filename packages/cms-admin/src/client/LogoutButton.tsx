"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { apiRequest } from "./api.js";

export function LogoutButton({ apiPath, loginPath }: { apiPath: string; loginPath: string }) {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className="ed-icon-button"
      aria-label="Abmelden"
      title="Abmelden"
      disabled={pending}
      onClick={() => {
        setPending(true);
        void apiRequest(`${apiPath}/auth/logout`, "POST").then(() => {
          window.location.assign(loginPath);
        });
      }}
    >
      <LogOut className="ed-icon" aria-hidden />
    </button>
  );
}
