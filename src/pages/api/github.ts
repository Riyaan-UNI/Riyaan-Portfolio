import type { APIRoute } from "astro";
import { jsonResponse } from "../../server/api";

export const prerender = false;

let cached: { expiresAt: number; body: unknown } | undefined;

export const GET: APIRoute = async () => {
  if (cached && cached.expiresAt > Date.now()) {
    return jsonResponse(cached.body, 200, {
      "Cache-Control": "public, max-age=60",
    });
  }

  const username = process.env.GITHUB_USERNAME ?? "Riyaan-UNI";
  if (!/^[a-z\d-]{1,39}$/i.test(username)) {
    return jsonResponse({ error: "The configured GitHub username is invalid." }, 500);
  }

  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=30`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "riyaan-portfolio",
        },
        signal: AbortSignal.timeout(5_000),
      },
    );
  } catch {
    return jsonResponse({ error: "GitHub is temporarily unavailable." }, 502);
  }

  if (!response.ok) {
    return jsonResponse(
      { error: `GitHub returned status ${response.status}.` },
      response.status === 404 ? 404 : 502,
    );
  }

  const repos: unknown = await response.json();
  if (!Array.isArray(repos)) {
    return jsonResponse({ error: "GitHub returned an unexpected response." }, 502);
  }

  const body = repos.map((repo) => ({
    name: repo.name,
    description: repo.description,
    url: repo.html_url,
    language: repo.language,
    stars: repo.stargazers_count,
    updatedAt: repo.updated_at,
  }));
  cached = { body, expiresAt: Date.now() + 60_000 };
  return jsonResponse(body, 200, { "Cache-Control": "public, max-age=60" });
};
