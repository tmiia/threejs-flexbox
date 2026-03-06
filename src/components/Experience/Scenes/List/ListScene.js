import { PlaneGeometry } from "three";
import gsap from "gsap";
import Scene from "../Scene.js";
import Plane from "../Default/Plane/Plane.js";
import FlexGroup from "../../Utils/FlexGroup.js";
import listData from "../../../../data/listData.js";

export default class ListScene extends Scene {
  init() {
    this.scrollX = 0;
    this.scrollY = 0;
    this._isAnimating = false;
    this.planes = [];

    const PAD = 256;
    const w = this.experience.sizes.width * 0.35;
    const h = this.experience.sizes.height * 0.8;

    this.flexGroup = new FlexGroup({
      direction: "column",
      justify: "flex-start",
      align: "flex-start",
      gap: 10,
      anchor: {
        x: -this.experience.sizes.width / 2 + PAD,
        y: this.experience.sizes.height / 2,
      },
    });

    for (const item of listData) {
      const plane = new Plane({ width: w, height: h, color: item.color });
      plane.id = item.id;
      this.planes.push(plane);
      this.flexGroup.add(plane.mesh);
    }

    this.flexGroup.update();

    this.experience.sizes.on("resize.listScene", () => this.onResize());
  }

  _recalcAnchor() {
    const vw = this.experience.sizes.width;
    const vh = this.experience.sizes.height;
    const isRow = this.flexGroup.direction === "row";

    if (isRow) {
      const planeH = this.flexGroup.children[0]?.height || 0;
      this.flexGroup.anchor.x = -vw / 2 + 40 - this.scrollX;
      this.flexGroup.anchor.y = planeH / 2;
    } else {
      this.flexGroup.anchor.x = -vw / 2 + 256;
      this.flexGroup.anchor.y = vh / 2 + this.scrollY;
    }
  }

  onResize() {
    const w = this.experience.sizes.width * 0.35;
    const h = this.experience.sizes.height * 0.7;

    for (let i = 0; i < this.planes.length; i++) {
      const plane = this.planes[i];
      plane.geometry.dispose();
      plane.geometry = new PlaneGeometry(w, h);
      plane.mesh.geometry = plane.geometry;

      this.flexGroup.children[i].width = w;
      this.flexGroup.children[i].height = h;
    }

    this._recalcAnchor();
  }

  toggleDirection() {
    const wasRow = this.flexGroup.direction === "row";
    const oldScroll = wasRow ? this.scrollX : this.scrollY;
    const children = this.flexGroup.children;
    const gap = this.flexGroup.gap;

    const oldStride = wasRow
      ? (children[0]?.width || 0) + gap
      : (children[0]?.height || 0) + gap;
    const visibleIndex = oldStride > 0 ? Math.round(oldScroll / oldStride) : 0;

    this.flexGroup.direction = wasRow ? "column" : "row";
    const isRow = this.flexGroup.direction === "row";

    const newStride = isRow
      ? (children[0]?.width || 0) + gap
      : (children[0]?.height || 0) + gap;
    const newScroll = visibleIndex * newStride;

    this.scrollX = isRow ? newScroll : 0;
    this.scrollY = isRow ? 0 : newScroll;
    this._recalcAnchor();

    this._isAnimating = true;
    const dur = 0.8;
    this.flexGroup.update({ animate: true, duration: dur, ease: "power2.inOut" });
    gsap.delayedCall(dur, () => { this._isAnimating = false; });

    return visibleIndex;
  }

  setScrollOffset(offset) {
    if (this._isAnimating) return;

    if (this.flexGroup.direction === "row") {
      this.scrollX = offset;
    } else {
      this.scrollY = offset;
    }
    this._recalcAnchor();
    this.flexGroup.update();
  }

  update() {}

  destroy() {
    super.destroy();
    this.experience.sizes.off("resize.listScene");

    for (const plane of this.planes) {
      plane.destroy();
    }

    if (this.flexGroup) {
      this.flexGroup.destroy();
    }
  }
}
