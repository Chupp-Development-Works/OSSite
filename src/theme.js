// Shows the dark or the light theme of a site made with OSSite, as someone's device asks for it or
// as they chose it here. It runs before the page is drawn, so the wrong one never flashes by.
{
  const other = document.getElementById("other-theme");
  const device = matchMedia("(prefers-color-scheme: dark)");
  let chosen = null;
  try {
    chosen = localStorage.getItem("theme");
  } catch {}
  const theme = () => (["dark", "light"].includes(chosen) ? chosen : device.matches ? "dark" : "light");
  const show = () => {
    other.media = theme() === other.dataset.theme ? "all" : "not all";
    for (const button of document.querySelectorAll(".theme-switch")) button.setAttribute("aria-pressed", String(theme() === "dark"));
  };
  show();
  device.addEventListener("change", show);
  document.addEventListener("DOMContentLoaded", show);
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".theme-switch")) return;
    chosen = theme() === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("theme", chosen);
    } catch {}
    show();
  });
}
