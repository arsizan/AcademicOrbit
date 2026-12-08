"use client";

// Discover page (/discover?q=...&type=...): search about 250M papers (OpenAlex / Semantic Scholar)
// through our API /api/research, with suggestions while typing (/api/research/suggest) and result tabs.
// Drawn by ./UI.tsx (DiscoverUI).

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { supabase } from "@/lib/supabase";
import type { SearchResult } from "@/lib/scholar/types";
import DiscoverUI, { type Suggestion } from "./UI";
import { logDev } from "@/lib/log";
import { parseCategory, type DiscoverCategory } from "@/lib/scholar/categories";

/** Browser storage key of the member's recent Discover searches. */
const RECENT_KEY = "academicorbit.discover.recent";
/** How many recent searches are kept. */
const MAX_RECENT = 8;

/** Recent searches from this browser (localStorage). */
function readRecent(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

/** Saves the recent searches in this browser. */
function saveRecent(list: string[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
  }
}

/** Address of a search with its tab: /discover?q=...&type=... (no type for "All"). */
function discoverHref(query: string, category: DiscoverCategory) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (query && category !== "all") params.set("type", category);
  const text = params.toString();
  return text ? `/discover?${text}` : "/discover";
}

/** Reads q and type from the address, runs the search and passes everything to DiscoverUI. */
export default function DiscoverClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") || "";
  const urlCategory = parseCategory(searchParams.get("type"));

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [query, setQuery] = useState(urlQuery);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const resultsCacheRef = useRef(new Map<string, SearchResult>());
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [remote, setRemote] = useState<{ query: string; items: string[] }>({ query: "", items: [] });
  const suggestTimerRef = useRef<number | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const suggestCacheRef = useRef(new Map<string, string[]>());

  const isMountedRef = useRef(true);
  // Remembers whether the page is still open (late answers are ignored after leaving).
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // On open: checks sign-in (else /auth/login).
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

  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery);
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery);
    setQuery(urlQuery);
    if (!urlQuery) {
      setResult(null);
      setErrorMessage("");
    }
  }

  // When q or the tab changes: calls /api/research with the member's access token (or uses the
  // cached result) and shows the papers.
  useEffect(() => {
    const trimmed = urlQuery.trim();
    if (!trimmed) return;

    let cancelled = false;
    const cacheKey = `${urlCategory}\u0000${trimmed}`;

    const run = async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled || !isMountedRef.current) return;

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

        resultsCacheRef.current.set(cacheKey, payload as SearchResult);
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
  }, [urlQuery, urlCategory]);

  /** Starts a search for text (typed or a picked suggestion): remembers it and opens its address. */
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

  /** Runs when the search form is sent: runSearch(query). */
  const handleSubmit = () => runSearch(query);

  /**
   * text = what is typed in the box. 200 ms after the last key, asks /api/research/suggest;
   * only the answer for the newest text is used.
   */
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
      }
    }, 200);
  };

  // On leaving: stops a waiting suggestion request.
  useEffect(
    () => () => {
      if (suggestTimerRef.current) window.clearTimeout(suggestTimerRef.current);
      suggestAbortRef.current?.abort();
    },
    [],
  );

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
