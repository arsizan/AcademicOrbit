"use client";

// Messages page (/messages): data and actions. Loads my chats (Direct, Collaborations, Workspaces), the
// messages of the open chat, keeps both live (Supabase Realtime), shows who is typing, and sends text,
// files and voice messages (private bucket chat-attachments). Also starts direct chats, mutes chats and
// edits / pins / deletes messages. Drawn by ./UI.tsx (MessagesUI).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";
import MessagesUI, {
  type ConversationDivision,
  type ConversationView,
  type MessageRow,
  type PendingFile,
  type ProfileLite,
  type TypingUser,
} from "./UI";
import { logDev } from "@/lib/log";
import { confirmAction, friendlyError, isUnclearFailure, notify } from "@/lib/feedback";
import { asUploadBody, chatUploadProblem, IMAGE_TYPES } from "@/lib/uploadRules";
import { useVoiceRecorder } from "./useVoiceRecorder";
import { canEditMessage } from "./MessageActions";

/** A conversations row: type (direct, collaboration, workspace_group), its post or workspace, last message time. */
type ConversationRow = {
  id: string;
  participant_one_id: string | null;
  participant_two_id: string | null;
  conversation_type: ConversationDivision;
  title: string | null;
  content_id: string | null;
  request_id: string | null;
  workspace_id: string | null;
  created_by: string | null;
  last_message_at: string | null;
  created_at: string | null;
};

/** A conversation_members row: who is in a chat, last read time, muted. */
type ConversationMemberRow = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: string;
  last_read_at: string | null;
  muted: boolean | null;
  joined_at: string | null;
};

/** Workspace name for a workspace chat's title. */
type WorkspaceLite = {
  id: string;
  title: string | null;
  workspace_type: string | null;
};

/** Post title for a collaboration chat's title. */
type ContentLite = {
  id: string;
  title: string | null;
};

/** Name to show for a person: full name, else the part of the email before @, else "Researcher". */
function getDisplayName(profile: ProfileLite | null | undefined) {
  return profile?.full_name || profile?.email?.split("@")[0] || "Researcher";
}

/** Chats shown per tab at first and added by "Show more conversations". */
const CONVERSATION_PAGE_SIZE = 10;
/** Messages loaded at first and added by "Load older messages". */
const MESSAGE_PAGE_SIZE = 30;

/**
 * Storage bucket of chat files and voice messages: private, only the chat's members can read them
 * (through signed links).
 */
const CHAT_BUCKET = "chat-attachments";
/** A signed file link works for 1 hour. */
const SIGNED_URL_SECONDS = 60 * 60;
/**
 * A signed link is reused until 5 minutes before it expires, so a voice message that is playing does
 * not restart. A link that expires on screen is renewed by refreshAttachmentUrl.
 */
const SIGNED_URL_REUSE_MS = (SIGNED_URL_SECONDS - 5 * 60) * 1000;

/** Message columns read for the chat (without edited_at, for a database that is not updated yet). */
const MESSAGE_FIELDS_WITHOUT_EDITS =
  "id, conversation_id, sender_id, body, read_at, is_deleted, created_at, attachment_path, attachment_name, attachment_type, attachment_size, attachment_kind, attachment_duration_seconds, pinned_at";
/** Message columns read for the chat, with edited_at ("Edited" mark). */
const MESSAGE_FIELDS = `${MESSAGE_FIELDS_WITHOUT_EDITS}, edited_at`;
/** At most 20 pinned messages are loaded per chat. */
const MAX_PINNED = 20;

/** File name safe for the storage path (letters, digits, . _ - only; last 120 characters). */
function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "file";
}

/** File extension of a voice recording from its type (m4a, ogg or webm). */
function voiceExtension(mimeType: string) {
  if (mimeType === "audio/mp4") return "m4a";
  if (mimeType === "audio/ogg") return "ogg";
  return "webm";
}

/**
 * One row per chat from the database function my_conversation_summaries(): unread count and the
 * last message.
 */
type ConversationSummaryRow = {
  conversation_id: string;
  unread_count: number | string;
  last_message_id: string | null;
  last_message_body: string | null;
  last_message_sender_id: string | null;
  last_message_read_at: string | null;
  last_message_created_at: string | null;
  muted?: boolean | null;
};

/** True for the browser's short "auth lock" error; the list then simply tries again (no error shown). */
function isSupabaseLockError(
  error: { name?: string; message?: string; details?: string; hint?: string } | null | undefined,
) {
  const message = `${error?.message || ""} ${error?.details || ""} ${
    error?.hint || ""
  }`;

  return (
    error?.name === "AbortError" ||
    message.toLowerCase().includes("lock broken") ||
    message.toLowerCase().includes("aborterror")
  );
}

/**
 * Holds the chats, messages, message box and recording state and passes them with the handlers to
 * MessagesUI. Rendered by app/messages/page.tsx. ?conversation=<id> in the address opens that chat.
 */
