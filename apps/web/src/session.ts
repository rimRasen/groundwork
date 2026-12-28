/**
 * Who is signed in, and which pages each role has. Hiding a page here is for clarity only:
 * the API checks the role and row-level security checks the data.
 */
import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import type { InferResponseType } from "hono/client";
import { API_BASE_URL, ApiError, answer, api } from "./api";
import { followedFiles } from "./components/work/follow-file";

export type Person = InferResponseType<typeof api.me.$get>;
export type Role = Person["role"];

/** Each role's navigation, in order. The first page is the role's home. */
export const NAVIGATION = {
  junior: [
    { to: "/work", label: "nav.work" },
    { to: "/exercises", label: "nav.exercises" },
    { to: "/playbook", label: "nav.playbook" },
    { to: "/progress", label: "nav.progress" },
    { to: "/manager-view", label: "nav.managerView" },
    { to: "/reports", label: "nav.reports" },
  ],
  manager: [
    { to: "/team", label: "nav.team" },
    { to: "/playbook", label: "nav.playbook" },
    { to: "/reports", label: "nav.reports" },
  ],
  admin: [
    { to: "/people", label: "nav.people" },
    { to: "/playbook", label: "nav.playbook" },
    { to: "/disputes", label: "nav.disputes" },
    { to: "/missed", label: "nav.missed" },
    { to: "/sheet-words", label: "nav.sheetWords" },
  ],
} as const satisfies Record<Role, readonly { to: string; label: string }[]>;

export const isSignedOut = (error: unknown) =>
  error instanceof ApiError && error.code === "not_signed_in";

/** The password is still one an admin set (D-031). The API refuses everything until then. */
export const isPasswordMissing = (error: unknown) =>
  error instanceof ApiError && error.code === "password_change_required";

/** The signed-in person, or null. Asked again when a page opens after half a minute. */
export const personQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async (): Promise<Person | null> => {
    try {
      return await answer(api.me.$get());
    } catch (error) {
      if (isSignedOut(error)) return null;
      throw error;
    }
  },
  staleTime: 30_000,
  gcTime: Number.POSITIVE_INFINITY,
});

/** For `beforeLoad`: sends everyone else to their own home page. */
export function onlyFor(person: Person, ...roles: Role[]) {
  if (!roles.includes(person.role)) throw redirect({ to: "/" });
}

export type LoginSearch = {
  /** Where to go after signing in. */
  redirect?: string | undefined;
  /** The person was signed in, and the session is over. */
  ended?: true | undefined;
};

/** Only addresses inside this app, so a link to the login page can't lead to another site. */
export const isOwnPath = (path: unknown): path is string =>
  typeof path === "string" && /^\/(?![/\\])/.test(path);

/** The page to go to once the person chose their own password. */
export const firstPasswordSearch = (from: string) => (from === "/" ? {} : { redirect: from });

export function loginSearch(from: string, ended: boolean): LoginSearch {
  return { ...(from === "/" ? {} : { redirect: from }), ...(ended ? { ended } : {}) };
}

/** Better Auth's endpoints have no types in `AppType` and their own error format. */
const post = async (path: string, body: object) => {
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    // Only the status matters, but a browser keeps the request open until all is read.
    await res.text();
    return res;
  } catch {
    throw new ApiError("unreachable");
  }
};

export async function signIn(credentials: { email: string; password: string }) {
  const res = await post("/auth/sign-in/email", credentials);
  if (res.ok) return;
  // 400: Better Auth doesn't accept the text as an email address.
  if (res.status === 400 || res.status === 401) throw new ApiError("wrong_credentials");
  throw new ApiError(res.status === 429 ? "too_many_tries" : "unreachable");
}

export async function signOut() {
  const res = await post("/auth/sign-out", {});
  if (!res.ok) throw new ApiError("sign_out_failed");
  followedFiles.forgetAll();
}
