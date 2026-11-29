import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import messages from "../messages/my.json";
import { MenuDirectory } from "../src/app/menu/directory";
import { PlatformDashboard } from "../src/app/platform/dashboard";
import { quantityFormats } from "../src/i18n/locales";
import { baht } from "../src/lib/pos-schema";

vi.mock("../src/app/menu/controls", () => ({ AvailabilitySwitch: () => null, MenuEditor: () => null }));
vi.mock("../src/app/platform/restaurant-dialog", () => ({ RestaurantDialog: () => null }));
vi.mock("@/app/restaurant-admin/workspace-state", () => ({ WorkspaceEmpty: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: ({ children }: { children: ReactNode }) => <button>{children}</button> }));
vi.mock("@/components/ui/card", () => ({ Card: ({ children }: { children: ReactNode }) => <section>{children}</section> }));
vi.mock("@/components/ui/input", () => ({ Input: () => <input /> }));
vi.mock("@/lib/menu-image", () => ({ menuImagePath: () => undefined }));

test("dashboard counts and pagination agree when Intl defaults differ", () => {
  const formats = quantityFormats("my");
  const restaurants = ["A", "B"].map(id => ({
    id, slug: id.toLowerCase(), name: id, active: true,
    createdAt: "2026-11-28T00:00:00.000Z", createdLabel: "၂၈ နို ၂၀၂၆",
  }));
  const items = restaurants.map(({ id, name }) => ({
    id, name, available: true, priceMinor: 12345, priceLabel: baht(12345, "my"),
  }));
  const render = (locale: string) => renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} formats={formats} messages={messages} timeZone="UTC">
      <PlatformDashboard restaurants={restaurants} />
      <MenuDirectory items={items} />
    </NextIntlClientProvider>,
  );
  const server = render("my-u-nu-mymr");
  const browser = render("my-u-nu-latn");
  expect(browser).toBe(server);
  expect(browser).toContain(">၂</dd>");
  expect(browser).toContain("၂၈ နို ၂၀၂၆");
  expect(browser).toContain(items[0].priceLabel);
});