export default function MessagesClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedConversationIdRef = useRef(searchParams.get("conversation") || "");

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const [myProfile, setMyProfile] = useState<ProfileLite | null>(null);

  const [activeDivision, setActiveDivision] =
    useState<ConversationDivision>("direct");

  const [conversations, setConversations] = useState<ConversationView[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState("");
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<MessageRow[]>([]);

  const [conversationListLimit, setConversationListLimit] = useState(
    CONVERSATION_PAGE_SIZE,
  );
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const messageLimitRef = useRef(MESSAGE_PAGE_SIZE);
  const messagesConversationIdRef = useRef("");
  const messagesRequestCounterRef = useRef(0);
  const shownMessagesRequestRef = useRef<Record<string, number>>({});
  const loadingOlderMessagesRef = useRef(false);

  const [messageText, setMessageText] = useState("");
  const [sendingConversationIds, setSendingConversationIds] = useState<string[]>([]);
  const sending = sendingConversationIds.includes(selectedConversationId);

  const [connectedProfiles, setConnectedProfiles] = useState<ProfileLite[]>([]);
  const [selectedDirectUserId, setSelectedDirectUserId] = useState("");
  const [creatingDirect, setCreatingDirect] = useState(false);

  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [typingShownFor, setTypingShownFor] = useState(selectedConversationId);
  if (typingShownFor !== selectedConversationId) {
    setTypingShownFor(selectedConversationId);
    setTypingUsers([]);
  }

  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null);
  const pendingFileRef = useRef<PendingFile | null>(null);
  /** Shows a recording problem (no microphone permission, not supported) as an error message. */
  const reportVoiceProblem = useCallback((message: string) => notify(message, "error"), []);
  const voice = useVoiceRecorder(reportVoiceProblem);
  const { cancel: cancelVoice, discard: discardVoice } = voice;
  const voiceNoteRef = useRef(voice.note);
  // Keeps the latest voice recording in a ref (handleSendMessage checks it after sending).
  useEffect(() => {
    voiceNoteRef.current = voice.note;
  }, [voice.note]);

  const signedUrlCacheRef = useRef(new Map<string, { url: string; at: number }>());

  const typingChannelRef = useRef<RealtimeChannel | null>(null);
  const typingTimeoutsRef = useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({});
  const lastTypingSentRef = useRef(0);
  const selectedConversationIdRef = useRef("");
  const activeDivisionRef = useRef<ConversationDivision>("direct");

  const loadConversationsInFlightRef = useRef(false);
  const loadConversationsRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadConversationsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadConversationsRef = useRef<(currentUserId: string, keepSelected?: boolean) => Promise<void>>(
    async () => {},
  );

  const isMountedRef = useRef(true);
  // Remembers whether the page is open and stops waiting timers when leaving.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (loadConversationsRetryRef.current) {
        clearTimeout(loadConversationsRetryRef.current);
        loadConversationsRetryRef.current = null;
      }
      if (loadConversationsDebounceRef.current) {
        clearTimeout(loadConversationsDebounceRef.current);
        loadConversationsDebounceRef.current = null;
      }
    };
  }, []);

  /** Sets or clears the file chosen for the next message (frees the old photo preview). */
  const replacePendingFile = useCallback((next: PendingFile | null) => {
    if (pendingFileRef.current?.previewUrl) {
      URL.revokeObjectURL(pendingFileRef.current.previewUrl);
    }
    pendingFileRef.current = next;
    setPendingFile(next);
  }, []);

  /** Drops the chosen file and any recording. A file belongs to the chat it was chosen in. */
  const resetComposerAttachments = useCallback(() => {
    replacePendingFile(null);
    cancelVoice();
    discardVoice();
  }, [replacePendingFile, cancelVoice, discardVoice]);

  /**
   * Every change of the open chat goes through here (click, tab, new chat, list reload).
   * nextId = the chat to open ("" = none). Switching chats drops the chosen file / recording.
   */
  const openConversation = useCallback(
    (nextId: string) => {
      if (nextId !== selectedConversationIdRef.current) resetComposerAttachments();
      selectedConversationIdRef.current = nextId;
      setSelectedConversationId(nextId);
    },
    [resetComposerAttachments],
  );

  // On leaving: frees the photo preview of a chosen file.
  useEffect(() => {
    return () => {
      if (pendingFileRef.current?.previewUrl) {
        URL.revokeObjectURL(pendingFileRef.current.previewUrl);
      }
    };
  }, []);

  /**
   * Adds signed links (1 hour) to messages that carry a file or voice message. rows come from
   * loadMessages. Links are cached and reused.
   */
  const withAttachmentUrls = useCallback(async (rows: MessageRow[]) => {
    const now = Date.now();
    const cache = signedUrlCacheRef.current;
    const missing = Array.from(
      new Set(
        rows
          .map((row) => row.attachment_path)
          .filter((path): path is string => {
            if (!path) return false;
            const cached = cache.get(path);
            return !cached || now - cached.at > SIGNED_URL_REUSE_MS;
          }),
      ),
    );

    if (missing.length > 0) {
      const { data, error } = await supabase.storage
        .from(CHAT_BUCKET)
        .createSignedUrls(missing, SIGNED_URL_SECONDS);

      if (error) logDev("CHAT ATTACHMENT LINK ERROR:", error);

      (data || []).forEach((item) => {
        if (item.path && item.signedUrl) cache.set(item.path, { url: item.signedUrl, at: now });
      });
    }

    return rows.map((row) =>
      row.attachment_path
        ? { ...row, attachment_url: cache.get(row.attachment_path)?.url ?? null }
        : row,
    );
  }, []);

  const renewedLinksRef = useRef(new Map<string, number>());
  /**
   * Makes a new signed link when a file / voice message fails to load (link expired).
   * path comes from MessageAttachment's onError. At most once per 5 minutes per file.
   */
  const refreshAttachmentUrl = useCallback(async (path: string) => {
    const now = Date.now();
    if (now - (renewedLinksRef.current.get(path) || 0) < 5 * 60 * 1000) return;
    renewedLinksRef.current.set(path, now);

    const { data, error } = await supabase.storage
      .from(CHAT_BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);

    if (error || !data?.signedUrl) {
      logDev("CHAT ATTACHMENT LINK ERROR:", error);
      return;
    }

    signedUrlCacheRef.current.set(path, { url: data.signedUrl, at: now });
    if (!isMountedRef.current) return;
    setMessages((current) =>
      current.map((row) =>
        row.attachment_path === path ? { ...row, attachment_url: data.signedUrl } : row,
      ),
    );
  }, []);

  /** The open chat (or null). */
  const selectedConversation = useMemo(
    () =>
      conversations.find(
        (conversation) => conversation.id === selectedConversationId,
      ) || null,
    [conversations, selectedConversationId],
  );

  /** Chats of the current tab, only as many as are shown (10, 20, ...). */
  const filteredConversations = useMemo(
    () =>
      conversations
        .filter(
          (conversation) =>
            conversation.conversation_type === activeDivision,
        )
        .slice(0, conversationListLimit),
    [conversations, activeDivision, conversationListLimit],
  );

  /** True when the tab has more chats than shown (shows "Show more conversations"). */
  const hasMoreConversations = useMemo(
    () =>
      conversations.filter(
        (conversation) => conversation.conversation_type === activeDivision,
      ).length > conversationListLimit,
    [conversations, activeDivision, conversationListLimit],
  );

  /** Runs on "Show more conversations": shows 10 more. */
  const handleShowMoreConversations = useCallback(() => {
    setConversationListLimit((limit) => limit + CONVERSATION_PAGE_SIZE);
  }, []);

  /** Runs when a tab (Direct / Collaborations / Workspaces) is clicked: opens that tab's first chat. */
  const handleSetActiveDivision = useCallback(
    (division: ConversationDivision) => {
      activeDivisionRef.current = division;
      setActiveDivision(division);
      setConversationListLimit(CONVERSATION_PAGE_SIZE);

      const firstInDivision = conversations.find(
        (c) => c.conversation_type === division,
      );
      openConversation(firstInDivision?.id || "");
    },
    [conversations, openConversation],
  );

  /**
   * People I can start a direct chat with: my connections (user_connections) and accepted
   * profile_requests / research_requests. currentUserId = me. Fills the "New Chat" researcher list.
   */
  const loadConnectedProfiles = useCallback(async (currentUserId: string) => {
    const candidateIds = new Set<string>();

    const addPair = (
      firstUserId: string | null | undefined,
      secondUserId: string | null | undefined,
    ) => {
      if (!firstUserId || !secondUserId) return;

      const otherId =
        firstUserId === currentUserId
          ? secondUserId
          : secondUserId === currentUserId
            ? firstUserId
            : null;

      if (!otherId || otherId === currentUserId) return;

      candidateIds.add(otherId);
    };

    const { data: connections } = await supabase
      .from("user_connections")
      .select("user_one_id, user_two_id")
      .or(`user_one_id.eq.${currentUserId},user_two_id.eq.${currentUserId}`);

    ((connections || []) as { user_one_id: string; user_two_id: string }[]).forEach((item) => {
      addPair(item.user_one_id, item.user_two_id);
    });

    const { data: profileRequests } = await supabase
      .from("profile_requests")
      .select("requester_id, receiver_id, status")
      .eq("status", "accepted")
      .or(`requester_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`);

    ((profileRequests || []) as { requester_id: string; receiver_id: string }[]).forEach((item) => {
      addPair(item.requester_id, item.receiver_id);
    });

    const { data: researchRequests } = await supabase
      .from("research_requests")
      .select("requester_id, receiver_id, status")
      .eq("status", "accepted")
      .or(`requester_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`);

    ((researchRequests || []) as { requester_id: string; receiver_id: string }[]).forEach((item) => {
      addPair(item.requester_id, item.receiver_id);
    });

    const ids = Array.from(candidateIds);

    if (ids.length === 0) {
      if (isMountedRef.current) setConnectedProfiles([]);
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, email, department, profile_pic_url")
      .in("id", ids);

    if (error) {
      logDev("LOAD CONNECTED PROFILES ERROR:", error);
      if (isMountedRef.current) setConnectedProfiles([]);
      return;
    }

    if (isMountedRef.current) {
      setConnectedProfiles((data || []) as ProfileLite[]);
    }
  }, []);

  /**
   * Marks a chat as read: my last_read_at in conversation_members and read_at on the others' messages.
   * Called by loadMessages after a chat is shown.
   */
  const markConversationRead = useCallback(
    async (conversationId: string, currentUserId: string) => {
      if (!conversationId || !currentUserId) return;

      const now = new Date().toISOString();

      await supabase
        .from("conversation_members")
        .update({
          last_read_at: now,
        })
        .eq("conversation_id", conversationId)
        .eq("user_id", currentUserId);

      await supabase
        .from("messages")
        .update({
          read_at: now,
        })
        .eq("conversation_id", conversationId)
        .neq("sender_id", currentUserId)
        .is("read_at", null);
    },
    [],
  );

  /**
   * Loads my chat list. currentUserId = me; keepSelected = keep the open chat if it still exists.
   * Called on open, after sending, and by the live updates (effect9).
   */
  const loadConversations = useCallback(
    async (currentUserId: string, keepSelected = true) => {
      if (!currentUserId) return;

      if (loadConversationsInFlightRef.current) return;
      loadConversationsInFlightRef.current = true;

      try {
        // 1. My memberships (conversation_members): which chats I am in.
        const { data: memberRows, error: memberError } = await supabase
          .from("conversation_members")
          .select(
            "id, conversation_id, user_id, role, last_read_at, muted, joined_at",
          )
          .eq("user_id", currentUserId);

        if (memberError) {
          logDev("LOAD MY CONVERSATION MEMBERS ERROR:", memberError);

          if (isSupabaseLockError(memberError)) {
            if (isMountedRef.current && !loadConversationsRetryRef.current) {
              loadConversationsRetryRef.current = setTimeout(() => {
                loadConversationsRetryRef.current = null;
                if (isMountedRef.current) {
                  void loadConversationsRef.current(currentUserId, keepSelected);
                }
              }, 600);
            }
          } else {
            notify(friendlyError(memberError, "Could not load your conversations."), "error");
          }
          return;
        }

        const myMemberships = (memberRows || []) as ConversationMemberRow[];
        const conversationIds = myMemberships.map(
          (item) => item.conversation_id,
        );

        if (conversationIds.length === 0) {
          if (isMountedRef.current) {
            setConversations([]);
            openConversation("");
          }
          return;
        }

        // 2. Those chats, newest message first.
        const { data: conversationRows, error: conversationError } =
          await supabase
            .from("conversations")
            .select(
              "id, participant_one_id, participant_two_id, conversation_type, title, content_id, request_id, workspace_id, created_by, last_message_at, created_at",
            )
            .in("id", conversationIds)
            .order("last_message_at", { ascending: false });

        if (conversationError) {
          logDev("LOAD CONVERSATIONS ERROR:", conversationError);
          notify(friendlyError(conversationError, "Could not load your conversations."), "error");
          return;
        }

        const safeConversations = (conversationRows || []) as ConversationRow[];
        const selectedConversationIds = safeConversations.map(
          (conversation) => conversation.id,
        );

        if (selectedConversationIds.length === 0) {
          if (isMountedRef.current) {
            setConversations([]);
            openConversation("");
          }
          return;
        }

        // 3. Every member of those chats, then their profiles (names, photos).
        const { data: allMemberRows, error: allMemberError } = await supabase
          .from("conversation_members")
          .select(
            "id, conversation_id, user_id, role, last_read_at, muted, joined_at",
          )
          .in("conversation_id", selectedConversationIds);

        if (allMemberError) {
          logDev("LOAD ALL CONVERSATION MEMBERS ERROR:", allMemberError);
        }

        const allMembers = (allMemberRows || []) as ConversationMemberRow[];

        const allProfileIds = Array.from(
          new Set(allMembers.map((member) => member.user_id).filter(Boolean)),
        );

        const profileMap: Record<string, ProfileLite> = {};

        if (allProfileIds.length > 0) {
          const { data: profiles, error: profileError } = await supabase
            .from("profiles")
            .select("id, full_name, email, department, profile_pic_url")
            .in("id", allProfileIds);

          if (profileError) {
            logDev("LOAD MESSAGE PROFILES ERROR:", profileError);
          }

          ((profiles || []) as ProfileLite[]).forEach((profile) => {
            profileMap[profile.id] = profile;
          });
        }

        // 4. Workspace names (workspace chats) and post titles (collaboration chats).
        const workspaceIds = Array.from(
          new Set(
            safeConversations
              .map((conversation) => conversation.workspace_id)
              .filter(Boolean) as string[],
          ),
        );

        const workspaceMap: Record<string, WorkspaceLite> = {};

        if (workspaceIds.length > 0) {
          const { data: workspaces } = await supabase
            .from("workspaces")
            .select("id, title, workspace_type")
            .in("id", workspaceIds);

          ((workspaces || []) as WorkspaceLite[]).forEach((workspace) => {
            workspaceMap[workspace.id] = workspace;
          });
        }

        const contentIds = Array.from(
          new Set(
            safeConversations
              .map((conversation) => conversation.content_id)
              .filter(Boolean) as string[],
          ),
        );

        const contentMap: Record<string, ContentLite> = {};

        if (contentIds.length > 0) {
          const { data: contents } = await supabase
            .from("contents")
            .select("id, title")
            .in("id", contentIds);

          ((contents || []) as ContentLite[]).forEach((content) => {
            contentMap[content.id] = content;
          });
        }

        // 5. Unread count and last message of each chat (database function my_conversation_summaries).
        const { data: summaryRows, error: summaryError } = await supabase.rpc(
          "my_conversation_summaries",
        );

        if (summaryError) {
          logDev("LOAD CONVERSATION SUMMARIES ERROR:", summaryError);
        }

        const lastMessageMap: Record<string, MessageRow> = {};
        const unreadMap: Record<string, number> = {};

        ((summaryRows || []) as ConversationSummaryRow[]).forEach((row) => {
          unreadMap[row.conversation_id] = Number(row.unread_count) || 0;

          if (row.last_message_id) {
            lastMessageMap[row.conversation_id] = {
              id: row.last_message_id,
              conversation_id: row.conversation_id,
              sender_id: row.last_message_sender_id || "",
              body: row.last_message_body,
              read_at: row.last_message_read_at,
              is_deleted: false,
              created_at: row.last_message_created_at,
            };
          }
        });

        // 6. Build the list items. Title: the other person (direct), the workspace or the post.
        const normalized: ConversationView[] = safeConversations.map(
          (conversation) => {
            const members = allMembers
              .filter((member) => member.conversation_id === conversation.id)
              .map((member) => ({
                ...member,
                profile: profileMap[member.user_id] || null,
              }));

            const otherMember = members.find(
              (member) => member.user_id !== currentUserId,
            );

            const workspace = conversation.workspace_id
              ? workspaceMap[conversation.workspace_id] || null
              : null;

            const content = conversation.content_id
              ? contentMap[conversation.content_id] || null
              : null;

            let displayTitle = conversation.title || "Conversation";

            if (conversation.conversation_type === "direct") {
              displayTitle = getDisplayName(otherMember?.profile);
            }

            if (conversation.conversation_type === "workspace_group") {
              displayTitle =
                workspace?.title || conversation.title || "Workspace group";
            }

            if (conversation.conversation_type === "collaboration") {
              displayTitle =
                content?.title ||
                conversation.title ||
                "Research collaboration";
            }

            return {
              ...conversation,
              display_title: displayTitle,
              members,
              workspace,
              content,
              last_message: lastMessageMap[conversation.id] || null,
              unread_count: unreadMap[conversation.id] || 0,
              muted: Boolean(
                myMemberships.find(
                  (membership) => membership.conversation_id === conversation.id,
                )?.muted,
              ),
            };
          },
        );

        if (!isMountedRef.current) return;

        setConversations(normalized);

        // 7. Which chat to open: the one in the address (?conversation=), the open one, or the tab's first.
        const requested = requestedConversationIdRef.current
          ? normalized.find(
              (conversation) =>
                conversation.id === requestedConversationIdRef.current,
            )
          : undefined;

        if (requested) {
          requestedConversationIdRef.current = "";
          activeDivisionRef.current = requested.conversation_type;
          setActiveDivision(requested.conversation_type);
          const position = normalized
            .filter(
              (conversation) =>
                conversation.conversation_type === requested.conversation_type,
            )
            .findIndex((conversation) => conversation.id === requested.id);
          setConversationListLimit(
            Math.max(
              CONVERSATION_PAGE_SIZE,
              Math.ceil((position + 1) / CONVERSATION_PAGE_SIZE) *
                CONVERSATION_PAGE_SIZE,
            ),
          );
          openConversation(requested.id);
          return;
        }

        const currentSelectedId = selectedConversationIdRef.current;
        const currentDivision = activeDivisionRef.current;

        const currentSelectedStillExists =
          currentSelectedId &&
          normalized.some(
            (conversation) => conversation.id === currentSelectedId,
          );

        if (keepSelected && currentSelectedStillExists) {
          return;
        }

        const next =
          normalized.find(
            (conversation) =>
              conversation.conversation_type === currentDivision,
          ) || null;

        openConversation(next?.id || "");
      } finally {
        loadConversationsInFlightRef.current = false;
      }
    },
    [openConversation],
  );

  // Keeps the newest loadConversations in a ref (for the retry timer).
  useEffect(() => {
    loadConversationsRef.current = loadConversations;
  }, [loadConversations]);

  /**
   * Loads the open chat's messages. conversationId = the open chat, currentUserId = me,
   * keepMessagesOnError = keep the old list if loading fails (Load older / reloads).
   */
  const loadMessages = useCallback(
    async (
      conversationId: string,
      currentUserId: string,
      keepMessagesOnError = false,
    ) => {
      if (!conversationId || !currentUserId) {
        if (isMountedRef.current) {
          setMessages([]);
          setPinnedMessages([]);
        }
        return;
      }

      const requestId = ++messagesRequestCounterRef.current;

      const limit =
        messagesConversationIdRef.current === conversationId
          ? messageLimitRef.current
          : MESSAGE_PAGE_SIZE;

      // Newest messages (one extra to know if older ones exist), pinned messages and the ones I deleted for me.
      const fetchMessages = (fields: string) =>
        Promise.all([
          supabase
            .from("messages")
            .select(fields)
            .eq("conversation_id", conversationId)
            .eq("is_deleted", false)
            .order("created_at", { ascending: false })
            .limit(limit + 1),
          supabase
            .from("messages")
            .select(fields)
            .eq("conversation_id", conversationId)
            .eq("is_deleted", false)
            .not("pinned_at", "is", null)
            .order("pinned_at", { ascending: false })
            .limit(MAX_PINNED),
          supabase.from("message_hidden").select("message_id").eq("conversation_id", conversationId),
        ]);

      // A database without the edited_at column (error 42703) is asked again without it.
      let [page, pinnedPage, hiddenPage] = await fetchMessages(MESSAGE_FIELDS);
      if (page.error?.code === "42703") {
        [page, pinnedPage, hiddenPage] = await fetchMessages(MESSAGE_FIELDS_WITHOUT_EDITS);
      }
      const { data, error } = page;
      // Leave out messages I deleted for me; add signed links for files and voice messages.
      const hidden = new Set(
        hiddenPage.error ? [] : ((hiddenPage.data || []) as { message_id: string }[]).map((row) => row.message_id),
      );
      const visible = (row: MessageRow) => !hidden.has(row.id);
      const pinnedRows = pinnedPage.error
        ? []
        : ((pinnedPage.data || []) as unknown as MessageRow[]).filter(visible).reverse();

      const rows = (data || []) as unknown as MessageRow[];
      const safeMessages = error ? [] : await withAttachmentUrls(rows.slice(0, limit).filter(visible).reverse());

      // Show the answer only if this chat is still open and no newer answer was shown.
      const isCurrent =
        isMountedRef.current &&
        requestId > (shownMessagesRequestRef.current[conversationId] || 0) &&
        selectedConversationIdRef.current === conversationId;

      if (error) {
        logDev("LOAD MESSAGES ERROR:", error);

        if (!isSupabaseLockError(error)) {
          notify(friendlyError(error, "Could not load the messages."), "error");
        }

        if (isCurrent && !keepMessagesOnError) {
          setMessages([]);
          setPinnedMessages([]);
        }
        return;
      }

      if (isCurrent) {
        shownMessagesRequestRef.current[conversationId] = requestId;
        if (messagesConversationIdRef.current !== conversationId) {
          messagesConversationIdRef.current = conversationId;
          messageLimitRef.current = limit;
        }
        setMessages(safeMessages);
        setPinnedMessages(pinnedRows);
        setHasOlderMessages(rows.length > limit);
      }

      // Mark the chat as read.
      await markConversationRead(conversationId, currentUserId);
    },
    [markConversationRead, withAttachmentUrls],
  );

  /** Runs on "Load older messages": loads 30 more and keeps the scroll position. */
  const handleLoadOlderMessages = async () => {
    const conversationId = selectedConversationIdRef.current;
    if (!conversationId || !userId || loadingOlderMessagesRef.current) return;
    if (messagesConversationIdRef.current !== conversationId) return;

    loadingOlderMessagesRef.current = true;
    setLoadingOlderMessages(true);
    messageLimitRef.current += MESSAGE_PAGE_SIZE;

    try {
      await loadMessages(conversationId, userId, true);
    } finally {
      loadingOlderMessagesRef.current = false;
      if (isMountedRef.current) setLoadingOlderMessages(false);
    }
  };

  // On open: checks sign-in (else /auth/login), loads my profile (my name for the typing signal),
  // the people I can message, then my chats.
  useEffect(() => {
  const load = async () => {
  try {
    const authUser = await getCurrentUserSafe();

    if (!authUser) {
      router.push("/auth/login");
      return;
    }

    if (!isMountedRef.current) return;

    const activeUserId = authUser.id;
    setUserId(activeUserId);

    const { data: profileData } = await supabase
      .from("profiles")
      .select("id, full_name, email, department, profile_pic_url")
      .eq("id", activeUserId)
      .maybeSingle();

    if (isMountedRef.current) {
      setMyProfile((profileData as ProfileLite) || null);
    }

    await loadConnectedProfiles(activeUserId);
    await loadConversations(activeUserId, false);
  } catch (error) {
    if (isAuthLockError(error)) {
      logDev("MESSAGES AUTH LOCK ERROR:", error);
      return;
    }

    logDev("MESSAGES LOAD ERROR:", error);
  } finally {
    if (isMountedRef.current) {
      setLoading(false);
    }
  }
};

    load();
  }, [router, loadConnectedProfiles, loadConversations]);

  // When another chat is opened: load its messages.
  useEffect(() => {
    if (!selectedConversationId || !userId) return;

    loadMessages(selectedConversationId, userId);
  }, [selectedConversationId, userId, loadMessages]);

  // Keeps the open chat's id in a ref (used by the live updates).
  useEffect(() => {
    selectedConversationIdRef.current = selectedConversationId;
  }, [selectedConversationId]);

  // Keeps the current tab in a ref (used by loadConversations).
  useEffect(() => {
    activeDivisionRef.current = activeDivision;
  }, [activeDivision]);

  // Live updates (Supabase Realtime, channel messages-db-<my id>): a change in messages,
  // conversations or conversation_members reloads the open chat and, 300 ms later, the chat list.
  // Coming back to the browser tab reloads them too.
  useEffect(() => {
    if (!userId) return;

    const refreshMessages = async (conversationId: string) => {
      if (!conversationId) return;
      await loadMessages(conversationId, userId);
    };

    const refreshConversations = () => {
      if (loadConversationsDebounceRef.current) {
        clearTimeout(loadConversationsDebounceRef.current);
      }
      loadConversationsDebounceRef.current = setTimeout(async () => {
        loadConversationsDebounceRef.current = null;
        if (isMountedRef.current) {
          await loadConversations(userId, true);
        }
      }, 300);
    };

    const channel = supabase
      .channel(`messages-db-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
        },
        async (payload) => {
          const changedRow = (payload.new || payload.old) as { conversation_id?: string } | null;
          const currentConversationId = selectedConversationIdRef.current;

          if (
            changedRow?.conversation_id &&
            changedRow.conversation_id === currentConversationId
          ) {
            await refreshMessages(currentConversationId);
          }

          await refreshConversations();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversations",
        },
        async () => {
          await refreshConversations();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_members",
        },
        async () => {
          await refreshConversations();
        },
      )
      .subscribe();

    const focusHandler = () => {
      const currentConversationId = selectedConversationIdRef.current;

      refreshConversations();

      if (currentConversationId) {
        refreshMessages(currentConversationId);
      }
    };

    window.addEventListener("focus", focusHandler);

    return () => {
      window.removeEventListener("focus", focusHandler);
      supabase.removeChannel(channel);
    };
  }, [userId, loadMessages, loadConversations]);

  // Typing signal of the open chat (Realtime broadcast channel typing-<chat id>, event "typing"):
  // shows "<name> is typing" for 2.2 seconds after each signal from someone else.
  useEffect(() => {
    if (!selectedConversationId || !userId) return;

    if (typingChannelRef.current) {
      supabase.removeChannel(typingChannelRef.current);
    }

    const channel = supabase
      .channel(`typing-${selectedConversationId}`)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!payload || payload.user_id === userId) return;
        if (payload.conversation_id !== selectedConversationId) return;

        const typingUser: TypingUser = {
          user_id: payload.user_id,
          name: payload.name || "Someone",
        };

        setTypingUsers((prev) => {
          const withoutSame = prev.filter(
            (item) => item.user_id !== typingUser.user_id,
          );

          return [...withoutSame, typingUser];
        });

        if (typingTimeoutsRef.current[typingUser.user_id]) {
          clearTimeout(typingTimeoutsRef.current[typingUser.user_id]);
        }

        typingTimeoutsRef.current[typingUser.user_id] = setTimeout(() => {
          setTypingUsers((prev) =>
            prev.filter((item) => item.user_id !== typingUser.user_id),
          );
        }, 2200);
      })
      .subscribe();

    typingChannelRef.current = channel;

    return () => {
      Object.values(typingTimeoutsRef.current).forEach((timeout) =>
        clearTimeout(timeout),
      );
      typingTimeoutsRef.current = {};
      supabase.removeChannel(channel);
    };
  }, [selectedConversationId, userId]);

  /** Tells the others in the chat that I am typing (at most once every 0.9 seconds). */
  const sendTypingSignal = () => {
    if (!typingChannelRef.current || !selectedConversationId || !userId) return;

    const now = Date.now();

    if (now - lastTypingSentRef.current < 900) return;

    lastTypingSentRef.current = now;

    typingChannelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: {
        conversation_id: selectedConversationId,
        user_id: userId,
        name: getDisplayName(myProfile),
      },
    });
  };

  /** Runs on every key in the message box: keeps the text and sends the typing signal. */
  const handleChangeMessageText = (value: string) => {
    setMessageText(value);
    sendTypingSignal();
  };

  /** Runs when a chat in the list is clicked. conversationId = that chat. */
  const handleSelectConversation = async (conversationId: string) => {
    openConversation(conversationId);
  };

  /**
   * Runs when a file is chosen with the + button. Checks it (lib/uploadRules: not empty, max 25 MB),
   * drops a recording and keeps the file (with a preview for photos).
   */
  const handlePickAttachment = (file: File | null) => {
    if (!file) return;

    const problem = chatUploadProblem(file);
    if (problem) {
      notify(problem, "error");
      return;
    }

    cancelVoice();
    discardVoice();

    const isImage = IMAGE_TYPES.includes(file.type);
    replacePendingFile({
      file,
      kind: isImage ? "image" : "file",
      previewUrl: isImage ? URL.createObjectURL(file) : "",
    });
  };

  const startVoice = voice.start;
  /** Runs on the microphone button: starts recording (useVoiceRecorder) and drops a chosen file. */
  const handleStartVoice = async () => {
    if (await startVoice()) replacePendingFile(null);
  };

  /**
   * Runs on "Mute chat" / "Unmute chat" in the ... menu. Saves muted in conversation_members; a muted
   * chat's messages do not count in the unread badge. conversationId = the open chat.
   */
  const handleToggleMute = async (conversationId: string) => {
    const conversation = conversations.find((item) => item.id === conversationId);
    if (!conversation || !userId) return;

    const nextMuted = !conversation.muted;
    const setMuted = (muted: boolean) =>
      setConversations((current) =>
        current.map((item) => (item.id === conversationId ? { ...item, muted } : item)),
      );

    setMuted(nextMuted);

    const { error } = await supabase
      .from("conversation_members")
      .update({ muted: nextMuted })
      .eq("conversation_id", conversationId)
      .eq("user_id", userId);

    if (error) {
      logDev("MUTE CONVERSATION ERROR:", error);
      setMuted(!nextMuted);
      notify(friendlyError(error, "Could not change the chat's notifications."), "error");
      return;
    }

    notify(
      nextMuted
        ? "Chat muted. Its new messages no longer count in your unread badge."
        : "Chat unmuted.",
      "success",
    );
    window.dispatchEvent(new Event("academicorbit:refresh-nav-counts"));
  };

  /** Reloads the messages after an edit / pin / delete, if that chat is still open. */
  const reloadOpenChat = async (conversationId: string) => {
    if (!userId || selectedConversationIdRef.current !== conversationId) return;
    await loadMessages(conversationId, userId, true);
  };

  /**
   * Runs on Save in the edit box. message = the edited one, text = the new text. Database function
   * edit_message (own message, first 5 minutes). Returns true when the edit box can close.
   */
  const handleEditMessage = async (message: MessageRow, text: string) => {
    const body = text.trim();
    if (!body) return false;
    if (!canEditMessage(message, userId)) {
      notify("A message can only be edited in the first 5 minutes.", "info");
      return true;
    }

    const { error } = await supabase.rpc("edit_message", { p_message_id: message.id, p_body: body });

    if (error) {
      logDev("EDIT MESSAGE ERROR:", error);
      notify(friendlyError(error, "Could not edit the message."), "error");
      return !isUnclearFailure(error);
    }

    const edit = (row: MessageRow) =>
      row.id === message.id ? { ...row, body, edited_at: new Date().toISOString() } : row;
    setMessages((rows) => rows.map(edit));
    setPinnedMessages((rows) => rows.map(edit));
    await reloadOpenChat(message.conversation_id);
    return true;
  };

  /**
   * Runs on "Delete for me" / "Delete for everyone" in the message menu (after a confirm box).
   * forEveryone: delete_message_for_everyone (own message; its file is removed from storage too),
   * else hide_message_for_me (only I stop seeing it).
   */
  const handleDeleteMessage = async (message: MessageRow, forEveryone: boolean) => {
    const confirmed = await confirmAction(
      forEveryone
        ? {
            title: "Delete for everyone?",
            message: "This message will be removed for everyone in this chat. This cannot be undone.",
            confirmLabel: "Delete for everyone",
            tone: "danger",
          }
        : {
            title: "Delete for you?",
            message: "This message will be removed from this chat for you only. The others in the chat will still see it.",
            confirmLabel: "Delete for me",
            tone: "danger",
          },
    );
    if (!confirmed) return;

    const { data, error } = forEveryone
      ? await supabase.rpc("delete_message_for_everyone", { p_message_id: message.id })
      : await supabase.rpc("hide_message_for_me", { p_message_id: message.id });

    if (error) {
      logDev("DELETE MESSAGE ERROR:", error);
      notify(friendlyError(error, "Could not delete the message."), "error");
      return;
    }

    setMessages((rows) => rows.filter((row) => row.id !== message.id));
    setPinnedMessages((rows) => rows.filter((row) => row.id !== message.id));
    notify(forEveryone ? "Message deleted for everyone." : "Message deleted for you.", "success");

    if (forEveryone && typeof data === "string" && data) {
      const { error: removeError } = await supabase.storage.from(CHAT_BUCKET).remove([data]);
      if (removeError) logDev("REMOVE CHAT FILE ERROR:", removeError);
    }

    await reloadOpenChat(message.conversation_id);
    if (userId) await loadConversationsRef.current(userId, true);
  };

  /** Runs on Pin / Unpin (message menu or the pinned bar): database function set_message_pinned. */
  const handleTogglePin = async (message: MessageRow) => {
    const pin = !message.pinned_at;
    const { error } = await supabase.rpc("set_message_pinned", { p_message_id: message.id, p_pinned: pin });

    if (error) {
      logDev("PIN MESSAGE ERROR:", error);
      notify(friendlyError(error, pin ? "Could not pin the message." : "Could not unpin the message."), "error");
      return;
    }

    const pinnedAt = pin ? new Date().toISOString() : null;
    setMessages((rows) => rows.map((row) => (row.id === message.id ? { ...row, pinned_at: pinnedAt } : row)));
    setPinnedMessages((rows) => {
      const others = rows.filter((row) => row.id !== message.id);
      return pin ? [...others, { ...message, pinned_at: pinnedAt }] : others;
    });
    await reloadOpenChat(message.conversation_id);
  };

  /**
   * Runs on Send or Enter. Sends the text, the chosen file or the voice message (or text with one of
   * them) to the open chat. The database moves the chat to the top of the list.
   */
  const handleSendMessage = async () => {
    const conversationId = selectedConversationId;

    // 1. Check: a chat is open, not already sending, no recording running, something to send.
    if (!conversationId || !userId) {
      notify("Select a conversation first.", "info");
      return;
    }

    if (sendingConversationIds.includes(conversationId)) return;

    if (voice.recording || voice.starting) {
      notify("Stop the recording first.", "info");
      return;
    }

    const text = messageText.trim();
    const fileToSend = pendingFile;
    const voiceToSend = voice.note;

    if (!text && !fileToSend && !voiceToSend) return;

    // 2. A text-only message shows at once (a temporary row) while it is being saved.
    const tempMessage: MessageRow | null =
      fileToSend || voiceToSend
        ? null
        : {
            id: `temp-${Date.now()}`,
            conversation_id: conversationId,
            sender_id: userId,
            body: text,
            read_at: null,
            is_deleted: false,
            created_at: new Date().toISOString(),
          };

    if (tempMessage) setMessages((prev) => [...prev, tempMessage]);
    setMessageText("");
    setSendingConversationIds((ids) => [...ids, conversationId]);

    let uploadedPath = "";
    let failure: unknown = null;

    try {
      let attachment: Record<string, string | number> = {};

      // 3. Upload the file or voice message to chat-attachments: <chat id>/<my id>/<time>-<name>.
      if (fileToSend || voiceToSend) {
        const stamp = Date.now();

        if (fileToSend) {
          const uploadBody = asUploadBody(fileToSend.file, { allowAudio: true });
          const path = `${conversationId}/${userId}/${stamp}-${safeFileName(fileToSend.file.name)}`;
          const { error: uploadError } = await supabase.storage
            .from(CHAT_BUCKET)
            .upload(path, uploadBody, { cacheControl: "3600", upsert: false });

          if (uploadError) throw uploadError;
          uploadedPath = path;

          attachment = {
            attachment_path: path,
            attachment_name: fileToSend.file.name.slice(0, 255) || "file",
            attachment_type: uploadBody.type || "application/octet-stream",
            attachment_size: fileToSend.file.size,
            attachment_kind: fileToSend.kind,
          };
        } else if (voiceToSend) {
          const path = `${conversationId}/${userId}/${stamp}-voice.${voiceExtension(voiceToSend.mimeType)}`;
          const { error: uploadError } = await supabase.storage
            .from(CHAT_BUCKET)
            .upload(path, voiceToSend.blob, {
              cacheControl: "3600",
              upsert: false,
              contentType: voiceToSend.mimeType,
            });

          if (uploadError) throw uploadError;
          uploadedPath = path;

          attachment = {
            attachment_path: path,
            attachment_name: "Voice message",
            attachment_type: voiceToSend.mimeType,
            attachment_size: voiceToSend.blob.size,
            attachment_kind: "voice",
            attachment_duration_seconds: voiceToSend.seconds,
          };
        }
      }

      // 4. Save the message row (text + file details) in messages.
      const { error } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: userId,
        body: text || null,
        message_text: text || null,
        is_deleted: false,
        ...attachment,
      });

      if (error) throw error;
    } catch (error) {
      failure = error;
    }

    // 5. No clear answer (e.g. timeout): check whether the message was saved anyway.
    let keepUpload = false;
    if (failure && uploadedPath && isUnclearFailure(failure)) {
      const { data: saved, error: checkError } = await supabase
        .from("messages")
        .select("id")
        .eq("attachment_path", uploadedPath)
        .limit(1);

      if (checkError) keepUpload = true;
      else if (saved && saved.length > 0) failure = null;
    }

    setSendingConversationIds((ids) => ids.filter((id) => id !== conversationId));

    // 6. Failed: show why, put the text back and delete the uploaded file.
    if (failure) {
      logDev("SEND MESSAGE ERROR:", failure);
      const message = (failure as { message?: string } | null)?.message || "";
      const code = String((failure as { code?: unknown } | null)?.code ?? "");
      notify(
        code === "42501" || message.includes("row-level security")
          ? "You can no longer send messages in this chat."
          : friendlyError(failure, "Could not send the message."),
        "error",
      );

      if (tempMessage) {
        setMessages((prev) => prev.filter((row) => row.id !== tempMessage.id));
      }
      if (selectedConversationIdRef.current === conversationId) {
        setMessageText((current) => (current.trim() ? current : text));
      }

      if (uploadedPath && !keepUpload) {
        await supabase.storage.from(CHAT_BUCKET).remove([uploadedPath]);
      }
      return;
    }

    // 7. Sent: clear the file / recording and reload the chat and the list.
    if (fileToSend && pendingFileRef.current === fileToSend) replacePendingFile(null);
    if (voiceToSend && voiceNoteRef.current === voiceToSend) discardVoice();

    await loadMessages(conversationId, userId);
    await loadConversations(userId, true);
  };

  /**
   * Runs on "Start" in the New Chat box. Opens the existing direct chat with the picked researcher,
   * or creates one with the database function start_direct_conversation.
   */
  const handleCreateDirectChat = async () => {
    if (!userId) return;

    if (!selectedDirectUserId) {
      notify("Select a connected researcher first.", "info");
      return;
    }

    const existing = conversations.find(
      (conversation) =>
        conversation.conversation_type === "direct" &&
        conversation.members.some(
          (member) => member.user_id === selectedDirectUserId,
        ),
    );

    if (existing) {
      activeDivisionRef.current = "direct";
      setActiveDivision("direct");
      openConversation(existing.id);
      setSelectedDirectUserId("");
      return;
    }

    setCreatingDirect(true);

    const { data: conversationId, error } = await supabase.rpc("start_direct_conversation", {
      p_other_user: selectedDirectUserId,
    });

    if (error || !conversationId) {
      logDev("START DIRECT CONVERSATION ERROR:", error);
      notify(friendlyError(error, "Could not create direct chat."), "error");
      setCreatingDirect(false);
      return;
    }

    setSelectedDirectUserId("");
    activeDivisionRef.current = "direct";
    setActiveDivision("direct");
    openConversation(String(conversationId));

    await loadConversations(userId, true);
    setCreatingDirect(false);
  };

  /** Runs on "Open Workspace" in a workspace chat's header: /workspace?workspaceId=<id>. */
  const handleOpenWorkspace = (workspaceId: string) => {
    router.push(`/workspace?workspaceId=${workspaceId}`);
  };

  /** Runs on "Open Post" in a collaboration chat's header: /feed?post=<id>. */
  const handleOpenPost = (contentId: string) => {
    router.push(`/feed?post=${contentId}`);
  };

  return (
    <MessagesUI
      loading={loading}
      userId={userId}
      activeDivision={activeDivision}
      setActiveDivision={handleSetActiveDivision}
      conversations={conversations}
      filteredConversations={filteredConversations}
      selectedConversationId={selectedConversationId}
      selectedConversation={selectedConversation}
      messages={messages}
      messageText={messageText}
      sending={sending}
      connectedProfiles={connectedProfiles}
      selectedDirectUserId={selectedDirectUserId}
      creatingDirect={creatingDirect}
      typingUsers={typingUsers}
      setSelectedDirectUserId={setSelectedDirectUserId}
      handleCreateDirectChat={handleCreateDirectChat}
      handleSelectConversation={handleSelectConversation}
      handleChangeMessageText={handleChangeMessageText}
      handleSendMessage={handleSendMessage}
      handleOpenWorkspace={handleOpenWorkspace}
      handleOpenPost={handleOpenPost}
      hasMoreConversations={hasMoreConversations}
      handleShowMoreConversations={handleShowMoreConversations}
      hasOlderMessages={hasOlderMessages}
      loadingOlderMessages={loadingOlderMessages}
      handleLoadOlderMessages={handleLoadOlderMessages}
      pendingFile={pendingFile}
      voiceRecording={voice.recording}
      voiceStarting={voice.starting}
      voiceSeconds={voice.seconds}
      voiceNote={voice.note}
      voiceLimitReached={voice.limitReached}
      handlePickAttachment={handlePickAttachment}
      handleRemoveAttachment={() => replacePendingFile(null)}
      handleStartVoice={handleStartVoice}
      handleStopVoice={voice.stop}
      handleCancelVoice={voice.cancel}
      handleDiscardVoice={discardVoice}
      handleAttachmentLinkFailed={refreshAttachmentUrl}
      handleToggleMute={handleToggleMute}
      handleOpenProfile={(profileId) => router.push(`/researchers/${profileId}`)}
      handleEditMessage={handleEditMessage}
      handleDeleteMessage={handleDeleteMessage}
      handleTogglePin={handleTogglePin}
      pinnedMessages={pinnedMessages}
    />
  );
}
