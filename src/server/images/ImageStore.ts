import { StorageUnavailable } from "#domain/Storage";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

/** A stored product picture: its bytes and the type the shop served them as. */
export interface StoredImage {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly contentType: string;
}

/** Copies of product pictures, so pages never load them from the shops. */
export class ImageStore extends Context.Service<ImageStore, {
  put(key: string, image: StoredImage): Effect.Effect<void, StorageUnavailable>;
  get(key: string): Effect.Effect<Option.Option<StoredImage>, StorageUnavailable>;
  remove(keys: ReadonlyArray<string>): Effect.Effect<void, StorageUnavailable>;
}>()("christmas/ImageStore") {
  /** Over the R2 binding that `bucket` reads, which is only readable while a request runs. */
  static readonly layerR2 = (bucket: Effect.Effect<R2Bucket>) => Layer.succeed(ImageStore, makeR2ImageStore(bucket));

  /** Held in memory, for tests of the handlers. */
  static readonly layerMemory = Layer.sync(ImageStore, () => {
    const images = new Map<string, StoredImage>();
    return ImageStore.of({
      put: (key, image) => Effect.sync(() => void images.set(key, image)),
      get: (key) => Effect.sync(() => Option.fromNullishOr(images.get(key))),
      remove: (keys) => Effect.sync(() => keys.forEach((key) => images.delete(key))),
    });
  });
}

const makeR2ImageStore = (bucket: Effect.Effect<R2Bucket>) => {
  const use = <A>(operation: string, run: (bucket: R2Bucket) => Promise<A>) =>
    Effect.flatMap(bucket, (binding) => Effect.tryPromise({ try: () => run(binding), catch: (cause) => cause })).pipe(
      Effect.tapError((cause) => Effect.logError(`ImageStore.${operation} failed`, cause)),
      Effect.mapError(() => new StorageUnavailable({ operation: `images.${operation}` })),
      Effect.withSpan(`ImageStore.${operation}`),
    );

  return ImageStore.of({
    put: (key, image) =>
      use("put", (bucket) => bucket.put(key, image.bytes, { httpMetadata: { contentType: image.contentType } })).pipe(Effect.asVoid),
    get: (key) =>
      use("get", async (bucket) => {
        const object = await bucket.get(key);
        if (object === null) return Option.none();
        const bytes = new Uint8Array(await object.arrayBuffer());
        return Option.some({ bytes, contentType: object.httpMetadata?.contentType ?? "application/octet-stream" });
      }),
    remove: (keys) => (keys.length === 0 ? Effect.void : use("remove", (bucket) => bucket.delete([...keys]))),
  });
};
