/** The router and its data cache. Made by a function, so tests can start a fresh app. */
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { ApiError } from "./api";
import { ErrorPage, NotFoundPage } from "./components/error-page";
import { routeTree } from "./routeTree.gen";
import {
  firstPasswordSearch,
  isPasswordMissing,
  isSignedOut,
  loginSearch,
  personQuery,
} from "./session";

export function createApp(history?: RouterHistory) {
  /** Any request can find out that the session is over, or that a password must be chosen. */
  const onError = (error: unknown) => {
    const { pathname, href } = router.latestLocation;
    if (isPasswordMissing(error)) {
      queryClient.setQueryData(
        personQuery.queryKey,
        (person) => person && { ...person, mustChoosePassword: true },
      );
      if (pathname === "/first-password") return;
      void router.navigate({ to: "/first-password", search: firstPasswordSearch(href) });
      return;
    }
    if (!isSignedOut(error)) return;
    queryClient.setQueryData(personQuery.queryKey, null);
    if (pathname === "/login") return;
    void router.navigate({ to: "/login", search: loginSearch(href, true) });
  };
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      // Only "no answer" is worth another try; an error code stays the same.
      queries: {
        retry: (count, error) =>
          count < 2 && error instanceof ApiError && error.code === "unreachable",
      },
    },
  });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
    ...(history ? { history } : {}),
  });
  return { router, queryClient };
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createApp>["router"];
  }
}
