const menu = document.querySelector("#navbar-mobile");
const trigger = document.querySelector('[aria-controls="navbar-mobile"]');
trigger?.addEventListener("click", () => {
  menu.showModal();
  trigger.setAttribute("aria-expanded", "true");
});
menu?.addEventListener("close", () => trigger.setAttribute("aria-expanded", "false"));
matchMedia("(min-width: 992px)").addEventListener("change", ({ matches }) => {
  if (matches) menu?.close();
});
window.addEventListener("pageshow", () => menu?.close());

const toggle = document.querySelector("#theme-toggle");
const root = document.documentElement;
toggle?.setAttribute("aria-pressed", root.dataset.theme === "dark");
toggle?.addEventListener("click", () => {
  const dark = root.dataset.theme !== "dark";
  root.dataset.theme = dark ? "dark" : "light";
  toggle?.setAttribute("aria-pressed", dark);
  try {
    localStorage.setItem("data-theme", root.dataset.theme);
  } catch {
    // The current page still works when storage is disabled.
  }
});

root.classList.add("js");

const filters = document.querySelectorAll("[data-filter]");
for (const button of filters) {
  button.addEventListener("click", () => {
    for (const option of filters) {
      option.classList.toggle("selected", option === button);
      option.setAttribute("aria-pressed", option === button);
    }
    const filter = button.dataset.filter;
    let count = 0;
    for (const item of document.querySelectorAll("[data-categories]")) {
      item.hidden = !!filter && !item.dataset.categories.split(" ").includes(filter);
      if (!item.hidden) count++;
    }
    document.querySelector("#filter-status").textContent = button.textContent.trim() + " · " + count;
  });
}

const animations = document.querySelectorAll("lottie-player");
if (animations.length) {
  for (const animation of animations) {
    animation.addEventListener("ready", () => {
      animation.parentElement.classList.add("is-ready");
      root.classList.add("has-animation");
      if (animation.hasAttribute("data-autoplay") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        animation.play();
      }
    }, { once: true });
  }
  const loadPlayer = () => {
    const source = document.querySelector("#animation-player");
    if (!source) return;
    const script = document.createElement("script");
    script.src = source.dataset.src;
    script.integrity = source.dataset.integrity;
    source.remove();
    document.head.append(script);
  };
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      loadPlayer();
    }, { rootMargin: "300px" });
    for (const animation of animations) observer.observe(animation.parentElement);
  } else {
    loadPlayer();
  }

  for (const action of ["play", "pause", "stop"]) {
    document.querySelectorAll(`#${action}All, [data-animation="${action}"]`).forEach(button => {
      button.addEventListener("click", () => animations.forEach(animation => animation[action]()));
    });
  }
}

const services = document.querySelectorAll(".tablinkservice");
for (const service of services) {
  service.addEventListener("click", () => {
    for (const option of services) {
      option.classList.toggle("active", option === service);
      option.setAttribute("aria-pressed", option === service);
      document.getElementById(option.getAttribute("aria-controls")).hidden = option !== service;
    }
  });
}
