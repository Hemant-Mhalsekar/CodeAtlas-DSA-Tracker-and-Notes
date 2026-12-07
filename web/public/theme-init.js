// Runs before the page paints so the chosen theme shows without a flash.
// Kept as a file (not inline) because the site's CSP allows only same-origin scripts.
(function () {
  var pref = "system";
  try { pref = localStorage.getItem("ca-theme") || "system"; } catch (e) {}
  var dark = pref === "dark" || (pref === "system" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
