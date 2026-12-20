import type { listPeople } from "@/db/queries";

export type Person = Awaited<ReturnType<typeof listPeople>>[number];
