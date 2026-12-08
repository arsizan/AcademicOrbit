"use client";

// My Network page (/network): data and actions. Loads the member's accepted connections and their
// profiles; starts a direct chat. Drawn by ./UI.tsx (NetworkUI).

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import NetworkUI, {
  type NetworkPerson,
  type Profile,
  type UserConnection,
} from "./UI";
import { logDev } from "@/lib/log";
import { friendlyError, notify } from "@/lib/feedback";
import LoadError from "@/components/LoadError";

/** Holds the connections and handlers and passes them to NetworkUI. Rendered by app/network/page.tsx. */
export default function NetworkClient() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [startingConversationId, setStartingConversationId] = useState<
    string | null
  >(null);

  const [currentUserId, setCurrentUserId] = useState("");
  const [connections, setConnections] = useState<NetworkPerson[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  /**
   * Checks sign-in (else /auth/login), loads accepted rows from user_connections and the other
   * person's profile for each.
   */
  const loadNetwork = async () => {
   let authUser = null;

try {
  authUser = await getCurrentUserSafe();
} catch (error) {
  if (isAuthLockError(error)) {
    logDev("NETWORK AUTH LOCK ERROR:", error);
    setLoading(false);
    return;
  }

  logDev("NETWORK AUTH ERROR:", error);
  setLoadError(true);
  setLoading(false);
  return;
}

if (!authUser) {
  router.push("/auth/login");
  return;
}

const userId = authUser.id;
    setCurrentUserId(userId);

    const { data: connectionData, error: connectionError } = await supabase
      .from("user_connections")
      .select("id, user_one_id, user_two_id, created_at")
      .or(`user_one_id.eq.${userId},user_two_id.eq.${userId}`)
      .order("created_at", { ascending: false });

    if (connectionError) {
      logDev("FETCH NETWORK CONNECTIONS ERROR:", connectionError);
      setConnections([]);
      setLoadError(true);
      setLoading(false);
      return;
    }

    const rawConnections = (connectionData || []) as UserConnection[];

    if (rawConnections.length === 0) {
      setConnections([]);
      setLoading(false);
      return;
    }

    const otherUserIds = Array.from(
      new Set(
        rawConnections.map((connection) =>
          connection.user_one_id === userId
            ? connection.user_two_id
            : connection.user_one_id,
        ),
      ),
    );

    const { data: profilesData, error: profilesError } = await supabase
      .from("profiles")
      .select(
        "id, full_name, email, department, skills, interests, bio, profile_pic_url",
      )
      .in("id", otherUserIds);

    if (profilesError) {
      logDev("FETCH NETWORK PROFILES ERROR:", profilesError);
    }

    const profileMap = (profilesData || []).reduce(
      (acc, profile) => {
        acc[profile.id] = profile as Profile;
        return acc;
      },
      {} as Record<string, Profile>,
    );

    const normalized: NetworkPerson[] = rawConnections.map((connection) => {
      const otherUserId =
        connection.user_one_id === userId
          ? connection.user_two_id
          : connection.user_one_id;

      return {
        connection,
        profile: profileMap[otherUserId] || null,
      };
    });

    setConnections(normalized);
    setLoading(false);
  };

  /** Starts loadNetwork() once when the page opens (called by the effect below). */
  const loadNetworkOnMount = useEffectEvent(() => {
    loadNetwork();
  });

  // On open: load the network.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an async load: its state changes come after its first await, which this rule does not follow
    loadNetworkOnMount();
  }, []);

  /** The connections that match the search box (name, email, department, bio, skills, interests). */
  const filteredConnections = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return connections;

    return connections.filter((item) => {
      const profile = item.profile;

      const searchableText = [
        profile?.full_name,
        profile?.email,
        profile?.department,
        profile?.skills,
        profile?.interests,
        profile?.bio,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchableText.includes(query);
    });
  }, [connections, searchQuery]);

  /**
   * Runs on "Message" in a NetworkCard. targetUserId = that person's id. Calls the database
   * function start_direct_conversation() and opens /messages?conversation=<id>.
   */
  const handleStartDirectMessage = async (targetUserId: string) => {
    if (!currentUserId) {
      notify("You must be logged in to send messages.", "error");
      return;
    }

    if (targetUserId === currentUserId) {
      notify("You cannot message yourself.", "error");
      return;
    }

    setStartingConversationId(targetUserId);

    const { data: conversationId, error } = await supabase.rpc("start_direct_conversation", {
      p_other_user: targetUserId,
    });

    if (error || !conversationId) {
      logDev("START DIRECT CONVERSATION ERROR:", error);
      notify(friendlyError(error, "Could not open the chat."), "error");
      setStartingConversationId(null);
      return;
    }

    router.push(`/messages?conversation=${conversationId}`);
  };

  if (loadError) return <LoadError activePage="network" />;

  return (
    <NetworkUI
      loading={loading}
      connections={connections}
      filteredConnections={filteredConnections}
      searchQuery={searchQuery}
      startingConversationId={startingConversationId}
      setSearchQuery={setSearchQuery}
      handleStartDirectMessage={handleStartDirectMessage}
      handleGoToResearchers={() => router.push("/researchers")}
      handleGoToProfile={(profileId) => router.push(`/researchers/${profileId}`)}
    />
  );
}