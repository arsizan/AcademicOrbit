"use client";

// Workspace page (/workspace?workspaceId=...&tab=runbook): data and actions. Loads my workspaces and,
// for the open one, its tasks, files, milestones, meetings, recordings, updates and team. Creates
// workspaces, adds / removes members, adds tasks, milestones, files, meetings (Jitsi) and updates.
// Drawn by ./UI.tsx (WorkspaceUI).

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { asUploadBody, uploadProblem } from "@/lib/uploadRules";
import WorkspaceUI, {
  type Profile,
  type Workspace,
  type WorkspaceFile,
  type WorkspaceMeeting,
  type WorkspaceMember,
  type WorkspaceMilestone,
  type WorkspaceRecording,
  type WorkspaceTask,
  type WorkspaceUpdate,
  type WorkspaceType,
  type WorkspaceTab,
} from "./UI";
import { logDev } from "@/lib/log";
import { confirmAction, friendlyError, notify } from "@/lib/feedback";
import { newId } from "@/lib/ids";
import type { ResearchBrief } from "@/lib/runbook";

/**
 * Storage bucket of workspace files: private, members read them through signed links.
 * Path: <workspace id>/<my id>/<time>-<n>-<name>.
 */
const WORKSPACE_FILES_BUCKET = "workspace-files";
/** Old files (path workspace/...) are in the public content-files bucket and keep their saved link. */
const LEGACY_PUBLIC_PREFIX = "workspace/";
/** A signed file link works for 1 hour. */
const SIGNED_URL_SECONDS = 60 * 60;

/** Profile columns read for members and collaborators. */
const PROFILE_FIELDS = "id, email, full_name, department, profile_pic_url, skills, interests";

/** Adds signed links to the files (files come from a workspace_files query). */
async function withSignedUrls(files: WorkspaceFile[]) {
  const privatePaths = files
    .map((file) => file.storage_path)
    .filter((path) => path && !path.startsWith(LEGACY_PUBLIC_PREFIX));

  if (privatePaths.length === 0) return files;

  const { data, error } = await supabase.storage
    .from(WORKSPACE_FILES_BUCKET)
    .createSignedUrls(privatePaths, SIGNED_URL_SECONDS);

  if (error) {
    logDev("WORKSPACE FILE SIGNED URL ERROR:", error);
    return files;
  }

  const urlByPath = new Map<string, string>();
  for (const item of data || []) {
    if (item.path && item.signedUrl) urlByPath.set(item.path, item.signedUrl);
  }

  return files.map((file) =>
    urlByPath.has(file.storage_path)
      ? { ...file, file_url: urlByPath.get(file.storage_path) ?? null }
      : file,
  );
}

/** File extension (lower case). */
function getFileExt(fileName: string) {
  return fileName.split(".").pop()?.toLowerCase() || "bin";
}

/** File category for the list: image, paper (PDF), dataset (CSV / Excel), code or research_file. */
function getFileCategory(file: File) {
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  if (mime.startsWith("image/")) return "image";
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "paper";
  if (
    name.endsWith(".csv") ||
    name.endsWith(".xlsx") ||
    name.endsWith(".xls")
  ) {
    return "dataset";
  }

  if (
    name.endsWith(".py") ||
    name.endsWith(".js") ||
    name.endsWith(".ts") ||
    name.endsWith(".java") ||
    name.endsWith(".cpp") ||
    name.endsWith(".c")
  ) {
    return "code";
  }

  return "research_file";
}

/** A meeting room name nobody can guess (AcademicOrbit-<random id>). */
function randomRoomName() {
  return `AcademicOrbit-${newId().replace(/-/g, "")}`;
}

