// `import Ljos.Sensors`: the QtSensors types ljos-ui's type table gives
// Ljós's module, and only those (not `QmlSensors`). Through the module and
// not its file, as `Ljos.Media` is; the sensors the web has none of yet
// say so where one is used.
import { absent } from "../../object.ts";

export { Accelerometer, AccelerometerReading, Gyroscope, GyroscopeReading, Sensor, SensorReading } from "ljos-web/QtSensors?present";
export const AmbientLightReading = /* @__PURE__ */ absent("Ljos.Sensors", "AmbientLightReading");
export const AmbientLightSensor = /* @__PURE__ */ absent("Ljos.Sensors", "AmbientLightSensor");
export const Compass = /* @__PURE__ */ absent("Ljos.Sensors", "Compass");
export const CompassReading = /* @__PURE__ */ absent("Ljos.Sensors", "CompassReading");
export const Magnetometer = /* @__PURE__ */ absent("Ljos.Sensors", "Magnetometer");
export const MagnetometerReading = /* @__PURE__ */ absent("Ljos.Sensors", "MagnetometerReading");
export const OrientationReading = /* @__PURE__ */ absent("Ljos.Sensors", "OrientationReading");
export const OrientationSensor = /* @__PURE__ */ absent("Ljos.Sensors", "OrientationSensor");
export const PressureReading = /* @__PURE__ */ absent("Ljos.Sensors", "PressureReading");
export const PressureSensor = /* @__PURE__ */ absent("Ljos.Sensors", "PressureSensor");
