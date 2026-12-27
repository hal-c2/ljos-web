// ShaderItem and Capture: an item painted by a shader of Ljós's, and the
// picture of an item a shader samples (ljos-ui's `ljos_quick/src/
// shader_effect/item.rs` and its docs are the specification).
//
// What a page is given of a shader is the `.ljsh` the build made of it
// (`qmlc --shader`, `vite.js`): both stages as WGSL and as GLSL ES 3.00,
// and where each uniform is in the one buffer they read. So a browser
// compiles only the stages, on WebGPU from the WGSL and, where a browser
// has none, on WebGL 2 from the GLSL; with neither, the item's `state`
// says so.
//
// Each item draws on one surface its backend keeps for every item, and
// the picture is handed to a canvas of the item's own where the item is
// (`paper.js`): the page draws everything else, the canvas only this.
//
// This module is loaded only by a page that uses one of the two: nothing
// here runs, or is styled, before an item is made.
import { onCleanup } from "solid-js";
import { signal, untrack } from "#kernel";
import { guardedFetch, kept as keptFor } from "../../guard.js";
import { awaited, defineType, effect, flush, located, slot } from "../../object.ts";
import { Rect, Size } from "../../QtQml/values.ts";
import { Canvas } from "../../QtQuick/Canvas.js";
import { Color, color } from "../../QtQuick/color.ts";
import { pictured } from "../../QtQuick/drawings.js";
import { drawnAsNamed as shown } from "../../QtQuick/drawn.ts";
import { Image } from "../../QtQuick/Image.js";
import { Item } from "../../QtQuick/Item.js";
import { paper as paperOf } from "../../paper.js";

// What the painter writes of the item itself: the `ljos` block of a WGSL
// file (`ljos_shader`'s MATRIX_MEMBER, OPACITY_MEMBER, SIZE_MEMBER).
const MATRIX = "qt_Matrix";
const OPACITY = "qt_Opacity";
const SIZE = "ljos.size";
// What `.ljsh` files this page reads say they are (ljos_shader's FORMAT).
const FORMAT = 2;

// Where a shader is, as a message says it: an address the build made of
// the file holds the whole of it.
const named = (url) => (url.startsWith("data:") ? "the shader the build gave" : url);

