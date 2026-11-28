// Plain constants, so runtime code and tests can import them without Alchemy.

/**
 * Names the Cloudflare account that live stages deploy to. The stack refuses any other account and pins the state
 * store to it, so a login that also reaches a work or client account cannot plan, bootstrap state, or deploy there.
 */
export const CHRISTMAS_CLOUDFLARE_ACCOUNT_ID_VARIABLE = "CHRISTMAS_CLOUDFLARE_ACCOUNT_ID";

/** The one stage that owns production data and keeps fixed physical names. */
export const CHRISTMAS_PRODUCTION_STAGE = "production";

/**
 * The one stack: data, the assets-only Worker and the app Worker. Production data is retained when the stack is
 * destroyed, so it outlives the Workers.
 */
export const CHRISTMAS_STACK_NAME = "Christmas";

/** Logical ID of the stage's D1 database: people and gifts. */
export const CHRISTMAS_DATABASE_LOGICAL_ID = "ChristmasDatabase";

/** Logical ID of the stage's R2 bucket: copies of the product pictures. */
export const CHRISTMAS_PICTURES_BUCKET_LOGICAL_ID = "ChristmasPictures";

/** Logical ID of the unroutable Worker that holds the client build. */
export const CHRISTMAS_ASSETS_WORKER_LOGICAL_ID = "ChristmasAssets";

/** Logical ID of the Access-protected app Worker. */
export const CHRISTMAS_WORKER_LOGICAL_ID = "ChristmasWorker";

/** Production's D1 name. Other stages get Alchemy-generated, stage-qualified names. */
export const CHRISTMAS_PRODUCTION_DATABASE_NAME = "christmas-production-d1";

/** Production's R2 bucket name. Other stages get Alchemy-generated, stage-qualified names. */
export const CHRISTMAS_PRODUCTION_PICTURES_BUCKET_NAME = "christmas-production-pictures";

/** Runtime settings for every Worker in the app. Move the date forward deliberately, after testing. */
export const CHRISTMAS_WORKER_COMPATIBILITY_DATE = "2026-06-30";

/** Compatibility flags for every Worker in the app. */
export const CHRISTMAS_WORKER_COMPATIBILITY_FLAGS = ["nodejs_compat"];
