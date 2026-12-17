import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { parse } from "dotenv";

const root = process.cwd();
const bin = (name: string) => join(root, "node_modules", ".bin", name);
const envFiles = [".env", ".env.local", ".env.development", ".env.development.local", ".env.test", ".env.test.local"];
const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

async function testDatabase() {
  const configs = await Promise.all(envFiles.map(async (file): Promise<Record<string, string>> => {
    try {
      return parse(await readFile(file));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return {};
    }
  }));
  const value = process.env.DATABASE_URL_TEST ?? configs[5].DATABASE_URL_TEST ??
    configs[4].DATABASE_URL_TEST ?? configs[0].DATABASE_URL_TEST;
  if (!value) throw new Error("Set DATABASE_URL_TEST to a dedicated local PostgreSQL database (see .env.example).");

  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !loopback.has(url.hostname) ||
      !/^\/[a-z0-9_]+_test$/.test(url.pathname) || url.search || url.hash) {
    throw new Error("DATABASE_URL_TEST must be a loopback PostgreSQL URL with a database name ending in _test and no query parameters.");
  }

  for (const config of [process.env, ...configs]) {
    for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
      if (!config[key]) continue;
      const app = new URL(config[key]);
      if (loopback.has(app.hostname) && (app.port || "5432") === (url.port || "5432") &&
          decodeURIComponent(app.pathname) === url.pathname) {
        throw new Error(`DATABASE_URL_TEST points to the same database as ${key}.`);
      }
    }
  }
  return url;
}

function child(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const process = spawn(command, args, { cwd, env, stdio: ["ignore", "inherit", "inherit"] });
  const exited = new Promise<number>((resolve, reject) => {
    process.once("error", reject);
    process.once("exit", (code) => resolve(code ?? 1));
  });
  return { process, exited };
}

async function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  if (await child(command, args, cwd, env).exited !== 0) {
    throw new Error(`${args.join(" ")} failed.`);
  }
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const address = server.address();
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (!address || typeof address === "string") throw new Error("Could not reserve a test port.");
  return address.port;
}

async function waitForApp(origin: string, exited: Promise<number>) {
  await Promise.race([
    exited.then(() => { throw new Error("The E2E application exited during startup."); }),
    (async () => {
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline) {
        const response = await fetch(origin + "/login", { redirect: "manual", signal: AbortSignal.timeout(30_000) }).catch(() => null);
        if (response?.ok) return;
        if (response) throw new Error(`The E2E login page returned ${response.status}.`);
        await delay(300);
      }
      throw new Error("The E2E application did not start in 60 seconds.");
    })(),
  ]);
}

async function main() {
  const url = await testDatabase();
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const schema = `e2e_${randomBytes(8).toString("hex")}`;
  const isolated = new URL(url);
  isolated.searchParams.set("schema", schema);
  isolated.searchParams.set("options", `-c search_path=${schema}`);
  const sandbox = join(root, ".e2e");
  await mkdir(sandbox, { recursive: true });
  const app = await mkdtemp(join(sandbox, "run-"));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL_TEST: url.toString(),
    DATABASE_URL: isolated.toString(),
    DIRECT_URL: isolated.toString(),
    NODE_ENV: "test",
    NEXT_TELEMETRY_DISABLED: "1",
    AUTH_SECRET: randomBytes(32).toString("hex"),
    AUTH_URL: origin,
    NEXTAUTH_URL: origin,
    AUTH_TRUST_HOST: "true",
    APP_URL: origin,
    PDF_RENDER_ORIGIN: origin,
    PDF_CHROMIUM_PATH: process.env.E2E_CHROMIUM_PATH ?? "",
    UPLOAD_DIR: join(app, "uploads"),
    RESEND_API_KEY: "",
    MAIL_FROM: "",
    ADMIN_NAME: "E2E Administrator",
    ADMIN_USERNAME: "e2e-admin",
    ADMIN_EMAIL: "e2e-admin@example.test",
    ADMIN_INITIAL_PASSWORD: "FixtureAdmin9#Plum",
    DEV_USER_PASSWORD: "FixtureUser9#Plum",
    E2E_APP_DIR: app,
    E2E_BASE_URL: origin,
  };

  let server: ReturnType<typeof child> | undefined;
  let cleanupSchema: (() => Promise<void>) | undefined;
  try {
    await Promise.all(["src", "public", "prisma", "package.json", "next.config.ts", "tsconfig.json", "prisma7.config.ts"].map(
      (file) => cp(join(root, file), join(app, file), {
        recursive: true,
        filter: (source) => source !== join(root, "src", "generated"),
      }),
    ));
    await run(bin("prisma"), ["generate", "--config", "prisma7.config.ts"], app, env);
    const { PrismaClient } = await import(pathToFileURL(join(app, "src/generated/prisma/client.ts")).href);
    const control = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
    try {
      await control.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
      cleanupSchema = async () => {
        try {
          await control.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
        } finally {
          await control.$disconnect();
        }
      };
    } catch (error) {
      await control.$disconnect();
      throw error;
    }

    await run(bin("prisma"), ["migrate", "deploy", "--config", "prisma7.config.ts"], app, env);
    await run(bin("tsx"), ["prisma/seed.ts"], app, env);
    server = child(bin("next"), ["dev", "--hostname", "127.0.0.1", "--port", String(port)], app, {
      ...env, NODE_ENV: "development",
    });
    await waitForApp(origin, server.exited);

    const suites = (await readdir(join(root, "tests", "e2e"))).filter((name) => name.endsWith(".test.ts"));
    await run(bin("tsx"), ["--test", "--test-concurrency=1", ...suites.map((name) => join("tests", "e2e", name))], root, env);
  } finally {
    try {
      if (server) {
        server.process.kill();
        await server.exited;
      }
    } finally {
      try {
        await cleanupSchema?.();
      } finally {
        await rm(app, { recursive: true, force: true });
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
