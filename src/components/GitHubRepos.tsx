import React, { useEffect, useMemo, useState } from "react";

interface Repo {
  name: string;
  description: string | null;
  url: string;
  language: string | null;
  stars: number;
  updatedAt: string;
}

const FEATURED_REPO_NAMES = new Set([
  "harbour-v2",
  "ccst9077-26-27-semone",
]);

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function GitHubRepos() {
  const [repos, setRepos] = useState<Repo[]>([]);
  const [activeLang, setActiveLang] = useState<string>("ALL");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    fetch("/api/github")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: unknown) => {
        if (!active || !Array.isArray(data)) return;
        const filtered = (data as Repo[]).filter(
          (r) => !FEATURED_REPO_NAMES.has(r.name.toLowerCase()),
        );
        setRepos(filtered);
        setState("ready");
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    repos.forEach((r) => {
      const lang = r.language ?? "Other";
      counts.set(lang, (counts.get(lang) ?? 0) + 1);
    });
    return ["ALL", ...Array.from(counts.keys()).sort()];
  }, [repos]);

  const visibleRepos = useMemo(() => {
    if (activeLang === "ALL") return repos;
    return repos.filter((r) => (r.language ?? "Other") === activeLang);
  }, [repos, activeLang]);

  if (state === "error") {
    return (
      <div className="studio-gh-empty">
        <code>ERR_GITHUB_FETCH</code> — Couldn’t reach <code>/api/github</code> right now (rate limit or offline).
      </div>
    );
  }

  if (state === "loading") {
    return (
      <div className="studio-gh-grid" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="studio-gh-card studio-gh-card--skeleton" />
        ))}
      </div>
    );
  }

  if (repos.length === 0) {
    return null;
  }

  return (
    <div className="studio-gh-wrap">
      <div className="studio-gh-toolbar">
        <div className="studio-gh-filters" role="tablist" aria-label="Filter repositories by language">
          {languages.map((lang) => (
            <button
              key={lang}
              type="button"
              role="tab"
              aria-selected={activeLang === lang}
              className={`case-tab ${activeLang === lang ? "is-active" : ""}`}
              onClick={() => setActiveLang(lang)}
            >
              {lang}
            </button>
          ))}
        </div>
        <span className="studio-gh-count">
          {String(visibleRepos.length).padStart(2, "0")} / {String(repos.length).padStart(2, "0")} REPOS
        </span>
      </div>

      <div className="studio-gh-grid">
        {visibleRepos.map((repo) => (
          <a
            key={repo.name}
            className="studio-gh-card"
            href={repo.url}
            target="_blank"
            rel="noreferrer"
          >
            <div className="studio-gh-card__top">
              <span className="studio-gh-card__lang">{repo.language ?? "Other"}</span>
              <span className="studio-gh-card__meta">
                {repo.stars > 0 ? `★ ${repo.stars} · ` : ""}
                {formatDate(repo.updatedAt)}
              </span>
            </div>
            <h3>{repo.name}</h3>
            <p>{repo.description || "Repository on GitHub — inspect source code and README."}</p>
            <span className="studio-gh-card__link">
              git/{repo.name} <span aria-hidden="true">↗</span>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
