export class Viewer {
  readonly #userId: string;

  private constructor(userId: string) {
    this.#userId = userId;
  }

  static fromSession(session: { readonly user: { readonly id: string } }): Viewer {
    return new Viewer(session.user.id);
  }

  get userId(): string {
    return this.#userId;
  }
}