// A `.ljsh` by its address: `null` while it is fetched, then its stages or
// why there are none. A shader named at run time by its source is fetched
// as the `.ljsh` beside it: a page compiles no WGSL of its own.
const artifacts = keptFor();
function artifact(url) {
  const at = url.startsWith("data:") || /\.ljsh(?:[?#]|$)/.test(url) ? url : `${url}.ljsh`;
  const known = artifacts(at);
  let record = known.get(url);
  if (record) return record.state();
  const [state, setState] = signal(null);
  known.set(url, (record = { state }));
  const took = (text) => {
    let read;
    try {
      read = JSON.parse(text);
    } catch {
      return setState({ error: `${named(url)} is no .ljsh: run the build again` });
    }
    if (typeof read?.error === "string") return setState({ error: read.error });
    if (read?.format !== FORMAT) return setState({ error: `${named(url)} was made by another version of Ljós (format ${read?.format}, not ${FORMAT}); build it again` });
    const vertex = read.stages?.find((stage) => stage.stage === "Vertex");
    const fragment = read.stages?.find((stage) => stage.stage === "Fragment");
    if (!vertex || !fragment) return setState({ error: `${named(url)} holds no shader` });
    setState({ program: described(vertex, fragment) });
  };
  if (url.startsWith("data:")) took(decodeURIComponent(url.slice(url.indexOf(",") + 1)));
  else {
    awaited(
      guardedFetch(at)
        .then((answer) => (answer.ok ? answer.text() : Promise.reject(new Error(`${answer.status}`))))
        .then(took, (error) =>
          setState({
            error:
              at === url
                ? `${at} could not be read: ${error.message}`
                : `${url} has no .ljsh beside it (${error.message}): a page compiles no shader source, so import the file (\`import "x.wgsl" as X\`) or give its .ljsh, as \`ljos shaders\` writes it`,
          }),
        )
        .then(() => flush()),
    );
  }
  return record.state();
}

// What both stages read, as ljos_shader's `Program` says it: each block a
// range of one buffer, by group and binding; the GL binding point of each
// its place among them; a texture unit for each texture by name.
function described(vertex, fragment) {
  const blocks = [...vertex.blocks, ...fragment.blocks];
  const ranges = [];
  for (const block of blocks) {
    const range = ranges.find((range) => range.group === block.group && range.binding === block.binding);
    if (range) range.size = Math.max(range.size, block.size);
    else ranges.push({ group: block.group, binding: block.binding, offset: block.offset, size: block.size });
  }
  ranges.sort((a, b) => a.group - b.group || a.binding - b.binding);
  ranges.forEach((range, point) => (range.point = point));
  const members = [];
  for (const block of blocks) {
    for (const member of block.members) {
      if (!members.some((known) => known.offset === member.offset && known.name === member.name)) members.push(member);
    }
  }
  const samplers = [...vertex.samplers, ...fragment.samplers];
  const textures = [...new Set(samplers.map((sampler) => sampler.name))];
  const size = Math.max(16, ...ranges.map((range) => range.offset + range.size));
  return { vertex, fragment, ranges, members, samplers, textures, size, key: `${vertex.wgsl}\0${fragment.wgsl}\0${vertex.es300}\0${fragment.es300}` };
}

// A value as the numbers a uniform of `type` takes: a colour premultiplied,
// as the native painter gives it; a matrix column by column.
function numbers(value, type) {
  if (type === "Float" || type === "Int" || type === "Uint") return [scalar(value)];
  if (type?.Vec || type?.IVec) {
    const count = type.Vec ?? type.IVec;
    let all;
    if (typeof value === "string" || value instanceof Color) {
      const { r, g, b, a } = color(value);
      all = [r * a, g * a, b * a, a];
    } else if (value && typeof value === "object") {
      all = ["x", "y", "z", "w", "width", "height"].filter((key) => typeof value[key] === "number").map((key) => value[key]);
    } else all = [scalar(value)];
    while (all.length < count) all.push(0);
    return all.slice(0, count);
  }
  if (type?.Mat) {
    const { columns, rows } = type.Mat;
    const cells = [];
    for (let column = 1; column <= columns; column++) {
      for (let row = 1; row <= rows; row++) cells.push(value?.[`m${row}${column}`] ?? (row === column ? 1 : 0));
    }
    return cells;
  }
  return [];
}
const scalar = (value) => (typeof value === "number" || typeof value === "boolean" ? Number(value) : 0);

// `values` of `member` into `buffer` as std140 lays it out: a matrix's
// columns each four floats apart.
function write(view, member, values) {
  const { offset, ty } = member;
  if (ty?.Mat) {
    const { columns, rows } = ty.Mat;
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) view.setFloat32(offset + 16 * column + 4 * row, values[column * rows + row] ?? 0, true);
    }
    return;
  }
  const whole = ty === "Int" || ty?.IVec ? "setInt32" : ty === "Uint" ? "setUint32" : "setFloat32";
  values.forEach((value, at) => view[whole](offset + 4 * at, whole === "setFloat32" ? value : Math.trunc(value), true));
}

// The item as a grid of triangles, as ljos_render's `grid_for` makes it:
// each corner where it is in the item, (x, y, 0, 1), and in the texture,
// (u, v); each cell two triangles clockwise on the screen.
function gridOf(across, down, width, height) {
  const corners = [];
  for (let row = 0; row <= down; row++) {
    for (let column = 0; column <= across; column++) {
      const u = column / across;
      const v = row / down;
      corners.push(u * width, v * height, 0, 1, u, v);
    }
  }
  const order = [];
  const at = (column, row) => row * (across + 1) + column;
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) {
      const [tl, tr, bl, br] = [at(column, row), at(column + 1, row), at(column, row + 1), at(column + 1, row + 1)];
      order.push(tl, tr, bl, tr, br, bl);
    }
  }
  return { corners: new Float32Array(corners), order: new Uint32Array(order) };
}

