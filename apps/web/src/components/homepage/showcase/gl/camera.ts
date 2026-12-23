/** Looks straight ahead from a spot in front of the scene. */
export class Camera {
  z = 0;
  /** How much of the height, and of the width, it sees at a distance of 1. */
  readonly tall: number;
  wide = 1;
  readonly near = 1;
  readonly far = 60;

  constructor(degrees: number) {
    this.tall = Math.tan((degrees * Math.PI) / 360);
  }

  /** Steps back until it sees this much of the height. */
  see(height: number, aspect: number): void {
    this.z = height / 2 / this.tall;
    this.wide = this.tall * aspect;
  }

  /** From a point of the scene to its place in the picture. */
  projection(): number[] {
    const { near, far, z } = this;
    const depth = far - near;
    const slope = (far + near) / depth;
    return [
      [1 / this.wide, 0, 0, 0],
      [0, 1 / this.tall, 0, 0],
      [0, 0, -slope, -1],
      [0, 0, slope * z - (2 * far * near) / depth, z],
    ].flat();
  }
}
