"use client";

import { useEffect, useLayoutEffect, useRef, type ComponentProps } from "react";

/** A textarea that is exactly as tall as its text. */
export function AutoTextarea(props: ComponentProps<"textarea">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const box = ref.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
  };
  useLayoutEffect(fit);
  // Rewrapping after a width change (rotating the phone, resizing the window) changes the height.
  useEffect(() => {
    window.addEventListener("resize", fit);
    void document.fonts?.ready.then(fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return <textarea rows={1} {...props} ref={ref} style={{ resize: "none", overflow: "hidden", ...props.style }} />;
}