// The item's own place to clip space, y up: what `qt_Matrix` is where the
// item is the whole of what is drawn.
const placed = (width, height) => [2 / (width || 1), 0, 0, 0, 0, -2 / (height || 1), 0, 0, 0, 0, 1, 0, -1, 1, 0, 1];

// A picture of `element`, and of each half of it down to a pixel, for a
// texture that is sampled smaller than it is.
function* levels(element, width, height) {
  let source = element;
  for (let level = 0; ; level++) {
    yield { source, width, height, level };
    if (width === 1 && height === 1) return;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
    const smaller = new OffscreenCanvas(width, height);
    smaller.getContext("2d").drawImage(source, 0, 0, width, height);
    source = smaller;
  }
}
const levelCount = (width, height) => Math.floor(Math.log2(Math.max(width, height))) + 1;
const sizeOf = (element) => [element.naturalWidth || element.width || 0, element.naturalHeight || element.height || 0];

// The GPU a page draws shaders with: WebGPU where the browser has it,
// WebGL 2 where it has only that, `null` where it has neither. Asked once,
// and read as a signal: an item drawn before the answer is drawn again
// when it comes.
let chosen;
function backend() {
  if (!chosen) {
    const [state, setState] = signal(undefined);
    chosen = state;
    awaited(
      choose()
        .catch(() => null)
        .then((made) => {
          setState(() => made);
          flush();
        }),
    );
  }
  return chosen();
}
async function choose() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    const device = await adapter?.requestDevice();
    if (device) return webgpu(device);
  } catch {
    // No WebGPU this page can draw with: WebGL 2 is asked.
  }
  const surface = new OffscreenCanvas(1, 1);
  const gl = surface.getContext("webgl2", { antialias: false, premultipliedAlpha: true });
  return gl ? webgl(surface, gl) : null;
}

