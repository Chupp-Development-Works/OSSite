// The menu of a site made with OSSite. Without this, the links and dropdowns still work.
for (const header of document.querySelectorAll(".site-header")) {
  const button = header.querySelector(".menu-toggle");
  if (!button || !header.querySelector(".site-menu")) continue;
  const show = (open) => {
    header.classList.toggle("menu-open", open);
    button.setAttribute("aria-expanded", String(open));
  };
  // Only from here on is the menu folded away on phones.
  header.classList.add("has-menu");
  show(false);
  button.addEventListener("click", () => show(!header.classList.contains("menu-open")));
  header.addEventListener("click", (event) => {
    if (event.target.closest(".site-menu a")) show(false);
  });
  header.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || header.querySelector(".menu-folder[open]") || !header.classList.contains("menu-open")) return;
    show(false);
    button.focus();
  });
}

const folders = [...document.querySelectorAll(".menu-folder")];
for (const folder of folders) {
  folder.addEventListener("toggle", () => {
    if (folder.open) for (const other of folders) if (other !== folder) other.open = false;
  });
  folder.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !folder.open) return;
    folder.open = false;
    folder.querySelector("summary").focus();
    event.stopPropagation();
  });
}
document.addEventListener("click", (event) => {
  for (const folder of folders) if (!folder.contains(event.target)) folder.open = false;
});
