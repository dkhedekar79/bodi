"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell, PageSkeleton } from "../app-shell";
import { Button, ButtonLink, ErrorState, Field, PageHeader, Segmented } from "../ui";
import type { Me } from "../app-client";
import { api, ApiError } from "../lib-client";
import { normalizeChallengeCode, type RankedChallenge } from "@/lib/challenges";
import { GroupBoard, GroupLine } from "./board";
import { PublicGroups } from "./manage";
import "./challenges.css";

type ChallengeData = { user: Me; groups: RankedChallenge[] };
type LoadState = { kind: "ready"; data: ChallengeData } | { kind: "loading" | "signedOut" | "failed" };
type Action = "create" | "join";

const endpoint = "/api/challenges";

function actionError(error: unknown, action: Action) {
  if (error instanceof ApiError) {
    if (error.status === 429) return "Too many tries. Wait a minute and try again.";
    if (error.status === 401) return "Your workspace has expired. Open Bodi setup and try again.";
    if (error.status < 500) return error.message;
  }
  return action === "create" ? "The group wasn’t created. Let’s try again." : "That didn’t go through. Let’s try again.";
}

export default function Challenges() {
  const params = useSearchParams();
  const invite = params.get("invite");
  const validInvite = normalizeChallengeCode(invite);
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [selected, setSelected] = useState<string>();
  const [manage, setManage] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const [notice, setNotice] = useState("");
  const [offline, setOffline] = useState(false);
  const request = useRef({ id: 0 });

  const load = useCallback(async () => {
    const current = ++request.current.id;
    try {
      const data = await api<ChallengeData>(endpoint);
      if (current !== request.current.id) return;
      setState({ kind: "ready", data });
      setOffline(false);
    } catch (error) {
      if (current !== request.current.id) return;
      if (error instanceof ApiError && error.status === 401) {
        setState({ kind: "signedOut" });
        return;
      }
      setState(previous => previous.kind === "ready" ? previous : { kind: "failed" });
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    const sequence = request.current;
    // The asynchronous response supplies the state for a newly opened page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const interval = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      sequence.id++;
    };
  }, [load]);

  const submit = (action: Action) => async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setNotice("");
    setPending(action);
    try {
      const { id } = await api<{ id: string }>(endpoint, {
        method: "POST",
        body: action === "create" ? { action, name: form.get("name") } : { action, code: form.get("code") },
      });
      setSelected(id);
      setManage(false);
      if (action === "join" && invite !== null) router.replace("/challenges", { scroll: false });
      await load();
      setNotice(action === "create" ? "Group created." : "You’re in the group.");
    } catch (error) {
      setNotice(actionError(error, action));
    } finally {
      setPending(null);
    }
  };

  const data = state.kind === "ready" ? state.data : null;
  const groups = data?.groups ?? [];
  const group = groups.find(candidate => candidate.id === selected) ?? groups[0];
  const showForms = !group || manage || invite !== null;
  const onboarding = validInvite ? `/onboarding?challenge=${validInvite}` : "/onboarding";

  return (
    <AppShell me={data?.user ?? null} active="challenges">
      <div className="page">
        <PageHeader title={group && invite === null ? group.name : validInvite ? "You’re invited" : "Groups"} actions={group && invite === null && (
            <Button aria-expanded={showForms} aria-controls="challenge-forms"
              onClick={() => { setManage(!manage); setNotice(""); }}>
              {manage ? "Close" : "Create or join"}
            </Button>
          )}>{group && invite === null ? <GroupLine group={group} /> : "Focus alongside other people. What you’re each working on stays private."}</PageHeader>

        {state.kind === "loading" && <PageSkeleton kind="list" label="Loading groups" />}
        {state.kind === "failed" && (
          <ErrorState title="Your groups didn’t load." onRetry={() => void load()}>Check your connection and let’s try again.</ErrorState>
        )}
        {state.kind === "signedOut" && (
          <section className="challenge-access sheet">
            <h2>{validInvite ? "You’re invited to a group" : "Start a Bodi workspace"}</h2>
            <p>{validInvite ? "Set up Bodi in this browser to join your friends." : "Set up Bodi in this browser to create or join a group."}</p>
            <ButtonLink variant="primary" href={onboarding}>{validInvite ? "Set up Bodi to join" : "Set up Bodi"}</ButtonLink>
          </section>
        )}

        {data && (
          <>
            {offline && <p className="challenge-message" role="status">You look offline. The leaderboard will catch up by itself.</p>}
            <p className="challenge-message" role="status">{notice}</p>
            <div id="challenge-forms" hidden={!showForms} className={invite === null ? "challenge-forms sheet" : "challenge-forms is-invite sheet"}>
              {invite === null && <form onSubmit={submit("create")}>
                <h2>Create a group</h2>
                <Field id="challenge-name" label="Group name">
                  <input id="challenge-name" name="name" placeholder="Launch week" maxLength={60} required />
                </Field>
                <Button type="submit" variant="primary" disabled={pending !== null} busy={pending === "create"}>{pending === "create" ? "Creating" : "Create group"}</Button>
              </form>}
              <form onSubmit={submit("join")}>
                <h2>{validInvite ? "Join your friends" : "Join a group"}</h2>
                <Field id="challenge-code" label="Invite code" error={invite !== null && !validInvite && "This link has an invalid code. Ask a friend for a fresh invite."}>
                  <input key={invite} id="challenge-code" name="code" defaultValue={validInvite ?? ""} placeholder="Enter a 12-character code"
                    maxLength={32} autoCapitalize="characters" autoComplete="off" spellCheck={false} required />
                </Field>
                <Button type="submit" variant={invite === null ? "secondary" : "primary"} disabled={pending !== null} busy={pending === "join"}>{pending === "join" ? "Joining" : "Join group"}</Button>
              </form>
              <p className="challenge-sharing">Members see your Bodi name, your Focus Score and its numbers (focus time, focus %, distractions, streak) and when you’re focusing. Task names and sites stay private.</p>
            </div>

            {showForms && invite === null && <PublicGroups onJoined={async (id) => { setSelected(id); setManage(false); await load(); setNotice("You’re in the group."); }} />}
            {groups.length > 1 && (
              <div className="challenge-picker"><Segmented label="Your groups" options={groups.map(item => ({ id: item.id, label: item.name }))} value={group.id} onChange={(id) => { setSelected(id); setNotice(""); }} /></div>
            )}
            {group && <GroupBoard key={group.id} group={group} viewerId={data.user.id} refresh={load} />}
          </>
        )}
      </div>
    </AppShell>
  );
}