function webgpu(device) {
  const surface = new OffscreenCanvas(1, 1);
  const context = surface.getContext("webgpu");
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "premultiplied" });
  const empty = device.createTexture({ size: [1, 1], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const samplers = new Map();
  const sampler = (wrap, mipmap) => {
    const key = `${wrap} ${mipmap}`;
    let made = samplers.get(key);
    if (!made) {
      const mode = wrap === "repeat" ? "repeat" : "clamp-to-edge";
      made = device.createSampler({ addressModeU: mode, addressModeV: mode, magFilter: "linear", minFilter: "linear", mipmapFilter: mipmap ? "linear" : "nearest" });
      samplers.set(key, made);
    }
    return made;
  };
  return {
    name: "webgpu",
    // One pipeline for each shader, and each way it is blended and culled.
    async prepare(program, blending, cull) {
      // Each stage is a WGSL module of its own: a file's two are the same
      // text, but the default vertex stage and a Qt shader's are not.
      const modules = new Map();
      for (const { wgsl } of [program.vertex, program.fragment]) {
        if (modules.has(wgsl)) continue;
        const module = device.createShaderModule({ code: wgsl });
        const info = await module.getCompilationInfo();
        const errors = info.messages.filter((message) => message.type === "error");
        if (errors.length) return { log: errors.map((message) => `${message.lineNum}:${message.linePos}: ${message.message}`).join("\n") };
        modules.set(wgsl, module);
      }
      const groups = [];
      const entry = (group) => (groups[group] ??= new Map());
      const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
      for (const range of program.ranges) entry(range.group).set(range.binding, { binding: range.binding, visibility, buffer: { type: "uniform" } });
      for (const { texture: [group, binding], sampler: [sGroup, sBinding] } of program.samplers) {
        entry(group).set(binding, { binding, visibility, texture: { sampleType: "float", viewDimension: "2d" } });
        entry(sGroup).set(sBinding, { binding: sBinding, visibility, sampler: { type: "filtering" } });
      }
      const layouts = Array.from(groups, (entries) => device.createBindGroupLayout({ entries: [...(entries?.values() ?? [])] }));
      const blend = { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" } };
      device.pushErrorScope("validation");
      let pipeline;
      try {
        pipeline = await device.createRenderPipelineAsync({
          layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
          vertex: {
            module: modules.get(program.vertex.wgsl),
            entryPoint: program.vertex.entry,
            buffers: [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x2" }] }],
          },
          fragment: { module: modules.get(program.fragment.wgsl), entryPoint: program.fragment.entry, targets: [{ format, ...(blending ? { blend } : {}) }] },
          primitive: { topology: "triangle-list", frontFace: "ccw", cullMode: cull },
        });
      } catch (error) {
        await device.popErrorScope();
        return { log: error.message };
      }
      const failed = await device.popErrorScope();
      if (failed) return { log: failed.message };
      return { pipeline, layouts };
    },
    // What one item keeps between its pictures.
    held(program) {
      const buffer = device.createBuffer({ size: program.size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      return { buffer, textures: [], mesh: null };
    },
    draw(program, made, kept, { width, height, ratio, buffer, textures, across, down }) {
      if (surface.width !== Math.round(width * ratio)) surface.width = Math.round(width * ratio);
      if (surface.height !== Math.round(height * ratio)) surface.height = Math.round(height * ratio);
      device.queue.writeBuffer(kept.buffer, 0, buffer);
      const views = textures.map((given, unit) => {
        if (!given) return { view: empty.createView(), sampler: sampler("clamp", false) };
        const { element, wrap, mipmap, fresh } = given;
        const [w, h] = sizeOf(element);
        let held = kept.textures[unit];
        const count = mipmap ? levelCount(w, h) : 1;
        if (!held || held.width !== w || held.height !== h || held.count !== count) {
          held?.texture.destroy();
          const texture = device.createTexture({
            size: [w, h],
            mipLevelCount: count,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
          });
          held = kept.textures[unit] = { texture, width: w, height: h, count, element: null };
        }
        if (fresh || held.element !== element) {
          held.element = element;
          for (const { source, width: lw, height: lh, level } of mipmap ? levels(element, w, h) : [{ source: element, width: w, height: h, level: 0 }]) {
            device.queue.copyExternalImageToTexture({ source }, { texture: held.texture, mipLevel: level, premultipliedAlpha: true }, [lw, lh]);
          }
        }
        return { view: held.texture.createView(), sampler: sampler(wrap, mipmap) };
      });
      const groups = made.layouts.map((layout, group) => {
        const entries = [];
        for (const range of program.ranges) {
          if (range.group === group) entries.push({ binding: range.binding, resource: { buffer: kept.buffer, offset: range.offset, size: range.size } });
        }
        for (const { name, texture: [tGroup, tBinding], sampler: [sGroup, sBinding] } of program.samplers) {
          const { view, sampler } = views[program.textures.indexOf(name)];
          if (tGroup === group && !entries.some((entry) => entry.binding === tBinding)) entries.push({ binding: tBinding, resource: view });
          if (sGroup === group && !entries.some((entry) => entry.binding === sBinding)) entries.push({ binding: sBinding, resource: sampler });
        }
        return device.createBindGroup({ layout, entries });
      });
      const mesh = meshFor(kept, across, down, width, height, ({ corners, order }) => {
        const vertices = device.createBuffer({ size: corners.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        const indices = device.createBuffer({ size: order.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(vertices, 0, corners);
        device.queue.writeBuffer(indices, 0, order);
        return { vertices, indices, count: order.length, drop: () => (vertices.destroy(), indices.destroy()) };
      });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: [0, 0, 0, 0], loadOp: "clear", storeOp: "store" }],
      });
      pass.setPipeline(made.pipeline);
      groups.forEach((group, at) => pass.setBindGroup(at, group));
      pass.setVertexBuffer(0, mesh.vertices);
      pass.setIndexBuffer(mesh.indices, "uint32");
      pass.drawIndexed(mesh.count);
      pass.end();
      device.queue.submit([encoder.finish()]);
      return surface.transferToImageBitmap();
    },
    drop(kept) {
      kept.buffer.destroy();
      for (const held of kept.textures) held?.texture.destroy();
      kept.mesh?.drop();
    },
  };
}

function webgl(surface, gl) {
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const empty = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, empty);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const linked = new Map();
  return {
    name: "webgl2",
    async prepare(program) {
      // One GL program for a shader however it is blended and culled,
      // which GL sets as it draws.
      let made = linked.get(program.key);
      if (made) return made;
      const built = gl.createProgram();
      const logs = [];
      for (const [type, stage] of [
        [gl.VERTEX_SHADER, program.vertex],
        [gl.FRAGMENT_SHADER, program.fragment],
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, stage.es300);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) logs.push(gl.getShaderInfoLog(shader));
        gl.attachShader(built, shader);
        gl.deleteShader(shader);
      }
      // The names naga gives the vertex inputs at locations 0 and 1.
      gl.bindAttribLocation(built, 0, "_p2vs_location0");
      gl.bindAttribLocation(built, 1, "_p2vs_location1");
      gl.linkProgram(built);
      if (logs.length === 0 && !gl.getProgramParameter(built, gl.LINK_STATUS)) logs.push(gl.getProgramInfoLog(built));
      if (logs.length) {
        gl.deleteProgram(built);
        return { log: logs.join("\n") };
      }
      for (const block of [...program.vertex.blocks, ...program.fragment.blocks]) {
        const index = gl.getUniformBlockIndex(built, block.gl_name);
        const range = program.ranges.find((range) => range.group === block.group && range.binding === block.binding);
        if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(built, index, range.point);
      }
      gl.useProgram(built);
      for (const sampler of program.samplers) {
        const location = gl.getUniformLocation(built, sampler.gl_name);
        if (location) gl.uniform1i(location, program.textures.indexOf(sampler.name));
      }
      linked.set(program.key, (made = { program: built }));
      return made;
    },
    held() {
      return { buffer: gl.createBuffer(), textures: [], mesh: null };
    },
    draw(program, made, kept, { width, height, ratio, buffer, textures, across, down, blending, cull }) {
      const w = Math.round(width * ratio);
      const h = Math.round(height * ratio);
      if (surface.width !== w) surface.width = w;
      if (surface.height !== h) surface.height = h;
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(made.program);
      gl.bindBuffer(gl.UNIFORM_BUFFER, kept.buffer);
      gl.bufferData(gl.UNIFORM_BUFFER, buffer, gl.DYNAMIC_DRAW);
      for (const range of program.ranges) gl.bindBufferRange(gl.UNIFORM_BUFFER, range.point, kept.buffer, range.offset, range.size);
      textures.forEach((given, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        if (!given) return gl.bindTexture(gl.TEXTURE_2D, empty);
        const { element, wrap, mipmap, fresh } = given;
        let held = kept.textures[unit];
        if (!held) held = kept.textures[unit] = { texture: gl.createTexture(), element: null };
        gl.bindTexture(gl.TEXTURE_2D, held.texture);
        if (fresh || held.element !== element || held.mipmap !== mipmap) {
          held.element = element;
          held.mipmap = mipmap;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, element);
          if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
        }
        const mode = wrap === "repeat" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      });
      if (blending) {
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else gl.disable(gl.BLEND);
      if (cull === "none") gl.disable(gl.CULL_FACE);
      else {
        gl.enable(gl.CULL_FACE);
        gl.frontFace(gl.CCW);
        gl.cullFace(cull === "back" ? gl.BACK : gl.FRONT);
      }
      const mesh = meshFor(kept, across, down, width, height, ({ corners, order }) => {
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        const vertices = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
        gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
        const indices = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        return { array, count: order.length, drop: () => (gl.deleteVertexArray(array), gl.deleteBuffer(vertices), gl.deleteBuffer(indices)) };
      });
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
      gl.disable(gl.CULL_FACE);
      return surface.transferToImageBitmap();
    },
    drop(kept) {
      gl.deleteBuffer(kept.buffer);
      for (const held of kept.textures) held && gl.deleteTexture(held.texture);
      kept.mesh?.drop();
    },
  };
}

// The item's grid, made again only when it or the item's size changes.
function meshFor(kept, across, down, width, height, make) {
  const key = `${across} ${down} ${width} ${height}`;
  if (kept.mesh?.key !== key) {
    kept.mesh?.drop();
    kept.mesh = { ...make(gridOf(across, down, width, height)), key };
  }
  return kept.mesh;
}

// A program made ready on the page's backend, by shader and the state it
// is drawn in: `null` while it is made.
const prepared = new Map();
function preparedFor(gpu, program, blending, cull) {
  const key = `${program.key}\0${blending}\0${cull}`;
  let record = prepared.get(key);
  if (!record) {
    const [state, setState] = signal(null);
    prepared.set(key, (record = { state }));
    awaited(
      gpu
        .prepare(program, blending, cull)
        .catch((error) => ({ log: String(error?.message ?? error) }))
        .then((made) => {
          setState(made);
          flush();
        }),
    );
  }
  return record.state();
}

// A picture loaded for a texture, apart from the one the page shows.
const pictures = keptFor();
function picture(url) {
  const known = pictures(url);
  let record = known.get(url);
  if (!record) {
    const [ready, setReady] = signal(false);
    const element = new globalThis.Image();
    record = { element, ready };
    known.set(url, record);
    element.crossOrigin = "anonymous";
    element.onload = () => {
      setReady(true);
      flush();
    };
    pictured(element, url);
  }
  return record.ready() ? record.element : null;
}

// The picture of a DOM-drawn item, drawn again from its elements as they
// change (`picture.js`'s `follow`). The code comes with the first item that
// needs one.
const follows = new WeakMap();
function followed(item, unhidden) {
  if (!item.$node) return null;
  const key = unhidden ? "hidden" : "shown";
  let records = follows.get(item);
  if (!records) follows.set(item, (records = {}));
  let record = records[key];
  if (!record) {
    const [ready, setReady] = signal(null);
    records[key] = record = { ready };
    awaited(
      import("../../picture.js").then(({ follow }) => {
        setReady(follow(item, { max_size: 2048, unhidden }));
        flush();
      }),
    );
  }
  return record.ready()?.read() ?? null;
}

// What an item is as a picture to sample, read where it is drawn: a
// picture's image, a Canvas's canvas, a shader's last picture, or the
// item's elements drawn again. `fresh` says it may have been drawn on
// since it was last given.
function pictureOf(item, hidden) {
  if (!item) return null;
  if (item.$shaderItem) return item.$shaderItem.drawn() > 0 ? { element: item.$shaderItem.canvas, fresh: true } : null;
  // A ShaderEffect of Qt's, as it last drew.
  if (item.$shader?.canvas) return item.$shader.drawn() > 0 ? { element: item.$shader.canvas, fresh: true } : null;
  if (item instanceof Canvas) return item.$canvas?.element ? { element: item.$canvas.element, fresh: true } : null;
  if (item instanceof Image) {
    const url = typeof item.source === "string" || item.source instanceof URL ? located(String(item.source)) : "";
    const element = url ? picture(url) : null;
    return element ? { element, fresh: false } : null;
  }
  const element = followed(item, hidden);
  return element ? { element, fresh: true } : null;
}

// The part of a picture a Capture is of, at the size it asks: on a canvas
// of the Capture's own.
function framed(target, element, item, area, size) {
  const [wide, tall] = sizeOf(element);
  const { width: iw = wide, height: ih = tall } = item ?? {};
  const scaleX = iw > 0 ? wide / iw : 1;
  const scaleY = ih > 0 ? tall / ih : 1;
  const [ax, ay, aw, ah] = area ? [area.x * scaleX, area.y * scaleY, area.width * scaleX, area.height * scaleY] : [0, 0, wide, tall];
  const width = Math.max(1, Math.round(size?.width > 0 ? size.width : aw));
  const height = Math.max(1, Math.round(size?.height > 0 ? size.height : ah));
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  const context = target.getContext("2d");
  context.clearRect(0, 0, width, height);
  if (aw > 0 && ah > 0) context.drawImage(element, ax, ay, aw, ah, 0, 0, width, height);
  return target;
}

// Hiding a captured item: by a style sheet, so the page's own opacity of
// it stays its own and a picture of its elements is drawn as they are.
let hiding;
function hide(node, hidden) {
  if (!hiding) {
    hiding = new CSSStyleSheet();
    hiding.replaceSync(`[data-ljos-captured-hidden] { opacity: 0 !important; }`);
    document.adoptedStyleSheets.push(hiding);
  }
  if (hidden) node.setAttribute("data-ljos-captured-hidden", "");
  else node.removeAttribute("data-ljos-captured-hidden");
}

const WRAPS = new Set(["clamp", "repeat"]);
const CULLS = new Set(["none", "back", "front"]);

// Capture: the picture of an item a shader samples. It shows nothing
// itself. `area` is the part of the item (all of it when empty), `size`
// the picture's pixels (the area's when empty); a Capture that is not
// `live` keeps the picture it took until `capture()` takes another;
// `hideItem` takes the item off the page while it is taken.
export const Capture = /* @__PURE__ */ defineType("Capture", Item, {
  properties: {
    item: null,
    area: Object.freeze(new Rect(0, 0, 0, 0)),
    size: Object.freeze(new Size(0, 0)),
    live: true,
    hideItem: false,
    mipmap: false,
    wrap: "clamp",
  },
  methods: {
    capture() {
      this.$capture.again();
    },
  },
  setup(self) {
    const [asked, setAsked] = signal(0, self.$owner);
    const canvas = document.createElement("canvas");
    let frozen = null;
    let frozenAt = -1;
    self.$capture = {
      again: () => setAsked((count) => count + 1),
      // What a shader samples: read where it is drawn, so a change of the
      // item or of the Capture draws the shader again.
      read() {
        const { item, area, size, live, hideItem, mipmap } = self;
        const wrap = WRAPS.has(self.wrap) ? self.wrap : "clamp";
        const taken = asked();
        const whole = area && area.width > 0 && area.height > 0 ? area : null;
        if (!live && frozen && frozenAt === taken) return { element: frozen, wrap, mipmap, fresh: false };
        const got = pictureOf(item, hideItem);
        if (!got) return null;
        if (live) {
          const element = whole || size?.width > 0 || size?.height > 0 ? framed(canvas, got.element, item, whole, size) : got.element;
          return { element, wrap, mipmap, fresh: got.fresh };
        }
        // Not live: a copy of what there was when it was asked for.
        frozen = framed(document.createElement("canvas"), got.element, item, whole, size);
        frozenAt = taken;
        return { element: frozen, wrap, mipmap, fresh: true };
      },
    };
    let hidden = null;
    effect(
      () => [self.item, self.hideItem],
      ([item, hideItem]) => {
        const node = hideItem ? (item?.$node ?? null) : null;
        if (hidden && hidden !== node) hide(hidden, false);
        if (node) hide(node, true);
        hidden = node;
      },
    );
    onCleanup(() => hidden && hide(hidden, false));
  },
});

// What a texture property holds, as a picture: a Capture's, or any other
// item taken whole and live, as a Capture of it would be.
function sampled(value) {
  if (value?.$capture) return value.$capture.read();
  const got = pictureOf(value, false);
  return got ? { element: got.element, wrap: "clamp", mipmap: false, fresh: got.fresh } : null;
}

const COMPILING = Object.freeze({ status: "compiling" });
const READY = Object.freeze({ status: "ready" });

// ShaderItem: an item painted by a shader, whose uniforms are the
// properties of the type its import makes (`import "ripple.wgsl" as
// Ripple`). `state` says whether it draws: compiling, ready, or failed
// with the log of why.
export const ShaderItem = /* @__PURE__ */ defineType("ShaderItem", Item, {
  properties: {
    shader: "",
    state: COMPILING,
    grid: Object.freeze(new Size(1, 1)),
    blending: true,
    cullMode: "none",
  },
  setup(self) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position: absolute; left: 0; top: 0; width: 100%; height: 100%";
    canvas.width = canvas.height = 0;
    self.$node.append(canvas);
    // What a test or a tool may ask from the page: the item drawn here.
    canvas.$shaderItem = self;
    const [drawn, setDrawn] = signal(0, self.$owner);
    self.$shaderItem = { canvas, drawn };
    const paper = paperOf(canvas);
    // What this item keeps on the GPU, for the program it draws with.
    let kept = null;
    const letGo = () => {
      if (kept) kept.gpu.drop(kept.held);
      kept = null;
    };
    onCleanup(letGo);
    let said = null;

    effect(
      () => {
        const url = self.shader ? located(String(self.shader)) : "";
        if (!url) return [{ log: "no shader is given" }];
        const read = artifact(url);
        if (!read) return [null];
        if (read.error) return [{ log: read.error }];
        const gpu = backend();
        if (gpu === undefined) return [null];
        if (gpu === null) return [{ log: "the browser has neither WebGPU nor WebGL 2 to draw a shader with" }];
        const blending = Boolean(self.blending);
        const cull = CULLS.has(self.cullMode) ? self.cullMode : "none";
        const program = read.program;
        const made = preparedFor(gpu, program, blending, cull);
        if (!made) return [null];
        if (made.log !== undefined) return [{ log: made.log }];
        const { width, height } = self;
        const buffer = new ArrayBuffer(program.size);
        const view = new DataView(buffer);
        for (const member of program.members) {
          if (member.name === MATRIX) write(view, member, placed(width, height));
          else if (member.name === OPACITY) write(view, member, [1]);
          else if (member.name === SIZE) write(view, member, [width, height]);
          else write(view, member, numbers(shown(self, member.name.split(".").pop()), member.ty));
        }
        const textures = program.textures.map((name) => sampled(shown(self, name)));
        const { width: across = 1, height: down = 1 } = self.grid ?? {};
        return [{ gpu, program, made, width, height, buffer, textures, across: Math.max(1, Math.floor(across)), down: Math.max(1, Math.floor(down)), blending, cull }];
      },
      // What is drawn is all in `drawing`: the rest is read once, here.
      ([drawing]) => untrack(() => show(drawing)),
    );
    function show(drawing) {
      const state = !drawing ? COMPILING : drawing.log !== undefined ? { status: "failed", log: drawing.log } : READY;
      const before = self.state;
      if (before?.status !== state.status || before?.log !== state.log) slot(self, "state").provide(Object.freeze(state));
      if (state.log !== undefined && said !== state.log) console.warn(`ShaderItem: ${(said = state.log)}`);
      const ratio = window.devicePixelRatio || 1;
      if (!drawing?.made || Math.round(drawing.width * ratio) <= 0 || Math.round(drawing.height * ratio) <= 0) {
        canvas.width = canvas.height = 0;
        return;
      }
      const { gpu, program } = drawing;
      if (kept?.gpu !== gpu || kept.program !== program) {
        letGo();
        kept = { gpu, program, held: gpu.held(program) };
      }
      // What a tool or a test reads of how the item was drawn.
      canvas.dataset.drawnWith = gpu.name;
      paper.show(gpu.draw(program, drawing.made, kept.held, { ...drawing, ratio }));
      setDrawn((count) => count + 1);
    }
  },
});
