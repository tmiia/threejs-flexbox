# FlexBox 3D -- Learning Documentation

A complete guide to building a CSS Flexbox-style layout engine in Three.js, synchronized with DOM scroll, animated with GSAP, and integrated into a Next.js app.

---

## Table of Contents

- [Part 1: Foundations](#part-1-foundations)
  - [1.1 The Singleton Pattern](#11-the-singleton-pattern)
  - [1.2 EventEmitter System](#12-eventemitter-system)
  - [1.3 Sizes and Time](#13-sizes-and-time)
- [Part 2: Camera and Coordinate System](#part-2-camera-and-coordinate-system)
  - [2.1 OrthographicCamera](#21-orthographiccamera)
  - [2.2 DOM-to-World Coordinate Mapping](#22-dom-to-world-coordinate-mapping)
- [Part 3: Scene Architecture](#part-3-scene-architecture)
  - [3.1 Scene Base Class and SceneManager](#31-scene-base-class-and-scenemanager)
  - [3.2 Plane Class](#32-plane-class)
- [Part 4: FlexGroup Layout Engine](#part-4-flexgroup-layout-engine)
  - [4.1 Constructor and Child Management](#41-constructor-and-child-management)
  - [4.2 Layout Algorithm](#42-layout-algorithm)
  - [4.3 Position Mapping](#43-position-mapping)
  - [4.4 Nesting](#44-nesting)
- [Part 5: DOM-to-3D Scroll Synchronization](#part-5-dom-to-3d-scroll-synchronization)
  - [5.1 The Scroll Bridge Pattern](#51-the-scroll-bridge-pattern)
  - [5.2 Scroll Math](#52-scroll-math)
  - [5.3 IntersectionObserver for Active Title](#53-intersectionobserver-for-active-title)
- [Part 6: GSAP Animation](#part-6-gsap-animation)
  - [6.1 Animated vs Instant Layout](#61-animated-vs-instant-layout)
- [Part 7: Direction Toggle and Scroll Preservation](#part-7-direction-toggle-and-scroll-preservation)
  - [7.1 toggleDirection Logic](#71-toggledirection-logic)
  - [7.2 React Side of the Toggle](#72-react-side-of-the-toggle)
  - [7.3 Animation Guard](#73-animation-guard)
- [Exercises](#exercises)

---

## Part 1: Foundations

These are the building blocks every other system depends on. You need to understand these before anything else.

### 1.1 The Singleton Pattern

**File:** `src/components/Experience/Experience.js`

The `Experience` class is the central hub of the entire Three.js application. It uses the **singleton pattern** so that only one instance ever exists, and every other class can access it.

**How it works:**

```javascript
export default class Experience {
  constructor(canvas, routerReplace) {
    if (Experience.instance) return Experience.instance;
    Experience.instance = this;

    window.experience = this;

    // ... setup camera, renderer, scenes, etc.
  }
}
```

The first time `new Experience(canvas, routerReplace)` is called (from the React `ThreeCanvas` component), it creates the real instance and stores it on `Experience.instance`. Every subsequent call to `new Experience()` -- from Camera, Renderer, FlexGroup, Plane, or any other class -- returns that same instance without creating a new one.

**Why this matters:**

Any class in the project can access shared state by writing:

```javascript
this.experience = new Experience();
this.sizes = this.experience.sizes;
this.camera = this.experience.camera;
```

This avoids passing references through constructors manually. The Camera can access Sizes. The Renderer can access the Camera. FlexGroup can access Sizes. Everyone shares the same single source of truth.

**The `window.experience` bridge:**

The line `window.experience = this` exposes the Experience instance to the browser's global scope. This is how the React component (`List.tsx`) communicates with Three.js:

```javascript
// React side (List.tsx)
const scene = window.experience?.sceneManager?.currentScene;
scene?.setScrollOffset?.(window.scrollY);
```

React doesn't import Three.js classes directly. Instead it reaches into the global `window.experience` object. This keeps the React layer and the Three.js layer loosely coupled.

**Lifecycle:**

The singleton has a static method to tear everything down:

```javascript
static resetInstance() {
  if (Experience.instance) {
    Experience.instance.destroy();
    Experience.instance = null;
  }
}
```

This is called from the React `useEffect` cleanup to ensure hot-reloads don't create duplicate instances.

---

### 1.2 EventEmitter System

**File:** `src/components/Experience/Utils/EventEmitter.js`

This is a **publish/subscribe** (pub/sub) system that lets objects communicate without knowing about each other. One object fires an event, and any number of listeners respond.

**Core API:**

| Method | Purpose |
|--------|---------|
| `on(name, callback)` | Subscribe to an event |
| `off(name)` | Unsubscribe from an event |
| `trigger(name, args)` | Fire an event, calling all subscribers |

**Example flow:**

```javascript
// Sizes fires "resize" when the window resizes
this.trigger("resize");

// Experience listens for "resize" and responds
this.sizes.on("resize", () => this.resize());
```

**Namespace support:**

Events can have namespaces, separated by a dot. This allows targeted cleanup:

```javascript
// Subscribe with a namespace
this.experience.sizes.on("resize.listScene", () => this.onResize());

// Later, remove only this specific listener (without affecting others)
this.experience.sizes.off("resize.listScene");
```

The `resolveName` method splits `"resize.listScene"` into `{ value: "resize", namespace: "listScene" }`. When you call `off("resize.listScene")`, only callbacks in the `listScene` namespace are removed. Other resize listeners remain untouched.

**How `resolveName` works:**

```javascript
resolveName(name) {
  const newName = {};
  const parts = name.split(".");

  newName.original = name;
  newName.value = parts[0];       // "resize"
  newName.namespace = "base";     // default namespace

  if (parts.length > 1 && parts[1] !== "") {
    newName.namespace = parts[1]; // "listScene"
  }

  return newName;
}
```

Callbacks are stored in a nested object structure:

```
this.callbacks = {
  base: {
    resize: [callback1, callback2],
    tick: [callback3]
  },
  listScene: {
    resize: [callback4]
  }
}
```

When `trigger("resize")` is called, it iterates through **all** namespaces and calls every callback registered under the `resize` key. When `off("resize.listScene")` is called, only the `listScene` namespace's resize array is deleted.

---

### 1.3 Sizes and Time

**Files:** `src/components/Experience/Utils/Sizes.js`, `src/components/Experience/Utils/Time.js`

These two classes extend `EventEmitter` and form the heartbeat of the engine.

#### Sizes

Sizes tracks the viewport dimensions and fires a `"resize"` event whenever they change:

```javascript
export default class Sizes extends EventEmitter {
  constructor() {
    super();
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.pixelRatio = Math.min(window.devicePixelRatio, 2);

    window.addEventListener("resize", () => {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.pixelRatio = Math.min(window.devicePixelRatio, 2);
      this.trigger("resize");
    });
  }
}
```

`pixelRatio` is capped at 2 to prevent performance issues on high-DPI displays (some devices report 3 or higher).

#### Time

Time runs a `requestAnimationFrame` loop and fires a `"tick"` event every frame:

```javascript
export default class Time extends EventEmitter {
  constructor() {
    super();
    this.start = Date.now();
    this.current = Date.now();
    this.elapsed = 0;
    this.delta = 16.6667;  // ~60fps

    window.requestAnimationFrame(() => this.tick());
  }

  tick() {
    const currentTime = Date.now();
    this.delta = currentTime - this.current;
    this.current = currentTime;
    this.elapsed = this.current - this.start;

    this.trigger("tick", this.delta);
    window.requestAnimationFrame(() => this.tick());
  }
}
```

- `delta` is the milliseconds since the last frame (useful for speed-independent animation)
- `elapsed` is the total milliseconds since Time was created

#### How Experience wires them together

```javascript
// In Experience constructor:
this.sizes.on("resize", () => this.resize());
this.time.on("tick", () => this.update());
```

When the window resizes:
1. `Sizes` updates its `width`/`height` and fires `"resize"`
2. `Experience.resize()` calls `Camera.resize()`, `Renderer.resize()`, and every `FlexGroup.update()`

Every frame:
1. `Time.tick()` fires `"tick"`
2. `Experience.update()` calls `SceneManager.update()`, `Camera.update()`, and `Renderer.update()`

This is the **render loop**. Without it, nothing would appear on screen.

---

## Part 2: Camera and Coordinate System

### 2.1 OrthographicCamera

**File:** `src/components/Experience/Camera.js`

This project uses an **OrthographicCamera** instead of the more common **PerspectiveCamera**. This is the foundation of the entire layout system.

#### Why OrthographicCamera?

| Property | PerspectiveCamera | OrthographicCamera |
|----------|------------------|--------------------|
| Depth effect | Objects farther away appear smaller | All objects the same size regardless of distance |
| Unit mapping | Depends on FOV, distance, and aspect ratio | Can be set to 1 unit = 1 pixel |
| Use case | 3D games, immersive scenes | UI, 2D layouts, HUD overlays |

Since we want to position 3D planes like DOM elements (in pixels), the orthographic camera is the natural choice.

#### Frustum setup

The "frustum" defines the visible volume. With an orthographic camera, it is a rectangular box:

```javascript
setInstance() {
  const halfW = this.sizes.width / 2;
  const halfH = this.sizes.height / 2;

  this.instance = new THREE.OrthographicCamera(
    -halfW,   // left
     halfW,   // right
     halfH,   // top
    -halfH,   // bottom
     0.1,     // near
     2000     // far
  );
  this.instance.position.set(0, 0, 1000);
  this.instance.lookAt(0, 0, 0);
}
```

By setting `left = -width/2` and `right = width/2`, the visible horizontal range is exactly `width` units. Same for vertical. Since the viewport is `width` pixels wide, we get:

**1 world unit = 1 CSS pixel**

The camera sits at `z = 1000` looking down at the origin. Objects at `z = 0` are right in the middle of the near/far range.

#### Coordinate system

```
                    +Y (up)
                     |
                     |
    (-w/2, h/2) -----+------ (w/2, h/2)     <- top edge
                     |
   -X <--------------+--------------> +X    <- center (0,0)
                     |
    (-w/2, -h/2) ----+------ (w/2, -h/2)    <- bottom edge
                     |
                    -Y (down)
```

- Origin `(0, 0)` is at the **center** of the viewport
- Top-left corner is `(-width/2, height/2)`
- Bottom-right corner is `(width/2, -height/2)`
- Positive X goes right, positive Y goes up (standard Three.js)

This is different from DOM coordinates where `(0, 0)` is top-left and Y goes down.

#### Resize

When the window resizes, the frustum must be updated to match the new dimensions:

```javascript
resize() {
  const halfW = this.sizes.width / 2;
  const halfH = this.sizes.height / 2;

  this.instance.left = -halfW;
  this.instance.right = halfW;
  this.instance.top = halfH;
  this.instance.bottom = -halfH;
  this.instance.updateProjectionMatrix();
}
```

`updateProjectionMatrix()` is required after changing any frustum parameter. Without it, Three.js would keep rendering with the old frustum.

---

### 2.2 DOM-to-World Coordinate Mapping

**File:** `src/components/Experience/Camera.js`

#### getWorldPosition

This method converts a DOM element's bounding rectangle into Three.js world coordinates:

```javascript
getWorldPosition(domElement) {
  const rect = domElement.getBoundingClientRect();
  const vw = this.sizes.width;
  const vh = this.sizes.height;

  return {
    x: -vw / 2 + rect.left + rect.width / 2,
    y:  vh / 2 - rect.top  - rect.height / 2,
    width: rect.width,
    height: rect.height,
  };
}
```

Let's break down the formula. Say the viewport is 1200px wide and 800px tall, and a DOM element is at `left: 100, top: 50, width: 200, height: 150`:

**X conversion:**
```
worldX = -vw/2 + rect.left + rect.width/2
       = -600  + 100       + 100
       = -400
```

- `-vw/2` shifts origin from left edge to center
- `+ rect.left` moves to the element's left edge
- `+ rect.width/2` moves to the element's center

**Y conversion:**
```
worldY = vh/2 - rect.top - rect.height/2
       = 400  - 50       - 75
       = 275
```

- `vh/2` starts at the top in Three.js coordinates (positive Y is up)
- `- rect.top` moves down to the element's top edge
- `- rect.height/2` moves to the element's center

The Y formula flips the DOM's downward-positive axis to Three.js's upward-positive axis.

#### Identity helpers

```javascript
toWorld(px)    { return px; }
toPixels(units) { return units; }
```

These return their input unchanged because the camera is set up so 1 unit = 1 pixel. They exist as a **semantic API**: if you ever changed the mapping ratio (e.g., for retina scaling), you would only need to update these two methods. All code that uses them would automatically adapt.

---

## Part 3: Scene Architecture

### 3.1 Scene Base Class and SceneManager

**Files:** `src/components/Experience/Scenes/Scene.js`, `src/components/Experience/Scenes/SceneManager.js`

#### Scene base class

Every scene extends this base class:

```javascript
export default class Scene {
  constructor() {
    this.experience = new Experience();
    this.scene = new THREE.Scene();
    this.scene.add(this.experience.camera.instance);
  }

  init() {}
  update() {}

  destroy() {
    this.scene.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    });
  }
}
```

Key points:

- Each scene has its own `THREE.Scene` instance. This means switching scenes is just telling the renderer to render a different `THREE.Scene`.
- The camera is added to the scene so it follows the scene's coordinate space.
- `init()` is called after construction to set up meshes, FlexGroups, etc.
- `destroy()` traverses the scene graph and disposes all geometries and materials to prevent GPU memory leaks.

#### SceneManager

```javascript
export default class SceneManager {
  constructor(experience) {
    this.experience = experience;
    this.currentScene = null;

    this.scenes = {
      default: DefaultScene,
      list: ListScene,
    };
  }

  setScene(SceneClass) {
    if (this.currentScene) {
      this.currentScene.destroy();
    }
    this.currentScene = new SceneClass(this.experience);
    this.currentScene.init();
  }

  update() {
    if (this.currentScene) {
      this.currentScene.update();
    }
  }
}
```

The `scenes` map stores scene **classes** (not instances). `setScene()` destroys the old scene, creates a new one, and calls `init()`. This ensures clean transitions with no leftover objects.

The SceneManager also supports lil-gui debug integration (when `#debug` is in the URL), providing a dropdown to switch scenes at runtime.

---

### 3.2 Plane Class

**File:** `src/components/Experience/Scenes/Default/Plane/Plane.js`

A reusable wrapper around Three.js's PlaneGeometry and MeshBasicMaterial:

```javascript
export default class Plane {
  constructor({ width = 100, height = 100, color = "#ffffff", texture = null } = {}) {
    this.experience = new Experience();
    this.scene = this.experience.sceneManager.currentScene.scene;

    this.width = width;
    this.height = height;

    this.setGeometry();
    this.setMaterial(color, texture);
    this.setMesh();
  }

  setGeometry() {
    this.geometry = new PlaneGeometry(this.width, this.height);
  }

  setMaterial(color, texture) {
    const opts = {};
    if (texture) {
      opts.map = texture;
    } else {
      opts.color = color;
    }
    this.material = new MeshBasicMaterial(opts);
  }

  setMesh() {
    this.mesh = new Mesh(this.geometry, this.material);
    this.scene.add(this.mesh);
  }

  destroy() {
    if (this.geometry) this.geometry.dispose();
    if (this.material) this.material.dispose();
    if (this.mesh) this.scene.remove(this.mesh);
  }
}
```

**Usage pattern:**

```javascript
const plane = new Plane({ width: 300, height: 200, color: "#e74c3c" });
// plane.mesh is the THREE.Mesh you pass to FlexGroup
flexGroup.add(plane.mesh);
```

The Plane automatically adds itself to the current scene on creation and removes itself on `destroy()`. The `mesh` property is the raw Three.js `Mesh` that FlexGroup positions.

---

## Part 4: FlexGroup Layout Engine

This is the core innovation of the project: a CSS Flexbox-like layout system for Three.js objects.

**File:** `src/components/Experience/Utils/FlexGroup.js`

### 4.1 Constructor and Child Management

```javascript
export default class FlexGroup {
  constructor(options = {}) {
    this.experience = new Experience();
    this.sizes = this.experience.sizes;

    this.direction = options.direction || "row";
    this.justify = options.justify || "flex-start";
    this.align = options.align || "flex-start";
    this.gap = options.gap || 0;
    this.wrap = options.wrap || false;
    this.anchor = options.anchor || { x: 0, y: 0 };
    this.zIndex = options.zIndex || 0;
    this.maxMainSize = options.maxMainSize || null;

    this.children = [];
    this._cachedSize = { width: 0, height: 0 };

    this.experience.registerFlexGroup(this);
  }
}
```

**Options explained:**

| Option | Type | Default | What it does |
|--------|------|---------|-------------|
| `direction` | `"row"` or `"column"` | `"row"` | Main axis: row = horizontal, column = vertical |
| `justify` | string | `"flex-start"` | Distribution along the main axis |
| `align` | string | `"flex-start"` | Alignment along the cross axis |
| `gap` | number | `0` | Pixel spacing between children |
| `wrap` | boolean | `false` | Whether children wrap to new lines |
| `anchor` | `{x, y}` | `{x:0, y:0}` | World-space origin point for the group |
| `zIndex` | number | `0` | Z-depth offset for the entire group |
| `maxMainSize` | number or null | `null` | Container size override (defaults to viewport) |

**Self-registration:**

The last line of the constructor, `this.experience.registerFlexGroup(this)`, adds this FlexGroup to a `Set` on Experience. When the window resizes, Experience iterates all registered FlexGroups and calls `update()` on each:

```javascript
// In Experience.resize():
this.flexGroups.forEach((group) => group.update());
```

This means you never have to manually handle resize for FlexGroups. They update automatically.

**Adding children:**

```javascript
add(child, options = {}) {
  const entry = {
    child,
    zIndex: options.zIndex || 0,
    width: 0,
    height: 0,
  };

  if (child instanceof FlexGroup) {
    child.update();
    const size = child.getSize();
    entry.width = options.width || size.width;
    entry.height = options.height || size.height;
  } else if (child.geometry) {
    child.geometry.computeBoundingBox();
    const box = child.geometry.boundingBox;
    entry.width = options.width || (box.max.x - box.min.x);
    entry.height = options.height || (box.max.y - box.min.y);
  }

  this.children.push(entry);
  return this;
}
```

When you `add()` a child:

1. If it's a **nested FlexGroup**, the parent calls `update()` + `getSize()` to learn its dimensions.
2. If it's a **mesh**, it reads the geometry's bounding box to auto-detect width and height.
3. You can override width/height via the options parameter.

The `return this` enables method chaining: `group.add(plane1).add(plane2)`.

---

### 4.2 Layout Algorithm

The `update()` method computes positions for all children. Here's the step-by-step flow:

```
update() called
    |
    v
Update nested FlexGroups (recursive)
    |
    v
Determine main axis (row = X, column = Y)
    |
    v
_buildLines() -- split children into lines (if wrapping)
    |
    v
For each line:
    |-- _justify() -- compute main-axis positions
    |-- _align()   -- compute cross-axis offset per child
    |-- _applyPosition() -- set final world position
    |
    v
Cache total size in _cachedSize
```

#### Step 1: Build lines

```javascript
_buildLines(isRow) {
  if (!this.wrap) return [this.children];

  const containerMain =
    this.maxMainSize || (isRow ? this.sizes.width : this.sizes.height);
  const lines = [];
  let currentLine = [];
  let currentMainSize = 0;

  for (const entry of this.children) {
    const itemMain = isRow ? entry.width : entry.height;

    if (
      currentLine.length > 0 &&
      currentMainSize + this.gap + itemMain > containerMain
    ) {
      lines.push(currentLine);
      currentLine = [entry];
      currentMainSize = itemMain;
    } else {
      if (currentLine.length > 0) currentMainSize += this.gap;
      currentMainSize += itemMain;
      currentLine.push(entry);
    }
  }

  if (currentLine.length > 0) lines.push(currentLine);
  return lines;
}
```

If `wrap` is false (the default), all children go into a single line. If `wrap` is true, children are split into multiple lines when the accumulated main-axis size exceeds the container width.

Think of it like text wrapping: when a word doesn't fit on the current line, it moves to the next one.

#### Step 2: Justify (main axis distribution)

The `_justify()` method takes an array of item sizes and a container size, and returns an array of positions (the left/top edge of each item).

**`flex-start`** (default): Items start at position 0, separated by `gap`:

```
|[A]--gap--[B]--gap--[C]                              |
```

```javascript
case "flex-start":
default: {
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    positions.push(cursor);
    cursor += sizes[i] + this.gap;
  }
  break;
}
```

**`flex-end`**: Items pushed to the end:

```
|                              [A]--gap--[B]--gap--[C]|
```

```javascript
case "flex-end": {
  let cursor = freeSpace;  // freeSpace = container - content - gaps
  for (let i = 0; i < n; i++) {
    positions.push(cursor);
    cursor += sizes[i] + this.gap;
  }
  break;
}
```

**`center`**: Items centered:

```
|              [A]--gap--[B]--gap--[C]                |
```

```javascript
case "center": {
  let cursor = freeSpace / 2;
  for (let i = 0; i < n; i++) {
    positions.push(cursor);
    cursor += sizes[i] + this.gap;
  }
  break;
}
```

**`space-between`**: Items spread across container, first at start, last at end:

```
|[A]           [B]           [C]|
```

```javascript
case "space-between": {
  if (n === 1) { positions.push(0); break; }
  const spaceBetween = (containerSize - totalContent) / (n - 1);
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    positions.push(cursor);
    cursor += sizes[i] + spaceBetween;
  }
  break;
}
```

**`space-around`**: Equal space around each item (half-space at edges):

```
|  [A]      [B]      [C]  |
```

```javascript
case "space-around": {
  const spaceAround = (containerSize - totalContent) / n;
  let cursor = spaceAround / 2;
  for (let i = 0; i < n; i++) {
    positions.push(cursor);
    cursor += sizes[i] + spaceAround;
  }
  break;
}
```

**`space-evenly`**: Equal space between items AND at edges:

```
|   [A]   [B]   [C]   |
```

```javascript
case "space-evenly": {
  const spaceEvenly = (containerSize - totalContent) / (n + 1);
  let cursor = spaceEvenly;
  for (let i = 0; i < n; i++) {
    positions.push(cursor);
    cursor += sizes[i] + spaceEvenly;
  }
  break;
}
```

**Key variable: `freeSpace`**

```javascript
const totalContent = sizes.reduce((a, b) => a + b, 0);
const totalGap = this.gap * (n - 1);
const freeSpace = containerSize - totalContent - totalGap;
```

`freeSpace` is the leftover space after placing all items with their gaps. The justify mode decides how to distribute this free space.

#### Step 3: Align (cross axis)

```javascript
_align(itemCross, lineCross) {
  switch (this.align) {
    case "flex-end":
      return lineCross - itemCross;
    case "center":
      return (lineCross - itemCross) / 2;
    case "flex-start":
    default:
      return 0;
  }
}
```

`lineCross` is the height of the tallest item in the line (for row direction) or the widest (for column). Each item gets an offset within the line:

- `flex-start`: offset = 0 (top/left of line)
- `center`: offset = half the difference
- `flex-end`: offset = full difference (bottom/right of line)

---

### 4.3 Position Mapping

**The critical concept:** The layout algorithm computes positions in a "top-left origin" space (like DOM), but Three.js uses a "center origin" space. The `_applyPosition` method converts between them.

```javascript
_applyPosition(entry, mainPos, crossPos, isRow) {
  let x, y;

  if (isRow) {
    x = this.anchor.x + mainPos + entry.width / 2;
    y = this.anchor.y - crossPos - entry.height / 2;
  } else {
    x = this.anchor.x + crossPos + entry.width / 2;
    y = this.anchor.y - mainPos - entry.height / 2;
  }

  const z = this.zIndex + entry.zIndex;

  if (entry.child instanceof FlexGroup) {
    entry.child.anchor = { x: x - entry.width / 2, y: y + entry.height / 2 };
    entry.child.zIndex = z;
    entry.child.update();
  } else if (this._animating) {
    gsap.to(entry.child.position, {
      x, y, z,
      duration: this._animDuration,
      ease: this._animEase,
      overwrite: true,
    });
  } else {
    entry.child.position.set(x, y, z);
  }
}
```

**Row direction formula:**

```
x = anchor.x + mainPos + width/2
y = anchor.y - crossPos - height/2
```

- `anchor.x + mainPos` gives the left edge in world space
- `+ width/2` moves to the center (Three.js positions meshes at their center)
- `anchor.y - crossPos` starts from the top and moves down
- `- height/2` moves to the center vertically

**Column direction formula:**

```
x = anchor.x + crossPos + width/2
y = anchor.y - mainPos - height/2
```

Same logic, but main axis is now vertical (Y) and cross axis is horizontal (X).

**Visual example (row, anchor at top-left of viewport):**

```
anchor = (-600, 400)   (top-left of a 1200x800 viewport)
mainPos = 0            (first item)
entry = { width: 200, height: 150 }

x = -600 + 0 + 100 = -500
y =  400 - 0 - 75  =  325

The mesh center is at (-500, 325), meaning its left edge is at -600
and its top edge is at 400 -- exactly at the anchor point.
```

**Three branches in _applyPosition:**

1. **Nested FlexGroup**: Sets the child group's `anchor` (top-left corner) and `zIndex`, then calls `update()` recursively.
2. **Animating mesh**: Uses `gsap.to()` to smoothly move the mesh to its new position.
3. **Static mesh**: Directly sets `position.set(x, y, z)` for instant positioning.

---

### 4.4 Nesting

FlexGroups can contain other FlexGroups as children. This is how you build complex layouts.

**Example from DefaultScene:**

```javascript
// A column group with 2 small planes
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

// A row group that contains 3 planes AND the column group
this.mainRow = new FlexGroup({
  direction: "row",
  justify: "center",
  align: "flex-start",
  gap: 16,
  anchor: { x: -this.experience.sizes.width / 2, y: 100 },
});
this.mainRow.add(this.plane1.mesh);
this.mainRow.add(this.nestedCol);     // nested FlexGroup as a child
this.mainRow.add(this.plane2.mesh, { zIndex: 1 });
this.mainRow.add(this.plane3.mesh);

this.mainRow.update();
```

**How nesting works internally:**

1. When `mainRow.add(this.nestedCol)` is called, the parent detects that `nestedCol` is a `FlexGroup` (not a mesh). It calls `nestedCol.update()` and `nestedCol.getSize()` to learn its computed dimensions.

2. During `mainRow.update()`, when `_applyPosition` encounters a nested FlexGroup child, it does NOT set `position` (FlexGroups aren't meshes). Instead it sets the child's `anchor` to the top-left corner of its allocated space:

```javascript
entry.child.anchor = { x: x - entry.width / 2, y: y + entry.height / 2 };
entry.child.zIndex = z;
entry.child.update();
```

3. The child FlexGroup then runs its own `update()`, positioning its own children relative to this new anchor.

**`_cachedSize`:**

After `update()` finishes, the total computed size is stored:

```javascript
this._cachedSize = isRow
  ? { width: totalMainSize, height: totalCrossSize }
  : { width: totalCrossSize, height: totalMainSize };
```

The parent reads this via `getSize()` to know how much space the nested group occupies.

---

## Part 5: DOM-to-3D Scroll Synchronization

### 5.1 The Scroll Bridge Pattern

The project uses invisible DOM sections to create a scrollable page, then maps the scroll position into Three.js to move 3D objects.

**Architecture:**

```
[React List.tsx]                    [Three.js ListScene.js]
     |                                      |
     |  <section> x 20                      |  FlexGroup with 20 Planes
     |  (invisible, create scroll height)   |  (visible on canvas)
     |                                      |
     |  window.addEventListener("scroll")   |
     |       |                              |
     |       +--- scrollY ------>  setScrollOffset(scrollY)
     |                                      |
     |                              anchor.y += scrollY
     |                              flexGroup.update()
```

**React side** (`List.tsx`):

```javascript
useEffect(() => {
  const handleScroll = () => {
    const scene = window.experience?.sceneManager?.currentScene;
    const offset = window.scrollY;
    scene?.setScrollOffset?.(offset);
  };

  window.addEventListener("scroll", handleScroll, { passive: true });
  return () => window.removeEventListener("scroll", handleScroll);
}, []);
```

The `{ passive: true }` option tells the browser this handler won't call `preventDefault()`, allowing smoother scrolling performance.

**Three.js side** (`ListScene.js`):

```javascript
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
```

The scene stores the scroll offset, recalculates the FlexGroup anchor, and calls `update()` to reposition all planes.

---

### 5.2 Scroll Math

**The `_recalcAnchor()` method:**

```javascript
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
```

#### Column mode

```
anchor.y = vh/2 + scrollY
```

- `vh/2` places the anchor at the top edge of the viewport (in Three.js, positive Y is up, and `vh/2` is the top).
- `+ scrollY` shifts the anchor upward as the user scrolls down. Since the FlexGroup's children hang downward from the anchor, this moves the entire column upward, revealing lower items.

```
anchor.x = -vw/2 + 256
```

This places the FlexGroup 256 pixels from the left edge of the viewport.

#### Row mode

```
anchor.x = -vw/2 + 40 - scrollX
```

- `-vw/2 + 40` starts 40 pixels from the left edge.
- `- scrollX` shifts the row leftward as the user scrolls. But since the page always scrolls vertically (see below), `scrollX` is actually set from `scrollY`.

```
anchor.y = planeH / 2
```

This vertically centers the planes. Since planes hang downward from the anchor, placing the anchor at `planeH/2` means the plane's center is at `y = 0` (the viewport center).

#### Why vertical scroll always works

A key design decision: the HTML sections are **always vertical**, even when the 3D layout is horizontal. The user always uses the mouse wheel / trackpad for natural vertical scrolling. In row mode, `setScrollOffset` receives `scrollY` but stores it as `scrollX`:

```javascript
if (this.flexGroup.direction === "row") {
  this.scrollX = offset;  // vertical scroll drives horizontal 3D movement
}
```

The section heights change to match the plane dimension on the main axis:

```jsx
<section className={isRow ? "h-[35vw]" : "h-[80vh]"} />
```

- Column: sections are `h-[80vh]` (matches plane height of `sizes.height * 0.8`)
- Row: sections are `h-[35vw]` (matches plane width of `sizes.width * 0.35`)

This ensures the scroll distance per item matches the 3D distance per item.

---

### 5.3 IntersectionObserver for Active Title

```javascript
useEffect(() => {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = Number(entry.target.getAttribute("data-id"));
          const item = listData.find((d) => d.id === id);
          if (item) setActiveTitle(item.title);
        }
      }
    },
    { threshold: 0.9 }
  );

  for (const section of sectionsRef.current) {
    if (section) observer.observe(section);
  }

  return () => observer.disconnect();
}, []);
```

**How it works:**

1. An `IntersectionObserver` watches all 20 `<section>` elements.
2. `threshold: 0.9` means the callback fires when a section is 90% visible in the viewport.
3. When a section crosses this threshold, the observer reads its `data-id` attribute, looks up the matching item in `listData`, and updates the `activeTitle` state.
4. The active title is displayed in a fixed overlay on the right side of the screen.

Each section has a `data-id` attribute matching the plane's id from `listData`:

```jsx
<section data-id={item.id} className={isRow ? "h-[35vw]" : "h-[80vh]"} />
```

---

## Part 6: GSAP Animation

### 6.1 Animated vs Instant Layout

**File:** `src/components/Experience/Utils/FlexGroup.js`

The `update()` method accepts animation parameters:

```javascript
update({ animate = false, duration = 0.8, ease = "power2.inOut" } = {}) {
  this._animating = animate;
  this._animDuration = duration;
  this._animEase = ease;

  // ... layout computation ...

  this._animating = false;
}
```

By default, `animate` is false. When called without arguments (during scroll or resize), positions are set instantly via `position.set(x, y, z)`.

When called with `{ animate: true }` (during direction toggle), `_applyPosition` uses GSAP:

```javascript
if (this._animating) {
  gsap.to(entry.child.position, {
    x, y, z,
    duration: this._animDuration,
    ease: this._animEase,
    overwrite: true,
  });
} else {
  entry.child.position.set(x, y, z);
}
```

**`gsap.to(target, vars)`**: Tweens the target's properties from their current values to the specified values over the given duration.

- `entry.child.position` is a `THREE.Vector3` with `.x`, `.y`, `.z` properties. GSAP animates each property individually.
- `ease: "power2.inOut"` creates a smooth acceleration/deceleration curve.
- `overwrite: true` kills any existing tweens on the same target, preventing conflicts when `update()` is called rapidly.

**When animation is used vs not:**

| Caller | Animated? | Why |
|--------|-----------|-----|
| `resize()` via Experience | No | Instant repositioning needed |
| `setScrollOffset()` | No | Must track scroll position exactly |
| `toggleDirection()` | Yes | Smooth visual transition |

---

## Part 7: Direction Toggle and Scroll Preservation

### 7.1 toggleDirection Logic

**File:** `src/components/Experience/Scenes/List/ListScene.js`

This method handles switching between column and row layout while keeping the same item visible:

```javascript
toggleDirection() {
  const wasRow = this.flexGroup.direction === "row";
  const oldScroll = wasRow ? this.scrollX : this.scrollY;
  const children = this.flexGroup.children;
  const gap = this.flexGroup.gap;

  // Step 1: Find which item is currently visible
  const oldStride = wasRow
    ? (children[0]?.width || 0) + gap
    : (children[0]?.height || 0) + gap;
  const visibleIndex = oldStride > 0 ? Math.round(oldScroll / oldStride) : 0;

  // Step 2: Flip the direction
  this.flexGroup.direction = wasRow ? "column" : "row";
  const isRow = this.flexGroup.direction === "row";

  // Step 3: Compute the equivalent scroll in the new direction
  const newStride = isRow
    ? (children[0]?.width || 0) + gap
    : (children[0]?.height || 0) + gap;
  const newScroll = visibleIndex * newStride;

  // Step 4: Update scroll offsets and anchor
  this.scrollX = isRow ? newScroll : 0;
  this.scrollY = isRow ? 0 : newScroll;
  this._recalcAnchor();

  // Step 5: Animate the transition
  this._isAnimating = true;
  const dur = 0.8;
  this.flexGroup.update({ animate: true, duration: dur, ease: "power2.inOut" });
  gsap.delayedCall(dur, () => { this._isAnimating = false; });

  return visibleIndex;
}
```

**The "stride" concept:**

A stride is the distance one item occupies along the main axis, including the gap:

```
stride = itemSize + gap
```

If the user has scrolled 2100 pixels and each item's stride is 700 pixels:

```
visibleIndex = Math.round(2100 / 700) = 3
```

Item 3 is in view. After toggling direction, we compute the new stride (item width + gap in row mode, or item height + gap in column mode) and set the new scroll to `3 * newStride`. This positions the same item in view.

---

### 7.2 React Side of the Toggle

**File:** `src/components/List.tsx`

```javascript
const handleToggleDirection = useCallback(() => {
  const scene = window.experience?.sceneManager?.currentScene;
  const idx = scene?.toggleDirection?.() ?? 0;

  const newDir = scene?.flexGroup?.direction;
  if (newDir === "column" || newDir === "row") {
    dirRef.current = newDir;
    setDirection(newDir);
  }

  requestAnimationFrame(() => {
    const section = sectionsRef.current[idx];
    if (section) {
      window.scrollTo({
        left: 0,
        top: section.offsetTop,
        behavior: "instant",
      });
    }
  });
}, []);
```

**Step by step:**

1. Call `scene.toggleDirection()` which returns the `visibleIndex`.
2. Read the new direction from the FlexGroup and update React state (this re-renders the sections with the correct height class).
3. Use `requestAnimationFrame` to wait one frame for React to re-render the DOM with new section heights.
4. Scroll the page to the section at `visibleIndex` using `section.offsetTop`. This ensures the DOM scroll position matches the 3D anchor offset.

**Why `behavior: "instant"`?** The 3D animation is handled by GSAP. If the DOM also animated its scroll, the two animations would conflict. Instant scrolling keeps the DOM aligned with the 3D state immediately.

**The `dirRef` pattern:**

```javascript
const [direction, setDirection] = useState("column");
const dirRef = useRef("column");
```

Both a state and a ref track the direction. The state (`direction`) triggers re-renders. The ref (`dirRef`) is used inside event handlers (like the scroll handler) that would otherwise capture a stale closure value. Refs always hold the latest value without needing the handler to be re-created.

---

### 7.3 Animation Guard

```javascript
// In toggleDirection():
this._isAnimating = true;
const dur = 0.8;
this.flexGroup.update({ animate: true, duration: dur, ease: "power2.inOut" });
gsap.delayedCall(dur, () => { this._isAnimating = false; });
```

```javascript
// In setScrollOffset():
setScrollOffset(offset) {
  if (this._isAnimating) return;  // guard
  // ...
}
```

During the 0.8-second GSAP animation, if the user scrolls, `setScrollOffset` would call `flexGroup.update()` and teleport planes to new positions, breaking the animation.

The `_isAnimating` flag prevents this. `setScrollOffset` simply returns early while the animation is in progress. After the animation duration, `gsap.delayedCall` clears the flag, and scroll sync resumes.

`gsap.delayedCall` is like `setTimeout` but synchronized with GSAP's internal ticker, making it more reliable for coordinating with GSAP animations.

---

## Exercises

Progressive exercises to help you rebuild this system from scratch. Each level builds on the previous one.

### Level 1 -- Foundations (no FlexGroup yet)

#### Exercise 1: Hello Ortho

**Goal:** Set up a Next.js project with Three.js and render a single plane using an OrthographicCamera.

**Steps:**

1. Create a new Next.js project (`npx create-next-app@latest`).
2. Install `three` and `@types/three`.
3. Create a client component that mounts a `<canvas>` element.
4. In a `useEffect`, create a `THREE.OrthographicCamera` with frustum matching the viewport dimensions (`left = -width/2`, `right = width/2`, etc.).
5. Create a `THREE.WebGLRenderer` attached to the canvas.
6. Create a `THREE.PlaneGeometry(200, 200)` with a colored `MeshBasicMaterial`.
7. Add the mesh to a `THREE.Scene` and render it.
8. The plane should appear centered on screen (at position 0, 0, 0).
9. Add a `resize` event listener that updates the camera frustum and renderer size. The plane should stay centered after resize.

**Success criteria:** A 200x200 colored square at the center of the screen. It stays centered when you resize the window.

**Hints:**
- The camera needs `updateProjectionMatrix()` after changing frustum values.
- Position the camera at `z = 1000` and call `lookAt(0, 0, 0)`.
- Use `requestAnimationFrame` for the render loop.

---

#### Exercise 2: EventEmitter from scratch

**Goal:** Write a pub/sub system and use it for resize handling.

**Steps:**

1. Create an `EventEmitter` class with three methods:
   - `on(name, callback)` -- stores the callback for the event name
   - `off(name)` -- removes all callbacks for the event name
   - `trigger(name, args)` -- calls all callbacks registered for the event name
2. Create a `Sizes` class that extends `EventEmitter`:
   - Stores `width`, `height`, `pixelRatio`
   - Listens to `window.resize` and fires `trigger("resize")`
3. In your main app, create a `Sizes` instance and subscribe to its `"resize"` event. Log the new width and height to the console on every resize.

**Success criteria:** Console logs the new dimensions every time you resize the window.

**Bonus:** Add namespace support (e.g., `"resize.myComponent"`) so you can unsubscribe specific listeners without removing all of them.

---

#### Exercise 3: Scene switcher

**Goal:** Build a scene management system that can switch between two scenes.

**Steps:**

1. Create a `Scene` base class:
   - Constructor creates a `THREE.Scene` and adds the camera to it
   - Provides `init()`, `update()`, and `destroy()` methods
   - `destroy()` traverses the scene and disposes all geometries and materials
2. Create two scene subclasses:
   - `RedScene` -- adds a red 200x200 plane at center
   - `BlueScene` -- adds a blue 300x150 plane at center
3. Create a `SceneManager` class:
   - Holds a reference to the current scene
   - `setScene(SceneClass)` -- destroys the current scene, creates a new one, calls `init()`
4. Add a DOM button that switches between the two scenes.
5. Verify that switching scenes doesn't leak memory (old geometries/materials are disposed).

**Success criteria:** Clicking the button swaps between a red and blue plane. No console warnings about memory leaks.

---

### Level 2 -- FlexGroup basics

#### Exercise 4: Row layout

**Goal:** Build a minimal FlexGroup that positions items in a row.

**Steps:**

1. Create a `FlexGroup` class with these options: `direction` (only "row" for now), `gap`, `anchor`.
2. Implement `add(child)` -- reads the child mesh's geometry bounding box to get width/height.
3. Implement `update()`:
   - For each child, compute its X position: `cursor`, then `cursor += width + gap`
   - Convert to Three.js coordinates: `x = anchor.x + cursor + width/2`, `y = anchor.y - height/2`
   - Set `child.position.set(x, y, 0)`
4. Create 4 colored planes (each 150x100) and add them to a FlexGroup with `gap: 20`.
5. Call `update()` and verify they appear in a row.
6. Add auto-resize: register the FlexGroup somewhere so `update()` is called on window resize.

**Success criteria:** 4 planes in a horizontal row with 20px gaps. They reposition correctly on resize.

---

#### Exercise 5: Add justify modes

**Goal:** Implement `center` and `space-between` justify modes.

**Steps:**

1. In your `_justify()` method, compute `freeSpace = containerSize - totalContent - totalGaps`.
2. Implement `"center"`: start the cursor at `freeSpace / 2`.
3. Implement `"space-between"`: spread items so first is at 0, last is at the end, equal space between.
4. Add a way to switch between justify modes at runtime (buttons, lil-gui dropdown, or keyboard).
5. When the mode changes, call `flexGroup.update()`.

**Success criteria:** You can switch between `flex-start`, `center`, and `space-between` and see the planes reposition instantly.

---

#### Exercise 6: Column + align

**Goal:** Add column direction and cross-axis alignment.

**Steps:**

1. Modify your layout code to support `direction: "column"`:
   - In column mode, the main axis is Y (vertical) and the cross axis is X (horizontal).
   - Main formula becomes: `y = anchor.y - mainPos - height/2`, `x = anchor.x + crossPos + width/2`
2. Implement `_align()` with 3 modes:
   - `"flex-start"`: offset = 0
   - `"center"`: offset = (lineCross - itemCross) / 2
   - `"flex-end"`: offset = lineCross - itemCross
3. Create 3 planes with different widths (e.g., 200, 150, 100) in a column with `align: "center"`.

**Success criteria:** 3 planes stacked vertically, horizontally centered relative to the widest one.

---

#### Exercise 7: Nesting

**Goal:** Make FlexGroup accept other FlexGroups as children.

**Steps:**

1. In `add()`, detect if the child is a `FlexGroup` instance. If so, call `child.update()` and `child.getSize()` to get its dimensions.
2. Implement `getSize()` -- returns `_cachedSize` which is computed at the end of `update()`.
3. In `_applyPosition()`, when the child is a FlexGroup, set its `anchor` instead of setting `position`. Then call `child.update()`.
4. Build this layout:
   - Main row with 3 planes
   - A nested column group with 2 smaller planes
   - The column group sits between plane 1 and plane 2 in the row

**Success criteria:** The nested column group is treated as a single item in the row, with its children positioned correctly inside it.

---

### Level 3 -- Scroll sync

#### Exercise 8: Vertical scroll sync

**Goal:** Sync page scroll with 3D plane positions.

**Steps:**

1. Create a React component with 10 invisible `<section>` elements, each `h-[100vh]`.
2. Create 10 planes in a column FlexGroup in Three.js.
3. Set the FlexGroup anchor to `{ x: -vw/2 + 200, y: vh/2 }` (left side, top of viewport).
4. Add a scroll event listener that reads `window.scrollY` and calls a `setScrollOffset(scrollY)` method on the scene.
5. In `setScrollOffset`, update `anchor.y = vh/2 + scrollY`, then call `flexGroup.update()`.
6. Match the section height to the plane height so one scroll-section = one plane.

**Success criteria:** Scrolling the page smoothly moves the 3D planes upward. Each scroll section corresponds to one plane.

---

#### Exercise 9: Active item detection

**Goal:** Detect which item is currently in view and display its title.

**Steps:**

1. Give each section a `data-id` attribute.
2. Create an `IntersectionObserver` with `threshold: 0.6` (item is 60% visible).
3. When a section crosses the threshold, find its matching data item and update a React state.
4. Render the active title in a `position: fixed` overlay.

**Success criteria:** As you scroll, the title updates to show the current item's name.

---

### Level 4 -- Animation + direction toggle

#### Exercise 10: GSAP position animation

**Goal:** Add GSAP-powered smooth transitions to your FlexGroup.

**Steps:**

1. Install `gsap`.
2. Modify `update()` to accept `{ animate, duration, ease }` parameters.
3. Store these as `this._animating`, `this._animDuration`, `this._animEase`.
4. In `_applyPosition`, when `this._animating` is true, use `gsap.to(child.position, { x, y, z, duration, ease, overwrite: true })` instead of `position.set()`.
5. Reset `this._animating = false` at the end of `update()`.
6. Test by changing the justify mode with `update({ animate: true, duration: 0.6 })`.

**Success criteria:** Changing the justify mode causes planes to glide smoothly to their new positions instead of teleporting.

---

#### Exercise 11: Direction toggle

**Goal:** Add a button that toggles between column and row layout with animation.

**Steps:**

1. Add a `toggleDirection()` method to your scene class.
2. Flip `this.flexGroup.direction` between `"column"` and `"row"`.
3. Recalculate the anchor:
   - Column: `anchor = { x: -vw/2 + padding, y: vh/2 }`
   - Row: `anchor = { x: -vw/2 + padding, y: planeHeight/2 }` (vertically centered)
4. Call `this.flexGroup.update({ animate: true, duration: 0.8, ease: "power2.inOut" })`.
5. Add a DOM button that calls `toggleDirection()`.

**Success criteria:** Clicking the button smoothly animates all planes from vertical to horizontal layout and back.

---

#### Exercise 12: Scroll axis mapping

**Goal:** Make vertical scroll work for both column and row directions.

**Steps:**

1. Keep the HTML sections always in a vertical column layout.
2. In `setScrollOffset(offset)`:
   - Column mode: set `anchor.y = vh/2 + offset`
   - Row mode: set `anchor.x = -vw/2 + padding - offset`
3. Change section heights based on direction:
   - Column: section height matches plane height
   - Row: section height matches plane width
4. After toggling direction, update the React state so sections re-render with new heights.

**Success criteria:** The mouse wheel always scrolls vertically. In column mode it moves planes up/down. In row mode it moves planes left/right.

---

### Level 5 -- Polish

#### Exercise 13: Preserve scroll position

**Goal:** When toggling direction, keep the same item visible.

**Steps:**

1. Before toggling, compute which item is visible:
   - `stride = (itemSize + gap)` on the old main axis
   - `visibleIndex = Math.round(oldScroll / stride)`
2. After toggling, compute the new scroll:
   - `newStride = (itemSize + gap)` on the new main axis
   - `newScroll = visibleIndex * newStride`
3. Set `scrollX`/`scrollY` to the new values, recalculate anchor.
4. Return `visibleIndex` to the React side.
5. In React, use `requestAnimationFrame` then `window.scrollTo({ top: section.offsetTop })` to scroll the DOM to the matching section.

**Success criteria:** If you're viewing item 7 in column mode and toggle to row, item 7 is still in view after the animation.

---

#### Exercise 14: Animation guard

**Goal:** Prevent scroll events from breaking GSAP animations.

**Steps:**

1. Add an `_isAnimating` flag (boolean, defaults to `false`).
2. In `toggleDirection()`, set `_isAnimating = true` before calling `update({ animate: true })`.
3. Use `gsap.delayedCall(duration, () => { this._isAnimating = false })` to clear the flag after the animation ends.
4. In `setScrollOffset()`, add `if (this._isAnimating) return;` at the top.

**Success criteria:** Scrolling during the toggle animation doesn't interrupt the smooth transition. Scrolling resumes normally after the animation completes.

---

#### Exercise 15: Full rebuild

**Goal:** Rebuild the entire system from an empty Next.js project without looking at the source code.

**Rules:**
- Start with `npx create-next-app@latest`
- Install only: `three`, `@types/three`, `gsap`
- Use this documentation as your only reference
- Build each system in order: EventEmitter -> Sizes/Time -> Experience -> Camera -> Scene/SceneManager -> Plane -> FlexGroup -> ListScene -> List.tsx -> scroll sync -> GSAP animation -> direction toggle -> scroll preservation

**Success criteria:** A fully working app with:
- 20 colored planes in a column FlexGroup
- Scroll sync between DOM and 3D
- Active title overlay with IntersectionObserver
- Column/row toggle with GSAP animation
- Scroll position preserved on toggle
- Animation guard preventing scroll interruption

---

## Quick Reference: File Map

```
src/
├── app/
│   ├── page.tsx                        # Entry point: renders ThreeCanvas + List
│   ├── layout.tsx                      # Next.js root layout
│   └── globals.css                     # Global styles (Tailwind)
│
├── components/
│   ├── List.tsx                        # React scroll sections + toggle + overlay
│   │
│   ├── three/
│   │   └── ThreeCanvas.tsx             # Mounts canvas, creates Experience singleton
│   │
│   └── Experience/
│       ├── Experience.js               # Singleton hub: Camera, Renderer, Scenes, Utils
│       ├── Camera.js                   # OrthographicCamera (1 unit = 1 pixel)
│       ├── Renderer.js                 # WebGLRenderer wrapper
│       │
│       ├── Scenes/
│       │   ├── Scene.js                # Base class with THREE.Scene + lifecycle
│       │   ├── SceneManager.js         # Scene switching + debug UI
│       │   ├── Default/
│       │   │   ├── DefaultScene.js     # Demo: row + nested column FlexGroups
│       │   │   └── Plane/
│       │   │       └── Plane.js        # Reusable colored plane mesh
│       │   └── List/
│       │       └── ListScene.js        # 20 planes + scroll sync + direction toggle
│       │
│       └── Utils/
│           ├── EventEmitter.js         # Pub/sub with namespace support
│           ├── Sizes.js                # Viewport dimensions + resize event
│           ├── Time.js                 # RAF loop + tick event
│           ├── FlexGroup.js            # CSS Flexbox layout engine for Three.js
│           ├── Debug.js                # lil-gui integration
│           └── Resources.js            # Asset loader
│
└── data/
    └── listData.js                     # 20 items: { id, color, title }
```

## Quick Reference: Data Flow

```
window resize
    -> Sizes.trigger("resize")
    -> Experience.resize()
        -> Camera.resize()       (update frustum)
        -> Renderer.resize()     (update canvas size)
        -> FlexGroup.update()    (recompute all layouts)

every frame
    -> Time.trigger("tick")
    -> Experience.update()
        -> SceneManager.update() -> currentScene.update()
        -> Camera.update()
        -> Renderer.update(scene)  (render to canvas)

user scrolls
    -> List.tsx scroll handler
    -> window.experience.sceneManager.currentScene.setScrollOffset(scrollY)
        -> update anchor
        -> FlexGroup.update()  (reposition planes)

user clicks toggle
    -> List.tsx handleToggleDirection()
    -> scene.toggleDirection()
        -> compute visibleIndex
        -> flip direction
        -> compute new scroll
        -> FlexGroup.update({ animate: true })
        -> return visibleIndex
    -> React scrollTo(section[visibleIndex])
```
