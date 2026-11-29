"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { BackendError } from "@/lib/api";
import { adminRoles, requireRole } from "@/lib/auth";
import { archiveTable, saveTable } from "@/lib/table-api";

export type TableState = { error?: string; saved?: true };
export type TableOperation = "create" | "edit" | "activate" | "deactivate" | "archive";
const identifier = z.string().trim().min(1).max(50).regex(/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/);
const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(2147483647));

export async function updateTable(operation: TableOperation, id: string | undefined, _state: TableState, form: FormData): Promise<TableState> {
  const staff = await requireRole(adminRoles, { next: "/tables" });
  const t = await getTranslations("tableManagement");
  const valid = z.enum(["create", "edit", "activate", "deactivate", "archive"]).safeParse(operation);
  if (!valid.success || (operation !== "create" && !z.uuid().safeParse(id).success)) return { error: t("unavailable") };
  try {
    if (operation === "create" || operation === "edit") {
      const number = identifier.safeParse(form.get("number"));
      if (!number.success) return { error: t("invalidIdentifier") };
      const capacity = integer.safeParse(form.get("capacity"));
      if (!capacity.success) return { error: t("invalidSeats") };
      await saveTable(staff, operation === "create" ? undefined : id, { number: number.data, capacity: capacity.data });
    } else if (id && operation === "archive") {
      await archiveTable(staff, id);
    } else {
      await saveTable(staff, id, { active: operation === "activate" });
    }
  } catch (error) {
    if (error instanceof BackendError) {
      if (error.code === "TABLE_ACTIVE_SESSION") return { error: t("activeSession") };
      if (error.code === "TABLE_RESERVATIONS") return { error: t("reservationsConflict") };
      if (error.code === "CONFLICT") return { error: t("duplicate") };
      if (error.status === 404) return { error: t("unavailable") };
    }
    return { error: t("saveError") };
  }
  revalidatePath("/tables");
  revalidatePath("/table-sessions");
  return { saved: true };
}
