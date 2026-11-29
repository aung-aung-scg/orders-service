import { getTranslations } from "next-intl/server";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { adminRoles, requireRole } from "@/lib/auth";
import { listTables } from "@/lib/table-api";
import { PrintButton } from "./print-button";
import { TableDirectory } from "./directory";

export default async function TablesPage({ searchParams }: PageProps<"/tables">) {
  const staff = await requireRole(adminRoles, { next: "/tables" });
  const tables = await listTables(staff);
  const { print } = await searchParams;
  if (typeof print !== "string") return <TableDirectory tables={tables} />;

  const selected = print === "all" ? tables : tables.filter(table => table.id === print);
  if (!selected.length) notFound();
  const t = await getTranslations();
  return <section className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <h1 className="text-3xl font-semibold tracking-tight">{t("tables.tableQrCodes")}</h1>
      <div className="flex gap-2">
        <Button asChild variant="outline"><Link href="/tables">{t("booking.back")}</Link></Button>
        <PrintButton />
      </div>
    </header>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:block">
      {selected.map(table => <li key={table.id} className="print:break-inside-avoid print:break-after-page print:last:break-after-auto">
        <Card className="items-center gap-4 p-5 text-center print:mx-auto print:mt-16 print:w-[4in] print:border-black print:bg-white print:p-8 print:text-black print:shadow-none print:ring-0">
          <h2 className="text-2xl font-semibold">{t("customer.tableNumber", { number: table.number })}</h2>
          <div className="rounded-xl bg-white p-2">
            <Image unoptimized loading="eager" width={200} height={200} src={`/tables/${table.id}/qr`} alt={t("tables.qrCodeForTableP0", { p0: table.number })} className="size-44 print:size-64" />
          </div>
          {!table.active && <Badge variant="outline" className="print:text-black">{t("tables.inactive")}</Badge>}
        </Card>
      </li>)}
    </ul>
  </section>;
}
