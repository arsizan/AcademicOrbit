"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { supabase } from "@/lib/supabase";
import type { SearchResult } from "@/lib/scholar/types";
import DiscoverUI, { type Suggestion } from "./UI";
import { logDev } from "@/lib/log";
// 7 Dec 2026: result tabs (All, Journal articles, ...) and suggestions while typing
import { parseCategory, type DiscoverCategory } from "@/lib/scholar/categories";

// 7 Dec 2026: the member's own recent Discover searches, kept in this browser
// only (shown first among the suggestions, like Google's).
const RECENT_KEY = "academicorbit.discover.recent";
const MAX_RECENT = 8;

function readRecent(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function saveRecent(list: string[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // Storage is off: recent searches are simply not kept.
  }
}

/** The address of a search, with its tab (no `type` for "All"). */
function discoverHref(query: string, category: DiscoverCategory) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (query && category !== "all") params.set("type", category);
  const text = params.toString();
  return text ? `/discover?${text}` : "/discover";
}

export default function DiscoverClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") || "";
  // 7 Dec 2026: the open tab (?type=conference, ...)
  const urlCategory = parseCategory(searchParams.get("type"));

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [query, setQuery] = useState(urlQuery);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  // 7 Dec 2026: results already loaded for a search and tab, so going back
  // to a tab shows it at once without using up a search.
  const resultsCacheRef = useRef(new Map<string, SearchResult>());
  // 7 Dec 2026: suggestions while typing
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [remote, setRemote] = useState<{ query: string; items: string[] }>({ query: "", items: [] });
  const suggestTimerRef = useRef<number | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const suggestCacheRef = useRef(new Map<string, string[]>());

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const check = async () => {
      try {
        const authUser = await getCurrentUserSafe();
        if (!authUser) {
          router.push("/auth/login");
          return;
        }
      } catch (error) {
        if (isAuthLockError(error)) return;
        logDev("DISCOVER AUTH ERROR:", error);
      } finally {
        if (isMountedRef.current) setCheckingAuth(false);
      }
    };

    check();
  }, [router]);

  /**
   * The URL is the source of truth, so a shared link reproduces the same search.
   * React's documented way to sync state to a changing input is to adjust during
   * render rather than in an effect — no second render pass, and no setState
   * inside an effect body.
   */
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery);
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery);
    setQuery(urlQuery);
    if (!urlQuery) {
      setResult(null);
      setErrorMessage("");
    }
  }

  useEffect(() => {
    const trimmed = urlQuery.trim();
    if (!trimmed) return;

    let cancelled = false;
    const cacheKey = `${urlCategory}\u0000${trimmed}`;

    const run = async () => {
      // Reading the session first means nothing is set synchronously in the
      // effect body, which is what keeps this off React's cascading-render path.
      const { data } = await supabase.auth.getSession();
      if (cancelled || !isMountedRef.current) return;

      // 7 Dec 2026: this search and tab were loaded before
      const cached = resultsCacheRef.current.get(cacheKey);
      if (cached) {
        setErrorMessage("");
        setResult(cached);
        return;
      }

      const accessToken = data.session?.access_token;
      if (!accessToken) {
        setErrorMessage("Your session expired. Sign in again to keep searching.");
        return;
      }

      setSearching(true);
      setErrorMessage("");

      try {
        // The route validates this token server-side; it never leaves our origin.
        // 7 Dec 2026: with the tab (`type`), except for "All"
        const response = await fetch(
          `/api/research?q=${encodeURIComponent(trimmed)}${
            urlCategory === "all" ? "" : `&type=${urlCategory}`
          }`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );

        const payload = await response.json();
        if (cancelled || !isMountedRef.current) return;

        if (!response.ok) {
          setErrorMessage(payload?.error || "Search failed. Please try again.");
          setResult(null);
          return;
        }

        resultsCacheRef.current.set(cacheKey, payload as SearchResult); // 7 Dec 2026
        setResult(payload as SearchResult);
      } catch {
        if (!cancelled && isMountedRef.current) {
          setErrorMessage(
            "Could not reach the search service. Check your connection.",
          );
        }
      } finally {
        if (!cancelled && isMountedRef.current) setSearching(false);
      }
    };

    run();

    return () => {
      cancelled = true;
    };
    // 7 Dec 2026: a new tab loads its own results
  }, [urlQuery, urlCategory]);

  // 7 Dec 2026: a search is remembered (most recent first) and keeps the open tab.
  const runSearch = (text: string) => {
    const trimmed = text.trim();
    if (trimmed) {
      const next = [trimmed, ...recent.filter((item) => item.toLowerCase() !== trimmed.toLowerCase())].slice(0, MAX_RECENT);
      setRecent(next);
      saveRecent(next);
    }
    setQuery(trimmed);
    setRemote({ query: "", items: [] });
    router.push(discoverHref(trimmed, urlCategory));
  };

  const handleSubmit = () => runSearch(query);

  // 7 Dec 2026: suggestions are asked for 200 ms after the last key, and only
  // the answer for the newest text counts.
  const requestSuggestions = (text: string) => {
    if (suggestTimerRef.current) window.clearTimeout(suggestTimerRef.current);
    suggestAbortRef.current?.abort();
    const typed = text.replace(/^\s+/, "");
    if (typed.trim().length < 2) return;

    const known = suggestCacheRef.current.get(typed);
    if (known) {
      setRemote({ query: typed, items: known });
      return;
    }

    suggestTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      suggestAbortRef.current = controller;
      try {
        const { data } = await supabase.auth.getSession();
        const accessToken = data.session?.access_token;
        if (!accessToken) return;
        const response = await fetch(`/api/research/suggest?q=${encodeURIComponent(typed)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { suggestions?: unknown };
        const items = Array.isArray(payload?.suggestions)
          ? payload.suggestions.filter((item): item is string => typeof item === "string").slice(0, 8)
          : [];
        suggestCacheRef.current.set(typed, items);
        if (isMountedRef.current && !controller.signal.aborted) setRemote({ query: typed, items });
      } catch {
        // Offline, aborted or slow: no suggestions, the search still works.
      }
    }, 200);
  };

  useEffect(
    () => () => {
      if (suggestTimerRef.current) window.clearTimeout(suggestTimerRef.current);
      suggestAbortRef.current?.abort();
    },
    [],
  );

  // 7 Dec 2026: what the list under the box shows: the member's matching
  // recent searches first, then the suggestions for exactly this text.
  const typedNow = query.trim().toLowerCase();
  const recentMatches = recent
    .filter((item) => !typedNow || (item.toLowerCase().startsWith(typedNow) && item.toLowerCase() !== typedNow))
    .slice(0, typedNow ? 3 : 6);
  const remoteItems = remote.query.trim().toLowerCase() === typedNow ? remote.items : [];
  const suggestions: Suggestion[] = [
    ...recentMatches.map((text) => ({ text, kind: "recent" as const })),
    ...remoteItems
      .filter((text) => !recentMatches.some((item) => item.toLowerCase() === text.toLowerCase()))
      .map((text) => ({ text, kind: "suggestion" as const })),
  ].slice(0, 8);

  return (
    <DiscoverUI
      checkingAuth={checkingAuth}
      query={query}
      searching={searching}
      result={result}
      errorMessage={errorMessage}
      handleSubmit={handleSubmit}
      handleExampleSearch={(term) =>
        router.push(`/discover?q=${encodeURIComponent(term)}`)
      }
      // 7 Dec 2026: suggestions while typing, and the result tabs
      suggestions={suggestions}
      onQueryInput={(text) => {
        setQuery(text);
        requestSuggestions(text);
      }}
      onPickSuggestion={runSearch}
      activeQuery={urlQuery.trim()}
      category={urlCategory}
      categoryHref={(category) => discoverHref(urlQuery.trim(), category)}
    />
  );
}
