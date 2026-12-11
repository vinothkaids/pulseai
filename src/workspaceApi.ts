import { z } from "zod";
import { io, type Socket } from "socket.io-client";

const apiTaskSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    title: z.string().trim().min(3).max(80),
    description: z.string().trim().max(500),
    assignee: z.enum(["Olivia Rhye", "Phoenix Baker", "Lana Steiner", "Demi Wilkinson", "Candice Wu"]),
    priority: z.enum(["Low", "Medium", "High"]),
    dueDate: z.string().refine(isCalendarDate, "Expected dueDate in YYYY-MM-DD format."),
    status: z.enum(["In progress", "To do", "In review"]),
    attachmentUrl: z.string().url().refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === "https:" && (url.hostname === "cloudinary.com" || url.hostname.endsWith(".cloudinary.com"));
      } catch {
        return false;
      }
    }, "Expected an HTTPS Cloudinary attachment URL.").optional(),
  })
  .strict();

const apiTasksSchema = z.array(apiTaskSchema).max(500);

export type ApiTask = z.infer<typeof apiTaskSchema>;
export type ApiTaskInput = Omit<ApiTask, "id" | "attachmentUrl">;

const apiTaskResponseSchema = apiTaskSchema;
const authUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(["Admin", "Member"]),
}).strict();

export type AuthUser = z.infer<typeof authUserSchema>;

const workspaceActivitySchema = z.object({
  id: z.string().min(1),
  actorId: z.string().min(1),
  actorName: z.string().min(1).max(80),
  type: z.enum(["task_created", "task_updated", "task_deleted", "message_sent"]),
  target: z.string().min(1).max(100),
  detail: z.string().min(1).max(160),
  createdAt: z.string().datetime(),
}).strict();
const workspaceMessageSchema = z.object({
  id: z.string().min(1),
  authorId: z.string().min(1),
  authorName: z.string().min(1).max(80),
  text: z.string().min(1).max(1000),
  createdAt: z.string().datetime(),
}).strict();
const workspaceActivityListSchema = z.array(workspaceActivitySchema).max(100);
const workspaceMessageListSchema = z.array(workspaceMessageSchema).max(50);

export type WorkspaceActivity = z.infer<typeof workspaceActivitySchema>;
export type WorkspaceMessage = z.infer<typeof workspaceMessageSchema>;

const documentSchema = z.object({
  id: z.string().min(1),
  filename: z.string().trim().min(1).max(255),
  mimeType: z.enum([
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
  ]),
  size: z.number().int().positive().max(10 * 1024 * 1024),
  status: z.enum(["processing", "ready", "failed"]),
  chunkCount: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
}).strict();
const documentListSchema = z.array(documentSchema).max(100);
const documentQuestionResponseSchema = z.object({
  answer: z.string().trim().min(1).max(4_000),
  sources: z.array(z.object({
    chunkIndex: z.number().int().nonnegative(),
    excerpt: z.string().trim().min(1).max(360),
  }).strict()).min(1).max(5),
}).strict();

export type WorkspaceDocument = z.infer<typeof documentSchema>;
export type DocumentAnswer = z.infer<typeof documentQuestionResponseSchema>;

interface ServerToClientEvents {
  "workspace:activity": (activity: WorkspaceActivity) => void;
  "workspace:message": (message: WorkspaceMessage) => void;
}

interface ClientToServerEvents {
  "workspace:message:send": (
    payload: { text: string },
    acknowledge: (response: { ok: boolean; error?: string; message?: WorkspaceMessage }) => void,
  ) => void;
}

export type WorkspaceSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export class WorkspaceApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "WorkspaceApiError";
  }
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function apiUrl(apiBaseUrl: string, endpoint: string) {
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
  return new URL(endpoint, baseUrl);
}

function tasksUrl(apiBaseUrl: string) {
  return apiUrl(apiBaseUrl, "tasks");
}

