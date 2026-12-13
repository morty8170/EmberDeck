// "Antippen in der Vorschau": which widget of the live preview lies under a tap. The preview frame stays inert (a tap
// never operates a widget in it, preview/PreviewFrame.tsx); the device center lays a transparent layer over it and
// asks here. The frame shows a page of the dashboard's own origin, so the panel can read where its cards are (the
// grid's items carry their widget id as "gs-id", Grid.tsx); nothing is sent to the frame for this, and nothing in it
// changes. The frame is scaled with a CSS transform from its top left corner: its layout width over its drawn width is
// the factor between the panel's and the page's CSS pixels.

/** The id of the widget under the point (client coordinates of the panel), null when there is none or the frame's page
 * cannot be read (not loaded yet, not measured). */
export function widgetAtPoint(frame: HTMLIFrameElement | null, clientX: number, clientY: number): string | null {
  let page: Document | null = null;
  try { page = frame?.contentDocument ?? null; } catch { return null; }
  if (!frame || !page) return null;
  const box = frame.getBoundingClientRect();
  if (!frame.offsetWidth || !box.width) return null;
  const scale = box.width / frame.offsetWidth;
  const x = (clientX - box.left) / scale, y = (clientY - box.top) / scale;
  for (const item of page.querySelectorAll<HTMLElement>(".grid-stack-item[gs-id]")) {
    const r = item.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return item.getAttribute("gs-id");
  }
  return null;
}
