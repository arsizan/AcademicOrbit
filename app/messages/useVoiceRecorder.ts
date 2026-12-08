"use client";

// Messages: records a voice message with the microphone (MediaRecorder). Nothing leaves the browser
// until the message is sent (MessagesClient.handleSendMessage uploads it).

import { useCallback, useEffect, useRef, useState } from "react";

/** Longest voice message: 120 seconds (recording stops by itself). */
export const MAX_VOICE_SECONDS = 120;

/** Formats to record, best first: Chrome / Edge / Firefox record WebM or Ogg (Opus), Safari MP4. */
const VOICE_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
];

/** First format this browser can record. */
function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  return VOICE_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

/** A finished recording: the audio, its type, length and a local link to listen to it. */
export type VoiceNote = {
  blob: Blob;
  mimeType: string;
  seconds: number;
  url: string;
};

/**
 * Recording state and controls for the message box. onError shows a problem to the member
 * (MessagesClient.reportVoiceProblem). Returns recording, starting, seconds, note, limitReached and
 * start / stop / cancel / discard.
 */
export function useVoiceRecorder(onError: (message: string) => void) {
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [note, setNote] = useState<VoiceNote | null>(null);
  const [limitReached, setLimitReached] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const noteUrlRef = useRef("");
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const attemptRef = useRef(0);

  /** Sets or clears the finished recording (frees the old local link). */
  const replaceNote = useCallback((next: VoiceNote | null) => {
    if (noteUrlRef.current) URL.revokeObjectURL(noteUrlRef.current);
    noteUrlRef.current = next?.url || "";
    setNote(next);
  }, []);

  /** Stops the timer and the microphone. */
  const stopEverything = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  /**
   * Starts recording: asks for the microphone, starts MediaRecorder and a timer that stops at 120 s.
   * True once it is really recording. Called by MessagesClient.handleStartVoice.
   */
  const start = useCallback(async (): Promise<boolean> => {
    if (recorderRef.current || startingRef.current) return false;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError("Voice messages are not supported in this browser.");
      return false;
    }

    const attempt = ++attemptRef.current;
    startingRef.current = true;
    setStarting(true);

    const giveUp = (stream?: MediaStream) => {
      stream?.getTracks().forEach((track) => track.stop());
      startingRef.current = false;
      if (mountedRef.current) setStarting(false);
      return false;
    };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      if (attempt === attemptRef.current && mountedRef.current) {
        onError("Allow microphone access in your browser to record a voice message.");
      }
      return giveUp();
    }

    if (attempt !== attemptRef.current || !mountedRef.current) return giveUp(stream);

    const mimeType = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      onError("Voice messages are not supported in this browser.");
      return giveUp(stream);
    }

    chunksRef.current = [];
    cancelledRef.current = false;

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };

    recorder.onstop = () => {
      const elapsed = Math.round((Date.now() - startedAtRef.current) / 1000);
      stopEverything();
      recorderRef.current = null;
      const chunks = chunksRef.current;
      chunksRef.current = [];

      if (!mountedRef.current) return;
      setRecording(false);
      if (cancelledRef.current || chunks.length === 0) return;

      const type = (recorder.mimeType || mimeType || "audio/webm").split(";")[0].trim();
      const blob = new Blob(chunks, { type });

      replaceNote({
        blob,
        mimeType: type,
        seconds: Math.min(Math.max(elapsed, 1), MAX_VOICE_SECONDS),
        url: URL.createObjectURL(blob),
      });
    };

    try {
      recorder.start();
    } catch {
      onError("The recording could not start. Try again.");
      return giveUp(stream);
    }

    replaceNote(null);
    streamRef.current = stream;
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    startingRef.current = false;
    setStarting(false);
    setLimitReached(false);
    setSeconds(0);
    setRecording(true);

    timerRef.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setSeconds(Math.min(elapsed, MAX_VOICE_SECONDS));
      if (elapsed >= MAX_VOICE_SECONDS && recorderRef.current?.state === "recording") {
        setLimitReached(true);
        recorderRef.current.stop();
      }
    }, 250);

    return true;
  }, [onError, replaceNote, stopEverything]);

  /** Stop button: stops and keeps the recording for sending. */
  const stop = useCallback(() => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  /** Cancel button: stops and throws the recording away (also a start that is still waiting). */
  const cancel = useCallback(() => {
    attemptRef.current += 1;
    cancelledRef.current = true;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    else stopEverything();
  }, [stopEverything]);

  /** Forgets a finished recording (after sending, or when removed). */
  const discard = useCallback(() => replaceNote(null), [replaceNote]);

  // Leaving the page stops the microphone.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptRef.current += 1;
      cancelledRef.current = true;
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      stopEverything();
      if (noteUrlRef.current) URL.revokeObjectURL(noteUrlRef.current);
      noteUrlRef.current = "";
    };
  }, [stopEverything]);

  return { recording, starting, seconds, note, limitReached, start, stop, cancel, discard };
}
