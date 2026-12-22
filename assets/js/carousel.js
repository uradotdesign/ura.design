import Carousel from "bootstrap/js/dist/carousel";

const testimonials = document.getElementById("testimonials");
if (testimonials) {
  Carousel.getOrCreateInstance(testimonials, { ride: false });
  testimonials.classList.add("is-ready");
}
