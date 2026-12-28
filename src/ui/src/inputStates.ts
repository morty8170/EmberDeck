// Ties the hover and focus rules of the own stylesheets to the last input, at build time (vite.config.ts): `.a:hover` becomes
// `.a:hover:where([data-hover] *)` and `.a:focus-visible` becomes `.a:focus-visible:where([data-ring] *)`. inputKind.ts sets the
// two attributes on <html>. Rules are written as usual; none can forget it, and :where adds no weight, so the cascade stays as
// written. (A selector list in a rule of its own could not do this: CSS cannot switch a pseudo-class off.)

/** `(hover: hover)` of a media query and the parts of a scroll bar are no such rules. */
const states = /(?<!\(\s*(?:any-)?hover\s*)(?<!::[\w-]+):(hover|focus-visible)(?![\w-])/g;

export const inputStates = (css: string) => css.replace(states, (_, state: string) => `:${state}:where([data-${state === "hover" ? "hover" : "ring"}] *)`);

/** Vite plugin: applies it to the app's own stylesheets (not to packages). */
export function inputStatesPlugin() {
  return {
    name: "emberdeck-input-states",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      return /\.css(\?|$)/.test(id) && !id.includes("node_modules") ? { code: inputStates(code), map: null } : null;
    },
  };
}
