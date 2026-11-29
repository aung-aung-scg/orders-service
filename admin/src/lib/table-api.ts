import "server-only";
import { z } from "zod";
import { backendFetch, request } from "./api";
import { staffCredentialHeaders } from "./auth";

const table = z.object({ id: z.uuid(), number: z.string(), capacity: z.number().int(), active: z.boolean() });
export type ManagedTable = z.infer<typeof table>;
type Staff = Parameters<typeof staffCredentialHeaders>[0];

export function listTables(staff: Staff) {
  return request("/tables", z.array(table), { cache: "no-store", headers: staffCredentialHeaders(staff) });
}

export function getTableQr(staff: Staff, id: string, signal: AbortSignal) {
  return backendFetch("/tables/" + encodeURIComponent(id) + "/qr", { cache: "no-store", headers: staffCredentialHeaders(staff), signal });
}

export function saveTable(staff: Staff, id: string | undefined, input: { number?: string; capacity?: number; active?: boolean }) {
  return request(id ? "/tables/" + encodeURIComponent(id) : "/tables", table, {
    method: id ? "PATCH" : "POST", cache: "no-store",
    headers: { ...staffCredentialHeaders(staff), "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
}

export function archiveTable(staff: Staff, id: string) {
  return request("/tables/" + encodeURIComponent(id), z.undefined(), {
    method: "DELETE", cache: "no-store", headers: staffCredentialHeaders(staff),
  });
}
