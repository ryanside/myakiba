import { Failure } from "@/domain/failure";

export class NotInTrash extends Failure("NotInTrash", "not_found", "This is no longer in Trash") {}
