import { capable, mountDemo } from "../../islands/mount.js";
import Demo from "./Orbit.ljos";

export default (el) => {
  capable(["gpu"]);
  return mountDemo(Demo, el);
};
