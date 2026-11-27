import "@fontsource-variable/inter";
import "@einsdrei/cms-admin/styles.css";
import { AdminDocument } from "@einsdrei/cms-admin";
import type { ReactNode } from "react";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminDocument>{children}</AdminDocument>;
}
