// Only the pane inside Upkeep is resizable. The desktop owns the outer tab.
export function splitPane(main, handle) {
  const key = "upkeep.viewerWidth";
  let preferred;
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isFinite(saved) && saved > 0) preferred = saved;
  } catch {
    /* The host may deny iframe storage. */
  }
  const min = 320;
  const max = () => Math.max(min, main.clientWidth - 340);
  const bound = (n) => Math.max(min, Math.min(max(), Math.round(n)));
  function paint() {
    const width = bound(
      preferred ?? Math.min(540, Math.max(345, main.clientWidth * 0.35)),
    );
    main.style.setProperty("--viewer-width", width + "px");
    handle.setAttribute("aria-valuenow", width);
    handle.setAttribute("aria-valuetext", width + " pixels");
    handle.setAttribute("aria-valuemin", min);
    handle.setAttribute("aria-valuemax", max());
  }
  function save() {
    try {
      if (preferred === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, String(preferred));
    } catch {
      /* Retain the current width in memory. */
    }
  }
  function reset() {
    preferred = undefined;
    paint();
    save();
  }
  let drag;
  handle.onpointerdown = (e) => {
    if (e.button !== 0 || drag) return;
    handle.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      width: Number(handle.getAttribute("aria-valuenow")),
      start: preferred,
    };
    main.classList.add("dragging");
  };
  handle.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    preferred = bound(drag.width + drag.x - e.clientX);
    paint();
  };
  handle.onlostpointercapture =
    handle.onpointerup =
    handle.onpointercancel =
      (e) => {
        if (drag?.id !== e.pointerId) return;
        if (e.type === "pointercancel") preferred = drag.start;
        drag = undefined;
        main.classList.remove("dragging");
        paint();
        save();
      };
  handle.ondblclick = reset;
  handle.onkeydown = (e) => {
    const step = e.shiftKey ? 64 : 16;
    const width = Number(handle.getAttribute("aria-valuenow"));
    const sizes = {
      ArrowLeft: width + step,
      ArrowRight: width - step,
      Home: min,
      End: max(),
    };
    if (e.key === "Enter") reset();
    else if (Object.hasOwn(sizes, e.key)) {
      preferred = bound(sizes[e.key]);
      paint();
      save();
    } else return;
    e.stopPropagation();
    e.preventDefault();
  };
  new ResizeObserver(paint).observe(main);
  paint();
}
