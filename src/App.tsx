import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Command,
  Filter,
  FileText,
  Gauge,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Plus,
  Send,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { z } from "zod";
import {
  createWorkspaceTask,
  createWorkspaceSocket,
  askWorkspaceDocument,
  deleteWorkspaceDocument,
  fetchCurrentUser,
  fetchWorkspaceDocuments,
  fetchWorkspaceActivity,
  fetchWorkspaceMessages,
  fetchWorkspaceTasks,
  login,
  logout,
  register,
  summarizeWorkspaceTask,
  uploadWorkspaceDocument,
  WorkspaceApiError,
  type AuthUser,
  type DocumentAnswer,
  type WorkspaceActivity,
  type WorkspaceMessage,
  type WorkspaceDocument,
  type WorkspaceSocket,
} from "./workspaceApi";

const taskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Add a title with at least 3 characters.")
      .max(80, "Keep the title under 80 characters."),
    description: z
      .string()
      .trim()
      .max(500, "Keep the description under 500 characters."),
    assignee: z
      .string()
      .min(1, "Choose an owner for this task.")
      .pipe(z.enum(["Olivia Rhye", "Phoenix Baker", "Lana Steiner", "Demi Wilkinson", "Candice Wu"])),
    priority: z.enum(["Low", "Medium", "High"]),
    dueDate: z
      .string()
      .min(1, "Choose a due date.")
      .refine((value) => value === "" || isCalendarDate(value), "Enter a valid due date."),
    status: z.enum(["In progress", "To do", "In review"]),
  })
  .strict();

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateAfterDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

type TaskInput = z.infer<typeof taskSchema>;
type TaskForm = z.input<typeof taskSchema>;
type Task = TaskInput & { id: string; initials: string; color: string; attachmentUrl?: string };

const initialTasks: Task[] = [
  {
    id: "PW-2048",
    title: "Finalize Q3 product roadmap",
    description: "Align milestones with the product and engineering teams.",
    assignee: "Olivia Rhye",
    initials: "OR",
    color: "lavender",
    priority: "High",
    dueDate: dateAfterDays(1),
    status: "In progress",
  },
  {
    id: "PW-2047",
    title: "Review customer interview notes",
    description: "Summarize common onboarding friction points.",
    assignee: "Phoenix Baker",
    initials: "PB",
    color: "peach",
    priority: "Medium",
    dueDate: dateAfterDays(2),
    status: "To do",
  },
  {
    id: "PW-2046",
    title: "Update enterprise security docs",
    description: "Refresh access control and data retention guidance.",
    assignee: "Lana Steiner",
    initials: "LS",
    color: "mint",
    priority: "High",
    dueDate: dateAfterDays(3),
    status: "In review",
  },
  {
    id: "PW-2045",
    title: "Prepare launch email campaign",
    description: "Create a first draft for the upcoming release.",
    assignee: "Demi Wilkinson",
    initials: "DW",
    color: "blue",
    priority: "Low",
    dueDate: dateAfterDays(4),
    status: "To do",
  },
];

const navItems: { label: WorkspacePage; icon: typeof LayoutDashboard }[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Tasks", icon: CheckCircle2 },
  { label: "Documents", icon: FileText },
  { label: "Analytics", icon: BarChart3 },
  { label: "Activity", icon: Activity },
];

type WorkspacePage = "Overview" | "Tasks" | "Documents" | "Analytics" | "Activity" | "Settings";
type ApiState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "connected"; taskCount: number }
  | { status: "error"; message: string };

function pageFromHash(hash: string): WorkspacePage {
  const page = hash.slice(1).toLowerCase();
  if (page === "tasks") return "Tasks";
  if (page === "documents") return "Documents";
  if (page === "analytics") return "Analytics";
  if (page === "activity") return "Activity";
  if (page === "settings") return "Settings";
  return "Overview";
}

const people = [
  { name: "Olivia Rhye", initials: "OR", color: "lavender" },
  { name: "Phoenix Baker", initials: "PB", color: "peach" },
  { name: "Lana Steiner", initials: "LS", color: "mint" },
  { name: "Demi Wilkinson", initials: "DW", color: "blue" },
  { name: "Candice Wu", initials: "CW", color: "gold" },
];

