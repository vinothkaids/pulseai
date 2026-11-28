import { z } from "zod";

const apiTaskSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    title: z.string().trim().min(3).max(80),
    description: z.string().trim().max(500),
    assignee: z.enum(["Olivia Rhye", "Phoenix Baker", "Lana Steiner", "Demi Wilkinson", "Candice Wu"]),
    priority: z.enum(["Low", "Medium", "High"]),
    dueDate: z.string().refine(isCalendarDate, "Expected dueDate in YYYY-MM-DD format."),
    status: z.enum(["In progress", "To do", "In review"]),
  })
  .strict();

const apiTasksSchema = z.array(apiTaskSchema).max(500);

export type ApiTask = z.infer<typeof apiTaskSchema>;

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function tasksUrl(apiBaseUrl: string) {
  let baseUrl: URL;
  try {
    baseUrl = new URL(apiBaseUrl);
  } catch {
    throw new Error("The API base URL is not a valid URL.");
  }

  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(baseUrl.hostname);
  if (
    (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && isLoopback)) ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new Error("The API base URL must use HTTPS (HTTP is allowed only for localhost) and must not include credentials, a query, or a fragment.");
  }

  baseUrl.pathname = `${baseUrl.pathname.replace(/\/+$/, "")}/`;
  return new URL("tasks", baseUrl);
}

export async function fetchWorkspaceTasks(apiBaseUrl: string, signal: AbortSignal): Promise<ApiTask[]> {
  const response = await fetch(tasksUrl(apiBaseUrl), {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal,
  });

  if (!response.ok) {
    throw new Error(`The tasks API returned HTTP ${response.status}.`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!/^application\/(?:[\w.-]+\+)?json\b/i.test(contentType)) {
    throw new Error("The tasks API response was not JSON.");
  }

  const result = apiTasksSchema.safeParse(await response.json());
  if (!result.success) {
    throw new Error("The tasks API response did not match the documented task format.");
  }

  return result.data;
}
