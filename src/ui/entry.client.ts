import * as BrowserRouter from "@effect/ui/html/BrowserRouter";
import * as HtmlHydrate from "@effect/ui/html/HtmlHydrate";
import type * as Renderer from "@effect/ui/Renderer";
import * as Router from "@effect/ui/Router";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { App } from "./App.ts";
import { AppRoute } from "./routes.ts";
import "./styles.css";

const container = document.getElementById("app");
const state = document.getElementById("state")?.textContent;
if (container === null || state === undefined || state === null) throw new Error("The server-rendered page is missing");

// The Worker wrote this with `HtmlServer.serializeState`, for this same app.
const serverState: Renderer.State = JSON.parse(state);

// The service worker makes the app installable and keeps the last-seen pages for offline use (`public/sw.js`).
// Without it the app still works, so a failed registration is ignored.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);

// Only platform Layers here: each page provides its own queries and commands.
Effect.gen(function* () {
  const root = yield* HtmlHydrate.hydrateEffect(App, Router.props(AppRoute), container, serverState);
  yield* root.adopted;
  return yield* Effect.never;
}).pipe(
  Effect.scoped,
  Effect.provide([BrowserRouter.layer({ routes: AppRoute }), FetchHttpClient.layer]),
  Effect.runFork,
);
