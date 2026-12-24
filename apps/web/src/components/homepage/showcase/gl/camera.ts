export class Camera {
  z = 0;
  readonly tall: number;
  wide = 1;
  readonly near = 1;
  readonly far = 60;

  constructor(degrees: number) {
    this.tall = Math.tan((degrees * Math.PI) / 360);
  }

  see(height: number, aspect: number): void {
    this.z = height / 2 / this.tall;
    this.wide = this.tall * aspect;
  }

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
