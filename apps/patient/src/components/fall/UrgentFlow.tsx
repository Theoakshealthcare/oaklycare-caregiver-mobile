import type React from "react";
import { useRef, useState } from "react";

import {
  ALERT_SENT_MESSAGE,
  classifyAlertError,
  classifyConsentError,
  parseConsent,
  type AlertFailure,
} from "@/src/domain/fallguard";
import { useAlertCarer, useRecordUrgentEvent } from "@/src/hooks/useFallguard";
import { fallguardService } from "@/src/services/fallguard.service";

import UrgentView, { type CarerAlertView } from "./UrgentView";

interface Props {
  message: string;
  emergencyNumber: string;
  contact?: { name: string; phone: string } | null;
  continueLabel: string;
  onContinue: () => void;
  /** The red-flag items answered yes (ids only). Empty for the "I need help now" button. */
  triggered: string[];
  /** The C5 answer, only so the server can decide a lone R1. */
  c5?: unknown;
}

const NOT_ALERTED = "We did not alert your carer. Call the emergency number, or someone you trust.";
const NO_CONSENT_TEXT = "We could not load the sharing choice. Call the emergency number, or someone you trust.";

const noticeFor = (failure: Exclude<AlertFailure, { kind: "consent" }>): string =>
  failure.kind === "signin" ? "Please sign in again to alert your carer. Call the emergency number if you need help now." : failure.message;

/**
 * The Urgent screen with its three jobs wired (handover section 6): it records what the person did (call, alert, dismiss) so the
 * server has the event even when the phone was offline, it offers "Alert my carer", and the call buttons never wait for either.
 * Alerting needs the sharing consent: the first press without it shows the server's own sharing text and asks; agreeing sends the
 * alert at once. The person is told their carer was alerted only after the server said so; any other answer is a different sentence
 * and the emergency call stays on screen. The server decides who is told (the carers on the current or next booking, nobody else).
 */
const UrgentFlow: React.FC<Props> = ({ message, emergencyNumber, contact, continueLabel, onContinue, triggered, c5 }) => {
  const record = useRecordUrgentEvent(triggered, c5);
  const alert = useAlertCarer();
  const [status, setStatus] = useState<CarerAlertView["status"]>("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<{ text: string; version: string; busy: boolean } | null>(null);
  const busy = useRef(false);

  const send = async () => {
    if (busy.current) return;
    busy.current = true;
    setStatus("sending");
    setNotice(null);
    try {
      await alert.mutateAsync();
      setStatus("sent");
      setNotice(ALERT_SENT_MESSAGE);
      void record("CARER_ALERTED");
    } catch (error) {
      setStatus("idle");
      const failure = classifyAlertError(error);
      if (failure.kind === "consent") await askForSharing();
      else setNotice(noticeFor(failure));
    } finally {
      busy.current = false;
    }
  };

  /** Fetch the CURRENT sharing text from the server (the text may have changed) and show it. */
  const askForSharing = async () => {
    try {
      const view = parseConsent(await fallguardService.consents());
      const item = view.items.find((i) => i.type === "SHARING");
      if (!item) throw new Error("no sharing text");
      setPrompt({ text: item.text, version: view.textVersion, busy: false });
    } catch {
      setNotice(NO_CONSENT_TEXT);
    }
  };

  const allow = async () => {
    if (!prompt) return;
    setPrompt({ ...prompt, busy: true });
    try {
      await fallguardService.recordConsents({
        decisions: [{ consent_type: "SHARING", granted: true }],
        text_version: prompt.version,
        given_by_role: "CLIENT",
        proxy_attested: false,
      });
    } catch (error) {
      const failure = classifyConsentError(error);
      setPrompt(null);
      if (failure.kind === "outdated") await askForSharing();
      else setNotice(failure.kind === "signin" ? NOT_ALERTED : failure.message);
      return;
    }
    setPrompt(null);
    await send();
  };

  const carer: CarerAlertView = {
    status,
    notice,
    prompt: prompt ? { text: prompt.text, busy: prompt.busy } : null,
    onAlert: () => void send(),
    onAllow: () => void allow(),
    onDecline: () => {
      setPrompt(null);
      setNotice(NOT_ALERTED);
    },
  };

  return (
    <UrgentView
      message={message}
      emergencyNumber={emergencyNumber}
      contact={contact}
      continueLabel={continueLabel}
      onCall={() => void record("CALL_TAPPED")}
      onContinue={() => {
        void record("DISMISSED");
        onContinue();
      }}
      carer={carer}
    />
  );
};

export default UrgentFlow;
