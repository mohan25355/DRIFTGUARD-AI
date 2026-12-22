import { spawnSync } from "node:child_process";
import type { PullRequestRecord, RiskLevel } from "../types/index.js";
import { assertBranchNotProtected, isValidBranchName, resolveGitBinary, sanitizeTaskSlug } from "../security/guard.js";

export interface GitHubClientOptions {
  token: string;
  owner: string;
  repo: string;
  baseBranch: string;
  protectedBranches: string[];
  workspaceRoot: string;
  fetchImpl?: typeof fetch;
}

export class GitHubClient {
  private readonly token: string;
  private readonly owner: string;
  private readonly repo: string;
  private readonly baseBranch: string;
  private readonly protectedBranches: string[];
  private readonly workspaceRoot: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GitHubClientOptions) {
    this.token = options.token;
    this.owner = options.owner;
    this.repo = options.repo;
    this.baseBranch = options.baseBranch;
    this.protectedBranches = options.protectedBranches;
    this.workspaceRoot = options.workspaceRoot;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return Boolean(this.token && this.owner && this.repo);
  }

  buildRepairBranchName(issueKey: string, rule: string): string {
    const branch = `driftguard/${sanitizeTaskSlug(rule)}-${sanitizeTaskSlug(issueKey)}`;
    assertBranchNotProtected(branch, this.protectedBranches);
    if (!isValidBranchName(branch)) {
      throw new Error(`Generated invalid branch name: ${branch}`);
    }
    return branch;
  }

  getCurrentBranch(): string {
    const res = spawnSync(resolveGitBinary(), ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: this.workspaceRoot,
      encoding: "utf8",
      timeout: 5_000
    });
    if (res.status !== 0) return "unknown";
    return res.stdout.trim();
  }

  ensureIsolatedBranch(branch: string): void {
    assertBranchNotProtected(branch, this.protectedBranches);
    if (!isValidBranchName(branch)) {
      throw new Error(`Invalid branch name: ${branch}`);
    }
    const checkout = spawnSync(resolveGitBinary(), ["checkout", "-B", branch], {
      cwd: this.workspaceRoot,
      encoding: "utf8",
      timeout: 15_000
    });
    if (checkout.status !== 0) {
      throw new Error(`Failed to checkout isolated branch '${branch}': ${checkout.stderr.trim()}`);
    }
  }

  async listPullRequests(state: "open" | "closed" | "all" = "all"): Promise<PullRequestRecord[]> {
    if (!this.owner || !this.repo) return [];

    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "driftguard-ai"
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const response = await this.fetchImpl(
      `https://api.github.com/repos/${this.owner}/${this.repo}/pulls?state=${state}&per_page=30`,
      { headers }
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`GitHub PR list failed (${response.status}): ${body.slice(0, 200)}`);
    }

    interface RawPr {
      number: number;
      title: string;
      html_url: string;
      state: "open" | "closed";
      merged_at: string | null;
      draft: boolean;
      created_at: string;
      head: { ref: string };
      base: { ref: string };
    }

    const data = (await response.json()) as RawPr[];
    return data.map((pr) => ({
      number: pr.number,
      title: pr.title,
      url: pr.html_url,
      branch: pr.head.ref,
      baseBranch: pr.base.ref,
      state: pr.merged_at ? "merged" : pr.state,
      draft: pr.draft,
      validationPassed: false,
      requiresApproval: true,
      createdAt: pr.created_at
    }));
  }

  async createPullRequest(input: {
    branch: string;
    title: string;
    body: string;
    draft?: boolean;
    taskId?: string;
    risk?: RiskLevel;
    validationPassed: boolean;
    requiresApproval: boolean;
  }): Promise<PullRequestRecord> {
    assertBranchNotProtected(input.branch, this.protectedBranches);
    if (!input.validationPassed) {
      throw new Error("Refusing to create pull request before Guardian validation passes.");
    }
    if (!this.isConfigured()) {
      throw new Error("GitHub client is not configured (GITHUB_TOKEN is required to open pull requests).");
    }

    const response = await this.fetchImpl(
      `https://api.github.com/repos/${this.owner}/${this.repo}/pulls`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
          "User-Agent": "driftguard-ai"
        },
        body: JSON.stringify({
          title: input.title,
          head: input.branch,
          base: this.baseBranch,
          body: input.body,
          draft: input.draft ?? input.requiresApproval
        })
      }
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`GitHub PR creation failed (${response.status}): ${body.slice(0, 300)}`);
    }

    const pr = (await response.json()) as {
      number: number;
      title: string;
      html_url: string;
      state: "open" | "closed";
      draft: boolean;
      created_at: string;
      head: { ref: string };
      base: { ref: string };
    };

    return {
      number: pr.number,
      title: pr.title,
      url: pr.html_url,
      branch: pr.head.ref,
      baseBranch: pr.base.ref,
      state: pr.state,
      draft: pr.draft,
      taskId: input.taskId,
      risk: input.risk,
      validationPassed: input.validationPassed,
      requiresApproval: input.requiresApproval,
      createdAt: pr.created_at
    };
  }
}
