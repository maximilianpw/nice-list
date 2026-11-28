import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import { CHRISTMAS_STACK_NAME } from "./infra/christmas-infrastructure-identifiers.ts";
import { christmasStackOptions } from "./infra/christmas-infrastructure-guard.ts";
import { ChristmasAssets, ChristmasDatabase, ChristmasPictures } from "./infra/christmas-resources.ts";
import ChristmasWorkerLive, { ChristmasWorker } from "./src/worker.ts";

/**
 * The app on one stage: its data, the assets-only Worker and the Access-protected app Worker. The guard in
 * `christmasStackOptions` refuses unknown stages and other Cloudflare accounts before any state is read.
 */
export default Alchemy.Stack(
  CHRISTMAS_STACK_NAME,
  christmasStackOptions,
  Effect.gen(function* () {
    const database = yield* ChristmasDatabase;
    const pictures = yield* ChristmasPictures;
    const assets = yield* ChristmasAssets;
    const worker = yield* ChristmasWorker;
    return {
      url: worker.url,
      databaseId: database.databaseId,
      picturesBucketName: pictures.bucketName,
      assetsWorkerName: assets.workerName,
    };
  }).pipe(Effect.provide(ChristmasWorkerLive)),
);