/** Holds the workspace state and handlers and passes them to WorkspaceUI. Rendered by app/workspace/page.tsx. */
export default function WorkspaceClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedWorkspaceIdRef = useRef(searchParams.get("workspaceId") || "");

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() =>
    searchParams.get("tab") === "runbook" ? "runbook" : "overview",
  );

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");

  const shownWorkspaceIdRef = useRef("");
  /** True while workspaceId is still the open workspace (late answers for another one are ignored). */
  const isShown = (workspaceId: string) => shownWorkspaceIdRef.current === workspaceId;

  const detailsLoadRef = useRef(0);
  const detailsChangeRef = useRef(0);
  /** Notes a change made on this page, so a slower full reload does not overwrite it. */
  const noteLocalChange = () => {
    detailsChangeRef.current += 1;
  };

  const [tasks, setTasks] = useState<WorkspaceTask[]>([]);
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [milestones, setMilestones] = useState<WorkspaceMilestone[]>([]);
  const [meetings, setMeetings] = useState<WorkspaceMeeting[]>([]);
  const [recordings, setRecordings] = useState<WorkspaceRecording[]>([]);
  const [updates, setUpdates] = useState<WorkspaceUpdate[]>([]);

  const [collaboratorOptions, setCollaboratorOptions] = useState<Profile[]>([]);
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState("");

  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [addingMember, setAddingMember] = useState(false);
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [savingUpdate, setSavingUpdate] = useState(false);

  const [workspaceType, setWorkspaceType] = useState<WorkspaceType>("personal");
  const [workspaceTitle, setWorkspaceTitle] = useState("");
  const [workspaceDescription, setWorkspaceDescription] = useState("");
  const [workspaceResearchArea, setWorkspaceResearchArea] = useState("");
  const [workspaceDueDate, setWorkspaceDueDate] = useState("");

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskAssignedTo, setTaskAssignedTo] = useState("");

  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneDescription, setMilestoneDescription] = useState("");
  const [milestoneDueDate, setMilestoneDueDate] = useState("");

  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingStart, setMeetingStart] = useState("");
  const [activeMeeting, setActiveMeeting] = useState<WorkspaceMeeting | null>(
    null,
  );

  const [updateText, setUpdateText] = useState("");

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  /** The open workspace (or null). */
  const selectedWorkspace = useMemo(
    () =>
      workspaces.find((workspace) => workspace.id === selectedWorkspaceId) ||
      null,
    [workspaces, selectedWorkspaceId],
  );

  /** Number of completed tasks. */
  const completedTasks = useMemo(
    () => tasks.filter((task) => task.status === "completed").length,
    [tasks],
  );

  /** Progress bar: completed tasks / all tasks, in %. */
  const progress = useMemo(() => {
    if (tasks.length === 0) return 0;
    return Math.round((completedTasks / tasks.length) * 100);
  }, [tasks.length, completedTasks]);

  /** How many tasks are To Do, In Progress, Review and Completed (Overview). */
  const statusCounts = useMemo(() => {
    return {
      todo: tasks.filter((task) => task.status === "todo").length,
      in_progress: tasks.filter((task) => task.status === "in_progress").length,
      review: tasks.filter((task) => task.status === "review").length,
      completed: tasks.filter((task) => task.status === "completed").length,
    };
  }, [tasks]);

  /**
   * Loads the team (workspace_members + profiles) and the people I can invite: my connections and
   * accepted research / profile requests who are not members yet. workspaceId = the open workspace.
   * Called after opening a workspace and after adding / removing a member.
   */
  const loadTeamAndCollaborators = async (workspaceId: string) => {
    let activeUserId = userId;

    if (!activeUserId) {
      try {
        const authUser = await getCurrentUserSafe();

        if (!authUser) {
          router.push("/auth/login");
          return;
        }

        activeUserId = authUser.id;
        setUserId(authUser.id);
      } catch (error) {
        if (isAuthLockError(error)) {
          logDev("WORKSPACE TEAM AUTH LOCK ERROR:", error);
          return;
        }

        logDev("WORKSPACE TEAM AUTH ERROR:", error);
        return;
      }
    }

    if (!activeUserId) return;

    // Members of this workspace, and my connections and accepted requests (possible collaborators).
    const [memberResult, connectionResult, researchResult, profileRequestResult] =
      await Promise.all([
        supabase
          .from("workspace_members")
          .select("id, workspace_id, user_id, role, created_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
        supabase
          .from("user_connections")
          .select("user_one_id, user_two_id")
          .or(`user_one_id.eq.${activeUserId},user_two_id.eq.${activeUserId}`),
        supabase
          .from("research_requests")
          .select("requester_id, receiver_id, status")
          .eq("status", "accepted")
          .or(`requester_id.eq.${activeUserId},receiver_id.eq.${activeUserId}`),
        supabase
          .from("profile_requests")
          .select("requester_id, receiver_id, status")
          .eq("status", "accepted")
          .or(`requester_id.eq.${activeUserId},receiver_id.eq.${activeUserId}`),
      ]);

    if (!isShown(workspaceId)) return;

    if (memberResult.error) {
      logDev("LOAD WORKSPACE MEMBERS ERROR:", memberResult.error);
      setMembers([]);
      return;
    }

    const safeMemberRows = (memberResult.data || []) as WorkspaceMember[];
    const memberIds = safeMemberRows.map((member) => member.user_id);
    const memberIdSet = new Set(memberIds);

    const candidateIds = new Set<string>();

    const addCandidatePair = (
      firstUserId: string | null | undefined,
      secondUserId: string | null | undefined,
    ) => {
      if (!firstUserId || !secondUserId) return;

      const otherUserId =
        firstUserId === activeUserId
          ? secondUserId
          : secondUserId === activeUserId
            ? firstUserId
            : null;

      if (!otherUserId) return;
      if (otherUserId === activeUserId) return;
      if (memberIdSet.has(otherUserId)) return;

      candidateIds.add(otherUserId);
    };

    ((connectionResult.data || []) as { user_one_id: string; user_two_id: string }[]).forEach((connection) => {
      addCandidatePair(connection.user_one_id, connection.user_two_id);
    });

    ((researchResult.data || []) as { requester_id: string; receiver_id: string }[]).forEach((request) => {
      addCandidatePair(request.requester_id, request.receiver_id);
    });

    ((profileRequestResult.data || []) as { requester_id: string; receiver_id: string }[]).forEach((request) => {
      addCandidatePair(request.requester_id, request.receiver_id);
    });

    const candidateIdList = Array.from(candidateIds);

    // Profiles of the members and the possible collaborators.
    const profileIds = Array.from(new Set([...memberIds, ...candidateIdList]));
    let profileMap: Record<string, Profile> = {};
    let profileError: unknown = null;

    if (profileIds.length > 0) {
      const { data: profileRows, error } = await supabase
        .from("profiles")
        .select(PROFILE_FIELDS)
        .in("id", profileIds);

      profileError = error;
      if (error) logDev("LOAD WORKSPACE PROFILES ERROR:", error);

      profileMap = ((profileRows || []) as Profile[]).reduce(
        (acc, profile) => {
          acc[profile.id] = profile;
          return acc;
        },
        {} as Record<string, Profile>,
      );
    }

    if (!isShown(workspaceId)) return;

    setMembers(
      safeMemberRows.map((member) => ({
        ...member,
        profile: profileMap[member.user_id] || null,
      })),
    );

    setCollaboratorOptions(
      profileError
        ? []
        : candidateIdList
            .map((id) => profileMap[id])
            .filter((profile): profile is Profile => Boolean(profile)),
    );
    setSelectedCollaboratorId("");
  };

  /** Reloads the file list (with signed links). Called after uploading. */
  const loadWorkspaceFiles = async (workspaceId: string) => {
    const { data, error } = await supabase
      .from("workspace_files")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });

    if (error) {
      logDev("LOAD FILES ERROR:", error);
      return;
    }

    const files = await withSignedUrls((data || []) as WorkspaceFile[]);
    if (isShown(workspaceId)) setWorkspaceFiles(files);
  };

  /** Reloads the recordings list. Called after a local recording is saved. */
  const loadWorkspaceRecordings = async (workspaceId: string) => {
    const { data, error } = await supabase
      .from("workspace_recordings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });

    if (error) {
      logDev("LOAD RECORDINGS ERROR:", error);
      return;
    }

    if (isShown(workspaceId)) setRecordings((data || []) as WorkspaceRecording[]);
  };

  /**
   * Loads everything of one workspace when it is opened. workspaceId comes from loadWorkspaces or
   * handleSelectWorkspace. Single changes later update only their own list.
   */
  const loadWorkspaceDetails = async (workspaceId: string): Promise<void> => {
    shownWorkspaceIdRef.current = workspaceId;
    const load = ++detailsLoadRef.current;
    const changesAtStart = detailsChangeRef.current;

    // Tasks, files, milestones, meetings, recordings and updates of the workspace, all at once.
    const [
      taskResult,
      fileResult,
      milestoneResult,
      meetingResult,
      recordingResult,
      updateResult,
    ] = await Promise.all([
      supabase
        .from("workspace_tasks")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),

      supabase
        .from("workspace_files")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),

      supabase
        .from("workspace_milestones")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),

      supabase
        .from("workspace_meetings")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),

      supabase
        .from("workspace_recordings")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),

      supabase
        .from("workspace_updates")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false }),
    ]);

    if (taskResult.error) logDev("LOAD TASKS ERROR:", taskResult.error);
    if (fileResult.error) logDev("LOAD FILES ERROR:", fileResult.error);
    if (milestoneResult.error)
      logDev("LOAD MILESTONES ERROR:", milestoneResult.error);
    if (meetingResult.error)
      logDev("LOAD MEETINGS ERROR:", meetingResult.error);
    if (recordingResult.error)
      logDev("LOAD RECORDINGS ERROR:", recordingResult.error);
    if (updateResult.error)
      logDev("LOAD UPDATES ERROR:", updateResult.error);

    const signedFiles = await withSignedUrls((fileResult.data || []) as WorkspaceFile[]);

    if (!isShown(workspaceId) || load !== detailsLoadRef.current) return;

    // Something changed on this page meanwhile: load again so the change is not lost.
    if (changesAtStart !== detailsChangeRef.current) {
      await loadWorkspaceDetails(workspaceId);
      return;
    }

    setTasks((taskResult.data || []) as WorkspaceTask[]);
    setWorkspaceFiles(signedFiles);
    setMilestones((milestoneResult.data || []) as WorkspaceMilestone[]);
    setMeetings((meetingResult.data || []) as WorkspaceMeeting[]);
    setRecordings((recordingResult.data || []) as WorkspaceRecording[]);
    setUpdates((updateResult.data || []) as WorkspaceUpdate[]);

    await loadTeamAndCollaborators(workspaceId);
  };

  /** Loads my workspaces and opens one: the one in the address (?workspaceId=), the open one, or the newest. */
  const loadWorkspaces = async () => {
    const { data, error } = await supabase
      .from("workspaces")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      logDev("LOAD WORKSPACES ERROR:", error);
      notify(friendlyError(error, "Could not load your workspaces."), "error");
      setWorkspaces([]);
      return;
    }

    const safeWorkspaces = (data || []) as Workspace[];
    setWorkspaces(safeWorkspaces);

    if (safeWorkspaces.length > 0) {
      const requested = requestedWorkspaceIdRef.current;
      requestedWorkspaceIdRef.current = "";

      const nextSelected =
        requested && safeWorkspaces.some((workspace) => workspace.id === requested)
          ? requested
          : selectedWorkspaceId &&
              safeWorkspaces.some((workspace) => workspace.id === selectedWorkspaceId)
            ? selectedWorkspaceId
            : safeWorkspaces[0].id;

      setSelectedWorkspaceId(nextSelected);
      await loadWorkspaceDetails(nextSelected);
    } else {
      shownWorkspaceIdRef.current = "";
      setSelectedWorkspaceId("");
      setTasks([]);
      setWorkspaceFiles([]);
      setMembers([]);
      setMilestones([]);
      setMeetings([]);
      setRecordings([]);
      setUpdates([]);
      setCollaboratorOptions([]);
      setSelectedCollaboratorId("");
    }
  };

  /** loadWorkspaces for the first load (useEffectEvent). */
  const loadWorkspacesOnMount = useEffectEvent(() => loadWorkspaces());

  // On open: checks sign-in (else /auth/login), then loads my workspaces.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const authUser = await getCurrentUserSafe();

        if (!authUser) {
          router.push("/auth/login");
          return;
        }

        if (cancelled) return;

        setUserId(authUser.id);

        await loadWorkspacesOnMount();
      } catch (error) {
        if (isAuthLockError(error)) {
          logDev("WORKSPACE AUTH LOCK ERROR:", error);
          return;
        }

        logDev("WORKSPACE LOAD ERROR:", error);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [router]);

  /**
   * The Runbook saved a research brief: show it at once (Overview and Runbook).
   * workspaceId / brief come from RunbookPanel.saveBrief.
   */
  const handleBriefSaved = (workspaceId: string, brief: ResearchBrief) => {
    setWorkspaces((current) =>
      current.map((workspace) => (workspace.id === workspaceId ? { ...workspace, ...brief } : workspace)),
    );
  };

  /** Runs when a workspace in the left list is clicked: opens it on the Overview tab. */
  const handleSelectWorkspace = async (workspaceId: string) => {
    setSelectedWorkspaceId(workspaceId);
    setActiveTab("overview");
    setActiveMeeting(null);
    await loadWorkspaceDetails(workspaceId);
  };

  /**
   * Runs on "Create Personal / Shared Workspace" in the new workspace form. The database function
   * create_workspace makes the workspace, my owner membership and (shared) its group chat together.
   */
  const handleCreateWorkspace = async () => {
    if (!userId) {
      notify("You must be logged in.", "error");
      return;
    }

    if (!workspaceTitle.trim()) {
      notify("Add a workspace title.", "info");
      return;
    }

    setCreatingWorkspace(true);

    try {
      const { data: newWorkspaceId, error } = await supabase.rpc("create_workspace", {
        p_title: workspaceTitle.trim(),
        p_description: workspaceDescription.trim() || null,
        p_research_area: workspaceResearchArea.trim() || null,
        p_due_date: workspaceDueDate || null,
        p_workspace_type: workspaceType,
      });

      if (error || !newWorkspaceId) {
        logDev("CREATE WORKSPACE ERROR:", error);
        notify(friendlyError(error, "Could not create workspace."), "error");
        return;
      }

      setWorkspaceTitle("");
      setWorkspaceDescription("");
      setWorkspaceResearchArea("");
      setWorkspaceDueDate("");
      setWorkspaceType("personal");

      requestedWorkspaceIdRef.current = String(newWorkspaceId);
      setActiveTab("overview");
      setActiveMeeting(null);
      await loadWorkspaces();
    } finally {
      setCreatingWorkspace(false);
    }
  };

  /**
   * Runs on "Convert to Shared" (owner, Members tab, after a confirm box): database function
   * make_workspace_shared. A group chat for the team is created (Messages > Workspaces).
   */
  const handleConvertToShared = async () => {
    if (!selectedWorkspace) return;

    const confirmed = await confirmAction({
      title: "Make this workspace shared?",
      message: "You can then add collaborators, and a group chat is created for the team.",
      confirmLabel: "Make shared",
    });

    if (!confirmed) return;

    const workspaceId = selectedWorkspace.id;

    const { error } = await supabase.rpc("make_workspace_shared", {
      p_workspace_id: workspaceId,
    });

    if (error) {
      logDev("CONVERT WORKSPACE ERROR:", error);
      notify(friendlyError(error, "Could not convert the workspace."), "error");
      return;
    }

    setWorkspaces((current) =>
      current.map((workspace) =>
        workspace.id === workspaceId
          ? { ...workspace, workspace_type: "shared", updated_at: new Date().toISOString() }
          : workspace,
      ),
    );
    notify("The workspace is shared now. Its group chat is in Messages.", "success");
  };

  /**
   * Runs on "Add Member" in the Members tab (shared workspace, after a confirm box). Adds the chosen
   * collaborator with the database function add_workspace_member (membership and group chat change together).
   */
  const handleAddWorkspaceMember = async () => {
    if (!selectedWorkspaceId || !selectedWorkspace) {
      notify("Select a workspace first.", "info");
      return;
    }

    if (selectedWorkspace.workspace_type !== "shared") {
      notify("Convert this personal workspace to shared first.", "info");
      return;
    }

    const memberIdToAdd = selectedCollaboratorId.trim();

    if (!memberIdToAdd) {
      notify("Please select a collaborator first.", "info");
      return;
    }

    const selectedProfile = collaboratorOptions.find(
      (profile) => profile.id === memberIdToAdd,
    );

    if (!selectedProfile) {
      notify("Selected collaborator was not found. Please select again.", "error");
      setSelectedCollaboratorId("");
      return;
    }

    const confirmAdd = await confirmAction({
      title: "Add collaborator?",
      message: `Add ${
        selectedProfile.full_name ||
        selectedProfile.email ||
        "this collaborator"
      } to this workspace?`,
      confirmLabel: "Add",
    });

    if (!confirmAdd) return;

    const workspaceId = selectedWorkspaceId;
    setAddingMember(true);

    try {
      const { error } = await supabase.rpc("add_workspace_member", {
        p_workspace_id: workspaceId,
        p_user_id: memberIdToAdd,
      });

      if (error) {
        logDev("ADD WORKSPACE MEMBER ERROR:", error);
        notify(friendlyError(error, "Could not add the member."), "error");
        return;
      }

      setSelectedCollaboratorId("");
      await loadTeamAndCollaborators(workspaceId);
    } finally {
      setAddingMember(false);
    }
  };

  /**
   * Runs on the remove button next to a member (owner only, never the owner). member comes from the
   * member list. Database function remove_workspace_member.
   */
  const handleRemoveWorkspaceMember = async (member: WorkspaceMember) => {
    if (!selectedWorkspaceId) return;

    if (member.role === "owner") {
      notify("Workspace owner cannot be removed.", "error");
      return;
    }

    const confirmRemove = await confirmAction({
      title: "Remove member?",
      message: `Remove ${
        member.profile?.full_name || member.profile?.email || "this member"
      } from this workspace?`,
      confirmLabel: "Remove",
      tone: "danger",
    });

    if (!confirmRemove) return;

    const workspaceId = selectedWorkspaceId;

    const { error } = await supabase.rpc("remove_workspace_member", {
      p_member_id: member.id,
    });

    if (error) {
      logDev("REMOVE WORKSPACE MEMBER ERROR:", error);
      notify(friendlyError(error, "Could not remove the member."), "error");
      return;
    }

    await loadTeamAndCollaborators(workspaceId);
  };

  /**
   * Runs on "Add Task": inserts a task (title, description, priority, due date, assignee) into
   * workspace_tasks with status To Do.
   */
  const handleAddTask = async () => {
    if (!selectedWorkspaceId) {
      notify("Create or select a workspace first.", "info");
      return;
    }

    if (!taskTitle.trim()) {
      notify("Add a task title.", "info");
      return;
    }

    const workspaceId = selectedWorkspaceId;
    setAddingTask(true);

    try {
      const { data, error } = await supabase
        .from("workspace_tasks")
        .insert({
          workspace_id: workspaceId,
          title: taskTitle.trim(),
          description: taskDescription.trim() || null,
          status: "todo",
          priority: taskPriority,
          due_date: taskDueDate || null,
          assigned_to: taskAssignedTo || null,
          created_by: userId,
        })
        .select("*")
        .single();

      if (error || !data) {
        logDev("ADD TASK ERROR:", error);
        notify(friendlyError(error, "Could not add the task."), "error");
        return;
      }

      setTaskTitle("");
      setTaskDescription("");
      setTaskPriority("medium");
      setTaskDueDate("");
      setTaskAssignedTo("");

      if (isShown(workspaceId)) {
        noteLocalChange();
        setTasks((current) => [data as WorkspaceTask, ...current]);
      }
    } finally {
      setAddingTask(false);
    }
  };

  /** Runs when a task's status is changed. taskId / nextStatus come from the task's status menu. */
  const handleUpdateTaskStatus = async (taskId: string, nextStatus: string) => {
    const { data, error } = await supabase
      .from("workspace_tasks")
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", taskId)
      .select("*")
      .single();

    if (error || !data) {
      logDev("UPDATE TASK ERROR:", error);
      notify(friendlyError(error, "Could not update the task."), "error");
      return;
    }

    noteLocalChange();
    setTasks((current) =>
      current.map((task) => (task.id === taskId ? (data as WorkspaceTask) : task)),
    );
  };

  /**
   * Runs on "Upload All Files" in the Files tab: uploads the chosen files to workspace-files and saves a
   * workspace_files row for each.
   */
  const handleUploadFiles = async () => {
    if (!selectedWorkspaceId) {
      notify("Select a workspace first.", "info");
      return;
    }

    if (selectedFiles.length === 0) {
      notify("Choose at least one file.", "info");
      return;
    }

    // 1. Check every file (lib/uploadRules: not empty, max 50 MB).
    const fileProblem = selectedFiles.map((file) => uploadProblem(file)).find(Boolean);
    if (fileProblem) {
      notify(fileProblem, "error");
      return;
    }

    const workspaceId = selectedWorkspaceId;
    setUploadingFile(true);

    try {
      // 2. Each file: upload to storage, then save its workspace_files row (the upload is removed if the row fails).
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const ext = getFileExt(file.name);
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${workspaceId}/${userId}/${Date.now()}-${i}-${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from(WORKSPACE_FILES_BUCKET)
          .upload(storagePath, asUploadBody(file), {
            cacheControl: "3600",
            upsert: false,
          });

        if (uploadError) {
          logDev("WORKSPACE FILE UPLOAD ERROR:", uploadError);
          notify(friendlyError(uploadError, "Could not upload the file."), "error");
          return;
        }

        const { error: insertError } = await supabase
          .from("workspace_files")
          .insert({
            workspace_id: workspaceId,
            uploaded_by: userId,
            file_url: null,
            storage_path: storagePath,
            original_name: file.name,
            mime_type: file.type || null,
            file_ext: ext,
            file_size: file.size,
            file_category: getFileCategory(file),
          });

        if (insertError) {
          logDev("WORKSPACE FILE INSERT ERROR:", insertError);
          notify(friendlyError(insertError, "Could not save the file."), "error");
          await supabase.storage.from(WORKSPACE_FILES_BUCKET).remove([storagePath]);
          return;
        }
      }

      setSelectedFiles([]);
    } finally {
      // 3. Reload the file list.
      noteLocalChange();
      await loadWorkspaceFiles(workspaceId);
      setUploadingFile(false);
    }
  };

  /** Runs on "Add Milestone": inserts a milestone (title, description, due date) with status Planned. */
  const handleAddMilestone = async () => {
    if (!selectedWorkspaceId) {
      notify("Select a workspace first.", "info");
      return;
    }

    if (!milestoneTitle.trim()) {
      notify("Add a milestone title.", "info");
      return;
    }

    const workspaceId = selectedWorkspaceId;
    setSavingMilestone(true);

    try {
      const { data, error } = await supabase
        .from("workspace_milestones")
        .insert({
          workspace_id: workspaceId,
          created_by: userId,
          title: milestoneTitle.trim(),
          description: milestoneDescription.trim() || null,
          due_date: milestoneDueDate || null,
          status: "planned",
        })
        .select("*")
        .single();

      if (error || !data) {
        logDev("ADD MILESTONE ERROR:", error);
        notify(friendlyError(error, "Could not add the milestone."), "error");
        return;
      }

      setMilestoneTitle("");
      setMilestoneDescription("");
      setMilestoneDueDate("");

      if (isShown(workspaceId)) {
        noteLocalChange();
        setMilestones((current) => [data as WorkspaceMilestone, ...current]);
      }
    } finally {
      setSavingMilestone(false);
    }
  };

  /** Runs when a milestone's status is changed. milestoneId / nextStatus come from its status menu. */
  const handleUpdateMilestoneStatus = async (
    milestoneId: string,
    nextStatus: string,
  ) => {
    const { data, error } = await supabase
      .from("workspace_milestones")
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", milestoneId)
      .select("*")
      .single();

    if (error || !data) {
      logDev("UPDATE MILESTONE ERROR:", error);
      notify(friendlyError(error, "Could not update the milestone."), "error");
      return;
    }

    noteLocalChange();
    setMilestones((current) =>
      current.map((milestone) =>
        milestone.id === milestoneId ? (data as WorkspaceMilestone) : milestone,
      ),
    );
  };

  /**
   * Runs on "Create Video Room": inserts a Jitsi meeting (meet.jit.si/<random room>) into
   * workspace_meetings and opens it in the Meetings tab.
   */
  const handleCreateMeeting = async () => {
    if (!selectedWorkspaceId) {
      notify("Select a workspace first.", "info");
      return;
    }

    if (!userId) {
      notify("You must be logged in.", "error");
      return;
    }

    if (!meetingTitle.trim()) {
      notify("Add a meeting title.", "info");
      return;
    }

    const workspaceId = selectedWorkspaceId;
    setSavingMeeting(true);

    try {
      const roomName = randomRoomName();

      const { data: createdMeeting, error } = await supabase
        .from("workspace_meetings")
        .insert({
          workspace_id: workspaceId,
          created_by: userId,
          title: meetingTitle.trim(),
          provider: "jitsi",
          room_name: roomName,
          meeting_url: `https://meet.jit.si/${roomName}`,
          starts_at: meetingStart ? new Date(meetingStart).toISOString() : null,
        })
        .select("*")
        .single();

      if (error || !createdMeeting) {
        logDev("CREATE MEETING ERROR:", error);
        notify(friendlyError(error, "Could not create the meeting."), "error");
        return;
      }

      setMeetingTitle("");
      setMeetingStart("");

      if (isShown(workspaceId)) {
        noteLocalChange();
        setMeetings((prev) => [createdMeeting as WorkspaceMeeting, ...prev]);
        setActiveMeeting(createdMeeting as WorkspaceMeeting);
        setActiveTab("meetings");
      }
    } catch (error) {
      logDev("CREATE MEETING UNKNOWN ERROR:", error);
      notify(friendlyError(error, "Could not create the meeting."), "error");
    } finally {
      setSavingMeeting(false);
    }
  };

  /** Runs on "Post Update": inserts a team update into workspace_updates. */
  const handleAddUpdate = async () => {
    if (!selectedWorkspaceId) {
      notify("Select a workspace first.", "info");
      return;
    }

    if (!updateText.trim()) {
      notify("Write an update first.", "info");
      return;
    }

    const workspaceId = selectedWorkspaceId;
    setSavingUpdate(true);

    try {
      const { data, error } = await supabase
        .from("workspace_updates")
        .insert({
          workspace_id: workspaceId,
          author_id: userId,
          update_type: "note",
          body: updateText.trim(),
        })
        .select("*")
        .single();

      if (error || !data) {
        logDev("ADD UPDATE ERROR:", error);
        notify(friendlyError(error, "Could not post the update."), "error");
        return;
      }

      setUpdateText("");

      if (isShown(workspaceId)) {
        noteLocalChange();
        setUpdates((current) => [data as WorkspaceUpdate, ...current]);
      }
    } finally {
      setSavingUpdate(false);
    }
  };

  return (
    <WorkspaceUI
      loading={loading}
      userId={userId}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      workspaces={workspaces}
      selectedWorkspaceId={selectedWorkspaceId}
      selectedWorkspace={selectedWorkspace}
      tasks={tasks}
      workspaceFiles={workspaceFiles}
      members={members}
      milestones={milestones}
      meetings={meetings}
      recordings={recordings}
      updates={updates}
      collaboratorOptions={collaboratorOptions}
      selectedCollaboratorId={selectedCollaboratorId}
      creatingWorkspace={creatingWorkspace}
      addingTask={addingTask}
      uploadingFile={uploadingFile}
      addingMember={addingMember}
      savingMilestone={savingMilestone}
      savingMeeting={savingMeeting}
      savingUpdate={savingUpdate}
      workspaceType={workspaceType}
      workspaceTitle={workspaceTitle}
      workspaceDescription={workspaceDescription}
      workspaceResearchArea={workspaceResearchArea}
      workspaceDueDate={workspaceDueDate}
      taskTitle={taskTitle}
      taskDescription={taskDescription}
      taskPriority={taskPriority}
      taskDueDate={taskDueDate}
      taskAssignedTo={taskAssignedTo}
      milestoneTitle={milestoneTitle}
      milestoneDescription={milestoneDescription}
      milestoneDueDate={milestoneDueDate}
      meetingTitle={meetingTitle}
      meetingStart={meetingStart}
      activeMeeting={activeMeeting}
      updateText={updateText}
      selectedFiles={selectedFiles}
      progress={progress}
      statusCounts={statusCounts}
      setWorkspaceType={setWorkspaceType}
      setWorkspaceTitle={setWorkspaceTitle}
      setWorkspaceDescription={setWorkspaceDescription}
      setWorkspaceResearchArea={setWorkspaceResearchArea}
      setWorkspaceDueDate={setWorkspaceDueDate}
      setTaskTitle={setTaskTitle}
      setTaskDescription={setTaskDescription}
      setTaskPriority={setTaskPriority}
      setTaskDueDate={setTaskDueDate}
      setTaskAssignedTo={setTaskAssignedTo}
      setMilestoneTitle={setMilestoneTitle}
      setMilestoneDescription={setMilestoneDescription}
      setMilestoneDueDate={setMilestoneDueDate}
      setMeetingTitle={setMeetingTitle}
      setMeetingStart={setMeetingStart}
      setActiveMeeting={setActiveMeeting}
      setUpdateText={setUpdateText}
      setSelectedFiles={setSelectedFiles}
      setSelectedCollaboratorId={setSelectedCollaboratorId}
      handleSelectWorkspace={handleSelectWorkspace}
      handleCreateWorkspace={handleCreateWorkspace}
      handleConvertToShared={handleConvertToShared}
      handleAddWorkspaceMember={handleAddWorkspaceMember}
      handleRemoveWorkspaceMember={handleRemoveWorkspaceMember}
      handleAddTask={handleAddTask}
      handleUpdateTaskStatus={handleUpdateTaskStatus}
      handleUploadFiles={handleUploadFiles}
      handleAddMilestone={handleAddMilestone}
      handleUpdateMilestoneStatus={handleUpdateMilestoneStatus}
      handleCreateMeeting={handleCreateMeeting}
      handleAddUpdate={handleAddUpdate}
      handleReloadCurrentWorkspace={() =>
        selectedWorkspaceId
          ? (noteLocalChange(), loadWorkspaceRecordings(selectedWorkspaceId))
          : null
      }
      handleBriefSaved={handleBriefSaved}
    />
  );
}
