import { useEffect } from "react";
import { useBlocker } from "react-router-dom";

export default function useUnsavedChanges(dirty) {
  // Covers browser Back/Forward and programmatic navigation as well as links.
  useBlocker(({ currentLocation, nextLocation }) =>
    dirty &&
    `${currentLocation.pathname}${currentLocation.search}` !== `${nextLocation.pathname}${nextLocation.search}` &&
    !window.confirm("You have unsaved changes. Discard them and leave this page?"),
  );
  useEffect(() => {
    if (!dirty) return;
    const unload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const navigate = (event) => {
      const link = event.target.closest?.("a[href]");
      if (
        !link ||
        link.target === "_blank" ||
        link.hasAttribute("download") ||
        new URL(link.href).origin === window.location.origin ||
        link.href === window.location.href
      )
        return;
      if (
        !window.confirm(
          "You have unsaved changes. Discard them and leave this page?",
        )
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty]);
  return () => !dirty || window.confirm("Discard your unsaved changes?");
}
