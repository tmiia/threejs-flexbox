import Scene from "../Scene.js";
import Plane from "./Plane/Plane.js";
import FlexGroup from "../../Utils/FlexGroup.js";

export default class DefaultScene extends Scene {
  init() {
    this.plane1 = new Plane({ width: 300, height: 200, color: "#e74c3c" });
    this.plane2 = new Plane({ width: 300, height: 200, color: "#3498db" });
    this.plane3 = new Plane({ width: 300, height: 200, color: "#2ecc71" });

    this.smallPlane1 = new Plane({ width: 120, height: 80, color: "#f1c40f" });
    this.smallPlane2 = new Plane({ width: 120, height: 80, color: "#9b59b6" });

    this.nestedCol = new FlexGroup({
      direction: "column",
      justify: "space-between",
      align: "flex-start",
      gap: 10,
      zIndex: 2,
      maxMainSize: 200,
    });

    this.nestedCol.add(this.smallPlane1.mesh);
    this.nestedCol.add(this.smallPlane2.mesh);

    this.mainRow = new FlexGroup({
      direction: "row",
      justify: "center",
      align: "flex-start",
      gap: 16,
      anchor: { x: -this.experience.sizes.width / 2, y: 100 },
    });

    this.mainRow.add(this.plane1.mesh);
    this.mainRow.add(this.nestedCol);
    this.mainRow.add(this.plane2.mesh, { zIndex: 1 });
    this.mainRow.add(this.plane3.mesh);

    this.mainRow.update();
  }

  update() {}

  destroy() {
    super.destroy();

    if (this.mainRow) this.mainRow.destroy();
    if (this.nestedCol) this.nestedCol.destroy();

    if (this.plane1) this.plane1.destroy();
    if (this.plane2) this.plane2.destroy();
    if (this.plane3) this.plane3.destroy();
    if (this.smallPlane1) this.smallPlane1.destroy();
    if (this.smallPlane2) this.smallPlane2.destroy();
  }
}
