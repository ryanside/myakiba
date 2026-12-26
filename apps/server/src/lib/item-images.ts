import { createHash } from "node:crypto";
import { PutObjectCommand, S3Client, S3ServiceException } from "@aws-sdk/client-s3";
import { MAX_ITEM_PICTURE_BYTES, pictureFormatOf } from "@myakiba/contracts/mfc-items/picture";
import { env } from "@myakiba/env/server";

export type ReadPicture =
  | {
      readonly kind: "read";
      /** `items/<sha256>.<ext>`: the same bytes are one object, whoever stores them. */
      readonly key: string;
      readonly body: Uint8Array;
      readonly contentType: string;
    }
  | { readonly kind: "rejected"; readonly reason: "not_an_image" | "too_large" };

export type SavedPicture =
  /** In the bucket, and in the owner's picture ledger. */
  | { readonly kind: "stored"; readonly key: string }
  | {
      readonly kind: "rejected";
      readonly reason: "not_an_image" | "too_large" | "over_quota";
    };

export type PictureOutcome = "stored" | "absent" | "rejected" | "over_quota";

export type ItemImages = {
  /** Sniffs and hashes the picture. It stores nothing. */
  readonly read: (picture: Blob) => Promise<ReadPicture>;
  /**
   * Stores a read picture at its key, unless an object is already there, which it never
   * overwrites. Throws when S3 does not answer within 5 s.
   */
  readonly store: (picture: Extract<ReadPicture, { readonly kind: "read" }>) => Promise<void>;
};

type Bucket = {
  readonly client: {
    readonly send: (
      command: PutObjectCommand,
      options: { readonly abortSignal: AbortSignal },
    ) => Promise<{ readonly $metadata: object }>;
  };
  readonly name: string;
};

const IMMUTABLE = "public, max-age=31536000, immutable";
const PUT_TIMEOUT_MS = 5000;

function racingAbort<T>(put: Promise<T>, signal: AbortSignal): Promise<T> {
  const aborted = new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  return Promise.race([put, aborted]);
}

/** S3 refuses a put with `If-None-Match: *` when an object is already at its key. */
const isAlreadyStored = (cause: unknown) =>
  cause instanceof S3ServiceException && cause.$metadata.httpStatusCode === 412;

export function createItemImages(bucket: Bucket): ItemImages {
  return {
    async read(picture) {
      if (picture.size > MAX_ITEM_PICTURE_BYTES) return { kind: "rejected", reason: "too_large" };
      const body = new Uint8Array(await picture.arrayBuffer());
      const format = pictureFormatOf(body);
      if (!format) return { kind: "rejected", reason: "not_an_image" };
      const hash = createHash("sha256").update(body).digest("hex");
      return {
        kind: "read",
        key: `items/${hash}.${format.extension}`,
        body,
        contentType: format.contentType,
      };
    },
    async store({ key, body, contentType }) {
      const timeout = AbortSignal.timeout(PUT_TIMEOUT_MS);
      const put = new PutObjectCommand({
        Bucket: bucket.name,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: IMMUTABLE,
        IfNoneMatch: "*",
      });
      try {
        await racingAbort(bucket.client.send(put, { abortSignal: timeout }), timeout);
      } catch (error) {
        if (isAlreadyStored(error)) return;
        throw error;
      }
    },
  };
}

export const itemImages = createItemImages({
  client: new S3Client({
    region: env.AWS_BUCKET_REGION,
    ...(env.S3_ENDPOINT_URL && { endpoint: env.S3_ENDPOINT_URL, forcePathStyle: true }),
  }),
  name: env.AWS_BUCKET_NAME,
});
