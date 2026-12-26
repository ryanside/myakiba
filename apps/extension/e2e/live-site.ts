import { mkdtemp, rm } from "node:fs/promises";
import { connect, createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCTION_EXTENSION_ORIGINS, PRODUCTION_WWW_ORIGIN } from "@myakiba/env/extension";
import { E2E_ORIGINS } from "./mock-mfc";

export const SITE = PRODUCTION_EXTENSION_ORIGINS.WXT_WEB_ORIGIN;
export const WWW = PRODUCTION_WWW_ORIGIN;

/** The live site's own address with the mock MFC, so the build has the released content scripts for myakiba. */
export const LIVE_SITE_ORIGINS = { ...E2E_ORIGINS, WXT_WEB_ORIGIN: SITE } as const;

const ADD_TAB = fileURLToPath(
  new URL("../../web/e2e/extension-bridge/add-tab.ts", import.meta.url),
);

async function certificate() {
  const directory = await mkdtemp(path.join(tmpdir(), "myakiba-e2e-cert-"));
  try {
    const [key, cert] = [path.join(directory, "key.pem"), path.join(directory, "cert.pem")];
    const names = [SITE, WWW].map((origin) => `DNS:${new URL(origin).hostname}`).join(",");
    const made = Bun.spawnSync([
      "openssl",
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-subj",
      "/CN=myakiba e2e",
      "-addext",
      `subjectAltName=${names}`,
      "-keyout",
      key,
      "-out",
      cert,
    ]);
    if (made.exitCode !== 0) throw new Error(`openssl failed\n${made.stderr.toString()}`);
    return { key: await Bun.file(key).text(), cert: await Bun.file(cert).text() };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function addPage(): Promise<string> {
  const built = await Bun.build({ entrypoints: [ADD_TAB], target: "browser" });
  const script = await built.outputs[0]?.text();
  if (script === undefined) throw new Error(`could not bundle ${ADD_TAB}`);
  return `<!doctype html><title>mock Add page</title><script type="module">${script.replaceAll("</script", "<\\/script")}</script>`;
}

/**
 * Serves both addresses of the live site on this machine. A browser reaches them through the proxy on `proxyPort`,
 * which refuses every other site, so a check never leaves the machine.
 */
export async function startLiveSite() {
  /** Every pick an Add tab saved, with the address of the tab. */
  const saves: { readonly origin: string; readonly mfcItemId: number }[] = [];
  const page = await addPage();
  const site = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    tls: await certificate(),
    async fetch(request) {
      const { host, pathname } = new URL(request.url);
      if (pathname.startsWith("/save/")) {
        const mfcItemId = Number(pathname.slice("/save/".length));
        saves.push({ origin: `https://${host}`, mfcItemId });
        // A real save takes a while, so another tab has time to try the same pick.
        await Bun.sleep(200);
        return new Response();
      }
      return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    },
  });
  const targets = new Set([SITE, WWW].map((origin) => `${new URL(origin).hostname}:443`));
  const proxy = createServer((client) => {
    client.on("error", () => client.destroy());
    client.once("data", (head) => {
      const target = /^CONNECT (\S+) /u.exec(head.toString("latin1"))?.[1] ?? "";
      if (!targets.has(target)) {
        client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      const upstream = connect(site.port ?? 0, "127.0.0.1", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        client.pipe(upstream).pipe(client);
      });
      upstream.on("error", () => client.destroy());
      client.on("close", () => upstream.destroy());
    });
  });
  await new Promise<void>((resolve) => {
    proxy.listen(0, "127.0.0.1", resolve);
  });
  return {
    saves,
    proxyPort: (proxy.address() as AddressInfo).port,
    stop: async () => {
      proxy.close();
      await site.stop(true);
    },
  };
}
