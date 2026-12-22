for (const wrapper of document.querySelectorAll(".ba-slider-container")) {
  const container = wrapper.querySelector(".ba-slider");
  const range = container.querySelector(".slider");
  const controls = wrapper.nextElementSibling;
  const toggle = controls.querySelector(".toggle-input");

  function update() {
    const after = range.valueAsNumber < 50;
    container.style.setProperty("--position", range.value + "%");
    toggle.checked = after;
    const beforeLabel = controls.querySelector(".before-text").textContent;
    const afterLabel = controls.querySelector(".after-text").textContent;
    range.setAttribute("aria-valuetext", beforeLabel + " " + range.value + "%, " + afterLabel + " " + (100 - range.value) + "%");
    controls.querySelector(".before-text").classList.toggle("text-muted", after);
    controls.querySelector(".after-text").classList.toggle("text-muted", !after);
  }
  range.addEventListener("input", update);
  toggle.addEventListener("change", () => {
    range.value = toggle.checked ? 0 : 100;
    update();
  });
  update();
  wrapper.classList.add("is-ready");
}
