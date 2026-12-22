import { describe, expect, it, vi } from "vitest";
import { GitHubClient } from "../src/github/client.js";

describe("GitHubClient", () => {
  it("builds safe isolated branch names and refuses PRs without validation", async () => {
    const client = new GitHubClient({
      token: "test-token",
      owner: "mohan25355",
      repo: "DRIFTGUARD-AI",
      baseBranch: "main",
      protectedBranches: ["main", "master"],
      workspaceRoot: process.cwd()
    });

    const branch = client.buildRepairBranchName("AX-101", "typescript:S1135");
    expect(branch).toMatch(/^driftguard\//);
    expect(branch).not.toBe("main");

    await expect(
      client.createPullRequest({
        branch,
        title: "fix",
        body: "body",
        validationPassed: false,
        requiresApproval: false
      })
    ).rejects.toThrow(/validation passes/i);

    await expect(
      client.createPullRequest({
        branch: "main",
        title: "fix",
        body: "body",
        validationPassed: true,
        requiresApproval: false
      })
    ).rejects.toThrow(/protected branch/i);
  });

  it("creates and lists pull requests through GitHub REST API", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST") {
        return new Response(
          JSON.stringify({
            number: 7,
            title: "[DRIFTGUARD] Fix issue",
            html_url: "https://github.com/mohan25355/DRIFTGUARD-AI/pull/7",
            state: "open",
            draft: true,
            created_at: "2026-12-22T07:00:00Z",
            head: { ref: "driftguard/fix-1" },
            base: { ref: "main" }
          }),
          { status: 201 }
        );
      }
      return new Response(
        JSON.stringify([
          {
            number: 7,
            title: "[DRIFTGUARD] Fix issue",
            html_url: "https://github.com/mohan25355/DRIFTGUARD-AI/pull/7",
            state: "open",
            merged_at: null,
            draft: true,
            created_at: "2026-12-22T07:00:00Z",
            head: { ref: "driftguard/fix-1" },
            base: { ref: "main" }
          }
        ]),
        { status: 200 }
      );
    });

    const client = new GitHubClient({
      token: "test-token",
      owner: "mohan25355",
      repo: "DRIFTGUARD-AI",
      baseBranch: "main",
      protectedBranches: ["main"],
      workspaceRoot: process.cwd(),
      fetchImpl: fetchMock
    });

    const pr = await client.createPullRequest({
      branch: "driftguard/fix-1",
      title: "[DRIFTGUARD] Fix issue",
      body: "Evidence attached",
      validationPassed: true,
      requiresApproval: true
    });
    expect(pr.number).toBe(7);
    expect(pr.draft).toBe(true);

    const listed = await client.listPullRequests("all");
    expect(listed).toHaveLength(1);
    expect(listed[0].branch).toBe("driftguard/fix-1");
  });
});
