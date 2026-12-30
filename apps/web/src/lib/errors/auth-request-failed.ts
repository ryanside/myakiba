import { tagged } from "@myakiba/utils/errors/tagged";

export class AuthRequestFailed extends tagged("AuthRequestFailed")<{
  readonly code: string | null;
  readonly status: number | null;
  readonly statusText: string;
  readonly cause: unknown;
  readonly shown: string | null;
  readonly message: string;
}> {}
