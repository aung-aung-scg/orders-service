import { getLocale, getTranslations } from "next-intl/server";
import { adminRoles, requireRole } from "@/lib/auth";
import { listMenu } from "@/lib/menu-api";
import { baht } from "@/lib/pos-schema";
import { WorkspaceLoadError } from "@/app/restaurant-admin/workspace-state";
import { MenuDirectory } from "./directory";

export default async function MenuPage() {
  const t = await getTranslations();
  await requireRole(adminRoles, { next: "/menu" });
  const items = await listMenu().catch(() => null);
  const locale = await getLocale();
  return items ? <MenuDirectory items={items.map(item => ({ ...item, priceLabel: baht(item.priceMinor, locale) }))} /> : <div className="space-y-6">
    <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("menu.menu")}</h1>
    <WorkspaceLoadError message={t("menu.couldnTLoadTheMenu")} />
  </div>;
}
