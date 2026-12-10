/**
 * The typed API client. Routes and response shapes come from the API's `AppType`,
 * so a changed endpoint is a type error here, not a runtime surprise.
 */
import type { AppType } from "@groundwork/api/app";
import { hc } from "hono/client";

export const api = hc<AppType>(import.meta.env.VITE_API_BASE_URL ?? "/api");
