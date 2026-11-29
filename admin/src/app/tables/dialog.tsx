"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ManagedTable } from "@/lib/table-api";
import { updateTable, type TableOperation, type TableState } from "./actions";

export type TableDialogRequest = { operation: "create" } | { operation: Exclude<TableOperation, "create"> | "qr"; table: ManagedTable };

function TableForm({ operation, table, close, saved }: {
  operation: TableOperation; table?: ManagedTable; close: () => void; saved: () => void;
}) {
  const t = useTranslations("tableManagement");
  const editDetails = operation === "create" || operation === "edit";
  const [number, setNumber] = useState(table?.number ?? "");
  const [capacity, setCapacity] = useState(String(table?.capacity ?? 4));
  const [state, action, pending] = useActionState(async (previous: TableState, form: FormData) => {
    const result = await updateTable(operation, table?.id, previous, form);
    if (result.saved) saved();
    return result;
  }, {});
  return <Dialog open onOpenChange={open => { if (!open && !pending) close(); }}>
    <DialogContent showCloseButton={!pending} onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}
      onInteractOutside={event => { if (pending) event.preventDefault(); }}>
      <DialogHeader>
        <DialogTitle>{t(operation)}</DialogTitle>
        <DialogDescription>{t(`${operation}Description`, { number: table?.number ?? "" })}</DialogDescription>
      </DialogHeader>
      <form action={action} noValidate className="grid gap-4">
        {editDetails && <fieldset disabled={pending} className="grid gap-3">
          <label className="grid gap-1.5 text-sm font-medium">{t("number")}
            <Input name="number" value={number} onChange={event => setNumber(event.target.value)} required />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">{t("capacity")}
            <Input name="capacity" inputMode="numeric" value={capacity} onChange={event => setCapacity(event.target.value)} required />
          </label>
        </fieldset>}
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={close}>{t("cancel")}</Button>
          <Button disabled={pending} variant={operation === "archive" || operation === "deactivate" ? "destructive" : "default"}>
            {pending ? t("saving") : t(operation)}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function TableDialog({ request, close, saved }: { request: TableDialogRequest; close: () => void; saved: () => void }) {
  const t = useTranslations("tableManagement");
  if (request.operation !== "qr") {
    return <TableForm operation={request.operation} table={"table" in request ? request.table : undefined} close={close} saved={saved} />;
  }
  const path = "/tables/" + request.table.id + "/qr";
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t("qr")}</DialogTitle>
        <DialogDescription>{t("qrDescription", { number: request.table.number })}</DialogDescription>
      </DialogHeader>
      <div className="mx-auto rounded-xl bg-white p-3">
        <Image unoptimized width={200} height={200} src={path} alt={t("qrDescription", { number: request.table.number })} />
      </div>
      <DialogFooter>
        <Button variant="outline" asChild><a href={path + "?download=1"}><Download /> {t("download")}</a></Button>
        <Button asChild><Link href={"/tables?print=" + request.table.id} target="_blank" rel="noopener"><Printer /> {t("printOne")}</Link></Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
