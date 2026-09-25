#!/usr/bin/env node
/**
 * tv-elo-tmdb.mjs
 * Matches every show in src/data/tv-elo/shows.json to a TMDB TV id and poster, and writes
 * src/data/tv-elo/tmdb.json. Commit that file; nothing calls TMDB at build time.
 *
 * Usage:   pnpm tv-elo:tmdb [--fresh]   (= node --env-file=.env scripts/tv-elo-tmdb.mjs)
 *          (.env holds TMDB_READ_ACCESS_TOKEN — the API Read Access Token, never committed)
 *
 * Each show resolves in this order:
 *   1. src/data/tv-elo/tmdb-overrides.json (keyed by rank; its title must still match the list)
 *   2. the id already in tmdb.json for that rank and title (skipped with --fresh)
 *   3. search: exact normalised name + first-air year of the NYT start year. Anything other than
 *      exactly one candidate fails loudly with the candidates listed, and nothing is written —
 *      add an override instead of guessing.
 * An override with `season` uses that season's poster (anthologies, revivals filed as a season).
 *
 * TMDB's terms: cached data must be refreshed within 6 months — re-run this by the date it prints.
 */

import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, "../src/data/tv-elo");
const OUT = join(DATA, "tmdb.json");
const API = "https://api.themoviedb.org/3";
const REFRESH_DAYS = 150; // TMDB allows 6 months; warn a month early.

const token = process.env.TMDB_READ_ACCESS_TOKEN;
if (!token) {
  console.error("TMDB_READ_ACCESS_TOKEN is not set. Run with: node --env-file=.env scripts/tv-elo-tmdb.mjs");
  process.exit(1);
}
const fresh = process.argv.includes("--fresh");

const shows = JSON.parse(readFileSync(join(DATA, "shows.json"), "utf8"));
const overrides = JSON.parse(readFileSync(join(DATA, "tmdb-overrides.json"), "utf8"));
const previous = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : null;

if (previous?.fetched_at) {
  const age = (Date.now() - Date.parse(previous.fetched_at)) / 86400000;
  console.log(`Previous fetch: ${previous.fetched_at} (${Math.round(age)} days ago)${age > REFRESH_DAYS ? " — overdue, TMDB requires a refresh within 6 months" : ""}`);
}

// ── TMDB ──────────────────────────────────────────────────
async function tmdb(path, params = {}) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
    if (res.status === 429 && attempt < 5) { await new Promise((r) => setTimeout(r, 1000 * (attempt + 1))); continue; }
    if (!res.ok) throw new Error(`TMDB ${res.status} for ${path}`);
    return res.json();
  }
}

// Casefold, strip diacritics (Shōgun → shogun), & → and, curly quotes → straight, drop punctuation and a leading "the".
const norm = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/&/g, " and ").replace(/[’‘]/g, "'").replace(/[^a-z0-9 ]/g, "").replace(/^the /, "").replace(/\s+/g, " ").trim();
const startYear = (years) => Number(years.match(/\d{4}/)[0]);

async function search(show) {
  const { results } = await tmdb("/search/tv", { query: show.title, first_air_date_year: startYear(show.years), include_adult: false });
  const exact = results.filter((r) => norm(r.name) === norm(show.title) || norm(r.original_name) === norm(show.title));
  if (exact.length === 1) return { id: exact[0].id, how: "search" };
  const list = (exact.length ? exact : results).slice(0, 6)
    .map((r) => `      ${r.id}  ${r.name} (${r.original_name})  ${r.first_air_date}  ${r.origin_country?.join(",")}`).join("\n");
  return { error: `${exact.length ? "several" : "no"} exact-name matches for ${startYear(show.years)}\n${list || "      (no results)"}` };
}

// ── Resolve ───────────────────────────────────────────────
const failures = [];
const out = {};
for (const show of shows) {
  const key = String(show.rank);
  const o = overrides[key];
  const pinned = !fresh && previous?.shows?.[key]?.title === show.title ? previous.shows[key] : null;
  let id, season, how;
  if (o) {
    if (o.title !== show.title) { failures.push(`#${show.rank} ${show.title}: override is for "${o.title}" — update tmdb-overrides.json`); continue; }
    ({ tmdb_id: id, season } = o); how = "override";
  } else if (pinned) {
    id = pinned.tmdb_id; how = "pinned";
  } else {
    const found = await search(show);
    if (found.error) { failures.push(`#${show.rank} ${show.title}: ${found.error}`); continue; }
    ({ id, how } = found);
  }
  const d = await tmdb(`/tv/${id}`);
  const poster = season ? (await tmdb(`/tv/${id}/season/${season}`)).poster_path : d.poster_path;
  if (!poster) { failures.push(`#${show.rank} ${show.title}: TMDB ${id}${season ? ` season ${season}` : ""} has no poster`); continue; }
  out[key] = { title: show.title, tmdb_id: id, ...(season ? { season } : {}), poster_path: poster, tmdb_name: d.name, tmdb_first_air_date: d.first_air_date };
  const was = previous?.shows?.[key];
  const change = was && (was.tmdb_id !== id || was.poster_path !== poster) ? `  CHANGED (was ${was.tmdb_id} ${was.poster_path})` : "";
  console.log(`${String(show.rank).padStart(3)}  ${show.title.padEnd(36)} ${String(id).padStart(7)}  ${`${d.name}, ${d.first_air_date}${season ? ` · S${season}` : ""}`.padEnd(52)} ${how}${change}`);
}

if (failures.length) {
  console.error(`\n${failures.length} show(s) need a human — nothing written:\n\n${failures.join("\n\n")}`);
  process.exit(1);
}

const fetchedAt = new Date().toISOString().slice(0, 10);
writeFileSync(OUT, JSON.stringify({ fetched_at: fetchedAt, shows: out }, null, 2) + "\n");
const due = new Date(Date.now() + REFRESH_DAYS * 86400000).toISOString().slice(0, 10);
console.log(`\nWrote ${Object.keys(out).length} shows to src/data/tv-elo/tmdb.json (fetched ${fetchedAt}). Re-run by ${due}.`);
