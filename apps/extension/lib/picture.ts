import { MAX_ITEM_PICTURE_BYTES, pictureFormatOf } from "@myakiba/contracts/mfc-items/picture";
import type { PortPicture } from "@myakiba/mfc/bridge";
import { isItemPicturePath } from "@myakiba/mfc/page";
import { Result } from "better-result";
import { PictureRejected } from "./errors/picture-rejected";
import { toConfiguredUrl } from "./origins";
import type { Origins } from "./origins";

export const PICTURE_TIMEOUT_MS = 20_000;

function rejected(
  reason: PictureRejected["reason"],
  status: number,
  bytes: number | null = null,
): Result<never, PictureRejected> {
  return Result.err(new PictureRejected({ reason, status, bytes }));
}

async function readAtMost(
  body: ReadableStream<Uint8Array>,
  limit: number,
  status: number,
): Promise<Result<Uint8Array, PictureRejected>> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    size += chunk.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return rejected("too_large", status, size);
    }
    chunks.push(chunk.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return Result.ok(bytes);
}

/** Only an image of a known format leaves the tab, so an HTML error page never passes as a picture. */
export async function readPicture(
  response: Response,
): Promise<Result<PortPicture, PictureRejected>> {
  const { status, body } = response;
  if (!response.ok) return rejected("http_status", status);
  if (!body) return rejected("no_body", status);
  const declared = Number(response.headers.get("content-length"));
  if (declared > MAX_ITEM_PICTURE_BYTES) {
    await body.cancel();
    return rejected("too_large", status, declared);
  }
  const read = await readAtMost(body, MAX_ITEM_PICTURE_BYTES, status);
  return read.andThen((bytes) => {
    if (bytes.byteLength === 0) return rejected("no_body", status, 0);
    const format = pictureFormatOf(bytes);
    return format
      ? Result.ok({ base64: bytes.toBase64(), contentType: format.contentType })
      : rejected("unknown_format", status, bytes.byteLength);
  });
}

/**
 * The picture to read in a static-origin tab, only when the tab shows the one asked for, so a redirect or a page the user
 * opened there never passes as the item's picture. It allows only item pictures, as `@myakiba/mfc/page` does.
 */
export function pictureToRead(requested: string, shown: string, origins: Origins): URL | null {
  const url = toConfiguredUrl(requested, origins);
  if (url?.origin !== origins.mfcStatic || !isItemPicturePath(url.pathname)) return null;
  return URL.parse(shown)?.href === url.href ? url : null;
}
