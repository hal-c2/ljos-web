// `import Ljos.Platform`: what the system keeps for an application
// (`Settings`, `StandardPaths`, QtCore's) and what it asks the person
// using it to allow (ljos-ui's type table). The permissions the web asks
// none of yet say so where one is used.
import { absent } from "../../object.ts";

export * from "ljos-web/QtCore?present";
export const BluetoothPermission = /* @__PURE__ */ absent("Ljos.Platform", "BluetoothPermission");
export const CalendarPermission = /* @__PURE__ */ absent("Ljos.Platform", "CalendarPermission");
export const CameraPermission = /* @__PURE__ */ absent("Ljos.Platform", "CameraPermission");
export const ContactsPermission = /* @__PURE__ */ absent("Ljos.Platform", "ContactsPermission");
export const MicrophonePermission = /* @__PURE__ */ absent("Ljos.Platform", "MicrophonePermission");
export const NotificationPermission = /* @__PURE__ */ absent("Ljos.Platform", "NotificationPermission");