async function authRequest(apiBaseUrl: string, endpoint: string, body?: object): Promise<AuthUser> {
  const response = await fetch(apiUrl(apiBaseUrl, `auth/${endpoint}`), {
    method: body ? "POST" : "GET",
    headers: {
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new WorkspaceApiError(
      typeof result?.error === "string" ? result.error : `The authentication API returned HTTP ${response.status}.`,
      response.status,
    );
  }
  const result = authUserSchema.safeParse(await response.json());
  if (!result.success) throw new Error("The authentication API response was invalid.");
  return result.data;
}

export async function fetchCurrentUser(apiBaseUrl: string, signal?: AbortSignal): Promise<AuthUser | null> {
  let response: Response;
  try {
    response = await fetch(apiUrl(apiBaseUrl, "auth/me"), {
      headers: { Accept: "application/json" },
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("The authentication API could not be reached.");
  }
  if (response.status === 401) return null;
  if (!response.ok) throw new WorkspaceApiError(`The authentication API returned HTTP ${response.status}.`, response.status);
  const result = authUserSchema.safeParse(await response.json());
  if (!result.success) throw new Error("The authentication API response was invalid.");
  return result.data;
}

export function login(apiBaseUrl: string, email: string, password: string) {
  return authRequest(apiBaseUrl, "login", { email, password });
}

export function register(apiBaseUrl: string, name: string, email: string, password: string) {
  return authRequest(apiBaseUrl, "register", { name, email, password });
}

export async function logout(apiBaseUrl: string): Promise<void> {
  const response = await fetch(apiUrl(apiBaseUrl, "auth/logout"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new WorkspaceApiError(`The authentication API returned HTTP ${response.status}.`, response.status);
}

export async function fetchWorkspaceTasks(apiBaseUrl: string, signal: AbortSignal): Promise<ApiTask[]> {
  const response = await fetch(tasksUrl(apiBaseUrl), {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
  });

  if (!response.ok) {
    throw new WorkspaceApiError(`The tasks API returned HTTP ${response.status}.`, response.status);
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

async function fetchWorkspaceList<T>(
  apiBaseUrl: string,
  endpoint: string,
  schema: z.ZodType<T>,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(apiUrl(apiBaseUrl, `workspace/${endpoint}`), {
    headers: { Accept: "application/json" },
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    throw new WorkspaceApiError(`The workspace ${endpoint} API returned HTTP ${response.status}.`, response.status);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!/^application\/(?:[\w.-]+\+)?json\b/i.test(contentType)) {
    throw new Error(`The workspace ${endpoint} API response was not JSON.`);
  }
  const result = schema.safeParse(await response.json());
  if (!result.success) throw new Error(`The workspace ${endpoint} API response was invalid.`);
  return result.data;
}

export function fetchWorkspaceActivity(apiBaseUrl: string, signal: AbortSignal) {
  return fetchWorkspaceList(apiBaseUrl, "activity", workspaceActivityListSchema, signal);
}

export function fetchWorkspaceMessages(apiBaseUrl: string, signal: AbortSignal) {
  return fetchWorkspaceList(apiBaseUrl, "messages", workspaceMessageListSchema, signal);
}

export function createWorkspaceSocket(apiBaseUrl: string): WorkspaceSocket {
  const endpoint = apiUrl(apiBaseUrl, "socket.io");
  return io(endpoint.origin, {
    path: endpoint.pathname,
    withCredentials: true,
    autoConnect: false,
  });
}

export async function createWorkspaceTask(
  apiBaseUrl: string,
  task: ApiTaskInput,
  attachment?: File,
): Promise<ApiTask> {
  const body = attachment ? new FormData() : JSON.stringify(task);
  if (attachment && body instanceof FormData) {
    Object.entries(task).forEach(([key, value]) => body.append(key, value));
    body.append("attachment", attachment);
  }

  const response = await fetch(tasksUrl(apiBaseUrl), {
    method: "POST",
    headers: {
      Accept: "application/json",
      ...(attachment ? {} : { "Content-Type": "application/json" }),
    },
    body,
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });

  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new WorkspaceApiError(
      typeof result?.error === "string"
        ? result.error
        : `The tasks API returned HTTP ${response.status} while creating the task.`,
      response.status,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!/^application\/(?:[\w.-]+\+)?json\b/i.test(contentType)) {
    throw new Error("The tasks API response was not JSON.");
  }

  const result = apiTaskResponseSchema.safeParse(await response.json());
  if (!result.success) {
    throw new Error("The tasks API response did not match the documented task format.");
  }
  return result.data;
}

const taskSummaryResponseSchema = z.object({
  summary: z.string().trim().min(1).max(500),
}).strict();

export async function summarizeWorkspaceTask(
  apiBaseUrl: string,
  title: string,
  description: string,
): Promise<string> {
  const response = await fetch(apiUrl(apiBaseUrl, "ai/summarize-task"), {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title, description }),
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });

  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new WorkspaceApiError(
      typeof result?.error === "string" ? result.error : `The AI summary API returned HTTP ${response.status}.`,
      response.status,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!/^application\/(?:[\w.-]+\+)?json\b/i.test(contentType)) {
    throw new Error("The AI summary API response was not JSON.");
  }
  const result = taskSummaryResponseSchema.safeParse(await response.json());
  if (!result.success) throw new Error("The AI summary API response did not match the documented format.");
  return result.data.summary;
}

export async function fetchWorkspaceDocuments(apiBaseUrl: string, signal: AbortSignal): Promise<WorkspaceDocument[]> {
  const response = await fetch(apiUrl(apiBaseUrl, "documents"), {
    headers: { Accept: "application/json" },
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    throw new WorkspaceApiError(`The documents API returned HTTP ${response.status}.`, response.status);
  }
  const result = documentListSchema.safeParse(await response.json());
  if (!result.success) throw new Error("The documents API response was invalid.");
  return result.data;
}

export async function uploadWorkspaceDocument(apiBaseUrl: string, file: File): Promise<WorkspaceDocument> {
  const body = new FormData();
  body.append("document", file);
  const response = await fetch(apiUrl(apiBaseUrl, "documents"), {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new WorkspaceApiError(
      typeof result?.error === "string" ? result.error : `The documents API returned HTTP ${response.status}.`,
      response.status,
    );
  }
  const result = documentSchema.safeParse(await response.json());
  if (!result.success) throw new Error("The documents API response was invalid.");
  return result.data;
}

export async function askWorkspaceDocument(
  apiBaseUrl: string,
  documentId: string,
  question: string,
): Promise<DocumentAnswer> {
  const response = await fetch(apiUrl(apiBaseUrl, `documents/${encodeURIComponent(documentId)}/questions`), {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ question }),
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new WorkspaceApiError(
      typeof result?.error === "string" ? result.error : `The document question API returned HTTP ${response.status}.`,
      response.status,
    );
  }
  const result = documentQuestionResponseSchema.safeParse(await response.json());
  if (!result.success) throw new Error("The document question API response was invalid.");
  return result.data;
}

export async function deleteWorkspaceDocument(apiBaseUrl: string, documentId: string): Promise<void> {
  const response = await fetch(apiUrl(apiBaseUrl, `documents/${encodeURIComponent(documentId)}`), {
    method: "DELETE",
    headers: { Accept: "application/json" },
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new WorkspaceApiError(
      typeof result?.error === "string" ? result.error : `The documents API returned HTTP ${response.status}.`,
      response.status,
    );
  }
}
