"use client";

import { useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight, Ellipsis, Grid2X2, PauseCircle, Plus, Printer, QrCode, Search } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ManagedTable } from "@/lib/table-api";
import { WorkspaceEmpty } from "@/app/restaurant-admin/workspace-state";
import { TableDialog, type TableDialogRequest } from "./dialog";

const PAGE_SIZE = 8;

function RowActions({ table, open }: { table: ManagedTable; open: (request: TableDialogRequest) => void }) {
  const t = useTranslations("tableManagement");
  const selected = useRef(false);
  const operations = ["edit", table.active ? "deactivate" : "activate", "archive"] as const;
  return <div className="flex justify-end gap-2">
    <Button variant="outline" size="sm" onClick={() => open({ operation: "qr", table })}><QrCode /> {t("qr")}</Button>
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button variant="outline" size="icon-sm" aria-label={t("actionsFor", { number: table.number })}><Ellipsis /></Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className="z-40 min-w-44 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
          onCloseAutoFocus={event => { if (selected.current) event.preventDefault(); selected.current = false; }}>
          {operations.map(operation => <DropdownMenu.Item key={operation} onSelect={() => {
            selected.current = true;
            open({ operation, table });
          }} className="cursor-default rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-muted">
            {t(operation)}
          </DropdownMenu.Item>)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>;
}

export function TableDirectory({ tables }: { tables: ManagedTable[] }) {
  const t = useTranslations("tableManagement");
  const common = useTranslations();
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<TableDialogRequest | null>(null);
  const [saved, setSaved] = useState(false);
  const active = tables.filter(table => table.active).length;
  const needle = query.trim().toLowerCase();
  const matches = tables.filter(table =>
    table.number.toLowerCase().includes(needle) && (filter === "all" || table.active === (filter === "active")),
  );
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const offset = (current - 1) * PAGE_SIZE;
  const visible = matches.slice(offset, offset + PAGE_SIZE);
  const summary = [
    { label: "total", value: tables.length, icon: Grid2X2, tone: "bg-primary/10 text-primary" },
    { label: "active", value: active, icon: CheckCircle2, tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
    { label: "inactive", value: tables.length - active, icon: PauseCircle, tone: "bg-amber-500/15 text-amber-800 dark:text-amber-200" },
  ];
  function open(request: TableDialogRequest) {
    setSaved(false);
    setDialog(request);
  }

  return <section className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p></div>
      <div className="flex flex-wrap gap-2">
        {tables.length > 0 && <Button asChild variant="outline"><Link href="/tables?print=all" target="_blank" rel="noopener"><Printer /> {t("printAll")}</Link></Button>}
        <Button onClick={() => open({ operation: "create" })}><Plus /> {t("create")}</Button>
      </div>
    </header>
    <dl className="grid gap-3 sm:grid-cols-3">
      {summary.map(({ label, value, icon: Icon, tone }) => <div key={label} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-xs sm:p-5">
        <div><dt className="text-sm text-muted-foreground">{t(label)}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{format.number(value, "quantity")}</dd></div>
        <span className={`grid size-10 place-items-center rounded-xl ${tone}`}><Icon className="size-5" aria-hidden="true" /></span>
      </div>)}
    </dl>
    {saved && <p role="status" className="rounded-lg border bg-card px-4 py-3 text-sm">{t("saved")}</p>}
    <Card className="gap-0 overflow-hidden py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:p-5">
        <h2 className="font-semibold">{t("directory")}</h2>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <div className="relative min-w-36 flex-1"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input className="pl-9 sm:w-52" aria-label={t("search")} placeholder={t("search")} value={query}
              onChange={event => { setQuery(event.target.value); setPage(1); }} /></div>
          <select aria-label={common("platform.filterByStatus")} value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="all">{common("platform.allStatuses")}</option><option value="active">{t("active")}</option><option value="inactive">{t("inactive")}</option>
          </select>
        </div>
      </div>
      {visible.length ? <table aria-label={t("directory")} className="block w-full text-left text-sm md:table">
        <thead className="hidden bg-muted/40 text-xs text-muted-foreground md:table-header-group"><tr>
          <th scope="col" className="px-5 py-3">{t("number")}</th><th scope="col" className="px-4 py-3">{t("capacity")}</th>
          <th scope="col" className="px-4 py-3">{common("platform.status")}</th><th scope="col" className="px-5 py-3 text-right">{common("menu.actions")}</th>
        </tr></thead>
        <tbody className="grid gap-3 bg-muted/20 p-3 md:table-row-group md:divide-y md:bg-transparent md:p-0">
          {visible.map(table => <tr key={table.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card p-3 md:table-row md:border-0 md:bg-transparent">
            <th scope="row" className="min-w-0 wrap-break-word text-left font-medium md:px-5 md:py-3">{common("customer.tableNumber", { number: table.number })}</th>
            <td className="text-right md:px-4 md:py-3 md:text-left"><span className="md:hidden">{t("capacity")}: </span>{format.number(table.capacity, "quantity")}</td>
            <td className="md:px-4 md:py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${table.active ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" : "bg-amber-500/15 text-amber-900 dark:text-amber-200"}`}>
              {t(table.active ? "active" : "inactive")}</span></td>
            <td className="md:px-5 md:py-3"><RowActions table={table} open={open} /></td>
          </tr>)}
        </tbody>
      </table> : <div className="p-4"><WorkspaceEmpty title={tables.length ? t("noMatches") : common("tables.noTablesYet")}>
        {tables.length > 0 && <Button variant="outline" size="sm" onClick={() => { setQuery(""); setFilter("all"); setPage(1); }}>{common("menu.clearFilters")}</Button>}
      </WorkspaceEmpty></div>}
      {!!matches.length && <nav aria-label={t("directory")} className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-5">
        <p className="text-xs text-muted-foreground" aria-live="polite">{common("customer.showingFirstLastOfCount", { first: offset + 1, last: offset + visible.length, count: matches.length })}</p>
        <div className="flex items-center gap-2 text-xs">
          <Button variant="outline" size="icon-sm" disabled={current === 1} aria-label={common("menu.previousPage")} onClick={() => setPage(current - 1)}><ChevronLeft /></Button>
          <span>{common("customer.pageCurrentOfTotal", { current, total: pages })}</span>
          <Button variant="outline" size="icon-sm" disabled={current === pages} aria-label={common("menu.nextPage")} onClick={() => setPage(current + 1)}><ChevronRight /></Button>
        </div>
      </nav>}
    </Card>
    {dialog && <TableDialog request={dialog} close={() => setDialog(null)} saved={() => { setDialog(null); setSaved(true); }} />}
  </section>;
}
