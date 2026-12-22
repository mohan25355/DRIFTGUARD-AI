import { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  GitCompare,
  GitPullRequest,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  AlertTriangle
} from "lucide-react";
import {
  api,
  formatMs,
  type ApiDriftResponse,
  type LogsResponse,
  type OverviewResponse,
  type PullRequestsResponse,
  type RecoveryResponse,
  type ReportResponse,
  type SonarResponse
} from "./api";

type PageKey =
  | "overview"
  | "agents"
  | "sonarqube"
  | "api-drift"
  | "recovery"
  | "pull-requests"
  | "report";

const NAV_ITEMS: { key: PageKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "agents", label: "Agent Command", icon: Bot },
  { key: "sonarqube", label: "SonarQube Intel", icon: ShieldCheck },
  { key: "api-drift", label: "API Compatibility", icon: GitCompare },
  { key: "recovery", label: "Recovery Center", icon: RotateCcw },
  { key: "pull-requests", label: "Pull Requests", icon: GitPullRequest },
  { key: "report", label: "Morning Report", icon: FileText }
];

function StatusPill({ label, tone }: { label: string; tone: "cyan" | "green" | "amber" | "red" | "violet" | "slate" }) {
  const styles: Record<typeof tone, string> = {
    cyan: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    green: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    red: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    violet: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    slate: "bg-slate-500/15 text-slate-300 border-slate-500/30"
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[tone]}`}>
      {label}
    </span>
  );
}

function gateTone(status: string): "green" | "amber" | "red" | "slate" {
  if (status === "OK") return "green";
  if (status === "WARN") return "amber";
  if (status === "ERROR") return "red";
  return "slate";
}

function MetricCard({ label, value, sub, accent }: { label: string; value: string | number; sub?: string; accent?: string }) {
  return (
    <div className="panel rounded-2xl p-5 transition hover:border-cyan-500/35">
      <div className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`mt-2 text-3xl font-semibold tracking-tight ${accent ?? "text-white"}`}>{value}</div>
      {sub && <div className="mt-1.5 text-xs text-slate-400">{sub}</div>}
    </div>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState<PageKey>("overview");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [logs, setLogs] = useState<LogsResponse | null>(null);
  const [sonar, setSonar] = useState<SonarResponse | null>(null);
  const [drift, setDrift] = useState<ApiDriftResponse | null>(null);
  const [recovery, setRecovery] = useState<RecoveryResponse | null>(null);
  const [prs, setPrs] = useState<PullRequestsResponse | null>(null);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      setError(null);
      const [ov, lg, sn, dr, rc, pr, rp] = await Promise.all([
        api.overview(),
        api.logs(),
        api.sonarqube(),
        api.apiDrift(),
        api.recovery(),
        api.pullRequests(),
        api.report()
      ]);
      setOverview(ov);
      setLogs(lg);
      setSonar(sn);
      setDrift(dr);
      setRecovery(rc);
      setPrs(pr);
      setReport(rp);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reach DRIFTGUARD AI backend API.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    const id = window.setInterval(() => {
      void loadAll();
    }, 10000);
    return () => window.clearInterval(id);
  }, []);

  const run = overview?.runState;

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="border-b border-slate-800/80 bg-[#070b17]/90 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-5 py-5 lg:block">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 shadow-lg shadow-cyan-500/20">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-white">DRIFTGUARD AI</div>
              <div className="text-[11px] font-medium text-cyan-300/80">EAGLES EYE OPS</div>
            </div>
          </div>
          <button
            onClick={() => void loadAll()}
            className="rounded-lg border border-slate-700/80 bg-slate-900/80 p-2 text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300 lg:hidden"
            title="Refresh backend state"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:space-y-1 lg:px-3 lg:pt-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setActivePage(item.key)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-gradient-to-r from-cyan-500/20 to-violet-500/15 text-white ring-1 ring-cyan-500/35"
                    : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-cyan-300" : "text-slate-500"}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto hidden border-t border-slate-800/80 p-4 lg:block">
          <div className="rounded-xl bg-slate-900/70 p-3 text-xs text-slate-400">
            <div className="flex items-center justify-between">
              <span>Live Polling</span>
              <span className="flex items-center gap-1.5 text-emerald-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                10s
              </span>
            </div>
            <div className="mt-2 truncate font-mono text-[11px] text-slate-500">
              {overview?.integrations.github.owner}/{overview?.integrations.github.repo}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              {NAV_ITEMS.find((n) => n.key === activePage)?.label}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Your code works while you sleep. We make sure it still works when you wake up.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {overview && (
              <StatusPill
                label={`Gate: ${overview.qualityGate.status}`}
                tone={gateTone(overview.qualityGate.status)}
              />
            )}
            <button
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Backend API unavailable: {error} — Run `npm run serve` to stream live backend state.</span>
          </div>
        )}

        {activePage === "overview" && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Session Status"
                value={run ? run.status.toUpperCase() : "IDLE"}
                sub={run ? `Run ${run.runId}` : "No run executed yet"}
                accent={run?.status === "running" ? "text-cyan-300" : "text-white"}
              />
              <MetricCard
                label="Night Shift Runtime"
                value={run ? formatMs(run.elapsedMs) : "0h 00m 00s"}
                sub={run ? `Cycle ${run.cycle}` : "Target: 6h 00m 00s"}
                accent="text-violet-300"
              />
              <MetricCard
                label="Issues Detected"
                value={run?.issuesDetected ?? 0}
                sub={`${run?.candidatesSelected ?? 0} safe/moderate candidate(s)`}
              />
              <MetricCard
                label="Repairs Verified"
                value={run?.tasksVerified ?? 0}
                sub={`${run?.tasksFailed ?? 0} failed · ${run?.tasksBlocked ?? 0} blocked`}
                accent="text-emerald-300"
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="panel panel-glow rounded-2xl p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    Real Integration Status
                  </h2>
                  <StatusPill label="No Simulated Claims" tone="cyan" />
                </div>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-4 py-3">
                    <div>
                      <div className="font-medium text-white">Sonar Tirion Coding Agent</div>
                      <div className="text-xs text-slate-400">
                        {overview?.integrations.tirion.version ?? "Not installed on PATH"}
                      </div>
                    </div>
                    <StatusPill
                      label={overview?.integrations.tirion.available ? "Installed" : "Missing"}
                      tone={overview?.integrations.tirion.available ? "green" : "red"}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-4 py-3">
                    <div>
                      <div className="font-medium text-white">Future AGI Omega Runtime</div>
                      <div className="text-xs text-slate-400">
                        {overview?.integrations.omega.package ?? "@future-agi/omega-core"}
                      </div>
                    </div>
                    <StatusPill
                      label={overview?.integrations.omega.liveModel ? "Live LLM" : "SDK + Local Summary"}
                      tone={overview?.integrations.omega.liveModel ? "green" : "violet"}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-4 py-3">
                    <div>
                      <div className="font-medium text-white">SonarQube Cloud</div>
                      <div className="text-xs text-slate-400">
                        {overview?.integrations.sonarqube.projectKey ?? "Set SONAR_PROJECT_KEY & SONAR_TOKEN"}
                      </div>
                    </div>
                    <StatusPill
                      label={overview?.integrations.sonarqube.configured ? "Connected" : "Unconfigured"}
                      tone={overview?.integrations.sonarqube.configured ? "green" : "amber"}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-4 py-3">
                    <div>
                      <div className="font-medium text-white">GitHub Pull Requests</div>
                      <div className="text-xs text-slate-400">
                        {overview?.integrations.github.owner}/{overview?.integrations.github.repo} ({overview?.integrations.github.branch})
                      </div>
                    </div>
                    <StatusPill
                      label={overview?.integrations.github.configured ? "Token Ready" : "Read-only"}
                      tone={overview?.integrations.github.configured ? "green" : "amber"}
                    />
                  </div>
                </div>
              </div>

              <div className="panel rounded-2xl p-6">
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-300">
                  Recent Audit Events
                </h2>
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {logs && logs.events.length > 0 ? (
                    [...logs.events].reverse().slice(0, 12).map((ev, idx) => (
                      <div key={`${ev.timestamp}-${idx}`} className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-cyan-300">{ev.agent.toUpperCase()} · {ev.stage}</span>
                          <span className="font-mono text-slate-500">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                        </div>
                        <div className="mt-1 text-slate-300">{ev.message}</div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-700 px-4 py-8 text-center text-sm text-slate-400">
                      No execution logs yet. Run `npm run run:once` or `npm run crash-test`.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activePage === "agents" && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  role: "scout",
                  title: "SCOUT",
                  desc: "Retrieves SonarQube issues, analyzes OpenAPI drift, scores safety and ranks safe repair candidates.",
                  color: "from-cyan-500/20 to-cyan-500/5 border-cyan-500/30"
                },
                {
                  role: "engineer",
                  title: "ENGINEER",
                  desc: "Receives prioritized tasks, creates isolated branches and delegates real code changes to Sonar Tirion.",
                  color: "from-violet-500/20 to-violet-500/5 border-violet-500/30"
                },
                {
                  role: "guardian",
                  title: "GUARDIAN",
                  desc: "Runs tests, builds, static checks, verifies SonarQube quality gate and gates pull request creation.",
                  color: "from-emerald-500/20 to-emerald-500/5 border-emerald-500/30"
                }
              ].map((agent) => {
                const isActive = run?.currentAgent === agent.role && run?.status === "running";
                return (
                  <div key={agent.role} className={`panel rounded-2xl border bg-gradient-to-b p-5 ${agent.color}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-semibold text-white">{agent.title}</span>
                      <StatusPill label={isActive ? "Active" : run?.currentAgent === agent.role ? "Last Stage" : "Standby"} tone={isActive ? "cyan" : "slate"} />
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-300">{agent.desc}</p>
                    <div className="mt-4 flex items-center gap-2 font-mono text-[11px] text-slate-400">
                      <Activity className="h-3.5 w-3.5" />
                      <span>Stage: {run?.currentAgent === agent.role ? run.currentStage : "ready"}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="panel rounded-2xl p-6">
              <div className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300">
                <Terminal className="h-4 w-4 text-cyan-300" />
                <span>Timestamped Omega Execution Stream</span>
              </div>
              <div className="max-h-96 space-y-2 overflow-y-auto font-mono text-xs">
                {logs && logs.events.length > 0 ? (
                  [...logs.events].reverse().map((ev, idx) => (
                    <div key={`${ev.timestamp}-${idx}`} className="flex flex-col gap-1 rounded-lg bg-slate-950/75 px-3 py-2 sm:flex-row sm:items-start sm:gap-3">
                      <span className="shrink-0 text-slate-500">{ev.timestamp}</span>
                      <span className="w-20 shrink-0 text-violet-300">[{ev.agent}]</span>
                      <span className="text-cyan-300">{ev.stage}</span>
                      <span className="text-slate-300">{ev.message}</span>
                    </div>
                  ))
                ) : (
                  <div className="py-8 text-center text-slate-500">No log events recorded yet.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {activePage === "sonarqube" && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"].map((sev) => (
                <MetricCard
                  key={sev}
                  label={sev}
                  value={sonar?.severityCounts[sev] ?? 0}
                  accent={sev === "BLOCKER" || sev === "CRITICAL" ? "text-rose-300" : sev === "MAJOR" ? "text-amber-300" : "text-cyan-300"}
                />
              ))}
            </div>

            {!sonar?.configured && (
              <div className="panel flex items-start gap-3 rounded-2xl border border-amber-500/30 p-5 text-sm text-amber-200">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <div className="font-semibold">SonarQube Cloud is not connected yet.</div>
                  <p className="mt-1 text-xs text-amber-100/80">
                    Connect `mohan25355/DRIFTGUARD-AI` on sonarcloud.io and set `SONAR_PROJECT_KEY`, `SONAR_ORGANIZATION`, and `SONAR_TOKEN` in `.env` to populate live issues and quality gate metrics. No fake issues are displayed.
                  </p>
                </div>
              </div>
            )}

            <div className="panel overflow-hidden rounded-2xl">
              <div className="border-b border-slate-800 px-5 py-4 text-sm font-semibold text-white">
                Open SonarQube Issues ({sonar?.issues.length ?? 0})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/70 uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Key</th>
                      <th className="px-4 py-3">Severity</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Rule</th>
                      <th className="px-4 py-3">File</th>
                      <th className="px-4 py-3">Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {sonar && sonar.issues.length > 0 ? (
                      sonar.issues.map((issue) => (
                        <tr key={issue.key} className="hover:bg-slate-900/40">
                          <td className="px-4 py-3 font-mono text-cyan-300">{issue.key}</td>
                          <td className="px-4 py-3">{issue.severity}</td>
                          <td className="px-4 py-3">{issue.type}</td>
                          <td className="px-4 py-3 font-mono text-slate-300">{issue.rule}</td>
                          <td className="px-4 py-3 font-mono text-slate-400">{issue.filePath}:{issue.line ?? 0}</td>
                          <td className="px-4 py-3 text-slate-200">{issue.message}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No open SonarQube issues loaded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activePage === "api-drift" && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <MetricCard label="Total Drift Changes" value={drift?.report?.totalChanges ?? 0} sub={`v${drift?.report?.baselineVersion ?? "?"} → v${drift?.report?.candidateVersion ?? "?"}`} />
              <MetricCard label="Breaking Changes" value={drift?.report?.breakingChanges ?? 0} accent="text-rose-300" />
              <MetricCard label="Affected Consumers" value={drift?.report?.consumers.length ?? 0} accent="text-amber-300" />
            </div>

            <div className="panel overflow-hidden rounded-2xl">
              <div className="border-b border-slate-800 px-5 py-4 text-sm font-semibold text-white">
                Detected OpenAPI Contract Changes
              </div>
              <div className="divide-y divide-slate-800/70">
                {drift?.report?.changes.map((c) => (
                  <div key={c.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill label={c.breaking ? "BREAKING" : "NON-BREAKING"} tone={c.breaking ? "red" : "green"} />
                        <span className="font-mono text-xs text-cyan-300">{c.kind}</span>
                        <span className="font-mono text-xs text-slate-400">{c.method ? `${c.method} ` : ""}{c.path}</span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-200">{c.description}</p>
                    </div>
                    <StatusPill label={c.severity.toUpperCase()} tone={c.severity === "high" ? "red" : c.severity === "moderate" ? "amber" : "slate"} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activePage === "recovery" && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <MetricCard
                label="Last Superstep"
                value={recovery?.lastCheckpoint ? recovery.lastCheckpoint.superstep : "—"}
                sub={recovery?.lastCheckpoint?.phase ?? "No checkpoint saved yet"}
                accent="text-cyan-300"
              />
              <MetricCard label="Checkpoints Saved" value={recovery?.checkpointHistory.length ?? 0} />
              <MetricCard label="Recovery Events" value={recovery?.recoveryHistory.length ?? 0} accent="text-emerald-300" />
            </div>

            <div className="panel rounded-2xl p-6">
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-300">
                Verified Pull-the-Plug Recovery History
              </h2>
              {recovery && recovery.recoveryHistory.length > 0 ? (
                <div className="space-y-3">
                  {[...recovery.recoveryHistory].reverse().map((ev, idx) => (
                    <div key={`${ev.timestamp}-${idx}`} className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 font-semibold text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" />
                          {ev.verified ? "VERIFIED RESUME" : "FAILED RESUME"} · {ev.runId}
                        </span>
                        <span className="font-mono text-slate-400">{ev.timestamp}</span>
                      </div>
                      <p className="mt-2 text-slate-300">{ev.reason}</p>
                      <div className="mt-2 font-mono text-slate-400">
                        Skipped completed: [{ev.skippedCompletedNodeIds.join(", ")}] → Resumed: [{ev.resumedFromNodeIds.join(", ")}]
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-sm text-slate-400">
                  Run `npm run crash-test` to execute a real SIGKILL pull-the-plug recovery test and record evidence here.
                </div>
              )}
            </div>
          </div>
        )}

        {activePage === "pull-requests" && (
          <div className="space-y-6">
            <div className="panel rounded-2xl p-6">
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-300">
                GitHub Pull Requests ({prs?.remotePullRequests.length ?? 0})
              </h2>
              {prs && prs.remotePullRequests.length > 0 ? (
                <div className="space-y-3">
                  {prs.remotePullRequests.map((pr) => (
                    <a
                      key={pr.number}
                      href={pr.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-cyan-500/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-white">#{pr.number} {pr.title}</span>
                        <StatusPill label={pr.state.toUpperCase()} tone={pr.state === "merged" ? "violet" : "green"} />
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-400">{pr.branch} → {pr.baseBranch}</div>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-sm text-slate-400">
                  No pull requests exist on {prs?.repo ?? "the target repository"} yet.
                </div>
              )}
            </div>
          </div>
        )}

        {activePage === "report" && (
          <div className="space-y-6">
            {report?.exists && report.markdown ? (
              <div className="panel rounded-2xl p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2 text-sm text-slate-300">
                    <Clock className="h-4 w-4 text-cyan-300" />
                    <span>Generated {report.report?.generatedAt}</span>
                  </div>
                  <StatusPill label={`Duration: ${report.report?.durationHuman ?? "—"}`} tone="violet" />
                </div>
                <pre className="max-h-[34rem] overflow-auto whitespace-pre-wrap rounded-xl bg-slate-950/80 p-5 font-mono text-xs leading-relaxed text-slate-200">
                  {report.markdown}
                </pre>
              </div>
            ) : (
              <div className="panel rounded-2xl p-8 text-center text-sm text-slate-400">
                No morning report generated yet. Run `npm run run:once` or `npm run night-shift` to produce a real evidence-backed handover report.
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
