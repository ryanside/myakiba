import { tagged } from "@myakiba/utils/errors/tagged";

export class AuthRequestFailed extends tagged("AuthRequestFailed")<{
  readonly code: string | null;
  readonly status: number | null;
  readonly statusText: string;
  readonly cause: unknown;
  /** What to tell the person, or null when the server gave no text and the page has to say it. */
  readonly shown: string | null;
  readonly message: string;
}> {}
