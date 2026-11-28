import * as Schema from "effect/Schema";

/** Storage failed. The Worker logs the cause; callers only learn which operation. */
export class StorageUnavailable extends Schema.TaggedError<StorageUnavailable>()(
  "StorageUnavailable",
  { operation: Schema.String },
  { httpApiStatus: 503 },
) {}
