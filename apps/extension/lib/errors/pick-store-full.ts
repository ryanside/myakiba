import { MAX_PICK_STORE_BYTES } from "@myakiba/contracts/add/constants";
import { explained } from "./explained";

export class PickStoreFull extends explained(
  "PickStoreFull",
  (args: { bytes: number; storedBytes: number }) =>
    `The extension did not keep a ${args.bytes}-byte pick, because its picks already take ${args.storedBytes} of the ${MAX_PICK_STORE_BYTES} bytes it keeps. The picks it has stay. Collect them on myakiba's Add page, or unpick some, to make room.`,
) {}
