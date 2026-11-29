// The event a canvas sends up through what holds it each frame it was drawn
// on, for a picture that follows its elements (picture.js `follow`): a
// drawing changes no element, so nothing else would say it. Its own module,
// so that a canvas does not bring the picture's code with it.
export const DREW = "ljos-drew";
