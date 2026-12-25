/** With small servers of its own, on ports the system chooses. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { isPortTaken, startServers } from "./servers.js";

const cwd = fileURLToPath(new URL(".", import.meta.url));

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const { port } = server.address() as AddressInfo;
  const taken = await isPortTaken(port);
  await new Promise((resolve) => server.close(resolve));
  return { port, taken };
}
const web = (port: number) => ({
  name: "The web app",
  args: ["-e", `require("http").createServer((q, s) => s.end("ok")).listen(${port}, "localhost")`],
  cwd,
  url: `http://localhost:${port}/`,
});

it("sees a port that somebody listens on", async () => {
  const { port, taken } = await freePort();
  expect(taken).toBe(true);
  expect(await isPortTaken(port)).toBe(false);
});

it("starts both, waits until they answer, and ends both", async () => {
  const [a, b] = [(await freePort()).port, (await freePort()).port];
  const servers = startServers([web(a), web(b)], process.env);
  await servers.ready();
  expect([await isPortTaken(a), await isPortTaken(b)]).toEqual([true, true]);
  await servers.stop(false);
  expect([await isPortTaken(a), await isPortTaken(b)]).toEqual([false, false]);
}, 20_000);

it("ends a server that doesn't end by itself", async () => {
  const { port } = await freePort();
  const stubborn = web(port);
  stubborn.args[1] = `process.on("SIGTERM", () => {}); ${stubborn.args[1]}`;
  const servers = startServers([stubborn], process.env);
  await servers.ready();
  // Told by the terminal, on Windows; it doesn't listen anywhere.
  await servers.stop(true, 300);
  expect(await isPortTaken(port)).toBe(false);
}, 20_000);

it("says which server ended although nobody asked", async () => {
  const { port } = await freePort();
  const broken = { ...web(port), name: "The API", args: ["-e", "process.exit(3)"] };
  const servers = startServers([broken], process.env);
  await expect(servers.ready()).rejects.toThrow("The API ended by itself (exit code 3).");
  await servers.stop(false);
}, 20_000);
