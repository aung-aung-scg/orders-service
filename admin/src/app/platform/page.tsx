import { redirect } from "next/navigation";
import { getFormatter, getLocale } from "next-intl/server";
import { numberingSystem } from "@/i18n/locales";
import { BackendError } from "@/lib/api";
import { listRestaurants } from "@/lib/platform-api";
import { requirePlatform } from "@/lib/platform-auth";
import { PlatformDashboard, PlatformLoadError } from "./dashboard";
import { PlatformShell } from "./shell";

export default async function PlatformPage() {
  const session = await requirePlatform();
  const restaurants = await listRestaurants(session).catch(error => {
    if (error instanceof BackendError && (error.status === 401 || error.status === 403)) redirect("/platform/login");
    return null;
  });
  const [format, locale] = await Promise.all([getFormatter(), getLocale()]);
  const rows = restaurants?.map(restaurant => ({
    ...restaurant,
    createdLabel: format.dateTime(new Date(restaurant.createdAt), {
      dateStyle: "medium", timeZone: "UTC", numberingSystem: numberingSystem(locale),
    }),
  }));
  return <PlatformShell>
    {rows ? <PlatformDashboard restaurants={rows} /> : <PlatformLoadError />}
  </PlatformShell>;
}
