import { createFileRoute, redirect } from "@tanstack/react-router";
import { NAVIGATION } from "@/session";

/** The front door: everyone goes to the first page of their role. */
export const Route = createFileRoute("/_signed-in/")({
  beforeLoad: ({ context }) => {
    throw redirect({ to: NAVIGATION[context.person.role][0].to });
  },
});
