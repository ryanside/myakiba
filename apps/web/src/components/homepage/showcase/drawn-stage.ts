import { PASSES, StickerPass } from "./composite";
import { Group } from "./gl/group";
import { Renderer } from "./gl/renderer";
import { Scene } from "./gl/scene";
import { SHADERS } from "./toon";

/** A 3D stage's scene, its renderer, and what it needs to sleep and wake. */
export abstract class DrawnStage {
  protected readonly renderer: Renderer;
  protected readonly pass: StickerPass;
  protected readonly dark = { value: 0 };
  protected readonly root = new Group();
  protected readonly scene = new Scene(this.root);
  protected eased: readonly number[] = [];
  onlySways = false;
  still = false;

  protected constructor(canvas: HTMLCanvasElement, power?: WebGLPowerPreference) {
    this.renderer = new Renderer(canvas, power);
    this.pass = new StickerPass(this.renderer, this.dark);
  }

  protected makeShaders(): void {
    this.renderer.make([...SHADERS, ...PASSES]);
  }

  protected async ready(): Promise<void> {
    this.makeShaders();
    await this.scene.preload(this.renderer);
    await this.renderer.ready();
  }

  sleep(): Promise<void> {
    return this.renderer.sleep();
  }

  async wake(): Promise<void> {
    await this.renderer.wake();
    await this.ready();
  }

  setDark(dark: boolean): void {
    this.dark.value = dark ? 1 : 0;
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
