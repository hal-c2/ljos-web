// `import Ljos.Media`: QtMultimedia's types as they are, under Ljós's
// module name.
// Through the module `ljos-web/QtMultimedia` and not its file, so that it
// has what `import QtMultimedia` gives of the runtime's, its QML too;
// `?present` leaves out the stand-ins of Qt's types the runtime has not,
// which no Ljós name has.
export * from "ljos-web/QtMultimedia?present";
// A sound device, which `MediaDevices` lists.
export { AudioDevice } from "../../QtMultimedia/devices.js";
// What records, which the web has none of yet.
import { absent } from "../../object.ts";
export const AudioInput = /* @__PURE__ */ absent("Ljos.Media", "AudioInput");
export const Camera = /* @__PURE__ */ absent("Ljos.Media", "Camera");
export const CameraDevice = /* @__PURE__ */ absent("Ljos.Media", "CameraDevice");
export const CaptureSession = /* @__PURE__ */ absent("Ljos.Media", "CaptureSession");
export const VideoSink = /* @__PURE__ */ absent("Ljos.Media", "VideoSink");
