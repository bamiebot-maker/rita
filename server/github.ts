export interface ParsedPrUrl {
  owner: string;
  repo: string;
  repository: string;
  prNumber: number;
  canonicalUrl: string;
}

export interface PrChangedFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string;
}

export interface GitHubPrData {
  owner: string;
  repo: string;
  repository: string;
  prNumber: number;
  canonicalUrl: string;
  title: string;
  body: string;
  author: string;
  authorAvatarUrl: string | null;
  authorAccountAgeDays: number | null;
  authorPublicRepos: number | null;
  headSha: string;
  state: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  files: PrChangedFile[];
}

export function parseGitHubPrUrl(rawUrl: string): ParsedPrUrl {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?:[/?#].*)?$/i
  );
  if (!match) {
    throw new Error(
      'Invalid GitHub Pull Request URL. Expected: https://github.com/<owner>/<repo>/pull/<number>'
    );
  }
  const [, owner, repo, numStr] = match;
  const prNumber = Number.parseInt(numStr, 10);
  return {
    owner,
    repo,
    repository: `${owner}/${repo}`,
    prNumber,
    canonicalUrl: `https://github.com/${owner}/${repo}/pull/${prNumber}`,
  };
}

function getHeaders(userGithubToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Rita-Merge-Airlock/1.0',
  };
  const token = userGithubToken?.trim() || process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export interface GitHubRepoSummary {
  id: number;
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
  openIssuesCount: number;
  updatedAt: string;
}

export interface GitHubPrSummary {
  number: number;
  title: string;
  state: string;
  author: string;
  htmlUrl: string;
  updatedAt: string;
}

export async function fetchUserGitHubRepos(
  userGithubToken?: string | null,
  fallbackHandle?: string | null
): Promise<GitHubRepoSummary[]> {
  const headers = getHeaders(userGithubToken);
  const url = userGithubToken?.trim()
    ? 'https://api.github.com/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator,organization_member'
    : fallbackHandle?.trim()
      ? `https://api.github.com/users/${encodeURIComponent(fallbackHandle.trim())}/repos?sort=updated&per_page=30`
      : null;

  if (!url) return [];

  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    throw new Error(`GitHub repositories fetch failed (${res.status}).`);
  }

  const raw = (await res.json()) as Array<{
    id: number;
    full_name: string;
    name: string;
    private: boolean;
    open_issues_count?: number;
    updated_at?: string;
    owner?: { login?: string };
  }>;

  return raw.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    owner: r.owner?.login || r.full_name.split('/')[0],
    name: r.name,
    private: Boolean(r.private),
    openIssuesCount: r.open_issues_count ?? 0,
    updatedAt: r.updated_at || new Date().toISOString(),
  }));
}

export async function fetchRepoPullRequests(
  owner: string,
  repo: string,
  userGithubToken?: string | null
): Promise<GitHubPrSummary[]> {
  const headers = getHeaders(userGithubToken);
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&sort=updated&direction=desc&per_page=20`,
    { headers, signal: AbortSignal.timeout(10000) }
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch Pull Requests for ${owner}/${repo} (${res.status}).`);
  }

  const raw = (await res.json()) as Array<{
    number: number;
    title: string;
    state: string;
    html_url: string;
    updated_at?: string;
    user?: { login?: string };
  }>;

  return raw.map((p) => ({
    number: p.number,
    title: p.title,
    state: p.state,
    author: p.user?.login || 'contributor',
    htmlUrl: p.html_url,
    updatedAt: p.updated_at || new Date().toISOString(),
  }));
}

export async function fetchGitHubPr(
  parsed: ParsedPrUrl,
  userGithubToken?: string | null
): Promise<GitHubPrData> {
  const headers = getHeaders(userGithubToken);
  const prRes = await fetch(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.prNumber}`,
    { headers, signal: AbortSignal.timeout(12000) }
  );

  if (prRes.status === 404) {
    throw new Error(`Pull Request ${parsed.repository}#${parsed.prNumber} not found or is private.`);
  }
  if (prRes.status === 403) {
    throw new Error('GitHub API rate limit reached. Add GITHUB_TOKEN in environment variables.');
  }
  if (!prRes.ok) {
    throw new Error(`GitHub API error (${prRes.status}): ${await prRes.text()}`);
  }

  const prJson = (await prRes.json()) as {
    title?: string;
    body?: string | null;
    state?: string;
    additions?: number;
    deletions?: number;
    changed_files?: number;
    head?: { sha?: string };
    user?: { login?: string; avatar_url?: string };
  };

  const author = prJson.user?.login || 'contributor';

  // Fetch changed files + diffs (up to 30 files)
  const filesRes = await fetch(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.prNumber}/files?per_page=30`,
    { headers, signal: AbortSignal.timeout(12000) }
  );

  let files: PrChangedFile[] = [];
  if (filesRes.ok) {
    const rawFiles = (await filesRes.json()) as Array<{
      filename?: string;
      status?: string;
      additions?: number;
      deletions?: number;
      patch?: string;
    }>;
    files = rawFiles.map((f) => ({
      filename: f.filename || 'unknown',
      status: f.status || 'modified',
      additions: f.additions || 0,
      deletions: f.deletions || 0,
      patch: f.patch || '',
    }));
  }

  // Fetch author profile for reputation-farming / account-age telemetry
  let authorAccountAgeDays: number | null = null;
  let authorPublicRepos: number | null = null;
  try {
    const userRes = await fetch(`https://api.github.com/users/${encodeURIComponent(author)}`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (userRes.ok) {
      const userJson = (await userRes.json()) as { created_at?: string; public_repos?: number };
      if (userJson.created_at) {
        const diffMs = Date.now() - new Date(userJson.created_at).getTime();
        authorAccountAgeDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
      }
      if (typeof userJson.public_repos === 'number') {
        authorPublicRepos = userJson.public_repos;
      }
    }
  } catch {
    // non-fatal
  }

  return {
    ...parsed,
    title: prJson.title || `PR #${parsed.prNumber}`,
    body: prJson.body || '',
    author,
    authorAvatarUrl: prJson.user?.avatar_url || null,
    authorAccountAgeDays,
    authorPublicRepos,
    headSha: prJson.head?.sha || 'unknown',
    state: prJson.state || 'open',
    additions: prJson.additions ?? files.reduce((s, f) => s + f.additions, 0),
    deletions: prJson.deletions ?? files.reduce((s, f) => s + f.deletions, 0),
    changedFiles: prJson.changed_files ?? files.length,
    files,
  };
}