function SystemBanner() {
  const [checkedAt, setCheckedAt] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setCheckedAt(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="system-banner" role="status" aria-live="polite">
      <span className="system-indicator"><span /></span>
      <span className="system-copy">
        <strong>All systems operational</strong>
        <span className="system-separator">·</span>
        <span>Workspace secured and running smoothly</span>
      </span>
      <span className="system-checked">
        <Activity size={14} />
        Updated {checkedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </span>
    </div>
  );
}

function Avatar({
  initials,
  color,
  className = "",
}: {
  initials: string;
  color: string;
  className?: string;
}) {
  return <span className={`avatar avatar-${color} ${className}`}>{initials}</span>;
}

function Sidebar({
  activeNav,
  onNavigate,
  onCreateTask,
  isOpen,
  onClose,
  taskCount,
  user,
  onLogout,
  unreadCount,
}: {
  activeNav: WorkspacePage;
  onNavigate: (label: WorkspacePage) => void;
  onCreateTask: () => void;
  isOpen: boolean;
  onClose: () => void;
  taskCount: number;
  user: AuthUser | null;
  onLogout: () => void;
  unreadCount: number;
}) {
  return (
    <>
      {isOpen && <button className="sidebar-backdrop" onClick={onClose} aria-label="Close navigation" />}
      <aside className={`sidebar ${isOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><span /><span /><span /></div>
          <span>pulseworks<span className="brand-ai">.ai</span></span>
          <button className="sidebar-close icon-button" onClick={onClose} aria-label="Close navigation"><X size={18} /></button>
        </div>

        <button className="workspace-switcher">
          <span className="workspace-symbol">P</span>
          <span className="workspace-info"><strong>PulseWorks</strong><small>Pro workspace</small></span>
          <ChevronDown size={16} />
        </button>

        <div className="side-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navItems.map(({ label, icon: Icon }) => (
            <button
              className={`nav-item ${activeNav === label ? "nav-item-active" : ""}`}
              key={label}
              onClick={() => {
                onNavigate(label);
                onClose();
              }}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {label === "Tasks" && <span className="nav-count">{taskCount}</span>}
              {label === "Activity" && unreadCount > 0 && <span className="nav-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
            </button>
          ))}
        </nav>

        <div className="projects-heading">
          <span className="side-label">YOUR PROJECTS</span>
          <button className="quiet-icon" aria-label="Add project"><Plus size={16} /></button>
        </div>
        <div className="project-list">
          <button className="project-item"><span className="project-dot dot-purple" />Product launch<span className="project-more">•••</span></button>
          <button className="project-item"><span className="project-dot dot-orange" />Website redesign</button>
          <button className="project-item"><span className="project-dot dot-green" />Customer research</button>
        </div>

        <div className="sidebar-spacer" />
        <div className="sidebar-ai-card">
          <div className="ai-icon"><Sparkles size={16} /></div>
          <strong>AI task auto-summarizer</strong>
          <p>Turn task details into a clear, concise summary.</p>
          <button onClick={onCreateTask}>Summarize a task <ArrowRight size={14} /></button>
          <span className="ai-card-glow" />
        </div>

        <div className="sidebar-links">
          <button className={`nav-item ${activeNav === "Settings" ? "nav-item-active" : ""}`} onClick={() => { onNavigate("Settings"); onClose(); }}><Settings2 size={18} strokeWidth={1.8} /><span>Settings</span></button>
          <button className="nav-item"><CircleHelp size={18} strokeWidth={1.8} /><span>Help & support</span></button>
        </div>
        <div className="sidebar-profile">
          <Avatar initials={user?.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() ?? "AC"} color="navy" />
          <span className="profile-info"><strong>{user?.name ?? "Alex Chen"}</strong><small>{user?.role ?? "Demo workspace"}</small></span>
          {user && <button className="profile-logout" onClick={onLogout} aria-label="Sign out"><LogOut size={15} /></button>}
        </div>
      </aside>
    </>
  );
}

function Navbar({
  onMenu,
  activePage,
  user,
  onNotifications,
  unreadCount,
}: {
  onMenu: () => void;
  activePage: WorkspacePage;
  user: AuthUser | null;
  onNotifications: () => void;
  unreadCount: number;
}) {
  return (
    <header className="topbar">
      <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={onMenu}><Menu size={20} /></button>
      <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{activePage}</strong></div>
      <div className="topbar-actions">
        <button className="search-trigger" aria-label="Search">
          <Search size={16} /><span>Search anything...</span><kbd><Command size={11} /> K</kbd>
        </button>
        <button className="icon-button notification-button" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} onClick={onNotifications}>
          <Bell size={19} />{unreadCount > 0 && <span className="notification-dot" />}
        </button>
        <Avatar initials={user?.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() ?? "AC"} color="navy" className="topbar-avatar" />
      </div>
    </header>
  );
}

function MetricCard({
  title,
  value,
  detail,
  icon,
  tone,
  trend,
}: {
  title: string;
  value: string;
  detail: string;
  icon: ReactNode;
  tone: string;
  trend: string;
}) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span>{title}</span>
        <span className={`metric-icon ${tone}`}>{icon}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-foot"><span className="trend"><ArrowUp size={13} />{trend}</span><span>{detail}</span></div>
    </article>
  );
}

function TaskCard({ task }: { task: Task }) {
  return (
    <article className="task-card">
      <div className="task-main">
        <span className={`task-check ${task.status === "In review" ? "task-check-review" : ""}`}>
          {task.status === "In review" ? <Clock3 size={15} /> : null}
        </span>
        <div className="task-copy">
          <h3>{task.title}</h3>
          <p>{task.id} <span>·</span> {task.description}</p>
          {task.attachmentUrl && <a className="task-attachment" href={task.attachmentUrl} target="_blank" rel="noreferrer"><Paperclip size={12} /> View attachment</a>}
        </div>
      </div>
      <div className={`task-status status-${task.status.toLowerCase().replace(" ", "-")}`}>
        <span />{task.status}
      </div>
      <span className={`priority priority-${task.priority.toLowerCase()}`}>
        {task.priority === "High" ? <ArrowUp size={13} /> : task.priority === "Low" ? <ArrowDown size={13} /> : null}
        {task.priority}
      </span>
      <span className="task-due">{new Date(`${task.dueDate}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
      <span className="task-owner"><Avatar initials={task.initials} color={task.color} /><span>{task.assignee}</span></span>
      <button className="quiet-icon task-more" aria-label={`More options for ${task.title}`}><MoreHorizontal size={18} /></button>
    </article>
  );
}

function TaskModal({
  onClose,
  onCreate,
  onSummarize,
}: {
  onClose: () => void;
  onCreate: (task: TaskInput, attachment?: File) => Promise<void>;
  onSummarize: (title: string, description: string) => Promise<string>;
}) {
  const [form, setForm] = useState<TaskForm>({
    title: "",
    description: "",
    assignee: "",
    priority: "Medium",
    dueDate: "",
    status: "To do",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof TaskInput, string>>>({});
  const [attachment, setAttachment] = useState<File>();
  const [attachmentError, setAttachmentError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [isSummarizing, setIsSummarizing] = useState(false);

  function updateField<K extends keyof TaskForm>(key: K, value: TaskForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setSummaryError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (attachmentError) return;
    const result = taskSchema.safeParse(form);
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((issue) => [issue.path[0] as keyof TaskInput, issue.message])));
      return;
    }
    setIsSubmitting(true);
    setSubmitError("");
    try {
      await onCreate(result.data, attachment);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "The task could not be created.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSummarize() {
    if (isSubmitting) return;
    setSummaryError("");
    setIsSummarizing(true);
    try {
      const summary = await onSummarize(form.title, form.description);
      updateField("description", summary);
    } catch (error) {
      setSummaryError(error instanceof Error ? error.message : "The task summary could not be generated.");
    } finally {
      setIsSummarizing(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="task-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <div>
            <span className="modal-eyebrow"><Sparkles size={13} /> NEW TASK</span>
            <h2 id="modal-title">Create a task</h2>
            <p>Add a little clarity to what comes next.</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>
        <form className="task-form" onSubmit={handleSubmit} noValidate>
          <label className="form-field">
            <span>Task name <em>*</em></span>
            <input autoFocus value={form.title} onChange={(event) => updateField("title", event.target.value)} placeholder="e.g. Prepare customer launch plan" aria-invalid={Boolean(errors.title)} />
            {errors.title && <small className="field-error">{errors.title}</small>}
          </label>
          <div className="form-field description-field">
            <label className="field-label" htmlFor="task-description">Description <small>Optional</small></label>
            <textarea id="task-description" rows={3} value={form.description} onChange={(event) => updateField("description", event.target.value)} placeholder="What needs to be done? Add useful context for your team." aria-invalid={Boolean(errors.description)} />
            {errors.description && <small className="field-error">{errors.description}</small>}
            <button type="button" className="summarize-button" onClick={handleSummarize} disabled={isSummarizing || isSubmitting}>
              <Sparkles size={14} /> {isSummarizing ? "Summarizing..." : "Generate AI summary"}
            </button>
            {summaryError && <small className="field-error" role="alert">{summaryError}</small>}
          </div>
          <div className="form-grid">
            <label className="form-field">
              <span>Assignee <em>*</em></span>
              <select value={form.assignee} onChange={(event) => updateField("assignee", event.target.value)} aria-invalid={Boolean(errors.assignee)}>
                <option value="">Select a teammate</option>
                {people.map((person) => <option key={person.name} value={person.name}>{person.name}</option>)}
              </select>
              {errors.assignee && <small className="field-error">{errors.assignee}</small>}
            </label>
            <label className="form-field">
              <span>Due date <em>*</em></span>
              <input type="date" value={form.dueDate} onChange={(event) => updateField("dueDate", event.target.value)} aria-invalid={Boolean(errors.dueDate)} />
              {errors.dueDate && <small className="field-error">{errors.dueDate}</small>}
            </label>
            <label className="form-field">
              <span>Priority</span>
              <select value={form.priority} onChange={(event) => updateField("priority", event.target.value as TaskInput["priority"])}>
                <option>Low</option><option>Medium</option><option>High</option>
              </select>
            </label>
            <label className="form-field">
              <span>Status</span>
              <select value={form.status} onChange={(event) => updateField("status", event.target.value as TaskInput["status"])}>
                <option>To do</option><option>In progress</option><option>In review</option>
              </select>
            </label>
          </div>
          <label className="form-field attachment-field">
            <span>Image attachment <small>Optional · max 5 MB</small></span>
            <input
              type="file"
              accept="image/*"
              aria-invalid={Boolean(attachmentError)}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setAttachmentError("");
                setAttachment(undefined);
                if (!file) return;
                if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
                  setAttachmentError("Choose a raster image file.");
                  event.target.value = "";
                  return;
                }
                if (file.size > 5 * 1024 * 1024) {
                  setAttachmentError("Choose an image that is 5 MB or smaller.");
                  event.target.value = "";
                  return;
                }
                setAttachment(file);
              }}
            />
            {attachment && <small className="attachment-name">{attachment.name}</small>}
            {attachmentError && <small className="field-error">{attachmentError}</small>}
          </label>
          {submitError && <div className="submission-error" role="alert">{submitError}</div>}
          <div className="form-footer">
            <span><LockKeyhole size={13} /> Only workspace members can see this task</span>
            <div><button type="button" className="button button-quiet" onClick={onClose} disabled={isSubmitting || isSummarizing}>Cancel</button><button type="submit" className="button button-primary" disabled={isSubmitting || isSummarizing}><Plus size={16} /> {isSubmitting ? "Creating..." : "Create task"}</button></div>
          </div>
        </form>
      </section>
    </div>
  );
}

function TasksPage({
  tasks,
  filter,
  onFilterChange,
  onCreateTask,
}: {
  tasks: Task[];
  filter: string;
  onFilterChange: (filter: string) => void;
  onCreateTask: () => void;
}) {
  const visibleTasks = filter === "All tasks" ? tasks : tasks.filter((task) => task.status === filter);

  return (
    <>
      <section className="welcome-row">
        <div>
          <div className="date-line">WORKSPACE</div>
          <h1>Tasks <span>✦</span></h1>
          <p>Plan, prioritize, and keep every task moving.</p>
        </div>
        <button className="button button-primary create-button" onClick={onCreateTask}><Plus size={17} /> Create task</button>
      </section>
      <section className="tasks-panel panel standalone-panel">
        <div className="panel-heading">
          <div><div className="panel-title-row"><h2>All tasks</h2><span className="task-total">{visibleTasks.length}</span></div><p>Tasks across your workspace.</p></div>
          <div className="panel-actions">
            <label className="filter-select"><Filter size={14} /><select value={filter} onChange={(event) => onFilterChange(event.target.value)} aria-label="Filter tasks"><option>All tasks</option><option>To do</option><option>In progress</option><option>In review</option></select><ChevronDown size={14} /></label>
            <button className="button button-small button-outline" onClick={onCreateTask}><Plus size={15} /> Add task</button>
          </div>
        </div>
        <div className="task-table-head"><span>TASK</span><span>STATUS</span><span>PRIORITY</span><span>DUE DATE</span><span>ASSIGNEE</span><span /></div>
        <div className="task-list">
          {visibleTasks.length > 0 ? visibleTasks.map((task) => <TaskCard task={task} key={task.id} />) : (
            <div className="empty-tasks"><CheckCircle2 size={24} /><strong>You’re all caught up</strong><span>There are no tasks in this view.</span></div>
          )}
        </div>
      </section>
    </>
  );
}

function AnalyticsPage({ tasks }: { tasks: Task[] }) {
  const denominator = Math.max(tasks.length, 1);
  const statusCounts = [
    { status: "To do", count: tasks.filter((task) => task.status === "To do").length, tone: "analytics-todo" },
    { status: "In progress", count: tasks.filter((task) => task.status === "In progress").length, tone: "analytics-progress" },
    { status: "In review", count: tasks.filter((task) => task.status === "In review").length, tone: "analytics-review" },
  ];

  return (
    <>
      <section className="welcome-row">
        <div>
          <div className="date-line">WORKSPACE INSIGHTS</div>
          <h1>Analytics <span>✦</span></h1>
          <p>A live snapshot of task status and team workload.</p>
        </div>
      </section>
      <section className="metrics-grid" aria-label="Task analytics">
        <MetricCard title="Total tasks" value={`${tasks.length}`} detail="in this workspace" trend="Live" icon={<CheckCircle2 size={18} />} tone="metric-lilac" />
        <MetricCard title="In progress" value={`${statusCounts[1].count}`} detail="currently moving" trend={`${Math.round(statusCounts[1].count / denominator * 100)}%`} icon={<Gauge size={18} />} tone="metric-blue" />
        <MetricCard title="In review" value={`${statusCounts[2].count}`} detail="awaiting review" trend={`${Math.round(statusCounts[2].count / denominator * 100)}%`} icon={<Clock3 size={18} />} tone="metric-green" />
        <MetricCard title="High priority" value={`${tasks.filter((task) => task.priority === "High").length}`} detail="needs attention" trend="Priority" icon={<ArrowUp size={18} />} tone="metric-peach" />
      </section>
      <section className="analytics-panel panel">
        <div className="side-panel-heading"><div><h2>Tasks by status</h2><p>Distribution of current workspace tasks.</p></div><Activity size={18} /></div>
        <div className="analytics-breakdown">
          {statusCounts.map(({ status, count, tone }) => (
            <div className="analytics-row" key={status}>
              <span>{status}</span>
              <div className="analytics-track"><span className={tone} style={{ width: `${count / denominator * 100}%` }} /></div>
              <strong>{count}</strong>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function relativeTime(value: string) {
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (elapsedSeconds < 60) return "Just now";
  if (elapsedSeconds < 3600) return `${Math.floor(elapsedSeconds / 60)}m ago`;
  if (elapsedSeconds < 86_400) return `${Math.floor(elapsedSeconds / 3600)}h ago`;
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function initialsFor(name: string) {
  return name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

function ActivityPage({
  activities,
  messages,
  connectionState,
  user,
  error,
  onSendMessage,
}: {
  activities: WorkspaceActivity[];
  messages: WorkspaceMessage[];
  connectionState: "unavailable" | "connecting" | "connected" | "disconnected";
  user: AuthUser | null;
  error: string;
  onSendMessage: (text: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError("");
    try {
      await onSendMessage(text);
      setDraft("");
    } catch (reason) {
      setSendError(reason instanceof Error ? reason.message : "The message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  const connectionText = {
    unavailable: "Realtime unavailable",
    connecting: "Connecting",
    connected: "Live",
    disconnected: "Reconnecting",
  }[connectionState];

  return (
    <>
      <section className="welcome-row">
        <div>
          <div className="date-line">WORKSPACE</div>
          <h1>Activity <span>✦</span></h1>
          <p>Follow workspace updates and keep the conversation moving.</p>
        </div>
        <span className={`realtime-status realtime-${connectionState}`} role="status">
          <span />{connectionText}
        </span>
      </section>
      {error && <div className="api-alert" role="alert"><ShieldCheck size={15} />{error}</div>}
      <section className="activity-layout">
        <div className="activity-feed panel">
          <div className="activity-panel-heading">
            <div><h2>Live activity</h2><p>Recent changes across your workspace.</p></div>
            <Activity size={18} />
          </div>
          {activities.length ? (
            <ol className="activity-list">
              {activities.map((entry) => (
                <li className="activity-entry" key={entry.id}>
                  <Avatar initials={initialsFor(entry.actorName)} color="lavender" />
                  <div className="activity-entry-copy">
                    <strong>{entry.actorName}</strong>
                    <span>{entry.detail}</span>
                    <small>{relativeTime(entry.createdAt)}</small>
                  </div>
                  <span className={`activity-kind activity-kind-${entry.type}`} aria-hidden="true">
                    {entry.type === "message_sent" ? <MessageCircle size={14} /> : <CheckCircle2 size={14} />}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="activity-empty"><Activity size={24} /><strong>No activity yet</strong><span>Task changes and chat messages will appear here.</span></div>
          )}
        </div>
        <section className="chat-panel panel" aria-label="Workspace chat">
          <div className="activity-panel-heading">
            <div><h2>Workspace chat</h2><p>Messages are visible to signed-in members.</p></div>
            <MessageCircle size={18} />
          </div>
          <div className="chat-messages" aria-live="polite">
            {messages.length ? messages.map((message) => {
              const isOwnMessage = message.authorId === user?.id;
              return (
                <article className={`chat-message ${isOwnMessage ? "chat-message-own" : ""}`} key={message.id}>
                  {!isOwnMessage && <Avatar initials={initialsFor(message.authorName)} color="mint" />}
                  <div className="chat-bubble">
                    {!isOwnMessage && <strong>{message.authorName}</strong>}
                    <p>{message.text}</p>
                    <time dateTime={message.createdAt}>{relativeTime(message.createdAt)}</time>
                  </div>
                </article>
              );
            }) : (
              <div className="chat-empty"><MessageCircle size={22} /><span>Start the conversation with your team.</span></div>
            )}
          </div>
          {connectionState !== "connected" && (
            <p className="chat-connection-hint">
              {connectionState === "unavailable"
                ? "Sign in with the API configured to use live chat."
                : "Live chat is reconnecting. Your session is being checked."}
            </p>
          )}
          {sendError && <p className="chat-error" role="alert">{sendError}</p>}
          <form className="chat-composer" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="workspace-message">Message your workspace</label>
            <input id="workspace-message" value={draft} maxLength={1000} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message..." disabled={connectionState !== "connected" || sending} />
            <button type="submit" className="button button-primary" aria-label="Send message" disabled={connectionState !== "connected" || sending || !draft.trim()}><Send size={15} /></button>
          </form>
        </section>
      </section>
    </>
  );
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function DocumentsPage({
  documents,
  loading,
  error,
  apiConfigured,
  onUpload,
  onAsk,
  onDelete,
}: {
  documents: WorkspaceDocument[];
  loading: boolean;
  error: string;
  apiConfigured: boolean;
  onUpload: (file: File) => Promise<void>;
  onAsk: (documentId: string, question: string) => Promise<DocumentAnswer>;
  onDelete: (documentId: string) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<DocumentAnswer | null>(null);
  const [asking, setAsking] = useState(false);
  const [questionError, setQuestionError] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const selectedDocument = documents.find((document) => document.id === selectedId);

  useEffect(() => {
    if (!selectedId && documents.length) setSelectedId(documents[0].id);
    if (selectedId && !documents.some((document) => document.id === selectedId)) {
      setSelectedId(documents[0]?.id ?? "");
      setAnswer(null);
    }
  }, [documents, selectedId]);

  async function handleUpload(file?: File) {
    if (!file || uploading) return;
    setUploadError("");
    const allowedTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
    ];
    if (!allowedTypes.includes(file.type)) {
      setUploadError("Choose a PDF, DOCX, or TXT document.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("Choose a document that is 10 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      await onUpload(file);
      setSelectedId("");
    } catch (reason) {
      setUploadError(reason instanceof Error ? reason.message : "The document could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  async function handleQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!selectedDocument || !trimmedQuestion || asking) return;
    setAsking(true);
    setQuestionError("");
    setAnswer(null);
    try {
      setAnswer(await onAsk(selectedDocument.id, trimmedQuestion));
    } catch (reason) {
      setQuestionError(reason instanceof Error ? reason.message : "The question could not be answered.");
    } finally {
      setAsking(false);
    }
  }

  async function handleDelete(documentId: string) {
    setDeletingId(documentId);
    setQuestionError("");
    try {
      await onDelete(documentId);
      setAnswer(null);
    } catch (reason) {
      setQuestionError(reason instanceof Error ? reason.message : "The document could not be deleted.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <>
      <section className="welcome-row">
        <div>
          <div className="date-line">DOCUMENT INTELLIGENCE</div>
          <h1>Ask your documents <span>✦</span></h1>
          <p>Upload a document, then ask questions grounded in its content.</p>
        </div>
        <label className={`button button-primary create-button document-upload-button ${!apiConfigured || uploading ? "button-disabled" : ""}`}>
          <Upload size={16} /> {uploading ? "Indexing..." : "Upload document"}
          <input
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            disabled={!apiConfigured || uploading}
            onChange={(event) => {
              void handleUpload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </section>
      {!apiConfigured && (
        <div className="api-alert" role="status"><ShieldCheck size={15} />Configure the backend and its AI/vector credentials to upload documents.</div>
      )}
      {(error || uploadError) && <div className="api-alert" role="alert"><ShieldCheck size={15} />{error || uploadError}</div>}
      <section className="documents-layout">
        <aside className="documents-library panel">
          <div className="documents-heading"><div><h2>Your documents</h2><p>Private to your account.</p></div><FileText size={18} /></div>
          {loading ? (
            <div className="documents-empty">Loading documents...</div>
          ) : documents.length ? (
            <div className="document-list">
              {documents.map((document) => (
                <article className={`document-item ${selectedId === document.id ? "document-item-active" : ""}`} key={document.id}>
                  <button className="document-select" onClick={() => { setSelectedId(document.id); setAnswer(null); setQuestionError(""); }}>
                    <span className="document-icon"><FileText size={17} /></span>
                    <span><strong>{document.filename}</strong><small>{formatFileSize(document.size)} · {document.chunkCount} chunks</small></span>
                  </button>
                  <button
                    className="document-delete"
                    aria-label={`Delete ${document.filename}`}
                    disabled={deletingId === document.id}
                    onClick={() => void handleDelete(document.id)}
                  ><Trash2 size={14} /></button>
                </article>
              ))}
            </div>
          ) : (
            <div className="documents-empty"><FileText size={24} /><strong>No documents yet</strong><span>Upload a PDF, DOCX, or TXT to begin.</span></div>
          )}
        </aside>
        <section className="document-chat panel">
          <div className="documents-heading"><div><h2>Ask a question</h2><p>{selectedDocument ? `Answers are grounded in ${selectedDocument.filename}.` : "Select a document to start."}</p></div><Sparkles size={18} /></div>
          {selectedDocument ? (
            <>
              <div className="document-answer-area" aria-live="polite">
                {answer ? (
                  <article className="document-answer">
                    <span className="answer-label"><Sparkles size={13} /> ANSWER</span>
                    <p>{answer.answer}</p>
                    <div className="answer-sources">
                      <strong>Sources</strong>
                      {answer.sources.map((source) => (
                        <details key={source.chunkIndex}>
                          <summary>Excerpt {source.chunkIndex + 1}</summary>
                          <p>{source.excerpt}</p>
                        </details>
                      ))}
                    </div>
                  </article>
                ) : (
                  <div className="document-question-empty"><Sparkles size={25} /><strong>Ask about this document</strong><span>Try “What are the key decisions?” or “Summarize the main risks.”</span></div>
                )}
              </div>
              {questionError && <p className="document-error" role="alert">{questionError}</p>}
              <form className="document-question-form" onSubmit={handleQuestion}>
                <label className="sr-only" htmlFor="document-question">Question about the selected document</label>
                <input
                  id="document-question"
                  value={question}
                  maxLength={1_000}
                  disabled={selectedDocument.status !== "ready" || asking}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder={selectedDocument.status === "ready" ? "Ask a question..." : "This document is not ready."}
                />
                <button type="submit" className="button button-primary" disabled={selectedDocument.status !== "ready" || asking || !question.trim()}>
                  <Send size={15} /> {asking ? "Thinking..." : "Ask"}
                </button>
              </form>
            </>
          ) : (
            <div className="document-question-empty document-question-empty-large"><FileText size={28} /><strong>Select a document</strong><span>Your document question interface will appear here.</span></div>
          )}
        </section>
      </section>
    </>
  );
}

function SettingsPage({ apiState, apiConfigured, user, onLogout }: { apiState: ApiState; apiConfigured: boolean; user: AuthUser | null; onLogout: () => void }) {
  const connectionLabel = {
    unconfigured: "Not configured",
    loading: "Connecting",
    connected: "Connected",
    error: "Connection failed",
  }[apiState.status];

  return (
    <>
      <section className="welcome-row">
        <div>
          <div className="date-line">WORKSPACE PREFERENCES</div>
          <h1>Settings <span>✦</span></h1>
          <p>Manage workspace connections and data preferences.</p>
        </div>
      </section>
      <section className="settings-panel panel">
        {user && <>
          <div className="settings-heading"><span className="settings-icon"><ShieldCheck size={18} /></span><div><h2>Signed-in account</h2><p>{user.name} · {user.email}</p></div><span className={`role-badge role-${user.role.toLowerCase()}`}>{user.role}</span></div>
          <p className="settings-hint">{user.role === "Admin" ? "Admins can manage user accounts and delete workspace tasks." : "Members can access and update workspace tasks."} <button className="text-button" onClick={onLogout}>Sign out</button></p>
        </>}
        <div className="settings-heading"><span className="settings-icon"><Activity size={18} /></span><div><h2>External task API</h2><p>Workspace task data is validated before it is shown.</p></div></div>
        <dl className="settings-details">
          <div><dt>Configuration</dt><dd><code>VITE_API_BASE_URL</code>{apiConfigured ? " is set" : " is not set"}</dd></div>
          <div><dt>Connection</dt><dd><span className={`connection-dot connection-${apiState.status}`} />{connectionLabel}</dd></div>
          {apiState.status === "connected" && <div><dt>Tasks received</dt><dd>{apiState.taskCount}</dd></div>}
        </dl>
        <p className="settings-hint">Set the base URL in <code>.env.local</code>. PulseWorks requests <code>GET /tasks</code> over HTTPS (or localhost during development) and sends only the HttpOnly session cookie; never put API keys in the URL.</p>
      </section>
    </>
  );
}

function AuthScreen({
  apiBaseUrl,
  initialError,
  onAuthenticate,
}: {
  apiBaseUrl: string;
  initialError: string;
  onAuthenticate: (user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const user = mode === "login"
        ? await login(apiBaseUrl, email, password)
        : await register(apiBaseUrl, name, email, password);
      onAuthenticate(user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand"><div className="brand-mark"><span /><span /><span /></div><span>pulseworks<span className="brand-ai">.ai</span></span></div>
        <p className="auth-eyebrow">YOUR TEAM WORKSPACE</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-description">{mode === "login" ? "Sign in to continue to your workspace." : "Join PulseWorks. New accounts start with Member access."}</p>
        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === "register" && <label className="form-field"><span>Your name</span><input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>}
          <label className="form-field"><span>Email address</span><input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="form-field"><span>Password</span><input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {error && <div className="submission-error" role="alert">{error}</div>}
          <button type="submit" className="button button-primary auth-submit" disabled={submitting}>{submitting ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <p className="auth-toggle">{mode === "login" ? "New to PulseWorks?" : "Already have an account?"}{" "}
          <button className="text-button" onClick={() => { setError(""); setMode(mode === "login" ? "register" : "login"); }}> {mode === "login" ? "Create an account" : "Sign in"}</button>
        </p>
        <div className="auth-security"><LockKeyhole size={14} /> Your session is protected with a secure HttpOnly cookie.</div>
      </section>
    </main>
  );
}

function App() {
  const [tasks, setTasks] = useState(initialTasks);
  const [showModal, setShowModal] = useState(false);
  const [activeNav, setActiveNav] = useState<WorkspacePage>(() => pageFromHash(window.location.hash));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [taskFilter, setTaskFilter] = useState("All tasks");
  const localApiHostname = window.location.hostname === "127.0.0.1" ? "127.0.0.1" : "localhost";
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() ?? (import.meta.env.DEV ? `http://${localApiHostname}:3000/api` : "");
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(!apiBaseUrl);
  const [authError, setAuthError] = useState("");
  const [apiState, setApiState] = useState<ApiState>({ status: apiBaseUrl ? "loading" : "unconfigured" });
  const [activities, setActivities] = useState<WorkspaceActivity[]>([]);
  const [messages, setMessages] = useState<WorkspaceMessage[]>([]);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [realtimeState, setRealtimeState] = useState<"unavailable" | "connecting" | "connected" | "disconnected">("unavailable");
  const [unreadCount, setUnreadCount] = useState(0);
  const activeNavRef = useRef(activeNav);
  const socketRef = useRef<WorkspaceSocket | null>(null);
  const taskCount = tasks.length;
  const dateLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).toUpperCase();
  const visibleTasks = taskFilter === "All tasks" ? tasks : tasks.filter((task) => task.status === taskFilter);

  useEffect(() => {
    activeNavRef.current = activeNav;
    if (activeNav === "Activity") setUnreadCount(0);
  }, [activeNav]);

  useEffect(() => {
    if (!apiBaseUrl) {
      setAuthReady(true);
      return;
    }
    const controller = new AbortController();
    fetchCurrentUser(apiBaseUrl, controller.signal)
      .then((user) => {
        setAuthUser(user);
        setAuthError("");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setAuthError(error instanceof Error ? error.message : "Unable to check your session.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setAuthReady(true);
      });
    return () => controller.abort();
  }, [apiBaseUrl]);

  useEffect(() => {
    const syncPage = () => setActiveNav(pageFromHash(window.location.hash));
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);

  useEffect(() => {
    if (!apiBaseUrl) {
      setApiState({ status: "unconfigured" });
      return;
    }
    if (!authUser) return;

    const controller = new AbortController();
    let disposed = false;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 10_000);

    setApiState({ status: "loading" });
    fetchWorkspaceTasks(apiBaseUrl, controller.signal)
      .then((apiTasks) => {
        if (disposed) return;
        const remoteTasks = apiTasks.map((task) => {
          const owner = people.find((person) => person.name === task.assignee);
          if (!owner) throw new Error(`No workspace profile exists for ${task.assignee}.`);
          return { ...task, initials: owner.initials, color: owner.color };
        });
        setTasks(remoteTasks);
        setApiState({ status: "connected", taskCount: remoteTasks.length });
      })
      .catch((error: unknown) => {
        if (disposed) return;
        if (error instanceof WorkspaceApiError && error.status === 401) {
          setAuthUser(null);
          return;
        }
        setApiState({
          status: "error",
          message: timedOut
            ? "The tasks API request timed out. Showing sample tasks."
            : `${error instanceof Error ? error.message : "The tasks API request failed."} Showing sample tasks.`,
        });
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [apiBaseUrl, authUser]);

  useEffect(() => {
    if (!apiBaseUrl || !authUser) {
      setDocuments([]);
      setDocumentsError("");
      return;
    }
    const controller = new AbortController();
    setDocumentsLoading(true);
    fetchWorkspaceDocuments(apiBaseUrl, controller.signal)
      .then((remoteDocuments) => {
        if (!controller.signal.aborted) {
          setDocuments(remoteDocuments);
          setDocumentsError("");
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof WorkspaceApiError && error.status === 401) {
          setAuthUser(null);
          return;
        }
        setDocumentsError(error instanceof Error ? error.message : "Documents could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setDocumentsLoading(false);
      });
    return () => controller.abort();
  }, [apiBaseUrl, authUser]);

  useEffect(() => {
    if (!apiBaseUrl || !authUser) {
      setRealtimeState("unavailable");
      socketRef.current = null;
      return;
    }

    const controller = new AbortController();
    let disposed = false;
    Promise.all([
      fetchWorkspaceActivity(apiBaseUrl, controller.signal),
      fetchWorkspaceMessages(apiBaseUrl, controller.signal),
    ])
      .then(([remoteActivities, remoteMessages]) => {
        if (disposed) return;
        setActivities((current) => [...new Map([...current, ...remoteActivities].map((item) => [item.id, item])).values()]
          .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
          .slice(0, 100));
        setMessages((current) => [...new Map([...current, ...remoteMessages].map((item) => [item.id, item])).values()]
          .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
          .slice(-50));
        setActivityError("");
      })
      .catch((error: unknown) => {
        if (disposed || controller.signal.aborted) return;
        if (error instanceof WorkspaceApiError && error.status === 401) {
          setAuthUser(null);
          return;
        }
        setActivityError(error instanceof Error ? error.message : "Workspace activity could not be loaded.");
      });

    let socket: WorkspaceSocket;
    try {
      socket = createWorkspaceSocket(apiBaseUrl);
    } catch (error) {
      setRealtimeState("disconnected");
      setActivityError(error instanceof Error ? error.message : "Live updates could not be configured.");
      return () => {
        disposed = true;
        controller.abort();
      };
    }

    socketRef.current = socket;
    setRealtimeState("connecting");
    socket.on("connect", () => {
      setRealtimeState("connected");
      setActivityError("");
    });
    socket.on("disconnect", () => setRealtimeState("disconnected"));
    socket.on("connect_error", () => {
      setRealtimeState("disconnected");
      setActivityError("Live updates could not connect. Check the backend connection and try again.");
    });
    socket.on("workspace:activity", (activity) => {
      setActivities((current) => [activity, ...current.filter((item) => item.id !== activity.id)].slice(0, 100));
      if (activity.actorId !== authUser.id && activeNavRef.current !== "Activity") {
        setUnreadCount((current) => Math.min(current + 1, 99));
      }
    });
    socket.on("workspace:message", (message) => {
      setMessages((current) => [...current.filter((item) => item.id !== message.id), message].slice(-50));
    });
    socket.connect();

    return () => {
      disposed = true;
      controller.abort();
      if (socketRef.current === socket) socketRef.current = null;
      socket.disconnect();
    };
  }, [apiBaseUrl, authUser]);

  function navigateTo(page: WorkspacePage) {
    setActiveNav(page);
    window.location.hash = page === "Overview" ? "" : page.toLowerCase();
  }

  function sendWorkspaceMessage(text: string) {
    const socket = socketRef.current;
    if (!socket?.connected) {
      return Promise.reject(new Error("Live chat is not connected. Please try again in a moment."));
    }
    return new Promise<void>((resolve, reject) => {
      socket.timeout(5000).emit("workspace:message:send", { text }, (timeoutError, response) => {
        if (timeoutError) {
          reject(new Error("The message send timed out. Please try again."));
        } else if (!response.ok) {
          reject(new Error(response.error ?? "The message could not be sent."));
        } else {
          resolve();
        }
      });
    });
  }

  async function createTask(input: TaskInput, attachment?: File) {
    if (attachment && !apiBaseUrl) {
      throw new Error("Configure the tasks API to upload and save task attachments.");
    }
    const owner = people.find((person) => person.name === input.assignee);
    if (!owner) throw new Error(`No workspace profile exists for ${input.assignee}.`);

    let task: Task;
    if (apiBaseUrl) {
      let createdTask;
      try {
        createdTask = await createWorkspaceTask(apiBaseUrl, input, attachment);
      } catch (error) {
        if (error instanceof WorkspaceApiError && error.status === 401) setAuthUser(null);
        throw error;
      }
      task = { ...createdTask, initials: owner.initials, color: owner.color };
      setApiState((current) => current.status === "connected"
        ? { status: "connected", taskCount: current.taskCount + 1 }
        : current);
    } else {
      const lastSequence = tasks.reduce((max, currentTask) => {
        const match = /^PW-(\d+)$/.exec(currentTask.id);
        return match ? Math.max(max, Number(match[1])) : max;
      }, 2048);
      task = { ...input, id: `PW-${lastSequence + 1}`, initials: owner.initials, color: owner.color };
    }
    setTasks((current) => [task, ...current]);
    setShowModal(false);
  }

  async function summarizeTask(title: string, description: string) {
    if (!apiBaseUrl) {
      throw new Error("Configure the backend API and its AI provider key to generate task summaries.");
    }
    try {
      return await summarizeWorkspaceTask(apiBaseUrl, title, description);
    } catch (error) {
      if (error instanceof WorkspaceApiError && error.status === 401) setAuthUser(null);
      throw error;
    }
  }

  async function uploadDocument(file: File) {
    if (!apiBaseUrl) throw new Error("Configure the backend API to upload documents.");
    try {
      const document = await uploadWorkspaceDocument(apiBaseUrl, file);
      setDocuments((current) => [document, ...current.filter((item) => item.id !== document.id)]);
      setDocumentsError("");
    } catch (error) {
      if (error instanceof WorkspaceApiError && error.status === 401) setAuthUser(null);
      throw error;
    }
  }

  async function askDocument(documentId: string, question: string) {
    if (!apiBaseUrl) throw new Error("Configure the backend API to ask document questions.");
    try {
      return await askWorkspaceDocument(apiBaseUrl, documentId, question);
    } catch (error) {
      if (error instanceof WorkspaceApiError && error.status === 401) setAuthUser(null);
      throw error;
    }
  }

  async function deleteDocument(documentId: string) {
    if (!apiBaseUrl) throw new Error("Configure the backend API to delete documents.");
    try {
      await deleteWorkspaceDocument(apiBaseUrl, documentId);
      setDocuments((current) => current.filter((document) => document.id !== documentId));
      setDocumentsError("");
    } catch (error) {
      if (error instanceof WorkspaceApiError && error.status === 401) setAuthUser(null);
      throw error;
    }
  }

  async function handleLogout() {
    try {
      await logout(apiBaseUrl);
      setAuthUser(null);
      setAuthError("");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Unable to sign out.");
    }
  }

  if (apiBaseUrl && !authReady) {
    return <main className="auth-page"><div className="auth-loading" role="status">Checking your session...</div></main>;
  }
  if (apiBaseUrl && !authUser) {
    return <AuthScreen
      apiBaseUrl={apiBaseUrl}
      initialError={authError}
      onAuthenticate={(user) => { setAuthUser(user); setAuthError(""); }}
    />;
  }

  return (
    <div className="app-shell">
      <Sidebar activeNav={activeNav} onNavigate={navigateTo} onCreateTask={() => setShowModal(true)} isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} taskCount={taskCount} user={authUser} onLogout={handleLogout} unreadCount={unreadCount} />
      <main className="main-shell">
        <Navbar onMenu={() => setSidebarOpen(true)} activePage={activeNav} user={authUser} onNotifications={() => navigateTo("Activity")} unreadCount={unreadCount} />
        <div className="dashboard-content">
          <SystemBanner />
          {apiState.status === "error" && <div className="api-alert" role="alert"><ShieldCheck size={15} />{apiState.message}</div>}
          {activeNav === "Tasks" && <TasksPage tasks={tasks} filter={taskFilter} onFilterChange={setTaskFilter} onCreateTask={() => setShowModal(true)} />}
          {activeNav === "Documents" && <DocumentsPage documents={documents} loading={documentsLoading} error={documentsError} apiConfigured={Boolean(apiBaseUrl)} onUpload={uploadDocument} onAsk={askDocument} onDelete={deleteDocument} />}
          {activeNav === "Analytics" && <AnalyticsPage tasks={tasks} />}
          {activeNav === "Activity" && <ActivityPage activities={activities} messages={messages} connectionState={realtimeState} user={authUser} error={activityError} onSendMessage={sendWorkspaceMessage} />}
          {activeNav === "Settings" && <SettingsPage apiState={apiState} apiConfigured={Boolean(apiBaseUrl)} user={authUser} onLogout={handleLogout} />}
          {activeNav === "Overview" && <>
          <section className="welcome-row">
            <div>
              <div className="date-line">{dateLabel} <span className="date-sparkle">✳</span></div>
              <h1>Good morning, Alex <span>✦</span></h1>
              <p>Here’s what’s happening across your workspace today.</p>
            </div>
            <button className="button button-primary create-button" onClick={() => setShowModal(true)}><Plus size={17} /> Create task</button>
          </section>

          <section className="metrics-grid" aria-label="Workspace metrics">
            <MetricCard title="Open tasks" value={`${taskCount + 18}`} detail="vs. last week" trend="12.5%" icon={<CheckCircle2 size={18} />} tone="metric-lilac" />
            <MetricCard title="In progress" value="12" detail="vs. last week" trend="8.2%" icon={<Gauge size={18} />} tone="metric-blue" />
            <MetricCard title="Completed this week" value="24" detail="vs. last week" trend="18.4%" icon={<Check size={18} />} tone="metric-green" />
            <MetricCard title="Team members" value="8" detail="2 active today" trend="+2" icon={<Users size={18} />} tone="metric-peach" />
          </section>

          <section className="dashboard-grid">
            <div className="tasks-panel panel">
              <div className="panel-heading">
                <div><div className="panel-title-row"><h2>My tasks</h2><span className="task-total">{taskCount}</span></div><p>Keep your momentum going.</p></div>
                <div className="panel-actions">
                  <label className="filter-select"><Filter size={14} /><select value={taskFilter} onChange={(event) => setTaskFilter(event.target.value)} aria-label="Filter tasks"><option>All tasks</option><option>To do</option><option>In progress</option><option>In review</option></select><ChevronDown size={14} /></label>
                  <button className="button button-small button-outline" onClick={() => setShowModal(true)}><Plus size={15} /> Add task</button>
                </div>
              </div>
              <div className="task-table-head"><span>TASK</span><span>STATUS</span><span>PRIORITY</span><span>DUE DATE</span><span>ASSIGNEE</span><span /></div>
              <div className="task-list">
                {visibleTasks.length > 0 ? visibleTasks.map((task) => <TaskCard task={task} key={task.id} />) : (
                  <div className="empty-tasks"><CheckCircle2 size={24} /><strong>You’re all caught up</strong><span>There are no tasks in this view.</span></div>
                )}
              </div>
              <button className="view-all" onClick={() => setTaskFilter(taskFilter === "All tasks" ? "To do" : "All tasks")}>
                {taskFilter === "All tasks" ? "View all tasks" : "Back to all tasks"} <ArrowRight size={15} />
              </button>
            </div>

            <aside className="right-column">
              <section className="team-panel panel">
                <div className="side-panel-heading"><div><h2>Team activity</h2><p>Your team is in sync.</p></div><button className="quiet-icon" aria-label="More team options"><MoreHorizontal size={19} /></button></div>
                <div className="team-presence">
                  <div className="avatar-stack">{people.slice(0, 4).map((person) => <Avatar key={person.name} initials={person.initials} color={person.color} />)}<span className="avatar avatar-overflow">+4</span></div>
                  <span><strong>6 of 8</strong> online</span>
                  <span className="online-pulse" />
                </div>
                <div className="team-members">
                  {[
                    { ...people[0], activity: "Updated a task", time: "2m ago", dot: "purple" },
                    { ...people[1], activity: "Added a comment", time: "18m ago", dot: "orange" },
                    { ...people[2], activity: "Completed a task", time: "1h ago", dot: "green" },
                  ].map((person) => (
                    <div className="team-member" key={person.name}>
                      <Avatar initials={person.initials} color={person.color} />
                      <span className="member-copy"><strong>{person.name}</strong><small>{person.activity}</small></span>
                      <span className={`activity-dot dot-${person.dot}`} />
                      <small className="member-time">{person.time}</small>
                    </div>
                  ))}
                </div>
                <button className="team-link" onClick={() => navigateTo("Tasks")}>View team <ArrowRight size={14} /></button>
              </section>

              <section className="ai-panel">
                <div className="ai-panel-top"><span className="ai-spark"><Sparkles size={16} /></span><span>AI TASK SUMMARIZER</span><span className="ai-new">NEW</span></div>
                <h3>Clear tasks, <span>in context.</span></h3>
                <p>Turn task details into concise descriptions with a quick AI summary.</p>
                <button onClick={() => setShowModal(true)}>Summarize a task <ArrowRight size={15} /></button>
                <div className="ai-orbit orbit-one" /><div className="ai-orbit orbit-two" />
              </section>

              <div className="security-note"><ShieldCheck size={16} /><span><strong>Your workspace is private</strong><small>Protected with enterprise-grade security</small></span><LockKeyhole size={14} /></div>
            </aside>
          </section>

          <footer className="dashboard-footer"><span>© {new Date().getFullYear()} PulseWorks AI</span><span><a href="#privacy">Privacy</a><a href="#status"><span className="footer-status-dot" /> All systems operational</a><a href="#help">Help center</a></span></footer>
          </>}
        </div>
      </main>
      {showModal && <TaskModal onClose={() => setShowModal(false)} onCreate={createTask} onSummarize={summarizeTask} />}
    </div>
  );
}

export default App;
